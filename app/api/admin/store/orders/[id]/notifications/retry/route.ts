import type { NextRequest } from 'next/server'
import { after } from 'next/server'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import { apiData, handleStoreError } from '@/lib/server/store/api-response'
import {
  processStoreNotificationOutbox,
  retryFailedOrderNotifications,
} from '@/lib/server/store/notifications'

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireStoreAdmin()
  if (!auth.ok) return auth.response
  const { id } = await params

  try {
    const result = await retryFailedOrderNotifications(auth.context, id)

    if (result.requeued > 0) {
      after(async () => {
        try {
          await processStoreNotificationOutbox(10, {
            workshopId: auth.context.workshopId,
            orderId: id,
          })
        } catch (error) {
          console.error(
            '[store-notifications] post-retry delivery failed:',
            error instanceof Error ? error.message : 'unknown error',
          )
        }
      })
    }

    return apiData(result)
  } catch (error) {
    return handleStoreError(error, 'POST notification retry failed')
  }
}
