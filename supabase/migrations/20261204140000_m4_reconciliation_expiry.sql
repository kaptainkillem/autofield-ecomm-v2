-- V2 M4: payment reconciliation, expiry sweep and recovery audit.

begin;

do $$
begin
  if to_regclass('public.store_orders') is null
     or to_regclass('public.store_payment_attempts') is null
     or to_regclass('public.store_payment_events') is null then
    raise exception 'M1 store schema is required before the M4 migration';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Order event vocabulary
-- ---------------------------------------------------------------------------

do $$
declare
  existing_constraint record;
begin
  for existing_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.store_order_events'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%event_type%'
  loop
    execute format(
      'alter table public.store_order_events drop constraint %I',
      existing_constraint.conname
    );
  end loop;
end
$$;

alter table public.store_order_events
  add constraint store_order_events_event_type_check
  check (event_type in (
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
    'notification_retry_requested'
  ));

create index if not exists idx_store_payment_attempts_expiry
  on public.store_payment_attempts(expires_at)
  where status in ('pending', 'initiated');

-- ---------------------------------------------------------------------------
-- Expiry / stale-pending sweep
-- ---------------------------------------------------------------------------

create or replace function public.sweep_store_payment_expiry(
  p_stale_minutes integer default 60
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_expired_attempts integer := 0;
  v_flagged_orders integer := 0;
begin
  if p_stale_minutes < 1 or p_stale_minutes > 10080 then
    raise exception 'invalid_stale_pending_window' using errcode = '22023';
  end if;

  with expired as (
    update public.store_payment_attempts
    set status = 'abandoned'
    where status in ('pending', 'initiated')
      and expires_at < now()
    returning id
  )
  select count(*)::integer into v_expired_attempts
  from expired;

  with stale as (
    update public.store_orders o
    set needs_admin_attention = true,
        attention_reason = case
          when exists (
            select 1
            from public.store_payment_attempts a
            where a.order_id = o.id
              and a.workshop_id = o.workshop_id
              and a.status = 'abandoned'
          ) then 'stale_pending_payment:attempt_expired'
          else 'stale_pending_payment:no_completed_itn'
        end,
        version = o.version + 1
    where o.order_kind = 'store'
      and o.payment_status = 'pending'
      and o.cancelled_at is null
      and o.created_at < now() - make_interval(mins => p_stale_minutes)
      and not exists (
        select 1
        from public.store_payment_events e
        where e.order_id = o.id
          and e.workshop_id = o.workshop_id
          and e.payment_status = 'COMPLETE'
          and e.processing_outcome in ('processed', 'duplicate')
      )
      and (
        o.needs_admin_attention = false
        or o.attention_reason is null
        or o.attention_reason not like 'stale_pending_payment:%'
      )
    returning o.id, o.workshop_id, o.attention_reason
  ),
  audit as (
    insert into public.store_order_events (
      workshop_id, order_id, event_type, note, metadata
    )
    select
      stale.workshop_id,
      stale.id,
      'payment_expiry_flagged',
      stale.attention_reason,
      jsonb_build_object(
        'stale_minutes', p_stale_minutes,
        'expired_attempts', v_expired_attempts
      )
    from stale
    returning 1
  )
  select count(*)::integer into v_flagged_orders
  from stale;

  return jsonb_build_object(
    'ok', true,
    'expired_attempts', v_expired_attempts,
    'flagged_orders', v_flagged_orders
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Scoped outbox claiming (M3 overload replaced with optional target filters)
-- ---------------------------------------------------------------------------

drop function if exists public.claim_store_notification_outbox(integer, integer, integer, uuid, uuid);
drop function if exists public.claim_store_notification_outbox(integer, integer, integer);

create or replace function public.claim_store_notification_outbox(
  p_limit integer default 10,
  p_max_attempts integer default 5,
  p_stale_minutes integer default 5,
  p_workshop_id uuid default null,
  p_order_id uuid default null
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
      and (p_workshop_id is null or n.workshop_id = p_workshop_id)
      and (p_order_id is null or n.order_id = p_order_id)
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

-- ---------------------------------------------------------------------------
-- Admin reconciliation
-- ---------------------------------------------------------------------------

create or replace function public.reconcile_store_order_payment(
  p_workshop_id uuid,
  p_order_id uuid,
  p_action text,
  p_payment_event_id uuid,
  p_expected_version bigint,
  p_actor_user_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.store_orders%rowtype;
  v_attempt public.store_payment_attempts%rowtype;
  v_event public.store_payment_events%rowtype;
  v_config public.workshop_payment_configs%rowtype;
  v_product record;
  v_new_stock integer;
  v_shortfall boolean := false;
  v_shortfall_notes text := '';
  v_new_version bigint;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if p_action not in ('reprocess_verified_event', 'acknowledge_review') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_reconciliation_action');
  end if;
  if p_expected_version is null or p_expected_version < 1 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_expected_version');
  end if;
  if p_actor_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'actor_user_required');
  end if;
  if v_reason is null or length(v_reason) < 3 then
    return jsonb_build_object('ok', false, 'reason', 'reconciliation_reason_required');
  end if;

  select * into v_order
  from public.store_orders
  where id = p_order_id
    and workshop_id = p_workshop_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'order_not_found');
  end if;

  if v_order.version <> p_expected_version then
    return jsonb_build_object(
      'ok', false,
      'reason', 'version_conflict',
      'version', v_order.version
    );
  end if;

  if v_order.order_kind <> 'store' then
    return jsonb_build_object('ok', false, 'reason', 'unsupported_order_kind');
  end if;

  if p_action = 'acknowledge_review' then
    if v_order.payment_status <> 'payment_review_required'
       and v_order.needs_admin_attention = false then
      return jsonb_build_object('ok', false, 'reason', 'review_not_required');
    end if;

    v_new_version := v_order.version + 1;

    update public.store_orders
    set needs_admin_attention = false,
        attention_reason = null,
        version = v_new_version
    where id = v_order.id;

    insert into public.store_order_events (
      workshop_id,
      order_id,
      event_type,
      actor_user_id,
      from_status,
      to_status,
      note,
      metadata
    )
    values (
      v_order.workshop_id,
      v_order.id,
      'payment_review_acknowledged',
      p_actor_user_id,
      v_order.payment_status,
      v_order.payment_status,
      v_reason,
      jsonb_build_object('action', p_action)
    );

    return jsonb_build_object(
      'ok', true,
      'outcome', 'review_acknowledged',
      'order_id', v_order.id,
      'version', v_new_version,
      'payment_status', v_order.payment_status,
      'needs_admin_attention', false
    );
  end if;

  if p_payment_event_id is null then
    return jsonb_build_object('ok', false, 'reason', 'payment_event_required');
  end if;

  if v_order.cancelled_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'order_cancelled');
  end if;

  if v_order.payment_status = 'paid' then
    return jsonb_build_object('ok', false, 'reason', 'order_already_paid');
  end if;

  if v_order.payment_status not in ('pending', 'payment_review_required') then
    return jsonb_build_object('ok', false, 'reason', 'order_not_reconcilable');
  end if;

  select * into v_event
  from public.store_payment_events
  where id = p_payment_event_id
    and order_id = v_order.id
    and workshop_id = v_order.workshop_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'payment_event_not_found');
  end if;

  select * into v_attempt
  from public.store_payment_attempts
  where id = v_event.attempt_id
    and order_id = v_order.id
    and workshop_id = v_order.workshop_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'payment_attempt_not_found');
  end if;

  select * into v_config
  from public.workshop_payment_configs
  where id = v_attempt.payment_config_id
    and workshop_id = v_order.workshop_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'payment_config_not_found');
  end if;

  if v_event.signature_verified = false
     or v_event.source_verified = false
     or v_event.server_confirmed = false then
    return jsonb_build_object('ok', false, 'reason', 'verification_evidence_missing');
  end if;

  if nullif(btrim(v_event.pf_payment_id), '') is null then
    return jsonb_build_object('ok', false, 'reason', 'gateway_payment_id_missing');
  end if;

  if v_event.payment_status <> 'COMPLETE' then
    return jsonb_build_object('ok', false, 'reason', 'payment_not_complete');
  end if;

  if v_event.amount_gross_cents is distinct from v_order.total_cents then
    return jsonb_build_object('ok', false, 'reason', 'amount_mismatch');
  end if;

  if v_event.merchant_id is distinct from v_config.merchant_id then
    return jsonb_build_object('ok', false, 'reason', 'merchant_mismatch');
  end if;

  if v_attempt.mode <> v_config.mode
     or v_attempt.config_version <> v_config.config_version then
    return jsonb_build_object('ok', false, 'reason', 'payment_config_version_mismatch');
  end if;

  if v_attempt.amount_cents <> v_order.total_cents then
    return jsonb_build_object('ok', false, 'reason', 'attempt_amount_mismatch');
  end if;

  if v_attempt.expires_at < now() then
    return jsonb_build_object('ok', false, 'reason', 'attempt_expired');
  end if;

  if v_attempt.status in ('abandoned', 'failed') then
    return jsonb_build_object('ok', false, 'reason', 'attempt_not_payable');
  end if;

  if v_order.gateway_payment_id is not null
     and v_order.gateway_payment_id <> v_event.pf_payment_id then
    return jsonb_build_object('ok', false, 'reason', 'conflicting_payment');
  end if;

  if exists (
    select 1
    from public.store_orders other_order
    where other_order.gateway_provider = 'payfast'
      and other_order.gateway_payment_id = v_event.pf_payment_id
      and other_order.id <> v_order.id
  ) then
    return jsonb_build_object('ok', false, 'reason', 'conflicting_payment');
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
      'order_reconciled'
    );
  end loop;

  v_new_version := v_order.version + 1;

  update public.store_orders
  set payment_status = 'paid',
      gateway_payment_id = v_event.pf_payment_id,
      gateway_status = v_event.payment_status,
      paid_at = now(),
      needs_admin_attention = v_shortfall,
      attention_reason = case
        when v_shortfall then left(v_shortfall_notes, 4000)
        else null
      end,
      version = v_new_version
  where id = v_order.id;

  update public.store_payment_attempts
  set status = 'completed',
      gateway_payment_id = v_event.pf_payment_id
  where id = v_attempt.id;

  update public.store_payment_events
  set processing_outcome = 'processed',
      error_code = null,
      processed_at = now()
  where id = v_event.id;

  insert into public.store_order_events (
    workshop_id,
    order_id,
    event_type,
    actor_user_id,
    from_status,
    to_status,
    note,
    metadata
  )
  values (
    v_order.workshop_id,
    v_order.id,
    'payment_reconciled',
    p_actor_user_id,
    v_order.payment_status,
    'paid',
    v_reason,
    jsonb_build_object(
      'action', p_action,
      'payment_event_id', v_event.id,
      'pf_payment_id', v_event.pf_payment_id,
      'amount_gross_cents', v_event.amount_gross_cents,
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
    'version', v_new_version,
    'needs_admin_attention', v_shortfall
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Confirmation guard: expired or non-payable attempts never touch stock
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

  -- A gateway notification can arrive after the checkout window closed. It is
  -- still persisted above, but must never mutate stock outside the payable
  -- window. Manual reconciliation is required.
  if v_attempt.expires_at < now() then
    perform public.mark_store_payment_review(
      v_order.id,
      v_attempt.id,
      v_event_id,
      'late_payment_after_attempt_expiry'
    );
    return jsonb_build_object('ok', true, 'outcome', 'payment_review_required', 'reason', 'attempt_expired');
  end if;

  if v_attempt.status in ('abandoned', 'failed', 'review') then
    perform public.mark_store_payment_review(
      v_order.id,
      v_attempt.id,
      v_event_id,
      'payment_attempt_not_payable:' || v_attempt.status
    );
    return jsonb_build_object('ok', true, 'outcome', 'payment_review_required', 'reason', 'attempt_not_payable');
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
-- Permissions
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
        'sweep_store_payment_expiry',
        'reconcile_store_order_payment',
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
