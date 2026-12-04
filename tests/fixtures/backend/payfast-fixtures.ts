import type { PayFastFormField } from '@/lib/contracts/store'

/**
 * Published PayFast validation fixture.
 *
 * Source: PayFast's official PHP SDK, NotificationTest.php, pinned at commit
 * a3a083264f13ab8512e59084765170ad5075344d (2024-02-28).
 * https://github.com/PayFast/payfast-php-sdk/blob/a3a083264f13ab8512e59084765170ad5075344d/tests/PaymentIntegrations/NotificationTest.php
 *
 * The upstream fixture includes blank fields and expects signature
 * 4078bca2c8987e0e0c4e7230f2f46323 without a passphrase. Do not regenerate this
 * fixture from the implementation under test.
 *
 * The public documentation also displays `f103e22c0418655fb03991538c51bfd5`,
 * but it does not publish the complete field values and passphrase that
 * produced that placeholder, so it is not a reproducible assertion vector.
 */
export const PAYFAST_OFFICIAL_ITN_VECTOR: {
  sourceUrl: string
  fields: PayFastFormField[]
  signature: string
  passphrase: null
} = {
  sourceUrl:
    'https://github.com/PayFast/payfast-php-sdk/blob/a3a083264f13ab8512e59084765170ad5075344d/tests/PaymentIntegrations/NotificationTest.php',
  fields: [
    { name: 'm_payment_id', value: '000000020' },
    { name: 'pf_payment_id', value: '1579137' },
    { name: 'payment_status', value: 'COMPLETE' },
    { name: 'item_name', value: 'Order #000000020' },
    { name: 'item_description', value: '' },
    { name: 'amount_gross', value: '15.00' },
    { name: 'amount_fee', value: '-2.30' },
    { name: 'amount_net', value: '12.70' },
    { name: 'custom_str1', value: '' },
    { name: 'custom_str2', value: '' },
    { name: 'custom_str3', value: '' },
    { name: 'custom_str4', value: '' },
    { name: 'custom_str5', value: '' },
    { name: 'custom_int1', value: '' },
    { name: 'custom_int2', value: '' },
    { name: 'custom_int3', value: '' },
    { name: 'custom_int4', value: '' },
    { name: 'custom_int5', value: '' },
    { name: 'name_first', value: 'Tom' },
    { name: 'name_last', value: 'Tom' },
    { name: 'email_address', value: 'lindley+user1@appinlet.com' },
    { name: 'merchant_id', value: '10027938' },
  ],
  signature: '4078bca2c8987e0e0c4e7230f2f46323',
  passphrase: null,
}

/**
 * Checkout regression fixture using PayFast's documented sandbox credentials.
 * The expected hashes were independently generated from the documented
 * `generateSignature()` algorithm; the published fixture above remains the
 * source-of-truth compatibility vector.
 */
export const PAYFAST_CHECKOUT_FIXTURE: {
  passphrase: string
  fields: PayFastFormField[]
  signatureWithoutPassphrase: string
  signatureWithPassphrase: string
} = {
  passphrase: 'jt7NOE43FZPn',
  fields: [
    { name: 'merchant_id', value: '10000100' },
    { name: 'merchant_key', value: '46f0cd694581a' },
    {
      name: 'return_url',
      value: 'https://shop.example.co.za/store/order/example?token=abc123',
    },
    {
      name: 'cancel_url',
      value: 'https://shop.example.co.za/store/checkout?cancelled=1',
    },
    {
      name: 'notify_url',
      value: 'https://shop.example.co.za/api/webhooks/payfast',
    },
    { name: 'name_first', value: 'Test' },
    { name: 'name_last', value: 'Buyer' },
    { name: 'email_address', value: 'buyer@example.co.za' },
    {
      name: 'm_payment_id',
      value: '0e8c63d6-58f8-4d33-b5df-20e94fca6a8f',
    },
    { name: 'amount', value: '1250.99' },
    { name: 'item_name', value: 'Order ORD-1042' },
  ],
  signatureWithoutPassphrase: '83ab4c1e9260f901c27bef6ad138bc43',
  signatureWithPassphrase: '4a08da89d45c6bff416ff3161ebefb5f',
}

/** Same published ITN fields with an added regression passphrase. */
export const PAYFAST_OFFICIAL_ITN_WITH_PASSPHRASE = {
  passphrase: 'jt7NOE43FZPn',
  expectedSignature: '2f65fdd8e74868c390aecabff1acf4b4',
} as const

export const PAYFAST_SPECIAL_CHARACTER_FIELDS: readonly PayFastFormField[] = [
  { name: 'merchant_id', value: '10000100' },
  { name: 'merchant_key', value: '46f0cd694581a' },
  { name: 'item_name', value: "A&B #1 ~!*'()" },
  { name: 'amount', value: '19.99' },
]
