import { timingSafeEqual } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { apiError } from '@/lib/server/store/api-response'

export function isAuthorizedCronRequest(request: NextRequest): boolean {
  const expected = process.env.CRON_SECRET
  if (!expected) return false

  const header = request.headers.get('authorization') || ''
  if (!header.startsWith('Bearer ')) return false

  const provided = header.slice('Bearer '.length)
  const expectedBuffer = Buffer.from(expected, 'utf8')
  const providedBuffer = Buffer.from(provided, 'utf8')

  if (expectedBuffer.length !== providedBuffer.length) return false
  return timingSafeEqual(expectedBuffer, providedBuffer)
}

export function requireCronAuth(request: NextRequest) {
  if (!process.env.CRON_SECRET) {
    return apiError(
      'INTERNAL_ERROR',
      'The outbox worker secret is not configured.',
      503,
    )
  }

  if (!isAuthorizedCronRequest(request)) {
    return apiError('UNAUTHORIZED', 'Invalid outbox worker credentials.', 401)
  }

  return null
}
