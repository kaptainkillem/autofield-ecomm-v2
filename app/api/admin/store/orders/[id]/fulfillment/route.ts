import type { NextRequest } from 'next/server'
import { after } from 'next/server'
import { fulfillmentTransitionInputSchema } from '@/lib/contracts/store'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'
import {
  apiData,
  apiError,
  handleStoreError,
  validationError,
} from '@/lib/server/store/api-response'
import { processStoreNotificationOutbox } from '@/lib/server/store/notifications'
import { transitionAdminOrderFulfillment } from '@/lib/server/store/orders'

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

  const parsed = fulfillmentTransitionInputSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    const order = await transitionAdminOrderFulfillment(
      auth.context,
      id,
      parsed.data,
    )

    if (parsed.data.to === 'ready_for_pickup') {
      after(async () => {
        try {
          await processStoreNotificationOutbox(10, {
            workshopId: auth.context.workshopId,
            orderId: id,
          })
        } catch (error) {
          console.error(
            '[store-fulfillment] post-commit outbox processing failed:',
            error instanceof Error ? error.message : 'unknown error',
          )
        }
      })
    }

    return apiData(order)
  } catch (error) {
    return handleStoreError(error, 'POST fulfillment failed')
  }
}
