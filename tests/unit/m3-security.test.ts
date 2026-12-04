import { describe, expect, it, vi } from 'vitest'
import nextConfig from '@/next.config'
import {
  firstForwardedIp,
  isAllowedPayFastIp,
} from '@/lib/payments/payfast-network'
import {
  hashBufferToPostgresBytea,
  hashGuestAccessToken,
  normaliseStoredGuestHash,
  verifyGuestAccessToken,
} from '@/lib/payments/guest-token'
import { isAuthorizedCronRequest } from '@/lib/server/store/cron-auth'

describe('PayFast IP validation', () => {
  it('accepts documented ranges and rejects unrelated addresses', () => {
    expect(isAllowedPayFastIp('197.97.145.150')).toBe(true)
    expect(isAllowedPayFastIp('41.74.179.200')).toBe(true)
    expect(isAllowedPayFastIp('102.216.36.10')).toBe(true)
    expect(isAllowedPayFastIp('144.126.193.139')).toBe(true)
    expect(isAllowedPayFastIp('127.0.0.1')).toBe(false)
    expect(isAllowedPayFastIp('::1')).toBe(false)
    expect(isAllowedPayFastIp(null)).toBe(false)
  })

  it('supports explicit test ranges and forwarded-header parsing', () => {
    expect(isAllowedPayFastIp('127.0.0.1', ['127.0.0.0/8'])).toBe(true)
    expect(firstForwardedIp('203.0.113.10, 10.0.0.1')).toBe('203.0.113.10')
    expect(firstForwardedIp(null)).toBeNull()
  })
})

describe('guest token Postgres bytea handling', () => {
  it('normalises the escaped bytea form returned by PostgREST', () => {
    const token = 'a'.repeat(43)
    const hash = hashGuestAccessToken(token)
    const postgresValue = hashBufferToPostgresBytea(hash)

    expect(postgresValue.startsWith('\\x')).toBe(true)
    expect(normaliseStoredGuestHash(postgresValue)).toEqual(hash)
    expect(verifyGuestAccessToken(token, postgresValue)).toBe(true)
    expect(verifyGuestAccessToken('b'.repeat(43), postgresValue)).toBe(false)
  })
})

describe('CSP PayFast form-action', () => {
  it('allows the canonical live and sandbox checkout hosts only', async () => {
    const headerEntries = await nextConfig.headers?.()
    const csp = headerEntries
      ?.flatMap((entry) => entry.headers)
      .find((header) => header.key === 'Content-Security-Policy')?.value

    expect(csp).toContain(
      "form-action 'self' https://www.payfast.co.za https://sandbox.payfast.co.za",
    )
    expect(csp).not.toContain('form-action https://payfast.co.za')
  })
})

describe('cron worker authentication', () => {
  function requestWith(authorization?: string) {
    return {
      headers: new Headers(
        authorization ? { Authorization: authorization } : undefined,
      ),
    } as never
  }

  it('uses a timing-safe bearer-secret comparison', () => {
    vi.stubEnv('CRON_SECRET', 'a'.repeat(40))

    expect(
      isAuthorizedCronRequest(requestWith(`Bearer ${'a'.repeat(40)}`)),
    ).toBe(true)
    expect(
      isAuthorizedCronRequest(requestWith(`Bearer ${'b'.repeat(40)}`)),
    ).toBe(false)
    expect(isAuthorizedCronRequest(requestWith('Bearer short'))).toBe(false)
    expect(isAuthorizedCronRequest(requestWith())).toBe(false)

    vi.unstubAllEnvs()
  })
})
