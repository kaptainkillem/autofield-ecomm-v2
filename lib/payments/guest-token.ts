import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43,683}$/
const HASH_PATTERN = /^[a-fA-F0-9]{64}$/
const MIN_TOKEN_BYTES = 32
const SHA256_BYTES = 32

export class GuestTokenError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GuestTokenError'
  }
}

export function generateGuestAccessToken(byteLength = MIN_TOKEN_BYTES): string {
  if (!Number.isInteger(byteLength) || byteLength < MIN_TOKEN_BYTES) {
    throw new GuestTokenError('Guest token entropy must be at least 32 bytes')
  }
  if (byteLength > 512) {
    throw new GuestTokenError('Guest token entropy is unreasonably large')
  }

  return randomBytes(byteLength).toString('base64url')
}

export function isGuestAccessTokenFormat(token: string): boolean {
  return TOKEN_PATTERN.test(token)
}

export function hashGuestAccessToken(token: string): Buffer {
  if (!isGuestAccessTokenFormat(token)) {
    throw new GuestTokenError('Guest access token format is invalid')
  }

  return createHash('sha256').update(token, 'utf8').digest()
}

export function hashGuestAccessTokenHex(token: string): string {
  return hashGuestAccessToken(token).toString('hex')
}

function normaliseStoredHash(storedHash: Buffer | Uint8Array | string): Buffer {
  if (typeof storedHash === 'string') {
    if (!HASH_PATTERN.test(storedHash)) {
      throw new GuestTokenError('Stored guest token hash is invalid')
    }
    return Buffer.from(storedHash, 'hex')
  }

  const buffer = Buffer.from(storedHash)
  if (buffer.length !== SHA256_BYTES) {
    throw new GuestTokenError('Stored guest token hash is invalid')
  }
  return buffer
}

/**
 * Verifies a raw guest token against a stored SHA-256 hash. Malformed tokens,
 * malformed hashes and length mismatches return false without throwing from
 * timingSafeEqual.
 */
export function verifyGuestAccessToken(
  token: string,
  storedHash: Buffer | Uint8Array | string,
): boolean {
  let normalisedHash: Buffer

  try {
    normalisedHash = normaliseStoredHash(storedHash)
  } catch {
    return false
  }

  if (!isGuestAccessTokenFormat(token)) return false

  const candidate = createHash('sha256').update(token, 'utf8').digest()
  if (candidate.length !== normalisedHash.length) return false

  return timingSafeEqual(candidate, normalisedHash)
}
