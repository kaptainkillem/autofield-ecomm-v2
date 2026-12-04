import type { NextRequest } from 'next/server'
import { cancelOrderInputSchema } from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  apiError,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import { cancelAdminOrder } from '@/lib/server/store/orders'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response
  const { id } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError('VALIDATION_ERROR', 'Request body must be valid JSON.', 400)
  }

  const parsed = cancelOrderInputSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    return apiData(await cancelAdminOrder(auth.context, id, parsed.data))
  } catch (error) {
    return handleStoreError(error, 'POST cancellation failed')
  }
}
