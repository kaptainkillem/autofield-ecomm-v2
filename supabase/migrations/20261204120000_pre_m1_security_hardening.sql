-- V2 M1 pre-store security hardening
-- Assumes the V1 public schema has already been established.
-- Forward-only. Do not include data migrations or destructive tenant backfills.

begin;

do $$
begin
  if to_regclass('public.profiles') is null
     or to_regclass('public.business_settings') is null
     or to_regclass('public.workshops') is null
     or to_regclass('auth.users') is null then
    raise exception 'V1 baseline schema is required before M1 security hardening';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 1. Force safe signup identity. Never trust auth signup metadata for role or
--    workshop assignment. Server-side onboarding assigns clients to a workshop.
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.profiles (id, full_name, role, workshop_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    'client',
    null
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Protect role and workshop assignments from client-side profile writes.
--    Service-role/server operations remain able to assign staff/workshops.
-- ---------------------------------------------------------------------------

create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_is_service_context boolean;
begin
  v_is_service_context :=
    current_user in ('postgres', 'supabase_admin', 'service_role')
    or coalesce(auth.role(), '') = 'service_role';

  if v_is_service_context then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role := 'client';
    new.workshop_id := null;
    return new;
  end if;

  if new.role is distinct from old.role then
    raise exception 'Profile role can only be changed by server-side administration'
      using errcode = '42501';
  end if;

  if new.workshop_id is distinct from old.workshop_id then
    raise exception 'Profile workshop can only be changed by server-side administration'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_privileged_fields on public.profiles;
create trigger protect_profile_privileged_fields
before insert or update on public.profiles
for each row execute function public.protect_profile_privileged_fields();

drop policy if exists "Profiles insert own" on public.profiles;

drop policy if exists "Profiles update own or admin" on public.profiles;
drop policy if exists "Profiles update own" on public.profiles;
create policy "Profiles update own"
on public.profiles
for update
using (auth.uid() = id)
with check (auth.uid() = id);

-- Keep explicit self-read/delete behaviour. Role/workshop changes are guarded by
-- the trigger above; service-role administration bypasses RLS separately.

-- ---------------------------------------------------------------------------
-- 3. Remove banking fields from the anonymous/authenticated public view.
--    Legitimate private reads must use lib/server/business-settings.ts.
-- ---------------------------------------------------------------------------

drop view if exists public.public_business_settings restrict;

create view public.public_business_settings
with (security_invoker = false)
as
select
  workshop_id,
  primary_color,
  accent_color,
  favicon_url,
  notification_email,
  notification_push,
  notification_whatsapp,
  whatsapp_auto_reply,
  whatsapp_business_only,
  email_display_name,
  email_reply_to,
  smtp_note,
  site_name,
  phone,
  whatsapp_number,
  city,
  region,
  country,
  currency,
  hero_title,
  hero_description,
  hero_image_url,
  contact_email,
  document_footer,
  business_hours,
  social_links,
  years_experience,
  specializations,
  service_radius,
  business_type,
  experience_tagline,
  service_tagline,
  response_time,
  nav_links,
  footer_show_social,
  footer_show_email,
  footer_show_company_reg,
  og_image_url,
  font_family,
  home_page_content,
  company_name,
  logo_url,
  address,
  vat_number,
  registration_number,
  terms_conditions,
  hourly_rate,
  callout_fee,
  diagnostic_fee,
  default_deposit_percent,
  primary_text_color,
  secondary_text_color,
  heading_color,
  subtext_color,
  hero_bg_color,
  hero_text_color,
  created_at,
  updated_at
from public.business_settings;

revoke all on public.business_settings from anon, authenticated;
revoke all on public.public_business_settings from anon, authenticated;
grant select on public.public_business_settings to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Harden existing SECURITY DEFINER functions and grants.
--    pg_catalog is searched before public to prevent object shadowing.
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
      and p.prosecdef
  loop
    execute format(
      'alter function %s set search_path = pg_catalog, public',
      fn.signature
    );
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

-- RLS helper functions are SECURITY INVOKER and must remain callable by the
-- roles that evaluate table policies.
revoke all on function public.current_workshop_id() from public;
revoke all on function public.current_user_role() from public;
revoke all on function public.is_super_admin() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.current_workshop_id() to anon;
    grant execute on function public.current_user_role() to anon;
    grant execute on function public.is_super_admin() to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.current_workshop_id() to authenticated;
    grant execute on function public.current_user_role() to authenticated;
    grant execute on function public.is_super_admin() to authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.current_workshop_id() to service_role;
    grant execute on function public.current_user_role() to service_role;
    grant execute on function public.is_super_admin() to service_role;
  end if;
end
$$;

-- Server-side notification/utility helpers are not browser-callable.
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
        'get_admin_ids',
        'notify_admins',
        'notify_user',
        'cleanup_old_notifications'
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

revoke all on function public.is_admin() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.is_admin() to authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.is_admin() to service_role;
  end if;
end
$$;

commit;
