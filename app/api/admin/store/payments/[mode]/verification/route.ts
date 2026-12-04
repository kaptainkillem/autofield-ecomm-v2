import type { NextRequest } from 'next/server'
import { paymentVerificationInputSchema } from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  apiError,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import {
  parsePaymentMode,
  verifyPaymentConfig,
} from '@/lib/server/store/payments'

export async function POST(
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

  const parsed = paymentVerificationInputSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    return apiData(
      await verifyPaymentConfig(auth.context, mode, parsed.data),
    )
  } catch (error) {
    return handleStoreError(error, 'POST payment verification failed')
  }
}
