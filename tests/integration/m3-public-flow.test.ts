import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendPayFastSignature } from '@/lib/payments/payfast-signature'
import type { PayFastFormField } from '@/lib/contracts/store'
import {
  createAdminVerificationCheckout,
  savePaymentConfig,
  verifyPaymentConfig,
} from '@/lib/server/store/payments'
import { getPublicStorefront } from '@/lib/server/store/public-catalog'
import { createPublicCheckout } from '@/lib/server/store/public-checkout'
import {
  exchangeGuestAccess,
  getGuestOrderStatus,
} from '@/lib/server/store/guest-access'
import { createAdminProduct } from '@/lib/server/store/products'
import {
  getAdminOrderDetail,
  listAdminOrders,
  transitionAdminOrderFulfillment,
} from '@/lib/server/store/orders'
import { processPayFastItn } from '@/lib/server/store/payfast-webhook'
import {
  TEST_PAYFAST_MERCHANT_ID,
  TEST_PAYFAST_PASSPHRASE,
  cleanupTestTenant,
  configureVerifiedGateway,
  createTestTenant,
  preparePurchasableStore,
  productInput,
  type TestTenant,
} from './helpers/store-tenants'

let tenant: TestTenant
let otherTenant: TestTenant
const originalSlug = process.env.NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG

function itnBody(fields: PayFastFormField[], passphrase: string): string {
  return new URLSearchParams(
    appendPayFastSignature(fields, passphrase).map((entry) => [
      entry.name,
      entry.value,
    ]),
  ).toString()
}

function verificationFields(input: {
  mPaymentId: string
  merchantId: string
  amount?: string
  pfPaymentId?: string
}) {
  return [
    { name: 'm_payment_id', value: input.mPaymentId },
    { name: 'pf_payment_id', value: input.pfPaymentId ?? `pf-${randomUUID()}` },
    { name: 'payment_status', value: 'COMPLETE' },
    { name: 'item_name', value: 'Gateway verification' },
    { name: 'amount_gross', value: input.amount ?? '5.00' },
    { name: 'amount_fee', value: '-0.10' },
    { name: 'amount_net', value: '4.90' },
    { name: 'name_first', value: 'Gateway' },
    { name: 'name_last', value: 'Verification' },
    { name: 'email_address', value: 'gateway-verification@autofield.invalid' },
    { name: 'merchant_id', value: input.merchantId },
  ] satisfies PayFastFormField[]
}

async function createPendingStoreOrder(inputTenant: TestTenant) {
  const product = await preparePurchasableStore(inputTenant)
  const { data, error } = await inputTenant.context.admin.rpc(
    'create_store_checkout',
    {
      p_workshop_id: inputTenant.workshopId,
      p_items: [{ product_id: product.id, quantity: 1 }],
      p_customer_name: 'M3 Test Buyer',
      p_customer_phone: '0821234567',
      p_customer_email: 'm3-buyer@example.invalid',
      p_customer_note: null,
      p_idempotency_key: randomUUID(),
      p_request_hash: 'a'.repeat(64),
      p_guest_token_hash: `\\x${'ab'.repeat(32)}`,
    },
  )
  if (error) throw error
  const checkout = data as Record<string, unknown>

  return {
    product,
    orderId: String(checkout.order_id),
    attemptId: String(checkout.attempt_id),
    amountCents: Number(checkout.amount_cents),
    merchantId: String(checkout.merchant_id),
    mPaymentId: String(checkout.m_payment_id),
    orderNumber: String(checkout.order_number),
  }
}

beforeEach(async () => {
  tenant = await createTestTenant('primary')
  otherTenant = await createTestTenant('other')
  process.env.NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG = tenant.slug
})

afterEach(async () => {
  process.env.NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG = originalSlug
  await cleanupTestTenant(tenant)
  await cleanupTestTenant(otherTenant)
})

describe.sequential('M3 verification checkout and ITN', () => {
  it('runs verification checkout through ITN and verification without stock or pickup side effects', async () => {
    await savePaymentConfig(tenant.context, 'sandbox', {
      merchantId: TEST_PAYFAST_MERCHANT_ID,
      merchantKey: 'M3-test-merchant-key',
      passphrase: TEST_PAYFAST_PASSPHRASE,
    })

    const checkout = await createAdminVerificationCheckout(
      tenant.context,
      'sandbox',
    )
    const mPaymentId = checkout.payment.fields.find(
      (field) => field.name === 'm_payment_id',
    )?.value
    expect(mPaymentId).toBeTruthy()
    expect(
      checkout.payment.fields.some((field) => field.name === 'passphrase'),
    ).toBe(false)
    expect(checkout.payment.fields.at(-1)?.name).toBe('signature')

    const fields = verificationFields({
      mPaymentId: mPaymentId!,
      merchantId: TEST_PAYFAST_MERCHANT_ID,
    })
    const pfPaymentId = fields.find((field) => field.name === 'pf_payment_id')!
      .value
    const fetchImpl = vi.fn(async () =>
      new Response('VALID', { status: 200 }),
    ) as unknown as typeof fetch

    const result = await processPayFastItn(
      itnBody(fields, TEST_PAYFAST_PASSPHRASE),
      {
        sourceIp: '197.97.145.150',
        fetchImpl,
      },
    )

    expect(result.status).toBe(200)
    expect(result.outcome).toBe('processed')

    const { data: order } = await tenant.context.admin
      .from('store_orders')
      .select('order_kind, payment_status')
      .eq('id', checkout.orderId)
      .eq('workshop_id', tenant.workshopId)
      .maybeSingle()
    expect(order).toMatchObject({
      order_kind: 'gateway_verification',
      payment_status: 'paid',
    })

    const [items, inventory, outbox] = await Promise.all([
      tenant.context.admin
        .from('store_order_items')
        .select('id', { count: 'exact', head: true })
        .eq('order_id', checkout.orderId),
      tenant.context.admin
        .from('store_inventory_events')
        .select('id', { count: 'exact', head: true })
        .eq('order_id', checkout.orderId),
      tenant.context.admin
        .from('store_notification_outbox')
        .select('id', { count: 'exact', head: true })
        .eq('order_id', checkout.orderId),
    ])
    expect(items.count ?? 0).toBe(0)
    expect(inventory.count ?? 0).toBe(0)
    expect(outbox.count ?? 0).toBe(0)

    const verification = await verifyPaymentConfig(tenant.context, 'sandbox', {
      checkoutOrderId: checkout.orderId,
      merchantReference: pfPaymentId,
      confirmedReceived: true,
    })
    expect(verification.isVerified).toBe(true)
    expect(verification.verifiedOrderId).toBe(checkout.orderId)

    const adminOrders = await listAdminOrders(tenant.context, {
      page: 1,
      pageSize: 10,
    })
    expect(
      adminOrders.items.some((item) => item.orderId === checkout.orderId),
    ).toBe(false)

    await expect(
      transitionAdminOrderFulfillment(tenant.context, checkout.orderId, {
        from: 'not_ready',
        to: 'preparing',
        expectedVersion: 2,
      }),
    ).rejects.toMatchObject({ status: 422 })

    const detail = await getAdminOrderDetail(tenant.context, checkout.orderId)
    expect(detail.paymentStatus).toBe('paid')
  })

  it('returns public storefront data and public checkout rejects price and tenant tampering', async () => {
    const product = await preparePurchasableStore(tenant)
    const otherProduct = await createAdminProduct(
      otherTenant.context,
      productInput('foreign'),
    )

    const storefront = await getPublicStorefront({})
    expect(storefront.storeEnabled).toBe(true)
    expect(storefront.checkoutEnabled).toBe(true)
    expect(storefront.workshop.slug).toBe(tenant.slug)
    expect(storefront.items.map((item) => item.id)).toContain(product.id)
    expect(storefront.vat.isRegistered).toBe(false)

    const request = {
      items: [{ productId: product.id, quantity: 1 }],
      customer: {
        name: 'Public Buyer',
        phone: '0821234567',
        email: 'public@example.invalid',
      },
      acceptedStorePolicy: true as const,
      idempotencyKey: randomUUID(),
    }

    const first = await createPublicCheckout(request)
    expect(first.response.orderId).toBeTruthy()
    expect(
      first.response.payment.fields.some((field) => field.name === 'passphrase'),
    ).toBe(false)
    const returnUrl = first.response.payment.fields.find(
      (field) => field.name === 'return_url',
    )?.value
    expect(returnUrl).not.toContain(first.response.guestAccessToken)

    expect(
      await getGuestOrderStatus({
        orderId: first.response.orderId,
        cookieToken: first.response.guestAccessToken,
      }),
    ).toMatchObject({
      orderId: first.response.orderId,
      paymentStatus: 'pending',
    })

    const replay = await createPublicCheckout(request)
    expect(replay.response.orderId).toBe(first.response.orderId)
    expect(replay.response.guestAccessToken).not.toBe(
      first.response.guestAccessToken,
    )

    await expect(
      getGuestOrderStatus({
        orderId: first.response.orderId,
        cookieToken: first.response.guestAccessToken,
      }),
    ).rejects.toMatchObject({ status: 403 })

    await expect(
      getGuestOrderStatus({
        orderId: first.response.orderId,
        cookieToken: replay.response.guestAccessToken,
      }),
    ).resolves.toMatchObject({ orderId: first.response.orderId })

    await expect(
      exchangeGuestAccess(
        first.response.orderId,
        replay.response.guestAccessToken,
      ),
    ).resolves.toHaveProperty('expiresAt')

    await expect(
      getGuestOrderStatus({ orderId: first.response.orderId }),
    ).rejects.toMatchObject({ status: 403 })

    await expect(
      createPublicCheckout({
        ...request,
        items: [{ productId: product.id, quantity: 2 }],
      }),
    ).rejects.toMatchObject({ status: 409 })

    await expect(
      createPublicCheckout({
        ...request,
        idempotencyKey: randomUUID(),
        items: [{ productId: otherProduct.id, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ status: 422 })

    await tenant.context.admin
      .from('business_settings')
      .update({ store_enabled: false })
      .eq('workshop_id', tenant.workshopId)
    const disabled = await getPublicStorefront({})
    expect(disabled.storeEnabled).toBe(false)
    expect(disabled.items).toHaveLength(0)
  })

  it('handles invalid signatures, INVALID S2S, network failures and amount mismatches safely', async () => {
    const order = await createPendingStoreOrder(tenant)
    const fetchValid = vi.fn(async () =>
      new Response('VALID', { status: 200 }),
    ) as unknown as typeof fetch

    const fields = verificationFields({
      mPaymentId: order.mPaymentId,
      merchantId: order.merchantId,
      amount: '100.00',
    })

    const invalidSignature = await processPayFastItn(
      itnBody(fields, 'wrong-passphrase'),
      {
        sourceIp: '197.97.145.150',
        fetchImpl: fetchValid,
      },
    )
    expect(invalidSignature.status).toBe(401)

    const fetchInvalid = vi.fn(async () =>
      new Response('INVALID', { status: 200 }),
    ) as unknown as typeof fetch
    const explicitInvalid = await processPayFastItn(
      itnBody(fields, TEST_PAYFAST_PASSPHRASE),
      {
        sourceIp: '197.97.145.150',
        fetchImpl: fetchInvalid,
      },
    )
    expect(explicitInvalid.status).toBe(403)

    const fetchTimeout = vi.fn(async () => {
      throw new Error('timeout')
    }) as unknown as typeof fetch
    const networkFailure = await processPayFastItn(
      itnBody(fields, TEST_PAYFAST_PASSPHRASE),
      {
        sourceIp: '197.97.145.150',
        fetchImpl: fetchTimeout,
      },
    )
    expect(networkFailure.status).toBe(502)

    const invalidSource = await processPayFastItn(
      itnBody(fields, TEST_PAYFAST_PASSPHRASE),
      {
        sourceIp: '127.0.0.1',
        fetchImpl: fetchValid,
      },
    )
    expect(invalidSource.status).toBe(403)
    expect(invalidSource.reason).toBe('invalid_source_ip')

    const mismatchFields = verificationFields({
      mPaymentId: order.mPaymentId,
      merchantId: order.merchantId,
      amount: '99.99',
    })
    const mismatch = await processPayFastItn(
      itnBody(mismatchFields, TEST_PAYFAST_PASSPHRASE),
      {
        sourceIp: '197.97.145.150',
        fetchImpl: fetchValid,
      },
    )

    expect(mismatch.status).toBe(200)
    expect(mismatch.outcome).toBe('payment_review_required')
    expect(
      await tenant.context.admin
        .from('store_products')
        .select('stock_qty')
        .eq('id', order.product.id)
        .single(),
    ).toMatchObject({ data: { stock_qty: 5 } })
  })

  it('processes a valid ITN exactly once and handles late payment review after cancellation', async () => {
    const order = await createPendingStoreOrder(tenant)
    const fetchValid = vi.fn(async () =>
      new Response('VALID', { status: 200 }),
    ) as unknown as typeof fetch
    const fields = verificationFields({
      mPaymentId: order.mPaymentId,
      merchantId: order.merchantId,
      amount: '100.00',
    })
    const body = itnBody(fields, TEST_PAYFAST_PASSPHRASE)

    const first = await processPayFastItn(body, {
      sourceIp: '197.97.145.150',
      fetchImpl: fetchValid,
    })
    const duplicate = await processPayFastItn(body, {
      sourceIp: '197.97.145.150',
      fetchImpl: fetchValid,
    })

    expect(first.outcome).toBe('processed')
    expect(duplicate.outcome).toBe('duplicate')
    expect(
      await tenant.context.admin
        .from('store_products')
        .select('stock_qty')
        .eq('id', order.product.id)
        .single(),
    ).toMatchObject({ data: { stock_qty: 4 } })

    const conflictingFields = verificationFields({
      mPaymentId: order.mPaymentId,
      merchantId: order.merchantId,
      amount: '100.00',
      pfPaymentId: `conflict-${randomUUID()}`,
    })
    const conflict = await processPayFastItn(
      itnBody(conflictingFields, TEST_PAYFAST_PASSPHRASE),
      {
        sourceIp: '197.97.145.150',
        fetchImpl: fetchValid,
      },
    )
    expect(conflict.outcome).toBe('payment_review_required')
    expect(
      await tenant.context.admin
        .from('store_products')
        .select('stock_qty')
        .eq('id', order.product.id)
        .single(),
    ).toMatchObject({ data: { stock_qty: 4 } })

    const pending = await createPendingStoreOrder(tenant)
    await tenant.context.admin.rpc('cancel_store_order', {
      p_workshop_id: tenant.workshopId,
      p_order_id: pending.orderId,
      p_expected_version: 1,
      p_reason: 'Cancelled for test',
      p_actor_user_id: null,
    })
    const lateFields = verificationFields({
      mPaymentId: pending.mPaymentId,
      merchantId: pending.merchantId,
      amount: '100.00',
    })
    const late = await processPayFastItn(
      itnBody(lateFields, TEST_PAYFAST_PASSPHRASE),
      {
        sourceIp: '197.97.145.150',
        fetchImpl: fetchValid,
      },
    )
    expect(late.outcome).toBe('payment_review_required')
    expect(
      await tenant.context.admin
        .from('store_products')
        .select('stock_qty')
        .eq('id', pending.product.id)
        .single(),
    ).toMatchObject({ data: { stock_qty: 5 } })
  })
})
