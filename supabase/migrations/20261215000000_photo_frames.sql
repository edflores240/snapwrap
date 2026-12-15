-- Booth sessions keep their individual shots, so the page guests open from the QR code can offer a
-- looping GIF and a slideshow video next to the finished strip.
--
-- frames: public URLs of the shots, in order. Only files in the event's own <slug>/frames/ folder are accepted.
ALTER TABLE public.photos ADD COLUMN IF NOT EXISTS frames text[];

CREATE OR REPLACE FUNCTION public.booth_frames_ok(p_event_id uuid, p_frames text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_frames IS NULL OR (
    cardinality(p_frames) BETWEEN 1 AND 8
    AND NOT EXISTS (
      SELECT 1 FROM unnest(p_frames) f(url), public.events e
       WHERE e.id = p_event_id
         AND (f.url IS NULL OR f.url NOT LIKE public.photo_base_url() || e.slug || '/frames/%')))
$$;
GRANT EXECUTE ON FUNCTION public.booth_frames_ok(uuid, text[]) TO anon, authenticated;

DROP POLICY IF EXISTS photos_guest_insert ON public.photos;
CREATE POLICY photos_guest_insert ON public.photos FOR INSERT
  WITH CHECK (guest_session_id IS NULL AND guest_status IS NULL AND like_count = 0
              AND public.booth_photo_ok(event_id, storage_path, image_url, thumb_url)
              AND public.booth_frames_ok(event_id, frames));
