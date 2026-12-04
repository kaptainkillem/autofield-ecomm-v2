# Autofield V2 E-Commerce — Je & Vic Shared Master TODO

**Start:** Friday, 4 December 2026  
**Deadline:** Wednesday, 16 December 2026  
**Available time:** 9 working days / 12 calendar days  
**Working timezone:** SAST  
**Development method:** AI-assisted/vibe coding with mandatory human review and verification

## 1. Delivery Target

### Target for 16 December

Deliver a **production-ready, tightly scoped V2 store** with:

- Existing V1 quotes, bookings and workshop functionality preserved.
- Per-workshop product catalog and inventory.
- Per-workshop VAT configuration.
- PayFast sandbox and live configurations.
- Direct-to-mechanic hosted payments.
- Verified, idempotent ITN processing.
- Post-payment stock deduction and oversell handling.
- Guest checkout and secure order-status access.
- Automatic order/ready-for-pickup emails.
- Manual WhatsApp pickup links.
- Admin pickup and offline-resolution workflows.
- Read-only store-sales reporting.
- Automated security, concurrency and browser tests.
- **One workshop successfully live-piloted with a real R5–R10 transaction.**

### Deadline reality

This is **feasible but aggressive** for two full-time developers using AI assistance. It requires:

- Staging and repository access being ready on 4 December.
- No additional features during the two weeks.
- Daily integration rather than waiting until the end.
- PayFast sandbox access and the pilot merchant's cooperation being available when needed.
- Immediate escalation of blockers.
- No unreviewed AI-generated payment or migration code.

**Activation of all ±20 workshops is not included in the safe 16 December code-delivery target.** Their rollout depends on individual credentials, live verification and merchant availability. Activating everyone by 16 December would be unsafe unless all merchants are already prepared and available for coordinated testing.

## 2. Ownership

### Je — Dev A / Backend and Release Owner

Responsible for:

- Initial repository/test bootstrap.
- Vercel/Supabase environment separation.
- Database inventory and migration authority.
- SQL schema, RLS, grants and RPCs.
- Encryption and credential handling.
- Transport DTOs and Zod schemas.
- Admin and public store APIs.
- PayFast checkout and ITN processing.
- Payment reconciliation and notification outbox.
- Backend, database, concurrency and security tests.
- Production migration review and live pilot approval.

#### Je's exclusive paths

- `supabase/migrations/**`
- `schema.sql`
- `types/database.ts`
- `lib/contracts/store.ts`
- `lib/server/store/**`
- `lib/payments/**`
- `app/api/store/**`
- `app/api/admin/store/**`
- `app/api/webhooks/payfast/**`
- Store cron/internal routes
- `lib/get-site-config.ts`
- `lib/site-config.ts`
- `next.config.ts`
- `vitest.config.ts`
- `tests/unit/**`
- `tests/integration/**`
- `tests/fixtures/backend/**`
- `.env.example`
- `docs/v2-m0-db-inventory.md`
- `docs/v2-m0-env-and-csp.md`
- `docs/V2-ECOMM-TODO.md`

Je owns `package.json` and `package-lock.json` **only during the initial bootstrap**. Later dependency changes require agreement from both developers.

### Vic — Dev B / Frontend, UX and Browser QA Owner

Responsible for:

- UI view-models and `StoreApi` adapter boundary.
- Mock and HTTP API adapters.
- Customer-facing copy and VAT presentation.
- Public storefront and landing-page integration.
- Cart and checkout UX.
- Admin products, payments and orders interfaces.
- Guest order-confirmation experience.
- Pickup queue and offline-resolution UI.
- Playwright configuration and browser regression tests.
- Mobile, accessibility and customer acceptance testing.
- Read-only Finance summary card.

#### Vic's exclusive paths

- `lib/client/store/**`
- `components/store/**`
- `components/admin/store/**`
- `app/store/**`
- `app/(dashboard)/dashboard/admin/store/**`
- `components/features/Hero.tsx`
- New `components/features/Store*.tsx`
- `app/page.tsx`
- `components/common/Header.tsx`
- `components/common/Footer.tsx`
- `components/dashboard/DashboardSidebar.tsx`
- `app/sitemap.ts`
- `app/globals.css`
- `designTokens.ts`
- `playwright.config.ts`
- `tests/components/**`
- `tests/e2e/**`
- `docs/v2-m0-ux-spec.md`

Vic must not edit backend contracts, SQL, generated database types, API routes, payment implementation, CSP configuration or package manifests.

## 3. Time Estimates

These are **AI-assisted implementation estimates**, including human review and testing—not unreviewed code generation.

| Work | Je estimate | Vic estimate | Target |
|---|---:|---:|---|
| Bootstrap and environment separation | 2–4 hours | — | 4 Dec |
| M0: inventory/contracts/UX/test foundation | 6–8 hours | 6–7 hours | 4–7 Dec |
| M1: secure schema/cart and UI foundation | 12–14 hours | 8–10 hours | 7–9 Dec |
| M2: admin APIs and admin interfaces | 8–10 hours | 9–11 hours | 9–10 Dec |
| M3: public storefront and server queries | 8–10 hours | 11–13 hours | 10–11 Dec |
| M4: payments, ITN, orders and notifications | 11–13 hours | 8–10 hours | 11–14 Dec |
| M5: hardening, E2E, Finance and pilot | 9–11 hours | 9–11 hours | 15–16 Dec |
| Reviews, integration and handover | 4–5 hours | 4–5 hours | Throughout |
| **Total** | **60–75 hours** | **55–67 hours** | **9 working days** |

Vic has slightly more available capacity. If Vic finishes early, Vic owns additional UAT, accessibility, email-template review and merchant launch-checklist preparation—not new features.

## 4. Day-by-Day Schedule

### Friday, 4 December — Bootstrap and M0 Start

#### Je

- [ ] Confirm this repository's Vercel project and GitHub secrets do **not** deploy to V1 production.
- [x] Create `chore/test-bootstrap`.
- [x] Install only `vitest` and `@playwright/test` (Vitest `3.2.7`, Playwright `1.65.2`).
- [x] Install Chromium for Playwright.
- [x] Add test/typecheck scripts.
- [x] Update `.gitignore` for test artifacts and arbitrary `.env.*` files while preserving `.env.example`.
- [x] Save this master TODO.
- [x] Run typecheck, tool-version checks and build.
- [x] Stop on baseline failures; do not repair unrelated application code. The Lucide type failure was reported before the separately approved dependency fix.
- [x] Push the branch and open the bootstrap PR (`chore/test-bootstrap`, merged as PR #1).
- [ ] Confirm isolated staging Supabase and preview environment.
- [ ] Set `PAYFAST_ALLOW_LIVE=false` locally and in staging. Only the `.env.example` placeholder is currently present.
- [ ] Arrange read-only schema inspection access. SQL inspection pack is ready and awaiting execution.
- [x] Begin M0 backend inventory after the bootstrap PR is available.

#### Vic

Vic can begin UX and adapter work without waiting for the bootstrap merge:

- [ ] Inspect the current homepage, header, footer, hero and dashboard navigation.
- [ ] Start `docs/v2-m0-ux-spec.md`.
- [ ] Define UI view-models and `StoreApi`.
- [ ] Build dependency-injected mock and HTTP adapter boundaries.
- [ ] Add development fixtures under `lib/client/store/`, not `tests/`.
- [ ] Configure Playwright once the bootstrap is merged into `main`.

### Monday, 7 December — Complete M0 and Start M1

#### Je

- [ ] Complete live/staging and repository DB inventory. Repository audit is complete; staging/production SQL results are pending.
- [x] Establish `supabase/migrations/` as forward-only authority in the migration design. Live baseline remains pending.
- [x] Freeze legacy root migrations as do-not-replay in the migration design.
- [x] Finalize M1 SQL, composite tenant relationships and grant matrix.
- [x] Complete transport DTOs and Zod schemas.
- [x] Complete official PayFast known-vector tests using the pinned official PayFast PHP SDK fixture.
- [x] Document encryption-key rotation and CSP requirements.

> **Dev A M0 status (4 Dec 2026):** `feat/v2-backend-m0` pushed at `c30596d`; typecheck, 58 unit tests and production build pass. Live/staging verification, staging environment confirmation and joint integration gate remain open.

#### Vic

- [ ] Finish UX/navigation/order-transition specifications.
- [ ] Finish VAT/non-VAT fixtures and customer copy.
- [ ] Add safe V1 homepage/quote-form browser checks.
- [ ] Ensure tests never create real quotes or open real WhatsApp flows.

#### Joint M0 gate

- [ ] Compare Je's contracts with Vic's HTTP adapter.
- [ ] Add contract-conformance tests.
- [ ] Verify the inventory reflects the actual database.
- [ ] Merge M0 PRs incrementally.
- [ ] Run typecheck, unit tests, E2E tests and build on `main`.
- [ ] Cut M1 branches.

### Tuesday, 8 December — M1 Implementation

#### Je

- [x] Add store/settings/product/order/payment/audit/outbox/counter tables.
- [x] Add composite tenant relationships and RLS.
- [x] Add hardened RPCs and explicit grants.
- [x] Implement atomic order creation and payment confirmation.
- [x] Implement deterministic product locking.
- [x] Implement AES-256-GCM with AAD and key versioning.
- [x] Implement hashed guest access tokens.

#### Vic

- [ ] Build versioned, workshop-scoped localStorage cart.
- [ ] Build integer-cent ZAR and VAT formatters.
- [ ] Build product cards, stock badges and price summaries.
- [ ] Build pickup banner, cart drawer and quantity controls.
- [ ] Build loading, empty, error and order-status components.

### Wednesday, 9 December — M1 Verification and M2 Start

#### Je

- [x] Test duplicate/conflicting ITNs.
- [x] Test amount mismatches and late payments.
- [x] Test two-order last-unit oversell.
- [x] Test multi-item concurrent orders and lock ordering.
- [x] Test cross-tenant access and unauthorized RPC execution.
- [x] Rehearse migration on fresh and production-like staging data. V1 was schema-cloned into the blank `autofield-ecomm` project, then both M1 migrations were applied and smoke-tested.
- [ ] Begin admin store APIs after the M1 gate.

> **Dev A M1 status (4 Dec 2026):** security and store migrations, atomic RPCs, crypto/token helpers, banking call-site hardening, schema/types updates and the integration suite are complete. `typecheck`, 90 unit tests, 16 database integration tests and the build pass. A V1 schema-only baseline was generated from the existing project (`supabase/baselines/`) and applied to the blank `autofield-ecomm` project, followed by both M1 migrations. Public migration history and a rollback-only public checkout/payment smoke test passed. No reset was performed.

#### Vic

- [ ] Complete component and mobile tests.
- [ ] Begin admin store settings, payments and products interfaces using mocks.
- [ ] Confirm VAT and non-VAT display behavior.

### Thursday, 10 December — Complete M2 and Start Storefront

#### Je

- [x] Admin settings/payment/product/order APIs.
- [x] Write-only credential updates and verification reset.
- [x] Atomic, audited stock adjustments.
- [x] Secure product-image upload.
- [x] Store activation prerequisite validation.
- [x] Public catalog query helpers.

> **Dev A M2 status (4 Dec 2026):** tenant-bound admin guard, settings status/activation, encrypted per-mode PayFast configuration and verification, product/stock/image APIs, and order management APIs are implemented. 93 unit tests, 22 integration tests and the build pass; integration fixtures leave zero test users/workshops/products/images behind. Included on `main`.

> **Dev A M3 status (4 Dec 2026):** public storefront/catalog DTO, guest checkout with rotating token hashes, guest access exchange/status, dedicated `gateway_verification` checkout orders, four-layer PayFast ITN handling, CSP `form-action` allow-list, and the notification outbox worker with stale-lock reclaim and max-attempt cap are implemented. The additive M3 migration is applied to `autofield-ecomm` and recorded in migration history. 98 unit tests, 28 integration tests and the build pass; post-suite checks show zero test users/workshops/store rows/images. Included on `main`.

> **Dev A M4 status (4 Dec 2026):** expired-attempt ITN guard, expiry/stale-pending sweep, tenant-scoped reconciliation (`reprocess_verified_event` / `acknowledge_review`), sanitised notification delivery summaries, failed-only notification retry, and scoped non-blocking outbox delivery are implemented. The additive M4 migration is applied to `autofield-ecomm` and recorded in migration history. M4 backend is complete: 102 unit tests, 38 integration tests and the build pass; post-suite checks show zero test users/workshops/store rows/images. Merged to `main` in PR #3.

> **Dev A M5 status (4 Dec 2026):** the read-only tenant-scoped sales-summary API, optional Johannesburg-month date handling, consolidated security/concurrency/secret-leakage hardening suite, operations runbook and staged launch checklist are complete. 107 unit tests, 42 integration tests and the build pass; post-suite checks show zero test users/workshops/store rows/images and all 33 Storage objects preserved. Dev A backend M0–M5 is complete and merged to `main` in PR #4. Frontend integration notes are in [`docs/v2-frontend-handoff.md`](v2-frontend-handoff.md).

#### Vic

- [ ] Complete admin settings/payments/products pages.
- [ ] Build the store-enabled homepage section.
- [ ] Preserve custom navigation and store-disabled V1 behavior.
- [ ] Build catalog, filtering, cart and checkout interfaces.
- [ ] Integrate real M2 APIs where available.

### Friday, 11 December — Public Flow and Payment Integration

#### Je

- [x] Checkout creation and idempotency handling.
- [x] Guest token exchange/status endpoint.
- [x] PayFast hosted-form payload generation.
- [x] CSP update for documented PayFast hosts.
- [x] Four-layer ITN verification.
- [x] Persist exact duplicates, conflicts, mismatches and late payments correctly.
- [x] Start notification outbox worker.

#### Vic

- [ ] Complete ordered PayFast form auto-submission.
- [ ] Build guest confirmation/status polling.
- [ ] Build admin orders/pickup queue.
- [ ] Add manual WhatsApp links and offline-resolution dialogs.
- [ ] Exercise full mock customer/admin journeys.

**Pilot workshop credentials, pickup details, VAT decision and PayFast sandbox access must be ready by this date.**

### Monday, 14 December — End-to-End Sandbox Day

#### Joint

- [ ] Run catalog → cart → checkout → PayFast sandbox → ITN → paid order.
- [ ] Verify stock decrements exactly once.
- [ ] Verify duplicate ITN causes no second stock deduction or email.
- [ ] Verify conflicting payment and amount mismatch enter review.
- [ ] Verify cancelled-order late payment enters review.
- [ ] Verify automatic order-confirmation email.
- [ ] Verify preparing → ready for pickup → picked up.
- [ ] Verify ready-for-pickup email and manual WhatsApp link.
- [ ] Verify offline refund/resolution preserves payment and fulfilment history.
- [ ] Verify V1 quotes and bookings still work.

No new feature work after end-to-end sandbox sign-off.

### Tuesday, 15 December — Hardening and Code Freeze

#### Je

- [x] Complete RLS, security, concurrency and reconciliation tests.
- [ ] Review logs for secrets and unnecessary PII.
- [ ] Confirm backup, migration rollback and feature-disable procedures.
- [x] Prepare the live-pilot runbook.
- [x] Complete read-only sales-summary API.

#### Vic

- [ ] Complete desktop/mobile E2E and accessibility checks.
- [ ] Complete Finance summary card if core acceptance is green.
- [ ] Test empty, loading, error and attention states.
- [ ] Review all customer-facing VAT, pickup and return-policy copy.
- [ ] Complete admin UAT.

**Code freeze: 16:00 SAST.** After this point, only release-blocking fixes are allowed.

### Wednesday, 16 December — Live Pilot and Release Decision

#### Joint

- [ ] Select one prepared workshop.
- [ ] Verify its live PayFast merchant configuration.
- [ ] Confirm pickup address, hours, VAT settings and return policy.
- [ ] Run a real R5–R10 transaction.
- [ ] Confirm ITN, order state, stock, email and admin visibility.
- [ ] Confirm funds reached the correct merchant account.
- [ ] Record the verification against the exact configuration version.
- [ ] Handle the test order/refund according to the agreed offline procedure.
- [ ] Decide go/no-go for a staged rollout.
- [ ] Leave every other workshop's checkout disabled until individually verified.

## 5. Working Rules

### Git and collaboration

1. No direct pushes to `main`.
2. Use separate Je/Vic branches per milestone.
3. Open small, reviewable PRs; do not wait until M4 to integrate.
4. The other developer reviews each PR before merge.
5. Never force-push shared branches.
6. Do not edit the other developer's exclusive files.
7. Contract changes require discussion and consumer-impact review.
8. No package/dependency changes after bootstrap without joint approval.
9. Merge and run relevant checks at every milestone.
10. Raise blockers within 30–60 minutes instead of silently losing a day.

### AI-assisted coding

11. AI may scaffold; the responsible developer must review the result.
12. No fabricated PayFast responses, signatures, SQL behavior or test results.
13. Use official PayFast known vectors and real staging verification.
14. Do not accept generated SQL without understanding locks, grants, tenant constraints and rollback behavior.
15. Keep prompts and changes focused; do not ask an agent to build the entire platform in one unchecked run.
16. Follow existing project conventions, styling tokens and file responsibilities.
17. Do not add abstractions, dependencies or documentation unrelated to the locked scope.
18. Never paste secrets, production dumps or customer PII into AI prompts.

### Security and testing

19. No production schema migration without staging rehearsal, backup and Je's explicit approval.
20. No production writes from automated tests.
21. Never weaken RLS, grants or CSP merely to silence an error.
22. Passphrases and encryption keys must never reach the browser or logs.
23. Mock mode must be impossible in production.
24. Application mocks must not depend on `tests/` modules.
25. No automated WhatsApp, delivery, refunds or platform escrow behavior may slip into V2.
26. Security and payment tests cannot be skipped to meet the deadline.

## 6. Scope Lock

### Included

- Pickup-only tools/parts sales.
- One PayFast integration.
- Standard-rated products only.
- Per-workshop VAT registration/rate.
- Single product image and simple category/fitment filtering.
- Guest checkout.
- Automatic email and manual WhatsApp.
- Offline-resolution records.
- Basic read-only store-sales summary.
- One-workshop live pilot.

### Excluded until after 16 December

- Delivery/shipping/courier logic.
- Stock reservation timers.
- Automated refunds.
- Automated WhatsApp Business API.
- Coupons, discounts and promotions.
- Zero-rated/exempt product mixes.
- Multi-gateway abstraction.
- Bulk product imports.
- Advanced reporting/exports.
- POS/accounting integrations.
- Full rollout to every workshop without individual verification.
- Optional UI polish that does not improve checkout or fulfilment correctness.

If the schedule slips, defer the **Finance card, advanced filters and visual enhancements first**. Never defer payment verification, tenant isolation, idempotency, reconciliation, audit records or live-pilot verification.

## 7. Definition of Done

A milestone is complete only when:

- [ ] Its PR has been reviewed and merged.
- [ ] Typecheck passes.
- [ ] Relevant unit/integration/E2E tests pass.
- [ ] Production build passes.
- [ ] Staging behavior has been manually verified.
- [ ] Existing V1 quote and booking regressions pass.
- [ ] No unauthorized cross-tenant behavior exists.
- [ ] No secrets or sensitive payloads appear in logs or commits.
- [ ] Store features remain disabled for unapproved workshops.
- [ ] The shared TODO and relevant environment/migration documentation are updated.

The full V2 release is complete only when the one-workshop live pilot passes and there is a documented rollback/disable procedure.
