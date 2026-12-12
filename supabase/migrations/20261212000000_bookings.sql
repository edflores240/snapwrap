-- Bookings: clients request a date from the public business page, the owner confirms or declines.
-- Same rule as the rest of the app: the browser never gets table access for anonymous visitors.
-- Everything public goes through the SECURITY DEFINER functions below, which validate their input.

-- ── Owner settings ──────────────────────────────────────────────────────────
-- { enabled, autoConfirm, weekdays:[0-6], blackout:['YYYY-MM-DD'], minNoticeDays, maxAdvanceDays,
--   maxPerDay, requirePhone, intro }
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS booking_settings jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ── Bookings ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.bookings (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id    uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    -- Lets the client look at (and cancel) their own request without an account
    public_token  uuid        NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    service_id    text,
    service_title text        CHECK (service_title IS NULL OR length(service_title) <= 120),
    event_date    date        NOT NULL,
    start_time    time,
    event_type    text        CHECK (event_type IS NULL OR length(event_type) <= 60),
    guest_count   integer     CHECK (guest_count IS NULL OR guest_count BETWEEN 1 AND 100000),
    location      text        CHECK (location IS NULL OR length(location) <= 200),
    client_name   text        NOT NULL CHECK (length(client_name) BETWEEN 1 AND 80),
    client_email  text        NOT NULL CHECK (length(client_email) <= 200 AND client_email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$'),
    client_phone  text        CHECK (client_phone IS NULL OR length(client_phone) <= 40),
    message       text        CHECK (message IS NULL OR length(message) <= 1500),
    owner_notes   text        CHECK (owner_notes IS NULL OR length(owner_notes) <= 2000),
    status        text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'completed')),
    source        text        NOT NULL DEFAULT 'public' CHECK (source IN ('public', 'manual')),
    event_id      uuid        REFERENCES public.events(id) ON DELETE SET NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bookings_profile_date_idx   ON public.bookings (profile_id, event_date);
CREATE INDEX IF NOT EXISTS bookings_profile_status_idx ON public.bookings (profile_id, status);
CREATE INDEX IF NOT EXISTS bookings_email_idx          ON public.bookings (profile_id, lower(client_email), created_at);

CREATE OR REPLACE FUNCTION public.bookings_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS bookings_touch ON public.bookings;
CREATE TRIGGER bookings_touch BEFORE UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.bookings_touch();

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bookings_owner_all ON public.bookings;
CREATE POLICY bookings_owner_all ON public.bookings FOR ALL TO authenticated
    USING (profile_id = auth.uid())
    WITH CHECK (profile_id = auth.uid());
-- (no anon policy at all: visitors only get the functions below)

-- ── Helpers ─────────────────────────────────────────────────────────────────

-- The owner's settings with defaults filled in
CREATE OR REPLACE FUNCTION public.booking_cfg(p_profile uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_build_object(
        'enabled',        coalesce((s->>'enabled')::boolean, false),
        'autoConfirm',    coalesce((s->>'autoConfirm')::boolean, false),
        'weekdays',       CASE WHEN jsonb_typeof(s->'weekdays') = 'array' THEN s->'weekdays' ELSE '[0,1,2,3,4,5,6]'::jsonb END,
        'blackout',       CASE WHEN jsonb_typeof(s->'blackout') = 'array' THEN s->'blackout' ELSE '[]'::jsonb END,
        'minNoticeDays',  least(greatest(coalesce((s->>'minNoticeDays')::int, 2), 0), 365),
        'maxAdvanceDays', least(greatest(coalesce((s->>'maxAdvanceDays')::int, 365), 1), 730),
        'maxPerDay',      least(greatest(coalesce((s->>'maxPerDay')::int, 1), 1), 20),
        'requirePhone',   coalesce((s->>'requirePhone')::boolean, false),
        'intro',          left(coalesce(s->>'intro', ''), 600)
    )
    FROM (SELECT coalesce(booking_settings, '{}'::jsonb) AS s FROM public.profiles WHERE id = p_profile) x
$$;

-- Is this day taken, closed or off-limits (ignoring the notice window)?
CREATE OR REPLACE FUNCTION public.booking_day_blocked(p_profile uuid, p_day date, p_cfg jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT
        NOT (p_cfg->'weekdays') @> to_jsonb(extract(dow FROM p_day)::int)
        OR (p_cfg->'blackout') @> to_jsonb(to_char(p_day, 'YYYY-MM-DD'))
        OR (SELECT count(*) FROM public.bookings b
             WHERE b.profile_id = p_profile AND b.event_date = p_day AND b.status = 'confirmed')
           >= (p_cfg->>'maxPerDay')::int
$$;

-- ── Public API ──────────────────────────────────────────────────────────────

-- What the booking form needs to know about a business (no personal data)
CREATE OR REPLACE FUNCTION public.booking_public_config(p_username text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_id uuid; v_cfg jsonb;
BEGIN
    SELECT id INTO v_id FROM public.profiles WHERE username = lower(p_username);
    IF v_id IS NULL THEN RETURN NULL; END IF;
    v_cfg := public.booking_cfg(v_id);
    RETURN v_cfg - 'autoConfirm';
END $$;

-- Days in a range that cannot be booked (closed days, full days, blackout)
CREATE OR REPLACE FUNCTION public.booking_unavailable_days(p_username text, p_from date, p_to date) RETURNS SETOF date
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_id uuid; v_cfg jsonb; d date;
BEGIN
    SELECT id INTO v_id FROM public.profiles WHERE username = lower(p_username);
    IF v_id IS NULL THEN RETURN; END IF;
    v_cfg := public.booking_cfg(v_id);
    IF NOT (v_cfg->>'enabled')::boolean THEN RETURN; END IF;
    IF p_to < p_from OR p_to - p_from > 400 THEN RETURN; END IF;
    FOR d IN SELECT generate_series(p_from, p_to, interval '1 day')::date LOOP
        IF public.booking_day_blocked(v_id, d, v_cfg) THEN RETURN NEXT d; END IF;
    END LOOP;
END $$;

-- A client asks for a date. Always validated here, never trusted from the browser.
CREATE OR REPLACE FUNCTION public.submit_booking(
    p_username text, p_service_id text, p_service_title text, p_event_date date, p_start_time time,
    p_event_type text, p_guest_count integer, p_location text,
    p_name text, p_email text, p_phone text, p_message text,
    p_website text DEFAULT ''   -- honeypot: real people leave it empty
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_id uuid; v_cfg jsonb; v_email text := lower(btrim(coalesce(p_email, '')));
    v_status text := 'pending'; v_row public.bookings;
BEGIN
    IF coalesce(p_website, '') <> '' THEN RAISE EXCEPTION 'rejected' USING ERRCODE = 'P0001'; END IF;
    SELECT id INTO v_id FROM public.profiles WHERE username = lower(coalesce(p_username, ''));
    IF v_id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001'; END IF;
    -- One submission at a time per business: capacity and rate checks below must not race
    PERFORM pg_advisory_xact_lock(hashtext('booking:' || v_id::text));
    v_cfg := public.booking_cfg(v_id);
    IF NOT (v_cfg->>'enabled')::boolean THEN RAISE EXCEPTION 'bookings_closed' USING ERRCODE = 'P0001'; END IF;

    -- Per-business flood limits (made-up emails would otherwise get past the per-email limit)
    IF (SELECT count(*) FROM public.bookings WHERE profile_id = v_id AND source = 'public' AND created_at > now() - interval '1 hour') >= 15
       OR (SELECT count(*) FROM public.bookings WHERE profile_id = v_id AND status = 'pending') >= 100 THEN
        RAISE EXCEPTION 'too_many_requests' USING ERRCODE = 'P0001';
    END IF;

    IF p_event_date IS NULL
       OR p_event_date < current_date + (v_cfg->>'minNoticeDays')::int
       OR p_event_date > current_date + (v_cfg->>'maxAdvanceDays')::int THEN
        RAISE EXCEPTION 'date_out_of_range' USING ERRCODE = 'P0001';
    END IF;
    IF public.booking_day_blocked(v_id, p_event_date, v_cfg) THEN RAISE EXCEPTION 'date_unavailable' USING ERRCODE = 'P0001'; END IF;

    IF length(btrim(coalesce(p_name, ''))) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE = 'P0001'; END IF;
    IF length(v_email) > 200 OR v_email !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$' THEN RAISE EXCEPTION 'invalid_email' USING ERRCODE = 'P0001'; END IF;
    IF (v_cfg->>'requirePhone')::boolean AND length(btrim(coalesce(p_phone, ''))) < 6 THEN RAISE EXCEPTION 'phone_required' USING ERRCODE = 'P0001'; END IF;
    IF length(coalesce(p_phone, '')) > 40 OR length(coalesce(p_message, '')) > 1500 OR length(coalesce(p_location, '')) > 200
       OR length(coalesce(p_event_type, '')) > 60 OR length(coalesce(p_service_title, '')) > 120 OR length(coalesce(p_service_id, '')) > 80 THEN
        RAISE EXCEPTION 'too_long' USING ERRCODE = 'P0001';
    END IF;
    IF p_guest_count IS NOT NULL AND p_guest_count NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'invalid_guest_count' USING ERRCODE = 'P0001'; END IF;

    -- At most 3 requests per email per business per day, and no repeat of an open request for the same date
    IF (SELECT count(*) FROM public.bookings WHERE profile_id = v_id AND lower(client_email) = v_email AND created_at > now() - interval '24 hours') >= 3 THEN
        RAISE EXCEPTION 'too_many_requests' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.bookings WHERE profile_id = v_id AND lower(client_email) = v_email AND event_date = p_event_date AND status IN ('pending', 'confirmed')) THEN
        RAISE EXCEPTION 'duplicate_request' USING ERRCODE = 'P0001';
    END IF;

    IF (v_cfg->>'autoConfirm')::boolean THEN v_status := 'confirmed'; END IF;

    INSERT INTO public.bookings (profile_id, service_id, service_title, event_date, start_time, event_type, guest_count, location,
                                 client_name, client_email, client_phone, message, status, source)
    VALUES (v_id, nullif(btrim(p_service_id), ''), nullif(btrim(p_service_title), ''), p_event_date, p_start_time,
            nullif(btrim(p_event_type), ''), p_guest_count, nullif(btrim(p_location), ''),
            btrim(p_name), v_email, nullif(btrim(p_phone), ''), nullif(btrim(p_message), ''), v_status, 'public')
    RETURNING * INTO v_row;

    RETURN jsonb_build_object('id', v_row.id, 'token', v_row.public_token, 'status', v_row.status);
END $$;

-- The client's own view of their request, found by the secret link
CREATE OR REPLACE FUNCTION public.get_booking_by_token(p_token uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_build_object(
        'status', b.status, 'service_title', b.service_title, 'event_date', b.event_date, 'start_time', b.start_time,
        'event_type', b.event_type, 'guest_count', b.guest_count, 'location', b.location,
        'client_name', b.client_name, 'message', b.message, 'created_at', b.created_at,
        'business_name', coalesce(p.business_name, p.username), 'username', p.username,
        'can_cancel', (b.status = 'pending' AND b.event_date >= current_date) OR (b.status = 'confirmed' AND b.event_date > current_date)
    )
    FROM public.bookings b JOIN public.profiles p ON p.id = b.profile_id
    WHERE b.public_token = p_token
$$;

CREATE OR REPLACE FUNCTION public.cancel_booking_by_token(p_token uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_status text;
BEGIN
    UPDATE public.bookings SET status = 'cancelled'
     WHERE public_token = p_token AND event_date >= current_date
       AND (status = 'pending' OR (status = 'confirmed' AND event_date > current_date))
    RETURNING status INTO v_status;
    RETURN v_status;   -- null when nothing could be cancelled
END $$;

REVOKE ALL ON FUNCTION public.booking_cfg(uuid), public.booking_day_blocked(uuid, date, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.booking_public_config(text), public.booking_unavailable_days(text, date, date),
    public.submit_booking(text, text, text, date, time, text, integer, text, text, text, text, text, text),
    public.get_booking_by_token(uuid), public.cancel_booking_by_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.booking_public_config(text), public.booking_unavailable_days(text, date, date),
    public.submit_booking(text, text, text, date, time, text, integer, text, text, text, text, text, text),
    public.get_booking_by_token(uuid), public.cancel_booking_by_token(uuid) TO anon, authenticated;
