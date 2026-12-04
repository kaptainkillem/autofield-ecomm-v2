import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import { apiData, handleStoreError } from '@/lib/server/store/api-response'
import { listPaymentConfigs } from '@/lib/server/store/payments'

export async function GET() {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response

  try {
    return apiData(await listPaymentConfigs(auth.context))
  } catch (error) {
    return handleStoreError(error, 'GET payment configs failed')
  }
}
