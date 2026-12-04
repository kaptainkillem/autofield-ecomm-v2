import type { NextRequest } from 'next/server'
import { adminOrderListQuerySchema } from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import { listAdminOrders } from '@/lib/server/store/orders'

export async function GET(request: NextRequest) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  const parsed = adminOrderListQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  )
  if (!parsed.success) return validationError(parsed.error)

  try {
    return apiData(await listAdminOrders(auth.context, parsed.data))
  } catch (error) {
    return handleStoreError(error, 'GET orders failed')
  }
}
