-- V2 M3: verification checkout, ITN isolation and resilient outbox.

begin;

do $$
begin
  if to_regclass('public.store_orders') is null then
    raise exception 'M1 store schema is required before the M3 migration';
  end if;
end
$$;

alter table public.store_orders
  add column if not exists order_kind text not null default 'store';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'store_orders_order_kind_check'
      and conrelid = 'public.store_orders'::regclass
  ) then
    alter table public.store_orders
      add constraint store_orders_order_kind_check
      check (order_kind in ('store', 'gateway_verification'));
  end if;
end
$$;

create index if not exists idx_store_orders_workshop_kind
  on public.store_orders(workshop_id, order_kind, created_at desc);

-- ---------------------------------------------------------------------------
-- Admin gateway verification checkout
-- ---------------------------------------------------------------------------

create or replace function public.create_payment_verification_checkout(
  p_workshop_id uuid,
  p_mode text,
  p_amount_cents integer,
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
  v_attempt public.store_payment_attempts%rowtype;
  v_order_id uuid := gen_random_uuid();
  v_attempt_id uuid := gen_random_uuid();
  v_order_number bigint;
  v_order public.store_orders%rowtype;
  v_m_payment_id text := gen_random_uuid()::text;
  v_expires_at timestamptz := now() + interval '30 minutes';
  v_vat_included bigint;
  v_workshop_name text;
begin
  if p_mode not in ('sandbox', 'live') then
    raise exception 'invalid_payment_mode' using errcode = '22023';
  end if;
  if p_amount_cents < 500 or p_amount_cents > 1000 then
    raise exception 'invalid_verification_amount' using errcode = '22023';
  end if;
  if p_guest_token_hash is null or octet_length(p_guest_token_hash) <> 32 then
    raise exception 'invalid_guest_token_hash' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_workshop_id::text || ':verification:' || p_idempotency_key, 0)
  );

  select * into v_existing
  from public.store_orders
  where workshop_id = p_workshop_id
    and checkout_idempotency_key = p_idempotency_key;

  if found then
    if v_existing.order_kind <> 'gateway_verification'
       or v_existing.checkout_request_hash <> p_request_hash then
      return jsonb_build_object('ok', false, 'reason', 'idempotency_conflict');
    end if;

    if v_existing.payment_status <> 'pending' then
      return jsonb_build_object('ok', false, 'reason', 'order_not_pending');
    end if;

    select * into v_attempt
    from public.store_payment_attempts
    where order_id = v_existing.id
      and workshop_id = p_workshop_id
      and status in ('pending', 'initiated')
    order by created_at desc
    limit 1;

    if not found then
      return jsonb_build_object('ok', false, 'reason', 'checkout_attempt_not_available');
    end if;

    update public.store_orders
    set guest_access_token_hash = p_guest_token_hash
    where id = v_existing.id;

    return jsonb_build_object(
      'ok', true,
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'attempt_id', v_attempt.id,
      'payment_config_id', v_attempt.payment_config_id,
      'merchant_id', (
        select merchant_id from public.workshop_payment_configs
        where id = v_attempt.payment_config_id
      ),
      'm_payment_id', v_attempt.m_payment_id,
      'amount_cents', v_attempt.amount_cents,
      'currency', v_existing.currency,
      'mode', v_attempt.mode,
      'payment_expires_at', v_attempt.expires_at
    );
  end if;

  select * into v_workshop
  from public.workshops
  where id = p_workshop_id and status = 'active';
  if not found then
    raise exception 'store_unavailable' using errcode = 'P0001';
  end if;

  select * into v_settings
  from public.business_settings
  where workshop_id = p_workshop_id;
  if not found then
    raise exception 'store_settings_missing' using errcode = 'P0001';
  end if;

  select * into v_config
  from public.workshop_payment_configs
  where workshop_id = p_workshop_id
    and provider = 'payfast'
    and mode = p_mode;

  if not found then
    raise exception 'payment_config_unavailable' using errcode = 'P0001';
  end if;
  if v_config.verified_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'config_already_verified');
  end if;

  v_vat_included := case
    when v_settings.is_vat_registered then
      round(p_amount_cents::numeric * 1500 / 11500)::bigint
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
    order_kind,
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
    'VER-' || v_order_number::text,
    p_workshop_id,
    'gateway_verification',
    'Gateway verification',
    '0000000000',
    'gateway-verification@autofield.invalid',
    'Automated merchant configuration verification',
    v_settings.is_vat_registered,
    case when v_settings.is_vat_registered then nullif(btrim(v_settings.vat_number), '') else null end,
    case when v_settings.is_vat_registered then 1500 else 0 end,
    p_amount_cents,
    v_vat_included,
    p_amount_cents,
    p_idempotency_key,
    p_request_hash,
    p_guest_token_hash,
    v_workshop_name,
    coalesce(nullif(btrim(v_settings.address), ''), 'Workshop pickup'),
    coalesce(nullif(btrim(v_settings.business_hours), ''), 'Contact the workshop'),
    coalesce(
      nullif(btrim(v_settings.store_pickup_instructions), ''),
      'Gateway verification order - no pickup required'
    )
  )
  returning * into v_order;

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
    p_amount_cents,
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
      'order_kind', 'gateway_verification',
      'attempt_id', v_attempt_id,
      'amount_cents', p_amount_cents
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
    'amount_cents', p_amount_cents,
    'currency', 'ZAR',
    'mode', v_config.mode,
    'payment_expires_at', v_expires_at
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Confirmation function update: verification orders never touch stock/outbox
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
      and v_order.order_kind = 'store'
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

  if v_order.order_kind = 'store' then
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
  end if;

  return jsonb_build_object(
    'ok', true,
    'outcome', 'processed',
    'order_id', v_order.id,
    'needs_admin_attention', v_shortfall
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Outbox claim with stale-lock recovery and max attempts
-- ---------------------------------------------------------------------------

create or replace function public.claim_store_notification_outbox(
  p_limit integer default 10,
  p_max_attempts integer default 5,
  p_stale_minutes integer default 5
)
returns setof public.store_notification_outbox
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_limit < 1 or p_limit > 100 then
    raise exception 'invalid_outbox_claim_limit' using errcode = '22023';
  end if;
  if p_max_attempts < 1 or p_max_attempts > 20 then
    raise exception 'invalid_outbox_max_attempts' using errcode = '22023';
  end if;
  if p_stale_minutes < 1 or p_stale_minutes > 60 then
    raise exception 'invalid_outbox_stale_window' using errcode = '22023';
  end if;

  return query
  with candidates as (
    select n.id
    from public.store_notification_outbox n
    where n.attempt_count < p_max_attempts
      and (
        (n.status = 'pending' and (n.next_attempt_at is null or n.next_attempt_at <= now()))
        or
        (n.status = 'sending' and n.updated_at < now() - make_interval(mins => p_stale_minutes))
      )
    order by n.created_at asc
    for update skip locked
    limit p_limit
  )
  update public.store_notification_outbox n
  set status = 'sending',
      attempt_count = n.attempt_count + 1,
      updated_at = now(),
      last_error = null
  from candidates c
  where n.id = c.id
  returning n.*;
end;
$$;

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
        'create_payment_verification_checkout',
        'claim_store_notification_outbox'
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

commit;
