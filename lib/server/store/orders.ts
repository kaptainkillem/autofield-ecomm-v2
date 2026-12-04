import {
  adminOrderDetailSchema,
  adminOrderListSchema,
  adminOrderReconcileResultSchema,
  type AdminOrderDetailDTO,
  type AdminOrderListDTO,
  type AdminOrderListQuery,
  type AdminOrderReconcileInput,
  type AdminOrderReconcileResultDTO,
  type AdminOrderSummaryDTO,
  type CancelOrderInput,
  type FulfillmentTransitionInput,
  type ResolutionInput,
} from '@/lib/contracts/store'
import type { StoreAdminContext } from '@/lib/server/store/admin-auth'
import { StoreDomainError } from '@/lib/server/store/errors'
import { loadAdminOrderNotificationSummary } from '@/lib/server/store/notifications'
import type { Tables } from '@/types/database'

type OrderRow = Tables<'store_orders'>
type OrderItemRow = Tables<'store_order_items'>
type EventRow = Tables<'store_order_events'>

function totals(row: OrderRow) {
  return {
    subtotalCents: Number(row.subtotal_cents),
    vatIncludedCents: Number(row.vat_included_cents),
    totalCents: Number(row.total_cents),
    currency: 'ZAR' as const,
  }
}

function mapSummary(row: OrderRow): AdminOrderSummaryDTO {
  return {
    orderId: row.id,
    orderNumber: row.order_number,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    paymentStatus: row.payment_status as AdminOrderSummaryDTO['paymentStatus'],
    fulfillmentStatus:
      row.fulfillment_status as AdminOrderSummaryDTO['fulfillmentStatus'],
    resolutionStatus:
      row.resolution_status as AdminOrderSummaryDTO['resolutionStatus'],
    cancelledAt: row.cancelled_at,
    needsAdminAttention: row.needs_admin_attention,
    attentionReason: row.attention_reason,
    totals: totals(row),
    currency: 'ZAR',
    version: Number(row.version),
    createdAt: row.created_at,
    paidAt: row.paid_at,
    readyForPickupAt: row.ready_for_pickup_at,
  }
}

function mapItem(row: OrderItemRow) {
  return {
    productId: row.product_id,
    sku: row.sku_snapshot,
    name: row.name_snapshot,
    fitmentNotes: row.fitment_snapshot,
    unitPriceCents: Number(row.unit_price_cents),
    quantity: row.quantity,
    lineTotalCents: Number(row.line_total_cents),
  }
}

function mapEvent(row: EventRow) {
  return {
    id: row.id,
    eventType: row.event_type as AdminOrderDetailDTO['events'][number]['eventType'],
    actorUserId: row.actor_user_id,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    note: row.note,
    createdAt: row.created_at,
  }
}

function sanitizeSearch(value: string): string {
  return value.replace(/[,%()]/g, ' ').trim()
}

export async function listAdminOrders(
  context: StoreAdminContext,
  query: AdminOrderListQuery,
): Promise<AdminOrderListDTO> {
  let request = context.admin
    .from('store_orders')
    .select('*', { count: 'exact' })
    .eq('workshop_id', context.workshopId)
    .eq('order_kind', 'store')

  if (query.paymentStatus) request = request.eq('payment_status', query.paymentStatus)
  if (query.fulfillmentStatus) {
    request = request.eq('fulfillment_status', query.fulfillmentStatus)
  }
  if (query.resolutionStatus) {
    request = request.eq('resolution_status', query.resolutionStatus)
  }
  if (query.needsAttention !== undefined) {
    request = request.eq('needs_admin_attention', query.needsAttention === 'true')
  }
  if (query.from) request = request.gte('created_at', `${query.from}T00:00:00.000Z`)
  if (query.to) request = request.lte('created_at', `${query.to}T23:59:59.999Z`)
  if (query.q) {
    const term = sanitizeSearch(query.q)
    if (term) {
      request = request.or(
        `order_number.ilike.%${term}%,customer_name.ilike.%${term}%,customer_phone.ilike.%${term}%,customer_email.ilike.%${term}%`,
      )
    }
  }

  const start = (query.page - 1) * query.pageSize
  const { data, error, count } = await request
    .order('created_at', { ascending: false })
    .range(start, start + query.pageSize - 1)

  if (error) throw error
  const total = count ?? 0

  return adminOrderListSchema.parse({
    items: (data ?? []).map(mapSummary),
    page: query.page,
    pageSize: query.pageSize,
    total,
    hasNextPage: start + query.pageSize < total,
  })
}

async function getOrderRow(
  context: StoreAdminContext,
  orderId: string,
): Promise<OrderRow> {
  const { data, error } = await context.admin
    .from('store_orders')
    .select('*')
    .eq('id', orderId)
    .eq('workshop_id', context.workshopId)
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new StoreDomainError('NOT_FOUND', 'Order not found.', 404)
  }
  return data
}

export async function getAdminOrderDetail(
  context: StoreAdminContext,
  orderId: string,
): Promise<AdminOrderDetailDTO> {
  const row = await getOrderRow(context, orderId)

  const [itemsResult, eventsResult, settingsResult, notifications] =
    await Promise.all([
      context.admin
        .from('store_order_items')
        .select('*')
        .eq('order_id', orderId)
        .eq('workshop_id', context.workshopId)
        .order('name_snapshot', { ascending: true }),
      context.admin
        .from('store_order_events')
        .select('*')
        .eq('order_id', orderId)
        .eq('workshop_id', context.workshopId)
        .order('created_at', { ascending: true }),
      context.admin
        .from('business_settings')
        .select('phone, contact_email')
        .eq('workshop_id', context.workshopId)
        .maybeSingle(),
      loadAdminOrderNotificationSummary(
        context.admin,
        context.workshopId,
        orderId,
      ),
    ])

  if (itemsResult.error) throw itemsResult.error
  if (eventsResult.error) throw eventsResult.error
  if (settingsResult.error) throw settingsResult.error

  return adminOrderDetailSchema.parse({
    ...mapSummary(row),
    items: (itemsResult.data ?? []).map(mapItem),
    vat: {
      isRegistered: row.is_vat_registered,
      rateBps: row.vat_rate_bps === 1500 ? 1500 : 0,
      vatNumber: row.is_vat_registered ? row.vat_number_snapshot : null,
    },
    pickup: {
      workshopName: row.pickup_workshop_name,
      address: row.pickup_address,
      businessHours: row.pickup_business_hours,
      pickupInstructions: row.pickup_instructions,
      contactPhone: settingsResult.data?.phone || 'Contact the workshop',
      contactEmail: settingsResult.data?.contact_email ?? null,
    },
    adminNotes: row.admin_notes,
    cancellationReason: row.cancellation_reason,
    offlineRefundCents: Number(row.offline_refund_cents),
    gatewayProvider: 'payfast',
    gatewayPaymentId: row.gateway_payment_id,
    gatewayStatus: row.gateway_status,
    paidAt: row.paid_at,
    pickedUpAt: row.picked_up_at,
    notifications,
    events: (eventsResult.data ?? []).map(mapEvent),
  })
}

function rpcReason(result: unknown): string {
  if (!result || typeof result !== 'object') return 'unknown'
  const value = result as Record<string, unknown>
  return String(value.reason ?? value.error ?? 'unknown')
}

function mapRpcFailure(reason: string): never {
  if (reason === 'order_not_found' || reason === 'product_not_found') {
    throw new StoreDomainError('NOT_FOUND', 'Order not found.', 404)
  }
  if (
    reason === 'version_conflict' ||
    reason === 'status_conflict' ||
    reason === 'stock_conflict'
  ) {
    throw new StoreDomainError(
      'CONFLICT',
      'This record changed since it was loaded. Reload and retry.',
      409,
    )
  }
  throw new StoreDomainError(
    'VALIDATION_ERROR',
    'The requested order transition is not allowed.',
    422,
  )
}

export async function transitionAdminOrderFulfillment(
  context: StoreAdminContext,
  orderId: string,
  input: FulfillmentTransitionInput,
): Promise<AdminOrderDetailDTO> {
  const order = await getOrderRow(context, orderId)
  if (order.order_kind !== 'store') {
    throw new StoreDomainError(
      'VALIDATION_ERROR',
      'Gateway verification orders cannot enter the pickup workflow.',
      422,
    )
  }

  const { data, error } = await context.admin.rpc(
    'transition_store_order_fulfillment',
    {
      p_workshop_id: context.workshopId,
      p_order_id: orderId,
      p_from: input.from,
      p_to: input.to,
      p_expected_version: input.expectedVersion,
      p_actor_user_id: context.userId,
      p_note: input.note ?? null,
    },
  )

  if (error) throw error
  if (!data || (data as Record<string, unknown>).ok !== true) {
    mapRpcFailure(rpcReason(data))
  }

  return getAdminOrderDetail(context, orderId)
}

export async function resolveAdminOrderOffline(
  context: StoreAdminContext,
  orderId: string,
  input: ResolutionInput,
): Promise<AdminOrderDetailDTO> {
  const { data, error } = await context.admin.rpc(
    'resolve_store_order_offline',
    {
      p_workshop_id: context.workshopId,
      p_order_id: orderId,
      p_expected_version: input.expectedVersion,
      p_resolution_status: input.resolutionStatus,
      p_offline_refund_cents: input.offlineRefundCents,
      p_note: input.note,
      p_actor_user_id: context.userId,
    },
  )

  if (error) throw error
  if (!data || (data as Record<string, unknown>).ok !== true) {
    mapRpcFailure(rpcReason(data))
  }

  return getAdminOrderDetail(context, orderId)
}

export async function cancelAdminOrder(
  context: StoreAdminContext,
  orderId: string,
  input: CancelOrderInput,
): Promise<AdminOrderDetailDTO> {
  const { data, error } = await context.admin.rpc('cancel_store_order', {
    p_workshop_id: context.workshopId,
    p_order_id: orderId,
    p_expected_version: input.expectedVersion,
    p_reason: input.reason,
    p_actor_user_id: context.userId,
  })

  if (error) throw error
  if (!data || (data as Record<string, unknown>).ok !== true) {
    mapRpcFailure(rpcReason(data))
  }

  return getAdminOrderDetail(context, orderId)
}

function mapReconcileFailure(reason: string): never {
  if (reason === 'order_not_found') {
    throw new StoreDomainError('NOT_FOUND', 'Order not found.', 404)
  }
  if (reason === 'version_conflict') {
    throw new StoreDomainError(
      'CONFLICT',
      'This order changed since it was loaded. Reload and retry.',
      409,
    )
  }

  const safeReason = reason.replaceAll('_', ' ').slice(0, 200)
  throw new StoreDomainError(
    'VALIDATION_ERROR',
    `Payment reconciliation was rejected: ${safeReason}.`,
    422,
  )
}

export async function reconcileAdminOrder(
  context: StoreAdminContext,
  orderId: string,
  input: AdminOrderReconcileInput,
): Promise<AdminOrderReconcileResultDTO> {
  const { data, error } = await context.admin.rpc(
    'reconcile_store_order_payment',
    {
      p_workshop_id: context.workshopId,
      p_order_id: orderId,
      p_action: input.action,
      p_payment_event_id: input.paymentEventId ?? null,
      p_expected_version: input.expectedVersion,
      p_actor_user_id: context.userId,
      p_reason: input.reason,
    },
  )

  if (error) throw error

  const result = (data ?? {}) as Record<string, unknown>
  if (result.ok !== true) {
    mapReconcileFailure(String(result.reason ?? 'reconciliation_failed'))
  }

  const outcome =
    result.outcome === 'review_acknowledged'
      ? ('review_acknowledged' as const)
      : ('processed' as const)

  return adminOrderReconcileResultSchema.parse({
    action: input.action,
    outcome,
    order: await getAdminOrderDetail(context, orderId),
  })
}
