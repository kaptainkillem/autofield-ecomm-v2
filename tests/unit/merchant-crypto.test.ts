import { describe, expect, it } from 'vitest'
import {
  MerchantCryptoError,
  buildMerchantCredentialKeyring,
  constantTimeEqualText,
  decryptMerchantCredential,
  encryptMerchantCredential,
  loadMerchantCredentialKeyringFromEnv,
  parseVersionedEncryptionKey,
  type MerchantCredentialContext,
} from '@/lib/payments/crypto'

const KEY_V1 = `v1:${'11'.repeat(32)}`
const KEY_V2 = `v2:${'22'.repeat(32)}`
const keyring = buildMerchantCredentialKeyring({ active: KEY_V1 })

const context: MerchantCredentialContext = {
  workshopId: '11111111-1111-4111-8111-111111111111',
  provider: 'payfast',
  mode: 'sandbox',
  field: 'merchant_key',
}

describe('versioned merchant encryption keys', () => {
  it('parses a 32-byte AES key and version', () => {
    const parsed = parseVersionedEncryptionKey(KEY_V1)
    expect(parsed.version).toBe('v1')
    expect(parsed.key).toHaveLength(32)
  })

  it.each([
    '',
    'v1',
    'v1:',
    ':abc',
    'v1:abcd',
    `v1:${'gg'.repeat(32)}`,
    `bad version:${'11'.repeat(32)}`,
  ])('rejects invalid key value %j', (value) => {
    expect(() => parseVersionedEncryptionKey(value)).toThrow(MerchantCryptoError)
  })

  it('rejects duplicate active/previous versions', () => {
    expect(() =>
      buildMerchantCredentialKeyring({ active: KEY_V1, previous: KEY_V1 }),
    ).toThrow(MerchantCryptoError)
  })

  it('loads active and previous keys from environment', () => {
    const loaded = loadMerchantCredentialKeyringFromEnv({
      MERCHANT_CREDENTIALS_ENCRYPTION_KEY: KEY_V2,
      MERCHANT_CREDENTIALS_ENCRYPTION_KEY_PREVIOUS: KEY_V1,
    } as unknown as NodeJS.ProcessEnv)

    expect(loaded.activeVersion).toBe('v2')
    expect(loaded.keys.size).toBe(2)
  })

  it('fails closed when no active key is configured', () => {
    expect(() => loadMerchantCredentialKeyringFromEnv({} as NodeJS.ProcessEnv)).toThrow(
      MerchantCryptoError,
    )
  })
})

describe('AES-256-GCM merchant credential encryption', () => {
  it('round-trips a merchant secret with authenticated context', () => {
    const encrypted = encryptMerchantCredential(
      '46f0cd694581a',
      context,
      keyring,
    )

    expect(encrypted).toMatch(/^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/)
    expect(encrypted).not.toContain('46f0cd694581a')
    expect(decryptMerchantCredential(encrypted, context, keyring)).toBe(
      '46f0cd694581a',
    )
  })

  it('uses a fresh 12-byte IV for each encryption', () => {
    const first = encryptMerchantCredential('same-secret', context, keyring)
    const second = encryptMerchantCredential('same-secret', context, keyring)
    const firstIv = first.split(':')[1]
    const secondIv = second.split(':')[1]

    expect(Buffer.from(firstIv, 'base64url')).toHaveLength(12)
    expect(firstIv).not.toBe(secondIv)
    expect(first).not.toBe(second)
  })

  it.each([
    { ...context, workshopId: '22222222-2222-4222-8222-222222222222' },
    { ...context, mode: 'live' as const },
    { ...context, field: 'passphrase' as const },
    { ...context, provider: 'other' as unknown as 'payfast' },
  ])('rejects decryption when authenticated context changes', (otherContext) => {
    const encrypted = encryptMerchantCredential('secret', context, keyring)

    expect(() =>
      decryptMerchantCredential(encrypted, otherContext, keyring),
    ).toThrow(MerchantCryptoError)
  })

  it.each([
    (parts: string[]) => {
      parts[2] = Buffer.alloc(16, 1).toString('base64url')
      return parts.join(':')
    },
    (parts: string[]) => {
      parts[3] = Buffer.from('tampered').toString('base64url')
      return parts.join(':')
    },
    (parts: string[]) => {
      parts[1] = Buffer.alloc(8).toString('base64url')
      return parts.join(':')
    },
    (parts: string[]) => {
      parts[0] = 'v9'
      return parts.join(':')
    },
  ])('rejects tampered or malformed ciphertext', (tamper) => {
    const encrypted = encryptMerchantCredential('secret', context, keyring)
    const parts = encrypted.split(':')
    const modified = tamper(parts)

    expect(() => decryptMerchantCredential(modified, context, keyring)).toThrow(
      MerchantCryptoError,
    )
  })

  it('rejects malformed envelopes and empty plaintext', () => {
    expect(() =>
      decryptMerchantCredential('not-an-envelope', context, keyring),
    ).toThrow(MerchantCryptoError)
    expect(() => encryptMerchantCredential('', context, keyring)).toThrow(
      MerchantCryptoError,
    )
  })

  it('decrypts old ciphertext during rotation', () => {
    const encrypted = encryptMerchantCredential('old-secret', context, keyring)
    const rotated = buildMerchantCredentialKeyring({
      active: KEY_V2,
      previous: KEY_V1,
    })

    expect(decryptMerchantCredential(encrypted, context, rotated)).toBe(
      'old-secret',
    )
    const newCiphertext = encryptMerchantCredential('new-secret', context, rotated)
    expect(newCiphertext.startsWith('v2:')).toBe(true)
  })

  it('does not decrypt with an unrelated key', () => {
    const encrypted = encryptMerchantCredential('secret', context, keyring)
    const wrong = buildMerchantCredentialKeyring({ active: KEY_V2 })

    expect(() => decryptMerchantCredential(encrypted, context, wrong)).toThrow(
      MerchantCryptoError,
    )
  })
})

describe('constantTimeEqualText', () => {
  it('compares equal and unequal text safely', () => {
    expect(constantTimeEqualText('secret', 'secret')).toBe(true)
    expect(constantTimeEqualText('secret', 'secreu')).toBe(false)
    expect(constantTimeEqualText('secret', 'secret-longer')).toBe(false)
  })
})
