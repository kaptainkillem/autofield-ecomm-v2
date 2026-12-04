import { z } from 'zod'

/**
 * Transport contracts for the V2 store API.
 *
 * This module is intentionally framework-agnostic: it is safe to import from
 * server components, route handlers, browser adapters and tests.
 */

export const ZAR_CURRENCY = 'ZAR' as const
export const PAYFAST_PROVIDER = 'payfast' as const

export const PAYFAST_PROCESS_URLS = {
  sandbox: 'https://sandbox.payfast.co.za/eng/process',
  live: 'https://www.payfast.co.za/eng/process',
} as const

const MAX_SAFE_CENTS = Number.MAX_SAFE_INTEGER
const isoDateTimeSchema = z.string().datetime({ offset: true })
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')
const idSchema = z.uuid()

export const moneyCentsSchema = z
  .number()
  .int('Money must be expressed as integer cents')
  .nonnegative('Money cannot be negative')
  .max(MAX_SAFE_CENTS, 'Money exceeds the safe integer range')

export const positiveMoneyCentsSchema = moneyCentsSchema.positive(
  'Amount must be greater than zero',
)

export const currencySchema = z.literal(ZAR_CURRENCY)
export const paymentModeSchema = z.enum(['sandbox', 'live'])
export const vatRateBpsSchema = z.union([z.literal(0), z.literal(1500)])

export const paymentStatusSchema = z.enum([
  'pending',
  'paid',
  'payment_review_required',
])

export const fulfillmentStatusSchema = z.enum([
  'not_ready',
  'preparing',
  'ready_for_pickup',
  'picked_up',
])

export const resolutionStatusSchema = z.enum([
  'none',
  'resolved_offline',
  'refunded_offline',
])

export const productAvailabilitySchema = z.enum([
  'in_stock',
  'low_stock',
  'out_of_stock',
])

export const orderEventTypeSchema = z.enum([
  'order_created',
  'payment_confirmed',
  'payment_review_required',
  'fulfillment_changed',
  'resolution_changed',
  'order_cancelled',
  'admin_note',
  'payment_verification_recorded',
  'payment_reconciled',
  'payment_review_acknowledged',
  'payment_expiry_flagged',
  'notification_retry_requested',
])

export const apiErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'STORE_UNAVAILABLE',
  'CHECKOUT_DISABLED',
  'OUT_OF_STOCK',
  'PAYMENT_CONFIG_UNAVAILABLE',
  'PAYMENT_REVIEW_REQUIRED',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
])

export const apiErrorSchema = z
  .object({
    error: z
      .object({
        code: apiErrorCodeSchema,
        message: z.string().min(1).max(500),
        fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
        requestId: z.string().min(1).max(200).optional(),
      })
      .strict(),
  })
  .strict()

export type ApiError = z.infer<typeof apiErrorSchema>
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>
export type ApiSuccess<T> = { data: T }

export function apiSuccessSchema<T extends z.ZodType>(data: T) {
  return z.object({ data }).strict()
}

export const paginationQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict()

export type PaginationQuery = z.infer<typeof paginationQuerySchema>
export type PaginatedDTO<T> = {
  items: T[]
  page: number
  pageSize: number
  total: number
  hasNextPage: boolean
}

// ---------------------------------------------------------------------------
// VAT, store settings and pickup details
// ---------------------------------------------------------------------------

export const publicVatSchema = z
  .object({
    isRegistered: z.boolean(),
    rateBps: vatRateBpsSchema,
    vatNumber: z.string().trim().min(1).max(50).nullable(),
  })
  .strict()
  .superRefine((vat, ctx) => {
    if (vat.isRegistered) {
      if (vat.rateBps !== 1500) {
        ctx.addIssue({
          code: 'custom',
          path: ['rateBps'],
          message: 'A registered VAT vendor must use a 1500 bps rate',
        })
      }
      if (!vat.vatNumber) {
        ctx.addIssue({
          code: 'custom',
          path: ['vatNumber'],
          message: 'A registered VAT vendor must expose its VAT number',
        })
      }
    } else {
      if (vat.rateBps !== 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['rateBps'],
          message: 'A non-VAT vendor must use a 0 bps rate',
        })
      }
      if (vat.vatNumber !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['vatNumber'],
          message: 'A non-VAT vendor must not expose a VAT number',
        })
      }
    }
  })

export type PublicVatDTO = z.infer<typeof publicVatSchema>

export const pickupDetailsSchema = z
  .object({
    workshopName: z.string().trim().min(1).max(200),
    address: z.string().trim().min(1).max(1000),
    businessHours: z.string().trim().min(1).max(1000),
    pickupInstructions: z.string().trim().min(1).max(1000),
    contactPhone: z.string().trim().min(1).max(30),
    contactEmail: z.string().trim().email().max(254).nullable(),
  })
  .strict()

export type PickupDetailsDTO = z.infer<typeof pickupDetailsSchema>

export const storeSettingsSchema = z
  .object({
    storeEnabled: z.boolean(),
    checkoutEnabled: z.boolean(),
    payfastActiveMode: paymentModeSchema,
    isVatRegistered: z.boolean(),
    vatNumber: z.string().trim().min(1).max(50).nullable(),
    vatRateBps: vatRateBpsSchema,
    pickupAddress: z.string().trim().min(1).max(1000),
    businessHours: z.string().trim().min(1).max(1000),
    pickupInstructions: z.string().trim().min(1).max(1000),
    returnPolicy: z.string().trim().min(1).max(5000),
    updatedAt: isoDateTimeSchema,
  })
  .strict()
  .superRefine((settings, ctx) => {
    if (settings.isVatRegistered) {
      if (settings.vatRateBps !== 1500) {
        ctx.addIssue({
          code: 'custom',
          path: ['vatRateBps'],
          message: 'A registered VAT vendor must use a 1500 bps rate',
        })
      }
      if (!settings.vatNumber) {
        ctx.addIssue({
          code: 'custom',
          path: ['vatNumber'],
          message: 'A registered VAT vendor must supply a VAT number',
        })
      }
    } else {
      if (settings.vatRateBps !== 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['vatRateBps'],
          message: 'A non-VAT vendor must use a 0 bps rate',
        })
      }
      if (settings.vatNumber !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['vatNumber'],
          message: 'A non-VAT vendor must not supply a VAT number',
        })
      }
    }
  })

export type StoreSettingsDTO = z.infer<typeof storeSettingsSchema>

export const storeActivationChecklistSchema = z
  .object({
    gatewayVerified: z.boolean(),
    pickupDetailsConfigured: z.boolean(),
    returnPolicyConfigured: z.boolean(),
    vatConfigured: z.boolean(),
    hasActiveProduct: z.boolean(),
    ready: z.boolean(),
  })
  .strict()

export type StoreActivationChecklistDTO = z.infer<
  typeof storeActivationChecklistSchema
>

export const storeSettingsStatusSchema = z
  .object({
    settings: storeSettingsSchema,
    gatewayVerified: z.boolean(),
    activationChecklist: storeActivationChecklistSchema,
  })
  .strict()

export type StoreSettingsStatusDTO = z.infer<
  typeof storeSettingsStatusSchema
>

export const storeSettingsPatchSchema = z
  .object({
    storeEnabled: z.boolean().optional(),
    checkoutEnabled: z.boolean().optional(),
    payfastActiveMode: paymentModeSchema.optional(),
    isVatRegistered: z.boolean().optional(),
    vatNumber: z.string().trim().min(1).max(50).nullable().optional(),
    vatRateBps: vatRateBpsSchema.optional(),
    pickupAddress: z.string().trim().min(1).max(1000).optional(),
    businessHours: z.string().trim().min(1).max(1000).optional(),
    pickupInstructions: z.string().trim().min(1).max(1000).optional(),
    returnPolicy: z.string().trim().min(1).max(5000).optional(),
  })
  .strict()

export type StoreSettingsPatch = z.infer<typeof storeSettingsPatchSchema>

// ---------------------------------------------------------------------------
// Product catalog and inventory
// ---------------------------------------------------------------------------

export const productSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug must contain lowercase letters, numbers and single hyphens',
  )

export const publicProductSchema = z
  .object({
    id: idSchema,
    slug: productSlugSchema,
    sku: z.string().trim().min(1).max(120),
    name: z.string().trim().min(1).max(200),
    category: z.string().trim().min(1).max(100),
    description: z.string().max(5000).nullable(),
    fitmentNotes: z.string().max(2000).nullable(),
    imageUrl: z.string().url().max(2000).nullable(),
    priceCents: positiveMoneyCentsSchema,
    stockQty: z.number().int().nonnegative(),
    availability: productAvailabilitySchema,
    isFeatured: z.boolean(),
  })
  .strict()

export type PublicProductDTO = z.infer<typeof publicProductSchema>

export const publicProductListSchema = z
  .object({
    workshop: z
      .object({
        slug: z.string().min(1).max(120),
        name: z.string().min(1).max(200),
      })
      .strict(),
    vat: publicVatSchema,
    items: z.array(publicProductSchema),
    categories: z.array(z.string().min(1).max(100)),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().nonnegative(),
    hasNextPage: z.boolean(),
  })
  .strict()

export type PublicProductListDTO = z.infer<typeof publicProductListSchema>

export const publicStorefrontPickupSchema = z
  .object({
    address: z.string(),
    businessHours: z.string(),
    pickupInstructions: z.string(),
    returnPolicy: z.string(),
  })
  .strict()

export const publicStorefrontSchema = z
  .object({
    workshop: z
      .object({
        slug: z.string().min(1).max(120),
        name: z.string().min(1).max(200),
      })
      .strict(),
    storeEnabled: z.boolean(),
    checkoutEnabled: z.boolean(),
    vat: publicVatSchema,
    pickup: publicStorefrontPickupSchema,
    items: z.array(publicProductSchema),
    categories: z.array(z.string().min(1).max(100)),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().nonnegative(),
    hasNextPage: z.boolean(),
  })
  .strict()

export type PublicStorefrontDTO = z.infer<typeof publicStorefrontSchema>

export const publicProductListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  fitment: z.string().trim().max(200).optional(),
  featuredOnly: z.coerce.boolean().optional(),
})

export type PublicProductListQuery = z.infer<
  typeof publicProductListQuerySchema
>

export const adminProductSchema = publicProductSchema
  .omit({ availability: true })
  .extend({
    workshopId: idSchema,
    lowStockThreshold: z.number().int().nonnegative(),
    isActive: z.boolean(),
    deletedAt: isoDateTimeSchema.nullable(),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict()

export type AdminProductDTO = z.infer<typeof adminProductSchema>

export const productInputSchema = z
  .object({
    slug: productSlugSchema,
    sku: z.string().trim().min(1).max(120),
    name: z.string().trim().min(1).max(200),
    category: z.string().trim().min(1).max(100),
    description: z.string().max(5000).nullable().optional(),
    fitmentNotes: z.string().max(2000).nullable().optional(),
    imageUrl: z.string().url().max(2000).nullable().optional(),
    priceCents: positiveMoneyCentsSchema,
    stockQty: z.number().int().nonnegative().default(0),
    lowStockThreshold: z.number().int().nonnegative().default(3),
    isActive: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
  })
  .strict()

export type ProductInput = z.infer<typeof productInputSchema>

export const productPatchSchema = productInputSchema.partial().strict()
export type ProductPatch = z.infer<typeof productPatchSchema>

export const stockAdjustmentInputSchema = z
  .object({
    delta: z.number().int().min(-1_000_000).max(1_000_000).refine(
      (delta) => delta !== 0,
      'Stock adjustment cannot be zero',
    ),
    reason: z.string().trim().min(3).max(500),
    expectedStockQty: z.number().int().nonnegative().optional(),
  })
  .strict()

export type StockAdjustmentInput = z.infer<typeof stockAdjustmentInputSchema>

export const productImageUploadResponseSchema = z
  .object({
    path: z.string().min(1).max(1000),
    publicUrl: z.string().url().max(2000),
  })
  .strict()

export type ProductImageUploadResponse = z.infer<
  typeof productImageUploadResponseSchema
>

export const adminProductListSchema = z
  .object({
    items: z.array(adminProductSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().nonnegative(),
    hasNextPage: z.boolean(),
  })
  .strict()

export type AdminProductListDTO = z.infer<typeof adminProductListSchema>

export const adminProductListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(200).optional(),
  category: z.string().trim().max(100).optional(),
  active: z.enum(['true', 'false']).optional(),
  lowStock: z.enum(['true', 'false']).optional(),
})

export type AdminProductListQuery = z.infer<
  typeof adminProductListQuerySchema
>

// ---------------------------------------------------------------------------
// Cart and checkout
// ---------------------------------------------------------------------------

export const cartItemSchema = z
  .object({
    productId: idSchema,
    quantity: z.number().int().min(1).max(99),
  })
  .strict()

export type CartItem = z.infer<typeof cartItemSchema>

export const checkoutRequestSchema = z
  .object({
    items: z
      .array(cartItemSchema)
      .min(1)
      .max(50)
      .superRefine((items, ctx) => {
        const seen = new Set<string>()
        items.forEach((item, index) => {
          if (seen.has(item.productId)) {
            ctx.addIssue({
              code: 'custom',
              path: [index, 'productId'],
              message: 'Combine duplicate products into one quantity',
            })
          }
          seen.add(item.productId)
        })
      }),
    customer: z
      .object({
        name: z.string().trim().min(2).max(100),
        phone: z.string().trim().min(7).max(30),
        email: z.string().trim().email().max(254),
      })
      .strict(),
    acceptedStorePolicy: z.literal(true),
    idempotencyKey: z.string().trim().min(16).max(128),
  })
  .strict()

export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>
export type CustomerContact = CheckoutRequest['customer']

export const payFastFormFieldSchema = z
  .object({
    name: z.string().min(1).max(100),
    value: z.string().max(5000),
  })
  .strict()

export type PayFastFormField = z.infer<typeof payFastFormFieldSchema>

export const checkoutResponseSchema = z
  .object({
    orderId: idSchema,
    orderNumber: z.string().min(1).max(50),
    guestAccessToken: z.string().min(32).max(512),
    paymentExpiresAt: isoDateTimeSchema,
    payment: z
      .object({
        provider: z.literal(PAYFAST_PROVIDER),
        mode: paymentModeSchema,
        actionUrl: z.string().url(),
        method: z.literal('POST'),
        fields: z.array(payFastFormFieldSchema).min(1).max(100),
      })
      .strict(),
  })
  .strict()

export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>

// ---------------------------------------------------------------------------
// Orders and guest status
// ---------------------------------------------------------------------------

export const orderItemSnapshotSchema = z
  .object({
    productId: idSchema.nullable(),
    sku: z.string().min(1).max(120),
    name: z.string().min(1).max(200),
    fitmentNotes: z.string().max(2000).nullable(),
    unitPriceCents: positiveMoneyCentsSchema,
    quantity: z.number().int().min(1),
    lineTotalCents: positiveMoneyCentsSchema,
  })
  .strict()

export type OrderItemSnapshotDTO = z.infer<typeof orderItemSnapshotSchema>

export const orderTotalsSchema = z
  .object({
    subtotalCents: positiveMoneyCentsSchema,
    vatIncludedCents: moneyCentsSchema,
    totalCents: positiveMoneyCentsSchema,
    currency: currencySchema,
  })
  .strict()

export type OrderTotalsDTO = z.infer<typeof orderTotalsSchema>

export const guestOrderStatusSchema = z
  .object({
    orderId: idSchema,
    orderNumber: z.string().min(1).max(50),
    paymentStatus: paymentStatusSchema,
    fulfillmentStatus: fulfillmentStatusSchema,
    resolutionStatus: resolutionStatusSchema,
    cancelledAt: isoDateTimeSchema.nullable(),
    items: z.array(orderItemSnapshotSchema),
    totals: orderTotalsSchema,
    vat: publicVatSchema,
    pickup: pickupDetailsSchema,
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
    paidAt: isoDateTimeSchema.nullable(),
    readyForPickupAt: isoDateTimeSchema.nullable(),
    pickedUpAt: isoDateTimeSchema.nullable(),
  })
  .strict()

export type GuestOrderStatusDTO = z.infer<typeof guestOrderStatusSchema>

export const guestOrderAccessRequestSchema = z
  .object({
    guestAccessToken: z.string().min(43).max(683),
  })
  .strict()

export type GuestOrderAccessRequest = z.infer<
  typeof guestOrderAccessRequestSchema
>

export const guestOrderAccessResponseSchema = z
  .object({
    orderId: idSchema,
    expiresAt: isoDateTimeSchema,
  })
  .strict()

export type GuestOrderAccessResponse = z.infer<
  typeof guestOrderAccessResponseSchema
>

export const adminOrderSummarySchema = z
  .object({
    orderId: idSchema,
    orderNumber: z.string().min(1).max(50),
    customerName: z.string().min(1).max(100),
    customerPhone: z.string().min(1).max(30),
    customerEmail: z.string().email().max(254),
    paymentStatus: paymentStatusSchema,
    fulfillmentStatus: fulfillmentStatusSchema,
    resolutionStatus: resolutionStatusSchema,
    cancelledAt: isoDateTimeSchema.nullable(),
    needsAdminAttention: z.boolean(),
    attentionReason: z.string().max(2000).nullable(),
    totals: orderTotalsSchema,
    currency: currencySchema,
    version: z.number().int().nonnegative(),
    createdAt: isoDateTimeSchema,
    paidAt: isoDateTimeSchema.nullable(),
    readyForPickupAt: isoDateTimeSchema.nullable(),
  })
  .strict()

export type AdminOrderSummaryDTO = z.infer<typeof adminOrderSummarySchema>

export const orderEventSchema = z
  .object({
    id: idSchema,
    eventType: orderEventTypeSchema,
    actorUserId: idSchema.nullable(),
    fromStatus: z.string().max(100).nullable(),
    toStatus: z.string().max(100).nullable(),
    note: z.string().max(2000).nullable(),
    createdAt: isoDateTimeSchema,
  })
  .strict()

export type StoreOrderEventDTO = z.infer<typeof orderEventSchema>

export const storeNotificationStatusSchema = z.enum([
  'pending',
  'sending',
  'sent',
  'failed',
  'skipped',
])

export const adminNotificationDeliverySchema = z
  .object({
    status: storeNotificationStatusSchema,
    attemptCount: z.number().int().nonnegative(),
    lastError: z.string().max(2000).nullable(),
    sentAt: isoDateTimeSchema.nullable(),
    nextAttemptAt: isoDateTimeSchema.nullable(),
  })
  .strict()

export type AdminNotificationDeliveryDTO = z.infer<
  typeof adminNotificationDeliverySchema
>

export const adminOrderNotificationSummarySchema = z
  .object({
    orderPaid: adminNotificationDeliverySchema.nullable(),
    readyForPickup: adminNotificationDeliverySchema.nullable(),
  })
  .strict()

export type AdminOrderNotificationSummaryDTO = z.infer<
  typeof adminOrderNotificationSummarySchema
>

export const adminOrderDetailSchema = adminOrderSummarySchema
  .extend({
    items: z.array(orderItemSnapshotSchema),
    vat: publicVatSchema,
    pickup: pickupDetailsSchema,
    adminNotes: z.string().max(5000).nullable(),
    cancellationReason: z.string().max(1000).nullable(),
    offlineRefundCents: moneyCentsSchema,
    gatewayProvider: z.literal(PAYFAST_PROVIDER),
    gatewayPaymentId: z.string().max(200).nullable(),
    gatewayStatus: z.string().max(100).nullable(),
    paidAt: isoDateTimeSchema.nullable(),
    pickedUpAt: isoDateTimeSchema.nullable(),
    notifications: adminOrderNotificationSummarySchema,
    events: z.array(orderEventSchema),
  })
  .strict()

export type AdminOrderDetailDTO = z.infer<typeof adminOrderDetailSchema>

export const adminOrderListQuerySchema = paginationQuerySchema.extend({
  paymentStatus: paymentStatusSchema.optional(),
  fulfillmentStatus: fulfillmentStatusSchema.optional(),
  resolutionStatus: resolutionStatusSchema.optional(),
  needsAttention: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(200).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
})

export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>

export const adminOrderListSchema = z
  .object({
    items: z.array(adminOrderSummarySchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().nonnegative(),
    hasNextPage: z.boolean(),
  })
  .strict()

export type AdminOrderListDTO = z.infer<typeof adminOrderListSchema>

export const fulfillmentTransitionInputSchema = z
  .object({
    from: fulfillmentStatusSchema,
    to: fulfillmentStatusSchema,
    expectedVersion: z.number().int().nonnegative(),
    note: z.string().trim().max(2000).optional(),
  })
  .strict()
  .superRefine((transition, ctx) => {
    const allowed: Record<
      z.infer<typeof fulfillmentStatusSchema>,
      z.infer<typeof fulfillmentStatusSchema>
    > = {
      not_ready: 'preparing',
      preparing: 'ready_for_pickup',
      ready_for_pickup: 'picked_up',
      picked_up: 'picked_up',
    }
    if (allowed[transition.from] !== transition.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'Invalid fulfillment transition',
      })
    }
    if (transition.from === 'picked_up') {
      ctx.addIssue({
        code: 'custom',
        path: ['from'],
        message: 'A picked-up order cannot transition again',
      })
    }
  })

export type FulfillmentTransitionInput = z.infer<
  typeof fulfillmentTransitionInputSchema
>

export const resolutionInputSchema = z
  .object({
    resolutionStatus: z.enum(['resolved_offline', 'refunded_offline']),
    offlineRefundCents: moneyCentsSchema.default(0),
    note: z.string().trim().min(3).max(2000),
    expectedVersion: z.number().int().nonnegative(),
  })
  .strict()

export type ResolutionInput = z.infer<typeof resolutionInputSchema>

export const cancelOrderInputSchema = z
  .object({
    reason: z.string().trim().min(3).max(1000),
    expectedVersion: z.number().int().nonnegative(),
  })
  .strict()

export type CancelOrderInput = z.infer<typeof cancelOrderInputSchema>

export const orderReconciliationActionSchema = z.enum([
  'reprocess_verified_event',
  'acknowledge_review',
])

export type OrderReconciliationAction = z.infer<
  typeof orderReconciliationActionSchema
>

export const adminOrderReconcileInputSchema = z
  .object({
    action: orderReconciliationActionSchema,
    paymentEventId: idSchema.optional(),
    expectedVersion: z.number().int().nonnegative(),
    reason: z.string().trim().min(3).max(2000),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.action === 'reprocess_verified_event' && !input.paymentEventId) {
      ctx.addIssue({
        code: 'custom',
        path: ['paymentEventId'],
        message: 'A verified payment event is required for reconciliation',
      })
    }
    if (input.action === 'acknowledge_review' && input.paymentEventId) {
      ctx.addIssue({
        code: 'custom',
        path: ['paymentEventId'],
        message: 'Acknowledge review does not accept a payment event',
      })
    }
  })

export type AdminOrderReconcileInput = z.infer<
  typeof adminOrderReconcileInputSchema
>

export const adminOrderReconcileResultSchema = z
  .object({
    action: orderReconciliationActionSchema,
    outcome: z.enum(['processed', 'review_acknowledged']),
    order: adminOrderDetailSchema,
  })
  .strict()

export type AdminOrderReconcileResultDTO = z.infer<
  typeof adminOrderReconcileResultSchema
>

export const adminNotificationRetryResultSchema = z
  .object({
    orderId: idSchema,
    requeued: z.number().int().nonnegative(),
    notifications: adminOrderNotificationSummarySchema,
  })
  .strict()

export type AdminNotificationRetryResultDTO = z.infer<
  typeof adminNotificationRetryResultSchema
>

// ---------------------------------------------------------------------------
// Payment configuration
// ---------------------------------------------------------------------------

export const paymentConfigMetadataSchema = z
  .object({
    provider: z.literal(PAYFAST_PROVIDER),
    mode: paymentModeSchema,
    merchantId: z.string().regex(/^\d{1,8}$/),
    hasMerchantKey: z.boolean(),
    hasPassphrase: z.boolean(),
    configVersion: z.number().int().positive(),
    isVerified: z.boolean(),
    verifiedAt: isoDateTimeSchema.nullable(),
    verifiedOrderId: idSchema.nullable(),
    updatedAt: isoDateTimeSchema,
  })
  .strict()

export type PaymentConfigMetadataDTO = z.infer<
  typeof paymentConfigMetadataSchema
>

export const paymentConfigListSchema = z
  .object({
    activeMode: paymentModeSchema,
    configs: z.array(paymentConfigMetadataSchema),
  })
  .strict()

export type PaymentConfigListDTO = z.infer<
  typeof paymentConfigListSchema
>

export const paymentConfigWriteSchema = z
  .object({
    merchantId: z.string().regex(/^\d{1,8}$/),
    merchantKey: z.string().trim().min(1).max(500).optional(),
    passphrase: z.string().min(1).max(500).optional(),
  })
  .strict()

export type PaymentConfigWriteInput = z.infer<
  typeof paymentConfigWriteSchema
>

export const paymentVerificationInputSchema = z
  .object({
    checkoutOrderId: idSchema,
    merchantReference: z.string().trim().min(1).max(200),
    confirmedReceived: z.literal(true),
  })
  .strict()

export type PaymentVerificationInput = z.infer<
  typeof paymentVerificationInputSchema
>

// ---------------------------------------------------------------------------
// Sales summary and internal payment/audit types
// ---------------------------------------------------------------------------

export const storeSalesSummaryQuerySchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .strict()
  .superRefine((query, ctx) => {
    if (Boolean(query.from) !== Boolean(query.to)) {
      ctx.addIssue({
        code: 'custom',
        path: [query.from ? 'to' : 'from'],
        message: 'Provide both from and to, or neither',
      })
    }
    if (query.from && query.to && query.from > query.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'The to date must be on or after the from date',
      })
    }
  })

export type StoreSalesSummaryQuery = z.infer<
  typeof storeSalesSummaryQuerySchema
>

export const storeSalesSummarySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    currency: currencySchema,
    grossPaidCents: moneyCentsSchema,
    paidOrderCount: z.number().int().nonnegative(),
    offlineRefundedCents: moneyCentsSchema,
    netAfterOfflineRefundsCents: moneyCentsSchema,
    needsAttentionCount: z.number().int().nonnegative(),
  })
  .strict()

export type StoreSalesSummaryDTO = z.infer<typeof storeSalesSummarySchema>

export const inventoryEventSchema = z
  .object({
    id: idSchema,
    productId: idSchema,
    orderId: idSchema.nullable(),
    delta: z.number().int(),
    previousStockQty: z.number().int().nonnegative(),
    newStockQty: z.number().int().nonnegative(),
    reason: z.string().min(1).max(500),
    actorUserId: idSchema.nullable(),
    createdAt: isoDateTimeSchema,
  })
  .strict()

export type InventoryEventDTO = z.infer<typeof inventoryEventSchema>

export const stockAdjustmentResultSchema = z
  .object({
    stockQty: z.number().int().nonnegative(),
    inventoryEvent: inventoryEventSchema,
  })
  .strict()

export type StockAdjustmentResultDTO = z.infer<
  typeof stockAdjustmentResultSchema
>

export const payFastItnPayloadSchema = z
  .object({
    m_payment_id: z.string().min(1).max(100).optional(),
    pf_payment_id: z.string().min(1).max(100),
    payment_status: z.string().min(1).max(50),
    item_name: z.string().max(100).optional(),
    item_description: z.string().max(255).optional(),
    amount_gross: z.string().max(50).optional(),
    amount_fee: z.string().max(50).optional(),
    amount_net: z.string().max(50).optional(),
    name_first: z.string().max(100).optional(),
    name_last: z.string().max(100).optional(),
    email_address: z.string().max(254).optional(),
    merchant_id: z.string().regex(/^\d{1,8}$/),
    signature: z.string().regex(/^[a-fA-F0-9]{32}$/),
  })
  .passthrough()

export type PayFastItnPayload = z.infer<typeof payFastItnPayloadSchema>

export const paymentProcessingOutcomeSchema = z.enum([
  'processed',
  'duplicate',
  'payment_review_required',
  'rejected',
])

export const paymentProcessingResultSchema = z
  .object({
    outcome: paymentProcessingOutcomeSchema,
    orderId: idSchema.nullable(),
    workshopId: idSchema.nullable(),
    gatewayPaymentId: z.string().max(100).nullable(),
    reason: z.string().max(500).nullable(),
    needsAdminAttention: z.boolean(),
  })
  .strict()

export type PaymentProcessingResult = z.infer<
  typeof paymentProcessingResultSchema
>

export const notificationOutboxSchema = z
  .object({
    id: idSchema,
    workshopId: idSchema,
    orderId: idSchema,
    eventType: z.enum([
      'order_paid',
      'order_ready_for_pickup',
      'order_payment_review',
    ]),
    recipientEmail: z.string().email().max(254),
    status: z.enum(['pending', 'sending', 'sent', 'failed', 'skipped']),
    attemptCount: z.number().int().nonnegative(),
    nextAttemptAt: isoDateTimeSchema.nullable(),
    sentAt: isoDateTimeSchema.nullable(),
    lastError: z.string().max(2000).nullable(),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .strict()

export type NotificationOutboxDTO = z.infer<typeof notificationOutboxSchema>
