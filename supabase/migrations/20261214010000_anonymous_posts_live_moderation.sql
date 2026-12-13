-- Anonymous posts are published immediately and moderated after publication.
-- Existing rate limits, alias generation, and link/phone-number restrictions remain intact.

CREATE OR REPLACE FUNCTION private.prepare_anonymous_post()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_aliases text[] := ARRAY[
    'Anonymous Lion','Anonymous Eagle','Anonymous PH Boy','Anonymous Queen',
    'Anonymous Gist Lord','Anonymous Night Owl','Anonymous Stranger'
  ];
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
  NEW.anonymous_review_status := 'approved';
  NEW.moderation_status := 'visible';
  RETURN NEW;
END;
$function$;

CREATE TABLE IF NOT EXISTS private.anonymous_post_moderation_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL,
  moderated_by uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('removed')),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.anonymous_post_moderation_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.anonymous_post_moderation_audit FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.moderate_anonymous_post(
  p_post_id uuid,
  p_reason text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_post_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF NOT (SELECT private.is_gista_admin()) THEN
    RAISE EXCEPTION 'Administrator access required.';
  END IF;
  IF p_post_id IS NULL OR length(btrim(coalesce(p_reason,''))) < 3 OR length(btrim(p_reason)) > 1000 THEN
    RAISE EXCEPTION 'A post and a clear removal reason are required.';
  END IF;

  UPDATE public.posts
     SET moderation_status = 'removed',
         anonymous_review_status = 'rejected',
         updated_at = now()
   WHERE id = p_post_id
     AND is_anonymous = true
     AND moderation_status <> 'removed'
   RETURNING id INTO v_post_id;

  IF v_post_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO private.anonymous_post_moderation_audit(post_id,moderated_by,action,reason)
  VALUES (v_post_id,v_actor,'removed',btrim(p_reason));

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.moderate_anonymous_post(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.moderate_anonymous_post(uuid,text) TO authenticated;

DROP FUNCTION IF EXISTS public.get_my_anonymous_posts();
CREATE FUNCTION public.get_my_anonymous_posts()
RETURNS TABLE(
  id uuid,
  body text,
  content_type text,
  media_url text,
  created_at timestamptz,
  anonymous_alias text,
  anonymous_avatar_color text,
  anonymous_review_status text,
  moderation_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p.id,p.body,p.content_type,p.media_url,p.created_at,p.anonymous_alias,
         p.anonymous_avatar_color,p.anonymous_review_status,p.moderation_status
    FROM public.posts p
   WHERE p.author_id = (SELECT auth.uid())
     AND p.is_anonymous = true
   ORDER BY p.created_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.get_my_anonymous_posts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_anonymous_posts() TO authenticated;
