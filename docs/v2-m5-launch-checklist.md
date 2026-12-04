# V2 M5 Staged Go-Live and Pilot Checklist

Use this checklist for every deployment and workshop activation. Do not skip a
gate because a sandbox test passed.

## 1. Pre-deployment

### Read-only production review

- [ ] Freeze unrelated schema/data changes.
- [ ] Take and verify a fresh V1 production backup.
- [ ] Run the M0 read-only SQL drift pack against live V1 production.
- [ ] Confirm the drift report matches the expected V1 baseline for:
  - tables, columns and constraints
  - indexes and views
  - functions, triggers and policies
  - row counts for quotes, appointments, invoices and receipts
- [ ] Confirm the drift pack performed **no writes** to V1.
- [ ] Record the production git commit and migration versions.

### Target project and environment

- [ ] Confirm the target Supabase project ref is the intended one.
- [ ] Confirm all migrations are present in order:
  - `20261204120000_pre_m1_security_hardening.sql`
  - `20261204121000_v2_store.sql`
  - `20261204130000_m3_verification_itn_outbox.sql`
  - `20261204140000_m4_reconciliation_expiry.sql`
- [ ] Confirm no unexpected schema drift on the target.
- [ ] Set Vercel environment variables:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `NEXT_PUBLIC_SITE_URL`
  - `NEXT_PUBLIC_DEFAULT_WORKSHOP_SLUG`
  - `RESEND_API_KEY`
  - `MERCHANT_CREDENTIALS_ENCRYPTION_KEY`
  - `CRON_SECRET`
  - `PAYFAST_ALLOW_LIVE=false` until live verification is signed off
- [ ] Confirm `MERCHANT_CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` is empty unless a
      documented rotation is in progress.
- [ ] Confirm no secret is prefixed with `NEXT_PUBLIC_` unless it is safe for the
      browser.

### Headers and routes

- [ ] Confirm CSP `form-action` allows only:
  - `'self'`
  - `https://www.payfast.co.za`
  - `https://sandbox.payfast.co.za`
- [ ] Confirm `/api/webhooks/payfast` is reachable over HTTPS.
- [ ] Confirm `/api/internal/store/notifications` and
      `/api/internal/store/payment-sweep` require the cron bearer secret.
- [ ] Confirm health endpoint and admin login work.
- [ ] Confirm `PAYFAST_ALLOW_LIVE=false` blocks live verification checkout.

### Data and storage

- [ ] Confirm all 33 existing Storage objects are present and checksums match.
- [ ] Confirm V1 quotes, appointments and public settings read correctly.
- [ ] Confirm `public_business_settings` exposes no banking fields.

### Database migration gate

- [ ] Apply additive migrations to a staging copy first.
- [ ] Run typecheck, unit, integration and build checks.
- [ ] Run a staging read-only smoke test and a sandbox checkout.
- [ ] Apply migrations to the target during an agreed change window.
- [ ] Record migration versions and the deployment commit.
- [ ] Do not reset the target database.
- [ ] Never apply V2 store migrations directly to the V1 production project
      without an approved cutover plan.

### Cron and monitoring

- [ ] Outbox worker scheduled every 5 minutes.
- [ ] Payment sweep scheduled every 10 minutes.
- [ ] Alerts configured for:
  - orders with `needs_admin_attention`
  - failed outbox rows
  - stale pending emails
  - ITN 401/403/502/503 spikes
  - decryption failures
- [ ] Confirm logs do not contain credentials, guest tokens or raw ITN bodies.

## 2. Per-workshop activation gate

Complete this for each workshop, one at a time.

### Workspace readiness

- [ ] Confirm the correct workshop and owner.
- [ ] Confirm pickup address, business hours and pickup instructions.
- [ ] Confirm return/refund policy copy.
- [ ] Confirm VAT registration, VAT number and rate.
- [ ] Confirm at least one active product with correct price and stock.
- [ ] Confirm store settings and payment mode are sandbox for rehearsal.

### Payment verification

- [ ] Enter merchant ID, merchant key and passphrase for the correct mode.
- [ ] Create a live or sandbox verification checkout for R5.00–R10.00.
- [ ] Complete the hosted PayFast payment.
- [ ] Confirm the ITN is accepted and the verification order reaches `paid`.
- [ ] Confirm the exact `pf_payment_id`, amount and merchant reference appear in
      the PayFast merchant dashboard.
- [ ] Confirm actual ZAR settlement reached the correct merchant account before
      treating live mode as ready.
- [ ] Call the verification sign-off endpoint with the paid verification order
      and PayFast reference.
- [ ] Confirm the configuration version recorded matches the live settings.
- [ ] Confirm verification orders never touched stock, pickup or customer email.

### Activation

- [ ] Enable `storeEnabled`.
- [ ] Enable `checkoutEnabled` only after all activation checks are green.
- [ ] Run one controlled pilot order.
- [ ] Confirm checkout, PayFast redirect, ITN, paid state, stock decrement,
      confirmation email and pickup transition.
- [ ] Confirm a duplicate ITN does not decrement stock or send a second email.
- [ ] Confirm admin order detail shows notification delivery status.
- [ ] Confirm refund/review procedures with the workshop operator.
- [ ] Record the activation date, operator, configuration version and pilot
      order reference.

### Do not activate when

- Payment verification is unsigned.
- The merchant dashboard cannot see the settlement.
- VAT, pickup or return-policy data is missing.
- There is unresolved payment review or stock discrepancy.
- The workshop cannot handle offline refunds.

## 3. Rollout cadence

### Stage 1 — One workshop pilot

- [ ] Run for at least 48 hours or one complete order/refund cycle.
- [ ] Review every order, ITN and email.
- [ ] Confirm no unresolved payment reviews.
- [ ] Confirm operators can complete pickup and offline refund flows.

### Stage 2 — 3–5 workshop cohort

- [ ] Onboard workshops individually through the activation gate.
- [ ] Review aggregate and per-workshop sales summaries.
- [ ] Confirm tenant isolation in admin views.
- [ ] Confirm no cross-workshop payment or product access.
- [ ] Hold for at least one week of normal trade.

### Stage 3 — All 20 workshops

- [ ] Complete activation gate for each workshop.
- [ ] Keep each workshop's checkout disabled until its own sign-off.
- [ ] Review attention and outbox alerts daily during rollout.
- [ ] Retire manual workarounds only after stable operation.

## 4. Go/no-go and rollback

### Go criteria

- All pre-deployment checks complete.
- Pilot settlement confirmed in the merchant dashboard.
- Payment review count is zero or individually understood.
- Outbox and payment sweep are running on schedule.
- No secret leakage or tenant-isolation failures.
- Workshop operators have signed off on the runbook.

### Rollback

1. Set `checkoutEnabled=false` for affected workshops.
2. Set `storeEnabled=false` if needed.
3. Keep admin access for reconciliation and offline refunds.
4. Do not revert applied forward migrations during an incident.
5. Restore from backup only as a last resort and only with an approved plan.
6. Record the incident, affected orders and customer communications.

## 5. Sign-off

| Item | Owner | Date | Evidence |
| --- | --- | --- | --- |
| Read-only V1 drift review | | | |
| Staging migration and tests | | | |
| Environment and CSP verification | | | |
| Cron and alerts | | | |
| Workshop activation | | | |
| Pilot order and settlement | | | |
| Go/no-go decision | | | |
