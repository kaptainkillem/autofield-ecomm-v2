import type { NextRequest } from 'next/server'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import { apiData, handleStoreError } from '@/lib/server/store/api-response'
import { getAdminOrderDetail } from '@/lib/server/store/orders'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response
  const { id } = await params

  try {
    return apiData(await getAdminOrderDetail(auth.context, id))
  } catch (error) {
    return handleStoreError(error, 'GET order detail failed')
  }
}
