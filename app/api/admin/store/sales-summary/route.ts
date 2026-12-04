import type { NextRequest } from 'next/server'
import { storeSalesSummaryQuerySchema } from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import { getAdminStoreSalesSummary } from '@/lib/server/store/sales-summary'

export async function GET(request: NextRequest) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  const parsed = storeSalesSummaryQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  )
  if (!parsed.success) return validationError(parsed.error)

  try {
    return apiData(
      await getAdminStoreSalesSummary(auth.context, parsed.data),
    )
  } catch (error) {
    return handleStoreError(error, 'GET admin store sales summary failed')
  }
}
