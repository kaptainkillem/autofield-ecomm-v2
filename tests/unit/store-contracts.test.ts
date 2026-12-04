import { describe, expect, it } from 'vitest'
import {
  PAYFAST_PROCESS_URLS,
  adminProductSchema,
  apiErrorSchema,
  checkoutRequestSchema,
  checkoutResponseSchema,
  paymentConfigMetadataSchema,
  publicVatSchema,
  storeSettingsSchema,
} from '@/lib/contracts/store'

const validCheckout = {
  items: [
    {
      productId: '0e8c63d6-58f8-4d33-b5df-20e94fca6a8f',
      quantity: 2,
    },
  ],
  customer: {
    name: 'Test Buyer',
    phone: '0821234567',
    email: 'buyer@example.co.za',
  },
  acceptedStorePolicy: true,
  idempotencyKey: '8c3af916-b0dc-4a87-9b7c-25e78cd162e2',
} as const

describe('checkoutRequestSchema', () => {
  it('accepts the locked customer checkout fields', () => {
    expect(checkoutRequestSchema.parse(validCheckout)).toEqual(validCheckout)
  })

  it.each([
    ['workshopId', '11111111-1111-4111-8111-111111111111'],
    ['priceCents', 10_000],
    ['totalCents', 20_000],
    ['subtotalCents', 20_000],
    ['vatIncludedCents', 2_608],
    ['currency', 'ZAR'],
    ['merchantId', '10000100'],
    ['merchantKey', '46f0cd694581a'],
    ['passphrase', 'secret'],
  ])('rejects forbidden browser field %s', (field, value) => {
    const result = checkoutRequestSchema.safeParse({
      ...validCheckout,
      [field]: value,
    })

    expect(result.success).toBe(false)
  })

  it('rejects duplicate product lines instead of silently merging them', () => {
    const product = validCheckout.items[0]
    const result = checkoutRequestSchema.safeParse({
      ...validCheckout,
      items: [product, product],
    })

    expect(result.success).toBe(false)
  })

  it('requires explicit pickup policy acceptance', () => {
    const result = checkoutRequestSchema.safeParse({
      ...validCheckout,
      acceptedStorePolicy: false,
    })

    expect(result.success).toBe(false)
  })
})

describe('checkoutResponseSchema', () => {
  it('keeps PayFast fields ordered and exposes no separate credential object', () => {
    const response = checkoutResponseSchema.parse({
      orderId: '0e8c63d6-58f8-4d33-b5df-20e94fca6a8f',
      orderNumber: 'ORD-1042',
      guestAccessToken: 'a'.repeat(64),
      paymentExpiresAt: '2026-12-04T12:30:00+02:00',
      payment: {
        provider: 'payfast',
        mode: 'sandbox',
        actionUrl: PAYFAST_PROCESS_URLS.sandbox,
        method: 'POST',
        fields: [
          { name: 'merchant_id', value: '10000100' },
          { name: 'merchant_key', value: '46f0cd694581a' },
          { name: 'amount', value: '100.00' },
          { name: 'signature', value: 'a'.repeat(32) },
        ],
      },
    })

    expect(response.payment.fields.map((field) => field.name)).toEqual([
      'merchant_id',
      'merchant_key',
      'amount',
      'signature',
    ])
    expect(response.payment).not.toHaveProperty('merchantKey')
    expect(response.payment).not.toHaveProperty('passphrase')
  })
})

describe('VAT and payment metadata contracts', () => {
  it('accepts a registered VAT workshop at 1500 bps', () => {
    expect(
      publicVatSchema.parse({
        isRegistered: true,
        rateBps: 1500,
        vatNumber: '4123456789',
      }),
    ).toBeTruthy()
  })

  it('accepts a non-VAT workshop only at 0 bps without a VAT number', () => {
    expect(
      publicVatSchema.parse({
        isRegistered: false,
        rateBps: 0,
        vatNumber: null,
      }),
    ).toBeTruthy()
    expect(
      publicVatSchema.safeParse({
        isRegistered: false,
        rateBps: 0,
        vatNumber: '4123456789',
      }).success,
    ).toBe(false)
  })

  it('rejects VAT-inclusive claims for a non-VAT workshop', () => {
    expect(
      storeSettingsSchema.safeParse({
        storeEnabled: true,
        checkoutEnabled: true,
        payfastActiveMode: 'sandbox',
        isVatRegistered: false,
        vatNumber: null,
        vatRateBps: 1500,
        pickupAddress: '1 Main Road, Johannesburg',
        businessHours: 'Mon-Fri 08:00-17:00',
        pickupInstructions: 'Bring your order number.',
        returnPolicy: 'Returns are handled directly with the workshop.',
        updatedAt: '2026-12-04T12:30:00+02:00',
      }).success,
    ).toBe(false)
  })

  it('never accepts encrypted or plaintext payment secrets in metadata', () => {
    const result = paymentConfigMetadataSchema.safeParse({
      provider: 'payfast',
      mode: 'sandbox',
      merchantId: '10000100',
      hasMerchantKey: true,
      hasPassphrase: true,
      configVersion: 1,
      isVerified: false,
      verifiedAt: null,
      verifiedOrderId: null,
      updatedAt: '2026-12-04T12:30:00+02:00',
      merchantKey: '46f0cd694581a',
    })

    expect(result.success).toBe(false)
  })
})

describe('admin product and API error contracts', () => {
  it('does not expose availability on the admin product contract', () => {
    const result = adminProductSchema.safeParse({
      id: '0e8c63d6-58f8-4d33-b5df-20e94fca6a8f',
      workshopId: '11111111-1111-4111-8111-111111111111',
      slug: 'front-brake-pads',
      sku: 'BP-001',
      name: 'Front Brake Pads',
      category: 'Brakes',
      description: null,
      fitmentNotes: 'Fits selected VW Polo models',
      imageUrl: null,
      priceCents: 69_000,
      stockQty: 2,
      isFeatured: true,
      lowStockThreshold: 3,
      isActive: true,
      deletedAt: null,
      createdAt: '2026-12-04T12:30:00+02:00',
      updatedAt: '2026-12-04T12:30:00+02:00',
      availability: 'low_stock',
    })

    expect(result.success).toBe(false)
  })

  it('uses a stable API error envelope', () => {
    const result = apiErrorSchema.parse({
      error: {
        code: 'OUT_OF_STOCK',
        message: 'One or more products are no longer available.',
        fieldErrors: {
          items: ['Product BP-001 has insufficient stock.'],
        },
        requestId: 'req_123',
      },
    })

    expect(result.error.code).toBe('OUT_OF_STOCK')
  })
})
