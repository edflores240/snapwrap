-- Plans (Free, event pass, Pro), recorded payments, promo codes and referrals.
-- Apply by hand, after 20261218000000_superadmin.sql. The app has no server, so these rules are the limits.
--
--   Free        2 events and 30 photos per event, for the life of the account (deleting does not give any back)
--   Event pass  PHP 299: one more event, and 500 photos plus the guest camera on it for 3 days
--   Pro         PHP 799 a month: unlimited events, 1000 photos each, public profile and bookings
--
-- Accounts that exist when this first runs get Pro free for 3 months.

-- ── Counters that only go up ────────────────────────────────────────────────
DO $setup$
BEGIN
  -- Only on the first run: running this file again must not hand out another free period
  IF to_regclass('public.event_usage') IS NULL THEN
    CREATE TABLE public.event_usage (
      -- no foreign key on purpose: deleting an event must not give its slot or photos back
      event_id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      photos integer NOT NULL DEFAULT 0,
      counted_free boolean NOT NULL DEFAULT false,
      pass_until timestamptz
    );
    CREATE INDEX event_usage_user ON public.event_usage (user_id);
    INSERT INTO public.event_usage (event_id, user_id, photos)
      SELECT e.id, e.user_id, (SELECT count(*) FROM public.photos p WHERE p.event_id = e.id)
        FROM public.events e WHERE e.user_id IS NOT NULL;
    UPDATE public.profiles SET subscription_status = 'pro', subscription_period_end = now() + interval '3 months'
     WHERE subscription_status = 'free';
  END IF;
END $setup$;

CREATE TABLE IF NOT EXISTS public.account_credits (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  passes_granted integer NOT NULL DEFAULT 0,
  passes_used integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS public.payments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('pro', 'pass')),
  quantity integer NOT NULL,
  amount integer NOT NULL,
  discount integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS public.promo_codes (
  code text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('pro_days', 'event_pass', 'discount')),
  amount integer NOT NULL,
  max_uses integer,
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.promo_redemptions (
  code text NOT NULL REFERENCES public.promo_codes(code),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  -- set when a discount has been taken off a payment
  spent_at timestamptz,
  PRIMARY KEY (code, user_id)
);
CREATE TABLE IF NOT EXISTS public.referral_codes (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS public.referrals (
  referred uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  referrer uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  rewarded_at timestamptz
);

ALTER TABLE public.event_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_usage, public.account_credits, public.payments, public.promo_codes,
  public.promo_redemptions, public.referral_codes, public.referrals FROM anon, authenticated;

-- ── What an account is entitled to ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.effective_plan(p_user uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT CASE WHEN subscription_period_end IS NOT NULL AND subscription_period_end <= now()
                               THEN 'free' ELSE subscription_status END
                     FROM public.profiles WHERE id = p_user), 'free')
$$;

-- NULL means no limit
CREATE OR REPLACE FUNCTION public.event_photo_limit(p_event uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE public.effective_plan(e.user_id)
           WHEN 'business' THEN NULL
           WHEN 'pro' THEN 1000
           ELSE CASE WHEN u.pass_until > now() THEN 500 ELSE 30 END
         END
    FROM public.events e LEFT JOIN public.event_usage u ON u.event_id = e.id
   WHERE e.id = p_event
$$;

CREATE OR REPLACE FUNCTION public.event_is_paid(p_event uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT public.effective_plan(e.user_id) <> 'free' OR coalesce(u.pass_until > now(), false)
                     FROM public.events e LEFT JOIN public.event_usage u ON u.event_id = e.id
                    WHERE e.id = p_event), false)
$$;

CREATE OR REPLACE FUNCTION public.free_events_left(p_user uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT greatest(0, 2 + coalesce((SELECT passes_granted FROM public.account_credits WHERE user_id = p_user), 0)
                       - (SELECT count(*)::int FROM public.event_usage WHERE user_id = p_user AND counted_free))
$$;

-- What the booth needs to know, signed in or not
CREATE OR REPLACE FUNCTION public.event_plan(p_event uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'paid', public.event_is_paid(p_event),
    'limit', l.n,
    'used', coalesce(u.photos, 0),
    'left', CASE WHEN l.n IS NULL THEN NULL ELSE greatest(0, l.n - coalesce(u.photos, 0)) END,
    'pass_until', CASE WHEN u.pass_until > now() THEN u.pass_until END)
    FROM (SELECT public.event_photo_limit(p_event) AS n) l
    LEFT JOIN public.event_usage u ON u.event_id = p_event
$$;

CREATE OR REPLACE FUNCTION public.profile_is_public(p_username text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT public.effective_plan(id) <> 'free' AND NOT public.is_suspended(id)
                     FROM public.profiles WHERE username = lower(p_username)), false)
$$;

-- ── Enforcing the limits ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.count_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  free boolean;
BEGIN
  IF NEW.user_id IS NULL OR EXISTS (SELECT 1 FROM public.event_usage WHERE event_id = NEW.id) THEN
    RETURN NEW;  -- an id that was counted before keeps its own slot and photo count
  END IF;
  free := public.effective_plan(NEW.user_id) = 'free';
  IF free THEN
    -- one at a time per account, so two tabs cannot both take the last slot
    PERFORM pg_advisory_xact_lock(hashtext(NEW.user_id::text));
    IF public.free_events_left(NEW.user_id) < 1 THEN RAISE EXCEPTION 'plan_event_limit'; END IF;
  END IF;
  INSERT INTO public.event_usage (event_id, user_id, counted_free) VALUES (NEW.id, NEW.user_id, free);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS events_plan_limit ON public.events;
CREATE TRIGGER events_plan_limit BEFORE INSERT ON public.events FOR EACH ROW EXECUTE FUNCTION public.count_event();

CREATE OR REPLACE FUNCTION public.count_photo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  lim integer;
BEGIN
  IF NEW.event_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.event_id IS NOT DISTINCT FROM OLD.event_id THEN RETURN NEW; END IF;
  ELSIF EXISTS (SELECT 1 FROM public.photos WHERE id = NEW.id) THEN
    RETURN NEW;  -- a retry of a saved photo: let it fail as a duplicate, not as "full"
  END IF;
  INSERT INTO public.event_usage (event_id, user_id)
    SELECT id, user_id FROM public.events WHERE id = NEW.event_id AND user_id IS NOT NULL
    ON CONFLICT (event_id) DO NOTHING;
  lim := public.event_photo_limit(NEW.event_id);
  UPDATE public.event_usage SET photos = photos + 1 WHERE event_id = NEW.event_id AND (lim IS NULL OR photos < lim);
  IF NOT FOUND AND EXISTS (SELECT 1 FROM public.event_usage WHERE event_id = NEW.event_id) THEN
    RAISE EXCEPTION 'plan_photo_limit';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS photos_plan_limit ON public.photos;
CREATE TRIGGER photos_plan_limit BEFORE INSERT OR UPDATE OF event_id ON public.photos FOR EACH ROW EXECUTE FUNCTION public.count_photo();

-- ── Operators ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.pending_discount(p_user uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT greatest(
    coalesce((SELECT max(c.amount) FROM public.promo_redemptions r JOIN public.promo_codes c ON c.code = r.code
               WHERE r.user_id = p_user AND c.kind = 'discount' AND r.spent_at IS NULL), 0),
    CASE WHEN EXISTS (SELECT 1 FROM public.referrals WHERE referred = p_user)
          AND NOT EXISTS (SELECT 1 FROM public.payments WHERE user_id = p_user) THEN 20 ELSE 0 END)
$$;

CREATE OR REPLACE FUNCTION public.account_billing(p_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'plan', public.effective_plan(p_user),
    'plan_until', (SELECT subscription_period_end FROM public.profiles WHERE id = p_user),
    'events_left', CASE WHEN public.effective_plan(p_user) = 'free' THEN public.free_events_left(p_user) END,
    'passes_unused', coalesce((SELECT passes_granted - passes_used FROM public.account_credits WHERE user_id = p_user), 0),
    'discount', public.pending_discount(p_user),
    'payments', coalesce((SELECT jsonb_agg(jsonb_build_object('at', at, 'kind', kind, 'quantity', quantity, 'amount', amount, 'discount', discount) ORDER BY id DESC)
                            FROM public.payments WHERE user_id = p_user), '[]'::jsonb))
$$;

CREATE OR REPLACE FUNCTION public.my_plan() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.account_billing(auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.use_event_pass(p_event uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  until timestamptz := now() + interval '3 days';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'No such event';
  END IF;
  INSERT INTO public.event_usage (event_id, user_id) VALUES (p_event, auth.uid()) ON CONFLICT (event_id) DO NOTHING;
  IF EXISTS (SELECT 1 FROM public.event_usage WHERE event_id = p_event AND pass_until > now()) THEN
    RAISE EXCEPTION 'This event already has a pass running';
  END IF;
  UPDATE public.account_credits SET passes_used = passes_used + 1 WHERE user_id = auth.uid() AND passes_used < passes_granted;
  IF NOT FOUND THEN RAISE EXCEPTION 'You have no event pass to use'; END IF;
  UPDATE public.event_usage SET pass_until = until WHERE event_id = p_event;
  RETURN until;
END $$;

CREATE OR REPLACE FUNCTION public.grant_passes(p_user uuid, p_count integer) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO public.account_credits (user_id, passes_granted) VALUES (p_user, p_count)
  ON CONFLICT (user_id) DO UPDATE SET passes_granted = account_credits.passes_granted + p_count
$$;

-- Adds time to Pro, starting from the end of what is already there
CREATE OR REPLACE FUNCTION public.extend_pro(p_user uuid, p_length interval) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  p public.profiles;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = p_user FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'No such account'; END IF;
  IF public.effective_plan(p_user) = 'business' OR (p.subscription_status = 'pro' AND p.subscription_period_end IS NULL) THEN
    RAISE EXCEPTION 'This account already has a plan with no end date';
  END IF;
  UPDATE public.profiles
     SET subscription_status = 'pro',
         subscription_period_end = p_length + CASE WHEN public.effective_plan(p_user) = 'pro' THEN p.subscription_period_end ELSE now() END
   WHERE id = p_user;
END $$;

CREATE OR REPLACE FUNCTION public.redeem_promo(p_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  c public.promo_codes;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT * INTO c FROM public.promo_codes WHERE code = upper(btrim(p_code)) FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.promo_redemptions WHERE code = c.code AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'You already used this code';
  END IF;
  IF c.code IS NULL OR NOT c.active OR c.expires_at <= now()
     OR (c.max_uses IS NOT NULL AND (SELECT count(*) FROM public.promo_redemptions WHERE code = c.code) >= c.max_uses) THEN
    RAISE EXCEPTION 'That code is not valid';
  END IF;
  IF c.kind = 'pro_days' THEN PERFORM public.extend_pro(auth.uid(), make_interval(days => c.amount));
  ELSIF c.kind = 'event_pass' THEN PERFORM public.grant_passes(auth.uid(), c.amount);
  END IF;
  INSERT INTO public.promo_redemptions (code, user_id) VALUES (c.code, auth.uid());
  RETURN jsonb_build_object('kind', c.kind, 'amount', c.amount);
END $$;

CREATE OR REPLACE FUNCTION public.my_referral() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  mine text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  INSERT INTO public.referral_codes (user_id, code)
  VALUES (auth.uid(), upper(substr(md5(random()::text || auth.uid()::text), 1, 8)))
  ON CONFLICT (user_id) DO NOTHING;
  SELECT code INTO mine FROM public.referral_codes WHERE user_id = auth.uid();
  RETURN jsonb_build_object('code', mine,
    'joined', (SELECT count(*) FROM public.referrals WHERE referrer = auth.uid()),
    'rewarded', (SELECT count(*) FROM public.referrals WHERE referrer = auth.uid() AND rewarded_at IS NOT NULL));
END $$;

-- Only a new account that has never paid can be someone's referral, and only once
CREATE OR REPLACE FUNCTION public.claim_referral(p_code text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  who uuid;
  made integer;
BEGIN
  SELECT user_id INTO who FROM public.referral_codes WHERE code = upper(btrim(p_code));
  IF auth.uid() IS NULL OR who IS NULL OR who = auth.uid()
     OR EXISTS (SELECT 1 FROM public.payments WHERE user_id = auth.uid())
     OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = auth.uid() AND created_at > now() - interval '30 days') THEN
    RETURN false;
  END IF;
  INSERT INTO public.referrals (referred, referrer) VALUES (auth.uid(), who) ON CONFLICT (referred) DO NOTHING;
  GET DIAGNOSTICS made = ROW_COUNT;
  RETURN made = 1;
END $$;

-- ── Superadmin ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_billing(p_user uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.require_platform_admin();
  RETURN public.account_billing(p_user);
END $$;

-- Money received by hand: grants what was bought, takes off any discount, rewards a referrer
CREATE OR REPLACE FUNCTION public.admin_record_payment(p_user uuid, p_kind text, p_quantity integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  off integer;
  total integer;
  first boolean;
BEGIN
  PERFORM public.require_platform_admin();
  IF p_kind NOT IN ('pro', 'pass') OR p_quantity NOT BETWEEN 1 AND 24 THEN RAISE EXCEPTION 'Unknown payment'; END IF;
  PERFORM 1 FROM public.profiles WHERE id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such account'; END IF;

  off := public.pending_discount(p_user);
  total := round((CASE p_kind WHEN 'pro' THEN 799 ELSE 299 END) * p_quantity * (100 - off) / 100.0);
  first := NOT EXISTS (SELECT 1 FROM public.payments WHERE user_id = p_user);

  IF p_kind = 'pro' THEN PERFORM public.extend_pro(p_user, make_interval(months => p_quantity));
  ELSE PERFORM public.grant_passes(p_user, p_quantity);
  END IF;
  INSERT INTO public.payments (user_id, kind, quantity, amount, discount) VALUES (p_user, p_kind, p_quantity, total, off);

  -- A discount code is used up by the payment it was applied to
  UPDATE public.promo_redemptions r SET spent_at = now() FROM public.promo_codes c
   WHERE r.code = c.code AND c.kind = 'discount' AND c.amount = off AND r.user_id = p_user AND r.spent_at IS NULL;

  IF first THEN
    UPDATE public.referrals SET rewarded_at = now() WHERE referred = p_user AND rewarded_at IS NULL;
    IF FOUND THEN
      PERFORM public.grant_passes((SELECT referrer FROM public.referrals WHERE referred = p_user), 1);
    END IF;
  END IF;

  PERFORM public.admin_note('payment', public.admin_account_name(p_user),
                            p_quantity || ' x ' || p_kind || ', PHP ' || total || CASE WHEN off > 0 THEN ' (' || off || '% off)' ELSE '' END);
  RETURN total;
END $$;

CREATE OR REPLACE FUNCTION public.admin_promo_create(p_code text, p_kind text, p_amount integer, p_max_uses integer, p_expires timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  clean text := upper(btrim(p_code));
  most integer;
BEGIN
  PERFORM public.require_platform_admin();
  IF clean !~ '^[A-Z0-9-]{6,32}$' THEN RAISE EXCEPTION 'A code is 6 to 32 letters, numbers or dashes'; END IF;
  IF p_kind NOT IN ('pro_days', 'event_pass', 'discount') THEN RAISE EXCEPTION 'Unknown kind of code'; END IF;
  most := CASE p_kind WHEN 'pro_days' THEN 365 WHEN 'event_pass' THEN 20 ELSE 100 END;
  IF p_amount IS NULL OR p_amount < 1 OR p_amount > most THEN
    RAISE EXCEPTION 'The amount must be between 1 and %', most;
  END IF;
  IF p_max_uses < 1 THEN RAISE EXCEPTION 'The use limit must be at least 1'; END IF;
  INSERT INTO public.promo_codes (code, kind, amount, max_uses, expires_at)
  VALUES (clean, p_kind, p_amount, p_max_uses, p_expires) ON CONFLICT (code) DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'That code already exists'; END IF;
  PERFORM public.admin_note('promo_create', clean, p_kind || ' ' || p_amount);
END $$;

CREATE OR REPLACE FUNCTION public.admin_promo_set_active(p_code text, p_active boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.require_platform_admin();
  UPDATE public.promo_codes SET active = p_active WHERE code = p_code;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such code'; END IF;
  PERFORM public.admin_note(CASE WHEN p_active THEN 'promo_on' ELSE 'promo_off' END, p_code, NULL);
END $$;

CREATE OR REPLACE FUNCTION public.admin_promos()
RETURNS TABLE (code text, kind text, amount integer, max_uses integer, uses bigint, used_by text, expires_at timestamptz, active boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
BEGIN
  PERFORM public.require_platform_admin();
  RETURN QUERY
    SELECT c.code, c.kind, c.amount, c.max_uses,
           count(r.user_id), string_agg(coalesce(p.username, '?'), ', ' ORDER BY r.at), c.expires_at, c.active
      FROM public.promo_codes c
      LEFT JOIN public.promo_redemptions r ON r.code = c.code
      LEFT JOIN public.profiles p ON p.id = r.user_id
     GROUP BY c.code
     ORDER BY c.created_at DESC, c.code;
END $$;

CREATE OR REPLACE FUNCTION public.admin_referrals()
RETURNS TABLE (referrer text, referred text, at timestamptz, rewarded boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.require_platform_admin();
  RETURN QUERY
    SELECT public.admin_account_name(x.referrer), public.admin_account_name(x.referred), x.at, x.rewarded_at IS NOT NULL
      FROM public.referrals x ORDER BY x.at DESC LIMIT 500;
END $$;

-- ── Paid features ───────────────────────────────────────────────────────────
-- Each is its earlier definition plus one condition on the plan
CREATE OR REPLACE FUNCTION public.guest_state(p_event_id uuid, p_session_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cfg     jsonb := public.guest_cfg(p_event_id);
  t_now   timestamptz := now();
  opens   timestamptz;
  closes  timestamptz;
  reveal  timestamptz;
  phase   text;
  quota   integer;
  used    integer := 0;
  joined  boolean := false;
  is_blocked boolean := false;
  sess    public.guest_sessions;
BEGIN
  IF NOT COALESCE((cfg ->> 'enabled')::boolean, false) THEN
    RETURN jsonb_build_object('enabled', false, 'now', t_now);
  END IF;

  opens  := NULLIF(cfg ->> 'opensAt', '')::timestamptz;
  closes := NULLIF(cfg ->> 'closesAt', '')::timestamptz;
  reveal := NULLIF(cfg ->> 'revealAt', '')::timestamptz;
  phase  := CASE
              -- The guest camera takes photos on Pro or an event pass; the album stays viewable either way
              WHEN NOT public.event_is_paid(p_event_id) THEN 'closed'
              WHEN opens IS NOT NULL AND t_now < opens THEN 'not_open'
              WHEN closes IS NOT NULL AND t_now >= closes THEN 'closed'
              ELSE 'open'
            END;
  quota  := COALESCE(NULLIF(cfg ->> 'shotsPerGuest', '')::integer, 10);

  IF p_session_id IS NOT NULL THEN
    SELECT * INTO sess FROM public.guest_sessions WHERE id = p_session_id AND event_id = p_event_id;
    IF FOUND THEN
      joined := true;
      is_blocked := sess.blocked;
      quota := COALESCE(sess.quota_override, quota);
      -- a photo the host hid gives the shot back
      SELECT count(*) INTO used FROM public.photos
        WHERE guest_session_id = p_session_id AND COALESCE(guest_status, '') <> 'hidden';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'enabled', true,
    'now', t_now,
    'phase', phase,
    'opensAt', opens,
    'closesAt', closes,
    'revealAt', reveal,
    'revealed', reveal IS NOT NULL AND t_now >= reveal,
    'joined', joined,
    'blocked', is_blocked,
    'quota', quota,
    'used', used
  );
END $$;

CREATE OR REPLACE FUNCTION public.booking_cfg(p_profile uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_build_object(
        'enabled',        coalesce((s->>'enabled')::boolean, false) AND NOT public.is_suspended(p_profile) AND public.effective_plan(p_profile) <> 'free',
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

CREATE OR REPLACE FUNCTION public.directory_search(p_query text DEFAULT '', p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
RETURNS TABLE (
    username text, business_name text, logo_url text, location text, bio text, accent_color text,
    rating_avg numeric, rating_count integer, booking_enabled boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    WITH q AS (
        -- every word must appear in the name, place or bio; % and _ are escaped so they match literally
        SELECT coalesce(array_agg('%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%'), '{}') AS pats
        FROM unnest(string_to_array(lower(btrim(left(coalesce(p_query, ''), 80))), ' ')) AS w
        WHERE w <> ''
    ), base AS (
        SELECT p.username, p.business_name, CASE WHEN p.logo_url ~ '^https://' THEN p.logo_url END AS logo_url, p.location, left(p.bio, 160) AS bio, p.accent_color,
               coalesce(p.booking_settings->>'enabled', 'false') = 'true' AS booking_enabled,
               CASE WHEN jsonb_typeof(p.testimonials) = 'array' THEN p.testimonials ELSE '[]'::jsonb END AS t
        FROM public.profiles p, q
        WHERE p.directory_listed AND public.effective_plan(p.id) <> 'free'
          AND NOT EXISTS (
              SELECT 1 FROM unnest(q.pats) AS pat
              WHERE NOT (lower(left(coalesce(p.business_name, ''), 120) || ' ' || left(coalesce(p.location, ''), 120) || ' ' || left(coalesce(p.bio, ''), 500) || ' ' || p.username) LIKE pat)
          )
    )
    SELECT b.username, b.business_name, b.logo_url, b.location, b.bio, b.accent_color,
           r.avg_rating, r.cnt, b.booking_enabled
    FROM base b
    CROSS JOIN LATERAL (
        SELECT round(avg((e->>'rating')::numeric), 1) AS avg_rating, count(*)::int AS cnt
        FROM jsonb_array_elements(b.t) e
        WHERE (e->>'rating') ~ '^[1-5]$'
    ) r
    -- Not ranked by rating: ratings are testimonials the owner publishes on their own page, so they can be edited
    ORDER BY b.business_name, b.username
    LIMIT least(greatest(coalesce(p_limit, 24), 1), 48) OFFSET greatest(coalesce(p_offset, 0), 0)
$$;

CREATE OR REPLACE FUNCTION public.directory_sitemap() RETURNS TABLE (username text, location text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT p.username, left(p.location, 120), p.created_at
    FROM public.profiles p
    WHERE p.directory_listed AND public.effective_plan(p.id) <> 'free'
    ORDER BY p.username
    LIMIT 5000
$$;

-- ── Who may call what ───────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.pending_discount(uuid), public.account_billing(uuid), public.grant_passes(uuid, integer),
  public.extend_pro(uuid, interval), public.free_events_left(uuid), public.my_plan(), public.use_event_pass(uuid),
  public.redeem_promo(text), public.my_referral(), public.claim_referral(text), public.admin_billing(uuid),
  public.admin_record_payment(uuid, text, integer), public.admin_promo_create(text, text, integer, integer, timestamptz),
  public.admin_promo_set_active(text, boolean), public.admin_promos(), public.admin_referrals()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_plan(), public.use_event_pass(uuid), public.redeem_promo(text), public.my_referral(),
  public.claim_referral(text), public.admin_billing(uuid), public.admin_record_payment(uuid, text, integer),
  public.admin_promo_create(text, text, integer, integer, timestamptz), public.admin_promo_set_active(text, boolean),
  public.admin_promos(), public.admin_referrals() TO authenticated;
GRANT EXECUTE ON FUNCTION public.effective_plan(uuid), public.event_photo_limit(uuid), public.event_is_paid(uuid),
  public.event_plan(uuid), public.profile_is_public(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
