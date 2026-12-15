-- Operator profile growth loop: guest pages link to the operator, bookings remember where they came from,
-- and the sitemap can list directory-listed businesses. Apply by hand; nothing here runs automatically.
-- Same rule as the rest of the app: the browser reads only through these SECURITY DEFINER functions.

-- Operators can turn the "Photos by <name>" link on guest pages off (on by default).
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS show_operator_link boolean NOT NULL DEFAULT true;

-- Where a booking request came from (guest album, live slideshow, guest camera, directory, profile page).
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS referral text;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_referral_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_referral_check
    CHECK (referral IS NULL OR referral IN ('album', 'live', 'guest', 'explore', 'profile'));

-- Who ran this event? Public name and username only, and only when the operator allows the link.
CREATE OR REPLACE FUNCTION public.event_operator(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_build_object('username', p.username, 'name', coalesce(nullif(btrim(p.business_name), ''), p.username))
    FROM public.events e
    JOIN public.profiles p ON p.id = e.user_id
    WHERE e.slug = left(coalesce(p_slug, ''), 120) AND p.show_operator_link
    LIMIT 1
$$;

-- Directory-listed businesses for the sitemap and city pages: public fields only.
CREATE OR REPLACE FUNCTION public.directory_sitemap() RETURNS TABLE (username text, location text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT p.username, left(p.location, 120), p.created_at
    FROM public.profiles p
    WHERE p.directory_listed
    ORDER BY p.username
    LIMIT 5000
$$;

-- The client's booking link remembers its source once, within 10 minutes of the request.
CREATE OR REPLACE FUNCTION public.set_booking_referral(p_token uuid, p_referral text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    UPDATE public.bookings SET referral = p_referral
     WHERE public_token = p_token AND referral IS NULL
       AND created_at > now() - interval '10 minutes'
       AND p_referral IN ('album', 'live', 'guest', 'explore', 'profile')
$$;

REVOKE ALL ON FUNCTION public.event_operator(text), public.directory_sitemap(), public.set_booking_referral(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_operator(text), public.directory_sitemap(), public.set_booking_referral(uuid, text) TO anon, authenticated;
