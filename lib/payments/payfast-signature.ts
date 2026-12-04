import { createHash, timingSafeEqual } from 'node:crypto'
import type { PayFastFormField } from '@/lib/contracts/store'

/**
 * PayFast custom-integration signature helpers.
 *
 * Checkout signatures and ITN signatures intentionally use different
 * serializers:
 * - Checkout generation skips blank fields and trims values, matching PayFast's
 *   documented `generateSignature()` implementation.
 * - ITN verification includes every posted field before `signature`, including
 *   empty fields, matching PayFast's documented notification validation code.
 *
 * Neither flow uses alphabetical sorting.
 */

const SIGNATURE_PATTERN = /^[a-fA-F0-9]{32}$/
const AMOUNT_PATTERN = /^\d+\.\d{2}$/

type SignatureField = Pick<PayFastFormField, 'name' | 'value'>

export class InvalidPayFastAmountError extends Error {
  constructor(value: string) {
    super(`Invalid PayFast amount: ${JSON.stringify(value)}`)
    this.name = 'InvalidPayFastAmountError'
  }
}

/**
 * Matches PHP's RFC 1738 `urlencode()` closely enough for PayFast signatures:
 * - spaces become `+`
 * - `-`, `_`, and `.` remain unescaped
 * - all other non-alphanumeric characters use uppercase percent escapes
 */
export function phpUrlEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*~]/g, (character) => {
      return `%${character.charCodeAt(0).toString(16).toUpperCase()}`
    })
    .replace(/%20/g, '+')
}

function encodeBeforeSignature(
  fields: readonly SignatureField[],
  options: { skipBlank: boolean; trimValues: boolean },
): string {
  const encoded: string[] = []

  for (const field of fields) {
    if (field.name === 'signature') break
    if (options.skipBlank && field.value === '') continue

    const value = options.trimValues ? field.value.trim() : field.value
    encoded.push(`${field.name}=${phpUrlEncode(value)}`)
  }

  return encoded.join('&')
}

function appendPassphrase(
  parameterString: string,
  passphrase: string | null | undefined,
  trimPassphrase: boolean,
): string {
  if (passphrase === undefined || passphrase === null || passphrase === '') {
    return parameterString
  }

  const value = trimPassphrase ? passphrase.trim() : passphrase
  return `${parameterString}&passphrase=${phpUrlEncode(value)}`
}

/** The exact string PayFast hashes for a hosted-checkout request. */
export function payFastCheckoutSignatureString(
  fields: readonly SignatureField[],
  passphrase?: string | null,
): string {
  const parameterString = encodeBeforeSignature(fields, {
    skipBlank: true,
    trimValues: true,
  })

  return appendPassphrase(parameterString, passphrase, true)
}

/**
 * The exact string PayFast hashes for an ITN payload. Empty fields are retained
 * because they are part of the posted parameter string.
 */
export function payFastItnSignatureString(
  fields: readonly SignatureField[],
  passphrase?: string | null,
): string {
  const parameterString = encodeBeforeSignature(fields, {
    skipBlank: false,
    trimValues: false,
  })

  return appendPassphrase(parameterString, passphrase, false)
}

function md5Lowercase(value: string): string {
  return createHash('md5').update(value, 'utf8').digest('hex')
}

/** Generates the lowercase MD5 signature for a PayFast checkout request. */
export function generatePayFastSignature(
  fields: readonly SignatureField[],
  passphrase?: string | null,
): string {
  return md5Lowercase(payFastCheckoutSignatureString(fields, passphrase))
}

/**
 * Appends a generated signature without mutating the supplied field order.
 * Any pre-existing signature field is ignored.
 */
export function appendPayFastSignature(
  fields: readonly PayFastFormField[],
  passphrase?: string | null,
): PayFastFormField[] {
  const unsigned = fields.filter((field) => field.name !== 'signature')

  return [
    ...unsigned,
    {
      name: 'signature',
      value: generatePayFastSignature(unsigned, passphrase),
    },
  ]
}

/**
 * Safely compares a 32-character MD5 signature. Malformed, truncated, or
 * non-hex signatures return false without reaching `timingSafeEqual`.
 */
export function constantTimeEqualSignature(
  expected: string,
  provided: string,
): boolean {
  if (!SIGNATURE_PATTERN.test(expected) || !SIGNATURE_PATTERN.test(provided)) {
    return false
  }

  const expectedBuffer = Buffer.from(expected.toLowerCase(), 'ascii')
  const providedBuffer = Buffer.from(provided.toLowerCase(), 'ascii')

  if (expectedBuffer.length !== providedBuffer.length) {
    return false
  }

  return timingSafeEqual(expectedBuffer, providedBuffer)
}

/** Verifies an ITN using the preserved form-field order. */
export function verifyPayFastItnSignature(
  fields: readonly SignatureField[],
  providedSignature: string,
  passphrase?: string | null,
): boolean {
  if (!SIGNATURE_PATTERN.test(providedSignature)) return false

  const expectedSignature = md5Lowercase(
    payFastItnSignatureString(fields, passphrase),
  )

  return constantTimeEqualSignature(expectedSignature, providedSignature)
}

/** Converts a PayFast decimal ZAR string to integer cents without float math. */
export function parsePayFastAmountToCents(value: string): number {
  if (!AMOUNT_PATTERN.test(value)) {
    throw new InvalidPayFastAmountError(value)
  }

  const [whole, fraction] = value.split('.')
  const cents = BigInt(whole) * BigInt(100) + BigInt(fraction)

  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new InvalidPayFastAmountError(value)
  }

  return Number(cents)
}

/** Safely tests a posted amount against the server-calculated integer total. */
export function payFastAmountMatches(
  amountGross: string,
  expectedCents: number,
): boolean {
  if (!Number.isSafeInteger(expectedCents) || expectedCents < 0) return false

  try {
    return parsePayFastAmountToCents(amountGross) === expectedCents
  } catch {
    return false
  }
}

/**
 * Parses a form-encoded ITN body while preserving the original parameter order.
 * `URLSearchParams` also converts `+` back to spaces, which the verifier then
 * re-encodes before hashing.
 */
export function parsePayFastItnBody(body: string): PayFastFormField[] {
  return Array.from(new URLSearchParams(body).entries(), ([name, value]) => ({
    name,
    value,
  }))
}
