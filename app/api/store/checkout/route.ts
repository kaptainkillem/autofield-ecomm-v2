import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { checkoutRequestSchema, type ApiSuccess, type CheckoutResponse } from '@/lib/contracts/store'
import {
  apiError,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import { createPublicCheckout } from '@/lib/server/store/public-checkout'
import { setGuestOrderCookie } from '@/lib/server/store/guest-access'

export async function POST(request: NextRequest) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError('VALIDATION_ERROR', 'Request body must be valid JSON.', 400)
  }

  const parsed = checkoutRequestSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    const result = await createPublicCheckout(parsed.data)
    const response = NextResponse.json<ApiSuccess<CheckoutResponse>>(
      { data: result.response },
      { status: 201 },
    )
    setGuestOrderCookie(
      response,
      result.response.orderId,
      result.response.guestAccessToken,
    )
    return response
  } catch (error) {
    return handleStoreError(error, 'POST public checkout failed')
  }
}
