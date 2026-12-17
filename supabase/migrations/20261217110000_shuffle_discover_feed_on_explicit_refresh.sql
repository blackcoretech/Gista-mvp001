CREATE OR REPLACE FUNCTION public.get_fast_home_feed_refresh(
  p_tab text DEFAULT 'Discover'::text,
  p_limit integer DEFAULT 12,
  p_offset integer DEFAULT 0,
  p_refresh_seed bigint DEFAULT 0
)
RETURNS TABLE(
  id uuid,
  body text,
  content_type text,
  media_url text,
  category text,
  status text,
  created_at timestamptz,
  author_id uuid,
  voice_duration_seconds integer,
  display_name text,
  username text,
  avatar_url text,
  likes bigint,
  responses bigint,
  shares bigint,
  saves bigint,
  liked boolean,
  saved boolean,
  is_anonymous boolean,
  anonymous_alias text,
  anonymous_avatar_color text
)
LANGUAGE sql
SET search_path TO 'public'
AS $function$
  WITH feed_pool AS MATERIALIZED (
    SELECT *
    FROM public.get_fast_home_feed(p_tab, 50, 0)
  ),
  arranged AS (
    SELECT
      f.*,
      CASE
        WHEN p_tab = 'Discover'
          THEN md5(f.id::text || ':' || coalesce(p_refresh_seed, 0)::text)
        ELSE NULL
      END AS refresh_order
    FROM feed_pool f
  )
  SELECT
    a.id, a.body, a.content_type, a.media_url, a.category, a.status,
    a.created_at, a.author_id, a.voice_duration_seconds, a.display_name,
    a.username, a.avatar_url, a.likes, a.responses, a.shares, a.saves,
    a.liked, a.saved, a.is_anonymous, a.anonymous_alias,
    a.anonymous_avatar_color
  FROM arranged a
  ORDER BY
    CASE WHEN p_tab = 'Discover' THEN a.refresh_order END,
    CASE WHEN p_tab <> 'Discover' THEN a.created_at END DESC NULLS LAST,
    CASE WHEN p_tab <> 'Discover' THEN a.id END DESC
  LIMIT greatest(1, least(coalesce(p_limit, 12), 50))
  OFFSET greatest(coalesce(p_offset, 0), 0);
$function$;
