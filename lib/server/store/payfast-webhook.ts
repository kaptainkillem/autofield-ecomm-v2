import { createHash } from 'node:crypto'
import { decryptMerchantCredential, loadMerchantCredentialKeyringFromEnv } from '@/lib/payments/crypto'
import {
  parsePayFastAmountToCents,
  parsePayFastItnBody,
  payFastItnSignatureString,
  verifyPayFastItnSignature,
} from '@/lib/payments/payfast-signature'
import { isAllowedPayFastIp } from '@/lib/payments/payfast-network'
import { createSuperAdminClient } from '@/lib/super-admin'
import type { Tables } from '@/types/database'

type PayFastField = { name: string; value: string }
type PaymentAttemptRow = Tables<'store_payment_attempts'>
type OrderRow = Tables<'store_orders'>

export type PayFastItnProcessOptions = {
  sourceIp: string | null
  allowedIpRanges?: readonly string[]
  fetchImpl?: typeof fetch
}

export type PayFastItnResult = {
  status: number
  outcome: string
  orderId?: string
  reason?: string
}

function field(fields: PayFastField[], name: string): string | null {
  return fields.find((entry) => entry.name === name)?.value ?? null
}

function sanitizedPayload(fields: PayFastField[]) {
  const allowed = new Set([
    'm_payment_id',
    'pf_payment_id',
    'payment_status',
    'amount_gross',
    'amount_fee',
    'amount_net',
    'merchant_id',
    'custom_str1',
    'custom_str2',
    'custom_str3',
    'custom_str4',
    'custom_str5',
    'custom_int1',
    'custom_int2',
    'custom_int3',
    'custom_int4',
    'custom_int5',
  ])

  const result: Record<string, string> = {}
  for (const entry of fields) {
    if (allowed.has(entry.name)) result[entry.name] = entry.value
  }
  return result
}

async function recordRejectedEvent(input: {
  attempt: PaymentAttemptRow
  order: OrderRow
  fields: PayFastField[]
  rawHash: string
  reason: string
  signatureVerified: boolean
  sourceVerified: boolean
}) {
  const admin = createSuperAdminClient()
  const amountValue = field(input.fields, 'amount_gross')
  let amountCents: number | null = null
  try {
    amountCents = amountValue === null ? null : parsePayFastAmountToCents(amountValue)
  } catch {
    amountCents = null
  }

  const { error } = await admin.from('store_payment_events').insert({
    workshop_id: input.attempt.workshop_id,
    order_id: input.order.id,
    attempt_id: input.attempt.id,
    provider: 'payfast',
    pf_payment_id: field(input.fields, 'pf_payment_id') ?? 'unknown',
    payment_status: field(input.fields, 'payment_status') ?? 'unknown',
    amount_gross_cents: amountCents,
    merchant_id: field(input.fields, 'merchant_id') ?? 'unknown',
    event_fingerprint: `itn:${input.rawHash}:rejected:${input.reason}`,
    payload_sha256: input.rawHash,
    signature_verified: input.signatureVerified,
    source_verified: input.sourceVerified,
    server_confirmed: false,
    processing_outcome: 'rejected',
    error_code: input.reason,
    sanitized_payload: sanitizedPayload(input.fields),
    processed_at: new Date().toISOString(),
  } as never)

  if (error && error.code !== '23505') {
    console.error('[payfast-itn] could not persist rejected event:', error.code)
  }
}

export async function processPayFastItn(
  rawBody: string,
  options: PayFastItnProcessOptions,
): Promise<PayFastItnResult> {
  const fields = parsePayFastItnBody(rawBody)
  const signature = field(fields, 'signature')
  const mPaymentId = field(fields, 'm_payment_id')
  const pfPaymentId = field(fields, 'pf_payment_id')
  const paymentStatus = field(fields, 'payment_status')
  const merchantId = field(fields, 'merchant_id')
  const rawHash = createHash('sha256').update(rawBody, 'utf8').digest('hex')

  if (!signature || !mPaymentId || !pfPaymentId || !paymentStatus || !merchantId) {
    return { status: 400, outcome: 'rejected', reason: 'missing_fields' }
  }

  const admin = createSuperAdminClient()
  const { data: attempt, error: attemptError } = await admin
    .from('store_payment_attempts')
    .select('*')
    .eq('m_payment_id', mPaymentId)
    .maybeSingle()

  if (attemptError) throw attemptError
  if (!attempt) {
    return { status: 404, outcome: 'rejected', reason: 'attempt_not_found' }
  }

  const { data: order, error: orderError } = await admin
    .from('store_orders')
    .select('*')
    .eq('id', attempt.order_id)
    .eq('workshop_id', attempt.workshop_id)
    .maybeSingle()

  if (orderError) throw orderError
  if (!order) {
    return { status: 404, outcome: 'rejected', reason: 'order_not_found' }
  }

  const { data: config, error: configError } = await admin
    .from('workshop_payment_configs')
    .select('*')
    .eq('id', attempt.payment_config_id)
    .eq('workshop_id', attempt.workshop_id)
    .maybeSingle()

  if (configError) throw configError
  if (!config) {
    return { status: 404, outcome: 'rejected', reason: 'config_not_found' }
  }

  let passphrase: string
  try {
    passphrase = decryptMerchantCredential(
      config.encrypted_passphrase,
      {
        workshopId: config.workshop_id,
        provider: 'payfast',
        mode: attempt.mode === 'live' ? 'live' : 'sandbox',
        field: 'passphrase',
      },
      loadMerchantCredentialKeyringFromEnv(),
    )
  } catch {
    return { status: 503, outcome: 'rejected', reason: 'credential_decryption_failed' }
  }

  const signatureValid = verifyPayFastItnSignature(
    fields,
    signature,
    passphrase,
  )
  if (!signatureValid) {
    await recordRejectedEvent({
      attempt,
      order,
      fields,
      rawHash,
      reason: 'invalid_signature',
      signatureVerified: false,
      sourceVerified: false,
    })
    return { status: 401, outcome: 'rejected', reason: 'invalid_signature' }
  }

  const sourceVerified = isAllowedPayFastIp(
    options.sourceIp,
    options.allowedIpRanges,
  )
  if (!sourceVerified) {
    await recordRejectedEvent({
      attempt,
      order,
      fields,
      rawHash,
      reason: 'invalid_source_ip',
      signatureVerified: true,
      sourceVerified: false,
    })
    return { status: 403, outcome: 'rejected', reason: 'invalid_source_ip' }
  }

  const validateUrl =
    attempt.mode === 'live'
      ? 'https://www.payfast.co.za/eng/query/validate'
      : 'https://sandbox.payfast.co.za/eng/query/validate'

  let validationResponse: Response
  try {
    validationResponse = await (options.fetchImpl ?? fetch)(validateUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: payFastItnSignatureString(fields),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    return { status: 502, outcome: 'rejected', reason: 'server_validation_network_error' }
  }

  if (validationResponse.status >= 500) {
    return { status: 503, outcome: 'rejected', reason: 'server_validation_unavailable' }
  }
  if (!validationResponse.ok) {
    return { status: 502, outcome: 'rejected', reason: 'server_validation_failed' }
  }

  const validationBody = (await validationResponse.text()).trim()

  if (validationBody === 'INVALID') {
    await recordRejectedEvent({
      attempt,
      order,
      fields,
      rawHash,
      reason: 'server_validation_invalid',
      signatureVerified: true,
      sourceVerified: true,
    })
    return { status: 403, outcome: 'rejected', reason: 'server_validation_invalid' }
  }

  if (validationBody !== 'VALID') {
    return { status: 502, outcome: 'rejected', reason: 'server_validation_unexpected' }
  }

  const amountGross = field(fields, 'amount_gross')
  let amountCents = -1
  try {
    amountCents =
      amountGross === null ? -1 : parsePayFastAmountToCents(amountGross)
  } catch {
    amountCents = -1
  }

  const { data: rpc, error: rpcError } = await admin.rpc(
    'confirm_store_order_payment',
    {
      p_workshop_id: attempt.workshop_id,
      p_attempt_id: attempt.id,
      p_pf_payment_id: pfPaymentId,
      p_payment_status: paymentStatus,
      p_amount_gross_cents: amountCents,
      p_merchant_id: merchantId,
      p_event_fingerprint: `itn:${rawHash}`,
      p_payload_sha256: rawHash,
      p_sanitized_payload: sanitizedPayload(fields),
    },
  )

  if (rpcError) throw rpcError

  const result = (rpc ?? {}) as Record<string, unknown>
  const outcome = String(result.outcome ?? 'processed')

  if (
    result.ok === false ||
    outcome === 'rejected'
  ) {
    return {
      status: 422,
      outcome,
      orderId: order.id,
      reason: String(result.reason ?? 'reconciliation_rejected'),
    }
  }

  return {
    status: 200,
    outcome,
    orderId: order.id,
    reason:
      outcome === 'payment_review_required'
        ? String(result.reason ?? 'payment_review_required')
        : undefined,
  }
}
