import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getGuestOrderStatus } from '@/lib/server/store/guest-access'
import {
  getAdminOrderDetail,
  listAdminOrders,
  reconcileAdminOrder,
} from '@/lib/server/store/orders'
import { listPaymentConfigs } from '@/lib/server/store/payments'
import { createAdminProduct } from '@/lib/server/store/products'
import { createPublicCheckout } from '@/lib/server/store/public-checkout'
import {
  getAdminStoreSalesSummary,
  resolveSalesSummaryDateRange,
} from '@/lib/server/store/sales-summary'
import {
  getStoreSettingsStatus,
  updateStoreSettings,
} from '@/lib/server/store/settings'
import {
  cleanupTestTenant,
  configureVerifiedGateway,
  createTestTenant,
  preparePurchasableStore,
  productInput,
  type TestTenant,
} from './helpers/store-tenants'
import { databaseQuery } from './helpers/management-sql'

let tenant: TestTenant
let otherTenant: TestTenant
const originalSlug = process.env.NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG

type CheckoutRow = {
  order_id: string
  attempt_id: string
  amount_cents: number
  merchant_id: string
  m_payment_id: string
  order_number: string
}

async function createPendingOrder(
  inputTenant: TestTenant,
  productId: string,
  quantity = 1,
): Promise<CheckoutRow> {
  const { data, error } = await inputTenant.context.admin.rpc(
    'create_store_checkout',
    {
      p_workshop_id: inputTenant.workshopId,
      p_items: [{ product_id: productId, quantity }],
      p_customer_name: 'M5 Test Buyer',
      p_customer_phone: '0821234567',
      p_customer_email: 'm5-buyer@example.invalid',
      p_customer_note: null,
      p_idempotency_key: randomUUID(),
      p_request_hash: 'e'.repeat(64),
      p_guest_token_hash: `\\x${'ef'.repeat(32)}`,
    },
  )
  if (error) throw error
  return data as CheckoutRow
}

async function confirmCheckout(
  inputTenant: TestTenant,
  checkout: CheckoutRow,
  amountCents = checkout.amount_cents,
) {
  const { data, error } = await inputTenant.context.admin.rpc(
    'confirm_store_order_payment',
    {
      p_workshop_id: inputTenant.workshopId,
      p_attempt_id: checkout.attempt_id,
      p_pf_payment_id: `pf-${randomUUID()}`,
      p_payment_status: 'COMPLETE',
      p_amount_gross_cents: amountCents,
      p_merchant_id: checkout.merchant_id,
      p_event_fingerprint: `m5:${randomUUID()}`,
      p_payload_sha256: 'f'.repeat(64),
      p_sanitized_payload: {},
    },
  )
  if (error) throw error
  return data as Record<string, unknown>
}

async function insertVerifiedEvent(input: {
  tenant: TestTenant
  checkout: CheckoutRow
  marker: string
}) {
  const { data, error } = await input.tenant.context.admin
    .from('store_payment_events')
    .insert({
      workshop_id: input.tenant.workshopId,
      order_id: input.checkout.order_id,
      attempt_id: input.checkout.attempt_id,
      pf_payment_id: `pf-${randomUUID()}`,
      payment_status: 'COMPLETE',
      amount_gross_cents: input.checkout.amount_cents,
      merchant_id: input.checkout.merchant_id,
      event_fingerprint: `m5:${randomUUID()}`,
      payload_sha256: 'a'.repeat(64),
      signature_verified: true,
      source_verified: true,
      server_confirmed: true,
      processing_outcome: 'received',
      sanitized_payload: { raw_payload_marker: input.marker },
    } as never)
    .select('*')
    .single()

  if (error) throw error
  return data
}

async function orderVersion(inputTenant: TestTenant, orderId: string) {
  const { data, error } = await inputTenant.context.admin
    .from('store_orders')
    .select('version')
    .eq('id', orderId)
    .eq('workshop_id', inputTenant.workshopId)
    .single()
  if (error) throw error
  return Number(data.version)
}

async function updateOrder(
  inputTenant: TestTenant,
  orderId: string,
  patch: Record<string, unknown>,
) {
  const { error } = await inputTenant.context.admin
    .from('store_orders')
    .update(patch as never)
    .eq('id', orderId)
    .eq('workshop_id', inputTenant.workshopId)
  if (error) throw error
}

beforeEach(async () => {
  tenant = await createTestTenant('m5-primary')
  otherTenant = await createTestTenant('m5-other')
  process.env.NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG = tenant.slug
})

afterEach(async () => {
  process.env.NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG = originalSlug
  await cleanupTestTenant(tenant)
  await cleanupTestTenant(otherTenant)
})

describe.sequential('M5 sales summary', () => {
  it('computes paid sales, refunds and attention while excluding non-store states', async () => {
    const product = await preparePurchasableStore(tenant)
    await tenant.context.admin
      .from('store_products')
      .update({ stock_qty: 50 } as never)
      .eq('id', product.id)
      .eq('workshop_id', tenant.workshopId)

    const current = resolveSalesSummaryDateRange({})
    const currentStart = current.from.split('-').map(Number)
    const previousAnchor = new Date(
      Date.UTC(currentStart[0], currentStart[1] - 2, 15, 12),
    )
    const previous = resolveSalesSummaryDateRange({}, previousAnchor)

    const paidRefund = await createPendingOrder(tenant, product.id)
    await confirmCheckout(tenant, paidRefund)
    await updateOrder(tenant, paidRefund.order_id, {
      offline_refund_cents: 2500,
      resolution_status: 'refunded_offline',
    })

    const paidNoRefund = await createPendingOrder(tenant, product.id)
    await confirmCheckout(tenant, paidNoRefund)

    const previousMonth = await createPendingOrder(tenant, product.id)
    await confirmCheckout(tenant, previousMonth)
    await updateOrder(tenant, previousMonth.order_id, {
      paid_at: `${previous.from}T12:00:00+02:00`,
      needs_admin_attention: true,
      attention_reason: 'previous_month_attention',
    })

    const cancelled = await createPendingOrder(tenant, product.id)
    await confirmCheckout(tenant, cancelled)
    await updateOrder(tenant, cancelled.order_id, {
      cancelled_at: new Date().toISOString(),
      cancellation_reason: 'Excluded from sales summary',
      needs_admin_attention: true,
      attention_reason: 'cancelled_should_not_count',
    })

    const verification = await createPendingOrder(tenant, product.id)
    await confirmCheckout(tenant, verification)
    await updateOrder(tenant, verification.order_id, {
      order_kind: 'gateway_verification',
      needs_admin_attention: true,
      attention_reason: 'verification_should_not_count',
    })

    const pendingAttention = await createPendingOrder(tenant, product.id)
    await updateOrder(tenant, pendingAttention.order_id, {
      needs_admin_attention: true,
      attention_reason: 'stale_pending_payment:no_completed_itn',
    })

    const otherProduct = await preparePurchasableStore(otherTenant)
    const otherOrder = await createPendingOrder(otherTenant, otherProduct.id)
    await confirmCheckout(otherTenant, otherOrder)

    const currentSummary = await getAdminStoreSalesSummary(tenant.context, {
      from: current.from,
      to: current.to,
    })
    expect(currentSummary).toEqual({
      from: current.from,
      to: current.to,
      currency: 'ZAR',
      grossPaidCents: 20000,
      paidOrderCount: 2,
      offlineRefundedCents: 2500,
      netAfterOfflineRefundsCents: 17500,
      needsAttentionCount: 2,
    })

    expect(await getAdminStoreSalesSummary(tenant.context, {})).toEqual(
      currentSummary,
    )

    expect(
      await getAdminStoreSalesSummary(tenant.context, {
        from: previous.from,
        to: previous.to,
      }),
    ).toEqual({
      from: previous.from,
      to: previous.to,
      currency: 'ZAR',
      grossPaidCents: 10000,
      paidOrderCount: 1,
      offlineRefundedCents: 0,
      netAfterOfflineRefundsCents: 10000,
      needsAttentionCount: 2,
    })

    const otherSummary = await getAdminStoreSalesSummary(otherTenant.context, {})
    expect(otherSummary.grossPaidCents).toBe(10000)
    expect(otherSummary.paidOrderCount).toBe(1)
    expect(otherSummary.needsAttentionCount).toBe(0)
  })
})

describe.sequential('M5 concurrency hardening', () => {
  it('settles reversed multi-item oversell concurrently without deadlock', async () => {
    await configureVerifiedGateway(tenant)

    const firstProduct = await createAdminProduct(tenant.context, {
      ...productInput('oversell-a'),
      stockQty: 1,
    })
    const secondProduct = await createAdminProduct(tenant.context, {
      ...productInput('oversell-b'),
      stockQty: 1,
    })

    await updateStoreSettings(tenant.context, { checkoutEnabled: true })

    const { data: firstCheckout, error: firstError } =
      await tenant.context.admin.rpc('create_store_checkout', {
        p_workshop_id: tenant.workshopId,
        p_items: [
          { product_id: firstProduct.id, quantity: 1 },
          { product_id: secondProduct.id, quantity: 1 },
        ],
        p_customer_name: 'Oversell Buyer A',
        p_customer_phone: '0821234501',
        p_customer_email: 'oversell-a@example.invalid',
        p_customer_note: null,
        p_idempotency_key: randomUUID(),
        p_request_hash: '1'.repeat(64),
        p_guest_token_hash: `\\x${'12'.repeat(32)}`,
      })
    if (firstError) throw firstError

    const { data: secondCheckout, error: secondError } =
      await tenant.context.admin.rpc('create_store_checkout', {
        p_workshop_id: tenant.workshopId,
        p_items: [
          { product_id: secondProduct.id, quantity: 1 },
          { product_id: firstProduct.id, quantity: 1 },
        ],
        p_customer_name: 'Oversell Buyer B',
        p_customer_phone: '0821234502',
        p_customer_email: 'oversell-b@example.invalid',
        p_customer_note: null,
        p_idempotency_key: randomUUID(),
        p_request_hash: '2'.repeat(64),
        p_guest_token_hash: `\\x${'34'.repeat(32)}`,
      })
    if (secondError) throw secondError

    const [firstResult, secondResult] = await Promise.all([
      confirmCheckout(tenant, firstCheckout as CheckoutRow, 20000),
      confirmCheckout(tenant, secondCheckout as CheckoutRow, 20000),
    ])

    expect(firstResult.outcome).toBe('processed')
    expect(secondResult.outcome).toBe('processed')

    const { data: stocks, error: stockError } = await tenant.context.admin
      .from('store_products')
      .select('id, stock_qty')
      .in('id', [firstProduct.id, secondProduct.id])
      .eq('workshop_id', tenant.workshopId)
    if (stockError) throw stockError
    expect(stocks).toEqual(
      expect.arrayContaining([
        { id: firstProduct.id, stock_qty: 0 },
        { id: secondProduct.id, stock_qty: 0 },
      ]),
    )

    const { data: orders, error: ordersError } = await tenant.context.admin
      .from('store_orders')
      .select('id, needs_admin_attention, attention_reason')
      .in('id', [
        String((firstCheckout as CheckoutRow).order_id),
        String((secondCheckout as CheckoutRow).order_id),
      ])
      .eq('workshop_id', tenant.workshopId)
    if (ordersError) throw ordersError

    const flagged = (orders ?? []).filter((order) => order.needs_admin_attention)
    expect(flagged).toHaveLength(1)
    expect(flagged[0].attention_reason).toContain('Oversold')
  })
})

describe.sequential('M5 secret leakage sweep', () => {
  it('never returns encrypted credentials, passphrases, guest hashes or raw ITN payloads', async () => {
    const product = await preparePurchasableStore(tenant)

    const { data: storedConfig, error: configError } = await tenant.context.admin
      .from('workshop_payment_configs')
      .select('encrypted_merchant_key, encrypted_passphrase')
      .eq('workshop_id', tenant.workshopId)
      .eq('provider', 'payfast')
      .single()
    if (configError) throw configError

    const publicCheckout = await createPublicCheckout({
      items: [{ productId: product.id, quantity: 1 }],
      customer: {
        name: 'M5 Secret Buyer',
        phone: '0821234567',
        email: 'm5-secret@example.invalid',
      },
      acceptedStorePolicy: true,
      idempotencyKey: randomUUID(),
    })
    const rawGuestToken = publicCheckout.response.guestAccessToken
    const guestHashHex = publicCheckout.guestTokenHash.toString('hex')

    const guestStatus = await getGuestOrderStatus({
      orderId: publicCheckout.response.orderId,
      cookieToken: rawGuestToken,
    })

    const adminList = await listAdminOrders(tenant.context, {
      page: 1,
      pageSize: 20,
    })
    const adminDetail = await getAdminOrderDetail(
      tenant.context,
      publicCheckout.response.orderId,
    )

    const reconcileOrder = await createPendingOrder(tenant, product.id)
    const rawMarker = `raw-itn-${randomUUID()}`
    const event = await insertVerifiedEvent({
      tenant,
      checkout: reconcileOrder,
      marker: rawMarker,
    })
    const reconciliation = await reconcileAdminOrder(
      tenant.context,
      reconcileOrder.order_id,
      {
        action: 'reprocess_verified_event',
        paymentEventId: event.id,
        expectedVersion: await orderVersion(tenant, reconcileOrder.order_id),
        reason: 'Verified event replay for secret sweep',
      },
    )

    const settings = await getStoreSettingsStatus(tenant.context)
    const payments = await listPaymentConfigs(tenant.context)
    const salesSummary = await getAdminStoreSalesSummary(tenant.context, {})

    const forbiddenValues = [
      storedConfig.encrypted_merchant_key,
      storedConfig.encrypted_passphrase,
      'M3-test-passphrase',
      guestHashHex,
      `\\x${guestHashHex}`,
      rawMarker,
    ]

    const payloads: Array<[string, unknown]> = [
      ['settings', settings],
      ['payments', payments],
      ['checkout', publicCheckout.response],
      ['guest status', guestStatus],
      ['admin list', adminList],
      ['admin detail', adminDetail],
      ['reconciliation', reconciliation],
      ['sales summary', salesSummary],
    ]

    const forbiddenFieldNames = [
      'encrypted_merchant_key',
      'encryptedMerchantKey',
      'encrypted_passphrase',
      'encryptedPassphrase',
      'guest_access_token_hash',
      'guestAccessTokenHash',
      'sanitized_payload',
      'sanitizedPayload',
      'payload_sha256',
      'payloadSha256',
    ]

    for (const [label, payload] of payloads) {
      const serialized = JSON.stringify(payload)
      for (const forbidden of forbiddenValues) {
        expect(serialized, `${label} leaked a protected value`).not.toContain(
          forbidden,
        )
      }
      for (const field of forbiddenFieldNames) {
        expect(serialized, `${label} exposed ${field}`).not.toContain(field)
      }
      if (label !== 'checkout') {
        expect(serialized, `${label} leaked the raw guest token`).not.toContain(
          rawGuestToken,
        )
      }
    }
  })
})

describe.sequential('M5 V1 regression', () => {
  it('keeps V1 quotes, appointments and public settings intact and read-only', async () => {
    const [shape] = await databaseQuery<{
      quotes: boolean
      appointments: boolean
      invoices: boolean
      receipts: boolean
    }>(`
      select
        to_regclass('public.quotes') is not null as quotes,
        to_regclass('public.appointments') is not null as appointments,
        to_regclass('public.invoices') is not null as invoices,
        to_regclass('public.receipts') is not null as receipts;
    `)
    expect(shape).toEqual({
      quotes: true,
      appointments: true,
      invoices: true,
      receipts: true,
    })

    const columns = await databaseQuery<{ column_name: string }>(`
      select column_name
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'public_business_settings'
      order by ordinal_position;
    `)
    const names = columns.map((column) => column.column_name)
    expect(names).not.toContain('bank_name')
    expect(names).not.toContain('account_holder')
    expect(names).not.toContain('account_number')
    expect(names).not.toContain('branch_code')
    expect(names).toContain('vat_number')

    const before = await databaseQuery<{
      quotes: number
      appointments: number
      invoices: number
      receipts: number
    }>(`
      select
        (select count(*)::int from public.quotes) as quotes,
        (select count(*)::int from public.appointments) as appointments,
        (select count(*)::int from public.invoices) as invoices,
        (select count(*)::int from public.receipts) as receipts;
    `)

    await getAdminStoreSalesSummary(tenant.context, {})

    const after = await databaseQuery<{
      quotes: number
      appointments: number
      invoices: number
      receipts: number
    }>(`
      select
        (select count(*)::int from public.quotes) as quotes,
        (select count(*)::int from public.appointments) as appointments,
        (select count(*)::int from public.invoices) as invoices,
        (select count(*)::int from public.receipts) as receipts;
    `)

    expect(after).toEqual(before)
  })
})
