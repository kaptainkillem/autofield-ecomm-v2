import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/email', () => ({
  sendEmail: vi.fn(),
}))

import { sendEmail } from '@/lib/email'
import {
  getAdminOrderDetail,
  transitionAdminOrderFulfillment,
} from '@/lib/server/store/orders'
import {
  processStoreNotificationOutbox,
  retryFailedOrderNotifications,
  sanitizeNotificationError,
} from '@/lib/server/store/notifications'
import {
  cleanupTestTenant,
  createTestTenant,
  preparePurchasableStore,
  type TestTenant,
} from './helpers/store-tenants'

const sendEmailMock = vi.mocked(sendEmail)
let tenant: TestTenant

type PaidOrder = {
  orderId: string
  productId: string
  version: number
}

async function createPaidOrder(): Promise<PaidOrder> {
  const product = await preparePurchasableStore(tenant)
  const { data: checkout, error: checkoutError } = await tenant.context.admin.rpc(
    'create_store_checkout',
    {
      p_workshop_id: tenant.workshopId,
      p_items: [{ product_id: product.id, quantity: 1 }],
      p_customer_name: 'M4 Notification Buyer',
      p_customer_phone: '0821234567',
      p_customer_email: 'm4-notify@example.invalid',
      p_customer_note: null,
      p_idempotency_key: randomUUID(),
      p_request_hash: 'c'.repeat(64),
      p_guest_token_hash: `\\x${'cd'.repeat(32)}`,
    },
  )
  if (checkoutError) throw checkoutError

  const order = checkout as Record<string, unknown>
  const { error: confirmError } = await tenant.context.admin.rpc(
    'confirm_store_order_payment',
    {
      p_workshop_id: tenant.workshopId,
      p_attempt_id: String(order.attempt_id),
      p_pf_payment_id: `pf-${randomUUID()}`,
      p_payment_status: 'COMPLETE',
      p_amount_gross_cents: Number(order.amount_cents),
      p_merchant_id: String(order.merchant_id),
      p_event_fingerprint: `m4:${randomUUID()}`,
      p_payload_sha256: 'd'.repeat(64),
      p_sanitized_payload: {},
    },
  )
  if (confirmError) throw confirmError

  const { data: row, error: rowError } = await tenant.context.admin
    .from('store_orders')
    .select('id, version')
    .eq('id', String(order.order_id))
    .eq('workshop_id', tenant.workshopId)
    .single()
  if (rowError) throw rowError

  return {
    orderId: row.id,
    productId: product.id,
    version: Number(row.version),
  }
}

async function outboxRows(orderId: string) {
  const { data, error } = await tenant.context.admin
    .from('store_notification_outbox')
    .select('id, event_type, dedupe_key, status, attempt_count, last_error')
    .eq('order_id', orderId)
    .eq('workshop_id', tenant.workshopId)
  if (error) throw error
  return data ?? []
}

async function failedOrderPaidRow(orderId: string) {
  const { data, error } = await tenant.context.admin
    .from('store_notification_outbox')
    .update({
      status: 'failed',
      attempt_count: 5,
      next_attempt_at: null,
      last_error:
        'SMTP 550 rejected m4-notify@example.invalid; key sk_live_abcdef123456; see https://provider.example/callback?token=abc',
    } as never)
    .eq('order_id', orderId)
    .eq('workshop_id', tenant.workshopId)
    .eq('event_type', 'order_paid')
    .select('*')
    .single()
  if (error) throw error
  return data
}

beforeEach(async () => {
  tenant = await createTestTenant('m4-notifications')
  sendEmailMock.mockReset()
  sendEmailMock.mockResolvedValue({ success: true, messageId: 'mock-email' })
})

afterEach(async () => {
  await cleanupTestTenant(tenant)
})

describe.sequential('M4 notification recovery', () => {
  it('surfaces sanitized delivery status and retries a failed row exactly once', async () => {
    const order = await createPaidOrder()
    await failedOrderPaidRow(order.orderId)

    const detail = await getAdminOrderDetail(tenant.context, order.orderId)
    expect(detail.notifications.orderPaid).toMatchObject({
      status: 'failed',
      attemptCount: 5,
    })
    expect(detail.notifications.orderPaid?.lastError).not.toContain(
      'm4-notify@example.invalid',
    )
    expect(detail.notifications.orderPaid?.lastError).not.toContain('sk_live')
    expect(detail.notifications.orderPaid?.lastError).not.toContain('https://')

    const retried = await retryFailedOrderNotifications(
      tenant.context,
      order.orderId,
    )
    expect(retried.requeued).toBe(1)
    expect(retried.notifications.orderPaid).toMatchObject({
      status: 'pending',
      attemptCount: 0,
      lastError: null,
    })

    const { data: audit, error: auditError } = await tenant.context.admin
      .from('store_order_events')
      .select('event_type, actor_user_id, metadata')
      .eq('order_id', order.orderId)
      .eq('workshop_id', tenant.workshopId)
      .eq('event_type', 'notification_retry_requested')
      .single()
    if (auditError) throw auditError

    expect(audit.actor_user_id).toBe(tenant.userId)
    const auditText = JSON.stringify(audit.metadata)
    expect(auditText).not.toContain('m4-notify@example.invalid')
    expect(auditText).not.toContain('sk_live')
    expect(auditText).not.toContain('https://')

    const delivery = await processStoreNotificationOutbox(10, {
      workshopId: tenant.workshopId,
      orderId: order.orderId,
    })
    expect(delivery.sent).toBe(1)
    expect(sendEmailMock).toHaveBeenCalledTimes(1)

    const [row] = await outboxRows(order.orderId)
    expect(row).toMatchObject({
      event_type: 'order_paid',
      status: 'sent',
      attempt_count: 1,
    })

    const secondRetry = await retryFailedOrderNotifications(
      tenant.context,
      order.orderId,
    )
    expect(secondRetry.requeued).toBe(0)
    expect(
      await processStoreNotificationOutbox(10, {
        workshopId: tenant.workshopId,
        orderId: order.orderId,
      }),
    ).toMatchObject({ claimed: 0 })
    expect(sendEmailMock).toHaveBeenCalledTimes(1)
  })

  it('only requeues failed rows and leaves sent, sending and pending rows untouched', async () => {
    const order = await createPaidOrder()
    await failedOrderPaidRow(order.orderId)

    const { error: insertError } = await tenant.context.admin
      .from('store_notification_outbox')
      .insert([
        {
          workshop_id: tenant.workshopId,
          order_id: order.orderId,
          event_type: 'order_ready_for_pickup',
          recipient_email: 'm4-notify@example.invalid',
          dedupe_key: `sent:${randomUUID()}`,
          status: 'sent',
          attempt_count: 1,
          sent_at: new Date().toISOString(),
        },
        {
          workshop_id: tenant.workshopId,
          order_id: order.orderId,
          event_type: 'order_ready_for_pickup',
          recipient_email: 'm4-notify@example.invalid',
          dedupe_key: `sending:${randomUUID()}`,
          status: 'sending',
          attempt_count: 2,
        },
        {
          workshop_id: tenant.workshopId,
          order_id: order.orderId,
          event_type: 'order_ready_for_pickup',
          recipient_email: 'm4-notify@example.invalid',
          dedupe_key: `pending:${randomUUID()}`,
          status: 'pending',
          attempt_count: 0,
          next_attempt_at: new Date(Date.now() + 3_600_000).toISOString(),
        },
      ] as never)
    if (insertError) throw insertError

    const retried = await retryFailedOrderNotifications(
      tenant.context,
      order.orderId,
    )
    expect(retried.requeued).toBe(1)

    const rows = await outboxRows(order.orderId)
    const byPrefix = (prefix: string) =>
      rows.find((row) => row.dedupe_key.startsWith(prefix))

    expect(byPrefix('sent:')?.status).toBe('sent')
    expect(byPrefix('sending:')?.status).toBe('sending')
    expect(byPrefix('pending:')?.status).toBe('pending')
    expect(
      rows.find((row) => row.event_type === 'order_paid')?.status,
    ).toBe('pending')
  })

  it('enqueues the ready-for-pickup email once and exposes its delivery summary', async () => {
    const order = await createPaidOrder()

    const preparing = await transitionAdminOrderFulfillment(
      tenant.context,
      order.orderId,
      {
        from: 'not_ready',
        to: 'preparing',
        expectedVersion: order.version,
      },
    )

    const ready = await transitionAdminOrderFulfillment(
      tenant.context,
      order.orderId,
      {
        from: 'preparing',
        to: 'ready_for_pickup',
        expectedVersion: preparing.version,
      },
    )

    expect(ready.fulfillmentStatus).toBe('ready_for_pickup')
    expect(ready.notifications.readyForPickup).toMatchObject({
      status: 'pending',
      attemptCount: 0,
      lastError: null,
    })

    const readyRows = (await outboxRows(order.orderId)).filter(
      (row) => row.event_type === 'order_ready_for_pickup',
    )
    expect(readyRows).toHaveLength(1)
    expect(readyRows[0].dedupe_key).toBe(
      `order:${order.orderId}:order_ready_for_pickup`,
    )

    await expect(
      transitionAdminOrderFulfillment(tenant.context, order.orderId, {
        from: 'preparing',
        to: 'ready_for_pickup',
        expectedVersion: preparing.version,
      }),
    ).rejects.toMatchObject({ status: 409 })

    const stillOne = (await outboxRows(order.orderId)).filter(
      (row) => row.event_type === 'order_ready_for_pickup',
    )
    expect(stillOne).toHaveLength(1)
  })
})

describe('notification error sanitisation', () => {
  it('removes emails, URLs and token-shaped values', () => {
    expect(
      sanitizeNotificationError(
        'send failed for buyer@example.invalid at https://mail.example/send?token=abc using sk_live_abcdef123456 and Bearer abcdefghijklmnop and 0123456789abcdef0123456789abcdef',
      ),
    ).toBe(
      'send failed for [email] at [url] using [redacted] and Bearer [redacted] and [redacted]',
    )
  })
})
