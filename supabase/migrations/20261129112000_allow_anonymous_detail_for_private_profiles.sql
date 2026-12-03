-- Anonymous posts are public content even when their author's profile is private.
-- Continue enforcing moderation, authentication, blocks, and not-interested filters.
CREATE OR REPLACE FUNCTION private.get_anonymous_post_detail_secure(p_post_id uuid)
RETURNS TABLE(
  id uuid, author_id uuid, body text, content_type text, media_url text,
  voice_duration_seconds integer, category text, status text, created_at timestamptz,
  is_anonymous boolean, anonymous_alias text, anonymous_avatar_color text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT p.id, NULL::uuid, p.body, p.content_type, p.media_url,
         p.voice_duration_seconds, p.category, p.status, p.created_at,
         true, p.anonymous_alias, p.anonymous_avatar_color
  FROM public.posts p
  WHERE p.id = p_post_id
    AND p.is_anonymous = true
    AND p.moderation_status = 'visible'
    AND (SELECT auth.uid()) IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE b.blocker_id = (SELECT auth.uid()) AND b.blocked_id = p.author_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.not_interested ni
      WHERE ni.user_id = (SELECT auth.uid()) AND ni.post_id = p.id
    )
  LIMIT 1;
$function$;
