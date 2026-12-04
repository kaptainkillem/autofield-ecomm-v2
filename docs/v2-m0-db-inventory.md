# V2 M0 Database Inventory and Migration Design

**Status:** M0 checked-in repository audit complete.

**Target database:** Local `autofield-ecomm` only. The application is not on
Vercel and currently has no users.

**Hosted verification:** Staging/production drift verification is deferred until
pre-deployment. The SQL inspection pack in section 9 is retained for that stage
and is not an M0 blocker.

**Date:** 4 December 2026  
**Scope:** `schema.sql`, root `migrations/`, `supabase/migrations/`, and
`types/database.ts`. No database was mutated during M0.

## 1. Executive summary

- The checked-in public schema contains **24 tables** and one public view,
  `public_business_settings`.
- The root `migrations/` directory contains **41 dated SQL migrations** plus a
  deprecated calendar seed. `supabase/migrations/` contains only **3 files**.
- Two of the three Supabase migration files are byte-identical to their root
  counterparts. `20260717_enforce_tenant_isolation.sql` differs between the two
  directories.
- `schema.sql` is not safe to treat as an executable, idempotent source of truth:
  it has a fresh-database ordering failure, non-idempotent policy blocks, schema
  drift, and no encompassing transaction.
- `types/database.ts` has an empty `Views` inventory and an incomplete function
  inventory, even though the app uses the public settings view and additional
  trigger functions.
- The existing tenant model is workshop-based: `workshop_id` plus JWT claims
  (`app_metadata.workshop_id`, `app_metadata.role`). Store tables must follow the
  same tenant boundary.
- Existing `SECURITY DEFINER` functions generally lack an explicit safe
  `search_path`, `REVOKE`/`GRANT EXECUTE` hardening, and tests against public
  execution. Payment RPCs must not copy that pattern.
- **Critical pre-store blocker:** the checked-in profile update/insert policies
  and signup trigger allow a client to obtain or claim `super_admin`. Any store
  RLS or payment function that trusts `current_user_role()` is therefore
  forgeable until that escalation path is closed.
- Do **not** run `schema.sql` or replay legacy root migrations against the
  existing database. Use one new additive migration in
  `supabase/migrations/` after the local baseline is recorded.

## 2. Canonical checked-in table inventory

The 24 table names in `schema.sql` match the 24 table names generated in
`types/database.ts`:

```text
analytics, appointments, blocked_slots, business_settings, categories,
email_logs, email_templates, expenses, faqs, invoices, leads, notifications,
profiles, quotes, receipts, reviews, seo_locations, seo_registry, services,
vehicles, work_order_events, work_orders, working_hours, workshops
```

`schema.sql` also defines `public.public_business_settings` as a
`security_invoker = false` view. `types/database.ts` does not represent that
view: its `Views` section is `{ [_ in never]: never }` at
`types/database.ts:1626-1628`.

No store, product, order, cart, payment-configuration or online-payment table
exists yet.

## 3. Tenant model that M1 must preserve

Evidence:

- `workshops.id` is the tenant key (`schema.sql:37-51`).
- `profiles.workshop_id` references `workshops.id` and is nullable
  (`schema.sql:154-160`).
- RLS helpers read JWT `app_metadata`:
  - `current_workshop_id()` at `schema.sql:10-17`
  - `current_user_role()` at `schema.sql:19-24`
  - `is_super_admin()` at `schema.sql:26-31`
- The Auth Hook copies `profiles.workshop_id` and `profiles.role` into JWT
  `app_metadata` (`supabase/functions/custom-access-token/index.ts:38-58`).
- Normal admins are workshop-scoped; super-admins generally have no workshop.

Store requirements:

- Every store table that belongs to a workshop must have a non-null
  `workshop_id` referencing `public.workshops(id)`.
- Tenant IDs are always derived server-side from the deployment workshop or
  authenticated staff profile. Browser-supplied tenant IDs are never
  authoritative.
- Service-role code bypasses RLS, so all store routes must independently filter
  `workshop_id`.
- `v2` should not rely on an anonymous user having a JWT tenant claim.

## 4. Migration directory drift

| Location | Contents | Status |
| --- | --- | --- |
| Root `migrations/` | 41 dated SQL files + `seed_calendar_test_data.sql` | Historical only; do not replay |
| `supabase/migrations/` | 3 SQL files | New forward-only authority |

Duplicate filename comparison:

| File | Root vs Supabase |
| --- | --- |
| `20260717_enforce_tenant_isolation.sql` | **Different content**; root file is larger and has different policy cleanup |
| `20260730_public_business_settings_view.sql` | Byte-identical |
| `20260731_text_colors.sql` | Byte-identical |

A Supabase CLI-based history and the documented chronological manual workflow
would therefore produce different schema states. The local
`autofield-ecomm` migration state must be inspected before any baseline is
recorded. Hosted-environment history is deferred until pre-deployment.

### Deprecated and unsafe historical migrations

- `migrations/20250627_create_missing_tables.sql` and
  `migrations/20260630_create_quote_invoice_engines.sql` explicitly describe
  themselves as deprecated and retained for history.
- `migrations/20260717_enforce_tenant_isolation.sql`:
  - Reads legacy `public.users` at lines 66-70, then drops it with `CASCADE` at
    lines 85-86. A rerun after the drop can fail.
  - Backfills orphan records to a default/first workshop rather than stopping
    for manual reconciliation (lines 149-189).
  - Drops and recreates `working_hours` (lines 253-278).
  - References/drops columns that make reruns hazardous.
- `migrations/20260728_per_workshop_isolation.sql` repeatedly assigns orphaned
  rows to the first active workshop:
  - lines 27-35
  - lines 58-66
  - lines 107-115
  - lines 139-145
  - lines 162-171
  - lines 186-195
  - lines 210-222
- `migrations/seed_calendar_test_data.sql` is incompatible with the later tenant
  schema: it inserts working hours, appointments and blocked slots without
  `workshop_id`, and its conflict target is stale.

These are reasons to freeze the root directory rather than attempt to make every
historical file rerunnable.

## 5. `schema.sql` and generated-type drift

### Fresh-database ordering

`schema.sql:114-117` creates `public.services` with a foreign key to
`public.profiles(id)`, but `public.profiles` is not created until
`schema.sql:153-180`. A genuinely empty database can fail at the first table.

Appointment notification triggers are also created at `schema.sql:643-759`, but
`public.appointments` is not created until `schema.sql:992`. That block cannot
run against an empty database.

### Idempotency claims are false

The header at `schema.sql:1-4` claims the file is idempotent and safe to rerun.
Several policy blocks do not drop an existing policy before recreating it:

- Email log policies at `schema.sql:1501-1508`
- Email template policies at `schema.sql:1526-1533`
- Storage policies at `schema.sql:1535-1589`

There is also no surrounding transaction, so a partial failure can leave a
half-applied schema. The checked-in file has 67 `CREATE POLICY` statements but
at least 22 created policy names have no matching `DROP POLICY IF EXISTS`. A
second run therefore fails even before reaching the storage policies.

### Additional migration consistency hazards

- `20250627_add_working_hours_and_blocked_slots.sql` and
  `20250627_create_missing_tables.sql` overlap and cannot be safely replayed in
  either order.
- `20260703_add_unique_appointment_per_quote.sql:6` uses
  `CREATE INDEX CONCURRENTLY`, which cannot run inside a transaction.
- `20260726_phase4_workshop_defaults.sql:21` inserts weekday `7`, while the
  working-hours constraint allows `0..6`. The seed uses `0` for Sunday, so the
  repository has conflicting weekday conventions.
- `20260728_per_workshop_isolation.sql:104-105` attempts to drop a stale
  constraint name and may create a duplicate unique index on working hours.
- `schema.sql:922` uses `UNIQUE NULLS NOT DISTINCT`, requiring PostgreSQL 15+.
- `20260731_text_colors.sql:13` and `20261122_expand_theme_colors.sql:17` use
  `DROP VIEW ... CASCADE`, which can silently remove dependent objects.

### Profile schema drift

`migrations/20260719_move_business_fields_to_business_settings.sql:41-55`
drops fourteen business fields from `profiles`, including `company_name`,
`vat_number`, `bank_name`, `account_number`, `terms_conditions`, and fee fields.
The canonical `schema.sql` still defines those fields on `profiles` at
`schema.sql:161-175`. `types/database.ts` reflects the later profile shape and
does **not** contain those fields, confirming the checked-in SQL and generated
types disagree.

### Generated types are incomplete

- `Views` is empty despite `public_business_settings` being used heavily.
- The generated function inventory omits trigger functions such as
  `handle_new_user` and notification trigger functions.
- It types `notify_admins`/`notify_user` without their current
  `p_workshop_id` argument and types `get_admin_ids` as a zero-argument
  overload, while `schema.sql:525` defines the workshop-scoped UUID overload.
- It includes `profiles.notification_appointments_email`,
  `notification_marketing`, and `notification_quotes_whatsapp`
  (`types/database.ts:853-855`) even though no checked-in SQL file defines those
  columns, while application settings code reads and writes them.
- The app currently works around the missing view type with `as any` in places.

Do not regenerate types until the local M1 migrations are applied and the
resulting local schema has been verified.

### Public settings view risk

`public.public_business_settings` is a `security_invoker = false` view. It is
granted to `anon, authenticated` and relies on application-side
`.eq('workshop_id', ...)` filtering. The allowlist includes `bank_name`,
`account_holder`, `account_number`, and `branch_code`
(`schema.sql:1453-1476`). Direct anonymous queries can read public settings rows
for every workshop.

This is existing V1 behaviour, not a store table. Do not copy this pattern for
payment credentials, orders, or customer PII. Store public reads should use
server-derived workshop scoping and a non-sensitive explicit DTO.

## 6. RLS, grants and function security

The checked-in schema enables RLS on all 24 tables and creates many policies.
The local `autofield-ecomm` policy state must be verified when migrations are
applied. Specific concerns:

- Existing `SECURITY DEFINER` functions generally do not set a safe
  `search_path`.
- No explicit `REVOKE EXECUTE ... FROM PUBLIC` or focused function grants were
  found for the tenant/trigger functions.
- Default PostgreSQL function execution is granted to `PUBLIC` unless revoked.
- `is_admin()` is `SECURITY DEFINER` and only checks role `admin`, not
  `super_admin` (`schema.sql:1332-1340`); repository evidence suggests it is not
  used by current RLS.
- Admin APIs rely on route-level authorization; Supabase table RLS is not a
  substitute for service-role route checks.
- Public product/order access must not grant broad anonymous table access.

### 6.1 Critical privilege-escalation path (fix before store RLS)

The current checked-in profile model lets a client influence protected role and
tenant fields:

- `Profiles insert own` only checks `auth.uid() = id` and has no restriction on
  the inserted `role` or `workshop_id` (`schema.sql:214-215`).
- `Profiles update own or admin` allows a user to update their own row but has
  no `WITH CHECK`, no column restriction and no guard against changing
  `role`/`workshop_id` (`schema.sql:217-225`). RLS cannot restrict columns.
- `Profiles delete own` permits deleting the profile row
  (`schema.sql:227-228`), after which a client could attempt reinsertion.
- `handle_new_user()` trusts `raw_user_meta_data->>'role'` and
  `->>'workshop_id'` (`schema.sql:1256-1278`), even though
  `migrations/20260704_fix_signup_role.sql` previously hardened signup to force
  `role = 'client'`.
- The access-token hook copies `profiles.role` and `profiles.workshop_id` into
  JWT `app_metadata` (`supabase/functions/custom-access-token/index.ts:38-58`).

Consequence: a client may be able to persist `super_admin` (via signup metadata,
profile insert or profile update) and receive it in the next JWT. Every store
policy based on `current_user_role()` or `current_workshop_id()` would then be
forgeable.

Required remediation before M1 store policies are relied on:

1. Audit existing profile roles/workshop assignments and JWT issuance.
2. Force new signups to `client`; remove client authority over `role` and
   `workshop_id`.
3. Restrict profile updates by column-level grants and/or a database trigger
   that rejects non-super-admin changes to protected fields.
4. Provide a protected server/admin path for assigning legitimate staff roles
   and workshops.
5. Add cross-role tests for insert, update, delete and signup metadata.
6. Do not deploy store payment RPCs that trust client JWT claims until this is
   closed.

Existing functions are also broadly executable: no `REVOKE EXECUTE ... FROM
PUBLIC` was found, and functions such as `get_admin_ids`, `notify_admins`,
`notify_user` and `cleanup_old_notifications` accept tenant/user arguments. The
M1 security migration must apply explicit grants regardless. The SQL pack will
confirm the hosted ACL state again at pre-deployment.

## 7. Storage inventory and store images

Existing buckets/policies visible in checked-in SQL:

- `documents`: workshop-scoped admin read plus admin insert.
- `logos`: public read, authenticated admin insert.
- `assets`: public read, workshop-scoped admin insert/update/delete, super-admin
  manage.

`assets` is the intended product-image bucket. The first path segment is checked
against `current_workshop_id()` (`schema.sql:1560-1584`). Bucket MIME and size
limits should be checked locally and rechecked from hosted metadata before
deployment.

For V2 store product images, prefer authenticated server-side upload through the
admin API, with server validation and a path such as
`<workshop_id>/store-products/<uuid>.<ext>`. Do not expose service-role uploads to
the browser.

## 8. Verification status

### Current local context

- `autofield-ecomm` is the target database.
- The application has no users and is not deployed to Vercel.
- M0 is closed against the checked-in repository audit and the documented local
  target, not against a hosted environment.
- M1 may be developed and rehearsed locally with a backup and a separate
  disposable database.
- `store_enabled` and `checkout_enabled` must remain `false` by default.

### Deferred until pre-deployment

The following hosted checks do not block local M0/M1 development and must run
before the first deployment:

- Hosted table/column/constraint/index differences.
- Hosted RLS policies, grants and forced-RLS state.
- Hosted function definitions, `SECURITY DEFINER` flags and `search_path`.
- Hosted Storage bucket limits and policies.
- Hosted migration-history records.
- Whether any hosted environment is ahead of or behind either checked-in tree.

No hosted migration may be applied until the section 9 pack has been run against
that environment and the baseline has been reviewed.

## 9. Read-only SQL inspection pack (pre-deployment)

This pack is retained for pre-deployment verification and can also be used as an
optional local metadata check. It is **not an M0 close-out gate** and does not
block local M1 development.

When hosted environments exist, run each block separately against staging first
and then production. Every query returns metadata only; no customer rows,
payment credential values, email credentials or Storage object contents are
selected.

### Block 1 - context

```sql
select current_database() as database_name,
       current_user as connection_role,
       current_setting('server_version') as postgres_version,
       current_setting('search_path') as search_path;
```

### Block 2 - tables and views

```sql
select n.nspname as schema_name,
       c.relname as object_name,
       case c.relkind
         when 'r' then 'table'
         when 'p' then 'partitioned_table'
         when 'v' then 'view'
         when 'm' then 'materialized_view'
         when 'f' then 'foreign_table'
       end as object_type,
       pg_get_userbyid(c.relowner) as owner,
       c.reltuples::bigint as estimated_rows
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'storage')
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
order by n.nspname, c.relname;
```

### Block 3 - columns and defaults

```sql
select table_schema,
       table_name,
       ordinal_position,
       column_name,
       data_type,
       udt_name,
       is_nullable,
       column_default
from information_schema.columns
where table_schema in ('public', 'storage')
order by table_schema, table_name, ordinal_position;
```

### Block 4 - constraints

```sql
select n.nspname as schema_name,
       rel.relname as table_name,
       con.conname as constraint_name,
       con.contype as constraint_type,
       con.convalidated as is_validated,
       pg_get_constraintdef(con.oid, true) as definition
from pg_constraint con
join pg_class rel on rel.oid = con.conrelid
join pg_namespace n on n.oid = rel.relnamespace
where n.nspname in ('public', 'storage')
order by n.nspname, rel.relname, con.conname;
```

### Block 5 - indexes

```sql
select schemaname,
       tablename,
       indexname,
       indexdef
from pg_indexes
where schemaname in ('public', 'storage')
order by schemaname, tablename, indexname;
```

### Block 6 - function security metadata

```sql
select n.nspname as schema_name,
       p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer,
       p.provolatile as volatility,
       p.proconfig as function_settings,
       p.proacl as acl,
       md5(pg_get_functiondef(p.oid)) as definition_md5
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by p.proname, arguments;
```

### Block 7 - public function definitions

This may return long values; use the SQL Editor's download/CSV action rather
than relying on a truncated grid preview.

```sql
select n.nspname as schema_name,
       p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by p.proname, arguments;
```

### Block 8 - table grants

```sql
select table_schema,
       table_name,
       grantee,
       privilege_type,
       is_grantable
from information_schema.role_table_grants
where table_schema in ('public', 'storage')
order by table_schema, table_name, grantee, privilege_type;
```

### Block 9 - routine grants

```sql
select routine_schema,
       routine_name,
       specific_name,
       grantee,
       privilege_type,
       is_grantable
from information_schema.role_routine_grants
where routine_schema = 'public'
order by routine_name, grantee, privilege_type;
```

### Block 10 - RLS enabled/forced state

```sql
select n.nspname as schema_name,
       c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'storage')
  and c.relkind in ('r', 'p')
order by n.nspname, c.relname;
```

### Block 11 - RLS policies

```sql
select schemaname,
       tablename,
       policyname,
       permissive,
       roles,
       cmd,
       qual,
       with_check
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, policyname;
```

### Block 12 - Storage buckets

```sql
select id,
       name,
       public,
       file_size_limit,
       allowed_mime_types,
       created_at,
       updated_at
from storage.buckets
order by id;
```

### Block 13 - triggers

```sql
select event_object_schema as schema_name,
       event_object_table as table_name,
       trigger_name,
       event_manipulation,
       action_timing,
       action_statement
from information_schema.triggers
where event_object_schema in ('public', 'storage')
order by schema_name, table_name, trigger_name, event_manipulation;
```

### Block 14 - migration history availability

```sql
select to_regclass('supabase_migrations.schema_migrations') as migration_table;
```

If the previous result is non-null, run:

```sql
select version,
       name
from supabase_migrations.schema_migrations
order by version;
```

Do not query or paste `statements` unless specifically required; it can be
large and may contain historical operational detail.

## 10. Migration authority and local baselining

### Authority

- `supabase/migrations/` is the **single forward-only authority** from M1 onward.
- Root `migrations/` is frozen and must not be replayed, renumbered, or edited
  except for a clearly labelled archival note.
- `schema.sql` is a reference snapshot, not an executable deployment mechanism.
- Generated types must be regenerated from the verified local schema after M1 is
  applied.
- The current Supabase directory is incomplete: it has only 3 of the historical
  changes. It must be baselined against `autofield-ecomm`, not treated as a
  from-scratch migration set.

### Local baseline and rehearsal

1. Inspect the local `autofield-ecomm` schema and migration history.
2. Take a verified local backup before applying any M1 migration.
3. Rehearse both new migrations on a separate disposable local database.
4. Establish the local `supabase_migrations.schema_migrations` baseline without
   modifying business tables.
5. Apply the pre-M1 security migration, then the additive store migration.
6. Verify RLS, grants, RPC security, V1 regressions, cross-tenant tests and
   rollback/disable behaviour.
7. Do not reset `autofield-ecomm`; any reset requires explicit approval.
8. Before the first hosted deployment, rerun the section 9 pack against the
   hosted environment, reconcile drift, back up, and repeat the baseline review.

Production application remains a pre-deployment activity, not part of local M1
delivery.

## 11. M1 store schema blueprint

All timestamps are `timestamptz`. Monetary columns use `bigint` integer cents,
while API contracts expose only safe non-negative integers. VAT rates use basis
points. Every table uses `workshop_id` unless explicitly stated.

### 11.1 `business_settings` additions

Reuse the existing `vat_number`, `address`, `business_hours`, `phone`, and
`contact_email` columns.

```text
store_enabled             boolean not null default false
checkout_enabled          boolean not null default false
payfast_active_mode       text not null default 'sandbox'
                          check (payfast_active_mode in ('sandbox','live'))
is_vat_registered         boolean not null default false
vat_rate_bps              integer not null default 0
                          check (vat_rate_bps in (0, 1500))
store_pickup_instructions text
store_return_policy       text
```

Full-row validation must enforce:

- VAT registered: rate `1500` and a non-empty VAT number.
- Non-VAT: rate `0`, no VAT claim and no VAT number.
- Checkout enabled requires store enabled, valid pickup details, return policy,
  and a verified active payment configuration.

### 11.2 `workshop_payment_configs`

```text
id                      uuid primary key default gen_random_uuid()
workshop_id             uuid not null references workshops(id) on delete cascade
provider                text not null default 'payfast' check (provider = 'payfast')
mode                    text not null check (mode in ('sandbox','live'))
merchant_id             text not null
encrypted_merchant_key  text not null
encrypted_passphrase    text not null
config_version          integer not null default 1 check (config_version > 0)
verified_at             timestamptz
verified_by             uuid references profiles(id) on delete set null
verified_order_id       uuid
created_at, updated_at  timestamptz not null default now()

unique (workshop_id, provider, mode)
unique (id, workshop_id)
```

Add the `verified_order_id` foreign key after `store_orders` exists. Merchant
secrets are never returned by an API or exposed to `anon`/`authenticated`.
Changing credentials increments `config_version` and clears verification.

### 11.3 `store_products`

```text
id                  uuid primary key default gen_random_uuid()
workshop_id         uuid not null references workshops(id) on delete cascade
sku                 text not null
name                text not null
slug                text not null
category            text not null
description         text
fitment_notes       text
image_url           text
price_cents         bigint not null check (price_cents > 0)
stock_qty           integer not null default 0 check (stock_qty >= 0)
low_stock_threshold integer not null default 3 check (low_stock_threshold >= 0)
is_active           boolean not null default true
is_featured         boolean not null default false
deleted_at          timestamptz
created_by          uuid references profiles(id) on delete set null
updated_by          uuid references profiles(id) on delete set null
created_at          timestamptz not null default now()
updated_at          timestamptz not null default now()

unique (workshop_id, sku)
unique (workshop_id, slug)
unique (id, workshop_id)
```

Products are soft-deleted after being ordered. Never hard-delete an ordered
product.

### 11.4 `store_workshop_counters`

```text
workshop_id       uuid primary key references workshops(id) on delete cascade
last_order_number bigint not null default 1000
updated_at        timestamptz not null default now()
```

Order numbers are allocated under `SELECT ... FOR UPDATE`, inside the checkout
transaction. Readable order numbers are not guest access credentials.

### 11.5 `store_orders`

```text
id                        uuid primary key default gen_random_uuid()
order_number              text not null
workshop_id               uuid not null references workshops(id) on delete restrict
customer_profile_id       uuid references profiles(id) on delete set null
customer_name             text not null
customer_phone            text not null
customer_email            text not null
customer_note             text

is_vat_registered         boolean not null
vat_number_snapshot       text
vat_rate_bps              integer not null

subtotal_cents            bigint not null check (subtotal_cents > 0)
vat_included_cents        bigint not null check (vat_included_cents >= 0)
total_cents               bigint not null check (total_cents > 0)
currency                  text not null default 'ZAR' check (currency = 'ZAR')

payment_status            text not null default 'pending'
                          check (payment_status in
                            ('pending','paid','payment_review_required'))
fulfillment_status        text not null default 'not_ready'
                          check (fulfillment_status in
                            ('not_ready','preparing','ready_for_pickup','picked_up'))
resolution_status         text not null default 'none'
                          check (resolution_status in
                            ('none','resolved_offline','refunded_offline'))
cancelled_at              timestamptz
cancellation_reason       text
needs_admin_attention     boolean not null default false
attention_reason          text
admin_notes               text
offline_refund_cents      bigint not null default 0
                          check (offline_refund_cents >= 0
                                 and offline_refund_cents <= total_cents)
version                   bigint not null default 1 check (version > 0)

checkout_idempotency_key  text not null
checkout_request_hash     text not null
guest_access_token_hash   bytea not null

gateway_provider          text not null default 'payfast'
                          check (gateway_provider = 'payfast')
gateway_payment_id        text
gateway_status            text

pickup_workshop_name      text not null
pickup_address            text not null
pickup_business_hours     text not null
pickup_instructions       text not null

paid_at, ready_for_pickup_at, picked_up_at, created_at, updated_at
                          timestamptz

unique (workshop_id, order_number)
unique (workshop_id, checkout_idempotency_key)
unique (id, workshop_id)
```

Guest tokens are generated with at least 256 bits of randomness. Only a SHA-256
hash is stored. `needs_admin_attention` covers oversell, conflicting payment,
amount mismatch, and other reconciliation cases without destroying the payment /
fulfilment / resolution history.

### 11.6 `store_order_items`

```text
id                   uuid primary key default gen_random_uuid()
order_id             uuid not null
workshop_id          uuid not null
product_id           uuid not null
sku_snapshot         text not null
name_snapshot        text not null
fitment_snapshot     text
unit_price_cents     bigint not null check (unit_price_cents > 0)
quantity             integer not null check (quantity > 0)
line_total_cents     bigint not null check (line_total_cents > 0)

foreign key (order_id, workshop_id)
  references store_orders(id, workshop_id) on delete restrict
foreign key (product_id, workshop_id)
  references store_products(id, workshop_id) on delete restrict

unique (order_id, product_id)
check (line_total_cents = unit_price_cents * quantity)
```

### 11.7 `store_payment_attempts`

```text
id                    uuid primary key default gen_random_uuid()
workshop_id           uuid not null references workshops(id) on delete restrict
order_id              uuid not null
payment_config_id     uuid not null
provider              text not null default 'payfast' check (provider = 'payfast')
mode                  text not null check (mode in ('sandbox','live'))
config_version        integer not null check (config_version > 0)
m_payment_id          text not null
amount_cents          bigint not null check (amount_cents > 0)
status                text not null default 'pending'
                      check (status in
                        ('pending','initiated','completed','abandoned','failed','review'))
gateway_payment_id    text
expires_at            timestamptz not null
created_at, updated_at timestamptz not null default now()

foreign key (order_id, workshop_id)
  references store_orders(id, workshop_id) on delete restrict
foreign key (payment_config_id, workshop_id)
  references workshop_payment_configs(id, workshop_id) on delete restrict

unique (m_payment_id)
unique (id, workshop_id)
```

### 11.8 `store_payment_events`

```text
id                    uuid primary key default gen_random_uuid()
workshop_id           uuid not null references workshops(id) on delete restrict
order_id              uuid
attempt_id            uuid
provider              text not null default 'payfast'
pf_payment_id         text
payment_status        text
amount_gross_cents    bigint
event_fingerprint     text not null
signature_verified    boolean not null default false
source_verified       boolean not null default false
server_confirmed      boolean not null default false
processing_outcome    text not null
error_code            text
payload_sha256        text not null
sanitized_payload     jsonb
received_at           timestamptz not null default now()
processed_at          timestamptz

unique (event_fingerprint)
```

`event_fingerprint` is a server-generated hash/identifier for an exact received
event. `sanitized_payload` may contain transaction IDs, status, gross/fee/net,
merchant ID and custom fields, but never passwords, signatures from other
merchants, customer PII, or credentials.

### 11.9 `store_order_events`

```text
id             uuid primary key default gen_random_uuid()
workshop_id    uuid not null references workshops(id) on delete restrict
order_id       uuid not null
event_type     text not null
actor_user_id  uuid references profiles(id) on delete set null
from_status    text
to_status      text
note           text
metadata       jsonb
created_at     timestamptz not null default now()

foreign key (order_id, workshop_id)
  references store_orders(id, workshop_id) on delete restrict
```

Append-only. No update/delete grants to API roles. Notes are preserved rather
than overwritten.

### 11.10 `store_inventory_events`

```text
id                uuid primary key default gen_random_uuid()
workshop_id       uuid not null references workshops(id) on delete restrict
product_id        uuid not null
order_id          uuid
delta             integer not null check (delta <> 0)
previous_stock_qty integer not null check (previous_stock_qty >= 0)
new_stock_qty      integer not null check (new_stock_qty >= 0)
reason             text not null
actor_user_id      uuid references profiles(id) on delete set null
created_at         timestamptz not null default now()

foreign key (product_id, workshop_id)
  references store_products(id, workshop_id) on delete restrict
```

Payment confirmation inserts negative stock events; admin corrections insert
signed adjustment events. Offline refunds do not automatically restock.

### 11.11 `store_notification_outbox`

```text
id              uuid primary key default gen_random_uuid()
workshop_id     uuid not null references workshops(id) on delete restrict
order_id        uuid not null
event_type      text not null
recipient_email text not null
dedupe_key      text not null
status          text not null default 'pending'
                check (status in ('pending','sending','sent','failed','skipped'))
attempt_count   integer not null default 0 check (attempt_count >= 0)
next_attempt_at timestamptz
sent_at         timestamptz
last_error      text
created_at, updated_at timestamptz not null default now()

foreign key (order_id, workshop_id)
  references store_orders(id, workshop_id) on delete restrict
unique (dedupe_key)
```

Email dispatch occurs only after the payment transaction commits. ITN retries
must not generate duplicate emails.

### 11.12 Indexes

At minimum:

```text
store_products (workshop_id, is_active, deleted_at)
store_products (workshop_id, is_featured) where active and not deleted
store_orders (workshop_id, payment_status, created_at desc)
store_orders (workshop_id, fulfillment_status, created_at desc)
store_orders (workshop_id, needs_admin_attention, created_at desc)
store_payment_attempts (workshop_id, order_id, created_at desc)
store_payment_events (workshop_id, pf_payment_id)
store_order_events (order_id, created_at)
store_inventory_events (product_id, created_at desc)
store_notification_outbox (status, next_attempt_at)
```

## 12. RLS and grant plan

Recommended model: **all store database access is API-mediated**.

- Revoke direct `anon` and `authenticated` access to every store table and
  payment function. Routes use an authenticated server client or service role
  and separately enforce workshop scope.
- Enable RLS on every store table as defence in depth for future direct-client
  use. Do not add broad `FOR ALL` policies.
- Staff policies, where eventually granted:
  - `USING (workshop_id = current_workshop_id() AND current_user_role() IN ('admin','super_admin'))`
  - matching `WITH CHECK`.
- Super-admin policies must require explicit target-workshop selection; do not
  assume a super-admin has a non-null workshop claim.
- Guest order lookup uses a server route with the hashed access token, not direct
  table access.
- Public catalog reads use a server route scoped to the deployment workshop and
  an explicit public DTO. They do not expose inactive/deleted products or admin
  fields.
- `workshop_payment_configs` has no public or ordinary authenticated policies at
  all. Only server/service-role code can read ciphertext.
- Append-only event tables must not receive update/delete policies.

This avoids the impossible RLS requirement of inferring the deployment workshop
from an anonymous JWT while still keeping RLS present.

## 13. Payment RPC blueprint and function hardening

All functions below are in `public`, schema-qualify every object, and use:

```sql
security definer
set search_path = ''
```

Every function must be revoked from `PUBLIC`, `anon` and `authenticated`, then
granted only to `service_role`. Function definitions should not accept a browser
workshop ID as authority; callers pass the server-resolved workshop ID and the
RPC verifies every referenced row against it.

### 13.1 `create_store_checkout(...)`

Responsibilities:

- Validate active, non-deleted products by `(product_id, workshop_id)`.
- Reject empty/duplicate product lines and quantities outside limits.
- Lock all product rows in deterministic `product_id ASC` order.
- Validate stock at creation; browser prices are ignored.
- Read VAT and pickup snapshots from the workshop/settings inside the RPC.
- Calculate line totals, subtotal, VAT-included component and total in SQL.
- Allocate the per-workshop order number under a counter row lock.
- Create order, item snapshots, payment attempt and `order_created` event.
- Store only the guest-token hash and checkout idempotency hash.
- Return only IDs and server-calculated values required to build the gateway
  session.

### 13.2 `confirm_store_order_payment(...)`

Responsibilities:

- Look up order and attempt by `(ids, workshop_id)` and lock the order.
- Validate verified gateway status, merchant ID and exact amount in server cents.
- Exact replay: same order + same `pf_payment_id` + same amount -> idempotent
  no-op, no stock decrement, no duplicate email.
- Different payment ID for an already-paid order, or a late payment after
  cancellation -> persist the event, set `payment_review_required` and
  `needs_admin_attention`; never silently drop a real payment.
- Amount mismatch -> persist event and flag review; do not mark normally paid.
- Normal payment:
  - Lock and decrement products in deterministic `product_id ASC` order.
  - Floor stock at zero, record inventory events and structured shortfall.
  - Mark payment paid, set paid timestamp and gateway reference.
  - Set attention when stock was insufficient.
  - Insert order event and notification outbox.
- Return a typed processing outcome for the webhook response.

### 13.3 Other functions

- `transition_store_order_fulfillment(...)`: validates legal transitions,
  expected version, tenant and payment status; writes an event and schedules the
  ready-for-pickup outbox record exactly once.
- `resolve_store_order_offline(...)`: records device resolution/offline refund
  without modifying payment or fulfilment history.
- `cancel_store_order(...)`: permits only eligible unpaid orders; records
  cancellation metadata and an event.
- `adjust_store_product_stock(...)`: signed adjustment with expected-stock
  concurrency check, row lock, floor validation and inventory event.

### 13.4 Tenant-consistency rules

- Prefer composite foreign keys:
  - `store_order_items (order_id, workshop_id) -> store_orders`
  - `store_order_items (product_id, workshop_id) -> store_products`
  - payment attempts/events/order events/inventory events to their parent
  - payment attempts to payment config `(id, workshop_id)`
- A local `workshop_id` alone does not prove a referenced row belongs to the
  same workshop.
- Keep order item snapshots immutable.
- Use soft deletion for products once ordered.
- Do not hard-delete orders with payment history.

## 14. M1 acceptance criteria

### M0 close-out

- [x] Checked-in repository audit complete.
- [x] Local target database documented as `autofield-ecomm`.
- [x] Hosted staging/production drift verification deferred until
      pre-deployment.
- [x] `supabase/migrations/` established as the sole forward-only authority.
- [x] SQL inspection pack retained for pre-deployment.
- [x] Production baselining replaced with local baselining/rehearsal.
- [x] Profile privilege-escalation remediation recorded as a mandatory M1
      blocker.

### M1 delivery

- [ ] Local migration authority and baseline documented and reviewed.
- [ ] M1 migration is additive, transactional where practical, and rerun-safe
      only through explicit migration history.
- [ ] V1 tables are not destructively altered.
- [ ] The profile role/workshop privilege-escalation path is closed and tested
      before store RLS/payment RPCs depend on JWT claims.
- [ ] Store products/orders/configs/events have tenant-safe keys and composite
      foreign keys.
- [ ] No direct `anon`/`authenticated` access to store tables or payment RPCs.
- [ ] Every store table has RLS enabled; policies pass cross-tenant tests.
- [ ] `SECURITY DEFINER` functions have empty `search_path`, qualified objects,
      and service-only execution grants.
- [ ] Checkout, duplicate ITN, conflicting ITN, amount mismatch, late payment,
      oversell and multi-item concurrent-order tests pass.
- [ ] Guest status requires a hashed random token, not just an order UUID.
- [ ] No plaintext merchant key/passphrase or encryption key appears in query
      results, logs, fixtures or types exposed to the browser.
- [ ] M1 types are regenerated from the verified local schema.
