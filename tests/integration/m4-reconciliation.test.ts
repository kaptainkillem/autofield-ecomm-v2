import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PayFastFormField } from '@/lib/contracts/store'
import { appendPayFastSignature } from '@/lib/payments/payfast-signature'
import {
  cancelAdminOrder,
  getAdminOrderDetail,
  reconcileAdminOrder,
} from '@/lib/server/store/orders'
import { processPayFastItn } from '@/lib/server/store/payfast-webhook'
import { sweepStorePaymentExpiry } from '@/lib/server/store/reconciliation'
import {
  TEST_PAYFAST_MERCHANT_ID,
  TEST_PAYFAST_PASSPHRASE,
  cleanupTestTenant,
  createTestTenant,
  preparePurchasableStore,
  type TestTenant,
} from './helpers/store-tenants'

let tenant: TestTenant
let otherTenant: TestTenant

type PendingOrder = {
  orderId: string
  attemptId: string
  amountCents: number
  merchantId: string
  mPaymentId: string
  orderNumber: string
  productId: string
}

async function createPendingOrder(inputTenant: TestTenant): Promise<PendingOrder> {
  const product = await preparePurchasableStore(inputTenant)
  const { data, error } = await inputTenant.context.admin.rpc(
    'create_store_checkout',
    {
      p_workshop_id: inputTenant.workshopId,
      p_items: [{ product_id: product.id, quantity: 1 }],
      p_customer_name: 'M4 Test Buyer',
      p_customer_phone: '0821234567',
      p_customer_email: 'm4-buyer@example.invalid',
      p_customer_note: null,
      p_idempotency_key: randomUUID(),
      p_request_hash: 'a'.repeat(64),
      p_guest_token_hash: `\\x${'ab'.repeat(32)}`,
    },
  )
  if (error) throw error

  const checkout = data as Record<string, unknown>
  return {
    orderId: String(checkout.order_id),
    attemptId: String(checkout.attempt_id),
    amountCents: Number(checkout.amount_cents),
    merchantId: String(checkout.merchant_id),
    mPaymentId: String(checkout.m_payment_id),
    orderNumber: String(checkout.order_number),
    productId: product.id,
  }
}

async function insertVerifiedEvent(input: {
  tenant: TestTenant
  order: PendingOrder
  amountCents?: number
  pfPaymentId?: string
}) {
  const { data, error } = await input.tenant.context.admin
    .from('store_payment_events')
    .insert({
      workshop_id: input.tenant.workshopId,
      order_id: input.order.orderId,
      attempt_id: input.order.attemptId,
      pf_payment_id: input.pfPaymentId ?? `pf-${randomUUID()}`,
      payment_status: 'COMPLETE',
      amount_gross_cents: input.amountCents ?? input.order.amountCents,
      merchant_id: input.order.merchantId,
      event_fingerprint: `m4:${randomUUID()}`,
      payload_sha256: 'b'.repeat(64),
      signature_verified: true,
      source_verified: true,
      server_confirmed: true,
      processing_outcome: 'received',
      sanitized_payload: {},
    } as never)
    .select('*')
    .single()

  if (error) throw error
  return data
}

async function orderRow(inputTenant: TestTenant, orderId: string) {
  const { data, error } = await inputTenant.context.admin
    .from('store_orders')
    .select('*')
    .eq('id', orderId)
    .eq('workshop_id', inputTenant.workshopId)
    .single()
  if (error) throw error
  return data
}

async function stockQty(inputTenant: TestTenant, productId: string) {
  const { data, error } = await inputTenant.context.admin
    .from('store_products')
    .select('stock_qty')
    .eq('id', productId)
    .eq('workshop_id', inputTenant.workshopId)
    .single()
  if (error) throw error
  return data.stock_qty
}

function itnBody(fields: PayFastFormField[], passphrase: string): string {
  return new URLSearchParams(
    appendPayFastSignature(fields, passphrase).map((entry) => [
      entry.name,
      entry.value,
    ]),
  ).toString()
}

function completeItnFields(order: PendingOrder, amount?: string) {
  return [
    { name: 'm_payment_id', value: order.mPaymentId },
    { name: 'pf_payment_id', value: `pf-${randomUUID()}` },
    { name: 'payment_status', value: 'COMPLETE' },
    { name: 'item_name', value: `Order ${order.orderNumber}` },
    {
      name: 'amount_gross',
      value: amount ?? (order.amountCents / 100).toFixed(2),
    },
    { name: 'amount_fee', value: '-0.10' },
    { name: 'amount_net', value: '99.90' },
    { name: 'name_first', value: 'M4' },
    { name: 'name_last', value: 'Buyer' },
    { name: 'email_address', value: 'm4-buyer@example.invalid' },
    { name: 'merchant_id', value: order.merchantId },
  ] satisfies PayFastFormField[]
}

beforeEach(async () => {
  tenant = await createTestTenant('m4-primary')
  otherTenant = await createTestTenant('m4-other')
})

afterEach(async () => {
  await cleanupTestTenant(tenant)
  await cleanupTestTenant(otherTenant)
})

describe.sequential('M4 payment reconciliation and expiry', () => {
  it('reprocesses a fully verified event exactly once and writes audit plus outbox', async () => {
    const order = await createPendingOrder(tenant)
    const event = await insertVerifiedEvent({ tenant, order })
    const before = await orderRow(tenant, order.orderId)

    const result = await reconcileAdminOrder(tenant.context, order.orderId, {
      action: 'reprocess_verified_event',
      paymentEventId: event.id,
      expectedVersion: Number(before.version),
      reason: 'Replayed a verified sandbox ITN',
    })

    expect(result.outcome).toBe('processed')
    expect(result.order.paymentStatus).toBe('paid')
    expect(result.order.needsAdminAttention).toBe(false)
    expect(result.order.notifications.orderPaid?.status).toBe('pending')
    expect(await stockQty(tenant, order.productId)).toBe(4)

    const [inventory, events, outbox, storedEvent] = await Promise.all([
      tenant.context.admin
        .from('store_inventory_events')
        .select('reason, delta')
        .eq('order_id', order.orderId)
        .eq('workshop_id', tenant.workshopId),
      tenant.context.admin
        .from('store_order_events')
        .select('event_type, actor_user_id, metadata')
        .eq('order_id', order.orderId)
        .eq('workshop_id', tenant.workshopId),
      tenant.context.admin
        .from('store_notification_outbox')
        .select('event_type, status')
        .eq('order_id', order.orderId)
        .eq('workshop_id', tenant.workshopId),
      tenant.context.admin
        .from('store_payment_events')
        .select('processing_outcome')
        .eq('id', event.id)
        .single(),
    ])

    expect(inventory.data).toEqual([{ reason: 'order_reconciled', delta: -1 }])
    expect(events.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event_type: 'payment_reconciled',
          actor_user_id: tenant.userId,
        }),
      ]),
    )
    expect(outbox.data).toEqual([
      expect.objectContaining({ event_type: 'order_paid' }),
    ])
    expect(storedEvent.data?.processing_outcome).toBe('processed')

    await expect(
      reconcileAdminOrder(tenant.context, order.orderId, {
        action: 'reprocess_verified_event',
        paymentEventId: event.id,
        expectedVersion: result.order.version,
        reason: 'Replayed a verified sandbox ITN again',
      }),
    ).rejects.toMatchObject({ status: 422 })
    expect(await stockQty(tenant, order.productId)).toBe(4)
  })

  it('enforces tenant scope, optimistic concurrency and verified evidence', async () => {
    const order = await createPendingOrder(tenant)
    const event = await insertVerifiedEvent({ tenant, order })
    const before = await orderRow(tenant, order.orderId)

    await expect(
      reconcileAdminOrder(otherTenant.context, order.orderId, {
        action: 'reprocess_verified_event',
        paymentEventId: event.id,
        expectedVersion: Number(before.version),
        reason: 'Cross tenant attempt',
      }),
    ).rejects.toMatchObject({ status: 404 })

    await expect(
      reconcileAdminOrder(tenant.context, order.orderId, {
        action: 'reprocess_verified_event',
        paymentEventId: event.id,
        expectedVersion: Number(before.version) + 99,
        reason: 'Stale admin version',
      }),
    ).rejects.toMatchObject({ status: 409 })

    await expect(
      reconcileAdminOrder(tenant.context, order.orderId, {
        action: 'reprocess_verified_event',
        paymentEventId: randomUUID(),
        expectedVersion: Number(before.version),
        reason: 'Blind mark as paid must fail',
      }),
    ).rejects.toMatchObject({ status: 422 })

    expect((await orderRow(tenant, order.orderId)).payment_status).toBe('pending')
    expect(await stockQty(tenant, order.productId)).toBe(5)
  })

  it('rejects amount mismatches, conflicts, cancellation and expiry without stock movement', async () => {
    const mismatchOrder = await createPendingOrder(tenant)
    const mismatchEvent = await insertVerifiedEvent({
      tenant,
      order: mismatchOrder,
      amountCents: mismatchOrder.amountCents + 1,
    })
    const mismatchVersion = Number(
      (await orderRow(tenant, mismatchOrder.orderId)).version,
    )

    await expect(
      reconcileAdminOrder(tenant.context, mismatchOrder.orderId, {
        action: 'reprocess_verified_event',
        paymentEventId: mismatchEvent.id,
        expectedVersion: mismatchVersion,
        reason: 'Amount mismatch must not pay',
      }),
    ).rejects.toMatchObject({ status: 422 })
    expect(await stockQty(tenant, mismatchOrder.productId)).toBe(5)

    const conflictOrder = await createPendingOrder(tenant)
    const conflictPaymentId = `pf-${randomUUID()}`
    const conflictEvent = await insertVerifiedEvent({
      tenant,
      order: conflictOrder,
      pfPaymentId: conflictPaymentId,
    })
    const otherOrder = await createPendingOrder(tenant)
    await tenant.context.admin
      .from('store_orders')
      .update({ gateway_payment_id: conflictPaymentId } as never)
      .eq('id', otherOrder.orderId)
      .eq('workshop_id', tenant.workshopId)

    const conflictVersion = Number(
      (await orderRow(tenant, conflictOrder.orderId)).version,
    )
    await expect(
      reconcileAdminOrder(tenant.context, conflictOrder.orderId, {
        action: 'reprocess_verified_event',
        paymentEventId: conflictEvent.id,
        expectedVersion: conflictVersion,
        reason: 'Conflicting gateway id must not pay',
      }),
    ).rejects.toMatchObject({ status: 422 })
    expect(await stockQty(tenant, conflictOrder.productId)).toBe(5)

    const cancelledOrder = await createPendingOrder(tenant)
    const cancelledEvent = await insertVerifiedEvent({
      tenant,
      order: cancelledOrder,
    })
    await cancelAdminOrder(tenant.context, cancelledOrder.orderId, {
      expectedVersion: 1,
      reason: 'Cancelled before late payment',
    })
    const cancelledRow = await orderRow(tenant, cancelledOrder.orderId)

    await expect(
      reconcileAdminOrder(tenant.context, cancelledOrder.orderId, {
        action: 'reprocess_verified_event',
        paymentEventId: cancelledEvent.id,
        expectedVersion: Number(cancelledRow.version),
        reason: 'Cancelled order must not be reconciled paid',
      }),
    ).rejects.toMatchObject({ status: 422 })
    expect(await stockQty(tenant, cancelledOrder.productId)).toBe(5)

    const expiredOrder = await createPendingOrder(tenant)
    const expiredEvent = await insertVerifiedEvent({
      tenant,
      order: expiredOrder,
    })
    await tenant.context.admin
      .from('store_payment_attempts')
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() } as never)
      .eq('id', expiredOrder.attemptId)
      .eq('workshop_id', tenant.workshopId)
    const expiredVersion = Number(
      (await orderRow(tenant, expiredOrder.orderId)).version,
    )

    await expect(
      reconcileAdminOrder(tenant.context, expiredOrder.orderId, {
        action: 'reprocess_verified_event',
        paymentEventId: expiredEvent.id,
        expectedVersion: expiredVersion,
        reason: 'Expired attempt must not be reconciled paid',
      }),
    ).rejects.toMatchObject({ status: 422 })
    expect(await stockQty(tenant, expiredOrder.productId)).toBe(5)
  })

  it('acknowledges a review without altering payment history and audits the actor', async () => {
    const order = await createPendingOrder(tenant)
    await tenant.context.admin
      .from('store_orders')
      .update({
        payment_status: 'payment_review_required',
        needs_admin_attention: true,
        attention_reason: 'manual_test_review',
      } as never)
      .eq('id', order.orderId)
      .eq('workshop_id', tenant.workshopId)
    const before = await orderRow(tenant, order.orderId)

    const result = await reconcileAdminOrder(tenant.context, order.orderId, {
      action: 'acknowledge_review',
      expectedVersion: Number(before.version),
      reason: 'Reviewed against the merchant dashboard',
    })

    expect(result.outcome).toBe('review_acknowledged')
    expect(result.order.paymentStatus).toBe('payment_review_required')
    expect(result.order.needsAdminAttention).toBe(false)
    expect(result.order.attentionReason).toBeNull()

    const { data: events, error } = await tenant.context.admin
      .from('store_order_events')
      .select('event_type, actor_user_id, note')
      .eq('order_id', order.orderId)
      .eq('workshop_id', tenant.workshopId)
    if (error) throw error

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event_type: 'payment_review_acknowledged',
          actor_user_id: tenant.userId,
          note: 'Reviewed against the merchant dashboard',
        }),
      ]),
    )
  })

  it('routes a late ITN on an expired attempt to review with zero stock decrement', async () => {
    const order = await createPendingOrder(tenant)
    await tenant.context.admin
      .from('store_payment_attempts')
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() } as never)
      .eq('id', order.attemptId)
      .eq('workshop_id', tenant.workshopId)

    const fetchValid = vi.fn(async () =>
      new Response('VALID', { status: 200 }),
    ) as unknown as typeof fetch
    const result = await processPayFastItn(
      itnBody(completeItnFields(order), TEST_PAYFAST_PASSPHRASE),
      {
        sourceIp: '197.97.145.150',
        fetchImpl: fetchValid,
      },
    )

    expect(result.status).toBe(200)
    expect(result.outcome).toBe('payment_review_required')
    expect(result.reason).toBe('attempt_expired')

    const row = await orderRow(tenant, order.orderId)
    expect(row.payment_status).toBe('payment_review_required')
    expect(row.needs_admin_attention).toBe(true)
    expect(row.attention_reason).toContain('late_payment_after_attempt_expiry')
    expect(await stockQty(tenant, order.productId)).toBe(5)

    const [inventory, eventRows] = await Promise.all([
      tenant.context.admin
        .from('store_inventory_events')
        .select('id', { count: 'exact', head: true })
        .eq('order_id', order.orderId)
        .eq('workshop_id', tenant.workshopId),
      tenant.context.admin
        .from('store_payment_events')
        .select('processing_outcome')
        .eq('order_id', order.orderId)
        .eq('workshop_id', tenant.workshopId),
    ])
    expect(inventory.count ?? 0).toBe(0)
    expect(eventRows.data).toEqual([
      { processing_outcome: 'payment_review_required' },
    ])
  })

  it('marks expired attempts abandoned, flags stale orders and still reviews a later ITN', async () => {
    const order = await createPendingOrder(tenant)
    await Promise.all([
      tenant.context.admin
        .from('store_payment_attempts')
        .update({ expires_at: new Date(Date.now() - 60_000).toISOString() } as never)
        .eq('id', order.attemptId)
        .eq('workshop_id', tenant.workshopId),
      tenant.context.admin
        .from('store_orders')
        .update({ created_at: new Date(Date.now() - 7_200_000).toISOString() } as never)
        .eq('id', order.orderId)
        .eq('workshop_id', tenant.workshopId),
    ])

    const firstSweep = await sweepStorePaymentExpiry(60)
    expect(firstSweep.expiredAttempts).toBeGreaterThanOrEqual(1)
    expect(firstSweep.flaggedOrders).toBeGreaterThanOrEqual(1)

    const flagged = await orderRow(tenant, order.orderId)
    expect(flagged.needs_admin_attention).toBe(true)
    expect(flagged.attention_reason).toBe(
      'stale_pending_payment:attempt_expired',
    )

    const { data: attempt } = await tenant.context.admin
      .from('store_payment_attempts')
      .select('status')
      .eq('id', order.attemptId)
      .single()
    expect(attempt?.status).toBe('abandoned')

    const { data: audit } = await tenant.context.admin
      .from('store_order_events')
      .select('event_type')
      .eq('order_id', order.orderId)
      .eq('workshop_id', tenant.workshopId)
    expect(audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ event_type: 'payment_expiry_flagged' }),
      ]),
    )

    const secondSweep = await sweepStorePaymentExpiry(60)
    expect(secondSweep).toEqual({ expiredAttempts: 0, flaggedOrders: 0 })

    const fetchValid = vi.fn(async () =>
      new Response('VALID', { status: 200 }),
    ) as unknown as typeof fetch
    const late = await processPayFastItn(
      itnBody(completeItnFields(order), TEST_PAYFAST_PASSPHRASE),
      {
        sourceIp: '197.97.145.150',
        fetchImpl: fetchValid,
      },
    )

    expect(late.status).toBe(200)
    expect(late.outcome).toBe('payment_review_required')
    expect(await stockQty(tenant, order.productId)).toBe(5)
    expect((await orderRow(tenant, order.orderId)).payment_status).toBe(
      'payment_review_required',
    )

    // Keep the configured merchant id referenced so the ITN cannot silently
    // fall back to another test tenant's configuration.
    expect(order.merchantId).toBe(TEST_PAYFAST_MERCHANT_ID)
  })
})
