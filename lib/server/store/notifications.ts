import { sendEmail } from '@/lib/email'
import { createSuperAdminClient } from '@/lib/super-admin'
import type { Tables } from '@/types/database'

type OutboxRow = Tables<'store_notification_outbox'>
type OrderRow = Tables<'store_orders'>
type SettingsRow = Tables<'business_settings'>

const MAX_ATTEMPTS = 5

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

export async function processStoreNotificationOutbox(limit = 10) {
  const admin = createSuperAdminClient()
  const { data: claimed, error: claimError } = await admin.rpc(
    'claim_store_notification_outbox',
    {
      p_limit: limit,
      p_max_attempts: MAX_ATTEMPTS,
      p_stale_minutes: 5,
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
