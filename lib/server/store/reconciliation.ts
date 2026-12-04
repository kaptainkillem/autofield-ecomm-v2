import { createSuperAdminClient } from '@/lib/super-admin'

export const STALE_PENDING_MINUTES = 60

export type StorePaymentSweepResult = {
  expiredAttempts: number
  flaggedOrders: number
}

export async function sweepStorePaymentExpiry(
  staleMinutes: number = STALE_PENDING_MINUTES,
): Promise<StorePaymentSweepResult> {
  const admin = createSuperAdminClient()
  const { data, error } = await admin.rpc('sweep_store_payment_expiry', {
    p_stale_minutes: staleMinutes,
  })

  if (error) throw error

  const result = (data ?? {}) as Record<string, unknown>
  if (result.ok !== true) {
    throw new Error('The payment expiry sweep did not complete.')
  }

  return {
    expiredAttempts: Number(result.expired_attempts ?? 0),
    flaggedOrders: Number(result.flagged_orders ?? 0),
  }
}
