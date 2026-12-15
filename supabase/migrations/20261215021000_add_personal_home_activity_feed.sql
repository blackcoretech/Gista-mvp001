-- Return a user's own posts and reposts as a stable, top-priority Home activity lane.
CREATE OR REPLACE FUNCTION public.get_my_home_activity(p_limit integer DEFAULT 100)
RETURNS TABLE(
  id uuid, body text, content_type text, media_url text, category text,
  status text, created_at timestamptz, author_id uuid,
  voice_duration_seconds integer, display_name text, username text,
  avatar_url text, likes bigint, responses bigint, shares bigint,
  reposts bigint, liked boolean, reposted boolean, is_anonymous boolean,
  anonymous_alias text, anonymous_avatar_color text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH me AS (SELECT (SELECT auth.uid()) AS user_id),
  activity AS (
    SELECT p.*, r.created_at AS reposted_at
      FROM public.posts p
      CROSS JOIN me
      LEFT JOIN public.reposts r
        ON r.post_id = p.id AND r.user_id = me.user_id
     WHERE me.user_id IS NOT NULL
       AND (p.author_id = me.user_id OR r.user_id = me.user_id)
       AND p.moderation_status = 'visible'
       AND (NOT p.is_anonymous OR p.anonymous_review_status = 'approved')
       AND (
         p.author_id = me.user_id
         OR EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id=p.author_id AND pr.is_private=false)
         OR EXISTS (SELECT 1 FROM public.follows f WHERE f.follower_id=me.user_id AND f.following_id=p.author_id)
       )
  )
  SELECT a.id,a.body,a.content_type,a.media_url,coalesce(a.category,'')::text,
         a.status,coalesce(a.reposted_at,a.created_at),a.author_id,
         a.voice_duration_seconds,
         CASE WHEN a.is_anonymous THEN NULL ELSE pr.display_name END,
         CASE WHEN a.is_anonymous THEN NULL ELSE pr.username END,
         CASE WHEN a.is_anonymous THEN NULL ELSE pr.avatar_url END,
         (SELECT count(*) FROM public.likes l WHERE l.post_id=a.id)::bigint,
         (SELECT count(*) FROM public.responses c WHERE c.post_id=a.id)::bigint,
         (SELECT count(*) FROM public.shares s WHERE s.post_id=a.id)::bigint,
         (SELECT count(*) FROM public.reposts rp WHERE rp.post_id=a.id)::bigint,
         EXISTS(SELECT 1 FROM public.likes l WHERE l.post_id=a.id AND l.user_id=(SELECT user_id FROM me)),
         EXISTS(SELECT 1 FROM public.reposts rp WHERE rp.post_id=a.id AND rp.user_id=(SELECT user_id FROM me)),
         a.is_anonymous,a.anonymous_alias,a.anonymous_avatar_color
    FROM activity a
    LEFT JOIN public.profiles pr ON pr.id=a.author_id AND NOT a.is_anonymous
   ORDER BY coalesce(a.reposted_at,a.created_at) DESC
   LIMIT greatest(1,least(coalesce(p_limit,100),200));
$function$;

REVOKE ALL ON FUNCTION public.get_my_home_activity(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_home_activity(integer) TO authenticated;
