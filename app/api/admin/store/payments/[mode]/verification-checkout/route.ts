import type { NextRequest } from 'next/server'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  handleStoreError,
} from '@/lib/server/store/api-response'
import {
  createAdminVerificationCheckout,
  parsePaymentMode,
} from '@/lib/server/store/payments'

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ mode: string }> },
) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  const { mode: rawMode } = await params

  let mode: 'sandbox' | 'live'
  try {
    mode = parsePaymentMode(rawMode)
  } catch (error) {
    return handleStoreError(error, 'Invalid verification payment mode')
  }

  try {
    return apiData(
      await createAdminVerificationCheckout(auth.context, mode),
      201,
    )
  } catch (error) {
    return handleStoreError(error, 'POST verification checkout failed')
  }
}
