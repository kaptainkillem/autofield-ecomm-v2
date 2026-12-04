import { describe, expect, it } from 'vitest'
import {
  PAYFAST_CHECKOUT_FIXTURE,
  PAYFAST_OFFICIAL_ITN_VECTOR,
  PAYFAST_OFFICIAL_ITN_WITH_PASSPHRASE,
  PAYFAST_SPECIAL_CHARACTER_FIELDS,
} from '@/tests/fixtures/backend/payfast-fixtures'
import {
  InvalidPayFastAmountError,
  appendPayFastSignature,
  constantTimeEqualSignature,
  generatePayFastSignature,
  parsePayFastAmountToCents,
  parsePayFastItnBody,
  payFastAmountMatches,
  payFastCheckoutSignatureString,
  payFastItnSignatureString,
  phpUrlEncode,
  verifyPayFastItnSignature,
} from '@/lib/payments/payfast-signature'

describe('phpUrlEncode', () => {
  it('matches PHP urlencode for spaces and reserved characters', () => {
    expect(phpUrlEncode('A&B #1 ~!*\'()')).toBe(
      'A%26B+%231+%7E%21%2A%27%28%29',
    )
  })

  it('leaves PHP-safe and alphanumeric characters unescaped', () => {
    expect(phpUrlEncode('aZ09-_.')).toBe('aZ09-_.')
  })

  it('uses uppercase percent escapes', () => {
    const encoded = phpUrlEncode('https://example.com/a b')
    expect(encoded).toBe('https%3A%2F%2Fexample.com%2Fa+b')
    expect(encoded).not.toMatch(/%[a-f][0-9a-f]/)
  })
})

describe('PayFast official ITN known vector', () => {
  it('verifies the published PayFast SDK fixture without a passphrase', () => {
    expect(
      verifyPayFastItnSignature(
        PAYFAST_OFFICIAL_ITN_VECTOR.fields,
        PAYFAST_OFFICIAL_ITN_VECTOR.signature,
        PAYFAST_OFFICIAL_ITN_VECTOR.passphrase,
      ),
    ).toBe(true)
  })

  it('includes blank posted fields in the ITN parameter string', () => {
    const parameterString = payFastItnSignatureString(
      PAYFAST_OFFICIAL_ITN_VECTOR.fields,
    )

    expect(parameterString).toContain('item_description=&amount_gross=15.00')
    expect(parameterString).toContain(
      'custom_int1=&custom_int2=&custom_int3=&custom_int4=&custom_int5=',
    )
  })

  it('does not require a nonstandard ITN currency field', () => {
    const fields = PAYFAST_OFFICIAL_ITN_VECTOR.fields.filter(
      (field) => field.name !== 'currency',
    )
    expect(fields.some((field) => field.name === 'currency')).toBe(false)
    expect(
      verifyPayFastItnSignature(
        fields,
        PAYFAST_OFFICIAL_ITN_VECTOR.signature,
        null,
      ),
    ).toBe(true)
  })

  it('rejects a tampered field', () => {
    const fields = PAYFAST_OFFICIAL_ITN_VECTOR.fields.map((field) =>
      field.name === 'amount_gross'
        ? { ...field, value: '16.00' }
        : field,
    )

    expect(
      verifyPayFastItnSignature(
        fields,
        PAYFAST_OFFICIAL_ITN_VECTOR.signature,
        null,
      ),
    ).toBe(false)
  })

  it.each([
    '',
    '4078bca2c8987e0e0c4e7230f2f4632',
    '4078bca2c8987e0e0c4e7230f2f4632300',
    'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz',
    '4078bca2-c898-7e0e-0c4e-7230f2f46323',
  ])('safely rejects malformed signature %j', (signature) => {
    expect(() =>
      verifyPayFastItnSignature(
        PAYFAST_OFFICIAL_ITN_VECTOR.fields,
        signature,
        null,
      ),
    ).not.toThrow()
    expect(
      verifyPayFastItnSignature(
        PAYFAST_OFFICIAL_ITN_VECTOR.fields,
        signature,
        null,
      ),
    ).toBe(false)
  })

  it('applies passphrase salting to the published ITN fields', () => {
    const fields = PAYFAST_OFFICIAL_ITN_VECTOR.fields
    const passphrase = PAYFAST_OFFICIAL_ITN_WITH_PASSPHRASE.passphrase

    expect(payFastItnSignatureString(fields, passphrase)).toContain(
      '&passphrase=jt7NOE43FZPn',
    )
    expect(
      verifyPayFastItnSignature(
        fields,
        PAYFAST_OFFICIAL_ITN_WITH_PASSPHRASE.expectedSignature,
        passphrase,
      ),
    ).toBe(true)
  })
})

describe('PayFast checkout signature generation', () => {
  it('matches the checkout regression fixture without a passphrase', () => {
    expect(generatePayFastSignature(PAYFAST_CHECKOUT_FIXTURE.fields)).toBe(
      PAYFAST_CHECKOUT_FIXTURE.signatureWithoutPassphrase,
    )
  })

  it('matches the checkout regression fixture with a passphrase', () => {
    expect(
      generatePayFastSignature(
        PAYFAST_CHECKOUT_FIXTURE.fields,
        PAYFAST_CHECKOUT_FIXTURE.passphrase,
      ),
    ).toBe(PAYFAST_CHECKOUT_FIXTURE.signatureWithPassphrase)
  })

  it('is order-sensitive and never alphabetically sorts fields', () => {
    const ordered = payFastCheckoutSignatureString(
      PAYFAST_CHECKOUT_FIXTURE.fields,
    )
    const reordered = payFastCheckoutSignatureString(
      [...PAYFAST_CHECKOUT_FIXTURE.fields].reverse(),
    )

    expect(ordered).not.toBe(reordered)
    expect(ordered.startsWith('merchant_id=10000100&merchant_key=')).toBe(true)
  })

  it('skips blank fields and trims checkout values', () => {
    const fields = [
      { name: 'merchant_id', value: '10000100' },
      { name: 'item_description', value: '' },
      { name: 'name_first', value: '  Test Buyer  ' },
      { name: 'item_name', value: "A&B #1 ~!*'()" },
    ]

    expect(payFastCheckoutSignatureString(fields)).toBe(
      'merchant_id=10000100&name_first=Test+Buyer&item_name=A%26B+%231+%7E%21%2A%27%28%29',
    )
  })

  it('appends one signature without mutating or reordering fields', () => {
    const signed = appendPayFastSignature(
      PAYFAST_SPECIAL_CHARACTER_FIELDS,
      PAYFAST_CHECKOUT_FIXTURE.passphrase,
    )

    expect(signed.slice(0, -1)).toEqual(PAYFAST_SPECIAL_CHARACTER_FIELDS)
    expect(signed.at(-1)?.name).toBe('signature')
    expect(signed.at(-1)?.value).toMatch(/^[a-f0-9]{32}$/)
  })
})

describe('constantTimeEqualSignature', () => {
  it('returns false rather than throwing for length or encoding mismatches', () => {
    expect(() => constantTimeEqualSignature('abc', 'abcd')).not.toThrow()
    expect(constantTimeEqualSignature('abc', 'abcd')).toBe(false)
    expect(constantTimeEqualSignature('a'.repeat(32), 'g'.repeat(32))).toBe(
      false,
    )
  })

  it('compares valid signatures case-insensitively', () => {
    const hash = '4078bca2c8987e0e0c4e7230f2f46323'
    expect(constantTimeEqualSignature(hash, hash.toUpperCase())).toBe(true)
  })
})

describe('parsePayFastAmountToCents', () => {
  it.each([
    ['0.00', 0],
    ['0.01', 1],
    ['19.99', 1999],
    ['100.00', 10_000],
    ['1250.99', 125_099],
  ])('parses %s exactly as %i cents', (value, expected) => {
    expect(parsePayFastAmountToCents(value)).toBe(expected)
  })

  it.each([
    '',
    '19.9',
    '.99',
    '19',
    '19,99',
    '-19.99',
    '+19.99',
    '1e3',
    ' 19.99',
    '19.99 ',
    '19.999',
    '90071992547409.92',
  ])('rejects invalid or unsafe amount %j', (value) => {
    expect(() => parsePayFastAmountToCents(value)).toThrow(
      InvalidPayFastAmountError,
    )
  })

  it('compares amounts against server-side integer cents', () => {
    expect(payFastAmountMatches('19.99', 1999)).toBe(true)
    expect(payFastAmountMatches('19.98', 1999)).toBe(false)
    expect(payFastAmountMatches('19.99', 19.99)).toBe(false)
    expect(payFastAmountMatches('not-an-amount', 1999)).toBe(false)
  })
})

describe('parsePayFastItnBody', () => {
  it('preserves duplicate and blank fields in posted order', () => {
    const fields = parsePayFastItnBody(
      'm_payment_id=order-1&empty=&item_name=A%26B+Test&m_payment_id=order-1',
    )

    expect(fields).toEqual([
      { name: 'm_payment_id', value: 'order-1' },
      { name: 'empty', value: '' },
      { name: 'item_name', value: 'A&B Test' },
      { name: 'm_payment_id', value: 'order-1' },
    ])
  })
})
