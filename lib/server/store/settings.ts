import {
  storeSettingsStatusSchema,
  type StoreSettingsDTO,
  type StoreSettingsPatch,
  type StoreSettingsStatusDTO,
} from '@/lib/contracts/store'
import type { Tables } from '@/types/database'
import { StoreDomainError } from '@/lib/server/store/errors'
import type { StoreAdminContext } from '@/lib/server/store/admin-auth'

type BusinessSettingsRow = Tables<'business_settings'>

const FALLBACK_ADDRESS = 'Contact the workshop for pickup details.'
const FALLBACK_HOURS = 'Contact the workshop for business hours.'
const FALLBACK_PICKUP = 'Contact the workshop before collecting your order.'
const FALLBACK_RETURN =
  'Returns, exchanges and refunds are handled directly with the workshop.'

function mapSettings(row: BusinessSettingsRow): StoreSettingsDTO {
  return {
    storeEnabled: row.store_enabled,
    checkoutEnabled: row.checkout_enabled,
    payfastActiveMode:
      row.payfast_active_mode === 'live' ? 'live' : 'sandbox',
    isVatRegistered: row.is_vat_registered,
    vatNumber: row.is_vat_registered ? row.vat_number : null,
    vatRateBps: row.vat_rate_bps === 1500 ? 1500 : 0,
    pickupAddress: row.address?.trim() || FALLBACK_ADDRESS,
    businessHours: row.business_hours?.trim() || FALLBACK_HOURS,
    pickupInstructions:
      row.store_pickup_instructions?.trim() || FALLBACK_PICKUP,
    returnPolicy: row.store_return_policy?.trim() || FALLBACK_RETURN,
    updatedAt: row.updated_at ?? new Date().toISOString(),
  }
}

async function loadSettingsRow(
  context: StoreAdminContext,
): Promise<BusinessSettingsRow> {
  const { data, error } = await context.admin
    .from('business_settings')
    .select('*')
    .eq('workshop_id', context.workshopId)
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new StoreDomainError(
      'NOT_FOUND',
      'Store settings do not exist for this workshop.',
      404,
    )
  }

  return data
}

export function isPickupConfigured(row: BusinessSettingsRow): boolean {
  return Boolean(
    row.address?.trim() &&
      row.business_hours?.trim() &&
      row.store_pickup_instructions?.trim(),
  )
}

export function isReturnPolicyConfigured(row: BusinessSettingsRow): boolean {
  return Boolean(row.store_return_policy?.trim())
}

export function isVatConfigured(row: BusinessSettingsRow): boolean {
  if (row.is_vat_registered) {
    return row.vat_rate_bps === 1500 && Boolean(row.vat_number?.trim())
  }
  return row.vat_rate_bps === 0
}

async function activeProductCount(context: StoreAdminContext): Promise<number> {
  const { count, error } = await context.admin
    .from('store_products')
    .select('id', { count: 'exact', head: true })
    .eq('workshop_id', context.workshopId)
    .eq('is_active', true)
    .is('deleted_at', null)

  if (error) throw error
  return count ?? 0
}

async function isGatewayVerified(
  context: StoreAdminContext,
  mode: string,
): Promise<boolean> {
  const { data, error } = await context.admin
    .from('workshop_payment_configs')
    .select('verified_at')
    .eq('workshop_id', context.workshopId)
    .eq('provider', 'payfast')
    .eq('mode', mode)
    .maybeSingle()

  if (error) throw error
  return Boolean(data?.verified_at)
}

export function buildActivationChecklist(input: {
  gatewayVerified: boolean
  pickupDetailsConfigured: boolean
  returnPolicyConfigured: boolean
  vatConfigured: boolean
  hasActiveProduct: boolean
}) {
  const ready =
    input.gatewayVerified &&
    input.pickupDetailsConfigured &&
    input.returnPolicyConfigured &&
    input.vatConfigured &&
    input.hasActiveProduct

  return {
    gatewayVerified: input.gatewayVerified,
    pickupDetailsConfigured: input.pickupDetailsConfigured,
    returnPolicyConfigured: input.returnPolicyConfigured,
    vatConfigured: input.vatConfigured,
    hasActiveProduct: input.hasActiveProduct,
    ready,
  }
}

export async function getStoreSettingsStatus(
  context: StoreAdminContext,
): Promise<StoreSettingsStatusDTO> {
  const row = await loadSettingsRow(context)
  const [gatewayVerified, products] = await Promise.all([
    isGatewayVerified(context, row.payfast_active_mode),
    activeProductCount(context),
  ])

  const activationChecklist = buildActivationChecklist({
    gatewayVerified,
    pickupDetailsConfigured: isPickupConfigured(row),
    returnPolicyConfigured: isReturnPolicyConfigured(row),
    vatConfigured: isVatConfigured(row),
    hasActiveProduct: products > 0,
  })

  return storeSettingsStatusSchema.parse({
    settings: mapSettings(row),
    gatewayVerified,
    activationChecklist,
  })
}

export async function updateStoreSettings(
  context: StoreAdminContext,
  patch: StoreSettingsPatch,
): Promise<StoreSettingsStatusDTO> {
  const current = await loadSettingsRow(context)

  const isVatRegistered =
    patch.isVatRegistered ?? current.is_vat_registered
  const vatNumber = isVatRegistered
    ? (patch.vatNumber ?? current.vat_number)
    : null
  const vatRateBps = isVatRegistered ? 1500 : 0

  if (isVatRegistered) {
    if (patch.vatRateBps !== undefined && patch.vatRateBps !== 1500) {
      throw new StoreDomainError(
        'VALIDATION_ERROR',
        'A VAT-registered workshop must use a 1500 bps VAT rate.',
        422,
        { vatRateBps: ['Registered VAT vendors must use 1500 bps.'] },
      )
    }
    if (!vatNumber?.trim()) {
      throw new StoreDomainError(
        'VALIDATION_ERROR',
        'A VAT number is required for a VAT-registered workshop.',
        422,
        { vatNumber: ['VAT number is required when VAT registered.'] },
      )
    }
  } else if (patch.vatRateBps !== undefined && patch.vatRateBps !== 0) {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'A non-VAT workshop must use a zero VAT rate.',
      422,
      { vatRateBps: ['Non-VAT vendors must use 0 bps.'] },
    )
  }

  const nextMode =
    patch.payfastActiveMode ?? current.payfast_active_mode
  if (
    nextMode === 'live' &&
    process.env.PAYFAST_ALLOW_LIVE !== 'true'
  ) {
    throw new StoreDomainError(
      'FORBIDDEN',
      'Live PayFast mode is disabled in this environment.',
      422,
      { payfastActiveMode: ['Live mode is not permitted in this environment.'] },
    )
  }

  const proposed: BusinessSettingsRow = {
    ...current,
    store_enabled: patch.storeEnabled ?? current.store_enabled,
    checkout_enabled: patch.checkoutEnabled ?? current.checkout_enabled,
    payfast_active_mode: nextMode,
    is_vat_registered: isVatRegistered,
    vat_number: vatNumber,
    vat_rate_bps: vatRateBps,
    address: patch.pickupAddress ?? current.address,
    business_hours: patch.businessHours ?? current.business_hours,
    store_pickup_instructions:
      patch.pickupInstructions ?? current.store_pickup_instructions,
    store_return_policy:
      patch.returnPolicy ?? current.store_return_policy,
  }

  if (proposed.checkout_enabled) {
    const [gatewayVerified, products] = await Promise.all([
      isGatewayVerified(context, proposed.payfast_active_mode),
      activeProductCount(context),
    ])
    const checklist = buildActivationChecklist({
      gatewayVerified,
      pickupDetailsConfigured: isPickupConfigured(proposed),
      returnPolicyConfigured: isReturnPolicyConfigured(proposed),
      vatConfigured: isVatConfigured(proposed),
      hasActiveProduct: products > 0,
    })

    if (!proposed.store_enabled || !checklist.ready) {
      throw new StoreDomainError(
        'CONFLICT',
        'Checkout cannot be enabled until all activation prerequisites are met.',
        422,
        {
          checkoutEnabled: [
            !proposed.store_enabled
              ? 'Store must be enabled first.'
              : 'Complete the activation checklist first.',
          ],
          activationChecklist: [
            JSON.stringify(checklist),
          ],
        },
      )
    }
  }

  const update: Record<string, unknown> = {
    store_enabled: proposed.store_enabled,
    checkout_enabled: proposed.checkout_enabled,
    payfast_active_mode: proposed.payfast_active_mode,
    is_vat_registered: proposed.is_vat_registered,
    vat_number: proposed.vat_number,
    vat_rate_bps: proposed.vat_rate_bps,
    updated_at: new Date().toISOString(),
  }

  if (patch.pickupAddress !== undefined) {
    update.address = patch.pickupAddress.trim()
  }
  if (patch.businessHours !== undefined) {
    update.business_hours = patch.businessHours.trim()
  }
  if (patch.pickupInstructions !== undefined) {
    update.store_pickup_instructions = patch.pickupInstructions.trim()
  }
  if (patch.returnPolicy !== undefined) {
    update.store_return_policy = patch.returnPolicy.trim()
  }

  const { error } = await context.admin
    .from('business_settings')
    .update(update as never)
    .eq('workshop_id', context.workshopId)

  if (error) throw error

  return getStoreSettingsStatus(context)
}
