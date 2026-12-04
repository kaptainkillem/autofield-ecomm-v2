import type { NextRequest } from 'next/server'
import { productImageUploadResponseSchema } from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  apiError,
  handleStoreError,
} from '@/lib/server/store/api-response'
import { uploadAdminProductImage } from '@/lib/server/store/products'

export async function POST(request: NextRequest) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return apiError(
      'VALIDATION_ERROR',
      'Upload must use multipart/form-data.',
      400,
    )
  }

  const file = form.get('file')
  if (!(file instanceof File)) {
    return apiError(
      'VALIDATION_ERROR',
      'A file field is required.',
      422,
      { file: ['Select a JPEG, PNG or WebP image.'] },
    )
  }

  if (file.size > 5 * 1024 * 1024) {
    return apiError(
      'VALIDATION_ERROR',
      'Image exceeds the 5 MB limit.',
      422,
      { file: ['Maximum image size is 5 MB.'] },
    )
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer())
    const uploaded = await uploadAdminProductImage(
      auth.context,
      buffer,
      file.type,
    )
    return apiData(productImageUploadResponseSchema.parse(uploaded), 201)
  } catch (error) {
    return handleStoreError(error, 'POST product image failed')
  }
}
