# V2 Store API Examples (M0 Contract)

These examples are the hand-off contract for Vic's `HttpStoreApi`. They reflect
`lib/contracts/store.ts`; where an example and a Zod schema differ, the schema is
authoritative.

All success responses use `{ "data": ... }`. All error responses use the
standard error envelope. Server-resolved tenant, prices, VAT, totals, currency,
merchant credentials, and payment state must never be sent as browser input.

## Error envelope

```json
{
  "error": {
    "code": "OUT_OF_STOCK",
    "message": "One or more products are no longer available.",
    "fieldErrors": {
      "items": ["Product BP-001 has insufficient stock."]
    },
    "requestId": "req_01J7EXAMPLE"
  }
}
```

## Public catalog

### `GET /api/store/products?page=1&pageSize=24&featuredOnly=true`

```json
{
  "data": {
    "workshop": {
      "slug": "example-mechanics",
      "name": "Example Mechanics"
    },
    "storeEnabled": true,
    "checkoutEnabled": true,
    "pickup": {
      "address": "1 Main Road, Johannesburg, 2001",
      "businessHours": "Mon-Fri 08:00-17:00",
      "pickupInstructions": "Bring your order number to the front desk.",
      "returnPolicy": "Returns and refunds are handled directly with Example Mechanics."
    },
    "vat": {
      "isRegistered": true,
      "rateBps": 1500,
      "vatNumber": "4123456789"
    },
    "items": [
      {
        "id": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
        "slug": "front-brake-pads",
        "sku": "BP-001",
        "name": "Front Brake Pads",
        "category": "Brakes",
        "description": "Standard front brake pad set.",
        "fitmentNotes": "Fits selected VW Polo 6 models (2010-2017).",
        "imageUrl": "https://example.supabase.co/storage/v1/object/public/assets/store/example/brake-pads.webp",
        "priceCents": 69000,
        "stockQty": 2,
        "availability": "low_stock",
        "isFeatured": true
      }
    ],
    "categories": ["Brakes", "Filters & Oils"],
    "page": 1,
    "pageSize": 24,
    "total": 1,
    "hasNextPage": false
  }
}
```

A non-VAT workshop returns:

```json
{
  "isRegistered": false,
  "rateBps": 0,
  "vatNumber": null
}
```

## Checkout

### `POST /api/store/checkout`

```json
{
  "items": [
    {
      "productId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
      "quantity": 2
    }
  ],
  "customer": {
    "name": "Test Buyer",
    "phone": "0821234567",
    "email": "buyer@example.co.za"
  },
  "acceptedStorePolicy": true,
  "idempotencyKey": "8c3af916-b0dc-4a87-9b7c-25e78cd162e2"
}
```

Forbidden fields include `workshopId`, `workshopSlug`, `priceCents`,
`subtotalCents`, `vatIncludedCents`, `totalCents`, `currency`, `merchantId`,
`merchantKey`, and `passphrase`. Unknown fields are rejected by `.strict()`.

If a request with the same idempotency key is retried with the same payload, the
server returns the original order/payment session. Reusing the key with a
different payload returns `409 CONFLICT`.

### Successful checkout response

```json
{
  "data": {
    "orderId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
    "orderNumber": "ORD-1042",
    "guestAccessToken": "f0f4b6e3c2ad4d36a9e0d2dd89925dc69c683ea454e44aee9e1f1ef51d84c393",
    "paymentExpiresAt": "2026-12-04T12:30:00+02:00",
    "payment": {
      "provider": "payfast",
      "mode": "sandbox",
      "actionUrl": "https://sandbox.payfast.co.za/eng/process",
      "method": "POST",
      "fields": [
        { "name": "merchant_id", "value": "10000100" },
        { "name": "merchant_key", "value": "sandbox-checkout-key" },
        { "name": "return_url", "value": "https://shop.example.co.za/store/order/0e8c63d6-58f8-4d33-b5df-20e94fca6a8f?token=..." },
        { "name": "cancel_url", "value": "https://shop.example.co.za/store/checkout?cancelled=1" },
        { "name": "notify_url", "value": "https://shop.example.co.za/api/webhooks/payfast" },
        { "name": "m_payment_id", "value": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f" },
        { "name": "amount", "value": "1380.00" },
        { "name": "item_name", "value": "Order ORD-1042" },
        { "name": "signature", "value": "0123456789abcdef0123456789abcdef" }
      ]
    }
  }
}
```

`fields` is an ordered array. The browser must submit every field in that exact
order. Never append or recalculate a signature in the browser. The PayFast
passphrase is never returned.

## Guest order status

### `POST /api/store/orders/0e8c63d6-58f8-4d33-b5df-20e94fca6a8f/access`

Exchanges the raw token returned once by checkout for a scoped HttpOnly guest
cookie. The checkout response also sets this cookie directly.

```json
{
  "guestAccessToken": "f0f4b6e3c2ad4d36a9e0d2dd89925dc69c683ea454e44aee9e1f1ef51d84c393"
}
```

Response:

```json
{
  "data": {
    "orderId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
    "expiresAt": "2026-12-05T12:00:00+02:00"
  }
}
```

### `GET /api/store/orders/0e8c63d6-58f8-4d33-b5df-20e94fca6a8f/status`

Headers:

```http
x-guest-order-token: f0f4b6e3c2ad4d36a9e0d2dd89925dc69c683ea454e44aee9e1f1ef51d84c393
```

The HttpOnly guest-order cookie set by checkout/access is preferred. An
authenticated customer whose `customer_profile_id` matches the order may also
view it. A raw order ID without either authorization method must not reveal the
order.

```json
{
  "data": {
    "orderId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
    "orderNumber": "ORD-1042",
    "paymentStatus": "paid",
    "fulfillmentStatus": "ready_for_pickup",
    "resolutionStatus": "none",
    "cancelledAt": null,
    "items": [
      {
        "productId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
        "sku": "BP-001",
        "name": "Front Brake Pads",
        "fitmentNotes": "Fits selected VW Polo 6 models (2010-2017).",
        "unitPriceCents": 69000,
        "quantity": 2,
        "lineTotalCents": 138000
      }
    ],
    "totals": {
      "subtotalCents": 138000,
      "vatIncludedCents": 18000,
      "totalCents": 138000,
      "currency": "ZAR"
    },
    "vat": {
      "isRegistered": true,
      "rateBps": 1500,
      "vatNumber": "4123456789"
    },
    "pickup": {
      "workshopName": "Example Mechanics",
      "address": "1 Main Road, Johannesburg, 2001",
      "businessHours": "Mon-Fri 08:00-17:00",
      "pickupInstructions": "Bring your order number to the front desk.",
      "contactPhone": "0821234567",
      "contactEmail": "shop@example.co.za"
    },
    "createdAt": "2026-12-04T12:00:00+02:00",
    "updatedAt": "2026-12-04T12:15:00+02:00",
    "paidAt": "2026-12-04T12:08:00+02:00",
    "readyForPickupAt": "2026-12-04T12:15:00+02:00",
    "pickedUpAt": null
  }
}
```

## Admin store settings

### `GET /api/admin/store/settings`

Returns `StoreSettingsStatusDTO`. `StoreSettingsDTO` remains unchanged and is
nested under `settings`.

```json
{
  "data": {
    "settings": {
      "storeEnabled": true,
      "checkoutEnabled": true,
      "payfastActiveMode": "sandbox",
      "isVatRegistered": true,
      "vatNumber": "4123456789",
      "vatRateBps": 1500,
      "pickupAddress": "1 Main Road, Johannesburg, 2001",
      "businessHours": "Mon-Fri 08:00-17:00",
      "pickupInstructions": "Bring your order number to the front desk.",
      "returnPolicy": "Returns and refunds are handled directly with Example Mechanics.",
      "updatedAt": "2026-12-04T12:30:00+02:00"
    },
    "gatewayVerified": true,
    "activationChecklist": {
      "gatewayVerified": true,
      "pickupDetailsConfigured": true,
      "returnPolicyConfigured": true,
      "vatConfigured": true,
      "hasActiveProduct": true,
      "ready": true
    }
  }
}
```

### `PATCH /api/admin/store/settings`

```json
{
  "storeEnabled": true,
  "checkoutEnabled": false,
  "payfastActiveMode": "sandbox",
  "isVatRegistered": false,
  "vatNumber": null,
  "vatRateBps": 0,
  "pickupAddress": "1 Main Road, Johannesburg, 2001",
  "businessHours": "Mon-Fri 08:00-17:00",
  "pickupInstructions": "Bring your order number to the front desk.",
  "returnPolicy": "Returns and refunds are handled directly with the workshop."
}
```

## Admin products

### `POST /api/admin/store/products`

```json
{
  "slug": "front-brake-pads",
  "sku": "BP-001",
  "name": "Front Brake Pads",
  "category": "Brakes",
  "description": "Standard front brake pad set.",
  "fitmentNotes": "Fits selected VW Polo 6 models (2010-2017).",
  "imageUrl": null,
  "priceCents": 69000,
  "stockQty": 12,
  "lowStockThreshold": 3,
  "isActive": true,
  "isFeatured": true
}
```

### Product response

```json
{
  "data": {
    "id": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
    "workshopId": "11111111-1111-4111-8111-111111111111",
    "slug": "front-brake-pads",
    "sku": "BP-001",
    "name": "Front Brake Pads",
    "category": "Brakes",
    "description": "Standard front brake pad set.",
    "fitmentNotes": "Fits selected VW Polo 6 models (2010-2017).",
    "imageUrl": null,
    "priceCents": 69000,
    "stockQty": 12,
    "isFeatured": true,
    "lowStockThreshold": 3,
    "isActive": true,
    "deletedAt": null,
    "createdAt": "2026-12-04T12:20:00+02:00",
    "updatedAt": "2026-12-04T12:20:00+02:00"
  }
}
```

### `POST /api/admin/store/products/{id}/stock`

```json
{
  "delta": -2,
  "reason": "Two units damaged during handling",
  "expectedStockQty": 12
}
```

### `POST /api/admin/store/product-images`

Multipart form data with a `file` field. The response is:

```json
{
  "data": {
    "path": "11111111-1111-4111-8111-111111111111/store-products/0e8c63d6.webp",
    "publicUrl": "https://example.supabase.co/storage/v1/object/public/assets/11111111-1111-4111-8111-111111111111/store-products/0e8c63d6.webp"
  }
}
```

## Admin payment configuration

### `GET /api/admin/store/payments`

Never returns merchant keys, passphrases, ciphertext, or encryption metadata.

```json
{
  "data": {
    "activeMode": "sandbox",
    "configs": [
      {
        "provider": "payfast",
        "mode": "sandbox",
        "merchantId": "10000100",
        "hasMerchantKey": true,
        "hasPassphrase": true,
        "configVersion": 1,
        "isVerified": true,
        "verifiedAt": "2026-12-04T12:45:00+02:00",
        "verifiedOrderId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
        "updatedAt": "2026-12-04T12:30:00+02:00"
      },
      {
        "provider": "payfast",
        "mode": "live",
        "merchantId": "10000101",
        "hasMerchantKey": true,
        "hasPassphrase": true,
        "configVersion": 1,
        "isVerified": false,
        "verifiedAt": null,
        "verifiedOrderId": null,
        "updatedAt": "2026-12-04T12:35:00+02:00"
      }
    ]
  }
}
```

### `PUT /api/admin/store/payments/sandbox`

Blank secrets preserve the existing values. The request never reaches a client
response.

```json
{
  "merchantId": "10000100",
  "merchantKey": "sandbox-checkout-key",
  "passphrase": "sandbox-passphrase"
}
```

### `POST /api/admin/store/payments/sandbox/verification-checkout`

Creates a tagged `gateway_verification` order for R5.00 without requiring
`checkout_enabled`, products or stock. The response uses the normal
`CheckoutResponse` shape.

```json
{
  "data": {
    "orderId": "f0e1d2c3-b4a5-4678-9abc-def012345678",
    "orderNumber": "VER-1043",
    "guestAccessToken": "f0f4b6e3c2ad4d36a9e0d2dd89925dc69c683ea454e44aee9e1f1ef51d84c393",
    "paymentExpiresAt": "2026-12-04T12:30:00+02:00",
    "payment": {
      "provider": "payfast",
      "mode": "sandbox",
      "actionUrl": "https://sandbox.payfast.co.za/eng/process",
      "method": "POST",
      "fields": [
        { "name": "merchant_id", "value": "10000100" },
        { "name": "merchant_key", "value": "sandbox-checkout-key" },
        { "name": "m_payment_id", "value": "00000000-0000-4000-8000-000000000000" },
        { "name": "amount", "value": "5.00" },
        { "name": "item_name", "value": "Order VER-1043" },
        { "name": "signature", "value": "0123456789abcdef0123456789abcdef" }
      ]
    }
  }
}
```

After the real ITN completes, call the verification endpoint with that order and
the PayFast transaction reference.

### `POST /api/admin/store/payments/sandbox/verification`

```json
{
  "checkoutOrderId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
  "merchantReference": "PF-1579137",
  "confirmedReceived": true
}
```

Changing merchant credentials or mode invalidates the prior verification.

## Admin orders

### `GET /api/admin/store/orders?paymentStatus=paid&fulfillmentStatus=ready_for_pickup&page=1&pageSize=25`

```json
{
  "data": {
    "items": [
      {
        "orderId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
        "orderNumber": "ORD-1042",
        "customerName": "Test Buyer",
        "customerPhone": "0821234567",
        "customerEmail": "buyer@example.co.za",
        "paymentStatus": "paid",
        "fulfillmentStatus": "ready_for_pickup",
        "resolutionStatus": "none",
        "cancelledAt": null,
        "needsAdminAttention": false,
        "attentionReason": null,
        "totals": {
          "subtotalCents": 138000,
          "vatIncludedCents": 18000,
          "totalCents": 138000,
          "currency": "ZAR"
        },
        "version": 3,
        "createdAt": "2026-12-04T12:00:00+02:00",
        "paidAt": "2026-12-04T12:08:00+02:00",
        "readyForPickupAt": "2026-12-04T12:15:00+02:00"
      }
    ],
    "page": 1,
    "pageSize": 25,
    "total": 1,
    "hasNextPage": false
  }
}
```

### `POST /api/admin/store/orders/{id}/fulfillment`

```json
{
  "from": "preparing",
  "to": "ready_for_pickup",
  "expectedVersion": 2,
  "note": "Parts bagged and labelled."
}
```

The server must reject stale versions and illegal transitions. Returning `409`
with `CONFLICT` is expected if another admin already updated the order.

### `POST /api/admin/store/orders/{id}/resolution`

```json
{
  "resolutionStatus": "refunded_offline",
  "offlineRefundCents": 69000,
  "note": "Refunded at the counter after the customer selected the wrong pad size.",
  "expectedVersion": 3
}
```

The payment and fulfilment history remains intact. `resolutionStatus` records
how the workshop handled the issue privately.

### `POST /api/admin/store/orders/{id}/cancel`

```json
{
  "reason": "Customer requested cancellation before payment.",
  "expectedVersion": 1
}
```

Only eligible unpaid orders can be cancelled. A late verified payment still
creates a payment-review outcome.

### `GET /api/admin/store/orders/{id}`

`AdminOrderDetailDTO` includes non-sensitive notification delivery state. The
server sanitises provider errors before returning them; emails, URLs, bearer
values and token-shaped secrets are redacted.

```json
{
  "data": {
    "orderId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
    "orderNumber": "ORD-1042",
    "paymentStatus": "payment_review_required",
    "needsAdminAttention": true,
    "notifications": {
      "orderPaid": {
        "status": "failed",
        "attemptCount": 5,
        "lastError": "SMTP 550 rejected [email]",
        "sentAt": null,
        "nextAttemptAt": null
      },
      "readyForPickup": {
        "status": "sent",
        "attemptCount": 1,
        "lastError": null,
        "sentAt": "2026-12-04T12:20:00+02:00",
        "nextAttemptAt": null
      }
    }
  }
}
```

The example is abbreviated; all other `AdminOrderDetailDTO` fields are still
returned.

### `POST /api/admin/store/orders/{id}/reconcile`

Reprocess a stored, fully verified payment event. This is not a manual
mark-as-paid shortcut: the stored event must have verified signature, source IP
and S2S confirmation, and every amount, merchant, configuration, conflict,
cancellation and expiry invariant must still pass.

```json
{
  "action": "reprocess_verified_event",
  "paymentEventId": "5b0e4f8c-5f9a-4a6c-9a1e-1a4f5f1e2b3c",
  "expectedVersion": 4,
  "reason": "Replayed the verified sandbox ITN after transient processing failure."
}
```

Acknowledge a reviewed payment without changing its payment history:

```json
{
  "action": "acknowledge_review",
  "expectedVersion": 5,
  "reason": "Checked against the PayFast merchant dashboard; refund handled offline."
}
```

Both actions append a `store_order_events` audit entry with the admin actor.
Responses use `{ action, outcome, order }`, where `outcome` is `processed` or
`review_acknowledged`. Stale versions return `409`.

### `POST /api/admin/store/orders/{id}/notifications/retry`

Requeues only failed notification rows for that workshop and order. Sent,
sending and pending rows are untouched. The previous sanitised failure is
recorded in `store_order_events` before the row is requeued in place.

```json
{
  "data": {
    "orderId": "0e8c63d6-58f8-4d33-b5df-20e94fca6a8f",
    "requeued": 1,
    "notifications": {
      "orderPaid": {
        "status": "pending",
        "attemptCount": 0,
        "lastError": null,
        "sentAt": null,
        "nextAttemptAt": null
      },
      "readyForPickup": null
    }
  }
}
```

## Internal payment sweep

### `POST /api/internal/store/payment-sweep`

Requires `Authorization: Bearer <CRON_SECRET>`. The sweep marks expired attempts
`abandoned`, flags stale pending orders with a structured
`stale_pending_payment:*` attention reason, and never deletes payment history or
moves stock.

```json
{
  "data": {
    "expiredAttempts": 1,
    "flaggedOrders": 1
  }
}
```

## Sales summary

### `GET /api/admin/store/sales-summary`

The endpoint is read-only. `from` and `to` must be supplied together or omitted
together. When omitted, the server resolves the current calendar month in
`Africa/Johannesburg` and echoes the resolved dates.

```http
GET /api/admin/store/sales-summary?from=2026-12-01&to=2026-12-31
```

```json
{
  "data": {
    "from": "2026-12-01",
    "to": "2026-12-31",
    "currency": "ZAR",
    "grossPaidCents": 138000,
    "paidOrderCount": 1,
    "offlineRefundedCents": 69000,
    "netAfterOfflineRefundsCents": 69000,
    "needsAttentionCount": 0
  }
}
```

Sales totals use `paid_at`, exclude `order_kind = 'gateway_verification'`,
pending orders and cancelled orders, and remain strictly scoped to the calling
workshop. `needsAttentionCount` is the current count of non-cancelled store
orders needing attention and is not date-filtered.

The equivalent default request returns the current Johannesburg month:

```http
GET /api/admin/store/sales-summary
```

## Browser integration rules

1. Parse and validate all responses with the corresponding Zod schema where
   practical, or map them into Vic's UI view-models without exposing transport
   internals to components.
2. Submit PayFast fields in the returned array order and never recompute the
   signature.
3. Treat redirects to `return_url` as navigation only, not proof of payment.
4. Poll guest status; do not optimistically mark an order paid in the browser.
5. Never log or persist the raw guest access token in analytics.
6. Show VAT wording only from the server-provided VAT contract. Non-VAT
   workshops receive `rateBps: 0`, `isRegistered: false`, and `vatNumber: null`.
