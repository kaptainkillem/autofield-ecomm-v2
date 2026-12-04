import { describe, expect, it } from 'vitest'
import { storeSalesSummaryQuerySchema } from '@/lib/contracts/store'
import { resolveSalesSummaryDateRange } from '@/lib/server/store/sales-summary'

describe('M5 sales summary query', () => {
  it('accepts both dates or neither', () => {
    expect(storeSalesSummaryQuerySchema.safeParse({}).success).toBe(true)
    expect(
      storeSalesSummaryQuerySchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
      }).success,
    ).toBe(true)
  })

  it('rejects half-specified, reversed and malformed ranges', () => {
    expect(
      storeSalesSummaryQuerySchema.safeParse({ from: '2026-12-01' }).success,
    ).toBe(false)
    expect(
      storeSalesSummaryQuerySchema.safeParse({ to: '2026-12-31' }).success,
    ).toBe(false)
    expect(
      storeSalesSummaryQuerySchema.safeParse({
        from: '2026-12-31',
        to: '2026-12-01',
      }).success,
    ).toBe(false)
    expect(
      storeSalesSummaryQuerySchema.safeParse({
        from: '31-12-2026',
        to: '2026-12-31',
      }).success,
    ).toBe(false)
  })
})

describe('M5 Johannesburg default month', () => {
  it('uses the Johannesburg calendar month across UTC midnight', () => {
    expect(
      resolveSalesSummaryDateRange(
        {},
        new Date('2026-12-04T22:30:00.000Z'),
      ),
    ).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('resolves year boundaries and leap years correctly', () => {
    expect(
      resolveSalesSummaryDateRange(
        {},
        new Date('2026-12-31T22:30:00.000Z'),
      ),
    ).toEqual({ from: '2027-01-01', to: '2027-01-31' })

    expect(
      resolveSalesSummaryDateRange(
        {},
        new Date('2028-02-10T10:00:00.000Z'),
      ),
    ).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  })

  it('preserves explicit ranges verbatim', () => {
    expect(
      resolveSalesSummaryDateRange({
        from: '2026-11-01',
        to: '2026-11-30',
      }),
    ).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })
})
