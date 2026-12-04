import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import {
  guestOrderAccessRequestSchema,
  guestOrderAccessResponseSchema,
  type ApiSuccess,
  type GuestOrderAccessResponse,
} from '@/lib/contracts/store'
import {
  apiError,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import {
  exchangeGuestAccess,
  setGuestOrderCookie,
} from '@/lib/server/store/guest-access'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError('VALIDATION_ERROR', 'Request body must be valid JSON.', 400)
  }

  const parsed = guestOrderAccessRequestSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    const access = await exchangeGuestAccess(id, parsed.data.guestAccessToken)
    const response = NextResponse.json<ApiSuccess<GuestOrderAccessResponse>>(
      {
        data: guestOrderAccessResponseSchema.parse({
          orderId: id,
          expiresAt: access.expiresAt,
        }),
      },
      { status: 200 },
    )
    setGuestOrderCookie(response, id, parsed.data.guestAccessToken)
    return response
  } catch (error) {
    return handleStoreError(error, 'POST guest order access failed')
  }
}
