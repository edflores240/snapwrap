-- Lock down what visitors who aren't signed in can do.
-- The app has no server of its own, so these rules are the only thing standing between a visitor and
-- the data. Before this migration anyone could rewrite or take over any event, read unpublished and
-- not-yet-revealed photos, delete every guest photo file, act as any guest, and point gallery photos
-- at any image on the internet.

-- ── Shared helpers ──────────────────────────────────────────────────────────

-- Where uploaded photos are served from. Photos may only point here.
CREATE OR REPLACE FUNCTION public.photo_base_url() RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT 'https://bflapladkadonukddknj.supabase.co/storage/v1/object/public/booth-photos/'::text
$$;

-- The photo id a guest file is named after (<slug>/guest/<id>.jpg, <slug>/guest/thumbs/<id>.jpg)
CREATE OR REPLACE FUNCTION public.storage_photo_id(p_name text) RETURNS uuid
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN m ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN m::uuid END
    FROM (SELECT split_part(regexp_replace(lower(p_name), '^.*/', ''), '.', 1) AS m) s
$$;

-- A guest file is private while its photo is waiting for approval, hidden, or the album isn't revealed yet
CREATE OR REPLACE FUNCTION public.guest_file_private(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.photos p
     WHERE p.id = public.storage_photo_id(p_name) AND p.guest_session_id IS NOT NULL
       AND (p.guest_status IS DISTINCT FROM 'approved'
            OR COALESCE(NULLIF(public.guest_cfg(p.event_id) ->> 'revealAt', '')::timestamptz > now(), true)))
$$;

-- A guest file nobody's photo points at: an upload the server refused, or a photo the guest already deleted
CREATE OR REPLACE FUNCTION public.guest_file_orphaned(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.storage_photo_id(p_name) IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.photos p WHERE p.id = public.storage_photo_id(p_name))
$$;

-- Event folders anyone may upload into: live events (the booth and guest camera), or the owner's own
CREATE OR REPLACE FUNCTION public.event_folder_open(p_slug text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.events e WHERE e.slug = p_slug AND (e.is_active OR e.user_id = auth.uid()))
$$;

-- A booth photo row must belong to a live event and point at that event's own files
CREATE OR REPLACE FUNCTION public.booth_photo_ok(p_event_id uuid, p_storage_path text, p_image_url text, p_thumb_url text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.events e
     WHERE e.id = p_event_id AND e.is_active
       AND p_storage_path LIKE e.slug || '/%' AND p_storage_path NOT LIKE e.slug || '/guest/%'
       AND p_image_url = public.photo_base_url() || p_storage_path
       AND (p_thumb_url IS NULL OR p_thumb_url LIKE public.photo_base_url() || e.slug || '/thumbs/%'))
$$;

GRANT EXECUTE ON FUNCTION public.photo_base_url(), public.storage_photo_id(text), public.guest_file_private(text),
  public.guest_file_orphaned(text), public.event_folder_open(text),
  public.booth_photo_ok(uuid, text, text, text) TO anon, authenticated;

-- ── Events ──────────────────────────────────────────────────────────────────
-- Owners already have full access through events_owner_all; nobody else may create or change events.
DROP POLICY IF EXISTS "Anyone can insert events" ON public.events;
DROP POLICY IF EXISTS "Anyone can update events" ON public.events;

-- Slugs are folder names in storage: plain lowercase words only, and never a shared folder
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_slug_format;
ALTER TABLE public.events ADD CONSTRAINT events_slug_format
  CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,119}$' AND slug NOT IN ('logos', 'stickers', 'assets', 'guest', 'thumbs', 'admin', 'api'))
  NOT VALID;
-- NOT VALID: every new or edited event must follow the rule, but an old event with an odd slug can no longer
-- stop this whole lock-down from applying. To find old ones:  SELECT id, slug FROM public.events
--   WHERE NOT (slug ~ '^[a-z0-9][a-z0-9-]{0,119}$') OR slug IN ('logos','stickers','assets','guest','thumbs','admin','api');
-- Rename or delete them, then run:  ALTER TABLE public.events VALIDATE CONSTRAINT events_slug_format;

-- ── Photos ──────────────────────────────────────────────────────────────────
-- Visitors see published booth photos only; guest photos are served through the guest_* functions,
-- which apply approval and the reveal time. Owners still see everything through photos_owner_all.
DROP POLICY IF EXISTS "Anyone can view photos" ON public.photos;

DROP POLICY IF EXISTS photos_guest_insert ON public.photos;
CREATE POLICY photos_guest_insert ON public.photos FOR INSERT
  WITH CHECK (guest_session_id IS NULL AND guest_status IS NULL AND like_count = 0
              AND public.booth_photo_ok(event_id, storage_path, image_url, thumb_url));

-- ── Guests: a public id for the album filter ────────────────────────────────
-- The session id is the guest's private key (it lets them add and delete their photos), so the album
-- must never hand it out. It shows this separate id instead.
ALTER TABLE public.guest_sessions ADD COLUMN IF NOT EXISTS public_id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS guest_sessions_public_id_idx ON public.guest_sessions (public_id);

CREATE OR REPLACE FUNCTION public.guest_album(p_event_id uuid, p_visitor_id uuid, p_sort text, p_guest uuid, p_prompt text, p_limit integer, p_offset integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  cfg    jsonb := public.guest_cfg(p_event_id);
  reveal timestamptz := NULLIF(public.guest_cfg(p_event_id) ->> 'revealAt', '')::timestamptz;
  total  integer;
  rows_  jsonb;
  facets jsonb := NULL;
  lim    integer := LEAST(GREATEST(p_limit, 1), 200);
  off_   integer := GREATEST(p_offset, 0);
  -- The album filter takes a guest's public id; the session id itself is their private key
  gsid   uuid := (SELECT gs.id FROM public.guest_sessions gs WHERE gs.public_id = p_guest AND gs.event_id = p_event_id);
BEGIN
  IF NOT COALESCE((cfg ->> 'enabled')::boolean, false) THEN
    RETURN jsonb_build_object('enabled', false);
  END IF;
  IF reveal IS NULL OR now() < reveal THEN
    -- Locked: share only how many photos are waiting and a few ~24px previews to blur on the lock screen
    RETURN jsonb_build_object(
      'enabled', true, 'revealed', false, 'revealAt', reveal, 'now', now(),
      'total', (SELECT count(*) FROM public.photos p WHERE p.event_id = p_event_id AND p.guest_status = 'approved'),
      'teaser', CASE WHEN COALESCE((cfg ->> 'showTeaser')::boolean, true) THEN COALESCE((
          SELECT jsonb_agg(t.preview) FROM (
            SELECT p.preview FROM public.photos p
             WHERE p.event_id = p_event_id AND p.guest_status = 'approved' AND p.preview IS NOT NULL
             ORDER BY p.created_at DESC LIMIT 18) t), '[]'::jsonb)
        ELSE '[]'::jsonb END);
  END IF;

  SELECT count(*) INTO total FROM public.photos p
   WHERE p.event_id = p_event_id AND p.guest_status = 'approved'
     AND (p_guest IS NULL OR p.guest_session_id = gsid)
     AND (p_prompt IS NULL OR p.prompt = p_prompt);

  -- Two branches so each can use its own index (a CASE in ORDER BY would force a full sort)
  IF p_sort = 'loved' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(y) - 'rn' ORDER BY y.rn), '[]'::jsonb) INTO rows_
    FROM (
      SELECT row_number() OVER () AS rn, x.* FROM (
        SELECT p.id, p.image_url, p.thumb_url, p.caption, p.prompt, p.like_count, p.created_at, s.name AS guest_name,
               EXISTS (SELECT 1 FROM public.photo_likes l WHERE l.photo_id = p.id AND l.visitor_id = p_visitor_id) AS liked
          FROM public.photos p LEFT JOIN public.guest_sessions s ON s.id = p.guest_session_id
         WHERE p.event_id = p_event_id AND p.guest_status = 'approved'
           AND (p_guest IS NULL OR p.guest_session_id = gsid) AND (p_prompt IS NULL OR p.prompt = p_prompt)
         ORDER BY p.like_count DESC, p.created_at DESC
         LIMIT lim OFFSET off_
      ) x
    ) y;
  ELSE
    SELECT COALESCE(jsonb_agg(to_jsonb(y) - 'rn' ORDER BY y.rn), '[]'::jsonb) INTO rows_
    FROM (
      SELECT row_number() OVER () AS rn, x.* FROM (
        SELECT p.id, p.image_url, p.thumb_url, p.caption, p.prompt, p.like_count, p.created_at, s.name AS guest_name,
               EXISTS (SELECT 1 FROM public.photo_likes l WHERE l.photo_id = p.id AND l.visitor_id = p_visitor_id) AS liked
          FROM public.photos p LEFT JOIN public.guest_sessions s ON s.id = p.guest_session_id
         WHERE p.event_id = p_event_id AND p.guest_status = 'approved'
           AND (p_guest IS NULL OR p.guest_session_id = gsid) AND (p_prompt IS NULL OR p.prompt = p_prompt)
         ORDER BY p.created_at DESC
         LIMIT lim OFFSET off_
      ) x
    ) y;
  END IF;

  -- The filter lists are only needed once, with the first page
  IF off_ = 0 THEN
    SELECT jsonb_build_object(
      'guests', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', g.public_id, 'name', g.name, 'count', g.n) ORDER BY g.n DESC)
        FROM (
          SELECT s.public_id, s.name, count(*) AS n FROM public.photos p JOIN public.guest_sessions s ON s.id = p.guest_session_id
           WHERE p.event_id = p_event_id AND p.guest_status = 'approved' AND s.name IS NOT NULL GROUP BY s.public_id, s.name
        ) g), '[]'::jsonb),
      'prompts', COALESCE((
        SELECT jsonb_agg(DISTINCT p.prompt) FROM public.photos p
         WHERE p.event_id = p_event_id AND p.guest_status = 'approved' AND p.prompt IS NOT NULL), '[]'::jsonb)
    ) INTO facets;
  END IF;

  RETURN jsonb_build_object('enabled', true, 'revealed', true, 'total', total, 'photos', rows_)
         || CASE WHEN facets IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('facets', facets) END;
END $function$

;

CREATE OR REPLACE FUNCTION public.guest_add_photo(p_event_id uuid, p_session_id uuid, p_photo_id uuid, p_image_url text, p_thumb_url text, p_storage_path text, p_caption text, p_prompt text, p_preview text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  st     jsonb;
  cfg    jsonb;
  sess   public.guest_sessions;
  slug_  text;
  status_ text;
  found_ boolean;
BEGIN
  -- Lock this guest's row first: uploads from one phone arriving together then take turns, so the
  -- shot count below can't be read by two of them at once (which let a guest exceed the limit).
  SELECT * INTO sess FROM public.guest_sessions WHERE id = p_session_id AND event_id = p_event_id FOR UPDATE;
  found_ := FOUND;

  st := public.guest_state(p_event_id, p_session_id);
  IF NOT COALESCE((st ->> 'enabled')::boolean, false) THEN RAISE EXCEPTION 'guest_disabled'; END IF;
  IF NOT found_ THEN RAISE EXCEPTION 'guest_unknown'; END IF;
  IF sess.blocked THEN RAISE EXCEPTION 'guest_blocked'; END IF;

  -- A retry of an upload that already landed
  IF EXISTS (SELECT 1 FROM public.photos WHERE id = p_photo_id AND guest_session_id = p_session_id) THEN
    RETURN st;
  END IF;

  IF st ->> 'phase' <> 'open' THEN RAISE EXCEPTION 'guest_closed'; END IF;
  IF (st ->> 'used')::integer >= (st ->> 'quota')::integer THEN RAISE EXCEPTION 'guest_quota'; END IF;

  SELECT slug INTO slug_ FROM public.events WHERE id = p_event_id;
  IF p_storage_path <> slug_ || '/guest/' || p_photo_id || '.jpg' THEN RAISE EXCEPTION 'guest_bad_path'; END IF;

  cfg := public.guest_cfg(p_event_id);
  status_ := CASE WHEN COALESCE((cfg ->> 'requireApproval')::boolean, true) THEN 'pending' ELSE 'approved' END;

  -- The links are built here from the checked path, so a photo can only ever point at its own stored file
  INSERT INTO public.photos (id, event_id, storage_path, image_url, thumb_url, is_published, guest_session_id, guest_status, caption, prompt, preview)
  VALUES (p_photo_id, p_event_id, p_storage_path, public.photo_base_url() || p_storage_path,
          CASE WHEN p_thumb_url IS NOT NULL THEN public.photo_base_url() || slug_ || '/guest/thumbs/' || p_photo_id || '.jpg' END, false, p_session_id, status_,
          NULLIF(left(btrim(p_caption), 200), ''), NULLIF(left(btrim(p_prompt), 120), ''),
          CASE WHEN p_preview LIKE 'data:image/jpeg;base64,%' AND length(p_preview) < 4000 THEN p_preview END);

  UPDATE public.guest_sessions SET last_seen_at = now() WHERE id = p_session_id;
  RETURN public.guest_state(p_event_id, p_session_id);
END $function$

;

-- ── Storage (booth-photos) ──────────────────────────────────────────────────
-- Leftovers from the first version: the app only uses the booth-photos bucket, so nobody should be able to
-- upload into the old "photos" bucket
DROP POLICY IF EXISTS "Anyone can upload photos" ON storage.objects;
DROP POLICY IF EXISTS "Guests delete their own files" ON storage.objects;
DROP POLICY IF EXISTS "Allow public uploads" ON storage.objects;
DROP POLICY IF EXISTS "Allow public reads" ON storage.objects;
DROP POLICY IF EXISTS "booth_photos_read" ON storage.objects;
DROP POLICY IF EXISTS "booth_photos_owner_read" ON storage.objects;
DROP POLICY IF EXISTS "booth_photos_upload" ON storage.objects;
DROP POLICY IF EXISTS "booth_photos_replace_own_logo" ON storage.objects;
DROP POLICY IF EXISTS "booth_photos_guest_cleanup" ON storage.objects;

-- Listing shows everything except guest photos that aren't public yet
CREATE POLICY "booth_photos_read" ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'booth-photos'
         AND ((storage.foldername(name))[2] IS DISTINCT FROM 'guest' OR NOT public.guest_file_private(name)));

-- Owners see all of their own events' files (needed to delete an event completely)
CREATE POLICY "booth_photos_owner_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'booth-photos'
         AND (storage.foldername(name))[1] IN (SELECT e.slug FROM public.events e WHERE e.user_id = auth.uid()));

-- Uploads: into a live event's folder (booth, guest camera, template images), or your own logo/stickers
CREATE POLICY "booth_photos_upload" ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'booth-photos' AND (
       public.event_folder_open((storage.foldername(name))[1])
    OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = 'logos'
        AND array_length(storage.foldername(name), 1) = 1
        AND split_part(storage.filename(name), '.', 1) = auth.uid()::text)
    OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = 'stickers'
        AND (storage.foldername(name))[2] = auth.uid()::text)));

-- Replacing your logo overwrites the file
CREATE POLICY "booth_photos_replace_own_logo" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'booth-photos' AND (storage.foldername(name))[1] = 'logos'
         AND split_part(storage.filename(name), '.', 1) = auth.uid()::text)
  WITH CHECK (bucket_id = 'booth-photos' AND (storage.foldername(name))[1] = 'logos'
         AND split_part(storage.filename(name), '.', 1) = auth.uid()::text);

-- Guests may only clean up guest files that no photo points at (a refused upload, a photo they deleted)
CREATE POLICY "booth_photos_guest_cleanup" ON storage.objects FOR DELETE TO anon, authenticated
  USING (bucket_id = 'booth-photos' AND (storage.foldername(name))[2] = 'guest' AND public.guest_file_orphaned(name));

-- ── Reviews ─────────────────────────────────────────────────────────────────
-- New reviews always wait for the owner, and have sane sizes
DROP POLICY IF EXISTS submissions_public_insert ON public.testimonial_submissions;
CREATE POLICY submissions_public_insert ON public.testimonial_submissions FOR INSERT
  WITH CHECK (status = 'pending'
              AND length(coalesce(author, '')) BETWEEN 1 AND 80
              AND length(coalesce(text, '')) BETWEEN 1 AND 1200
              AND length(coalesce(role, '')) <= 80 AND length(coalesce(company, '')) <= 80
              AND (rating IS NULL OR rating BETWEEN 1 AND 5)
              AND EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = profile_id));

-- ── Plans ───────────────────────────────────────────────────────────────────
-- Owners can edit their profile, but not their own plan or usage counters (billing sets those)
CREATE OR REPLACE FUNCTION public.protect_plan_fields() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.subscription_status := OLD.subscription_status;
    NEW.subscription_period_end := OLD.subscription_period_end;
    NEW.stripe_customer_id := OLD.stripe_customer_id;
    NEW.events_created_this_month := OLD.events_created_this_month;
    NEW.ai_credits_used_this_month := OLD.ai_credits_used_this_month;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS profiles_protect_plan_fields ON public.profiles;
CREATE TRIGGER profiles_protect_plan_fields BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_plan_fields();

NOTIFY pgrst, 'reload schema';
