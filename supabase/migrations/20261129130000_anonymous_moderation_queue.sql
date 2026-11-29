-- Anonymous posts require moderator approval before becoming public.
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS anonymous_review_status text NOT NULL DEFAULT 'approved';
ALTER TABLE public.posts
  DROP CONSTRAINT IF EXISTS posts_anonymous_review_status_check;
ALTER TABLE public.posts
  ADD CONSTRAINT posts_anonymous_review_status_check
  CHECK (anonymous_review_status IN ('pending_review','approved','rejected'));

CREATE OR REPLACE FUNCTION private.prepare_anonymous_post()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_aliases text[] := ARRAY['Anonymous Lion','Anonymous Eagle','Anonymous PH Boy','Anonymous Queen','Anonymous Gist Lord','Anonymous Night Owl','Anonymous Stranger'];
  v_colors text[] := ARRAY['#7B2FFF','#FF2FB3','#00C2FF','#FFB800','#00E676'];
  v_last timestamptz;
BEGIN
  IF NEW.is_anonymous IS DISTINCT FROM true THEN
    NEW.anonymous_alias := NULL;
    NEW.anonymous_avatar_color := NULL;
    NEW.anonymous_review_status := 'approved';
    RETURN NEW;
  END IF;
  IF NEW.content_type = 'voice' THEN
    RAISE EXCEPTION 'Anonymous voice posts are coming soon. Please post as yourself.';
  END IF;
  IF coalesce(NEW.body, '') ~* '(https?://|www\\.)'
     OR coalesce(NEW.body, '') ~* '(\\+234|0[789][01][0-9]{8})' THEN
    RAISE EXCEPTION 'Anonymous posts cannot contain links or phone numbers.';
  END IF;
  INSERT INTO private.anonymous_post_rate_limits(user_id,last_post_at)
  VALUES (NEW.author_id, now())
  ON CONFLICT (user_id) DO UPDATE
    SET last_post_at = EXCLUDED.last_post_at
    WHERE private.anonymous_post_rate_limits.last_post_at <= now() - interval '2 minutes'
  RETURNING last_post_at INTO v_last;
  IF v_last IS NULL THEN
    RAISE EXCEPTION 'Please wait 2 minutes between anonymous posts.';
  END IF;
  IF NEW.anonymous_alias IS NULL OR NEW.anonymous_alias !~ '^(Anonymous Lion|Anonymous Eagle|Anonymous PH Boy|Anonymous Queen|Anonymous Gist Lord|Anonymous Night Owl|Anonymous Stranger) [1-9][0-9]{2}$' THEN
    NEW.anonymous_alias := v_aliases[1 + floor(random() * array_length(v_aliases,1))::int] || ' ' || (100 + floor(random() * 900)::int)::text;
  END IF;
  NEW.anonymous_avatar_color := v_colors[1 + floor(random() * array_length(v_colors,1))::int];
  NEW.anonymous_review_status := 'pending_review';
  NEW.moderation_status := 'removed';
  RETURN NEW;
END;
$function$;

-- Quarantine any earlier anonymous posts created before this review workflow.
UPDATE public.posts
   SET anonymous_review_status = 'pending_review',
       moderation_status = 'removed',
       updated_at = now()
 WHERE is_anonymous = true
   AND anonymous_review_status <> 'rejected';

-- Moderation view deliberately contains no author/account identifiers.
DROP VIEW IF EXISTS public.admin_posts;
CREATE VIEW public.admin_posts WITH (security_invoker = true) AS
SELECT p.id, p.body, p.content_type, p.media_url, p.anonymous_alias,
       p.anonymous_avatar_color, p.created_at, p.anonymous_review_status,
       p.moderation_status
FROM public.posts p
WHERE p.is_anonymous = true
  AND (SELECT private.is_gista_admin());
REVOKE ALL ON public.admin_posts FROM PUBLIC, anon;
GRANT SELECT ON public.admin_posts TO authenticated;

CREATE OR REPLACE FUNCTION public.review_anonymous_post(p_post_id uuid, p_decision text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NOT (SELECT private.is_gista_admin()) THEN
    RAISE EXCEPTION 'Not authorised to review anonymous posts';
  END IF;
  IF p_decision NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'Invalid moderation decision';
  END IF;
  UPDATE public.posts
     SET anonymous_review_status = p_decision,
         moderation_status = CASE WHEN p_decision = 'approved' THEN 'visible' ELSE 'removed' END,
         updated_at = now()
   WHERE id = p_post_id AND is_anonymous = true
     AND anonymous_review_status = 'pending_review';
  RETURN FOUND;
END;
$function$;
REVOKE ALL ON FUNCTION public.review_anonymous_post(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_anonymous_post(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_anonymous_posts()
RETURNS TABLE(
 id uuid, body text, content_type text, media_url text, created_at timestamptz,
 anonymous_alias text, anonymous_avatar_color text, anonymous_review_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
 SELECT p.id,p.body,p.content_type,p.media_url,p.created_at,p.anonymous_alias,
        p.anonymous_avatar_color,p.anonymous_review_status
 FROM public.posts p
 WHERE p.author_id = (SELECT auth.uid()) AND p.is_anonymous = true
 ORDER BY p.created_at DESC;
$function$;
REVOKE ALL ON FUNCTION public.get_my_anonymous_posts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_anonymous_posts() TO authenticated;

-- A pending/rejected anonymous post must never be returned by the public feed.
-- Existing feed function already filters moderation_status='visible'.
