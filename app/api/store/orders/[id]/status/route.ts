import type { NextRequest } from 'next/server'
import {
  apiData,
  handleStoreError,
} from '@/lib/server/store/api-response'
import {
  getGuestOrderStatus,
  guestOrderCookieName,
} from '@/lib/server/store/guest-access'
import { createSupabaseServerClient } from '@/lib/supabaseServer'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  try {
    return apiData(
      await getGuestOrderStatus({
        orderId: id,
        cookieToken: request.cookies.get(guestOrderCookieName(id))?.value ?? null,
        headerToken: request.headers.get('x-guest-order-token'),
        userId: user?.id ?? null,
      }),
    )
  } catch (error) {
    return handleStoreError(error, 'GET guest order status failed')
  }
}
