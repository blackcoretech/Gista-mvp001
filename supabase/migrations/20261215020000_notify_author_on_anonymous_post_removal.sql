-- Admin-only removal of anonymous posts with a private audit trail and an in-app notice.
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS message text;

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
  v_author uuid;
  v_post_id uuid;
  v_reason text := btrim(coalesce(p_reason,''));
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF NOT (SELECT private.is_gista_admin()) THEN RAISE EXCEPTION 'Administrator access required.'; END IF;
  IF p_post_id IS NULL OR length(v_reason) < 3 OR length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'A post and a clear removal reason are required.';
  END IF;

  SELECT author_id INTO v_author FROM public.posts
   WHERE id = p_post_id AND is_anonymous = true AND moderation_status <> 'removed'
   FOR UPDATE;
  IF v_author IS NULL THEN RETURN false; END IF;

  UPDATE public.posts
     SET moderation_status = 'removed',
         anonymous_review_status = 'rejected',
         updated_at = now()
   WHERE id = p_post_id AND is_anonymous = true
   RETURNING id INTO v_post_id;
  IF v_post_id IS NULL THEN RETURN false; END IF;

  INSERT INTO private.anonymous_post_moderation_audit(post_id,moderated_by,action,reason)
  VALUES (v_post_id,v_actor,'removed',v_reason);

  INSERT INTO public.notifications(recipient_id,actor_id,type,post_id,message)
  VALUES (
    v_author,v_actor,'anonymous_post_removed',v_post_id,
    'Your anonymous post was removed by Gista moderation. Reason: ' || v_reason
  );
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.moderate_anonymous_post(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.moderate_anonymous_post(uuid,text) TO authenticated;
