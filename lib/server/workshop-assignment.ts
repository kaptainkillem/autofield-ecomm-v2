import { createSuperAdminClient } from '@/lib/super-admin'

if (typeof window !== 'undefined') {
  throw new Error('Workshop assignment can only run on the server')
}

/**
 * Server-only assignment of a newly confirmed client to the workshop represented
 * by this deployment. The browser never chooses or sends the workshop ID.
 */
export async function assignDefaultWorkshopToClient(
  userId: string,
): Promise<boolean> {
  const slug = process.env.NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG
  if (!slug || !userId) return false

  const admin = createSuperAdminClient()
  const { data: workshop, error: workshopError } = await admin
    .from('workshops')
    .select('id, status')
    .eq('slug', slug)
    .maybeSingle()

  if (workshopError || !workshop || workshop.status !== 'active') {
    console.error('[workshop-assignment] deployment workshop unavailable')
    return false
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('id, role, workshop_id')
    .eq('id', userId)
    .maybeSingle()

  if (profileError || !profile) {
    console.error('[workshop-assignment] client profile unavailable')
    return false
  }

  if (profile.role !== 'client') return false
  if (profile.workshop_id === workshop.id) return true
  if (profile.workshop_id !== null) return false

  const { error } = await admin
    .from('profiles')
    .update({ workshop_id: workshop.id })
    .eq('id', userId)
    .eq('role', 'client')
    .is('workshop_id', null)

  if (error) {
    console.error('[workshop-assignment] assignment failed:', error.code)
    return false
  }

  return true
}
