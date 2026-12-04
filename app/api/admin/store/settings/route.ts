import type { NextRequest } from 'next/server'
import { storeSettingsPatchSchema } from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  apiError,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import {
  getStoreSettingsStatus,
  updateStoreSettings,
} from '@/lib/server/store/settings'

export async function GET() {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  try {
    return apiData(await getStoreSettingsStatus(auth.context))
  } catch (error) {
    return handleStoreError(error, 'GET settings failed')
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return apiError('VALIDATION_ERROR', 'Request body must be valid JSON.', 400)
  }

  const parsed = storeSettingsPatchSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    return apiData(
      await updateStoreSettings(auth.context, parsed.data),
    )
  } catch (error) {
    return handleStoreError(error, 'PATCH settings failed')
  }
}
