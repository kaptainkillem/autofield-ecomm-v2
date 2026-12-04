import type { NextRequest } from 'next/server'
import { paymentConfigWriteSchema } from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  apiError,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import {
  parsePaymentMode,
  savePaymentConfig,
} from '@/lib/server/store/payments'

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ mode: string }> },
) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  const { mode: rawMode } = await params

  let mode: 'sandbox' | 'live'
  try {
    mode = parsePaymentMode(rawMode)
  } catch (error) {
    return handleStoreError(error, 'Invalid payment mode')
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError('VALIDATION_ERROR', 'Request body must be valid JSON.', 400)
  }

  const raw = body as Record<string, unknown>
  const normalized = {
    ...raw,
    merchantKey: raw.merchantKey === '' ? undefined : raw.merchantKey,
    passphrase: raw.passphrase === '' ? undefined : raw.passphrase,
  }

  const parsed = paymentConfigWriteSchema.safeParse(normalized)
  if (!parsed.success) return validationError(parsed.error)

  try {
    return apiData(await savePaymentConfig(auth.context, mode, parsed.data))
  } catch (error) {
    return handleStoreError(error, 'PUT payment config failed')
  }
}
