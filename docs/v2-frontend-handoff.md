# V2 Frontend Handoff — Dev B (Vic)

**Status:** Dev A backend M0–M5 is merged to `main` (M5 in PR #4).

**Contract sources:**

- `lib/contracts/store.ts`
- `docs/v2-m0-api-examples.md`
- `docs/v2-m5-operations-runbook.md`
- `docs/v2-m5-launch-checklist.md`

## Contract changes since M2

### 1. Admin order detail notifications

`AdminOrderDetailDTO` now includes:

```ts
notifications: {
  orderPaid: {
    status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'
    attemptCount: number
    lastError: string | null
    sentAt: string | null
    nextAttemptAt: string | null
  } | null
  readyForPickup: { /* same shape */ } | null
}
```

`lastError` is sanitised by the server. Never assume it contains a raw provider
message, and never display credentials or tokens.

### 2. Payment reconciliation

```http
POST /api/admin/store/orders/{id}/reconcile
```

Reprocess a stored verified event:

```json
{
  "action": "reprocess_verified_event",
  "paymentEventId": "<uuid>",
  "expectedVersion": 4,
  "reason": "Replayed verified ITN after transient failure"
}
```

Acknowledge a review without changing payment history:

```json
{
  "action": "acknowledge_review",
  "expectedVersion": 5,
  "reason": "Checked against PayFast dashboard; refund handled offline"
}
```

Response:

```json
{
  "data": {
    "action": "reprocess_verified_event",
    "outcome": "processed",
    "order": { }
  }
}
```

- `paymentEventId` is required for `reprocess_verified_event`.
- `paymentEventId` must be omitted for `acknowledge_review`.
- Handle `409 CONFLICT` by reloading the order and retrying with the fresh
  `expectedVersion`.
- Do not present a generic “Mark as paid” button. Reconciliation only works when
  the stored verified event still satisfies every payment invariant.

### 3. Notification retry

```http
POST /api/admin/store/orders/{id}/notifications/retry
```

No request body. Response:

```json
{
  "data": {
    "orderId": "<uuid>",
    "requeued": 1,
    "notifications": {
      "orderPaid": { },
      "readyForPickup": null
    }
  }
}
```

Only failed rows are requeued. Sent, sending and pending rows are untouched.

### 4. Sales summary

```http
GET /api/admin/store/sales-summary
GET /api/admin/store/sales-summary?from=2026-12-01&to=2026-12-31
```

- Supply both `from` and `to`, or neither.
- Omitted dates resolve to the current `Africa/Johannesburg` calendar month.
- The response echoes the resolved dates.
- Keep the existing DTO names:

```ts
{
  from: string
  to: string
  currency: 'ZAR'
  grossPaidCents: number
  paidOrderCount: number
  offlineRefundedCents: number
  netAfterOfflineRefundsCents: number
  needsAttentionCount: number
}
```

- Sales use `paid_at` and exclude verification, pending and cancelled orders.
- `needsAttentionCount` is the current active-store attention count and is not
  date-filtered.
- The endpoint is read-only and must not be wired to any V1 invoice, quote or
  receipt mutation.

### 5. Existing public APIs to keep using

- `GET /api/store/products`
- `POST /api/store/checkout`
- `POST /api/store/orders/{id}/access`
- `GET /api/store/orders/{id}/status`

Checkout returns the PayFast hosted-form fields in order. Submit them exactly as
returned; never recompute the signature. The raw guest token is returned once
and also set as an HttpOnly cookie. Do not persist or log it. The return URL is
navigation only and never proof of payment.

## Integration checklist

- [ ] Update frontend mocks and Zod parsing for `notifications`.
- [ ] Update reconciliation UI for the `{ action, outcome, order }` response.
- [ ] Add notification delivery state and failed-only retry controls.
- [ ] Add the sales summary card/page with the default Johannesburg month.
- [ ] Use the existing `needsAttention` admin order filter for stale/review work.
- [ ] Handle `409` on reconciliation, fulfillment, cancellation and resolution by
      refreshing the order.
- [ ] Keep PayFast form auto-submission and CSP unchanged.
- [ ] Do not expose encrypted credentials, passphrases, guest hashes or raw ITN
      payloads in the UI or analytics.
- [ ] Confirm mobile behaviour for review, retry and attention states.

## Verification reference

- 107 unit tests
- 42 integration tests
- Production build passes
- Zero test fixtures remain in `autofield-ecomm`
- All 33 Storage objects preserved

## Still pending jointly

- Real PayFast sandbox round-trip
- Staging/production migration and deployment
- Log/PII review and backup/rollback drill
- Per-workshop live verification and staged pilot rollout
