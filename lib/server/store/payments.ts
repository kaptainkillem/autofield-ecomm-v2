import { createHash } from 'node:crypto'
import {
  type CheckoutResponse,
  type PaymentConfigListDTO,
  type PaymentConfigMetadataDTO,
  type PaymentConfigWriteInput,
  type PaymentVerificationInput,
  paymentModeSchema,
} from '@/lib/contracts/store'
import {
  MerchantCryptoError,
  encryptMerchantCredential,
  loadMerchantCredentialKeyringFromEnv,
} from '@/lib/payments/crypto'
import {
  generateGuestAccessToken,
  hashBufferToPostgresBytea,
  hashGuestAccessToken,
} from '@/lib/payments/guest-token'
import { buildSignedPayFastCheckout } from '@/lib/payments/payfast-checkout'
import type { StoreAdminContext } from '@/lib/server/store/admin-auth'
import { StoreDomainError } from '@/lib/server/store/errors'
import type { Tables } from '@/types/database'

type PaymentConfigRow = Tables<'workshop_payment_configs'>

function mapMetadata(row: PaymentConfigRow): PaymentConfigMetadataDTO {
  return {
    provider: 'payfast',
    mode: row.mode === 'live' ? 'live' : 'sandbox',
    merchantId: row.merchant_id,
    hasMerchantKey: Boolean(row.encrypted_merchant_key),
    hasPassphrase: Boolean(row.encrypted_passphrase),
    configVersion: row.config_version,
    isVerified: Boolean(row.verified_at),
    verifiedAt: row.verified_at,
    verifiedOrderId: row.verified_order_id,
    updatedAt: row.updated_at,
  }
}

async function getActiveMode(context: StoreAdminContext): Promise<'sandbox' | 'live'> {
  const { data, error } = await context.admin
    .from('business_settings')
    .select('payfast_active_mode')
    .eq('workshop_id', context.workshopId)
    .maybeSingle()

  if (error) throw error
  return data?.payfast_active_mode === 'live' ? 'live' : 'sandbox'
}

async function getConfig(
  context: StoreAdminContext,
  mode: 'sandbox' | 'live',
): Promise<PaymentConfigRow | null> {
  const { data, error } = await context.admin
    .from('workshop_payment_configs')
    .select('*')
    .eq('workshop_id', context.workshopId)
    .eq('provider', 'payfast')
    .eq('mode', mode)
    .maybeSingle()

  if (error) throw error
  return data
}

export async function listPaymentConfigs(
  context: StoreAdminContext,
): Promise<PaymentConfigListDTO> {
  const activeMode = await getActiveMode(context)
  const { data, error } = await context.admin
    .from('workshop_payment_configs')
    .select('*')
    .eq('workshop_id', context.workshopId)
    .eq('provider', 'payfast')
    .order('mode', { ascending: true })

  if (error) throw error

  return {
    activeMode,
    configs: (data ?? []).map(mapMetadata),
  }
}

export async function savePaymentConfig(
  context: StoreAdminContext,
  mode: 'sandbox' | 'live',
  input: PaymentConfigWriteInput,
): Promise<PaymentConfigMetadataDTO> {
  const existing = await getConfig(context, mode)
  const merchantKey = input.merchantKey?.trim() || undefined
  const passphrase = input.passphrase || undefined

  if (!existing && (!merchantKey || !passphrase)) {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'Merchant key and passphrase are required for a new configuration.',
      422,
      {
        merchantKey: merchantKey ? [] : ['Merchant key is required.'],
        passphrase: passphrase ? [] : ['Passphrase is required.'],
      },
    )
  }

  const merchantChanged =
    !existing ||
    existing.merchant_id !== input.merchantId ||
    Boolean(merchantKey) ||
    Boolean(passphrase)

  let encryptedMerchantKey = existing?.encrypted_merchant_key
  let encryptedPassphrase = existing?.encrypted_passphrase

  if (merchantKey || passphrase) {
    let keyring
    try {
      keyring = loadMerchantCredentialKeyringFromEnv()
    } catch (error) {
      if (error instanceof MerchantCryptoError) {
        throw new StoreDomainError(
          'INTERNAL_ERROR',
          'Merchant credential encryption is not configured.',
          500,
        )
      }
      throw error
    }

    if (merchantKey) {
      encryptedMerchantKey = encryptMerchantCredential(
        merchantKey,
        {
          workshopId: context.workshopId,
          provider: 'payfast',
          mode,
          field: 'merchant_key',
        },
        keyring,
      )
    }

    if (passphrase) {
      encryptedPassphrase = encryptMerchantCredential(
        passphrase,
        {
          workshopId: context.workshopId,
          provider: 'payfast',
          mode,
          field: 'passphrase',
        },
        keyring,
      )
    }
  }

  if (!encryptedMerchantKey || !encryptedPassphrase) {
    throw new StoreDomainError(
      'INTERNAL_ERROR',
      'Payment configuration could not be prepared.',
      500,
    )
  }

  const configVersion = merchantChanged
    ? (existing?.config_version ?? 0) + 1
    : existing?.config_version ?? 1

  const payload = {
    workshop_id: context.workshopId,
    provider: 'payfast' as const,
    mode,
    merchant_id: input.merchantId,
    encrypted_merchant_key: encryptedMerchantKey,
    encrypted_passphrase: encryptedPassphrase,
    config_version: configVersion,
    verified_at: merchantChanged ? null : existing?.verified_at ?? null,
    verified_by: merchantChanged ? null : existing?.verified_by ?? null,
    verified_order_id: merchantChanged ? null : existing?.verified_order_id ?? null,
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await context.admin
    .from('workshop_payment_configs')
    .upsert(payload, { onConflict: 'workshop_id,provider,mode' })
    .select('*')
    .single()

  if (error) throw error

  if (merchantChanged) {
    const activeMode = await getActiveMode(context)
    if (activeMode === mode) {
      const { error: disableError } = await context.admin
        .from('business_settings')
        .update({ checkout_enabled: false } as never)
        .eq('workshop_id', context.workshopId)

      if (disableError) throw disableError
    }
  }

  return mapMetadata(data)
}

export async function verifyPaymentConfig(
  context: StoreAdminContext,
  mode: 'sandbox' | 'live',
  input: PaymentVerificationInput,
): Promise<PaymentConfigMetadataDTO> {
  const config = await getConfig(context, mode)
  if (!config) {
    throw new StoreDomainError(
      'NOT_FOUND',
      'Payment configuration not found for this mode.',
      404,
    )
  }

  const { data: order, error: orderError } = await context.admin
    .from('store_orders')
    .select('id, order_kind, payment_status, gateway_payment_id, total_cents, workshop_id')
    .eq('id', input.checkoutOrderId)
    .eq('workshop_id', context.workshopId)
    .maybeSingle()

  if (orderError) throw orderError
  if (!order || order.payment_status !== 'paid') {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'Verification requires a paid order from this workshop.',
      422,
    )
  }
  if (order.order_kind !== 'gateway_verification') {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'Verification requires a gateway_verification order.',
      422,
    )
  }

  if (
    !order.gateway_payment_id ||
    order.gateway_payment_id !== input.merchantReference
  ) {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'The merchant reference does not match the paid order.',
      422,
    )
  }

  const { data: attempt, error: attemptError } = await context.admin
    .from('store_payment_attempts')
    .select('id, order_id, payment_config_id, config_version, mode, workshop_id')
    .eq('order_id', order.id)
    .eq('workshop_id', context.workshopId)
    .eq('payment_config_id', config.id)
    .eq('config_version', config.config_version)
    .eq('mode', mode)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (attemptError) throw attemptError
  if (!attempt) {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'No payment attempt matches the current configuration version.',
      422,
    )
  }

  const { data: event, error: eventError } = await context.admin
    .from('store_payment_events')
    .select('id')
    .eq('order_id', order.id)
    .eq('attempt_id', attempt.id)
    .eq('workshop_id', context.workshopId)
    .eq('merchant_id', config.merchant_id)
    .eq('amount_gross_cents', order.total_cents)
    .eq('processing_outcome', 'processed')
    .eq('signature_verified', true)
    .eq('source_verified', true)
    .eq('server_confirmed', true)
    .limit(1)
    .maybeSingle()

  if (eventError) throw eventError
  if (!event) {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'No fully verified ITN event matches this order and configuration.',
      422,
    )
  }

  const { data, error } = await context.admin
    .from('workshop_payment_configs')
    .update({
      verified_at: new Date().toISOString(),
      verified_by: context.userId,
      verified_order_id: order.id,
    } as never)
    .eq('id', config.id)
    .eq('workshop_id', context.workshopId)
    .select('*')
    .single()

  if (error) throw error
  return mapMetadata(data)
}

export function parsePaymentMode(value: string) {
  const parsed = paymentModeSchema.safeParse(value)
  if (!parsed.success) {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'Payment mode must be sandbox or live.',
      422,
    )
  }
  return parsed.data
}

export async function createAdminVerificationCheckout(
  context: StoreAdminContext,
  mode: 'sandbox' | 'live',
): Promise<CheckoutResponse> {
  if (mode === 'live' && process.env.PAYFAST_ALLOW_LIVE !== 'true') {
    throw new StoreDomainError(
      'FORBIDDEN',
      'Live PayFast mode is disabled in this environment.',
      403,
    )
  }

  const config = await getConfig(context, mode)
  if (!config) {
    throw new StoreDomainError(
      'NOT_FOUND',
      'Save a payment configuration for this mode first.',
      404,
    )
  }

  const guestToken = generateGuestAccessToken()
  const guestTokenHash = hashGuestAccessToken(guestToken)
  const amountCents = 500
  const idempotencyKey = `verification:${context.workshopId}:${mode}:${config.config_version}`
  const requestHash = createHash('sha256')
    .update(`gateway-verification:${mode}:${config.config_version}`, 'utf8')
    .digest('hex')

  const { data: rpc, error } = await context.admin.rpc(
    'create_payment_verification_checkout',
    {
      p_workshop_id: context.workshopId,
      p_mode: mode,
      p_amount_cents: amountCents,
      p_idempotency_key: idempotencyKey,
      p_request_hash: requestHash,
      p_guest_token_hash: hashBufferToPostgresBytea(guestTokenHash),
    },
  )

  if (error) throw error
  const result = (rpc ?? {}) as Record<string, unknown>

  if (result.ok !== true) {
    const reason = String(result.reason ?? 'verification_checkout_failed')
    if (reason === 'config_already_verified') {
      throw new StoreDomainError(
        'CONFLICT',
        'This payment configuration is already verified.',
        409,
      )
    }
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'The verification checkout could not be created.',
      422,
    )
  }

  const modeFromResult = result.mode === 'live' ? 'live' : 'sandbox'
  const payment = await buildSignedPayFastCheckout({
    context,
    config,
    orderId: String(result.order_id),
    orderNumber: String(result.order_number),
    amountCents: Number(result.amount_cents),
    customerName: 'Gateway verification',
    customerEmail: 'gateway-verification@autofield.invalid',
    mPaymentId: String(result.m_payment_id),
    mode: modeFromResult,
  })

  return {
    orderId: String(result.order_id),
    orderNumber: String(result.order_number),
    guestAccessToken: guestToken,
    paymentExpiresAt: String(result.payment_expires_at),
    payment,
  }
}
