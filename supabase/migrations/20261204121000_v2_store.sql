-- V2 M1 additive store schema and atomic RPCs
-- Assumes the V1 schema and 20261204120000_pre_m1_security_hardening.sql exist.
-- Forward-only. All monetary fields use integer ZAR cents.

begin;

do $$
begin
  if to_regclass('public.workshops') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.business_settings') is null then
    raise exception 'V1 baseline schema is required before the V2 store migration';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Store settings
-- ---------------------------------------------------------------------------

alter table public.business_settings
  add column if not exists store_enabled boolean not null default false,
  add column if not exists checkout_enabled boolean not null default false,
  add column if not exists payfast_active_mode text not null default 'sandbox',
  add column if not exists is_vat_registered boolean not null default false,
  add column if not exists vat_rate_bps integer not null default 0,
  add column if not exists store_pickup_instructions text,
  add column if not exists store_return_policy text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'business_settings_payfast_active_mode_check'
      and conrelid = 'public.business_settings'::regclass
  ) then
    alter table public.business_settings
      add constraint business_settings_payfast_active_mode_check
      check (payfast_active_mode in ('sandbox', 'live'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'business_settings_vat_rate_bps_check'
      and conrelid = 'public.business_settings'::regclass
  ) then
    alter table public.business_settings
      add constraint business_settings_vat_rate_bps_check
      check (vat_rate_bps in (0, 1500));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'business_settings_vat_registration_check'
      and conrelid = 'public.business_settings'::regclass
  ) then
    alter table public.business_settings
      add constraint business_settings_vat_registration_check
      check (
        (is_vat_registered and vat_rate_bps = 1500 and nullif(btrim(vat_number), '') is not null)
        or
        (not is_vat_registered and vat_rate_bps = 0)
      );
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Counters
-- ---------------------------------------------------------------------------

create table public.store_workshop_counters (
  workshop_id uuid primary key references public.workshops(id) on delete cascade,
  last_order_number bigint not null default 1000 check (last_order_number >= 1000),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Separate sandbox/live PayFast credentials
-- ---------------------------------------------------------------------------

create table public.workshop_payment_configs (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  provider text not null default 'payfast' check (provider = 'payfast'),
  mode text not null check (mode in ('sandbox', 'live')),
  merchant_id text not null check (merchant_id ~ '^[0-9]{1,8}$'),
  encrypted_merchant_key text not null,
  encrypted_passphrase text not null,
  config_version integer not null default 1 check (config_version > 0),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_order_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workshop_id, provider, mode),
  unique (id, workshop_id)
);

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------

create table public.store_products (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  sku text not null check (length(btrim(sku)) between 1 and 120),
  name text not null check (length(btrim(name)) between 1 and 200),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category text not null check (length(btrim(category)) between 1 and 100),
  description text,
  fitment_notes text,
  image_url text,
  price_cents bigint not null check (price_cents > 0),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  low_stock_threshold integer not null default 3 check (low_stock_threshold >= 0),
  is_active boolean not null default true,
  is_featured boolean not null default false,
  deleted_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workshop_id, sku),
  unique (workshop_id, slug),
  unique (id, workshop_id)
);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------

create table public.store_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null,
  workshop_id uuid not null references public.workshops(id) on delete restrict,
  customer_profile_id uuid references public.profiles(id) on delete set null,
  customer_name text not null check (length(btrim(customer_name)) between 2 and 100),
  customer_phone text not null check (length(btrim(customer_phone)) between 7 and 30),
  customer_email text not null check (length(btrim(customer_email)) between 3 and 254),
  customer_note text,

  is_vat_registered boolean not null,
  vat_number_snapshot text,
  vat_rate_bps integer not null check (vat_rate_bps in (0, 1500)),
  subtotal_cents bigint not null check (subtotal_cents > 0),
  vat_included_cents bigint not null check (vat_included_cents >= 0),
  total_cents bigint not null check (total_cents > 0),
  currency text not null default 'ZAR' check (currency = 'ZAR'),

  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'payment_review_required')),
  fulfillment_status text not null default 'not_ready'
    check (fulfillment_status in ('not_ready', 'preparing', 'ready_for_pickup', 'picked_up')),
  resolution_status text not null default 'none'
    check (resolution_status in ('none', 'resolved_offline', 'refunded_offline')),
  cancelled_at timestamptz,
  cancellation_reason text,
  needs_admin_attention boolean not null default false,
  attention_reason text,
  admin_notes text,
  offline_refund_cents bigint not null default 0 check (offline_refund_cents >= 0),
  version bigint not null default 1 check (version > 0),

  checkout_idempotency_key text not null check (length(checkout_idempotency_key) between 16 and 128),
  checkout_request_hash text not null,
  guest_access_token_hash bytea not null check (octet_length(guest_access_token_hash) = 32),

  gateway_provider text not null default 'payfast' check (gateway_provider = 'payfast'),
  gateway_payment_id text,
  gateway_status text,

  pickup_workshop_name text not null,
  pickup_address text not null,
  pickup_business_hours text not null,
  pickup_instructions text not null,

  paid_at timestamptz,
  ready_for_pickup_at timestamptz,
  picked_up_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (workshop_id, order_number),
  unique (workshop_id, checkout_idempotency_key),
  unique (id, workshop_id),
  unique (gateway_provider, gateway_payment_id),
  check (
    (is_vat_registered and vat_rate_bps = 1500 and nullif(btrim(vat_number_snapshot), '') is not null)
    or
    (not is_vat_registered and vat_rate_bps = 0 and vat_number_snapshot is null)
  ),
  check (offline_refund_cents <= total_cents),
  check (
    (cancelled_at is null and cancellation_reason is null)
    or
    (cancelled_at is not null and nullif(btrim(cancellation_reason), '') is not null)
  )
);

alter table public.workshop_payment_configs
  add constraint workshop_payment_configs_verified_order_fkey
  foreign key (verified_order_id) references public.store_orders(id) on delete set null;

create table public.store_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  workshop_id uuid not null,
  product_id uuid not null,
  sku_snapshot text not null,
  name_snapshot text not null,
  fitment_snapshot text,
  unit_price_cents bigint not null check (unit_price_cents > 0),
  quantity integer not null check (quantity > 0),
  line_total_cents bigint not null check (line_total_cents > 0),
  constraint store_order_items_order_workshop_fkey
    foreign key (order_id, workshop_id)
    references public.store_orders(id, workshop_id) on delete restrict,
  constraint store_order_items_product_workshop_fkey
    foreign key (product_id, workshop_id)
    references public.store_products(id, workshop_id) on delete restrict,
  unique (order_id, product_id),
  check (line_total_cents = unit_price_cents * quantity)
);

-- ---------------------------------------------------------------------------
-- Payment attempts and durable events
-- ---------------------------------------------------------------------------

create table public.store_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete restrict,
  order_id uuid not null,
  payment_config_id uuid not null,
  provider text not null default 'payfast' check (provider = 'payfast'),
  mode text not null check (mode in ('sandbox', 'live')),
  config_version integer not null check (config_version > 0),
  m_payment_id text not null,
  amount_cents bigint not null check (amount_cents > 0),
  status text not null default 'pending'
    check (status in ('pending', 'initiated', 'completed', 'abandoned', 'failed', 'review')),
  gateway_payment_id text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (m_payment_id),
  unique (id, workshop_id),
  constraint store_payment_attempts_order_workshop_fkey
    foreign key (order_id, workshop_id)
    references public.store_orders(id, workshop_id) on delete restrict,
  constraint store_payment_attempts_config_workshop_fkey
    foreign key (payment_config_id, workshop_id)
    references public.workshop_payment_configs(id, workshop_id) on delete restrict
);

create table public.store_payment_events (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete restrict,
  order_id uuid,
  attempt_id uuid,
  provider text not null default 'payfast' check (provider = 'payfast'),
  pf_payment_id text not null,
  payment_status text not null,
  amount_gross_cents bigint,
  amount_fee_cents bigint,
  amount_net_cents bigint,
  merchant_id text not null,
  event_fingerprint text not null,
  payload_sha256 text not null,
  signature_verified boolean not null default false,
  source_verified boolean not null default false,
  server_confirmed boolean not null default false,
  processing_outcome text not null default 'received'
    check (processing_outcome in (
      'received', 'processed', 'duplicate', 'payment_review_required', 'rejected'
    )),
  error_code text,
  sanitized_payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (event_fingerprint),
  constraint store_payment_events_order_workshop_fkey
    foreign key (order_id, workshop_id)
    references public.store_orders(id, workshop_id) on delete restrict,
  constraint store_payment_events_attempt_workshop_fkey
    foreign key (attempt_id, workshop_id)
    references public.store_payment_attempts(id, workshop_id) on delete restrict
);

create table public.store_order_events (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete restrict,
  order_id uuid not null,
  event_type text not null check (event_type in (
    'order_created',
    'payment_confirmed',
    'payment_review_required',
    'fulfillment_changed',
    'resolution_changed',
    'order_cancelled',
    'admin_note',
    'payment_verification_recorded'
  )),
  actor_user_id uuid references public.profiles(id) on delete set null,
  from_status text,
  to_status text,
  note text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint store_order_events_order_workshop_fkey
    foreign key (order_id, workshop_id)
    references public.store_orders(id, workshop_id) on delete restrict
);

create table public.store_inventory_events (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete restrict,
  product_id uuid not null,
  order_id uuid,
  delta integer not null,
  previous_stock_qty integer not null check (previous_stock_qty >= 0),
  new_stock_qty integer not null check (new_stock_qty >= 0),
  reason text not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (new_stock_qty = previous_stock_qty + delta),
  constraint store_inventory_events_product_workshop_fkey
    foreign key (product_id, workshop_id)
    references public.store_products(id, workshop_id) on delete restrict,
  constraint store_inventory_events_order_workshop_fkey
    foreign key (order_id, workshop_id)
    references public.store_orders(id, workshop_id) on delete restrict
);

create table public.store_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete restrict,
  order_id uuid not null,
  event_type text not null check (event_type in (
    'order_paid', 'order_ready_for_pickup', 'order_payment_review'
  )),
  recipient_email text not null,
  dedupe_key text not null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  next_attempt_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dedupe_key),
  constraint store_notification_outbox_order_workshop_fkey
    foreign key (order_id, workshop_id)
    references public.store_orders(id, workshop_id) on delete restrict
);

-- ---------------------------------------------------------------------------
-- Updated-at helper
-- ---------------------------------------------------------------------------

create or replace function public.v2_store_set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists set_updated_at on public.workshop_payment_configs;
create trigger set_updated_at before update on public.workshop_payment_configs
for each row execute function public.v2_store_set_updated_at();

drop trigger if exists set_updated_at on public.store_products;
create trigger set_updated_at before update on public.store_products
for each row execute function public.v2_store_set_updated_at();

drop trigger if exists set_updated_at on public.store_orders;
create trigger set_updated_at before update on public.store_orders
for each row execute function public.v2_store_set_updated_at();

drop trigger if exists set_updated_at on public.store_payment_attempts;
create trigger set_updated_at before update on public.store_payment_attempts
for each row execute function public.v2_store_set_updated_at();

drop trigger if exists set_updated_at on public.store_notification_outbox;
create trigger set_updated_at before update on public.store_notification_outbox
for each row execute function public.v2_store_set_updated_at();

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index idx_store_products_workshop_active
  on public.store_products(workshop_id, is_active, deleted_at);
create index idx_store_products_workshop_featured
  on public.store_products(workshop_id, is_featured)
  where is_active and deleted_at is null;
create index idx_store_orders_workshop_payment
  on public.store_orders(workshop_id, payment_status, created_at desc);
create index idx_store_orders_workshop_fulfillment
  on public.store_orders(workshop_id, fulfillment_status, created_at desc);
create index idx_store_orders_workshop_attention
  on public.store_orders(workshop_id, needs_admin_attention, created_at desc);
create index idx_store_payment_attempts_order
  on public.store_payment_attempts(workshop_id, order_id, created_at desc);
create index idx_store_payment_events_pf
  on public.store_payment_events(workshop_id, pf_payment_id);
create index idx_store_order_events_order
  on public.store_order_events(order_id, created_at);
create index idx_store_inventory_events_product
  on public.store_inventory_events(product_id, created_at desc);
create index idx_store_notification_outbox_pending
  on public.store_notification_outbox(status, next_attempt_at);

-- ---------------------------------------------------------------------------
-- RLS and table grants
-- All store access is API-mediated. Service role bypasses RLS; browser roles
-- receive no table privileges. Policies remain as defence in depth.
-- ---------------------------------------------------------------------------

alter table public.store_workshop_counters enable row level security;
alter table public.workshop_payment_configs enable row level security;
alter table public.store_products enable row level security;
alter table public.store_orders enable row level security;
alter table public.store_order_items enable row level security;
alter table public.store_payment_attempts enable row level security;
alter table public.store_payment_events enable row level security;
alter table public.store_order_events enable row level security;
alter table public.store_inventory_events enable row level security;
alter table public.store_notification_outbox enable row level security;

revoke all on public.store_workshop_counters from public;
revoke all on public.workshop_payment_configs from public;
revoke all on public.store_products from public;
revoke all on public.store_orders from public;
revoke all on public.store_order_items from public;
revoke all on public.store_payment_attempts from public;
revoke all on public.store_payment_events from public;
revoke all on public.store_order_events from public;
revoke all on public.store_inventory_events from public;
revoke all on public.store_notification_outbox from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.store_workshop_counters from anon;
    revoke all on public.workshop_payment_configs from anon;
    revoke all on public.store_products from anon;
    revoke all on public.store_orders from anon;
    revoke all on public.store_order_items from anon;
    revoke all on public.store_payment_attempts from anon;
    revoke all on public.store_payment_events from anon;
    revoke all on public.store_order_events from anon;
    revoke all on public.store_inventory_events from anon;
    revoke all on public.store_notification_outbox from anon;
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.store_workshop_counters from authenticated;
    revoke all on public.workshop_payment_configs from authenticated;
    revoke all on public.store_products from authenticated;
    revoke all on public.store_orders from authenticated;
    revoke all on public.store_order_items from authenticated;
    revoke all on public.store_payment_attempts from authenticated;
    revoke all on public.store_payment_events from authenticated;
    revoke all on public.store_order_events from authenticated;
    revoke all on public.store_inventory_events from authenticated;
    revoke all on public.store_notification_outbox from authenticated;
  end if;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on public.store_workshop_counters to service_role;
    grant select, insert, update, delete on public.workshop_payment_configs to service_role;
    grant select, insert, update, delete on public.store_products to service_role;
    grant select, insert, update, delete on public.store_orders to service_role;
    grant select, insert, update, delete on public.store_order_items to service_role;
    grant select, insert, update, delete on public.store_payment_attempts to service_role;
    grant select, insert, update, delete on public.store_payment_events to service_role;
    grant select, insert, update, delete on public.store_order_events to service_role;
    grant select, insert, update, delete on public.store_inventory_events to service_role;
    grant select, insert, update, delete on public.store_notification_outbox to service_role;
  end if;
end
$$;

create policy "Store products staff read" on public.store_products
for select using (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
);
create policy "Store products staff insert" on public.store_products
for insert with check (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
);
create policy "Store products staff update" on public.store_products
for update using (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
) with check (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
);

create policy "Store orders staff read" on public.store_orders
for select using (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
);
create policy "Store orders staff update" on public.store_orders
for update using (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
) with check (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
);

create policy "Store order items staff read" on public.store_order_items
for select using (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
);
create policy "Store order events staff read" on public.store_order_events
for select using (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
);
create policy "Store inventory events staff read" on public.store_inventory_events
for select using (
  workshop_id = public.current_workshop_id()
  and public.current_user_role() in ('admin', 'super_admin')
);

-- No ordinary authenticated policies exist for payment credentials, attempts,
-- payment events, counters or the notification outbox.

-- ---------------------------------------------------------------------------
-- Private review helper
-- ---------------------------------------------------------------------------

create or replace function public.mark_store_payment_review(
  p_order_id uuid,
  p_attempt_id uuid,
  p_event_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  update public.store_orders
  set payment_status = 'payment_review_required',
      needs_admin_attention = true,
      attention_reason = left(
        concat_ws(' | ', nullif(attention_reason, ''), nullif(btrim(p_reason), '')),
        4000
      ),
      version = version + 1
  where id = p_order_id;

  update public.store_payment_attempts
  set status = 'review'
  where id = p_attempt_id;

  update public.store_payment_events
  set processing_outcome = 'payment_review_required',
      error_code = 'payment_review_required',
      processed_at = now()
  where id = p_event_id;

  insert into public.store_order_events (
    workshop_id, order_id, event_type, note
  )
  select workshop_id, id, 'payment_review_required', p_reason
  from public.store_orders
  where id = p_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_store_checkout
-- Validates stock and snapshots prices/VAT/pickup details.
-- IMPORTANT: does not lock or mutate product stock.
-- ---------------------------------------------------------------------------

create or replace function public.create_store_checkout(
  p_workshop_id uuid,
  p_items jsonb,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_customer_note text,
  p_idempotency_key text,
  p_request_hash text,
  p_guest_token_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_workshop public.workshops%rowtype;
  v_settings public.business_settings%rowtype;
  v_config public.workshop_payment_configs%rowtype;
  v_existing public.store_orders%rowtype;
  v_existing_attempt public.store_payment_attempts%rowtype;
  v_order public.store_orders%rowtype;
  v_item_count integer;
  v_missing_count integer;
  v_inactive_count integer;
  v_short_count integer;
  v_subtotal bigint;
  v_vat_included bigint;
  v_lines jsonb;
  v_order_id uuid := gen_random_uuid();
  v_attempt_id uuid := gen_random_uuid();
  v_order_number bigint;
  v_m_payment_id text := gen_random_uuid()::text;
  v_expires_at timestamptz := now() + interval '30 minutes';
  v_workshop_name text;
begin
  if p_guest_token_hash is null or octet_length(p_guest_token_hash) <> 32 then
    raise exception 'invalid_guest_token_hash' using errcode = '22023';
  end if;
  if p_idempotency_key is null
     or length(p_idempotency_key) < 16
     or length(p_idempotency_key) > 128 then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;
  if p_request_hash is null or length(p_request_hash) < 16 then
    raise exception 'invalid_request_hash' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_workshop_id::text || ':' || p_idempotency_key, 0)
  );

  select * into v_existing
  from public.store_orders
  where workshop_id = p_workshop_id
    and checkout_idempotency_key = p_idempotency_key;

  if found then
    if v_existing.checkout_request_hash <> p_request_hash then
      return jsonb_build_object('ok', false, 'reason', 'idempotency_conflict');
    end if;

    select * into v_existing_attempt
    from public.store_payment_attempts
    where order_id = v_existing.id
      and workshop_id = p_workshop_id
      and status in ('pending', 'initiated')
    order by created_at desc
    limit 1;

    if not found then
      return jsonb_build_object('ok', false, 'reason', 'checkout_attempt_not_available');
    end if;

    return jsonb_build_object(
      'ok', true,
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'attempt_id', v_existing_attempt.id,
      'payment_config_id', v_existing_attempt.payment_config_id,
      'merchant_id', (
        select merchant_id from public.workshop_payment_configs
        where id = v_existing_attempt.payment_config_id
      ),
      'm_payment_id', v_existing_attempt.m_payment_id,
      'amount_cents', v_existing_attempt.amount_cents,
      'currency', v_existing.currency,
      'mode', v_existing_attempt.mode,
      'payment_expires_at', v_existing_attempt.expires_at,
      'guest_token_required', true
    );
  end if;

  if jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid_cart' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as item(product_id uuid, quantity integer)
    where item.product_id is null
       or item.quantity is null
       or item.quantity < 1
       or item.quantity > 99
  ) then
    raise exception 'invalid_cart_item' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as item(product_id uuid, quantity integer)
    group by item.product_id
    having count(*) > 1
  ) then
    raise exception 'duplicate_cart_item' using errcode = '22023';
  end if;

  select * into v_workshop
  from public.workshops
  where id = p_workshop_id
    and status = 'active';

  if not found then
    raise exception 'store_unavailable' using errcode = 'P0001';
  end if;

  select * into v_settings
  from public.business_settings
  where workshop_id = p_workshop_id;

  if not found
     or not v_settings.store_enabled
     or not v_settings.checkout_enabled then
    raise exception 'checkout_disabled' using errcode = 'P0001';
  end if;

  if nullif(btrim(v_settings.address), '') is null
     or nullif(btrim(v_settings.business_hours), '') is null
     or nullif(btrim(v_settings.store_pickup_instructions), '') is null
     or nullif(btrim(v_settings.store_return_policy), '') is null then
    raise exception 'checkout_prerequisites_missing' using errcode = 'P0001';
  end if;

  select * into v_config
  from public.workshop_payment_configs
  where workshop_id = p_workshop_id
    and provider = 'payfast'
    and mode = v_settings.payfast_active_mode
    and verified_at is not null;

  if not found then
    raise exception 'payment_config_unavailable' using errcode = 'P0001';
  end if;

  select
    count(*)::integer,
    count(*) filter (where p.id is null)::integer,
    count(*) filter (
      where p.id is not null
        and (not p.is_active or p.deleted_at is not null)
    )::integer,
    count(*) filter (
      where p.id is not null
        and p.is_active
        and p.deleted_at is null
        and p.stock_qty < item.quantity
    )::integer,
    coalesce(sum(p.price_cents * item.quantity) filter (
      where p.id is not null
        and p.is_active
        and p.deleted_at is null
        and p.stock_qty >= item.quantity
    ), 0)::bigint,
    jsonb_agg(
      jsonb_build_object(
        'product_id', p.id,
        'sku', p.sku,
        'name', p.name,
        'fitment_notes', p.fitment_notes,
        'unit_price_cents', p.price_cents,
        'quantity', item.quantity,
        'line_total_cents', p.price_cents * item.quantity
      )
      order by p.id
    ) filter (
      where p.id is not null
        and p.is_active
        and p.deleted_at is null
        and p.stock_qty >= item.quantity
    )
  into
    v_item_count,
    v_missing_count,
    v_inactive_count,
    v_short_count,
    v_subtotal,
    v_lines
  from jsonb_to_recordset(p_items) as item(product_id uuid, quantity integer)
  left join public.store_products p
    on p.id = item.product_id
   and p.workshop_id = p_workshop_id;

  if v_item_count <> jsonb_array_length(p_items)
     or v_missing_count > 0
     or v_inactive_count > 0 then
    raise exception 'product_unavailable' using errcode = 'P0001';
  end if;

  if v_short_count > 0 then
    raise exception 'insufficient_stock' using errcode = 'P0001';
  end if;

  if v_lines is null then
    raise exception 'product_unavailable' using errcode = 'P0001';
  end if;

  if v_subtotal <= 0 or v_subtotal > 9007199254740991 then
    raise exception 'invalid_order_total' using errcode = '22003';
  end if;

  v_vat_included := case
    when v_settings.is_vat_registered then
      round(v_subtotal::numeric * 1500 / 11500)::bigint
    else 0
  end;

  insert into public.store_workshop_counters (workshop_id)
  values (p_workshop_id)
  on conflict (workshop_id) do nothing;

  update public.store_workshop_counters
  set last_order_number = last_order_number + 1,
      updated_at = now()
  where workshop_id = p_workshop_id
  returning last_order_number into v_order_number;

  v_workshop_name := coalesce(
    nullif(btrim(v_settings.company_name), ''),
    nullif(btrim(v_settings.site_name), ''),
    v_workshop.name
  );

  insert into public.store_orders (
    id,
    order_number,
    workshop_id,
    customer_name,
    customer_phone,
    customer_email,
    customer_note,
    is_vat_registered,
    vat_number_snapshot,
    vat_rate_bps,
    subtotal_cents,
    vat_included_cents,
    total_cents,
    checkout_idempotency_key,
    checkout_request_hash,
    guest_access_token_hash,
    pickup_workshop_name,
    pickup_address,
    pickup_business_hours,
    pickup_instructions
  )
  values (
    v_order_id,
    'ORD-' || v_order_number::text,
    p_workshop_id,
    btrim(p_customer_name),
    btrim(p_customer_phone),
    lower(btrim(p_customer_email)),
    nullif(btrim(p_customer_note), ''),
    v_settings.is_vat_registered,
    case when v_settings.is_vat_registered then nullif(btrim(v_settings.vat_number), '') else null end,
    v_settings.vat_rate_bps,
    v_subtotal,
    v_vat_included,
    v_subtotal,
    p_idempotency_key,
    p_request_hash,
    p_guest_token_hash,
    v_workshop_name,
    btrim(v_settings.address),
    btrim(v_settings.business_hours),
    btrim(v_settings.store_pickup_instructions)
  )
  returning * into v_order;

  insert into public.store_order_items (
    order_id,
    workshop_id,
    product_id,
    sku_snapshot,
    name_snapshot,
    fitment_snapshot,
    unit_price_cents,
    quantity,
    line_total_cents
  )
  select
    v_order_id,
    p_workshop_id,
    line.product_id,
    line.sku,
    line.name,
    line.fitment_notes,
    line.unit_price_cents,
    line.quantity,
    line.line_total_cents
  from jsonb_to_recordset(v_lines) as line(
    product_id uuid,
    sku text,
    name text,
    fitment_notes text,
    unit_price_cents bigint,
    quantity integer,
    line_total_cents bigint
  )
  order by line.product_id;

  insert into public.store_payment_attempts (
    id,
    workshop_id,
    order_id,
    payment_config_id,
    mode,
    config_version,
    m_payment_id,
    amount_cents,
    expires_at
  )
  values (
    v_attempt_id,
    p_workshop_id,
    v_order_id,
    v_config.id,
    v_config.mode,
    v_config.config_version,
    v_m_payment_id,
    v_subtotal,
    v_expires_at
  );

  insert into public.store_order_events (
    workshop_id, order_id, event_type, to_status, metadata
  )
  values (
    p_workshop_id,
    v_order_id,
    'order_created',
    'pending',
    jsonb_build_object(
      'order_number', v_order.order_number,
      'attempt_id', v_attempt_id,
      'item_count', jsonb_array_length(v_lines)
    )
  );

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order_id,
    'order_number', v_order.order_number,
    'attempt_id', v_attempt_id,
    'payment_config_id', v_config.id,
    'merchant_id', v_config.merchant_id,
    'm_payment_id', v_m_payment_id,
    'amount_cents', v_subtotal,
    'currency', 'ZAR',
    'mode', v_config.mode,
    'payment_expires_at', v_expires_at,
    'guest_token_required', true
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- confirm_store_order_payment
-- The only payment-driven stock decrement path.
-- ---------------------------------------------------------------------------

create or replace function public.confirm_store_order_payment(
  p_workshop_id uuid,
  p_attempt_id uuid,
  p_pf_payment_id text,
  p_payment_status text,
  p_amount_gross_cents bigint,
  p_merchant_id text,
  p_event_fingerprint text,
  p_payload_sha256 text,
  p_sanitized_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.store_orders%rowtype;
  v_attempt public.store_payment_attempts%rowtype;
  v_config public.workshop_payment_configs%rowtype;
  v_event_id uuid;
  v_product record;
  v_new_stock integer;
  v_shortfall boolean := false;
  v_shortfall_notes text := '';
  v_payment_conflict boolean := false;
  v_review_reason text;
begin
  select * into v_attempt
  from public.store_payment_attempts
  where id = p_attempt_id
    and workshop_id = p_workshop_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'outcome', 'rejected', 'reason', 'attempt_not_found');
  end if;

  select * into v_order
  from public.store_orders
  where id = v_attempt.order_id
    and workshop_id = p_workshop_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'outcome', 'rejected', 'reason', 'order_not_found');
  end if;

  insert into public.store_payment_events (
    workshop_id,
    order_id,
    attempt_id,
    pf_payment_id,
    payment_status,
    amount_gross_cents,
    merchant_id,
    event_fingerprint,
    payload_sha256,
    signature_verified,
    source_verified,
    server_confirmed,
    sanitized_payload
  )
  values (
    p_workshop_id,
    v_order.id,
    v_attempt.id,
    p_pf_payment_id,
    p_payment_status,
    p_amount_gross_cents,
    p_merchant_id,
    p_event_fingerprint,
    p_payload_sha256,
    true,
    true,
    true,
    coalesce(p_sanitized_payload, '{}'::jsonb)
  )
  on conflict (event_fingerprint) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return jsonb_build_object(
      'ok', true,
      'outcome', 'duplicate',
      'order_id', v_order.id,
      'reason', 'event_already_processed',
      'needs_admin_attention', v_order.needs_admin_attention
    );
  end if;

  select * into v_config
  from public.workshop_payment_configs
  where id = v_attempt.payment_config_id
    and workshop_id = p_workshop_id;

  if not found
     or v_attempt.mode <> v_config.mode
     or p_merchant_id <> v_config.merchant_id then
    perform public.mark_store_payment_review(
      v_order.id, v_attempt.id, v_event_id, 'merchant_configuration_mismatch'
    );
    return jsonb_build_object('ok', true, 'outcome', 'payment_review_required', 'reason', 'merchant_configuration_mismatch');
  end if;

  if p_payment_status <> 'COMPLETE' then
    update public.store_payment_events
    set processing_outcome = 'rejected',
        error_code = 'payment_not_complete',
        processed_at = now()
    where id = v_event_id;

    update public.store_payment_attempts
    set status = 'failed'
    where id = v_attempt.id;

    return jsonb_build_object('ok', true, 'outcome', 'rejected', 'reason', 'payment_not_complete');
  end if;

  if v_order.payment_status = 'paid' then
    if v_order.gateway_payment_id = p_pf_payment_id
       and v_order.total_cents = p_amount_gross_cents then
      update public.store_payment_events
      set processing_outcome = 'duplicate',
          processed_at = now()
      where id = v_event_id;

      return jsonb_build_object(
        'ok', true,
        'outcome', 'duplicate',
        'order_id', v_order.id,
        'reason', 'order_already_paid'
      );
    end if;

    v_payment_conflict := true;
  end if;

  if exists (
    select 1
    from public.store_orders other_order
    where other_order.gateway_provider = 'payfast'
      and other_order.gateway_payment_id = p_pf_payment_id
      and other_order.id <> v_order.id
  ) then
    v_payment_conflict := true;
  end if;

  if v_payment_conflict then
    perform public.mark_store_payment_review(
      v_order.id,
      v_attempt.id,
      v_event_id,
      'conflicting_gateway_payment_id:' || p_pf_payment_id
    );
    return jsonb_build_object('ok', true, 'outcome', 'payment_review_required', 'reason', 'conflicting_payment');
  end if;

  if v_order.payment_status <> 'pending' then
    perform public.mark_store_payment_review(
      v_order.id,
      v_attempt.id,
      v_event_id,
      'unexpected_order_payment_status:' || v_order.payment_status
    );
    return jsonb_build_object('ok', true, 'outcome', 'payment_review_required', 'reason', 'order_not_payable');
  end if;

  if v_order.cancelled_at is not null then
    perform public.mark_store_payment_review(
      v_order.id,
      v_attempt.id,
      v_event_id,
      'late_payment_after_cancellation'
    );
    return jsonb_build_object('ok', true, 'outcome', 'payment_review_required', 'reason', 'late_payment');
  end if;

  if v_order.total_cents <> p_amount_gross_cents then
    perform public.mark_store_payment_review(
      v_order.id,
      v_attempt.id,
      v_event_id,
      'amount_mismatch:expected=' || v_order.total_cents::text
        || ',received=' || coalesce(p_amount_gross_cents::text, 'null')
    );
    return jsonb_build_object('ok', true, 'outcome', 'payment_review_required', 'reason', 'amount_mismatch');
  end if;

  for v_product in
    select
      p.id,
      p.name,
      p.sku,
      p.stock_qty,
      item.quantity
    from public.store_order_items item
    join public.store_products p
      on p.id = item.product_id
     and p.workshop_id = p_workshop_id
    where item.order_id = v_order.id
      and item.workshop_id = p_workshop_id
    order by p.id
    for update of p
  loop
    v_new_stock := greatest(0, v_product.stock_qty - v_product.quantity);

    if v_product.stock_qty < v_product.quantity then
      v_shortfall := true;
      v_shortfall_notes := concat_ws(
        ' | ',
        v_shortfall_notes,
        format(
          'Oversold %s (SKU %s): ordered %s, available %s',
          v_product.name,
          v_product.sku,
          v_product.quantity,
          v_product.stock_qty
        )
      );
    end if;

    update public.store_products
    set stock_qty = v_new_stock
    where id = v_product.id
      and workshop_id = p_workshop_id;

    insert into public.store_inventory_events (
      workshop_id,
      product_id,
      order_id,
      delta,
      previous_stock_qty,
      new_stock_qty,
      reason
    )
    values (
      p_workshop_id,
      v_product.id,
      v_order.id,
      v_new_stock - v_product.stock_qty,
      v_product.stock_qty,
      v_new_stock,
      'order_paid'
    );
  end loop;

  update public.store_orders
  set payment_status = 'paid',
      gateway_payment_id = p_pf_payment_id,
      gateway_status = p_payment_status,
      paid_at = now(),
      needs_admin_attention = v_shortfall,
      attention_reason = case
        when v_shortfall then left(v_shortfall_notes, 4000)
        else null
      end,
      version = version + 1
  where id = v_order.id;

  update public.store_payment_attempts
  set status = 'completed',
      gateway_payment_id = p_pf_payment_id
  where id = v_attempt.id;

  update public.store_payment_events
  set processing_outcome = 'processed',
      processed_at = now()
  where id = v_event_id;

  insert into public.store_order_events (
    workshop_id, order_id, event_type, to_status, metadata
  )
  values (
    p_workshop_id,
    v_order.id,
    'payment_confirmed',
    'paid',
    jsonb_build_object(
      'pf_payment_id', p_pf_payment_id,
      'amount_gross_cents', p_amount_gross_cents,
      'needs_admin_attention', v_shortfall
    )
  );

  insert into public.store_notification_outbox (
    workshop_id,
    order_id,
    event_type,
    recipient_email,
    dedupe_key,
    next_attempt_at
  )
  values (
    p_workshop_id,
    v_order.id,
    'order_paid',
    v_order.customer_email,
    'order:' || v_order.id::text || ':order_paid',
    now()
  )
  on conflict (dedupe_key) do nothing;

  return jsonb_build_object(
    'ok', true,
    'outcome', 'processed',
    'order_id', v_order.id,
    'needs_admin_attention', v_shortfall
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Fulfilment, cancellation, offline resolution and stock adjustment
-- ---------------------------------------------------------------------------

create or replace function public.transition_store_order_fulfillment(
  p_workshop_id uuid,
  p_order_id uuid,
  p_from text,
  p_to text,
  p_expected_version bigint,
  p_actor_user_id uuid,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.store_orders%rowtype;
begin
  select * into v_order
  from public.store_orders
  where id = p_order_id and workshop_id = p_workshop_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'order_not_found');
  end if;

  if v_order.version <> p_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'version_conflict', 'version', v_order.version);
  end if;

  if v_order.payment_status <> 'paid' or v_order.cancelled_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'order_not_fulfillable');
  end if;

  if v_order.fulfillment_status <> p_from then
    return jsonb_build_object('ok', false, 'reason', 'status_conflict', 'status', v_order.fulfillment_status);
  end if;

  if not (
    (p_from = 'not_ready' and p_to = 'preparing')
    or (p_from = 'preparing' and p_to = 'ready_for_pickup')
    or (p_from = 'ready_for_pickup' and p_to = 'picked_up')
  ) then
    return jsonb_build_object('ok', false, 'reason', 'invalid_transition');
  end if;

  update public.store_orders
  set fulfillment_status = p_to,
      ready_for_pickup_at = case when p_to = 'ready_for_pickup' then now() else ready_for_pickup_at end,
      picked_up_at = case when p_to = 'picked_up' then now() else picked_up_at end,
      version = version + 1
  where id = v_order.id;

  insert into public.store_order_events (
    workshop_id, order_id, event_type, actor_user_id,
    from_status, to_status, note
  )
  values (
    p_workshop_id, v_order.id, 'fulfillment_changed', p_actor_user_id,
    p_from, p_to, nullif(btrim(p_note), '')
  );

  if p_to = 'ready_for_pickup' then
    insert into public.store_notification_outbox (
      workshop_id,
      order_id,
      event_type,
      recipient_email,
      dedupe_key,
      next_attempt_at
    )
    values (
      p_workshop_id,
      v_order.id,
      'order_ready_for_pickup',
      v_order.customer_email,
      'order:' || v_order.id::text || ':order_ready_for_pickup',
      now()
    )
    on conflict (dedupe_key) do nothing;
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', p_to,
    'version', p_expected_version + 1
  );
end;
$$;

create or replace function public.cancel_store_order(
  p_workshop_id uuid,
  p_order_id uuid,
  p_expected_version bigint,
  p_reason text,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.store_orders%rowtype;
begin
  select * into v_order
  from public.store_orders
  where id = p_order_id and workshop_id = p_workshop_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'order_not_found');
  end if;

  if v_order.version <> p_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'version_conflict', 'version', v_order.version);
  end if;

  if v_order.payment_status <> 'pending'
     or v_order.cancelled_at is not null
     or v_order.fulfillment_status <> 'not_ready' then
    return jsonb_build_object('ok', false, 'reason', 'order_not_cancellable');
  end if;

  if nullif(btrim(p_reason), '') is null then
    return jsonb_build_object('ok', false, 'reason', 'cancellation_reason_required');
  end if;

  update public.store_orders
  set cancelled_at = now(),
      cancellation_reason = btrim(p_reason),
      version = version + 1
  where id = v_order.id;

  update public.store_payment_attempts
  set status = 'abandoned'
  where order_id = v_order.id
    and workshop_id = p_workshop_id
    and status in ('pending', 'initiated');

  insert into public.store_order_events (
    workshop_id, order_id, event_type, actor_user_id, note
  )
  values (
    p_workshop_id, v_order.id, 'order_cancelled', p_actor_user_id, btrim(p_reason)
  );

  return jsonb_build_object(
    'ok', true,
    'cancelled_at', now(),
    'version', p_expected_version + 1
  );
end;
$$;

create or replace function public.resolve_store_order_offline(
  p_workshop_id uuid,
  p_order_id uuid,
  p_expected_version bigint,
  p_resolution_status text,
  p_offline_refund_cents bigint,
  p_note text,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.store_orders%rowtype;
begin
  select * into v_order
  from public.store_orders
  where id = p_order_id and workshop_id = p_workshop_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'order_not_found');
  end if;

  if v_order.version <> p_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'version_conflict', 'version', v_order.version);
  end if;

  if v_order.payment_status <> 'paid' then
    return jsonb_build_object('ok', false, 'reason', 'order_not_resolvable');
  end if;

  if p_resolution_status not in ('resolved_offline', 'refunded_offline') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_resolution_status');
  end if;

  if p_offline_refund_cents < 0
     or p_offline_refund_cents > v_order.total_cents then
    return jsonb_build_object('ok', false, 'reason', 'invalid_refund_amount');
  end if;

  if nullif(btrim(p_note), '') is null then
    return jsonb_build_object('ok', false, 'reason', 'resolution_note_required');
  end if;

  update public.store_orders
  set resolution_status = p_resolution_status,
      offline_refund_cents = p_offline_refund_cents,
      admin_notes = left(
        concat_ws(E'\n', nullif(admin_notes, ''), btrim(p_note)),
        5000
      ),
      needs_admin_attention = false,
      attention_reason = null,
      version = version + 1
  where id = v_order.id;

  insert into public.store_order_events (
    workshop_id, order_id, event_type, actor_user_id,
    from_status, to_status, note, metadata
  )
  values (
    p_workshop_id,
    v_order.id,
    'resolution_changed',
    p_actor_user_id,
    v_order.resolution_status,
    p_resolution_status,
    btrim(p_note),
    jsonb_build_object('offline_refund_cents', p_offline_refund_cents)
  );

  return jsonb_build_object(
    'ok', true,
    'resolution_status', p_resolution_status,
    'version', p_expected_version + 1
  );
end;
$$;

create or replace function public.adjust_store_product_stock(
  p_workshop_id uuid,
  p_product_id uuid,
  p_delta integer,
  p_reason text,
  p_expected_stock_qty integer,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_product public.store_products%rowtype;
  v_new_stock integer;
begin
  if p_delta = 0 then
    return jsonb_build_object('ok', false, 'reason', 'zero_adjustment');
  end if;

  select * into v_product
  from public.store_products
  where id = p_product_id
    and workshop_id = p_workshop_id
    and deleted_at is null
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'product_not_found');
  end if;

  if p_expected_stock_qty is not null
     and v_product.stock_qty <> p_expected_stock_qty then
    return jsonb_build_object(
      'ok', false,
      'reason', 'stock_conflict',
      'stock_qty', v_product.stock_qty
    );
  end if;

  v_new_stock := v_product.stock_qty + p_delta;
  if v_new_stock < 0 then
    return jsonb_build_object('ok', false, 'reason', 'insufficient_stock');
  end if;

  if nullif(btrim(p_reason), '') is null then
    return jsonb_build_object('ok', false, 'reason', 'adjustment_reason_required');
  end if;

  update public.store_products
  set stock_qty = v_new_stock,
      updated_by = p_actor_user_id
  where id = v_product.id;

  insert into public.store_inventory_events (
    workshop_id,
    product_id,
    delta,
    previous_stock_qty,
    new_stock_qty,
    reason,
    actor_user_id
  )
  values (
    p_workshop_id,
    v_product.id,
    p_delta,
    v_product.stock_qty,
    v_new_stock,
    btrim(p_reason),
    p_actor_user_id
  );

  return jsonb_build_object(
    'ok', true,
    'stock_qty', v_new_stock
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC execution grants
-- ---------------------------------------------------------------------------

do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'create_store_checkout',
        'confirm_store_order_payment',
        'mark_store_payment_review',
        'transition_store_order_fulfillment',
        'cancel_store_order',
        'resolve_store_order_offline',
        'adjust_store_product_stock'
      )
  loop
    execute format('revoke all on function %s from public', fn.signature);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', fn.signature);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on function %s from authenticated', fn.signature);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', fn.signature);
    end if;
  end loop;
end
$$;

revoke all on function public.v2_store_set_updated_at() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.v2_store_set_updated_at() to service_role;
  end if;
end
$$;

commit;
