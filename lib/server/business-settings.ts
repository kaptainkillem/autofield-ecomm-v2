import { createSuperAdminClient } from '@/lib/super-admin'
import type { Tables } from '@/types/database'

if (typeof window !== 'undefined') {
  throw new Error('Private business settings can only be read on the server')
}

/**
 * Server-only access to private workshop settings.
 *
 * Never import this module from a client component. The public
 * `public_business_settings` view intentionally excludes banking credentials;
 * only authenticated server routes or service-role server components may read
 * these fields.
 */
export type PrivateBusinessSettings = Tables<'business_settings'>

export async function getPrivateBusinessSettings(
  workshopId: string,
): Promise<PrivateBusinessSettings | null> {
  if (!workshopId) return null

  const admin = createSuperAdminClient()
  const { data, error } = await admin
    .from('business_settings')
    .select('*')
    .eq('workshop_id', workshopId)
    .maybeSingle()

  if (error) {
    console.error('[business-settings] private settings read failed:', error.code)
    throw new Error('Could not load private business settings')
  }

  return data
}
