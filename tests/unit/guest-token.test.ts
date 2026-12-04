import { describe, expect, it } from 'vitest'
import {
  GuestTokenError,
  generateGuestAccessToken,
  hashGuestAccessToken,
  hashGuestAccessTokenHex,
  isGuestAccessTokenFormat,
  verifyGuestAccessToken,
} from '@/lib/payments/guest-token'

describe('guest access tokens', () => {
  it('generates at least 32 bytes of URL-safe entropy', () => {
    const token = generateGuestAccessToken()

    expect(Buffer.from(token, 'base64url').length).toBeGreaterThanOrEqual(32)
    expect(isGuestAccessTokenFormat(token)).toBe(true)
  })

  it('generates unique tokens', () => {
    const tokens = new Set(
      Array.from({ length: 100 }, () => generateGuestAccessToken()),
    )
    expect(tokens.size).toBe(100)
  })

  it('supports larger entropy requests and rejects unsafe sizes', () => {
    expect(isGuestAccessTokenFormat(generateGuestAccessToken(64))).toBe(true)
    expect(() => generateGuestAccessToken(31)).toThrow(GuestTokenError)
    expect(() => generateGuestAccessToken(513)).toThrow(GuestTokenError)
    expect(() => generateGuestAccessToken(32.5)).toThrow(GuestTokenError)
  })

  it('stores only a 32-byte SHA-256 hash', () => {
    const token = generateGuestAccessToken()
    const hash = hashGuestAccessToken(token)
    const hex = hashGuestAccessTokenHex(token)

    expect(hash).toHaveLength(32)
    expect(hex).toMatch(/^[a-f0-9]{64}$/)
    expect(hash.equals(Buffer.from(hex, 'hex'))).toBe(true)
    expect(hex).not.toContain(token)
  })

  it('verifies valid tokens against Buffer, Uint8Array and hex hashes', () => {
    const token = generateGuestAccessToken()
    const hash = hashGuestAccessToken(token)

    expect(verifyGuestAccessToken(token, hash)).toBe(true)
    expect(verifyGuestAccessToken(token, new Uint8Array(hash))).toBe(true)
    expect(verifyGuestAccessToken(token, hash.toString('hex'))).toBe(true)
    expect(verifyGuestAccessToken(token, hash.toString('hex').toUpperCase())).toBe(
      true,
    )
  })

  it('rejects wrong or malformed tokens without timing-safe length errors', () => {
    const token = generateGuestAccessToken()
    const other = generateGuestAccessToken()
    const hash = hashGuestAccessToken(token)

    expect(verifyGuestAccessToken(other, hash)).toBe(false)
    expect(() => verifyGuestAccessToken('short', hash)).not.toThrow()
    expect(verifyGuestAccessToken('short', hash)).toBe(false)
    expect(verifyGuestAccessToken(`${token}!`, hash)).toBe(false)
    expect(verifyGuestAccessToken('a'.repeat(43), hash)).toBe(false)
    expect(verifyGuestAccessToken(token, Buffer.alloc(8))).toBe(false)
    expect(verifyGuestAccessToken(token, 'not-hex')).toBe(false)
    expect(verifyGuestAccessToken(token, 'a'.repeat(64))).toBe(false)
  })

  it('rejects malformed stored values and token generation inputs safely', () => {
    const token = generateGuestAccessToken()

    expect(verifyGuestAccessToken(token, 'zz'.repeat(32))).toBe(false)
    expect(verifyGuestAccessToken(token, new Uint8Array(33))).toBe(false)
    expect(() => hashGuestAccessToken('invalid token with spaces')).toThrow(
      GuestTokenError,
    )
  })
})
