# V2 M5 Operations Runbook

Operational procedures for the Autofield V2 store. This runbook is read-first:
never mutate V1 invoices, quotes or receipts while resolving a V2 store payment.

## 1. PayFast reconciliation SOP

### Principles

1. A browser redirect, customer message or screenshot is **not** proof of payment.
2. Only a verified ITN/reconciliation event in `store_payment_events` may move an
   order to `paid`.
3. Reconcile against the PayFast merchant dashboard for the exact merchant ID
   and mode (sandbox or live).
4. Record every action through the admin reconciliation endpoint with a clear
   reason and the current `expectedVersion`.
5. Refunds remain offline. Record them on the store order; never create or edit a
   V1 invoice, quote or receipt.

### First response for every review case

1. Open the order in the admin order detail view.
2. Note:
   - `paymentStatus`
   - `needsAdminAttention` and `attentionReason`
   - `gatewayPaymentId` and `gatewayStatus`
   - `version`
   - notification delivery status
3. In the PayFast merchant dashboard, locate `m_payment_id`, `pf_payment_id`,
   amount, status and settlement account.
4. Compare the dashboard result with the stored `store_payment_events` and
   `store_payment_attempts` rows.
5. Do not retry a payment or ask the customer to pay twice until the original
   transaction has been checked.

### Case: payment_review_required

Common reasons:

- `amount_mismatch:*`
- `conflicting_gateway_payment_id:*`
- `late_payment_after_cancellation`
- `late_payment_after_attempt_expiry`
- `merchant_configuration_mismatch`
- `unexpected_order_payment_status:*`

Steps:

1. Confirm whether PayFast actually settled the amount.
2. Check that the payment belongs to this workshop and merchant configuration.
3. If the stored event is fully verified and every invariant now matches, call
   `POST /api/admin/store/orders/{id}/reconcile` with
   `action: "reprocess_verified_event"`, the stored `paymentEventId`, the current
   `expectedVersion`, and a reason.
4. If the amount, payment ID, cancellation or expiry material conflicts, do not
   force the order to paid. Resolve commercially:
   - refund offline and record `resolutionStatus` / `offlineRefundCents`, or
   - keep the order in review while PayFast support investigates.
5. After the review is handled, acknowledge it with
   `action: "acknowledge_review"`, current `expectedVersion`, and a reason. This
   clears attention without changing payment history.

### Case: amount mismatch

1. Compare the PayFast gross amount with the order total in integer cents.
2. If PayFast settled the correct amount but the stored event is wrong, escalate
   to engineering; do not edit payment rows manually.
3. If a partial or incorrect amount settled, treat it as a commercial exception:
   refund offline or arrange the difference. Acknowledge the review after the
   customer has been informed.

### Case: conflicting pf_payment_id

1. Search both orders by the PayFast payment reference.
2. Determine which order PayFast actually paid.
3. The other order must remain unpaid/reviewed. If it was also fulfilled, stop
   and escalate.
4. Refund or reverse the incorrect settlement offline, then document the
   resolution on the affected order.

### Case: late payment after expiry or cancellation

1. Do not decrement stock manually.
2. Check whether the customer still wants the item.
3. If cancelled: refund the late payment offline and keep the order cancelled.
4. If the business chooses to honour it, create a new checkout/order rather than
   resurrecting the expired one, unless engineering explicitly reconciles the
   original verified event.
5. Acknowledge the review after the refund or replacement is complete.

### Case: stale pending order

1. Use the `needsAttention` filter on the admin order list.
2. Check the PayFast dashboard for a matching `m_payment_id`.
3. If paid: reconcile the stored verified event if present; otherwise escalate.
4. If unpaid: contact the customer or cancel the order with a reason.
5. After resolution, acknowledge or cancel so the order no longer appears as an
   active exception.

### Read-only investigation queries

Run these with the service role or database console. They are read-only.

```sql
select
  o.id,
  o.order_number,
  o.payment_status,
  o.needs_admin_attention,
  o.attention_reason,
  o.version,
  a.id as attempt_id,
  a.status as attempt_status,
  a.expires_at,
  e.id as event_id,
  e.pf_payment_id,
  e.amount_gross_cents,
  e.signature_verified,
  e.source_verified,
  e.server_confirmed,
  e.processing_outcome
from public.store_orders o
left join public.store_payment_attempts a
  on a.order_id = o.id and a.workshop_id = o.workshop_id
left join public.store_payment_events e
  on e.order_id = o.id and e.workshop_id = o.workshop_id
where o.id = '<order-id>'
  and o.workshop_id = '<workshop-id>'
order by a.created_at desc, e.received_at desc;
```

```sql
select status, count(*) as rows, min(created_at) as oldest
from public.store_notification_outbox
where workshop_id = '<workshop-id>'
group by status;
```

Escalate to engineering if:

- payment evidence is missing or contradictory,
- the same `pf_payment_id` appears on multiple orders,
- stock or order events disagree,
- decryption fails,
- an ITN returns repeated `502/503` or unexplained `401/403`.

## 2. Merchant credential key rotation SOP

The active key format is `<version>:<64 lowercase hex characters>`, for example
`v2:...`.

### Important limitation

Setting a new active key and retaining the previous key **preserves
decryption only**. Existing ciphertext is not re-encrypted automatically.
Saving payment settings with blank secret fields preserves the old ciphertext.
You must explicitly re-enter or re-encrypt every stored merchant credential
before removing the previous key.

### Zero-downtime rotation

1. Generate a new 32-byte key and encode it as 64 hex characters.
2. Set:
   - `MERCHANT_CREDENTIALS_ENCRYPTION_KEY=v2:<new-key>`
   - `MERCHANT_CREDENTIALS_ENCRYPTION_KEY_PREVIOUS=v1:<old-key>`
3. Deploy. Verify the admin payment screen loads and a sandbox verification
   checkout can still sign. Decryption of existing `v1:` ciphertext must work.
4. For every workshop and every mode, re-enter the merchant key and passphrase
   through the admin payment configuration screen. This re-encrypts them with
   `v2` and invalidates the old verification, so re-run verification.
5. Verify no stored credential still uses `v1`. This query must return zero rows:

```sql
select workshop_id, mode
from public.workshop_payment_configs
where encrypted_merchant_key like 'v1:%'
   or encrypted_passphrase like 'v1:%';
```

6. Run a verification checkout and real/sandbox ITN for at least one workshop per
   active mode.
7. Only after all rows are `v2:` remove
   `MERCHANT_CREDENTIALS_ENCRYPTION_KEY_PREVIOUS`, deploy again, and confirm no
   decryption errors.

### Rollback

If any ciphertext remains `v1:` and decryption fails, restore the previous key
and active key pairing immediately. Never delete the old key until all rows are
re-encrypted and verified.

## 3. Cron and monitoring

Both internal routes require:

```http
Authorization: Bearer <CRON_SECRET>
```

They return `503` when `CRON_SECRET` is missing and `401` for an invalid bearer
value. Vercel Cron can supply the header automatically when `CRON_SECRET` is set
in the project environment.

### Schedules

| Job | Route | Schedule | Purpose |
| --- | --- | --- | --- |
| Outbox worker | `GET /api/internal/store/notifications` | `*/5 * * * *` (every 5 minutes) | Send pending emails, retry with backoff, reclaim stale locks |
| Payment sweep | `GET /api/internal/store/payment-sweep` | `*/10 * * * *` (every 10 minutes) | Abandon expired attempts and flag stale pending orders |

Manual trigger:

```bash
curl -X POST "https://<site>/api/internal/store/notifications" \
  -H "Authorization: Bearer $CRON_SECRET"

curl -X POST "https://<site>/api/internal/store/payment-sweep" \
  -H "Authorization: Bearer $CRON_SECRET"
```

### Alerts

Alert on:

1. **needs_admin_attention** — any store order flagged for more than 15 minutes.
2. **Failed outbox rows** — `status = 'failed'` greater than zero.
3. **Stale pending emails** — oldest `pending` row older than 10 minutes.
4. **ITN 401 spike** — invalid signature or configuration mismatch.
5. **ITN 403 spike** — invalid source IP or explicit PayFast S2S `INVALID`.
6. **ITN 502/503 spike** — PayFast validation timeout/network or upstream 5xx.
7. **Expired attempt surge** — sweep reports an unusual expired/flagged count.
8. **Decryption failures** — any `credential_decryption_failed` ITN outcome.

Logs must never contain merchant keys, passphrases, Authorization headers, guest
tokens, guest token hashes or raw ITN bodies.

### Emergency stop

1. Set `checkoutEnabled=false` for the affected workshop.
2. If needed, set `storeEnabled=false`.
3. Keep admin order access available for reconciliation and offline refunds.
4. Do not revert already-applied forward migrations during an incident.
5. Record the incident, affected orders, payment references and customer
   communications.
