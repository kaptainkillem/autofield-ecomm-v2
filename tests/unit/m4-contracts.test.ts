import { describe, expect, it } from 'vitest'
import {
  adminOrderReconcileInputSchema,
  orderReconciliationActionSchema,
} from '@/lib/contracts/store'
import { sanitizeNotificationError } from '@/lib/server/store/notifications'

const eventId = '0e8c63d6-58f8-4d33-b5df-20e94fca6a8f'

describe('M4 reconciliation contracts', () => {
  it('requires verified event evidence for reprocessing', () => {
    const missingEvent = adminOrderReconcileInputSchema.safeParse({
      action: 'reprocess_verified_event',
      expectedVersion: 2,
      reason: 'Replay verified ITN',
    })

    expect(missingEvent.success).toBe(false)

    const valid = adminOrderReconcileInputSchema.safeParse({
      action: 'reprocess_verified_event',
      paymentEventId: eventId,
      expectedVersion: 2,
      reason: 'Replay verified ITN',
    })
    expect(valid.success).toBe(true)
  })

  it('rejects an event id on review acknowledgement and short reasons', () => {
    expect(
      adminOrderReconcileInputSchema.safeParse({
        action: 'acknowledge_review',
        paymentEventId: eventId,
        expectedVersion: 2,
        reason: 'Reviewed in merchant dashboard',
      }).success,
    ).toBe(false)

    expect(
      adminOrderReconcileInputSchema.safeParse({
        action: 'acknowledge_review',
        expectedVersion: 2,
        reason: 'ok',
      }).success,
    ).toBe(false)

    expect(
      adminOrderReconcileInputSchema.safeParse({
        action: 'acknowledge_review',
        expectedVersion: 2,
        reason: 'Reviewed in merchant dashboard',
      }).success,
    ).toBe(true)
  })

  it('accepts only the two documented actions', () => {
    expect(orderReconciliationActionSchema.options).toEqual([
      'reprocess_verified_event',
      'acknowledge_review',
    ])
  })
})

describe('M4 notification error sanitisation', () => {
  it('removes emails, URLs, bearer values and token-shaped secrets', () => {
    const sanitized = sanitizeNotificationError(
      'failed buyer@example.invalid https://mail.example/send?token=abc sk_live_abcdef123456 Bearer abcdefghijklmnop 0123456789abcdef0123456789abcdef',
    )

    expect(sanitized).toBe(
      'failed [email] [url] [redacted] Bearer [redacted] [redacted]',
    )
  })
})
