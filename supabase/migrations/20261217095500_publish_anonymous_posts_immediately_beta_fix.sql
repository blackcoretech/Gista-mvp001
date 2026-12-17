-- Keep anonymous posting aligned with the live product behavior:
-- publish immediately, then allow admins to remove policy-violating content.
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

-- Publish posts that were queued by the stale review trigger before this fix.
UPDATE public.posts
SET anonymous_review_status = 'approved',
    moderation_status = 'visible',
    updated_at = now()
WHERE is_anonymous = true
  AND anonymous_review_status = 'pending_review'
  AND moderation_status = 'removed';
