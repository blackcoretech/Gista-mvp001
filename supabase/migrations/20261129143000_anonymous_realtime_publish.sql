-- Publish approval updates to Supabase Realtime so open Home feeds receive them.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='posts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.posts;
  END IF;
END $$;

-- Approval time becomes the public-feed timestamp, placing the newly approved
-- post at the top of Home rather than burying it at its original submission time.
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
         created_at = CASE WHEN p_decision = 'approved' THEN now() ELSE created_at END,
         updated_at = now()
   WHERE id = p_post_id AND is_anonymous = true
     AND anonymous_review_status = 'pending_review';
  RETURN FOUND;
END;
$function$;
REVOKE ALL ON FUNCTION public.review_anonymous_post(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_anonymous_post(uuid,text) TO authenticated;
