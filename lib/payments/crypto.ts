import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'

const KEY_VERSION_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/
const HEX_KEY_PATTERN = /^[a-fA-F0-9]{64}$/
const CIPHERTEXT_VERSION_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/
const IV_BYTES = 12
const AUTH_TAG_BYTES = 16
const AES_ALGORITHM = 'aes-256-gcm'

export type MerchantCredentialMode = 'sandbox' | 'live'
export type MerchantCredentialField = 'merchant_key' | 'passphrase'

export type MerchantCredentialContext = {
  workshopId: string
  provider: 'payfast'
  mode: MerchantCredentialMode
  field: MerchantCredentialField
}

export type ParsedEncryptionKey = {
  version: string
  key: Buffer
}

export type MerchantCredentialKeyring = {
  activeVersion: string
  keys: ReadonlyMap<string, Buffer>
}

export type MerchantCredentialKeyInput = {
  active: string
  previous?: string | null
}

export class MerchantCryptoError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MerchantCryptoError'
  }
}

export function parseVersionedEncryptionKey(value: string): ParsedEncryptionKey {
  const separator = value.indexOf(':')
  if (separator <= 0 || separator === value.length - 1) {
    throw new MerchantCryptoError(
      'Encryption key must use the format <version>:<64-hex-character-key>',
    )
  }

  const version = value.slice(0, separator)
  const hex = value.slice(separator + 1)

  if (!KEY_VERSION_PATTERN.test(version)) {
    throw new MerchantCryptoError('Encryption key version is invalid')
  }
  if (!HEX_KEY_PATTERN.test(hex)) {
    throw new MerchantCryptoError(
      'Encryption key must contain exactly 64 hexadecimal characters',
    )
  }

  return {
    version,
    key: Buffer.from(hex, 'hex'),
  }
}

export function buildMerchantCredentialKeyring(
  input: MerchantCredentialKeyInput,
): MerchantCredentialKeyring {
  const active = parseVersionedEncryptionKey(input.active)
  const keys = new Map<string, Buffer>([[active.version, active.key]])

  if (input.previous) {
    const previous = parseVersionedEncryptionKey(input.previous)
    if (previous.version === active.version) {
      throw new MerchantCryptoError(
        'Active and previous encryption keys must use different versions',
      )
    }
    keys.set(previous.version, previous.key)
  }

  return {
    activeVersion: active.version,
    keys,
  }
}

export function loadMerchantCredentialKeyringFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): MerchantCredentialKeyring {
  const active = env.MERCHANT_CREDENTIALS_ENCRYPTION_KEY
  if (!active) {
    throw new MerchantCryptoError(
      'MERCHANT_CREDENTIALS_ENCRYPTION_KEY is not configured',
    )
  }

  return buildMerchantCredentialKeyring({
    active,
    previous: env.MERCHANT_CREDENTIALS_ENCRYPTION_KEY_PREVIOUS || null,
  })
}

function contextAad(context: MerchantCredentialContext): Buffer {
  if (!context.workshopId.trim()) {
    throw new MerchantCryptoError('Workshop ID is required for credential AAD')
  }
  if (context.provider !== 'payfast') {
    throw new MerchantCryptoError('Unsupported merchant credential provider')
  }
  if (context.mode !== 'sandbox' && context.mode !== 'live') {
    throw new MerchantCryptoError('Unsupported merchant credential mode')
  }
  if (context.field !== 'merchant_key' && context.field !== 'passphrase') {
    throw new MerchantCryptoError('Unsupported merchant credential field')
  }

  return Buffer.from(
    `${context.workshopId}|${context.provider}|${context.mode}|${context.field}`,
    'utf8',
  )
}

function resolveKey(
  keyring: MerchantCredentialKeyring,
  version: string,
): Buffer {
  const key = keyring.keys.get(version)
  if (!key) {
    throw new MerchantCryptoError(`Unknown encryption key version: ${version}`)
  }
  return key
}

/**
 * Encrypts a merchant secret as:
 * version:base64url(iv):base64url(authTag):base64url(ciphertext)
 */
export function encryptMerchantCredential(
  plaintext: string,
  context: MerchantCredentialContext,
  keyring: MerchantCredentialKeyring,
): string {
  if (!plaintext) {
    throw new MerchantCryptoError('Merchant credential cannot be empty')
  }

  const key = resolveKey(keyring, keyring.activeVersion)
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(AES_ALGORITHM, key, iv)
  cipher.setAAD(contextAad(context))

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ])
  const authTag = cipher.getAuthTag()

  return [
    keyring.activeVersion,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join(':')
}

export function decryptMerchantCredential(
  encoded: string,
  context: MerchantCredentialContext,
  keyring: MerchantCredentialKeyring,
): string {
  const parts = encoded.split(':')
  if (parts.length !== 4) {
    throw new MerchantCryptoError('Encrypted merchant credential is malformed')
  }

  const [version, encodedIv, encodedTag, encodedCiphertext] = parts
  if (!CIPHERTEXT_VERSION_PATTERN.test(version)) {
    throw new MerchantCryptoError('Encrypted credential key version is invalid')
  }

  const iv = Buffer.from(encodedIv, 'base64url')
  const authTag = Buffer.from(encodedTag, 'base64url')
  const ciphertext = Buffer.from(encodedCiphertext, 'base64url')

  if (iv.length !== IV_BYTES) {
    throw new MerchantCryptoError('Encrypted credential IV is invalid')
  }
  if (authTag.length !== AUTH_TAG_BYTES) {
    throw new MerchantCryptoError('Encrypted credential authentication tag is invalid')
  }
  if (ciphertext.length === 0) {
    throw new MerchantCryptoError('Encrypted credential ciphertext is empty')
  }

  const key = resolveKey(keyring, version)

  try {
    const decipher = createDecipheriv(AES_ALGORITHM, key, iv)
    decipher.setAAD(contextAad(context))
    decipher.setAuthTag(authTag)

    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    throw new MerchantCryptoError(
      'Merchant credential authentication failed',
    )
  }
}

/**
 * Constant-time comparison helper for opaque credential values. Exposed for
 * callers that compare already-decoded secrets; normal decryption uses GCM.
 */
export function constantTimeEqualText(expected: string, provided: string): boolean {
  const expectedBuffer = Buffer.from(expected, 'utf8')
  const providedBuffer = Buffer.from(provided, 'utf8')

  if (expectedBuffer.length !== providedBuffer.length) return false
  return timingSafeEqual(expectedBuffer, providedBuffer)
}
