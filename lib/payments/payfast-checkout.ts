import {
  PAYFAST_PROCESS_URLS,
  type CheckoutResponse,
} from '@/lib/contracts/store'
import {
  decryptMerchantCredential,
  loadMerchantCredentialKeyringFromEnv,
} from '@/lib/payments/crypto'
import { appendPayFastSignature } from '@/lib/payments/payfast-signature'
import type { StoreAdminContext } from '@/lib/server/store/admin-auth'
import { StoreDomainError } from '@/lib/server/store/errors'
import type { Tables } from '@/types/database'

function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new StoreDomainError('INTERNAL_ERROR', 'Invalid payment amount.', 500)
  }
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

function siteUrl(): string {
  const value = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '')
  if (!value) {
    throw new StoreDomainError(
      'STORE_UNAVAILABLE',
      'The storefront URL is not configured.',
      503,
    )
  }
  return value
}

export async function buildSignedPayFastCheckout(input: {
  context: StoreAdminContext
  config: Tables<'workshop_payment_configs'>
  orderId: string
  orderNumber: string
  amountCents: number
  customerName: string
  customerEmail: string
  mPaymentId: string
  mode: 'sandbox' | 'live'
}): Promise<CheckoutResponse['payment']> {
  let keyring
  try {
    keyring = loadMerchantCredentialKeyringFromEnv()
  } catch {
    throw new StoreDomainError(
      'INTERNAL_ERROR',
      'Merchant credential encryption is not configured.',
      500,
    )
  }

  const merchantKey = decryptMerchantCredential(
    input.config.encrypted_merchant_key,
    {
      workshopId: input.context.workshopId,
      provider: 'payfast',
      mode: input.mode,
      field: 'merchant_key',
    },
    keyring,
  )
  const passphrase = decryptMerchantCredential(
    input.config.encrypted_passphrase,
    {
      workshopId: input.context.workshopId,
      provider: 'payfast',
      mode: input.mode,
      field: 'passphrase',
    },
    keyring,
  )

  const baseUrl = siteUrl()
  if (input.mode === 'live' && !baseUrl.startsWith('https://')) {
    throw new StoreDomainError(
      'STORE_UNAVAILABLE',
      'Live payments require an HTTPS storefront URL.',
      503,
    )
  }

  const fields = appendPayFastSignature(
    [
      { name: 'merchant_id', value: input.config.merchant_id },
      { name: 'merchant_key', value: merchantKey },
      {
        name: 'return_url',
        value: `${baseUrl}/store/order/${input.orderId}`,
      },
      {
        name: 'cancel_url',
        value: `${baseUrl}/store/checkout?cancelled=1`,
      },
      {
        name: 'notify_url',
        value: `${baseUrl}/api/webhooks/payfast`,
      },
      { name: 'name_first', value: input.customerName.slice(0, 100) },
      { name: 'email_address', value: input.customerEmail.slice(0, 100) },
      { name: 'm_payment_id', value: input.mPaymentId },
      { name: 'amount', value: formatCents(input.amountCents) },
      {
        name: 'item_name',
        value: `Order ${input.orderNumber}`.slice(0, 100),
      },
      { name: 'custom_str1', value: input.orderId },
      { name: 'email_confirmation', value: '1' },
      { name: 'confirmation_address', value: input.customerEmail.slice(0, 100) },
    ],
    passphrase,
  )

  return {
    provider: 'payfast',
    mode: input.mode,
    actionUrl: PAYFAST_PROCESS_URLS[input.mode],
    method: 'POST',
    fields,
  }
}
