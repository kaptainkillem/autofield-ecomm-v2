import type { NextResponse } from 'next/server'
import {
  guestOrderStatusSchema,
  type GuestOrderStatusDTO,
} from '@/lib/contracts/store'
import {
  normaliseStoredGuestHash,
  verifyGuestAccessToken,
} from '@/lib/payments/guest-token'
import { createSuperAdminClient } from '@/lib/super-admin'
import { StoreDomainError } from '@/lib/server/store/errors'
import type { Tables } from '@/types/database'

const GUEST_COOKIE_MAX_AGE_SECONDS = 24 * 60 * 60

export function guestOrderCookieName(orderId: string): string {
  return `store_guest_${orderId}`
}

export function setGuestOrderCookie(
  response: NextResponse,
  orderId: string,
  rawToken: string,
) {
  response.cookies.set({
    name: guestOrderCookieName(orderId),
    value: rawToken,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: GUEST_COOKIE_MAX_AGE_SECONDS,
  })
}

async function getOrder(
  orderId: string,
): Promise<Tables<'store_orders'>> {
  const admin = createSuperAdminClient()
  const { data, error } = await admin
    .from('store_orders')
    .select('*')
    .eq('id', orderId)
    .eq('order_kind', 'store')
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new StoreDomainError('NOT_FOUND', 'Order not found.', 404)
  }
  return data
}

export async function exchangeGuestAccess(
  orderId: string,
  rawToken: string,
): Promise<{ expiresAt: string }> {
  const order = await getOrder(orderId)
  const storedHash = normaliseStoredGuestHash(order.guest_access_token_hash)

  if (!verifyGuestAccessToken(rawToken, storedHash)) {
    throw new StoreDomainError(
      'FORBIDDEN',
      'The guest order token is invalid.',
      403,
    )
  }

  return {
    expiresAt: new Date(
      Date.now() + GUEST_COOKIE_MAX_AGE_SECONDS * 1000,
    ).toISOString(),
  }
}

export async function getGuestOrderStatus(input: {
  orderId: string
  cookieToken?: string | null
  headerToken?: string | null
  userId?: string | null
}): Promise<GuestOrderStatusDTO> {
  const order = await getOrder(input.orderId)
  const rawToken = input.headerToken || input.cookieToken || null

  let authorized = false
  if (rawToken) {
    authorized = verifyGuestAccessToken(
      rawToken,
      normaliseStoredGuestHash(order.guest_access_token_hash),
    )
  }

  if (!authorized && input.userId && order.customer_profile_id === input.userId) {
    authorized = true
  }

  if (!authorized) {
    throw new StoreDomainError(
      'FORBIDDEN',
      'A valid guest order token is required.',
      403,
    )
  }

  const admin = createSuperAdminClient()
  const [itemsResult, settingsResult] = await Promise.all([
    admin
      .from('store_order_items')
      .select('*')
      .eq('order_id', order.id)
      .eq('workshop_id', order.workshop_id)
      .order('name_snapshot', { ascending: true }),
    admin
      .from('business_settings')
      .select('phone, contact_email')
      .eq('workshop_id', order.workshop_id)
      .maybeSingle(),
  ])

  if (itemsResult.error) throw itemsResult.error
  if (settingsResult.error) throw settingsResult.error

  return guestOrderStatusSchema.parse({
    orderId: order.id,
    orderNumber: order.order_number,
    paymentStatus: order.payment_status,
    fulfillmentStatus: order.fulfillment_status,
    resolutionStatus: order.resolution_status,
    cancelledAt: order.cancelled_at,
    items: (itemsResult.data ?? []).map((item) => ({
      productId: item.product_id,
      sku: item.sku_snapshot,
      name: item.name_snapshot,
      fitmentNotes: item.fitment_snapshot,
      unitPriceCents: Number(item.unit_price_cents),
      quantity: item.quantity,
      lineTotalCents: Number(item.line_total_cents),
    })),
    totals: {
      subtotalCents: Number(order.subtotal_cents),
      vatIncludedCents: Number(order.vat_included_cents),
      totalCents: Number(order.total_cents),
      currency: 'ZAR',
    },
    vat: {
      isRegistered: order.is_vat_registered,
      rateBps: order.vat_rate_bps === 1500 ? 1500 : 0,
      vatNumber: order.is_vat_registered ? order.vat_number_snapshot : null,
    },
    pickup: {
      workshopName: order.pickup_workshop_name,
      address: order.pickup_address,
      businessHours: order.pickup_business_hours,
      pickupInstructions: order.pickup_instructions,
      contactPhone: settingsResult.data?.phone || 'Contact the workshop',
      contactEmail: settingsResult.data?.contact_email ?? null,
    },
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    paidAt: order.paid_at,
    readyForPickupAt: order.ready_for_pickup_at,
    pickedUpAt: order.picked_up_at,
  })
}
