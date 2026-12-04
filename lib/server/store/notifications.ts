import {
  adminNotificationDeliverySchema,
  adminNotificationRetryResultSchema,
  adminOrderNotificationSummarySchema,
  type AdminNotificationRetryResultDTO,
  type AdminOrderNotificationSummaryDTO,
} from '@/lib/contracts/store'
import { sendEmail } from '@/lib/email'
import type { StoreAdminContext } from '@/lib/server/store/admin-auth'
import { StoreDomainError } from '@/lib/server/store/errors'
import { createSuperAdminClient } from '@/lib/super-admin'
import type { Tables } from '@/types/database'

type OutboxRow = Tables<'store_notification_outbox'>
type OrderRow = Tables<'store_orders'>
type SettingsRow = Tables<'business_settings'>

const MAX_ATTEMPTS = 5

/** Removes addresses, URLs, provider keys and token-shaped values. */
export function sanitizeNotificationError(value: string | null): string | null {
  if (!value) return null

  const sanitized = value
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}\b/gi, 'Bearer [redacted]')
    .replace(/\b(?:sk|pk|re|rk)_[A-Za-z0-9_-]{6,}\b/g, '[redacted]')
    .replace(/\b[a-fA-F0-9]{32,}\b/g, '[redacted]')
    .slice(0, 2000)

  return sanitized || null
}

function money(cents: number): string {
  return `R ${(cents / 100).toLocaleString('en-ZA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function renderEmail(
  order: OrderRow,
  settings: SettingsRow,
  eventType: OutboxRow['event_type'],
  items: Tables<'store_order_items'>[],
): { subject: string; html: string; text: string } {
  const workshop = order.pickup_workshop_name
  const vatLine = order.is_vat_registered
    ? `<p>VAT included: <strong>${money(Number(order.vat_included_cents))}</strong></p>`
    : ''

  if (eventType === 'order_paid') {
    const itemRows = items
      .map(
        (item) =>
          `<li>${escapeHtml(item.name_snapshot)} × ${item.quantity} — ${money(Number(item.line_total_cents))}</li>`,
      )
      .join('')

    const subject = `Order ${order.order_number} confirmed — ${workshop}`
    const html = `
      <div style="font-family:system-ui,sans-serif;max-width:620px;margin:auto;color:#222">
        <h2>Order confirmed</h2>
        <p>Hi ${escapeHtml(order.customer_name)},</p>
        <p>Your order <strong>${escapeHtml(order.order_number)}</strong> has been paid.</p>
        <ul>${itemRows}</ul>
        <p>Total: <strong>${money(Number(order.total_cents))}</strong></p>
        ${vatLine}
        <p><strong>Pickup only:</strong> ${escapeHtml(order.pickup_address)}</p>
        <p>${escapeHtml(order.pickup_business_hours)}</p>
        <p>${escapeHtml(order.pickup_instructions)}</p>
      </div>
    `
    const text = [
      `Order ${order.order_number} confirmed`,
      `Total: ${money(Number(order.total_cents))}`,
      order.is_vat_registered
        ? `VAT included: ${money(Number(order.vat_included_cents))}`
        : '',
      `Pickup: ${order.pickup_address}`,
      order.pickup_business_hours,
      order.pickup_instructions,
    ]
      .filter(Boolean)
      .join('\n')

    return { subject, html, text }
  }

  const subject = `Order ${order.order_number} is ready for pickup — ${workshop}`
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:620px;margin:auto;color:#222">
      <h2>Ready for pickup</h2>
      <p>Hi ${escapeHtml(order.customer_name)},</p>
      <p>Order <strong>${escapeHtml(order.order_number)}</strong> is ready to collect.</p>
      <p><strong>${escapeHtml(order.pickup_address)}</strong></p>
      <p>${escapeHtml(order.pickup_business_hours)}</p>
      <p>${escapeHtml(order.pickup_instructions)}</p>
      ${vatLine}
    </div>
  `
  const text = [
    `Order ${order.order_number} is ready for pickup`,
    order.pickup_address,
    order.pickup_business_hours,
    order.pickup_instructions,
    order.is_vat_registered
      ? `VAT included: ${money(Number(order.vat_included_cents))}`
      : '',
  ]
    .filter(Boolean)
    .join('\n')

  return { subject, html, text }
}

async function markFailed(
  admin: ReturnType<typeof createSuperAdminClient>,
  row: OutboxRow,
  error: string,
) {
  const terminal = row.attempt_count >= MAX_ATTEMPTS
  const backoffMinutes = Math.min(60, row.attempt_count * row.attempt_count * 2)

  const { error: updateError } = await admin
    .from('store_notification_outbox')
    .update({
      status: terminal ? 'failed' : 'pending',
      last_error: error.slice(0, 2000),
      next_attempt_at: terminal
        ? null
        : new Date(Date.now() + backoffMinutes * 60_000).toISOString(),
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', row.id)

  if (updateError) {
    console.error('[store-outbox] failed to update failure state:', updateError.code)
  }
}

export async function processStoreNotificationOutbox(
  limit = 10,
  filter?: { workshopId?: string; orderId?: string },
) {
  const admin = createSuperAdminClient()
  const { data: claimed, error: claimError } = await admin.rpc(
    'claim_store_notification_outbox',
    {
      p_limit: limit,
      p_max_attempts: MAX_ATTEMPTS,
      p_stale_minutes: 5,
      p_workshop_id: filter?.workshopId ?? null,
      p_order_id: filter?.orderId ?? null,
    },
  )

  if (claimError) throw claimError

  const rows = (Array.isArray(claimed) ? claimed : []) as OutboxRow[]
  let sent = 0
  let failed = 0

  for (const row of rows) {
    try {
      const { data: order, error: orderError } = await admin
        .from('store_orders')
        .select('*')
        .eq('id', row.order_id)
        .eq('workshop_id', row.workshop_id)
        .eq('order_kind', 'store')
        .maybeSingle()

      if (orderError) throw orderError
      if (!order) {
        await markFailed(admin, row, 'order_not_found')
        failed += 1
        continue
      }

      const [{ data: settings, error: settingsError }, { data: items, error: itemsError }] =
        await Promise.all([
          admin
            .from('business_settings')
            .select('*')
            .eq('workshop_id', row.workshop_id)
            .maybeSingle(),
          admin
            .from('store_order_items')
            .select('*')
            .eq('order_id', order.id)
            .eq('workshop_id', row.workshop_id),
        ])

      if (settingsError) throw settingsError
      if (itemsError) throw itemsError
      if (!settings) {
        await markFailed(admin, row, 'settings_not_found')
        failed += 1
        continue
      }

      const rendered = renderEmail(order, settings, row.event_type, items ?? [])
      const result = await sendEmail({
        to: row.recipient_email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        workshopId: row.workshop_id,
        templateKey:
          row.event_type === 'order_paid'
            ? 'store_order_paid'
            : 'store_order_ready_for_pickup',
      })

      if (!result.success) {
        await markFailed(admin, row, result.error || 'email_send_failed')
        failed += 1
        continue
      }

      const { error: sentError } = await admin
        .from('store_notification_outbox')
        .update({
          status: 'sent',
          sent_at: new Date().toISOString(),
          next_attempt_at: null,
          last_error: null,
          updated_at: new Date().toISOString(),
        } as never)
        .eq('id', row.id)

      if (sentError) throw sentError
      sent += 1
    } catch (error) {
      await markFailed(
        admin,
        row,
        error instanceof Error ? error.message : 'outbox_processing_failed',
      )
      failed += 1
    }
  }

  return { claimed: rows.length, sent, failed }
}

function mapNotificationDelivery(row: OutboxRow) {
  return adminNotificationDeliverySchema.parse({
    status: row.status,
    attemptCount: row.attempt_count,
    lastError: sanitizeNotificationError(row.last_error),
    sentAt: row.sent_at,
    nextAttemptAt: row.next_attempt_at,
  })
}

export async function loadAdminOrderNotificationSummary(
  admin: ReturnType<typeof createSuperAdminClient>,
  workshopId: string,
  orderId: string,
): Promise<AdminOrderNotificationSummaryDTO> {
  const { data, error } = await admin
    .from('store_notification_outbox')
    .select('*')
    .eq('workshop_id', workshopId)
    .eq('order_id', orderId)
    .in('event_type', ['order_paid', 'order_ready_for_pickup'])
    .order('created_at', { ascending: false })

  if (error) throw error

  const orderPaid = data?.find((row) => row.event_type === 'order_paid')
  const readyForPickup = data?.find(
    (row) => row.event_type === 'order_ready_for_pickup',
  )

  return adminOrderNotificationSummarySchema.parse({
    orderPaid: orderPaid ? mapNotificationDelivery(orderPaid) : null,
    readyForPickup: readyForPickup
      ? mapNotificationDelivery(readyForPickup)
      : null,
  })
}

export async function retryFailedOrderNotifications(
  context: StoreAdminContext,
  orderId: string,
): Promise<AdminNotificationRetryResultDTO> {
  const { data: order, error: orderError } = await context.admin
    .from('store_orders')
    .select('id')
    .eq('id', orderId)
    .eq('workshop_id', context.workshopId)
    .eq('order_kind', 'store')
    .maybeSingle()

  if (orderError) throw orderError
  if (!order) {
    throw new StoreDomainError('NOT_FOUND', 'Order not found.', 404)
  }

  const { data: failedRows, error: failedError } = await context.admin
    .from('store_notification_outbox')
    .select('*')
    .eq('workshop_id', context.workshopId)
    .eq('order_id', orderId)
    .eq('status', 'failed')
    .order('created_at', { ascending: true })

  if (failedError) throw failedError
  const rows = failedRows ?? []

  if (rows.length === 0) {
    return adminNotificationRetryResultSchema.parse({
      orderId,
      requeued: 0,
      notifications: await loadAdminOrderNotificationSummary(
        context.admin,
        context.workshopId,
        orderId,
      ),
    })
  }

  const { error: auditError } = await context.admin
    .from('store_order_events')
    .insert(
      rows.map((row) => ({
        workshop_id: context.workshopId,
        order_id: orderId,
        event_type: 'notification_retry_requested',
        actor_user_id: context.userId,
        note: `Retry requested for ${row.event_type}`,
        metadata: {
          outbox_id: row.id,
          event_type: row.event_type,
          previous_status: row.status,
          previous_attempt_count: row.attempt_count,
          previous_error: sanitizeNotificationError(row.last_error),
        },
      })) as never,
    )

  if (auditError) throw auditError

  const { data: requeuedRows, error: requeueError } = await context.admin
    .from('store_notification_outbox')
    .update({
      status: 'pending',
      attempt_count: 0,
      next_attempt_at: null,
      last_error: null,
      updated_at: new Date().toISOString(),
    } as never)
    .eq('workshop_id', context.workshopId)
    .eq('order_id', orderId)
    .eq('status', 'failed')
    .in(
      'id',
      rows.map((row) => row.id),
    )
    .select('id')

  if (requeueError) throw requeueError

  return adminNotificationRetryResultSchema.parse({
    orderId,
    requeued: requeuedRows?.length ?? 0,
    notifications: await loadAdminOrderNotificationSummary(
      context.admin,
      context.workshopId,
      orderId,
    ),
  })
}
