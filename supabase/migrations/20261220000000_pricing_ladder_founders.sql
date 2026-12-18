-- The price ladder: Pro by the year, Founders Lifetime, and a public page on the free plan.
-- Apply by hand, after 20261219000000_plans_promos_referrals.sql. Safe to run again.
--
--   Free               2 events, 30 photos each. The public page (/u/name) is free too; it is not listed in Explore
--   Event pass         PHP 299
--   Pro                PHP 799 a month, or PHP 7,990 a year
--   Founders Lifetime  PHP 14,999 once, for the first 50 accounts: Pro with no end date
--
-- The prices below are the ones in lib/pricing.ts. A test keeps the two equal.

-- ── More kinds of payment ───────────────────────────────────────────────────
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_kind_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_kind_check CHECK (kind IN ('pro', 'pro_year', 'pass', 'lifetime'));

-- Places left in Founders Lifetime. Anyone may ask: the landing and plan pages show it.
CREATE OR REPLACE FUNCTION public.founders_left() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT greatest(0, 50 - (SELECT count(*)::int FROM public.payments WHERE kind = 'lifetime'))
$$;

-- Money received by hand: grants what was bought, takes off any discount, rewards a referrer
CREATE OR REPLACE FUNCTION public.admin_record_payment(p_user uuid, p_kind text, p_quantity integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  off integer;
  total integer;
  first boolean;
  unit integer;
BEGIN
  PERFORM public.require_platform_admin();
  IF p_kind NOT IN ('pro', 'pro_year', 'pass', 'lifetime') OR p_quantity NOT BETWEEN 1 AND 24 THEN RAISE EXCEPTION 'Unknown payment'; END IF;
  IF p_kind = 'lifetime' AND p_quantity <> 1 THEN RAISE EXCEPTION 'Founders Lifetime is bought once'; END IF;
  PERFORM 1 FROM public.profiles WHERE id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such account'; END IF;

  IF p_kind = 'lifetime' THEN
    -- one place at a time, so two payments cannot both take the last one
    PERFORM pg_advisory_xact_lock(hashtext('founders_lifetime'));
    IF public.founders_left() < 1 THEN RAISE EXCEPTION 'All Founders Lifetime places are taken'; END IF;
    IF EXISTS (SELECT 1 FROM public.payments WHERE user_id = p_user AND kind = 'lifetime') THEN
      RAISE EXCEPTION 'This account already has Founders Lifetime';
    END IF;
  END IF;

  off := public.pending_discount(p_user);
  unit := CASE p_kind WHEN 'pro' THEN 799 WHEN 'pro_year' THEN 7990 WHEN 'lifetime' THEN 14999 ELSE 299 END;
  total := round(unit * p_quantity * (100 - off) / 100.0);
  first := NOT EXISTS (SELECT 1 FROM public.payments WHERE user_id = p_user);

  IF p_kind = 'pro' THEN PERFORM public.extend_pro(p_user, make_interval(months => p_quantity));
  ELSIF p_kind = 'pro_year' THEN PERFORM public.extend_pro(p_user, make_interval(years => p_quantity));
  ELSIF p_kind = 'lifetime' THEN
    -- Pro with no end date. What was left of a paid month or year is not refunded or carried over.
    UPDATE public.profiles SET subscription_status = 'pro', subscription_period_end = NULL WHERE id = p_user;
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

-- ── A public page on the free plan ──────────────────────────────────────────
-- Before: Pro only. Now every account that is not suspended has one.
-- Bookings and the place in Explore stay with Pro (booking_cfg, directory_search and directory_sitemap are unchanged).
CREATE OR REPLACE FUNCTION public.profile_is_public(p_username text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT NOT public.is_suspended(id) FROM public.profiles WHERE username = lower(p_username)), false)
$$;

-- Free pages carry a small "Made with SnapWrap" note and are kept out of search engines
CREATE OR REPLACE FUNCTION public.profile_is_paid(p_username text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((SELECT public.effective_plan(id) <> 'free' FROM public.profiles WHERE username = lower(p_username)), false)
$$;

REVOKE ALL ON FUNCTION public.founders_left(), public.profile_is_paid(text), public.admin_record_payment(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.founders_left(), public.profile_is_paid(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_payment(uuid, text, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
