import {
  storeSalesSummarySchema,
  type StoreSalesSummaryDTO,
  type StoreSalesSummaryQuery,
} from '@/lib/contracts/store'
import type { StoreAdminContext } from '@/lib/server/store/admin-auth'
import { StoreDomainError } from '@/lib/server/store/errors'

const TIME_ZONE = 'Africa/Johannesburg'
const UTC_OFFSET = '+02:00'

function zonedDateParts(now: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now)

  const year = Number(parts.find((part) => part.type === 'year')?.value)
  const month = Number(parts.find((part) => part.type === 'month')?.value)

  if (!Number.isInteger(year) || !Number.isInteger(month)) {
    throw new Error('Could not resolve the current Johannesburg calendar month')
  }

  return { year, month }
}

export function resolveSalesSummaryDateRange(
  query: StoreSalesSummaryQuery,
  now: Date = new Date(),
): { from: string; to: string } {
  if (query.from && query.to) {
    return { from: query.from, to: query.to }
  }

  const { year, month } = zonedDateParts(now)
  const monthText = String(month).padStart(2, '0')
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()

  return {
    from: `${year}-${monthText}-01`,
    to: `${year}-${monthText}-${String(lastDay).padStart(2, '0')}`,
  }
}

function startOfJohannesburgDay(value: string): string {
  return `${value}T00:00:00.000${UTC_OFFSET}`
}

function endOfJohannesburgDay(value: string): string {
  return `${value}T23:59:59.999${UTC_OFFSET}`
}

export async function getAdminStoreSalesSummary(
  context: StoreAdminContext,
  query: StoreSalesSummaryQuery,
): Promise<StoreSalesSummaryDTO> {
  const range = resolveSalesSummaryDateRange(query)

  const [paidResult, attentionResult] = await Promise.all([
    context.admin
      .from('store_orders')
      .select('total_cents, offline_refund_cents')
      .eq('workshop_id', context.workshopId)
      .eq('order_kind', 'store')
      .eq('payment_status', 'paid')
      .is('cancelled_at', null)
      .gte('paid_at', startOfJohannesburgDay(range.from))
      .lte('paid_at', endOfJohannesburgDay(range.to)),
    context.admin
      .from('store_orders')
      .select('id', { count: 'exact', head: true })
      .eq('workshop_id', context.workshopId)
      .eq('order_kind', 'store')
      .is('cancelled_at', null)
      .eq('needs_admin_attention', true),
  ])

  if (paidResult.error) throw paidResult.error
  if (attentionResult.error) throw attentionResult.error

  const grossPaidCents = (paidResult.data ?? []).reduce(
    (total, row) => total + Number(row.total_cents),
    0,
  )
  const offlineRefundedCents = (paidResult.data ?? []).reduce(
    (total, row) => total + Number(row.offline_refund_cents),
    0,
  )

  if (
    !Number.isSafeInteger(grossPaidCents) ||
    !Number.isSafeInteger(offlineRefundedCents)
  ) {
    throw new StoreDomainError(
      'INTERNAL_ERROR',
      'The sales summary exceeds the supported integer range.',
      500,
    )
  }

  return storeSalesSummarySchema.parse({
    from: range.from,
    to: range.to,
    currency: 'ZAR',
    grossPaidCents,
    paidOrderCount: paidResult.data?.length ?? 0,
    offlineRefundedCents,
    netAfterOfflineRefundsCents: grossPaidCents - offlineRefundedCents,
    needsAttentionCount: attentionResult.count ?? 0,
  })
}
