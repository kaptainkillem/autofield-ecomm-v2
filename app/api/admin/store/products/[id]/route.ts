import type { NextRequest } from 'next/server'
import { productPatchSchema } from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  apiError,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import {
  getAdminProduct,
  softDeleteAdminProduct,
  updateAdminProduct,
} from '@/lib/server/store/products'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response
  const { id } = await params

  try {
    return apiData(await getAdminProduct(auth.context, id))
  } catch (error) {
    return handleStoreError(error, 'GET product failed')
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response
  const { id } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError('VALIDATION_ERROR', 'Request body must be valid JSON.', 400)
  }

  const parsed = productPatchSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    return apiData(await updateAdminProduct(auth.context, id, parsed.data))
  } catch (error) {
    return handleStoreError(error, 'PATCH product failed')
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response
  const { id } = await params

  try {
    return apiData(await softDeleteAdminProduct(auth.context, id))
  } catch (error) {
    return handleStoreError(error, 'DELETE product failed')
  }
}
