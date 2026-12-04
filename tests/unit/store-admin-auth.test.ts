import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/admin-auth', () => ({
  verifyStaffUser: vi.fn(),
}))

vi.mock('@/lib/super-admin', () => ({
  createSuperAdminClient: vi.fn(() => ({ mocked: true })),
}))

import { verifyStaffUser } from '@/lib/admin-auth'
import { requireStoreAdmin } from '@/lib/server/store/admin-auth'

const verifyStaffUserMock = vi.mocked(verifyStaffUser)

describe('requireStoreAdmin', () => {
  beforeEach(() => {
    verifyStaffUserMock.mockReset()
  })

  it('returns a standardized 401 for unauthenticated callers', async () => {
    verifyStaffUserMock.mockResolvedValue({
      authorized: false,
      error: 'Unauthorized',
      status: 401,
    })

    const result = await requireStoreAdmin()
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.response.status).toBe(401)
      expect(await result.response.json()).toMatchObject({
        error: { code: 'UNAUTHORIZED' },
      })
    }
  })

  it('returns a standardized 403 when no workshop is bound', async () => {
    verifyStaffUserMock.mockResolvedValue({
      authorized: true,
      userId: 'user-1',
      role: 'admin',
      workshopId: null,
    })

    const result = await requireStoreAdmin()
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.response.status).toBe(403)
      expect(await result.response.json()).toMatchObject({
        error: { code: 'FORBIDDEN' },
      })
    }
  })

  it('returns a server-only context scoped to the JWT workshop claim', async () => {
    verifyStaffUserMock.mockResolvedValue({
      authorized: true,
      userId: 'user-1',
      role: 'admin',
      workshopId: '11111111-1111-4111-8111-111111111111',
    })

    const result = await requireStoreAdmin()
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.context).toMatchObject({
        userId: 'user-1',
        role: 'admin',
        workshopId: '11111111-1111-4111-8111-111111111111',
      })
    }
  })
})
