import type { NextRequest } from 'next/server'
import {
  adminProductListQuerySchema,
  productInputSchema,
} from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  apiError,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import {
  createAdminProduct,
  listAdminProducts,
} from '@/lib/server/store/products'

export async function GET(request: NextRequest) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  const parsed = adminProductListQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  )
  if (!parsed.success) return validationError(parsed.error)

  try {
    return apiData(await listAdminProducts(auth.context, parsed.data))
  } catch (error) {
    return handleStoreError(error, 'GET products failed')
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError('VALIDATION_ERROR', 'Request body must be valid JSON.', 400)
  }

  const parsed = productInputSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    return apiData(await createAdminProduct(auth.context, parsed.data), 201)
  } catch (error) {
    return handleStoreError(error, 'POST product failed')
  }
}
