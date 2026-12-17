-- Superadmin: see every account, change plans, suspend accounts, lock events and remove photos.
-- Apply by hand; nothing here runs automatically. Then make yourself the superadmin, once:
--
--   INSERT INTO public.platform_admins (user_id)
--   SELECT id FROM auth.users WHERE email = 'YOUR SIGN-IN EMAIL';
--
-- The app has no server, so these rules are the only protection. The tables below cannot be read or written
-- from a browser at all; everything goes through functions that check for a superadmin first.

-- ── Tables ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.account_suspensions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text,
  suspended_at timestamptz NOT NULL DEFAULT now(),
  -- What to switch back on when the suspension is lifted
  restore_events uuid[] NOT NULL DEFAULT '{}',
  restore_listed boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.event_locks (
  event_id uuid PRIMARY KEY REFERENCES public.events(id) ON DELETE CASCADE,
  reason text,
  restore_active boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.admin_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  admin_id uuid,
  action text NOT NULL,
  target text NOT NULL,
  detail text
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_suspensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_admins, public.account_suspensions, public.event_locks, public.admin_log FROM anon, authenticated;

-- ── Checks ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_platform_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.platform_admins WHERE user_id = auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.is_suspended(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.account_suspensions WHERE user_id = p_user)
$$;

CREATE OR REPLACE FUNCTION public.is_event_locked(p_event uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.event_locks WHERE event_id = p_event)
$$;

CREATE OR REPLACE FUNCTION public.event_owner_suspended(p_event uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.events e JOIN public.account_suspensions s ON s.user_id = e.user_id WHERE e.id = p_event)
$$;

CREATE OR REPLACE FUNCTION public.require_platform_admin() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Superadmin only' USING ERRCODE = 'insufficient_privilege';
  END IF;
END $$;

-- What a signed-in operator may know about their own account
CREATE OR REPLACE FUNCTION public.my_account_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'suspended', public.is_suspended(auth.uid()),
    'reason', (SELECT reason FROM public.account_suspensions WHERE user_id = auth.uid()))
$$;

-- ── Holding suspended accounts and locked events down ───────────────────────
-- These only bind requests from the browser; the superadmin functions below run as the table owner.
CREATE OR REPLACE FUNCTION public.hold_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND (public.is_suspended(NEW.user_id) OR public.is_event_locked(NEW.id)) THEN
    NEW.is_active := false;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS events_hold ON public.events;
CREATE TRIGGER events_hold BEFORE INSERT OR UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.hold_event();

CREATE OR REPLACE FUNCTION public.hold_listing() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND public.is_suspended(NEW.id) THEN
    NEW.directory_listed := false;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS profiles_hold_listing ON public.profiles;
CREATE TRIGGER profiles_hold_listing BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.hold_listing();

CREATE OR REPLACE FUNCTION public.refuse_suspended_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF public.is_suspended(NEW.profile_id) THEN
    RAISE EXCEPTION 'This business is not taking bookings';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS bookings_refuse_suspended ON public.bookings;
CREATE TRIGGER bookings_refuse_suspended BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.refuse_suspended_booking();

-- A suspended account's booking page reads as closed (same as the bookings migration, plus one condition)
CREATE OR REPLACE FUNCTION public.booking_cfg(p_profile uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_build_object(
        'enabled',        coalesce((s->>'enabled')::boolean, false) AND NOT public.is_suspended(p_profile),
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

-- RESTRICTIVE: applies on top of every policy that would otherwise show the row
DROP POLICY IF EXISTS photos_hide_suspended ON public.photos;
CREATE POLICY photos_hide_suspended ON public.photos AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (auth.uid() = user_id OR NOT public.event_owner_suspended(event_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS profiles_hide_suspended ON public.profiles;
CREATE POLICY profiles_hide_suspended ON public.profiles AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (auth.uid() = id OR NOT public.is_suspended(id) OR public.is_platform_admin());

-- Removing a photo also removes its files
DROP POLICY IF EXISTS booth_photos_admin_read ON storage.objects;
CREATE POLICY booth_photos_admin_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'booth-photos' AND public.is_platform_admin());
DROP POLICY IF EXISTS booth_photos_admin_delete ON storage.objects;
CREATE POLICY booth_photos_admin_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'booth-photos' AND public.is_platform_admin());

-- ── Superadmin: reading ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_overview() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.require_platform_admin();
  RETURN jsonb_build_object(
    'accounts', (SELECT count(*) FROM public.profiles),
    'new_accounts', (SELECT count(*) FROM public.profiles WHERE created_at > now() - interval '30 days'),
    'paid', (SELECT count(*) FROM public.profiles WHERE subscription_status <> 'free'),
    'suspended', (SELECT count(*) FROM public.account_suspensions),
    'events', (SELECT count(*) FROM public.events),
    'active_events', (SELECT count(*) FROM public.events WHERE is_active),
    'photos', (SELECT count(*) FROM public.photos),
    'new_photos', (SELECT count(*) FROM public.photos WHERE created_at > now() - interval '30 days'),
    'bookings', (SELECT count(*) FROM public.bookings));
END $$;

CREATE OR REPLACE FUNCTION public.admin_accounts(p_search text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE (id uuid, email text, username text, business_name text, plan text, plan_until timestamptz,
               created_at timestamptz, last_sign_in_at timestamptz, events bigint, photos bigint,
               suspended boolean, is_admin boolean, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
BEGIN
  PERFORM public.require_platform_admin();
  RETURN QUERY
    SELECT p.id, u.email::text, p.username, p.business_name, p.subscription_status, p.subscription_period_end,
           p.created_at, u.last_sign_in_at,
           (SELECT count(*) FROM public.events e WHERE e.user_id = p.id),
           (SELECT count(*) FROM public.photos ph JOIN public.events e ON e.id = ph.event_id WHERE e.user_id = p.id),
           EXISTS (SELECT 1 FROM public.account_suspensions s WHERE s.user_id = p.id),
           EXISTS (SELECT 1 FROM public.platform_admins a WHERE a.user_id = p.id),
           count(*) OVER ()
      FROM public.profiles p JOIN auth.users u ON u.id = p.id
     -- strpos, not LIKE: what is typed is searched for as it stands
     WHERE coalesce(p_search, '') = ''
        OR strpos(lower(concat_ws(' ', u.email, p.username, p.business_name)), lower(left(p_search, 100))) > 0
     ORDER BY p.created_at DESC, p.id
     LIMIT least(greatest(p_limit, 1), 200) OFFSET greatest(p_offset, 0);
END $$;

CREATE OR REPLACE FUNCTION public.admin_account(p_user uuid, p_photo_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.require_platform_admin();
  RETURN (
    SELECT jsonb_build_object(
      'id', p.id, 'email', u.email, 'username', p.username, 'business_name', p.business_name,
      'plan', p.subscription_status, 'plan_until', p.subscription_period_end,
      'created_at', p.created_at, 'last_sign_in_at', u.last_sign_in_at,
      'is_admin', EXISTS (SELECT 1 FROM public.platform_admins a WHERE a.user_id = p.id),
      'suspended', s.user_id IS NOT NULL, 'suspended_reason', s.reason, 'suspended_at', s.suspended_at,
      'events', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'id', e.id, 'name', e.name, 'slug', e.slug, 'date', e.date, 'is_active', e.is_active,
                 'locked', l.event_id IS NOT NULL, 'lock_reason', l.reason,
                 'photos', (SELECT count(*) FROM public.photos ph WHERE ph.event_id = e.id))
               ORDER BY e.created_at DESC)
          FROM public.events e LEFT JOIN public.event_locks l ON l.event_id = e.id
         WHERE e.user_id = p.id), '[]'::jsonb),
      'photos', coalesce((
        SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC) FROM (
          SELECT ph.id, ph.image_url, ph.thumb_url, e.name AS event, ph.created_at
            FROM public.photos ph JOIN public.events e ON e.id = ph.event_id
           WHERE e.user_id = p.id
           ORDER BY ph.created_at DESC LIMIT 60 OFFSET greatest(p_photo_offset, 0)) x), '[]'::jsonb),
      'photo_total', (SELECT count(*) FROM public.photos ph JOIN public.events e ON e.id = ph.event_id WHERE e.user_id = p.id))
      FROM public.profiles p
      JOIN auth.users u ON u.id = p.id
      LEFT JOIN public.account_suspensions s ON s.user_id = p.id
     WHERE p.id = p_user);
END $$;

CREATE OR REPLACE FUNCTION public.admin_activity(p_limit integer DEFAULT 100)
RETURNS TABLE (at timestamptz, admin_email text, action text, target text, detail text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.require_platform_admin();
  RETURN QUERY
    SELECT l.at, u.email::text, l.action, l.target, l.detail
      FROM public.admin_log l LEFT JOIN auth.users u ON u.id = l.admin_id
     ORDER BY l.id DESC
     LIMIT least(greatest(p_limit, 1), 500);
END $$;

-- ── Superadmin: changing ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_note(p_action text, p_target text, p_detail text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO public.admin_log (admin_id, action, target, detail) VALUES (auth.uid(), p_action, p_target, left(p_detail, 500))
$$;

CREATE OR REPLACE FUNCTION public.admin_account_name(p_user uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT username FROM public.profiles WHERE id = p_user), p_user::text)
$$;

CREATE OR REPLACE FUNCTION public.admin_set_plan(p_user uuid, p_plan text, p_until timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.require_platform_admin();
  IF p_plan NOT IN ('free', 'pro', 'business') THEN RAISE EXCEPTION 'Unknown plan'; END IF;
  UPDATE public.profiles SET subscription_status = p_plan, subscription_period_end = p_until WHERE id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such account'; END IF;
  PERFORM public.admin_note('set_plan', public.admin_account_name(p_user),
                            p_plan || coalesce(' until ' || to_char(p_until, 'YYYY-MM-DD'), ''));
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_suspended(p_user uuid, p_suspended boolean, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  held public.account_suspensions;
BEGIN
  PERFORM public.require_platform_admin();
  IF EXISTS (SELECT 1 FROM public.platform_admins WHERE user_id = p_user) THEN
    RAISE EXCEPTION 'A superadmin cannot be suspended';
  END IF;
  SELECT * INTO held FROM public.account_suspensions WHERE user_id = p_user FOR UPDATE;

  IF p_suspended AND held.user_id IS NULL THEN
    INSERT INTO public.account_suspensions (user_id, reason, restore_events, restore_listed)
    VALUES (p_user, left(p_reason, 500),
            ARRAY(SELECT id FROM public.events WHERE user_id = p_user AND is_active),
            coalesce((SELECT directory_listed FROM public.profiles WHERE id = p_user), false));
    UPDATE public.events SET is_active = false WHERE user_id = p_user;
    UPDATE public.profiles SET directory_listed = false WHERE id = p_user;
  ELSIF p_suspended THEN
    UPDATE public.account_suspensions SET reason = left(p_reason, 500) WHERE user_id = p_user;
  ELSIF held.user_id IS NOT NULL THEN
    DELETE FROM public.account_suspensions WHERE user_id = p_user;
    UPDATE public.events SET is_active = true
     WHERE id = ANY (held.restore_events) AND id NOT IN (SELECT event_id FROM public.event_locks);
    UPDATE public.profiles SET directory_listed = held.restore_listed WHERE id = p_user;
  ELSE
    RETURN;
  END IF;
  PERFORM public.admin_note(CASE WHEN p_suspended THEN 'suspend' ELSE 'unsuspend' END, public.admin_account_name(p_user), p_reason);
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_event_locked(p_event uuid, p_locked boolean, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  ev public.events;
  held public.event_locks;
BEGIN
  PERFORM public.require_platform_admin();
  SELECT * INTO ev FROM public.events WHERE id = p_event FOR UPDATE;
  IF ev.id IS NULL THEN RAISE EXCEPTION 'No such event'; END IF;
  SELECT * INTO held FROM public.event_locks WHERE event_id = p_event;

  IF p_locked AND held.event_id IS NULL THEN
    INSERT INTO public.event_locks (event_id, reason, restore_active) VALUES (p_event, left(p_reason, 500), ev.is_active);
    UPDATE public.events SET is_active = false WHERE id = p_event;
  ELSIF NOT p_locked AND held.event_id IS NOT NULL THEN
    DELETE FROM public.event_locks WHERE event_id = p_event;
    IF held.restore_active AND public.is_suspended(ev.user_id) THEN
      -- Comes back when the account does
      UPDATE public.account_suspensions SET restore_events = array_append(restore_events, p_event) WHERE user_id = ev.user_id;
    ELSIF held.restore_active THEN
      UPDATE public.events SET is_active = true WHERE id = p_event;
    END IF;
  ELSE
    RETURN;
  END IF;
  PERFORM public.admin_note(CASE WHEN p_locked THEN 'lock_event' ELSE 'unlock_event' END, ev.slug, p_reason);
END $$;

-- Deletes the photo's row and returns its file paths, which the page then removes from storage
CREATE OR REPLACE FUNCTION public.admin_remove_photo(p_photo uuid, p_reason text) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  ph public.photos;
BEGIN
  PERFORM public.require_platform_admin();
  DELETE FROM public.photos WHERE id = p_photo RETURNING * INTO ph;
  IF ph.id IS NULL THEN RAISE EXCEPTION 'No such photo'; END IF;
  PERFORM public.admin_note('remove_photo', coalesce(ph.storage_path, p_photo::text), p_reason);
  RETURN array_remove(ARRAY[
    ph.storage_path,
    CASE WHEN strpos(ph.thumb_url, public.photo_base_url()) = 1 THEN substr(ph.thumb_url, length(public.photo_base_url()) + 1) END
  ], NULL);
END $$;

-- ── Who may call what ───────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.require_platform_admin(), public.admin_overview(), public.admin_accounts(text, integer, integer),
  public.admin_account(uuid, integer), public.admin_activity(integer), public.admin_note(text, text, text),
  public.admin_account_name(uuid), public.admin_set_plan(uuid, text, timestamptz), public.admin_set_suspended(uuid, boolean, text),
  public.admin_set_event_locked(uuid, boolean, text), public.admin_remove_photo(uuid, text), public.my_account_status()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_overview(), public.admin_accounts(text, integer, integer),
  public.admin_account(uuid, integer), public.admin_activity(integer), public.admin_set_plan(uuid, text, timestamptz),
  public.admin_set_suspended(uuid, boolean, text), public.admin_set_event_locked(uuid, boolean, text),
  public.admin_remove_photo(uuid, text), public.my_account_status() TO authenticated;
-- Used inside the row policies and triggers above, so visitors must be able to run them
GRANT EXECUTE ON FUNCTION public.is_platform_admin(), public.is_suspended(uuid), public.is_event_locked(uuid),
  public.event_owner_suspended(uuid) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
