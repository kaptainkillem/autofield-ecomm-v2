-- schema.sql — Autofield-Technics (Multi-Tenant)
-- Single source of truth — synced with live Supabase database
-- Standardized on gen_random_uuid() (Postgres native, no extension needed)
-- IDEMPOTENT: safe to run multiple times on an existing database

-- ═══════════════════════════════════════════════════════════════
-- Helper functions (JWT-based tenant isolation)
-- ═══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.current_workshop_id()
RETURNS UUID AS $$
BEGIN
    RETURN (auth.jwt() -> 'app_metadata' ->> 'workshop_id')::uuid;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
BEGIN
    RETURN auth.jwt() -> 'app_metadata' ->> 'role';
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN public.current_user_role() = 'super_admin';
END;
$$ LANGUAGE plpgsql STABLE;

-- ═══════════════════════════════════════════════════════════════
-- Workshops (public lookup + CI/CD)
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.workshops (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name              TEXT NOT NULL,
    slug              TEXT NOT NULL UNIQUE,
    domain            TEXT,
    owner_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    contact_email     TEXT,
    contact_phone     TEXT,
    status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
    billing_status    TEXT NOT NULL DEFAULT 'paid' CHECK (billing_status IN ('paid', 'past_due', 'cancelled')),
    suspended_at      TIMESTAMPTZ,
    suspension_reason TEXT,
    created_at        TIMESTAMPTZ DEFAULT NOW(),
    updated_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_workshops_domain ON public.workshops(domain)
  WHERE domain IS NOT NULL;

ALTER TABLE public.workshops ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Workshops are publicly readable" ON public.workshops;
CREATE POLICY "Workshops are publicly readable" ON public.workshops
FOR SELECT USING (true);

DROP POLICY IF EXISTS "Super admins can manage workshops" ON public.workshops;
CREATE POLICY "Super admins can manage workshops" ON public.workshops
FOR ALL USING (public.is_super_admin());

CREATE INDEX IF NOT EXISTS idx_workshops_owner_id ON public.workshops(owner_id);
CREATE INDEX IF NOT EXISTS idx_workshops_slug     ON public.workshops(slug);

-- ═══════════════════════════════════════════════════════════════
-- Profiles (one-to-one with auth.users)
-- ═══════════════════════════════════════════════════════════════

-- ─── Users (legacy standalone business contacts) ─────────────────────────────────
-- REMOVED: public.users table dropped in favour of auth.users + public.profiles

-- ─── Categories ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.categories (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id   UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    slug          TEXT NOT NULL,
    icon_name     TEXT NOT NULL DEFAULT 'Wrench',
    display_order INT DEFAULT 0,
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(workshop_id, slug)
);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read categories" ON public.categories;
DROP POLICY IF EXISTS "Service role can manage categories" ON public.categories;
DROP POLICY IF EXISTS "Admin Manage Categories" ON public.categories;
DROP POLICY IF EXISTS "Allow public read access on categories" ON public.categories;
DROP POLICY IF EXISTS "Public Read Categories" ON public.categories;
DROP POLICY IF EXISTS "Categories manage super admin" ON public.categories;
DROP POLICY IF EXISTS "Categories read global" ON public.categories;
DROP POLICY IF EXISTS "Categories read scoped" ON public.categories;
DROP POLICY IF EXISTS "Categories read tenant isolated" ON public.categories;
DROP POLICY IF EXISTS "Categories manage staff" ON public.categories;

CREATE POLICY "Categories read tenant isolated" ON public.categories
FOR SELECT USING (
    workshop_id = public.current_workshop_id()
    OR public.is_super_admin()
);

CREATE POLICY "Categories manage staff" ON public.categories FOR ALL USING (
  public.current_user_role() IN ('admin', 'super_admin')
  AND (public.current_workshop_id() = workshop_id OR public.is_super_admin())
);

-- ─── Services ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.services (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id   UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    description   TEXT,
    category      TEXT,
    category_id   UUID REFERENCES public.categories(id) ON DELETE SET NULL,
    base_price    NUMERIC,
    image_url     TEXT,
    is_active     BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read active services" ON public.services;
DROP POLICY IF EXISTS "Services read tenant isolated" ON public.services;
CREATE POLICY "Services read tenant isolated" ON public.services
FOR SELECT USING (
    is_active = true
    AND (
        workshop_id = public.current_workshop_id()
        OR public.is_super_admin()
    )
);

DROP POLICY IF EXISTS "Service role can manage services" ON public.services;
DROP POLICY IF EXISTS "Services manage tenant isolated" ON public.services;
CREATE POLICY "Services manage tenant isolated" ON public.services FOR ALL USING (
    workshop_id = public.current_workshop_id()
    AND public.current_user_role() IN ('admin', 'super_admin')
)
WITH CHECK (
    workshop_id = public.current_workshop_id()
    AND public.current_user_role() IN ('admin', 'super_admin')
);

-- ─── Profiles (one-to-one with auth.users) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.profiles (
    id                    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name             TEXT,
    phone                 TEXT,
    role                  TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client', 'admin', 'super_admin')),
    onboarding_completed  BOOLEAN NOT NULL DEFAULT false,
    workshop_id           UUID REFERENCES public.workshops(id) ON DELETE SET NULL,
    company_name          TEXT,
    logo_url              TEXT,
    address               TEXT,
    whatsapp_number       TEXT,
    vat_number            TEXT,
    registration_number   TEXT,
    bank_name             TEXT,
    account_holder        TEXT,
    account_number        TEXT,
    branch_code           TEXT,
    hourly_rate           NUMERIC,
    callout_fee           NUMERIC,
    diagnostic_fee        NUMERIC,
    terms_conditions      TEXT,
    default_deposit_percent NUMERIC,
    alternate_phone       TEXT,
    physical_address      TEXT,
    prefers_whatsapp      BOOLEAN DEFAULT true,
    service_reminders_opt_in BOOLEAN DEFAULT true,
    client_status         TEXT DEFAULT 'active',
    internal_notes        TEXT,
    created_at            TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at            TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_client_status_check;
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('client', 'admin', 'super_admin'));
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_client_status_check CHECK (client_status IS NULL OR client_status IN ('active', 'vip', 'blacklisted'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Profiles tenant isolated" ON public.profiles;
DROP POLICY IF EXISTS "Profiles insert own" ON public.profiles;
DROP POLICY IF EXISTS "Profiles update own or admin" ON public.profiles;
DROP POLICY IF EXISTS "Profiles delete own" ON public.profiles;

CREATE POLICY "Profiles tenant isolated" ON public.profiles
FOR SELECT USING (
    auth.uid() = id
    OR (
        public.current_user_role() = 'admin'
        AND workshop_id = public.current_workshop_id()
    )
    OR public.is_super_admin()
);

CREATE POLICY "Profiles insert own" ON public.profiles
FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "Profiles update own or admin" ON public.profiles
FOR UPDATE USING (
    auth.uid() = id
    OR (
        public.current_user_role() = 'admin'
        AND workshop_id = public.current_workshop_id()
    )
    OR public.is_super_admin()
);

CREATE POLICY "Profiles delete own" ON public.profiles
FOR DELETE USING (auth.uid() = id);

-- ─── Vehicles ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.vehicles (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    workshop_id   UUID REFERENCES public.workshops(id) ON DELETE CASCADE,
    make          TEXT NOT NULL,
    model         TEXT NOT NULL,
    year          INT NOT NULL CHECK (year >= 1900 AND year <= 2030),
    license_plate TEXT,
    mileage       TEXT,
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can insert own vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can update own vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can delete own vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Vehicles tenant isolated" ON public.vehicles;
DROP POLICY IF EXISTS "Vehicles insert tenant isolated" ON public.vehicles;
DROP POLICY IF EXISTS "Vehicles update tenant isolated" ON public.vehicles;
DROP POLICY IF EXISTS "Vehicles delete tenant isolated" ON public.vehicles;

CREATE POLICY "Vehicles tenant isolated" ON public.vehicles
FOR SELECT USING (
    user_id = auth.uid()
    OR (
        public.current_user_role() = 'admin'
        AND workshop_id = public.current_workshop_id()
    )
    OR public.is_super_admin()
);

CREATE POLICY "Vehicles insert tenant isolated" ON public.vehicles
FOR INSERT WITH CHECK (workshop_id = public.current_workshop_id());

CREATE POLICY "Vehicles update tenant isolated" ON public.vehicles
FOR UPDATE USING (
    user_id = auth.uid()
    AND workshop_id = public.current_workshop_id()
);

CREATE POLICY "Vehicles delete tenant isolated" ON public.vehicles
FOR DELETE USING (
    user_id = auth.uid()
    AND workshop_id = public.current_workshop_id()
);

-- ─── Quotes ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.quotes (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quote_token         UUID DEFAULT gen_random_uuid() UNIQUE,
    user_id             UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    workshop_id         UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    customer_name       TEXT NOT NULL,
    customer_email      TEXT,
    customer_phone      TEXT NOT NULL,
    vehicle_year        INT,
    vehicle_make        TEXT,
    vehicle_model       TEXT,
    service_type        TEXT,
    description         TEXT NOT NULL,
    estimated_quote     NUMERIC,
    status              TEXT DEFAULT 'pending',
    notes               TEXT,
    pdf_url             TEXT,
    whatsapp_sent_at    TIMESTAMP WITH TIME ZONE,
    whatsapp_message_id TEXT,
    created_at          TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    deleted_at          TIMESTAMP WITH TIME ZONE,
    quote_number        VARCHAR,
    line_items          JSONB NOT NULL DEFAULT '[]'::jsonb,
    discount_percent    NUMERIC NOT NULL DEFAULT 0,
    subtotal            NUMERIC NOT NULL DEFAULT 0,
    total               NUMERIC NOT NULL DEFAULT 0,
    source              VARCHAR DEFAULT 'request',
    CONSTRAINT quotes_status_check CHECK (status IN ('draft', 'pending', 'sent', 'accepted', 'declined', 'completed', 'cancelled'))
);

ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own quotes" ON public.quotes;
DROP POLICY IF EXISTS "Anyone can submit a quote" ON public.quotes;
DROP POLICY IF EXISTS "Service role can manage quotes" ON public.quotes;
DROP POLICY IF EXISTS "Quotes tenant isolated" ON public.quotes;
DROP POLICY IF EXISTS "Quotes insert tenant isolated" ON public.quotes;
DROP POLICY IF EXISTS "Quotes update tenant isolated" ON public.quotes;
DROP POLICY IF EXISTS "Quotes delete tenant isolated" ON public.quotes;

CREATE POLICY "Quotes tenant isolated" ON public.quotes
FOR SELECT USING (
    workshop_id = public.current_workshop_id()
    AND (
        public.current_user_role() IN ('admin', 'super_admin')
        OR user_id = auth.uid()
    )
);

CREATE POLICY "Quotes insert tenant isolated" ON public.quotes
FOR INSERT WITH CHECK (
    workshop_id IS NOT NULL
    AND workshop_id = public.current_workshop_id()
);

CREATE POLICY "Quotes update tenant isolated" ON public.quotes
FOR UPDATE USING (
    workshop_id = public.current_workshop_id()
    AND (
        public.current_user_role() IN ('admin', 'super_admin')
        OR user_id = auth.uid()
    )
);

CREATE POLICY "Quotes delete tenant isolated" ON public.quotes
FOR DELETE USING (
    workshop_id = public.current_workshop_id()
    AND public.current_user_role() IN ('admin', 'super_admin')
);

-- ─── Reviews ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.reviews (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    workshop_id      UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    quote_id         UUID REFERENCES public.quotes(id) ON DELETE SET NULL,
    rating           INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment          TEXT,
    customer_name    TEXT NOT NULL,
    customer_email   TEXT,
    status           TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    moderation_notes TEXT,
    approved_at      TIMESTAMP WITH TIME ZONE,
    deleted_at       TIMESTAMP WITH TIME ZONE,
    created_at       TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read approved reviews" ON public.reviews;
DROP POLICY IF EXISTS "Anyone can submit a review" ON public.reviews;
DROP POLICY IF EXISTS "Service role can update reviews" ON public.reviews;
DROP POLICY IF EXISTS "Admins can update reviews" ON public.reviews;
DROP POLICY IF EXISTS "Admins can delete reviews" ON public.reviews;
DROP POLICY IF EXISTS "Reviews read tenant isolated" ON public.reviews;
DROP POLICY IF EXISTS "Reviews insert tenant isolated" ON public.reviews;
DROP POLICY IF EXISTS "Reviews admin tenant isolated" ON public.reviews;

CREATE POLICY "Reviews read tenant isolated" ON public.reviews
FOR SELECT USING (
    status = 'approved'
    AND deleted_at IS NULL
    AND (
        workshop_id = public.current_workshop_id()
        OR public.is_super_admin()
    )
);

CREATE POLICY "Reviews insert tenant isolated" ON public.reviews
FOR INSERT WITH CHECK (
    workshop_id = public.current_workshop_id()
);

CREATE POLICY "Reviews admin tenant isolated" ON public.reviews
FOR ALL USING (
    workshop_id = public.current_workshop_id()
    AND public.current_user_role() IN ('admin', 'super_admin')
);

-- ─── Invoices ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.invoices (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    workshop_id      UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    quote_id         UUID REFERENCES public.quotes(id) ON DELETE SET NULL,
    invoice_number   VARCHAR UNIQUE,
    customer_name    VARCHAR NOT NULL,
    customer_email   VARCHAR,
    customer_phone   VARCHAR,
    vehicle_year     INTEGER,
    vehicle_make     VARCHAR,
    vehicle_model    VARCHAR,
    service_type     VARCHAR,
    description      TEXT,
    line_items       JSONB NOT NULL DEFAULT '[]'::jsonb,
    discount_percent NUMERIC NOT NULL DEFAULT 0,
    subtotal         NUMERIC NOT NULL DEFAULT 0,
    total            NUMERIC NOT NULL DEFAULT 0,
    payment_method   VARCHAR,
    status           VARCHAR DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid', 'cancelled')),
    notes            TEXT,
    created_at       TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    deleted_at       TIMESTAMPTZ
);

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own invoices" ON public.invoices;
DROP POLICY IF EXISTS "Service role can manage invoices" ON public.invoices;
DROP POLICY IF EXISTS "Invoices tenant isolated" ON public.invoices;
DROP POLICY IF EXISTS "Invoices modify tenant isolated" ON public.invoices;

CREATE POLICY "Invoices tenant isolated" ON public.invoices
FOR SELECT USING (
    workshop_id = public.current_workshop_id()
    AND (
        public.current_user_role() IN ('admin', 'super_admin')
        OR user_id = auth.uid()
    )
);

CREATE POLICY "Invoices modify tenant isolated" ON public.invoices
FOR ALL USING (
    workshop_id = public.current_workshop_id()
    AND public.current_user_role() IN ('admin', 'super_admin')
);

-- ─── FAQs (global — super_admin managed) ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.faqs (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id   UUID REFERENCES public.workshops(id) ON DELETE CASCADE,
    question      TEXT NOT NULL,
    answer        TEXT NOT NULL,
    category      TEXT DEFAULT 'general',
    display_order INT DEFAULT 0,
    is_active     BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.faqs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read active FAQs" ON public.faqs;
DROP POLICY IF EXISTS "Admins can manage FAQs" ON public.faqs;
DROP POLICY IF EXISTS "FAQs manage super admin" ON public.faqs;
DROP POLICY IF EXISTS "FAQs read global" ON public.faqs;
DROP POLICY IF EXISTS "FAQs read scoped" ON public.faqs;

CREATE POLICY "FAQs read scoped" ON public.faqs
FOR SELECT USING (
  is_active = true
  AND (
    auth.uid() IS NULL
    OR workshop_id = public.current_workshop_id()
    OR workshop_id IS NULL
    OR public.is_super_admin()
  )
);

CREATE POLICY "FAQs manage staff" ON public.faqs FOR ALL USING (
  public.current_user_role() IN ('admin', 'super_admin')
  AND (public.current_workshop_id() = workshop_id OR public.is_super_admin())
);

-- ─── Notifications (tenant-isolated) ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notifications (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    workshop_id  UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    type         TEXT NOT NULL CHECK (type IN ('quote', 'appointment', 'lead', 'review', 'work_order')),
    reference_id UUID,
    title        TEXT NOT NULL,
    message      TEXT,
    is_read      BOOLEAN NOT NULL DEFAULT false,
    created_at   TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Service role can manage notifications" ON public.notifications;
DROP POLICY IF EXISTS "Notifications tenant isolated" ON public.notifications;
DROP POLICY IF EXISTS "Notifications update tenant isolated" ON public.notifications;

CREATE POLICY "Notifications tenant isolated" ON public.notifications
FOR SELECT USING (
    workshop_id = public.current_workshop_id()
    AND (
        user_id = auth.uid()
        OR public.current_user_role() IN ('admin', 'super_admin')
    )
);

CREATE POLICY "Notifications update tenant isolated" ON public.notifications
FOR UPDATE USING (
    workshop_id = public.current_workshop_id()
    AND user_id = auth.uid()
);

-- ─── Notification Helpers ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_admin_ids(p_workshop_id UUID)
RETURNS TABLE(id UUID) AS $$
BEGIN
    IF p_workshop_id IS NULL THEN
        RETURN;
    END IF;
    RETURN QUERY SELECT p.id FROM public.profiles p
    WHERE p.role = 'admin' AND p.workshop_id = p_workshop_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.notify_admins(
    p_workshop_id UUID,
    p_type TEXT,
    p_reference_id UUID,
    p_title TEXT,
    p_message TEXT DEFAULT NULL
)
RETURNS void AS $$
DECLARE
    admin_id UUID;
BEGIN
    IF p_workshop_id IS NULL THEN
        RETURN;
    END IF;
    FOR admin_id IN SELECT id FROM public.get_admin_ids(p_workshop_id)
    LOOP
        INSERT INTO public.notifications (user_id, workshop_id, type, reference_id, title, message)
        VALUES (admin_id, p_workshop_id, p_type, p_reference_id, p_title, p_message);
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.cleanup_old_notifications()
RETURNS void AS $$
BEGIN
    DELETE FROM public.notifications WHERE created_at < NOW() - INTERVAL '60 days';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.notify_user(
    p_user_id UUID,
    p_workshop_id UUID,
    p_type TEXT,
    p_reference_id UUID,
    p_title TEXT,
    p_message TEXT DEFAULT NULL
)
RETURNS void AS $$
BEGIN
    IF p_workshop_id IS NULL THEN
        RETURN;
    END IF;
    INSERT INTO public.notifications (user_id, workshop_id, type, reference_id, title, message)
    VALUES (p_user_id, p_workshop_id, p_type, p_reference_id, p_title, p_message);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── Notification Triggers ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.on_quote_insert_notify()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_quote_insert_notification ON public.quotes;
CREATE TRIGGER on_quote_insert_notification
    AFTER INSERT ON public.quotes
    FOR EACH ROW EXECUTE FUNCTION public.on_quote_insert_notify();

CREATE OR REPLACE FUNCTION public.on_quote_accepted_notify()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_quote_update_notification ON public.quotes;
CREATE TRIGGER on_quote_update_notification
    AFTER UPDATE ON public.quotes
    FOR EACH ROW EXECUTE FUNCTION public.on_quote_accepted_notify();

CREATE OR REPLACE FUNCTION public.on_appointment_insert_notify()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_appointment_insert_notification ON public.appointments;
CREATE TRIGGER on_appointment_insert_notification
    AFTER INSERT ON public.appointments
    FOR EACH ROW EXECUTE FUNCTION public.on_appointment_insert_notify();

CREATE OR REPLACE FUNCTION public.on_appointment_cancelled_notify()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_appointment_update_notification ON public.appointments;
CREATE TRIGGER on_appointment_update_notification
    AFTER UPDATE ON public.appointments
    FOR EACH ROW EXECUTE FUNCTION public.on_appointment_cancelled_notify();

CREATE OR REPLACE FUNCTION public.on_appointment_proposed_notify()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_appointment_proposed_notification ON public.appointments;
CREATE TRIGGER on_appointment_proposed_notification
    AFTER UPDATE ON public.appointments
    FOR EACH ROW EXECUTE FUNCTION public.on_appointment_proposed_notify();

CREATE OR REPLACE FUNCTION public.on_appointment_confirmed_notify()
RETURNS TRIGGER AS $$
DECLARE
    customer_name TEXT;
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_appointment_confirmed_notification ON public.appointments;
CREATE TRIGGER on_appointment_confirmed_notification
    AFTER UPDATE ON public.appointments
    FOR EACH ROW EXECUTE FUNCTION public.on_appointment_confirmed_notify();

CREATE OR REPLACE FUNCTION public.on_appointment_declined_proposal_notify()
RETURNS TRIGGER AS $$
DECLARE
    customer_name TEXT;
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_appointment_declined_proposal_notification ON public.appointments;
CREATE TRIGGER on_appointment_declined_proposal_notification
    AFTER UPDATE ON public.appointments
    FOR EACH ROW EXECUTE FUNCTION public.on_appointment_declined_proposal_notify();

CREATE OR REPLACE FUNCTION public.on_review_insert_notify()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_review_insert_notification ON public.reviews;
CREATE TRIGGER on_review_insert_notification
    AFTER INSERT ON public.reviews
    FOR EACH ROW EXECUTE FUNCTION public.on_review_insert_notify();

-- ─── Receipts ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.receipts (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id    UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    user_id        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    quote_id       UUID REFERENCES public.quotes(id) ON DELETE SET NULL,
    invoice_number TEXT,
    amount_paid    NUMERIC NOT NULL,
    payment_method TEXT,
    job_date       DATE NOT NULL,
    notes          TEXT,
    source         TEXT DEFAULT 'system',
    customer_name  TEXT,
    created_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    deleted_at     TIMESTAMP WITH TIME ZONE
);

ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  ALTER TABLE public.receipts ADD CONSTRAINT receipts_payment_method_check CHECK (payment_method IS NULL OR payment_method IN ('Cash', 'Card', 'EFT'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DROP POLICY IF EXISTS "Users can view own receipts" ON public.receipts;
DROP POLICY IF EXISTS "Service role can manage receipts" ON public.receipts;
DROP POLICY IF EXISTS "Receipts tenant isolated" ON public.receipts;
DROP POLICY IF EXISTS "Receipts manage tenant scoped" ON public.receipts;
DROP POLICY IF EXISTS "Receipts update tenant isolated" ON public.receipts;

CREATE POLICY "Receipts tenant isolated" ON public.receipts
FOR SELECT USING (
  workshop_id = public.current_workshop_id()
  AND (auth.uid() = user_id OR public.current_user_role() IN ('admin', 'super_admin'))
);

CREATE POLICY "Receipts manage tenant scoped" ON public.receipts
FOR ALL USING (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
)
WITH CHECK (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
);

ALTER TABLE public.receipts
  ADD COLUMN IF NOT EXISTS amount_paid NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS job_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS customer_name TEXT;

-- ─── Expenses ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.expenses (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id  UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount       NUMERIC NOT NULL CHECK (amount >= 0),
    category     TEXT NOT NULL CHECK (category IN ('Parts', 'Fuel', 'Tools', 'Rent', 'Data', 'Misc')),
    description  TEXT,
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at   TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    deleted_at   TIMESTAMP WITH TIME ZONE
);

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role can manage expenses" ON public.expenses;
DROP POLICY IF EXISTS "Users can view own expenses" ON public.expenses;
DROP POLICY IF EXISTS "Expenses tenant isolated" ON public.expenses;
DROP POLICY IF EXISTS "Expenses manage tenant scoped" ON public.expenses;
DROP POLICY IF EXISTS "Expenses update tenant isolated" ON public.expenses;

CREATE POLICY "Expenses tenant isolated" ON public.expenses
FOR SELECT USING (
  workshop_id = public.current_workshop_id()
  AND (auth.uid() = user_id OR public.current_user_role() IN ('admin', 'super_admin'))
);

CREATE POLICY "Expenses manage tenant scoped" ON public.expenses
FOR ALL USING (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
)
WITH CHECK (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
);

-- ─── Leads ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.leads (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id     UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    name            TEXT,
    phone           TEXT,
    email           TEXT,
    vehicle_details TEXT,
    notes           TEXT,
    status          VARCHAR DEFAULT 'pending'
      CHECK (status IN ('pending', 'accepted', 'declined')),
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role can manage leads" ON public.leads;

CREATE POLICY "Leads tenant isolated" ON public.leads
FOR ALL USING (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
)
WITH CHECK (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
);

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS status VARCHAR DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined'));

-- ─── SEO Registry ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.seo_registry (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id      UUID REFERENCES public.workshops(id) ON DELETE CASCADE,
    path_url         TEXT NOT NULL,
    page_type        TEXT NOT NULL,
    meta_title       TEXT NOT NULL,
    meta_description TEXT NOT NULL,
    meta_keywords    TEXT,
    h1_heading       TEXT,
    province         TEXT,
    city             TEXT,
    suburb           TEXT,
    is_active        BOOLEAN DEFAULT true,
    created_at       TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at       TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE NULLS NOT DISTINCT (workshop_id, path_url)
);

ALTER TABLE public.seo_registry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read active SEO entries" ON public.seo_registry;
DROP POLICY IF EXISTS "Service role can manage SEO entries" ON public.seo_registry;
DROP POLICY IF EXISTS "SEO read public" ON public.seo_registry;
DROP POLICY IF EXISTS "SEO manage super admin" ON public.seo_registry;

CREATE POLICY "SEO read public" ON public.seo_registry
FOR SELECT USING (is_active = true);

CREATE POLICY "SEO manage super admin" ON public.seo_registry
FOR ALL USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- ─── SEO Locations ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.seo_locations (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id      UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    city             TEXT NOT NULL,
    suburb           TEXT NOT NULL,
    province         TEXT NOT NULL,
    meta_title       TEXT NOT NULL,
    meta_description TEXT NOT NULL,
    h1_heading       TEXT NOT NULL,
    content_body     TEXT NOT NULL,
    is_active        BOOLEAN DEFAULT true,
    created_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE(workshop_id, province, city, suburb)
);

ALTER TABLE public.seo_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read active SEO locations" ON public.seo_locations;
DROP POLICY IF EXISTS "Service role can manage SEO locations" ON public.seo_locations;
DROP POLICY IF EXISTS "SEO locations manage super admin" ON public.seo_locations;

CREATE POLICY "SEO locations read public" ON public.seo_locations
FOR SELECT USING (is_active = true);

CREATE POLICY "SEO locations manage super admin" ON public.seo_locations
FOR ALL USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- ─── Analytics ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.analytics (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id   UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    month         INT NOT NULL CHECK (month >= 1 AND month <= 12),
    year          INT NOT NULL,
    total_revenue NUMERIC,
    total_jobs    INT,
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(workshop_id, user_id, month, year)
);

ALTER TABLE public.analytics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own analytics" ON public.analytics;
CREATE POLICY "Users can view own analytics" ON public.analytics FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role can manage analytics" ON public.analytics;
CREATE POLICY "Service role can manage analytics" ON public.analytics FOR ALL USING (auth.role() = 'service_role');

-- ─── Appointments (Jobs) ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.appointments (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id    UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    user_id        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    quote_id       UUID REFERENCES public.quotes(id) ON DELETE SET NULL,
    service_type   TEXT NOT NULL,
    scheduled_date DATE NOT NULL,
    scheduled_time TEXT,
    duration_minutes INTEGER DEFAULT 60,
    status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'proposed', 'confirmed', 'completed', 'cancelled')),
    customer_name  TEXT,
    notes          TEXT,
    proposed_date  DATE,
    proposed_time  TEXT,
    proposed_notes TEXT,
    created_at     TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at     TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS customer_name TEXT;

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own appointments" ON public.appointments;
DROP POLICY IF EXISTS "Service role can manage appointments" ON public.appointments;
DROP POLICY IF EXISTS "Admins can view all appointments" ON public.appointments;
DROP POLICY IF EXISTS "Appointments tenant isolated" ON public.appointments;
DROP POLICY IF EXISTS "Appointments insert tenant isolated" ON public.appointments;
DROP POLICY IF EXISTS "Appointments update tenant isolated" ON public.appointments;
DROP POLICY IF EXISTS "Appointments update own" ON public.appointments;
DROP POLICY IF EXISTS "Appointments delete tenant isolated" ON public.appointments;

CREATE POLICY "Appointments tenant isolated" ON public.appointments
FOR SELECT USING (workshop_id = public.current_workshop_id() AND (public.current_user_role() IN ('admin', 'super_admin') OR user_id = auth.uid()));

CREATE POLICY "Appointments insert tenant isolated" ON public.appointments
FOR INSERT WITH CHECK (workshop_id IS NOT NULL AND workshop_id = public.current_workshop_id());

CREATE POLICY "Appointments update tenant isolated" ON public.appointments
FOR UPDATE USING (workshop_id = public.current_workshop_id() AND public.current_user_role() IN ('admin', 'super_admin'));

CREATE POLICY "Appointments update own" ON public.appointments
FOR UPDATE USING (user_id = auth.uid());

CREATE POLICY "Appointments delete tenant isolated" ON public.appointments
FOR DELETE USING (workshop_id = public.current_workshop_id() AND public.current_user_role() IN ('admin', 'super_admin'));

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS duration_minutes INTEGER DEFAULT 60;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS proposed_date DATE;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS proposed_time TEXT;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS proposed_notes TEXT;

-- Update status constraint to include 'proposed'
ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS appointments_status_check;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_status_check
  CHECK (status IN ('pending', 'proposed', 'confirmed', 'completed', 'cancelled'));

-- ─── Work Orders (Workshop Engine) ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.work_orders (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id              UUID REFERENCES public.workshops(id) ON DELETE CASCADE,
    quote_id                 UUID NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
    appointment_id           UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
    status                   TEXT NOT NULL DEFAULT 'checked_in' CHECK (status IN ('checked_in', 'in_progress', 'awaiting_parts', 'revision_pending', 'ready_for_pickup', 'completed')),
    mechanic_notes           TEXT,
    client_visible_notes     TEXT,
    additional_work_items    JSONB NOT NULL DEFAULT '[]'::jsonb,
    additional_work_total    NUMERIC NOT NULL DEFAULT 0,
    revision_approved        BOOLEAN,
    revision_responded_at    TIMESTAMP WITH TIME ZONE,
    started_at               TIMESTAMP WITH TIME ZONE,
    completed_at             TIMESTAMP WITH TIME ZONE,
    created_at               TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at               TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.work_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can view own work orders" ON public.work_orders;
DROP POLICY IF EXISTS "Admins can manage work orders" ON public.work_orders;
DROP POLICY IF EXISTS "Service role full access on work orders" ON public.work_orders;

CREATE POLICY "Work orders tenant isolated" ON public.work_orders
FOR SELECT USING (workshop_id = public.current_workshop_id() AND (public.current_user_role() IN ('admin', 'super_admin') OR EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = work_orders.quote_id AND q.user_id = auth.uid())));

CREATE POLICY "Work orders modify tenant isolated" ON public.work_orders
FOR ALL USING (workshop_id = public.current_workshop_id() AND public.current_user_role() IN ('admin', 'super_admin'));

CREATE POLICY "Work orders update own" ON public.work_orders
FOR UPDATE USING (EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = work_orders.quote_id AND q.user_id = auth.uid()) AND workshop_id = public.current_workshop_id());

-- ─── Work Order Events (Audit Trail) ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.work_order_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id     UUID REFERENCES public.workshops(id) ON DELETE CASCADE,
    work_order_id   UUID NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,
    event_type      TEXT NOT NULL CHECK (event_type IN ('status_change', 'revision_submitted', 'revision_accepted', 'revision_declined', 'note_added')),
    old_status      TEXT,
    new_status      TEXT,
    notes           TEXT,
    created_by      UUID REFERENCES public.profiles(id),
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.work_order_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can view own work order events" ON public.work_order_events;
CREATE POLICY "Clients can view own work order events" ON public.work_order_events
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.work_orders wo
      JOIN public.quotes q ON q.id = wo.quote_id
      WHERE wo.id = work_order_events.work_order_id AND q.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admins can manage work order events" ON public.work_order_events;
CREATE POLICY "Admins can manage work order events" ON public.work_order_events
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Service role full access on work order events" ON public.work_order_events;
CREATE POLICY "Service role full access on work order events" ON public.work_order_events
  FOR ALL USING (auth.role() = 'service_role');

-- Trigger: Work Order Status Changed (notify client)
CREATE OR REPLACE FUNCTION public.on_work_order_status_notify()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_work_order_status_notification ON public.work_orders;
CREATE TRIGGER on_work_order_status_notification
    AFTER UPDATE ON public.work_orders
    FOR EACH ROW EXECUTE FUNCTION public.on_work_order_status_notify();

-- Trigger: Revision Submitted (notify client)
CREATE OR REPLACE FUNCTION public.on_work_order_revision_notify()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_work_order_revision_notification ON public.work_orders;
CREATE TRIGGER on_work_order_revision_notification
    AFTER UPDATE ON public.work_orders
    FOR EACH ROW EXECUTE FUNCTION public.on_work_order_revision_notify();

-- Trigger: Revision Responded (notify admins)
CREATE OR REPLACE FUNCTION public.on_work_order_revision_response_notify()
RETURNS TRIGGER AS $$
DECLARE
    customer_name TEXT;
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_work_order_revision_response_notification ON public.work_orders;
CREATE TRIGGER on_work_order_revision_response_notification
    AFTER UPDATE ON public.work_orders
    FOR EACH ROW EXECUTE FUNCTION public.on_work_order_revision_response_notify();

-- ─── Working Hours ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.working_hours (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id UUID NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
    day_of_week INT NOT NULL CHECK (day_of_week >= 0 AND day_of_week <= 6),
    start_time  TIME NOT NULL,
    end_time    TIME NOT NULL,
    is_active   BOOLEAN NOT NULL DEFAULT true,
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(workshop_id, day_of_week)
);

ALTER TABLE public.working_hours ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read working hours" ON public.working_hours;
CREATE POLICY "Working hours read public" ON public.working_hours FOR SELECT USING (true);

DROP POLICY IF EXISTS "Service role can manage working hours" ON public.working_hours;
CREATE POLICY "Working hours manage tenant scoped" ON public.working_hours
FOR ALL USING (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
)
WITH CHECK (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
);

-- ─── Blocked Slots ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.blocked_slots (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id     UUID REFERENCES public.workshops(id) ON DELETE CASCADE,
    mechanic_id     UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    start_datetime  TIMESTAMP WITH TIME ZONE NOT NULL,
    end_datetime    TIMESTAMP WITH TIME ZONE NOT NULL,
    reason          TEXT,
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.blocked_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role can manage blocked slots" ON public.blocked_slots;
DROP POLICY IF EXISTS "Admins can read blocked slots" ON public.blocked_slots;
DROP POLICY IF EXISTS "Blocked slots read by workshop" ON public.blocked_slots;
DROP POLICY IF EXISTS "Blocked slots tenant isolated" ON public.blocked_slots;

CREATE POLICY "Blocked slots read by workshop" ON public.blocked_slots
FOR SELECT USING (workshop_id = public.current_workshop_id() OR public.is_super_admin());

CREATE POLICY "Blocked slots tenant isolated" ON public.blocked_slots
FOR ALL USING (workshop_id = public.current_workshop_id() AND public.current_user_role() IN ('admin', 'super_admin'));

-- ─── Auto-create profile row on signup ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ─── Indexes ─────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_quotes_user_id ON public.quotes(user_id);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON public.quotes(status);
CREATE INDEX IF NOT EXISTS idx_quotes_whatsapp_message_id ON public.quotes(whatsapp_message_id);
CREATE INDEX IF NOT EXISTS idx_receipts_user_id ON public.receipts(user_id);
CREATE INDEX IF NOT EXISTS idx_appointments_user_id ON public.appointments(user_id);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON public.appointments(status);
CREATE INDEX IF NOT EXISTS idx_appointments_scheduled_date ON public.appointments(scheduled_date);
-- Prevent duplicate active appointments per quote (one booking at a time)
CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_one_active_per_quote
ON public.appointments(quote_id)
WHERE status IN ('pending', 'proposed', 'confirmed') AND quote_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_work_orders_quote_id ON public.work_orders(quote_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_appointment_id ON public.work_orders(appointment_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_status ON public.work_orders(status);
CREATE INDEX IF NOT EXISTS idx_work_order_events_work_order_id ON public.work_order_events(work_order_id);
CREATE INDEX IF NOT EXISTS idx_seo_registry_path ON public.seo_registry(path_url);
-- Replaced by idx_seo_locations_province_city_suburb below
CREATE INDEX IF NOT EXISTS idx_analytics_user_month_year ON public.analytics(user_id, month, year);
CREATE INDEX IF NOT EXISTS idx_services_category_id ON public.services(category_id);
CREATE INDEX IF NOT EXISTS idx_services_is_active ON public.services(is_active);
CREATE INDEX IF NOT EXISTS idx_leads_created_at ON public.leads(created_at);
CREATE INDEX IF NOT EXISTS idx_leads_status ON public.leads(status);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON public.reviews(status);
CREATE INDEX IF NOT EXISTS idx_vehicles_user_id ON public.vehicles(user_id);
-- CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email); -- table removed
CREATE INDEX IF NOT EXISTS idx_working_hours_day ON public.working_hours(day_of_week);
CREATE INDEX IF NOT EXISTS idx_blocked_slots_mechanic_id ON public.blocked_slots(mechanic_id);
CREATE INDEX IF NOT EXISTS idx_blocked_slots_start_datetime ON public.blocked_slots(start_datetime);
CREATE INDEX IF NOT EXISTS idx_blocked_slots_end_datetime ON public.blocked_slots(end_datetime);
CREATE INDEX IF NOT EXISTS idx_quotes_quote_number ON public.quotes(quote_number);
CREATE INDEX IF NOT EXISTS idx_quotes_source ON public.quotes(source);
CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON public.invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_quote_id ON public.invoices(quote_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_invoice_number ON public.invoices(invoice_number);
CREATE INDEX IF NOT EXISTS idx_faqs_category ON public.faqs(category);
CREATE INDEX IF NOT EXISTS idx_faqs_display_order ON public.faqs(display_order);
CREATE INDEX IF NOT EXISTS idx_faqs_is_active ON public.faqs(is_active);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON public.notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON public.notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_seo_locations_province_city_suburb ON public.seo_locations(province, city, suburb);

-- ─── Admin Check Function ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── Business Settings ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.business_settings (
    workshop_id         UUID PRIMARY KEY REFERENCES public.workshops(id) ON DELETE CASCADE,
    primary_color       TEXT NOT NULL DEFAULT '#3B82F6',
    accent_color        TEXT NOT NULL DEFAULT '#10B981',
    favicon_url         TEXT,
    notification_email  BOOLEAN NOT NULL DEFAULT true,
    notification_push   BOOLEAN NOT NULL DEFAULT true,
    notification_whatsapp BOOLEAN NOT NULL DEFAULT false,
    whatsapp_auto_reply TEXT,
    whatsapp_business_only BOOLEAN NOT NULL DEFAULT false,
    email_display_name  TEXT,
    email_reply_to      TEXT,
    smtp_note           TEXT,
    email_provider      TEXT DEFAULT 'resend',
    email_from          TEXT,
    admin_notification_email TEXT,
    smtp_host           TEXT,
    smtp_port           INT,
    smtp_username       TEXT,
    smtp_password       TEXT,
    smtp_secure         BOOLEAN DEFAULT true,
    -- Website Copy (editable via admin dashboard)
    site_name           TEXT DEFAULT 'Autofields Technics',
    phone               TEXT DEFAULT '+27784802796',
    whatsapp_number     TEXT,
    city                TEXT DEFAULT 'Johannesburg',
    region              TEXT,
    country             TEXT DEFAULT 'ZA',
    currency            TEXT DEFAULT 'ZAR',
    hero_title          TEXT DEFAULT 'Professional Mechanical Care, Wherever You Are',
    hero_description    TEXT DEFAULT 'From emergency roadside assistance to expert workshop repairs in {city}.',
    hero_image_url      TEXT,
    contact_email       TEXT DEFAULT 'info@autofieldstechnics.co.za',
    document_footer     TEXT,
    business_hours      TEXT,
    social_links        JSONB DEFAULT '[]'::jsonb,
    years_experience    TEXT,
    specializations     TEXT[] DEFAULT '{}',
    service_radius      TEXT DEFAULT '50km',
    business_type       TEXT DEFAULT 'mobile and workshop-based',
    experience_tagline  TEXT,
    service_tagline     TEXT DEFAULT 'Mobile + Workshop Service',
    response_time       TEXT DEFAULT '30 minutes',
    nav_links           JSONB DEFAULT '[]'::jsonb,
    footer_show_social  BOOLEAN DEFAULT true,
    footer_show_email   BOOLEAN DEFAULT true,
    footer_show_company_reg BOOLEAN DEFAULT true,
    og_image_url        TEXT,
    font_family         TEXT DEFAULT 'Inter',
    home_page_content   JSONB DEFAULT NULL,
    created_at          TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at          TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read business settings" ON public.business_settings;
DROP POLICY IF EXISTS "Admins can manage business settings" ON public.business_settings;
DROP POLICY IF EXISTS "Business settings read public" ON public.business_settings;

-- Read is now via the public_business_settings view below

CREATE POLICY "Business settings modify tenant isolated" ON public.business_settings
FOR ALL USING (
    (workshop_id = public.current_workshop_id()
     AND public.current_user_role() IN ('admin', 'super_admin'))
    OR public.is_super_admin()
);

ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS site_name TEXT DEFAULT 'Autofields Technics',
  ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '+27784802796',
  ADD COLUMN IF NOT EXISTS city TEXT DEFAULT 'Johannesburg',
  ADD COLUMN IF NOT EXISTS hero_title TEXT DEFAULT 'Professional Mechanical Care, Wherever You Are',
  ADD COLUMN IF NOT EXISTS hero_description TEXT DEFAULT 'From emergency roadside assistance to expert workshop repairs in {city}.',
  ADD COLUMN IF NOT EXISTS contact_email TEXT DEFAULT 'info@autofieldstechnics.co.za',
  ADD COLUMN IF NOT EXISTS document_footer TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS company_name TEXT,
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS vat_number TEXT,
  ADD COLUMN IF NOT EXISTS registration_number TEXT,
  ADD COLUMN IF NOT EXISTS bank_name TEXT,
  ADD COLUMN IF NOT EXISTS account_holder TEXT,
  ADD COLUMN IF NOT EXISTS account_number TEXT,
  ADD COLUMN IF NOT EXISTS branch_code TEXT,
  ADD COLUMN IF NOT EXISTS terms_conditions TEXT,
  ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS callout_fee NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS diagnostic_fee NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS default_deposit_percent NUMERIC(5,2);

-- ─── Text Colors ────────────────────────────────────────────────────────────
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS primary_text_color TEXT DEFAULT '#111827',
  ADD COLUMN IF NOT EXISTS secondary_text_color TEXT DEFAULT '#595959';

-- ─── Expanded Theme Colors ──────────────────────────────────────────────────
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS heading_color TEXT DEFAULT '#111827',
  ADD COLUMN IF NOT EXISTS subtext_color TEXT DEFAULT '#595959',
  ADD COLUMN IF NOT EXISTS hero_bg_color TEXT DEFAULT '#E8E8E8',
  ADD COLUMN IF NOT EXISTS hero_text_color TEXT DEFAULT '#111827';

-- ─── Public Business Settings View ────────────────────────────────────────────
-- Exposes only tenant-safe columns; SMTP credentials are physically excluded.
-- Public and standard admins query this view. Super-admins use the base table.
-- View is security_definer to bypass base table RLS (same access level as before).

CREATE OR REPLACE VIEW public.public_business_settings
WITH (security_invoker = false)
AS
SELECT
  workshop_id, primary_color, accent_color, favicon_url,
  notification_email, notification_push, notification_whatsapp,
  whatsapp_auto_reply, whatsapp_business_only,
  email_display_name, email_reply_to, smtp_note,
  site_name, phone, whatsapp_number, city, region, country, currency,
  hero_title, hero_description, hero_image_url, contact_email,
  document_footer, business_hours, social_links,
  years_experience, specializations, service_radius, business_type,
  experience_tagline, service_tagline, response_time,
  nav_links, footer_show_social, footer_show_email, footer_show_company_reg,
  og_image_url, font_family, home_page_content,
  company_name, logo_url, address,
  vat_number, registration_number, bank_name, account_holder, account_number, branch_code,
  terms_conditions, hourly_rate, callout_fee, diagnostic_fee, default_deposit_percent,
  primary_text_color, secondary_text_color,
  heading_color, subtext_color, hero_bg_color, hero_text_color,
  created_at, updated_at
FROM public.business_settings;

GRANT SELECT ON public.public_business_settings TO anon, authenticated;

REVOKE SELECT ON public.business_settings FROM anon, authenticated;

-- ─── Quote Deposit & Expiry Fields ──────────────────────────────────────────────
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS deposit_percent NUMERIC(5,2);
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS deposit_amount NUMERIC(10,2);
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS expiry_date DATE;

-- ─── Email Logs ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.email_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID REFERENCES public.workshops(id) ON DELETE SET NULL,
  template_key TEXT NOT NULL,
  to_email TEXT NOT NULL,
  from_display TEXT,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'failed')),
  error_message TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can view their workshop email logs" ON public.email_logs
FOR SELECT USING (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
);

CREATE POLICY "Super admins can view all email logs" ON public.email_logs
FOR SELECT USING (public.is_super_admin());

-- ─── Email Templates ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID REFERENCES public.workshops(id) ON DELETE CASCADE,
  template_key TEXT NOT NULL,
  subject TEXT NOT NULL,
  html_body TEXT NOT NULL,
  text_body TEXT,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(workshop_id, template_key)
);

ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can manage their workshop email templates" ON public.email_templates
FOR ALL USING (
  workshop_id = public.current_workshop_id()
  AND public.current_user_role() IN ('admin', 'super_admin')
);

CREATE POLICY "Super admins can manage all templates" ON public.email_templates
FOR ALL USING (public.is_super_admin());

-- ─── Storage RLS Policies ──────────────────────────────────────────────────────
-- Bucket: documents (quote & invoice PDFs — admin only, customer via API route)
CREATE POLICY "Documents read by workshop admin" ON storage.objects FOR SELECT USING (
  bucket_id = 'documents'
  AND auth.role() = 'authenticated'
  AND (public.is_super_admin() OR (storage.foldername(name))[1] = public.current_workshop_id()::text)
);

CREATE POLICY "Documents insert by admin" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'documents'
  AND auth.role() = 'authenticated'
  AND public.current_user_role() IN ('admin', 'super_admin')
);

-- Bucket: logos (workshop branding — public read, admin write)
CREATE POLICY "Logos read public" ON storage.objects FOR SELECT USING (
  bucket_id = 'logos'
);

CREATE POLICY "Logos insert by admin" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'logos'
  AND auth.role() = 'authenticated'
  AND public.current_user_role() IN ('admin', 'super_admin')
);

-- Bucket: assets (website images — public read, workshop-scoped write)
CREATE POLICY "Assets read public" ON storage.objects FOR SELECT USING (
  bucket_id = 'assets'
);

CREATE POLICY "Assets insert by admin" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'assets'
  AND auth.role() = 'authenticated'
  AND public.current_user_role() IN ('admin', 'super_admin')
  AND (storage.foldername(name))[1] = public.current_workshop_id()::text
);

CREATE POLICY "Assets update by admin" ON storage.objects FOR UPDATE USING (
  bucket_id = 'assets'
  AND auth.role() = 'authenticated'
  AND public.current_user_role() IN ('admin', 'super_admin')
  AND (storage.foldername(name))[1] = public.current_workshop_id()::text
);

CREATE POLICY "Assets delete by admin" ON storage.objects FOR DELETE USING (
  bucket_id = 'assets'
  AND auth.role() = 'authenticated'
  AND public.current_user_role() IN ('admin', 'super_admin')
  AND (storage.foldername(name))[1] = public.current_workshop_id()::text
);

CREATE POLICY "Assets manage by super admin" ON storage.objects FOR ALL USING (
  bucket_id = 'assets'
  AND public.is_super_admin()
);


-- ═══════════════════════════════════════════════════════════════════════════
-- V2 M1 REFERENCE SNAPSHOT
-- Authoritative forward migrations:
--   supabase/migrations/20261204120000_pre_m1_security_hardening.sql
--   supabase/migrations/20261204121000_v2_store.sql
-- Appended here to keep the repository reference artifact in sync. Do not run
-- this file as a bootstrap against an existing database.
-- ═══════════════════════════════════════════════════════════════════════════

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


-- ═══════════════════════════════════════════════════════════════════════════
-- V2 M3 REFERENCE SNAPSHOT
-- Authoritative forward migration:
--   supabase/migrations/20261204130000_m3_verification_itn_outbox.sql
-- Appended here to keep the repository reference artifact in sync.
-- ═══════════════════════════════════════════════════════════════════════════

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


-- ═══════════════════════════════════════════════════════════════════════════
-- V2 M4 REFERENCE SNAPSHOT
-- Authoritative forward migration:
--   supabase/migrations/20261204140000_m4_reconciliation_expiry.sql
-- Appended here to keep the repository reference artifact in sync.
-- ═══════════════════════════════════════════════════════════════════════════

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
