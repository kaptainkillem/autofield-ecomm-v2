import type { NextRequest } from 'next/server'
import { apiData, handleStoreError } from '@/lib/server/store/api-response'
import { requireCronAuth } from '@/lib/server/store/cron-auth'
import { processStoreNotificationOutbox } from '@/lib/server/store/notifications'

async function handle(request: NextRequest) {
  const unauthorized = requireCronAuth(request)
  if (unauthorized) return unauthorized

  try {
    return apiData(await processStoreNotificationOutbox())
  } catch (error) {
    return handleStoreError(error, 'Outbox worker failed')
  }
}

export async function GET(request: NextRequest) {
  return handle(request)
}

export async function POST(request: NextRequest) {
  return handle(request)
}
