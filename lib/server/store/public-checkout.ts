import { createHash } from 'node:crypto'
import type {
  CheckoutRequest,
  CheckoutResponse,
} from '@/lib/contracts/store'
import {
  generateGuestAccessToken,
  hashBufferToPostgresBytea,
  hashGuestAccessToken,
} from '@/lib/payments/guest-token'
import { buildSignedPayFastCheckout } from '@/lib/payments/payfast-checkout'
import { createSuperAdminClient } from '@/lib/super-admin'
import { StoreDomainError } from '@/lib/server/store/errors'
import type { Tables } from '@/types/database'

function canonicalCheckoutPayload(request: CheckoutRequest): string {
  const canonical = {
    items: [...request.items]
      .sort((left, right) => left.productId.localeCompare(right.productId))
      .map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
    customer: {
      name: request.customer.name.trim(),
      phone: request.customer.phone.trim(),
      email: request.customer.email.trim().toLowerCase(),
    },
    acceptedStorePolicy: true,
  }

  return JSON.stringify(canonical)
}

async function resolveWorkshop() {
  const slug = process.env.NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG
  if (!slug) {
    throw new StoreDomainError(
      'STORE_UNAVAILABLE',
      'No storefront workshop is configured.',
      503,
    )
  }

  const admin = createSuperAdminClient()
  const { data, error } = await admin
    .from('workshops')
    .select('id, name, slug, status')
    .eq('slug', slug)
    .maybeSingle()

  if (error) throw error
  if (!data || data.status !== 'active') {
    throw new StoreDomainError(
      'STORE_UNAVAILABLE',
      'The storefront is currently unavailable.',
      404,
    )
  }

  return { admin, workshop: data }
}

export async function createPublicCheckout(
  request: CheckoutRequest,
): Promise<{ response: CheckoutResponse; guestTokenHash: Buffer }> {
  const { admin, workshop } = await resolveWorkshop()
  const guestToken = generateGuestAccessToken()
  const guestTokenHash = hashGuestAccessToken(guestToken)
  const payloadHash = createHash('sha256')
    .update(canonicalCheckoutPayload(request), 'utf8')
    .digest('hex')

  const { data: rpc, error } = await admin.rpc('create_store_checkout', {
    p_workshop_id: workshop.id,
    p_items: request.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
    })),
    p_customer_name: request.customer.name,
    p_customer_phone: request.customer.phone,
    p_customer_email: request.customer.email,
    p_customer_note: null,
    p_idempotency_key: request.idempotencyKey,
    p_request_hash: payloadHash,
    p_guest_token_hash: hashBufferToPostgresBytea(guestTokenHash),
  })

  if (error) {
    const message = error.message || ''
    if (message.includes('insufficient_stock')) {
      throw new StoreDomainError(
        'OUT_OF_STOCK',
        'One or more products no longer have enough stock.',
        422,
      )
    }
    if (
      message.includes('product_unavailable') ||
      message.includes('checkout_disabled') ||
      message.includes('payment_config_unavailable') ||
      message.includes('checkout_prerequisites_missing')
    ) {
      throw new StoreDomainError(
        'STORE_UNAVAILABLE',
        'The store is not available for this checkout.',
        422,
      )
    }
    throw error
  }

  const result = (rpc ?? {}) as Record<string, unknown>
  if (result.ok !== true) {
    const reason = String(result.reason ?? 'checkout_failed')
    if (
      reason === 'idempotency_conflict' ||
      reason === 'checkout_attempt_not_available' ||
      reason === 'order_not_pending'
    ) {
      throw new StoreDomainError(
        'CONFLICT',
        'This checkout key was already used for a different or completed checkout.',
        409,
      )
    }
    throw new StoreDomainError(
      'STORE_UNAVAILABLE',
      'Checkout could not be started.',
      422,
    )
  }

  const orderId = String(result.order_id)
  const { data: rotated, error: rotateError } = await admin
    .from('store_orders')
    .update({
      guest_access_token_hash: hashBufferToPostgresBytea(guestTokenHash),
    } as never)
    .eq('id', orderId)
    .eq('workshop_id', workshop.id)
    .eq('payment_status', 'pending')
    .select('id')

  if (rotateError) throw rotateError
  if (!rotated?.length) {
    throw new StoreDomainError(
      'CONFLICT',
      'This checkout is no longer pending.',
      409,
    )
  }

  const { data: config, error: configError } = await admin
    .from('workshop_payment_configs')
    .select('*')
    .eq('id', String(result.payment_config_id))
    .eq('workshop_id', workshop.id)
    .eq('provider', 'payfast')
    .single()

  if (configError || !config) {
    throw new StoreDomainError(
      'PAYMENT_CONFIG_UNAVAILABLE',
      'The payment configuration is unavailable.',
      503,
    )
  }

  const mode = result.mode === 'live' ? 'live' : 'sandbox'
  const payment = await buildSignedPayFastCheckout({
    context: {
      userId: '',
      role: 'admin',
      workshopId: workshop.id,
      admin,
    },
    config: config as Tables<'workshop_payment_configs'>,
    orderId,
    orderNumber: String(result.order_number),
    amountCents: Number(result.amount_cents),
    customerName: request.customer.name,
    customerEmail: request.customer.email,
    mPaymentId: String(result.m_payment_id),
    mode,
  })

  return {
    guestTokenHash,
    response: {
      orderId,
      orderNumber: String(result.order_number),
      guestAccessToken: guestToken,
      paymentExpiresAt: String(result.payment_expires_at),
      payment,
    },
  }
}
