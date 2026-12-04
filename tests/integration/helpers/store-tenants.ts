import { randomUUID } from 'node:crypto'
import { createSuperAdminClient } from '@/lib/super-admin'
import type { StoreAdminContext } from '@/lib/server/store/admin-auth'
import { savePaymentConfig } from '@/lib/server/store/payments'
import { createAdminProduct } from '@/lib/server/store/products'
import { updateStoreSettings } from '@/lib/server/store/settings'

export type TestTenant = {
  context: StoreAdminContext
  userId: string
  workshopId: string
  slug: string
  email: string
}

export function productInput(label: string) {
  return {
    slug: `m3-${label}-${randomUUID().slice(0, 8)}`,
    sku: `M3-${label}-${randomUUID().slice(0, 8)}`,
    name: `M3 ${label} Product`,
    category: 'Test Parts',
    description: 'M3 integration test product',
    fitmentNotes: 'Test fitment',
    imageUrl: null,
    priceCents: 10000,
    stockQty: 5,
    lowStockThreshold: 2,
    isActive: true,
    isFeatured: true,
  }
}

export async function createTestTenant(label: string): Promise<TestTenant> {
  const admin = createSuperAdminClient()
  const email = `m3-${label}-${randomUUID()}@example.invalid`
  const { data: created, error: userError } = await admin.auth.admin.createUser({
    email,
    password: `M3Test-${randomUUID()}-Aa1!`,
    email_confirm: true,
  })

  if (userError || !created.user) {
    throw new Error(`Could not create M3 test auth user: ${userError?.message}`)
  }

  const userId = created.user.id
  const workshopId = randomUUID()
  const slug = `m3-${label}-${workshopId.slice(0, 8)}`

  const { error: workshopError } = await admin.from('workshops').insert({
    id: workshopId,
    name: `M3 ${label} Workshop`,
    slug,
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
    site_name: `M3 ${label} Workshop`,
    company_name: `M3 ${label} Workshop`,
    address: '1 M3 Test Road',
    business_hours: 'Mon-Fri 08:00-17:00',
    contact_email: email,
    phone: '0821234567',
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
    slug,
    email,
    context: {
      userId,
      workshopId,
      role: 'admin',
      admin,
    },
  }
}

export async function cleanupTestTenant(tenant: TestTenant) {
  const admin = tenant.context.admin
  const { data: uploaded } = await admin.storage
    .from('assets')
    .list(`${tenant.workshopId}/store-products`, { limit: 100 })
  if (uploaded?.length) {
    await admin.storage
      .from('assets')
      .remove(
        uploaded.map(
          (file) => `${tenant.workshopId}/store-products/${file.name}`,
        ),
      )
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
    const { error } = await admin
      .from(table)
      .delete()
      .eq('workshop_id', tenant.workshopId)
    if (error) throw error
  }

  const { error: workshopError } = await admin
    .from('workshops')
    .delete()
    .eq('id', tenant.workshopId)
  if (workshopError) throw workshopError

  const { error: userError } = await admin.auth.admin.deleteUser(tenant.userId)
  if (userError) throw userError
}

export async function configureVerifiedGateway(tenant: TestTenant) {
  const config = await savePaymentConfig(tenant.context, 'sandbox', {
    merchantId: '10000100',
    merchantKey: 'M3-test-merchant-key',
    passphrase: 'M3-test-passphrase',
  })

  const { data: stored, error: lookupError } = await tenant.context.admin
    .from('workshop_payment_configs')
    .select('id, config_version')
    .eq('workshop_id', tenant.workshopId)
    .eq('mode', 'sandbox')
    .single()
  if (lookupError) throw lookupError

  const { error } = await tenant.context.admin
    .from('workshop_payment_configs')
    .update({ verified_at: new Date().toISOString() })
    .eq('id', stored.id)
  if (error) throw error

  return { ...config, id: stored.id, config_version: stored.config_version }
}

export async function preparePurchasableStore(tenant: TestTenant) {
  await configureVerifiedGateway(tenant)
  const product = await createAdminProduct(tenant.context, productInput('public'))
  await updateStoreSettings(tenant.context, { checkoutEnabled: true })
  return product
}

export const TEST_PAYFAST_PASSPHRASE = 'M3-test-passphrase'
export const TEST_PAYFAST_MERCHANT_ID = '10000100'
