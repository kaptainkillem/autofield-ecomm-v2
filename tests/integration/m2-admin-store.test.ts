import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSuperAdminClient } from '@/lib/super-admin'
import type { StoreAdminContext } from '@/lib/server/store/admin-auth'
import { StoreDomainError } from '@/lib/server/store/errors'
import {
  getStoreSettingsStatus,
  updateStoreSettings,
} from '@/lib/server/store/settings'
import {
  listPaymentConfigs,
  savePaymentConfig,
  verifyPaymentConfig,
} from '@/lib/server/store/payments'
import {
  adjustAdminProductStock,
  createAdminProduct,
  getAdminProduct,
  listAdminProducts,
  softDeleteAdminProduct,
  updateAdminProduct,
  uploadAdminProductImage,
  validateProductImage,
} from '@/lib/server/store/products'
import {
  cancelAdminOrder,
  getAdminOrderDetail,
  listAdminOrders,
  resolveAdminOrderOffline,
  transitionAdminOrderFulfillment,
} from '@/lib/server/store/orders'

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',
  'base64',
)

type Tenant = {
  context: StoreAdminContext
  userId: string
  workshopId: string
  email: string
}

let tenants: Tenant[] = []

function productInput(label: string) {
  return {
    slug: `m2-${label}-${randomUUID().slice(0, 8)}`,
    sku: `M2-${label}-${randomUUID().slice(0, 8)}`,
    name: `M2 ${label} Product`,
    category: 'Test Parts',
    description: 'Integration test product',
    fitmentNotes: 'Test fitment',
    imageUrl: null,
    priceCents: 10000,
    stockQty: 5,
    lowStockThreshold: 2,
    isActive: true,
    isFeatured: false,
  }
}

async function createTenant(label: string): Promise<Tenant> {
  const admin = createSuperAdminClient()
  const email = `m2-${label}-${randomUUID()}@example.invalid`
  const { data: created, error: userError } = await admin.auth.admin.createUser({
    email,
    password: `M2Test-${randomUUID()}-Aa1!`,
    email_confirm: true,
  })

  if (userError || !created.user) {
    throw new Error(`Could not create test auth user: ${userError?.message}`)
  }

  const userId = created.user.id
  const workshopId = randomUUID()

  const { error: workshopError } = await admin.from('workshops').insert({
    id: workshopId,
    name: `M2 ${label} Workshop`,
    slug: `m2-${label}-${workshopId.slice(0, 8)}`,
    owner_id: userId,
    status: 'active',
  })
  if (workshopError) throw workshopError

  const { error: profileError } = await admin
    .from('profiles')
    .update({ role: 'admin', workshop_id: workshopId })
    .eq('id', userId)
  if (profileError) throw profileError

  const { error: settingsError } = await admin.from('business_settings').insert({
    workshop_id: workshopId,
    site_name: `M2 ${label} Workshop`,
    company_name: `M2 ${label} Workshop`,
    address: '1 M2 Test Road',
    business_hours: 'Mon-Fri 08:00-17:00',
    contact_email: email,
    store_enabled: true,
    checkout_enabled: false,
    payfast_active_mode: 'sandbox',
    is_vat_registered: false,
    vat_number: null,
    vat_rate_bps: 0,
    store_pickup_instructions: 'Bring the order number.',
    store_return_policy: 'Returns handled at the workshop.',
  })
  if (settingsError) throw settingsError

  return {
    userId,
    workshopId,
    email,
    context: {
      userId,
      workshopId,
      role: 'admin',
      admin,
    },
  }
}

async function cleanupTenant(tenant: Tenant) {
  const admin = tenant.context.admin
  const workshopId = tenant.workshopId

  const { data: uploaded } = await admin.storage
    .from('assets')
    .list(`${workshopId}/store-products`, { limit: 100 })
  if (uploaded?.length) {
    await admin.storage
      .from('assets')
      .remove(uploaded.map((file) => `${workshopId}/store-products/${file.name}`))
  }

  for (const table of [
    'store_notification_outbox',
    'store_payment_events',
    'store_inventory_events',
    'store_order_events',
    'store_payment_attempts',
    'store_order_items',
    'store_orders',
    'workshop_payment_configs',
    'store_products',
    'store_workshop_counters',
    'business_settings',
  ] as const) {
    const { error } = await admin.from(table).delete().eq('workshop_id', workshopId)
    if (error) throw error
  }

  const { error: workshopError } = await admin
    .from('workshops')
    .delete()
    .eq('id', workshopId)
  if (workshopError) throw workshopError

  const { error: userError } = await admin.auth.admin.deleteUser(tenant.userId)
  if (userError) throw userError
}

async function configureVerifiedGateway(tenant: Tenant) {
  const config = await savePaymentConfig(tenant.context, 'sandbox', {
    merchantId: '10000100',
    merchantKey: 'M2-test-merchant-key',
    passphrase: 'M2-test-passphrase',
  })

  const { data: stored, error: lookupError } = await tenant.context.admin
    .from('workshop_payment_configs')
    .select('id')
    .eq('workshop_id', tenant.workshopId)
    .eq('mode', 'sandbox')
    .single()
  if (lookupError) throw lookupError

  const { error } = await tenant.context.admin
    .from('workshop_payment_configs')
    .update({ verified_at: new Date().toISOString() })
    .eq('id', stored.id)
    .eq('workshop_id', tenant.workshopId)
  if (error) throw error

  return { ...config, id: stored.id }
}

async function createPaidOrder(tenant: Tenant) {
  await configureVerifiedGateway(tenant)
  const product = await createAdminProduct(tenant.context, productInput('order'))
  await updateStoreSettings(tenant.context, {
    checkoutEnabled: true,
  })

  const { data: checkout, error: checkoutError } = await tenant.context.admin.rpc(
    'create_store_checkout',
    {
      p_workshop_id: tenant.workshopId,
      p_items: [{ product_id: product.id, quantity: 1 }],
      p_customer_name: 'M2 Test Buyer',
      p_customer_phone: '0821234567',
      p_customer_email: 'm2-buyer@example.invalid',
      p_customer_note: null,
      p_idempotency_key: randomUUID(),
      p_request_hash: 'a'.repeat(64),
      p_guest_token_hash: `\\x${'ab'.repeat(32)}`,
    },
  )
  if (checkoutError) throw checkoutError

  const result = checkout as Record<string, unknown>
  const pfPaymentId = `m2-pf-${randomUUID()}`
  const { data: confirmation, error: confirmError } = await tenant.context.admin.rpc(
    'confirm_store_order_payment',
    {
      p_workshop_id: tenant.workshopId,
      p_attempt_id: String(result.attempt_id),
      p_pf_payment_id: pfPaymentId,
      p_payment_status: 'COMPLETE',
      p_amount_gross_cents: Number(result.amount_cents),
      p_merchant_id: String(result.merchant_id),
      p_event_fingerprint: randomUUID(),
      p_payload_sha256: 'b'.repeat(64),
      p_sanitized_payload: {},
    },
  )
  if (confirmError) throw confirmError
  if ((confirmation as Record<string, unknown>).outcome !== 'processed') {
    throw new Error('Test payment was not processed')
  }

  return {
    orderId: String(result.order_id),
    attemptId: String(result.attempt_id),
    pfPaymentId,
    product,
  }
}

beforeEach(async () => {
  tenants = [await createTenant('a'), await createTenant('b')]
})

afterEach(async () => {
  for (const tenant of tenants) {
    await cleanupTenant(tenant)
  }
  tenants = []
})

describe.sequential('M2 admin store services', () => {
  it('keeps products tenant-isolated and requires atomic stock changes', async () => {
    const [a, b] = tenants
    const product = await createAdminProduct(a.context, productInput('product'))

    expect((await getAdminProduct(a.context, product.id)).id).toBe(product.id)

    await expect(getAdminProduct(b.context, product.id)).rejects.toMatchObject({
      status: 404,
    })
    await expect(
      updateAdminProduct(b.context, product.id, { name: 'Hijacked' }),
    ).rejects.toMatchObject({ status: 404 })

    const listB = await listAdminProducts(b.context, {
      page: 1,
      pageSize: 10,
    })
    expect(listB.items).toHaveLength(0)

    await expect(
      createAdminProduct(a.context, {
        ...productInput('duplicate'),
        slug: product.slug,
        sku: product.sku,
      }),
    ).rejects.toMatchObject({ status: 409 })

    await expect(
      updateAdminProduct(a.context, product.id, { stockQty: 99 }),
    ).rejects.toMatchObject({ status: 422 })

    const adjusted = await adjustAdminProductStock(a.context, product.id, {
      delta: -2,
      reason: 'Test stock decrement',
      expectedStockQty: 5,
    })
    expect(adjusted.stockQty).toBe(3)
    expect(adjusted.inventoryEvent.delta).toBe(-2)

    await expect(
      adjustAdminProductStock(a.context, product.id, {
        delta: -4,
        reason: 'Too much',
        expectedStockQty: 3,
      }),
    ).rejects.toMatchObject({ status: 422 })

    await expect(
      adjustAdminProductStock(b.context, product.id, {
        delta: 1,
        reason: 'Cross tenant',
      }),
    ).rejects.toMatchObject({ status: 404 })

    const deleted = await softDeleteAdminProduct(a.context, product.id)
    expect(deleted.deletedAt).not.toBeNull()
    expect(deleted.isActive).toBe(false)
  })

  it('validates settings prerequisites and blocks live mode when disabled', async () => {
    const [a, b] = tenants

    await expect(
      updateStoreSettings(a.context, { isVatRegistered: true, vatNumber: null }),
    ).rejects.toMatchObject({ status: 422 })

    await expect(
      updateStoreSettings(a.context, { payfastActiveMode: 'live' }),
    ).rejects.toMatchObject({ status: 422 })

    await expect(
      updateStoreSettings(a.context, { checkoutEnabled: true }),
    ).rejects.toMatchObject({ status: 422 })

    const statusBefore = await getStoreSettingsStatus(a.context)
    expect(statusBefore.activationChecklist.ready).toBe(false)
    expect(statusBefore.gatewayVerified).toBe(false)

    await configureVerifiedGateway(a)
    await createAdminProduct(a.context, productInput('settings'))
    const statusAfter = await updateStoreSettings(a.context, {
      checkoutEnabled: true,
    })
    expect(statusAfter.activationChecklist.ready).toBe(true)
    expect(statusAfter.settings.checkoutEnabled).toBe(true)

    const statusB = await getStoreSettingsStatus(b.context)
    expect(statusB.settings.checkoutEnabled).toBe(false)
  })

  it('encrypts secrets, masks metadata and clears verification on credential edits', async () => {
    const [a, b] = tenants
    const saved = await savePaymentConfig(a.context, 'sandbox', {
      merchantId: '10000100',
      merchantKey: 'secret-merchant-key',
      passphrase: 'secret-passphrase',
    })

    expect(saved.hasMerchantKey).toBe(true)
    expect(saved.hasPassphrase).toBe(true)
    expect(saved.isVerified).toBe(false)
    expect(JSON.stringify(saved)).not.toContain('secret-merchant-key')
    expect(JSON.stringify(saved)).not.toContain('secret-passphrase')

    const stored = await a.context.admin
      .from('workshop_payment_configs')
      .select('encrypted_merchant_key, encrypted_passphrase, config_version')
      .eq('workshop_id', a.workshopId)
      .eq('mode', 'sandbox')
      .single()

    expect(stored.data?.encrypted_merchant_key).not.toContain('secret-merchant-key')
    expect(stored.data?.encrypted_passphrase).not.toContain('secret-passphrase')

    await a.context.admin
      .from('workshop_payment_configs')
      .update({ verified_at: new Date().toISOString() })
      .eq('workshop_id', a.workshopId)
      .eq('mode', 'sandbox')
    await a.context.admin
      .from('business_settings')
      .update({ checkout_enabled: true })
      .eq('workshop_id', a.workshopId)

    const retained = await savePaymentConfig(a.context, 'sandbox', {
      merchantId: '10000100',
      merchantKey: '',
      passphrase: '',
    })
    expect(retained.configVersion).toBe(stored.data?.config_version)
    expect(retained.isVerified).toBe(true)

    const changed = await savePaymentConfig(a.context, 'sandbox', {
      merchantId: '10000100',
      merchantKey: 'replacement-key',
    })
    expect(changed.configVersion).toBe((stored.data?.config_version ?? 0) + 1)
    expect(changed.isVerified).toBe(false)

    const settings = await a.context.admin
      .from('business_settings')
      .select('checkout_enabled')
      .eq('workshop_id', a.workshopId)
      .single()
    expect(settings.data?.checkout_enabled).toBe(false)

    const listB = await listPaymentConfigs(b.context)
    expect(listB.configs).toHaveLength(0)
  })

  it('verifies a paid order against the current configuration version', async () => {
    const [a] = tenants
    const config = await configureVerifiedGateway(a)
    const product = await createAdminProduct(a.context, productInput('verify'))
    await updateStoreSettings(a.context, { checkoutEnabled: true })

    const { data: checkout, error } = await a.context.admin.rpc(
      'create_store_checkout',
      {
        p_workshop_id: a.workshopId,
        p_items: [{ product_id: product.id, quantity: 1 }],
        p_customer_name: 'Verify Buyer',
        p_customer_phone: '0821234567',
        p_customer_email: 'verify@example.invalid',
        p_customer_note: null,
        p_idempotency_key: randomUUID(),
        p_request_hash: 'c'.repeat(64),
        p_guest_token_hash: `\\x${'cd'.repeat(32)}`,
      },
    )
    if (error) throw error

    const checkoutData = checkout as Record<string, unknown>
    const pfPaymentId = `verify-${randomUUID()}`
    const { error: confirmError } = await a.context.admin.rpc(
      'confirm_store_order_payment',
      {
        p_workshop_id: a.workshopId,
        p_attempt_id: String(checkoutData.attempt_id),
        p_pf_payment_id: pfPaymentId,
        p_payment_status: 'COMPLETE',
        p_amount_gross_cents: Number(checkoutData.amount_cents),
        p_merchant_id: String(checkoutData.merchant_id),
        p_event_fingerprint: randomUUID(),
        p_payload_sha256: 'd'.repeat(64),
        p_sanitized_payload: {},
      },
    )
    if (confirmError) throw confirmError

    await a.context.admin
      .from('store_orders')
      .update({ order_kind: 'gateway_verification' })
      .eq('id', String(checkoutData.order_id))
      .eq('workshop_id', a.workshopId)

    await a.context.admin
      .from('workshop_payment_configs')
      .update({ verified_at: null })
      .eq('id', config.id)

    const verified = await verifyPaymentConfig(a.context, 'sandbox', {
      checkoutOrderId: String(checkoutData.order_id),
      merchantReference: pfPaymentId,
      confirmedReceived: true,
    })
    expect(verified.isVerified).toBe(true)
    expect(verified.verifiedOrderId).toBe(String(checkoutData.order_id))
  })

  it('enforces order tenant isolation, optimistic versions, resolution and cancellation', async () => {
    const [a, b] = tenants
    const paid = await createPaidOrder(a)

    await expect(getAdminOrderDetail(b.context, paid.orderId)).rejects.toMatchObject({
      status: 404,
    })
    await expect(
      transitionAdminOrderFulfillment(b.context, paid.orderId, {
        from: 'not_ready',
        to: 'preparing',
        expectedVersion: 2,
      }),
    ).rejects.toMatchObject({ status: 404 })

    const initial = await getAdminOrderDetail(a.context, paid.orderId)
    expect(initial.paymentStatus).toBe('paid')
    expect(initial.items).toHaveLength(1)

    const preparing = await transitionAdminOrderFulfillment(a.context, paid.orderId, {
      from: 'not_ready',
      to: 'preparing',
      expectedVersion: initial.version,
      note: 'Started preparing',
    })
    expect(preparing.fulfillmentStatus).toBe('preparing')

    await expect(
      transitionAdminOrderFulfillment(a.context, paid.orderId, {
        from: 'not_ready',
        to: 'preparing',
        expectedVersion: initial.version,
      }),
    ).rejects.toMatchObject({ status: 409 })

    const ready = await transitionAdminOrderFulfillment(a.context, paid.orderId, {
      from: 'preparing',
      to: 'ready_for_pickup',
      expectedVersion: preparing.version,
    })
    expect(ready.fulfillmentStatus).toBe('ready_for_pickup')

    const resolved = await resolveAdminOrderOffline(a.context, paid.orderId, {
      resolutionStatus: 'refunded_offline',
      offlineRefundCents: 5000,
      note: 'Resolved in store',
      expectedVersion: ready.version,
    })
    expect(resolved.resolutionStatus).toBe('refunded_offline')
    expect(resolved.offlineRefundCents).toBe(5000)
    expect(resolved.paymentStatus).toBe('paid')

    const list = await listAdminOrders(a.context, {
      page: 1,
      pageSize: 10,
      paymentStatus: 'paid',
    })
    expect(list.items.map((item) => item.orderId)).toContain(paid.orderId)

    const pendingProduct = await createAdminProduct(a.context, productInput('cancel'))
    const { data: pendingCheckout, error } = await a.context.admin.rpc(
      'create_store_checkout',
      {
        p_workshop_id: a.workshopId,
        p_items: [{ product_id: pendingProduct.id, quantity: 1 }],
        p_customer_name: 'Cancel Buyer',
        p_customer_phone: '0821234567',
        p_customer_email: 'cancel@example.invalid',
        p_customer_note: null,
        p_idempotency_key: randomUUID(),
        p_request_hash: 'e'.repeat(64),
        p_guest_token_hash: `\\x${'ef'.repeat(32)}`,
      },
    )
    if (error) throw error
    const pending = pendingCheckout as Record<string, unknown>

    const cancelled = await cancelAdminOrder(a.context, String(pending.order_id), {
      reason: 'Customer requested cancellation',
      expectedVersion: 1,
    })
    expect(cancelled.cancelledAt).not.toBeNull()
    expect(cancelled.cancellationReason).toContain('Customer')
  })

  it('validates image bytes, uploads only under the tenant path and cleans up', async () => {
    const [a, b] = tenants

    expect(validateProductImage(PNG_1X1, 'image/png')).toEqual({ extension: 'png' })
    expect(() => validateProductImage(Buffer.from('not an image'), 'image/png')).toThrow(
      StoreDomainError,
    )
    expect(() => validateProductImage(PNG_1X1, 'image/jpeg')).toThrow(StoreDomainError)
    expect(() =>
      validateProductImage(Buffer.alloc(5 * 1024 * 1024 + 1), 'image/png'),
    ).toThrow(StoreDomainError)

    const uploadedA = await uploadAdminProductImage(
      a.context,
      PNG_1X1,
      'image/png',
    )
    expect(uploadedA.path.startsWith(`${a.workshopId}/store-products/`)).toBe(true)

    const uploadedB = await uploadAdminProductImage(
      b.context,
      PNG_1X1,
      'image/png',
    )
    expect(uploadedB.path.startsWith(`${b.workshopId}/store-products/`)).toBe(true)
    expect(uploadedB.path.startsWith(`${a.workshopId}/`)).toBe(false)

    const cleanup = await a.context.admin.storage
      .from('assets')
      .remove([uploadedA.path, uploadedB.path])
    expect(cleanup.error).toBeNull()
  })
})
