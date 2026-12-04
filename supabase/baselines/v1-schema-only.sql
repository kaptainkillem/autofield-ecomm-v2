-- V1 baseline generated from the existing Supabase project catalog.
-- SCHEMA ONLY: no application rows, auth users, or storage objects.
-- Generated for bootstrapping blank dev/staging databases.
-- Do not place this file in supabase/migrations/.

begin;

set check_function_bodies = false;
create schema if not exists public;
grant usage on schema public to anon, authenticated, service_role;

create table "public"."analytics" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "month" integer not null,
  "year" integer not null,
  "total_revenue" numeric,
  "total_jobs" integer,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "workshop_id" uuid not null
);

create table "public"."appointments" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "quote_id" uuid,
  "service_type" text not null,
  "scheduled_date" date not null,
  "scheduled_time" text,
  "status" text default 'pending'::text not null,
  "notes" text,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "duration_minutes" integer default 60 not null,
  "proposed_date" date,
  "proposed_time" text,
  "proposed_notes" text,
  "customer_name" text,
  "workshop_id" uuid not null
);

create table "public"."blocked_slots" (
  "id" uuid default uuid_generate_v4() not null,
  "mechanic_id" uuid,
  "start_datetime" timestamp with time zone not null,
  "end_datetime" timestamp with time zone not null,
  "reason" text,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "workshop_id" uuid not null
);

create table "public"."business_settings" (
  "primary_color" text default '#3B82F6'::text not null,
  "accent_color" text default '#10B981'::text not null,
  "favicon_url" text,
  "email_display_name" text default 'Autofield Technics'::text,
  "email_reply_to" text default 'info@autofieldstechnics.co.za'::text,
  "whatsapp_auto_reply" text,
  "whatsapp_business_only" boolean default false not null,
  "notification_email" boolean default true not null,
  "notification_push" boolean default true not null,
  "notification_whatsapp" boolean default false not null,
  "smtp_note" text default 'SMTP configuration is managed via Environment Variables.'::text,
  "updated_at" timestamp with time zone default now(),
  "site_name" text default 'Autofields Technics'::text,
  "phone" text default '+27784802796'::text,
  "city" text default 'Johannesburg'::text,
  "hero_title" text default 'Professional Mechanical Care, Wherever You Are'::text,
  "hero_description" text default 'From emergency roadside assistance to expert workshop repairs in {city}.'::text,
  "contact_email" text default 'info@autofieldstechnics.co.za'::text,
  "document_footer" text,
  "created_at" timestamp with time zone default now(),
  "workshop_id" uuid not null,
  "company_name" text,
  "logo_url" text,
  "address" text,
  "vat_number" text,
  "registration_number" text,
  "bank_name" text,
  "account_holder" text,
  "account_number" text,
  "branch_code" text,
  "terms_conditions" text,
  "hourly_rate" numeric(10,2),
  "callout_fee" numeric(10,2),
  "diagnostic_fee" numeric(10,2),
  "default_deposit_percent" numeric(5,2),
  "whatsapp_number" text,
  "business_hours" text,
  "social_links" jsonb default '[]'::jsonb,
  "years_experience" text,
  "specializations" text[] default '{}'::text[],
  "region" text,
  "country" text default 'ZA'::text,
  "currency" text default 'ZAR'::text,
  "service_radius" text default '50km'::text,
  "business_type" text default 'mobile and workshop-based'::text,
  "experience_tagline" text,
  "service_tagline" text default 'Mobile + Workshop Service'::text,
  "response_time" text default '30 minutes'::text,
  "nav_links" jsonb default '[]'::jsonb,
  "footer_show_social" boolean default true,
  "footer_show_email" boolean default true,
  "footer_show_company_reg" boolean default true,
  "hero_image_url" text,
  "og_image_url" text,
  "home_page_content" jsonb,
  "font_family" text default 'Inter'::text,
  "email_provider" text default 'resend'::text,
  "email_from" text,
  "admin_notification_email" text,
  "smtp_host" text,
  "smtp_port" integer,
  "smtp_username" text,
  "smtp_password" text,
  "smtp_secure" boolean default true,
  "primary_text_color" text default '#111827'::text,
  "secondary_text_color" text default '#595959'::text,
  "heading_color" text default '#111827'::text,
  "subtext_color" text default '#595959'::text,
  "hero_bg_color" text default '#E8E8E8'::text,
  "hero_text_color" text default '#111827'::text
);

create table "public"."categories" (
  "id" uuid default gen_random_uuid() not null,
  "name" character varying not null,
  "slug" character varying not null,
  "icon_name" character varying default 'Wrench'::character varying not null,
  "display_order" integer default 0,
  "created_at" timestamp with time zone default now(),
  "workshop_id" uuid not null
);

create table "public"."email_logs" (
  "id" uuid default gen_random_uuid() not null,
  "workshop_id" uuid,
  "template_key" text not null,
  "to_email" text not null,
  "from_display" text,
  "subject" text not null,
  "status" text default 'sent'::text not null,
  "error_message" text,
  "metadata" jsonb,
  "created_at" timestamp with time zone default now()
);

create table "public"."email_templates" (
  "id" uuid default gen_random_uuid() not null,
  "workshop_id" uuid,
  "template_key" text not null,
  "subject" text not null,
  "html_body" text not null,
  "text_body" text,
  "is_default" boolean default false,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);

create table "public"."expenses" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "amount" numeric not null,
  "category" text not null,
  "description" text,
  "expense_date" date default CURRENT_DATE not null,
  "created_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "updated_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "deleted_at" timestamp with time zone,
  "workshop_id" uuid not null
);

create table "public"."faqs" (
  "id" uuid default gen_random_uuid() not null,
  "question" text not null,
  "answer" text not null,
  "category" text default 'general'::text,
  "display_order" integer default 0,
  "is_active" boolean default true not null,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "workshop_id" uuid
);

create table "public"."invoices" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "quote_id" uuid,
  "invoice_number" character varying,
  "customer_name" character varying not null,
  "customer_email" character varying,
  "customer_phone" character varying,
  "vehicle_year" integer,
  "vehicle_make" character varying,
  "vehicle_model" character varying,
  "service_type" character varying,
  "description" text,
  "line_items" jsonb default '[]'::jsonb not null,
  "discount_percent" numeric default 0 not null,
  "subtotal" numeric default 0 not null,
  "total" numeric default 0 not null,
  "payment_method" character varying,
  "status" character varying default 'draft'::character varying,
  "notes" text,
  "created_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "updated_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "deleted_at" timestamp with time zone,
  "workshop_id" uuid not null
);

create table "public"."leads" (
  "id" uuid default gen_random_uuid() not null,
  "name" text,
  "phone" text,
  "vehicle_details" text,
  "notes" text,
  "created_at" timestamp with time zone default now(),
  "email" text,
  "status" character varying default 'pending'::character varying,
  "workshop_id" uuid not null
);

create table "public"."notifications" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "type" text not null,
  "reference_id" uuid,
  "title" text not null,
  "message" text,
  "is_read" boolean default false not null,
  "created_at" timestamp with time zone default now(),
  "workshop_id" uuid not null
);

create table "public"."profiles" (
  "id" uuid not null,
  "full_name" text,
  "phone" text,
  "role" text default 'client'::text not null,
  "onboarding_completed" boolean default false not null,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "whatsapp_number" text,
  "alternate_phone" text,
  "physical_address" text,
  "prefers_whatsapp" boolean default true,
  "service_reminders_opt_in" boolean default true,
  "client_status" text default 'active'::text,
  "internal_notes" text,
  "notification_quotes_whatsapp" boolean default true,
  "notification_appointments_email" boolean default true,
  "notification_marketing" boolean default false,
  "workshop_id" uuid
);

create table "public"."quotes" (
  "id" uuid default uuid_generate_v4() not null,
  "user_id" uuid,
  "customer_name" character varying(255) not null,
  "customer_email" character varying(255),
  "customer_phone" character varying(20) not null,
  "vehicle_year" integer,
  "vehicle_make" character varying(100),
  "vehicle_model" character varying(100),
  "service_type" character varying(255),
  "description" text not null,
  "estimated_quote" numeric(10,2),
  "status" character varying(50) default 'pending'::character varying,
  "notes" text,
  "whatsapp_sent_at" timestamp with time zone,
  "whatsapp_message_id" character varying(255),
  "created_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "updated_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "deleted_at" timestamp with time zone,
  "pdf_url" text,
  "quote_number" character varying,
  "line_items" jsonb default '[]'::jsonb not null,
  "discount_percent" numeric default 0 not null,
  "subtotal" numeric default 0 not null,
  "total" numeric default 0 not null,
  "source" character varying default 'request'::character varying,
  "workshop_id" uuid not null,
  "deposit_percent" numeric(5,2),
  "deposit_amount" numeric(10,2),
  "expiry_date" date,
  "quote_token" uuid default gen_random_uuid()
);

create table "public"."receipts" (
  "id" uuid default uuid_generate_v4() not null,
  "user_id" uuid not null,
  "quote_id" uuid,
  "job_date" date not null,
  "amount_paid" numeric(10,2) not null,
  "payment_method" character varying(50),
  "notes" text,
  "invoice_number" character varying(50),
  "created_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "updated_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "deleted_at" timestamp with time zone,
  "source" text default 'system'::text,
  "customer_name" text,
  "workshop_id" uuid not null
);

create table "public"."reviews" (
  "id" uuid default uuid_generate_v4() not null,
  "user_id" uuid not null,
  "quote_id" uuid,
  "rating" integer not null,
  "comment" text,
  "customer_name" character varying(255) not null,
  "customer_email" character varying(255),
  "status" character varying(50) default 'pending'::character varying,
  "moderation_notes" text,
  "created_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "updated_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "approved_at" timestamp with time zone,
  "deleted_at" timestamp with time zone,
  "workshop_id" uuid not null
);

create table "public"."seo_locations" (
  "id" uuid default gen_random_uuid() not null,
  "city" text not null,
  "suburb" text not null,
  "province" text not null,
  "meta_title" text not null,
  "meta_description" text not null,
  "h1_heading" text not null,
  "content_body" text not null,
  "is_active" boolean default true,
  "created_at" timestamp with time zone default timezone('utc'::text, now()) not null,
  "updated_at" timestamp with time zone default timezone('utc'::text, now()) not null,
  "workshop_id" uuid not null
);

create table "public"."seo_registry" (
  "id" uuid default gen_random_uuid() not null,
  "path_url" text not null,
  "page_type" text not null,
  "meta_title" text not null,
  "meta_description" text not null,
  "meta_keywords" text,
  "h1_heading" text,
  "province" text,
  "city" text,
  "suburb" text,
  "is_active" boolean default true,
  "created_at" timestamp with time zone default timezone('utc'::text, now()) not null,
  "updated_at" timestamp with time zone default timezone('utc'::text, now()) not null,
  "workshop_id" uuid
);

create table "public"."services" (
  "id" uuid default uuid_generate_v4() not null,
  "user_id" uuid not null,
  "name" character varying(255) not null,
  "description" text,
  "category" character varying(100),
  "base_price" numeric(10,2),
  "image_url" character varying(500),
  "is_active" boolean default true,
  "created_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "updated_at" timestamp with time zone default CURRENT_TIMESTAMP,
  "category_id" uuid,
  "workshop_id" uuid not null
);

create table "public"."vehicles" (
  "id" uuid default uuid_generate_v4() not null,
  "user_id" uuid not null,
  "make" text not null,
  "model" text not null,
  "year" integer not null,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "license_plate" text,
  "mileage" text,
  "workshop_id" uuid not null
);

create table "public"."work_order_events" (
  "id" uuid default gen_random_uuid() not null,
  "work_order_id" uuid not null,
  "event_type" text not null,
  "old_status" text,
  "new_status" text,
  "notes" text,
  "created_by" uuid,
  "created_at" timestamp with time zone default now(),
  "workshop_id" uuid not null
);

create table "public"."work_orders" (
  "id" uuid default gen_random_uuid() not null,
  "quote_id" uuid not null,
  "appointment_id" uuid,
  "status" text default 'checked_in'::text not null,
  "mechanic_notes" text,
  "client_visible_notes" text,
  "additional_work_items" jsonb default '[]'::jsonb not null,
  "additional_work_total" numeric default 0 not null,
  "revision_approved" boolean,
  "revision_responded_at" timestamp with time zone,
  "started_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "workshop_id" uuid not null
);

create table "public"."working_hours" (
  "id" uuid default gen_random_uuid() not null,
  "workshop_id" uuid not null,
  "day_of_week" integer not null,
  "start_time" time without time zone not null,
  "end_time" time without time zone not null,
  "is_active" boolean default true not null,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);

create table "public"."workshops" (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "slug" text not null,
  "owner_id" uuid not null,
  "contact_email" text,
  "contact_phone" text,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "domain" text,
  "status" text default 'active'::text not null,
  "billing_status" text default 'paid'::text not null,
  "suspended_at" timestamp with time zone,
  "suspension_reason" text
);

CREATE OR REPLACE FUNCTION public.cleanup_old_notifications()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    DELETE FROM public.notifications WHERE created_at < NOW() - INTERVAL '60 days';
END;
$function$;

CREATE OR REPLACE FUNCTION public.current_user_role()
 RETURNS text
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
    RETURN auth.jwt() -> 'app_metadata' ->> 'role';
END;
$function$;

CREATE OR REPLACE FUNCTION public.current_workshop_id()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
    RETURN (auth.jwt() -> 'app_metadata' ->> 'workshop_id')::uuid;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_admin_ids()
 RETURNS TABLE(id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    RETURN QUERY SELECT p.id FROM public.profiles p WHERE p.role = 'admin';
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_admin_ids(p_workshop_id uuid)
 RETURNS TABLE(id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    IF p_workshop_id IS NULL THEN RETURN; END IF;
    RETURN QUERY SELECT p.id FROM public.profiles p
    WHERE p.role = 'admin' AND p.workshop_id = p_workshop_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_workshop_id UUID;
    v_role        TEXT;
BEGIN
    v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'client');

    IF NEW.raw_user_meta_data->>'workshop_id' IS NOT NULL THEN
        SELECT id INTO v_workshop_id
        FROM public.workshops
        WHERE id = (NEW.raw_user_meta_data->>'workshop_id')::uuid;
    END IF;

    INSERT INTO public.profiles (id, full_name, role, workshop_id)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
        v_role,
        CASE WHEN v_role = 'super_admin' THEN NULL ELSE v_workshop_id END
    );

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
    RETURN public.current_user_role() = 'super_admin';
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_admins(p_workshop_id uuid, p_type text, p_reference_id uuid, p_title text, p_message text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    admin_id UUID;
BEGIN
    FOR admin_id IN SELECT id FROM public.get_admin_ids(p_workshop_id)
    LOOP
        INSERT INTO public.notifications (user_id, workshop_id, type, reference_id, title, message)
        VALUES (admin_id, p_workshop_id, p_type, p_reference_id, p_title, p_message);
    END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_user(p_user_id uuid, p_workshop_id uuid, p_type text, p_reference_id uuid, p_title text, p_message text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    IF p_workshop_id IS NULL THEN RETURN; END IF;
    INSERT INTO public.notifications (user_id, workshop_id, type, reference_id, title, message)
    VALUES (p_user_id, p_workshop_id, p_type, p_reference_id, p_title, p_message);
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_appointment_cancelled_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    customer_name TEXT;
BEGIN
    IF NEW.status = 'cancelled' AND OLD.status != 'cancelled' THEN
        SELECT COALESCE(p.full_name, 'A customer') INTO customer_name
        FROM public.profiles p WHERE p.id = NEW.user_id;

        PERFORM public.notify_admins(
            NEW.workshop_id,
            'appointment',
            NEW.id,
            'Appointment cancelled',
            customer_name || ' cancelled their appointment on ' || NEW.scheduled_date
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_appointment_confirmed_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE customer_name TEXT;
BEGIN
    IF NEW.status = 'confirmed' AND OLD.status != 'confirmed' THEN
        PERFORM public.notify_user(
            NEW.user_id,
            NEW.workshop_id,
            'appointment',
            NEW.id,
            'Appointment confirmed',
            'Your appointment on ' || NEW.scheduled_date || ' at ' || COALESCE(NEW.scheduled_time, 'TBD') || ' has been confirmed'
        );

        SELECT COALESCE(p.full_name, 'A customer') INTO customer_name
        FROM public.profiles p WHERE p.id = NEW.user_id;

        PERFORM public.notify_admins(
            NEW.workshop_id,
            'appointment',
            NEW.id,
            'Appointment confirmed',
            customer_name || '''s appointment on ' || NEW.scheduled_date || ' has been confirmed'
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_appointment_declined_proposal_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE customer_name TEXT;
BEGIN
    IF NEW.status = 'pending' AND OLD.status = 'proposed' THEN
        SELECT COALESCE(p.full_name, 'A customer') INTO customer_name
        FROM public.profiles p WHERE p.id = NEW.user_id;

        PERFORM public.notify_admins(
            NEW.workshop_id,
            'appointment',
            NEW.id,
            'Proposal declined',
            customer_name || ' declined the proposed date. Please suggest another time.'
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_appointment_insert_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    customer_name TEXT;
BEGIN
    SELECT COALESCE(p.full_name, 'A customer') INTO customer_name
    FROM public.profiles p WHERE p.id = NEW.user_id;

    PERFORM public.notify_admins(
        NEW.workshop_id,
        'appointment',
        NEW.id,
        'New appointment booked',
        customer_name || ' booked ' || COALESCE(NEW.service_type, 'a service') || ' on ' || NEW.scheduled_date
    );
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_appointment_proposed_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    IF NEW.status = 'proposed' AND (
        OLD.status != 'proposed'
        OR NEW.proposed_date IS DISTINCT FROM OLD.proposed_date
        OR NEW.proposed_time IS DISTINCT FROM OLD.proposed_time
    ) THEN
        PERFORM public.notify_user(
            NEW.user_id,
            NEW.workshop_id,
            'appointment',
            NEW.id,
            'New date proposed',
            'The mechanic proposed a new date for your appointment on ' || NEW.proposed_date || ' at ' || COALESCE(NEW.proposed_time, 'TBD')
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_quote_accepted_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    IF NEW.status = 'accepted' AND OLD.status != 'accepted' THEN
        PERFORM public.notify_admins(
            NEW.workshop_id,
            'quote',
            NEW.id,
            'Quote accepted',
            COALESCE(NEW.customer_name, 'A customer') || ' accepted a quote'
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_quote_insert_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    PERFORM public.notify_admins(
        NEW.workshop_id,
        'quote',
        NEW.id,
        'New quote request',
        COALESCE(NEW.customer_name, 'Someone') || ' requested a quote for ' || COALESCE(NEW.service_type, 'a service')
    );
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_review_insert_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    PERFORM public.notify_admins(
        NEW.workshop_id,
        'review',
        NEW.id,
        'New review submitted',
        COALESCE(NEW.customer_name, 'A customer') || ' left a ' || NEW.rating || '-star review'
    );
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_work_order_revision_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    IF NEW.status = 'revision_pending' AND OLD.status != 'revision_pending' THEN
        PERFORM public.notify_user(
            (SELECT user_id FROM public.quotes WHERE id = NEW.quote_id),
            NEW.workshop_id,
            'work_order',
            NEW.id,
            'Additional work required',
            'The mechanic found additional work needed. Total: R' || NEW.additional_work_total
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_work_order_revision_response_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE customer_name TEXT;
BEGIN
    IF NEW.revision_approved IS NOT NULL AND OLD.revision_approved IS NULL THEN
        SELECT COALESCE(p.full_name, 'A customer') INTO customer_name
        FROM public.profiles p
        WHERE p.id = (SELECT user_id FROM public.quotes WHERE id = NEW.quote_id);

        PERFORM public.notify_admins(
            NEW.workshop_id,
            'work_order',
            NEW.id,
            CASE WHEN NEW.revision_approved THEN 'Additional work accepted' ELSE 'Additional work declined' END,
            customer_name || CASE WHEN NEW.revision_approved THEN ' accepted the additional work proposal' ELSE ' declined the additional work proposal' END
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.on_work_order_status_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    IF NEW.status != OLD.status THEN
        PERFORM public.notify_user(
            (SELECT user_id FROM public.quotes WHERE id = NEW.quote_id),
            NEW.workshop_id,
            'work_order',
            NEW.id,
            CASE NEW.status
                WHEN 'in_progress' THEN 'Work has started'
                WHEN 'awaiting_parts' THEN 'Awaiting parts'
                WHEN 'ready_for_pickup' THEN 'Ready for pickup'
                WHEN 'completed' THEN 'Job completed'
                ELSE 'Work order updated'
            END,
            COALESCE(NEW.client_visible_notes, 'Your vehicle status has been updated to: ' || NEW.status)
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

create or replace view "public"."public_business_settings" with (security_invoker=false) as
SELECT workshop_id,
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
    bank_name,
    account_holder,
    account_number,
    branch_code,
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
   FROM business_settings;;

alter table "public"."analytics" add constraint "analytics_pkey" PRIMARY KEY (id);
alter table "public"."appointments" add constraint "appointments_pkey" PRIMARY KEY (id);
alter table "public"."blocked_slots" add constraint "blocked_slots_pkey" PRIMARY KEY (id);
alter table "public"."business_settings" add constraint "business_settings_pkey" PRIMARY KEY (workshop_id);
alter table "public"."categories" add constraint "categories_pkey" PRIMARY KEY (id);
alter table "public"."email_logs" add constraint "email_logs_pkey" PRIMARY KEY (id);
alter table "public"."email_templates" add constraint "email_templates_pkey" PRIMARY KEY (id);
alter table "public"."expenses" add constraint "expenses_pkey" PRIMARY KEY (id);
alter table "public"."faqs" add constraint "faqs_pkey" PRIMARY KEY (id);
alter table "public"."invoices" add constraint "invoices_pkey" PRIMARY KEY (id);
alter table "public"."leads" add constraint "leads_pkey" PRIMARY KEY (id);
alter table "public"."notifications" add constraint "notifications_pkey" PRIMARY KEY (id);
alter table "public"."profiles" add constraint "profiles_pkey" PRIMARY KEY (id);
alter table "public"."quotes" add constraint "quotes_pkey" PRIMARY KEY (id);
alter table "public"."receipts" add constraint "receipts_pkey" PRIMARY KEY (id);
alter table "public"."reviews" add constraint "reviews_pkey" PRIMARY KEY (id);
alter table "public"."seo_locations" add constraint "seo_locations_pkey" PRIMARY KEY (id);
alter table "public"."seo_registry" add constraint "seo_registry_pkey" PRIMARY KEY (id);
alter table "public"."services" add constraint "services_pkey" PRIMARY KEY (id);
alter table "public"."vehicles" add constraint "vehicles_pkey" PRIMARY KEY (id);
alter table "public"."work_order_events" add constraint "work_order_events_pkey" PRIMARY KEY (id);
alter table "public"."work_orders" add constraint "work_orders_pkey" PRIMARY KEY (id);
alter table "public"."working_hours" add constraint "working_hours_new_pkey" PRIMARY KEY (id);
alter table "public"."workshops" add constraint "workshops_pkey" PRIMARY KEY (id);
alter table "public"."analytics" add constraint "analytics_workshop_user_month_year_unique" UNIQUE (workshop_id, user_id, month, year);
alter table "public"."categories" add constraint "categories_name_key" UNIQUE (name);
alter table "public"."categories" add constraint "categories_workshop_slug_unique" UNIQUE (workshop_id, slug);
alter table "public"."email_templates" add constraint "email_templates_workshop_id_template_key_key" UNIQUE (workshop_id, template_key);
alter table "public"."invoices" add constraint "invoices_invoice_number_key" UNIQUE (invoice_number);
alter table "public"."quotes" add constraint "quotes_quote_token_key" UNIQUE (quote_token);
alter table "public"."seo_locations" add constraint "seo_locations_workshop_geo_unique" UNIQUE (workshop_id, province, city, suburb);
alter table "public"."seo_registry" add constraint "seo_registry_workshop_path_unique" UNIQUE NULLS NOT DISTINCT (workshop_id, path_url);
alter table "public"."working_hours" add constraint "working_hours_new_day_of_week_workshop_id_key" UNIQUE (day_of_week, workshop_id);
alter table "public"."working_hours" add constraint "working_hours_workshop_day_unique" UNIQUE (workshop_id, day_of_week);
alter table "public"."workshops" add constraint "workshops_slug_key" UNIQUE (slug);
alter table "public"."analytics" add constraint "analytics_month_check" CHECK (month >= 1 AND month <= 12);
alter table "public"."appointments" add constraint "appointments_status_check" CHECK (status = ANY (ARRAY['pending'::text, 'proposed'::text, 'confirmed'::text, 'completed'::text, 'cancelled'::text]));
alter table "public"."email_logs" add constraint "email_logs_status_check" CHECK (status = ANY (ARRAY['sent'::text, 'failed'::text]));
alter table "public"."expenses" add constraint "expenses_amount_check" CHECK (amount >= 0::numeric);
alter table "public"."expenses" add constraint "expenses_category_check" CHECK (category = ANY (ARRAY['Parts'::text, 'Fuel'::text, 'Tools'::text, 'Rent'::text, 'Data'::text, 'Misc'::text]));
alter table "public"."invoices" add constraint "invoices_status_check" CHECK (status::text = ANY (ARRAY['draft'::character varying, 'sent'::character varying, 'paid'::character varying, 'cancelled'::character varying]::text[]));
alter table "public"."leads" add constraint "leads_status_check" CHECK (status::text = ANY (ARRAY['pending'::character varying, 'accepted'::character varying, 'declined'::character varying]::text[]));
alter table "public"."notifications" add constraint "notifications_type_check" CHECK (type = ANY (ARRAY['quote'::text, 'appointment'::text, 'lead'::text, 'review'::text, 'work_order'::text]));
alter table "public"."profiles" add constraint "profiles_client_status_check" CHECK (client_status IS NULL OR (client_status = ANY (ARRAY['active'::text, 'vip'::text, 'blacklisted'::text])));
alter table "public"."profiles" add constraint "profiles_role_check" CHECK (role = ANY (ARRAY['client'::text, 'admin'::text, 'super_admin'::text]));
alter table "public"."quotes" add constraint "customer_name_not_empty" CHECK (customer_name::text <> ''::text);
alter table "public"."quotes" add constraint "phone_required" CHECK (customer_phone::text <> ''::text);
alter table "public"."quotes" add constraint "quotes_status_check" CHECK (status::text = ANY (ARRAY['draft'::character varying, 'pending'::character varying, 'sent'::character varying, 'accepted'::character varying, 'declined'::character varying, 'completed'::character varying, 'cancelled'::character varying]::text[]));
alter table "public"."receipts" add constraint "amount_positive" CHECK (amount_paid > 0::numeric);
alter table "public"."receipts" add constraint "job_date_not_future" CHECK (job_date <= CURRENT_DATE);
alter table "public"."receipts" add constraint "receipts_payment_method_check" CHECK (payment_method IS NULL OR (payment_method::text = ANY (ARRAY['Cash'::character varying, 'Card'::character varying, 'EFT'::character varying]::text[])));
alter table "public"."reviews" add constraint "customer_name_not_empty" CHECK (customer_name::text <> ''::text);
alter table "public"."reviews" add constraint "rating_valid" CHECK (rating >= 1 AND rating <= 5);
alter table "public"."reviews" add constraint "status_valid" CHECK (status::text = ANY (ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying]::text[]));
alter table "public"."services" add constraint "base_price_positive" CHECK (base_price > 0::numeric);
alter table "public"."services" add constraint "name_not_empty" CHECK (name::text <> ''::text);
alter table "public"."vehicles" add constraint "vehicles_year_check" CHECK (year >= 1900 AND year <= 2027);
alter table "public"."work_order_events" add constraint "work_order_events_event_type_check" CHECK (event_type = ANY (ARRAY['status_change'::text, 'revision_submitted'::text, 'revision_accepted'::text, 'revision_declined'::text, 'note_added'::text]));
alter table "public"."work_orders" add constraint "work_orders_status_check" CHECK (status = ANY (ARRAY['checked_in'::text, 'in_progress'::text, 'awaiting_parts'::text, 'revision_pending'::text, 'ready_for_pickup'::text, 'completed'::text]));
alter table "public"."working_hours" add constraint "working_hours_new_day_of_week_check" CHECK (day_of_week >= 0 AND day_of_week <= 6);
alter table "public"."workshops" add constraint "workshops_billing_status_check" CHECK (billing_status = ANY (ARRAY['paid'::text, 'past_due'::text, 'cancelled'::text]));
alter table "public"."workshops" add constraint "workshops_status_check" CHECK (status = ANY (ARRAY['active'::text, 'inactive'::text, 'suspended'::text]));
alter table "public"."analytics" add constraint "analytics_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."analytics" add constraint "analytics_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."appointments" add constraint "appointments_quote_id_fkey" FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE SET NULL;
alter table "public"."appointments" add constraint "appointments_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."appointments" add constraint "appointments_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."blocked_slots" add constraint "blocked_slots_mechanic_id_fkey" FOREIGN KEY (mechanic_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."blocked_slots" add constraint "blocked_slots_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."business_settings" add constraint "business_settings_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."categories" add constraint "categories_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."email_logs" add constraint "email_logs_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE SET NULL;
alter table "public"."email_templates" add constraint "email_templates_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."expenses" add constraint "expenses_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."expenses" add constraint "expenses_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."faqs" add constraint "faqs_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."invoices" add constraint "invoices_quote_id_fkey" FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE SET NULL;
alter table "public"."invoices" add constraint "invoices_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."invoices" add constraint "invoices_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."leads" add constraint "leads_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."notifications" add constraint "notifications_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."notifications" add constraint "notifications_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."profiles" add constraint "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table "public"."profiles" add constraint "profiles_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE SET NULL;
alter table "public"."quotes" add constraint "quotes_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."quotes" add constraint "quotes_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."receipts" add constraint "receipts_quote_id_fkey" FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE SET NULL;
alter table "public"."receipts" add constraint "receipts_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."receipts" add constraint "receipts_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."reviews" add constraint "reviews_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."reviews" add constraint "reviews_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."seo_locations" add constraint "seo_locations_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."seo_registry" add constraint "seo_registry_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."services" add constraint "services_category_id_fkey" FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL;
alter table "public"."services" add constraint "services_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."services" add constraint "services_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."vehicles" add constraint "vehicles_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table "public"."vehicles" add constraint "vehicles_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."work_order_events" add constraint "work_order_events_created_by_fkey" FOREIGN KEY (created_by) REFERENCES profiles(id);
alter table "public"."work_order_events" add constraint "work_order_events_work_order_id_fkey" FOREIGN KEY (work_order_id) REFERENCES work_orders(id) ON DELETE CASCADE;
alter table "public"."work_order_events" add constraint "work_order_events_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."work_orders" add constraint "work_orders_appointment_id_fkey" FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL;
alter table "public"."work_orders" add constraint "work_orders_quote_id_fkey" FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE;
alter table "public"."work_orders" add constraint "work_orders_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."working_hours" add constraint "working_hours_new_workshop_id_fkey" FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE;
alter table "public"."workshops" add constraint "workshops_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX idx_analytics_workshop ON public.analytics USING btree (workshop_id);
CREATE INDEX idx_analytics_workshop_id ON public.analytics USING btree (workshop_id);
CREATE INDEX idx_appointments_scheduled_date ON public.appointments USING btree (scheduled_date);
CREATE INDEX idx_appointments_status ON public.appointments USING btree (status);
CREATE INDEX idx_appointments_workshop_id ON public.appointments USING btree (workshop_id);
CREATE INDEX idx_blocked_slots_end_datetime ON public.blocked_slots USING btree (end_datetime);
CREATE INDEX idx_blocked_slots_mechanic_id ON public.blocked_slots USING btree (mechanic_id);
CREATE INDEX idx_blocked_slots_start_datetime ON public.blocked_slots USING btree (start_datetime);
CREATE INDEX idx_blocked_slots_workshop_id ON public.blocked_slots USING btree (workshop_id);
CREATE INDEX idx_business_settings_email_provider ON public.business_settings USING btree (workshop_id, email_provider);
CREATE INDEX idx_business_settings_workshop_id ON public.business_settings USING btree (workshop_id);
CREATE INDEX idx_categories_workshop_id ON public.categories USING btree (workshop_id);
CREATE INDEX idx_expenses_workshop_expense_date ON public.expenses USING btree (workshop_id, expense_date DESC);
CREATE INDEX idx_expenses_workshop_id ON public.expenses USING btree (workshop_id);
CREATE INDEX idx_faqs_category ON public.faqs USING btree (category);
CREATE INDEX idx_faqs_display_order ON public.faqs USING btree (display_order);
CREATE INDEX idx_faqs_is_active ON public.faqs USING btree (is_active);
CREATE INDEX idx_faqs_workshop_id ON public.faqs USING btree (workshop_id);
CREATE INDEX idx_invoices_invoice_number ON public.invoices USING btree (invoice_number);
CREATE INDEX idx_invoices_quote_id ON public.invoices USING btree (quote_id);
CREATE INDEX idx_invoices_status ON public.invoices USING btree (status);
CREATE INDEX idx_invoices_workshop_id ON public.invoices USING btree (workshop_id);
CREATE INDEX idx_leads_created_at ON public.leads USING btree (created_at);
CREATE INDEX idx_leads_status ON public.leads USING btree (status);
CREATE INDEX idx_leads_workshop_id ON public.leads USING btree (workshop_id);
CREATE INDEX idx_notifications_created_at ON public.notifications USING btree (created_at DESC);
CREATE INDEX idx_notifications_is_read ON public.notifications USING btree (is_read);
CREATE INDEX idx_notifications_user_id ON public.notifications USING btree (user_id);
CREATE INDEX idx_notifications_workshop_id ON public.notifications USING btree (workshop_id);
CREATE INDEX idx_profiles_workshop_id ON public.profiles USING btree (workshop_id);
CREATE INDEX idx_quotes_quote_number ON public.quotes USING btree (quote_number);
CREATE INDEX idx_quotes_source ON public.quotes USING btree (source);
CREATE INDEX idx_quotes_status ON public.quotes USING btree (status);
CREATE INDEX idx_quotes_whatsapp_message_id ON public.quotes USING btree (whatsapp_message_id);
CREATE INDEX idx_quotes_workshop_id ON public.quotes USING btree (workshop_id);
CREATE INDEX idx_receipts_workshop_id ON public.receipts USING btree (workshop_id);
CREATE INDEX idx_receipts_workshop_job_date ON public.receipts USING btree (workshop_id, job_date DESC);
CREATE INDEX idx_reviews_status ON public.reviews USING btree (status);
CREATE INDEX idx_reviews_user_id ON public.reviews USING btree (user_id);
CREATE INDEX idx_reviews_workshop_id ON public.reviews USING btree (workshop_id);
CREATE INDEX idx_seo_locations_path_url ON public.seo_locations USING btree (id);
CREATE INDEX idx_seo_locations_province_city_suburb ON public.seo_locations USING btree (province, city, suburb);
CREATE INDEX idx_seo_locations_workshop_city ON public.seo_locations USING btree (workshop_id, city);
CREATE INDEX seo_locations_slug_idx ON public.seo_locations USING btree (province, city, suburb);
CREATE INDEX idx_seo_registry_path ON public.seo_registry USING btree (path_url);
CREATE INDEX idx_seo_registry_workshop_path ON public.seo_registry USING btree (workshop_id, path_url);
CREATE INDEX seo_registry_path_idx ON public.seo_registry USING btree (path_url);
CREATE INDEX idx_services_category ON public.services USING btree (category);
CREATE INDEX idx_services_category_id ON public.services USING btree (category_id);
CREATE INDEX idx_services_is_active ON public.services USING btree (is_active);
CREATE INDEX idx_services_user_id ON public.services USING btree (user_id);
CREATE INDEX idx_services_workshop_id ON public.services USING btree (workshop_id);
CREATE INDEX idx_vehicles_workshop_id ON public.vehicles USING btree (workshop_id);
CREATE INDEX idx_work_order_events_work_order_id ON public.work_order_events USING btree (work_order_id);
CREATE INDEX idx_work_order_events_workshop_id ON public.work_order_events USING btree (workshop_id);
CREATE INDEX idx_work_orders_appointment_id ON public.work_orders USING btree (appointment_id);
CREATE INDEX idx_work_orders_quote_id ON public.work_orders USING btree (quote_id);
CREATE INDEX idx_work_orders_status ON public.work_orders USING btree (status);
CREATE INDEX idx_work_orders_workshop_id ON public.work_orders USING btree (workshop_id);
CREATE INDEX idx_working_hours_workshop ON public.working_hours USING btree (workshop_id);
CREATE INDEX idx_working_hours_workshop_id ON public.working_hours USING btree (workshop_id);
CREATE INDEX idx_workshops_billing_status ON public.workshops USING btree (billing_status);
CREATE UNIQUE INDEX idx_workshops_domain ON public.workshops USING btree (domain) WHERE (domain IS NOT NULL);
CREATE INDEX idx_workshops_owner_id ON public.workshops USING btree (owner_id);
CREATE INDEX idx_workshops_slug ON public.workshops USING btree (slug);
CREATE INDEX idx_workshops_status ON public.workshops USING btree (status);

alter table "public"."analytics" enable row level security;
alter table "public"."appointments" enable row level security;
alter table "public"."blocked_slots" enable row level security;
alter table "public"."business_settings" enable row level security;
alter table "public"."categories" enable row level security;
alter table "public"."email_logs" enable row level security;
alter table "public"."email_templates" enable row level security;
alter table "public"."expenses" enable row level security;
alter table "public"."faqs" enable row level security;
alter table "public"."invoices" enable row level security;
alter table "public"."leads" enable row level security;
alter table "public"."notifications" enable row level security;
alter table "public"."profiles" enable row level security;
alter table "public"."quotes" enable row level security;
alter table "public"."receipts" enable row level security;
alter table "public"."reviews" enable row level security;
alter table "public"."seo_locations" enable row level security;
alter table "public"."seo_registry" enable row level security;
alter table "public"."services" enable row level security;
alter table "public"."vehicles" enable row level security;
alter table "public"."work_order_events" enable row level security;
alter table "public"."work_orders" enable row level security;
alter table "public"."working_hours" enable row level security;
alter table "public"."workshops" enable row level security;

CREATE TRIGGER on_appointment_confirmed_notification AFTER UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION on_appointment_confirmed_notify();
CREATE TRIGGER on_appointment_declined_proposal_notification AFTER UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION on_appointment_declined_proposal_notify();
CREATE TRIGGER on_appointment_insert_notification AFTER INSERT ON appointments FOR EACH ROW EXECUTE FUNCTION on_appointment_insert_notify();
CREATE TRIGGER on_appointment_proposed_notification AFTER UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION on_appointment_proposed_notify();
CREATE TRIGGER on_appointment_update_notification AFTER UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION on_appointment_cancelled_notify();
CREATE TRIGGER on_quote_insert_notification AFTER INSERT ON quotes FOR EACH ROW EXECUTE FUNCTION on_quote_insert_notify();
CREATE TRIGGER on_quote_update_notification AFTER UPDATE ON quotes FOR EACH ROW EXECUTE FUNCTION on_quote_accepted_notify();
CREATE TRIGGER on_review_insert_notification AFTER INSERT ON reviews FOR EACH ROW EXECUTE FUNCTION on_review_insert_notify();
CREATE TRIGGER on_work_order_revision_notification AFTER UPDATE ON work_orders FOR EACH ROW EXECUTE FUNCTION on_work_order_revision_notify();
CREATE TRIGGER on_work_order_revision_response_notification AFTER UPDATE ON work_orders FOR EACH ROW EXECUTE FUNCTION on_work_order_revision_response_notify();
CREATE TRIGGER on_work_order_status_notification AFTER UPDATE ON work_orders FOR EACH ROW EXECUTE FUNCTION on_work_order_status_notify();

create policy "Analytics tenant isolated" on "public"."analytics" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Appointments delete tenant isolated" on "public"."appointments" as permissive for delete to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Appointments insert valid workshop" on "public"."appointments" as permissive for insert to public with check (((workshop_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM workshops
  WHERE (workshops.id = appointments.workshop_id))) AND ((auth.uid() IS NULL) OR (workshop_id = current_workshop_id()) OR is_super_admin())));
create policy "Appointments tenant isolated" on "public"."appointments" as permissive for select to public using (((workshop_id = current_workshop_id()) AND ((current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) OR (user_id = auth.uid()))));
create policy "Appointments update own" on "public"."appointments" as permissive for update to public using ((user_id = auth.uid()));
create policy "Appointments update tenant isolated" on "public"."appointments" as permissive for update to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Blocked slots read by workshop" on "public"."blocked_slots" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM workshops
  WHERE (workshops.id = blocked_slots.workshop_id))));
create policy "Blocked slots tenant isolated" on "public"."blocked_slots" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Business settings modify tenant isolated" on "public"."business_settings" as permissive for all to public using ((((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))) OR is_super_admin()));
create policy "Business settings read public" on "public"."business_settings" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM workshops
  WHERE (workshops.id = business_settings.workshop_id))));
create policy "Categories manage staff" on "public"."categories" as permissive for all to public using (((current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) AND ((current_workshop_id() = workshop_id) OR is_super_admin())));
create policy "Categories read scoped" on "public"."categories" as permissive for select to public using (((auth.uid() IS NULL) OR (workshop_id = current_workshop_id()) OR is_super_admin()));
create policy "Staff can view their workshop email logs" on "public"."email_logs" as permissive for select to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Super admins can view all email logs" on "public"."email_logs" as permissive for select to public using (is_super_admin());
create policy "Email templates super admin only" on "public"."email_templates" as permissive for all to public using (is_super_admin()) with check (is_super_admin());
create policy "Super admins can manage all templates" on "public"."email_templates" as permissive for all to public using (is_super_admin());
create policy "Expenses tenant isolated" on "public"."expenses" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])))) with check (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "FAQs manage staff" on "public"."faqs" as permissive for all to public using (((current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) AND ((current_workshop_id() = workshop_id) OR is_super_admin())));
create policy "FAQs read scoped" on "public"."faqs" as permissive for select to public using (((is_active = true) AND ((auth.uid() IS NULL) OR (workshop_id = current_workshop_id()) OR (workshop_id IS NULL) OR is_super_admin())));
create policy "Invoices modify tenant isolated" on "public"."invoices" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Invoices tenant isolated" on "public"."invoices" as permissive for select to public using (((workshop_id = current_workshop_id()) AND ((current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) OR (user_id = auth.uid()))));
create policy "Leads tenant isolated" on "public"."leads" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])))) with check (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Notifications tenant isolated" on "public"."notifications" as permissive for select to public using (((workshop_id = current_workshop_id()) AND ((user_id = auth.uid()) OR (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])))));
create policy "Notifications update tenant isolated" on "public"."notifications" as permissive for update to public using (((workshop_id = current_workshop_id()) AND (user_id = auth.uid())));
create policy "Service role can manage notifications" on "public"."notifications" as permissive for all to public using ((auth.role() = 'service_role'::text));
create policy "Users can update own notifications" on "public"."notifications" as permissive for update to public using ((auth.uid() = user_id));
create policy "Users can view own notifications" on "public"."notifications" as permissive for select to public using ((auth.uid() = user_id));
create policy "Profiles delete own" on "public"."profiles" as permissive for delete to public using ((auth.uid() = id));
create policy "Profiles insert own" on "public"."profiles" as permissive for insert to public with check ((auth.uid() = id));
create policy "Profiles tenant isolated" on "public"."profiles" as permissive for select to public using (((auth.uid() = id) OR ((current_user_role() = 'admin'::text) AND (workshop_id = current_workshop_id())) OR is_super_admin()));
create policy "Profiles update own or admin" on "public"."profiles" as permissive for update to public using (((auth.uid() = id) OR ((current_user_role() = 'admin'::text) AND (workshop_id = current_workshop_id())) OR is_super_admin()));
create policy "Quotes delete tenant isolated" on "public"."quotes" as permissive for delete to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Quotes insert valid workshop" on "public"."quotes" as permissive for insert to public with check (((workshop_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM workshops
  WHERE (workshops.id = quotes.workshop_id)))));
create policy "Quotes tenant isolated" on "public"."quotes" as permissive for select to public using (((workshop_id = current_workshop_id()) AND ((current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) OR (user_id = auth.uid()))));
create policy "Quotes update tenant isolated" on "public"."quotes" as permissive for update to public using (((workshop_id = current_workshop_id()) AND ((current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) OR (user_id = auth.uid()))));
create policy "Receipts modify tenant isolated" on "public"."receipts" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Receipts tenant isolated" on "public"."receipts" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])))) with check (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Reviews admin tenant isolated" on "public"."reviews" as permissive for all to public using ((((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))) OR is_super_admin()));
create policy "Reviews insert tenant isolated" on "public"."reviews" as permissive for insert to public with check ((workshop_id = current_workshop_id()));
create policy "Reviews read tenant isolated" on "public"."reviews" as permissive for select to public using ((((status)::text = 'approved'::text) AND (deleted_at IS NULL) AND ((workshop_id = current_workshop_id()) OR (auth.uid() IS NULL) OR is_super_admin())));
create policy "SEO locations manage super admin" on "public"."seo_locations" as permissive for all to public using (is_super_admin()) with check (is_super_admin());
create policy "SEO locations read global" on "public"."seo_locations" as permissive for select to public using ((is_active = true));
create policy "SEO locations read public" on "public"."seo_locations" as permissive for select to public using ((is_active = true));
create policy "SEO manage super admin" on "public"."seo_registry" as permissive for all to public using (is_super_admin()) with check (is_super_admin());
create policy "SEO read public" on "public"."seo_registry" as permissive for select to public using ((is_active = true));
create policy "SEO registry manage staff" on "public"."seo_registry" as permissive for all to public using ((current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])));
create policy "SEO registry read global" on "public"."seo_registry" as permissive for select to public using ((is_active = true));
create policy "Services modify tenant isolated" on "public"."services" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Services read tenant isolated" on "public"."services" as permissive for select to public using (((is_active = true) AND ((workshop_id = current_workshop_id()) OR (auth.uid() IS NULL))));
create policy "Vehicles delete tenant isolated" on "public"."vehicles" as permissive for delete to public using (((user_id = auth.uid()) AND (workshop_id = current_workshop_id())));
create policy "Vehicles insert tenant isolated" on "public"."vehicles" as permissive for insert to public with check ((workshop_id = current_workshop_id()));
create policy "Vehicles tenant isolated" on "public"."vehicles" as permissive for select to public using (((user_id = auth.uid()) OR ((current_user_role() = 'admin'::text) AND (workshop_id = current_workshop_id())) OR is_super_admin()));
create policy "Vehicles update tenant isolated" on "public"."vehicles" as permissive for update to public using (((user_id = auth.uid()) AND (workshop_id = current_workshop_id())));
create policy "Admins can manage work order events" on "public"."work_order_events" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'admin'::text)))));
create policy "Clients can view own work order events" on "public"."work_order_events" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM (work_orders wo
     JOIN quotes q ON ((q.id = wo.quote_id)))
  WHERE ((wo.id = work_order_events.work_order_id) AND (q.user_id = auth.uid())))));
create policy "Service role full access on work order events" on "public"."work_order_events" as permissive for all to public using ((auth.role() = 'service_role'::text));
create policy "Work order events modify tenant isolated" on "public"."work_order_events" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Work order events tenant isolated" on "public"."work_order_events" as permissive for select to public using (((workshop_id = current_workshop_id()) AND ((current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) OR (EXISTS ( SELECT 1
   FROM (work_orders wo
     JOIN quotes q ON ((q.id = wo.quote_id)))
  WHERE ((wo.id = work_order_events.work_order_id) AND (q.user_id = auth.uid())))))));
create policy "Admins can manage work orders" on "public"."work_orders" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'admin'::text)))));
create policy "Clients can view own work orders" on "public"."work_orders" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM quotes q
  WHERE ((q.id = work_orders.quote_id) AND (q.user_id = auth.uid())))));
create policy "Service role full access on work orders" on "public"."work_orders" as permissive for all to public using ((auth.role() = 'service_role'::text));
create policy "Work orders modify tenant isolated" on "public"."work_orders" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Work orders tenant isolated" on "public"."work_orders" as permissive for select to public using (((workshop_id = current_workshop_id()) AND ((current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) OR (EXISTS ( SELECT 1
   FROM quotes q
  WHERE ((q.id = work_orders.quote_id) AND (q.user_id = auth.uid())))))));
create policy "Work orders update own" on "public"."work_orders" as permissive for update to public using (((EXISTS ( SELECT 1
   FROM quotes q
  WHERE ((q.id = work_orders.quote_id) AND (q.user_id = auth.uid())))) AND (workshop_id = current_workshop_id())));
create policy "Working hours manage tenant scoped" on "public"."working_hours" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])))) with check (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Working hours modify tenant isolated" on "public"."working_hours" as permissive for all to public using (((workshop_id = current_workshop_id()) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Working hours read public" on "public"."working_hours" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM workshops
  WHERE (workshops.id = working_hours.workshop_id))));
create policy "Super admins can manage workshops" on "public"."workshops" as permissive for all to public using (is_super_admin());
create policy "Workshops are publicly readable" on "public"."workshops" as permissive for select to public using (true);

grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

commit;
