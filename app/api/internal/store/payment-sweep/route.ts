import type { NextRequest } from 'next/server'
import { apiData, handleStoreError } from '@/lib/server/store/api-response'
import { requireCronAuth } from '@/lib/server/store/cron-auth'
import { sweepStorePaymentExpiry } from '@/lib/server/store/reconciliation'

async function handle(request: NextRequest) {
  const unauthorized = requireCronAuth(request)
  if (unauthorized) return unauthorized

  try {
    return apiData(await sweepStorePaymentExpiry())
  } catch (error) {
    return handleStoreError(error, 'Payment expiry sweep failed')
  }
}

export async function GET(request: NextRequest) {
  return handle(request)
}

export async function POST(request: NextRequest) {
  return handle(request)
}
