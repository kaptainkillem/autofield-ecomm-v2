import type { NextRequest } from 'next/server'
import { after, NextResponse } from 'next/server'
import { firstForwardedIp } from '@/lib/payments/payfast-network'
import { processStoreNotificationOutbox } from '@/lib/server/store/notifications'
import { processPayFastItn } from '@/lib/server/store/payfast-webhook'

export async function POST(request: NextRequest) {
  const contentType = request.headers.get('content-type') || ''
  if (!contentType.toLowerCase().startsWith('application/x-www-form-urlencoded')) {
    return new NextResponse('Unsupported content type', { status: 415 })
  }

  let body: string
  try {
    body = await request.text()
  } catch {
    return new NextResponse('Invalid body', { status: 400 })
  }

  const sourceIp =
    firstForwardedIp(request.headers.get('x-forwarded-for')) ||
    firstForwardedIp(request.headers.get('x-real-ip')) ||
    firstForwardedIp(request.headers.get('x-vercel-forwarded-for'))

  try {
    const result = await processPayFastItn(body, { sourceIp })

    if (result.status === 200 && result.outcome === 'processed') {
      after(async () => {
        try {
          await processStoreNotificationOutbox()
        } catch (error) {
          console.error(
            '[payfast-itn] post-commit outbox processing failed:',
            error instanceof Error ? error.message : 'unknown error',
          )
        }
      })
    }

    if (result.status === 200) {
      return new NextResponse('OK', { status: 200 })
    }

    return new NextResponse(result.reason || 'Rejected', {
      status: result.status,
    })
  } catch (error) {
    console.error(
      '[payfast-itn] processing failed:',
      error instanceof Error ? error.message : 'unknown error',
    )
    return new NextResponse('Temporary processing failure', { status: 500 })
  }
}
