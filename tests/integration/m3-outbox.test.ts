import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/email', () => ({
  sendEmail: vi.fn(),
}))

import { sendEmail } from '@/lib/email'
import { processStoreNotificationOutbox } from '@/lib/server/store/notifications'
import {
  TEST_PAYFAST_MERCHANT_ID,
  TEST_PAYFAST_PASSPHRASE,
  cleanupTestTenant,
  configureVerifiedGateway,
  createTestTenant,
  preparePurchasableStore,
  type TestTenant,
} from './helpers/store-tenants'

const sendEmailMock = vi.mocked(sendEmail)
let tenant: TestTenant

async function paidOrderWithOutbox() {
  const product = await preparePurchasableStore(tenant)
  const { data: checkout, error: checkoutError } = await tenant.context.admin.rpc(
    'create_store_checkout',
    {
      p_workshop_id: tenant.workshopId,
      p_items: [{ product_id: product.id, quantity: 1 }],
      p_customer_name: 'Outbox Buyer',
      p_customer_phone: '0821234567',
      p_customer_email: 'outbox@example.invalid',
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
      p_pf_payment_id: `outbox-${randomUUID()}`,
      p_payment_status: 'COMPLETE',
      p_amount_gross_cents: Number(order.amount_cents),
      p_merchant_id: String(order.merchant_id),
      p_event_fingerprint: randomUUID(),
      p_payload_sha256: 'd'.repeat(64),
      p_sanitized_payload: {},
    },
  )
  if (confirmError) throw confirmError

  return {
    orderId: String(order.order_id),
    customerEmail: 'outbox@example.invalid',
  }
}

beforeEach(async () => {
  tenant = await createTestTenant('outbox')
  await configureVerifiedGateway(tenant)
  sendEmailMock.mockReset()
  sendEmailMock.mockResolvedValue({ success: true, messageId: 'mock-email' })
})

afterEach(async () => {
  await cleanupTestTenant(tenant)
})

describe.sequential('M3 email outbox', () => {
  it('sends once, uses VAT-free wording for a non-VAT workshop, and never repeats', async () => {
    const { orderId } = await paidOrderWithOutbox()

    const first = await processStoreNotificationOutbox(10, {
      workshopId: tenant.workshopId,
      orderId,
    })
    expect(first.sent).toBe(1)
    expect(sendEmailMock).toHaveBeenCalledTimes(1)
    const call = sendEmailMock.mock.calls[0][0]
    expect(call.html).not.toContain('VAT included')

    const second = await processStoreNotificationOutbox(10, {
      workshopId: tenant.workshopId,
      orderId,
    })
    expect(second.claimed).toBe(0)
    expect(sendEmailMock).toHaveBeenCalledTimes(1)

    const { data: row } = await tenant.context.admin
      .from('store_notification_outbox')
      .select('status, sent_at, attempt_count')
      .eq('workshop_id', tenant.workshopId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single()

    expect(row?.status).toBe('sent')
    expect(row?.sent_at).not.toBeNull()
    expect(row?.attempt_count).toBe(1)
  })

  it('reclaims stale sending rows but excludes fresh locks and max-attempt rows', async () => {
    const { orderId, customerEmail } = await paidOrderWithOutbox()
    const old = new Date(Date.now() - 10 * 60_000).toISOString()
    const now = new Date().toISOString()

    const { data: rows, error } = await tenant.context.admin
      .from('store_notification_outbox')
      .insert([
        {
          workshop_id: tenant.workshopId,
          order_id: orderId,
          event_type: 'order_ready_for_pickup',
          recipient_email: customerEmail,
          dedupe_key: `stale:${randomUUID()}`,
          status: 'sending',
          attempt_count: 1,
          created_at: old,
          updated_at: old,
        },
        {
          workshop_id: tenant.workshopId,
          order_id: orderId,
          event_type: 'order_ready_for_pickup',
          recipient_email: customerEmail,
          dedupe_key: `fresh:${randomUUID()}`,
          status: 'sending',
          attempt_count: 1,
          created_at: now,
          updated_at: now,
        },
        {
          workshop_id: tenant.workshopId,
          order_id: orderId,
          event_type: 'order_ready_for_pickup',
          recipient_email: customerEmail,
          dedupe_key: `capped:${randomUUID()}`,
          status: 'pending',
          attempt_count: 5,
          created_at: old,
          updated_at: old,
        },
      ])
      .select('id, dedupe_key')
    if (error) throw error

    const staleId = rows?.find((row) => row.dedupe_key.startsWith('stale:'))?.id
    const { data: claimed, error: claimError } = await tenant.context.admin.rpc(
      'claim_store_notification_outbox',
      {
        p_limit: 10,
        p_max_attempts: 5,
        p_stale_minutes: 5,
        p_workshop_id: tenant.workshopId,
      },
    )
    if (claimError) throw claimError

    const claimedIds = (Array.isArray(claimed) ? claimed : []).map(
      (row) => (row as Record<string, unknown>).id,
    )
    expect(claimedIds).toContain(staleId)
    expect(claimedIds).not.toContain(
      rows?.find((row) => row.dedupe_key.startsWith('fresh:'))?.id,
    )
    expect(claimedIds).not.toContain(
      rows?.find((row) => row.dedupe_key.startsWith('capped:'))?.id,
    )
  })
})
