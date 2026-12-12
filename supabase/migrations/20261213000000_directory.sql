-- Public directory: visitors search photo booth businesses by place and see ratings.
-- Opt-in: a business only appears when its owner turns the listing on. The browser never reads
-- profiles through this feature; it calls directory_search(), which returns public fields only.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS directory_listed boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS profiles_directory_idx ON public.profiles (directory_listed) WHERE directory_listed;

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
        WHERE p.directory_listed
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

REVOKE ALL ON FUNCTION public.directory_search(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.directory_search(text, integer, integer) TO anon, authenticated;
