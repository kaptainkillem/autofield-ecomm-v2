import { createSuperAdminClient } from '@/lib/super-admin'
import { verifyStaffUser } from '@/lib/admin-auth'
import { apiError } from '@/lib/server/store/api-response'

export type StoreAdminContext = {
  userId: string
  role: 'admin' | 'super_admin'
  workshopId: string
  admin: ReturnType<typeof createSuperAdminClient>
}

export type StoreAdminAuthResult =
  | { ok: true; context: StoreAdminContext }
  | { ok: false; response: ReturnType<typeof apiError> }

/**
 * Authenticates a staff user and binds the request to the workshop claim issued
 * by Supabase Auth. Browser-supplied workshop IDs are never accepted as
 * authority.
 */
export async function requireStoreAdmin(): Promise<StoreAdminAuthResult> {
  const auth = await verifyStaffUser()

  if (!auth.authorized) {
    return {
      ok: false,
      response: apiError(
        auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
        auth.status === 401 ? 'Authentication is required.' : 'You do not have access to this store.',
        auth.status,
      ),
    }
  }

  if (!auth.workshopId) {
    return {
      ok: false,
      response: apiError(
        'FORBIDDEN',
        'This account is not bound to a workshop.',
        403,
      ),
    }
  }

  if (auth.role !== 'admin' && auth.role !== 'super_admin') {
    return {
      ok: false,
      response: apiError('FORBIDDEN', 'Workshop administrator access is required.', 403),
    }
  }

  return {
    ok: true,
    context: {
      userId: auth.userId,
      role: auth.role,
      workshopId: auth.workshopId,
      admin: createSuperAdminClient(),
    },
  }
}
