-- Allow authenticated users to read and respond to visible anonymous posts without exposing the post author's identity.
-- The helper returns only a boolean and lives outside the exposed API schema.
CREATE OR REPLACE FUNCTION private.can_read_post_responses(p_post_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND (
      EXISTS (
        SELECT 1
        FROM public.posts p
        JOIN public.profiles pr ON pr.id = p.author_id
        WHERE p.id = p_post_id
          AND p.moderation_status = 'visible'
          AND (
            p.is_anonymous = true
            OR p.author_id = (SELECT auth.uid())
            OR pr.is_private = false
            OR EXISTS (
              SELECT 1
              FROM public.follows f
              WHERE f.follower_id = (SELECT auth.uid())
                AND f.following_id = p.author_id
            )
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.blocks b
            WHERE b.blocker_id = (SELECT auth.uid())
              AND b.blocked_id = p.author_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.not_interested ni
            WHERE ni.user_id = (SELECT auth.uid())
              AND ni.post_id = p.id
          )
      )
      OR (SELECT private.is_gista_admin())
    );
$$;

REVOKE ALL ON FUNCTION private.can_read_post_responses(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_post_responses(uuid) TO authenticated;

DROP POLICY IF EXISTS "responses are readable by allowed viewers" ON public.responses;
CREATE POLICY "responses are readable by allowed viewers"
ON public.responses
FOR SELECT
TO authenticated
USING ((SELECT private.can_read_post_responses(post_id)));

DROP POLICY IF EXISTS "users can create responses" ON public.responses;
CREATE POLICY "users can create responses"
ON public.responses
FOR INSERT
TO authenticated
WITH CHECK (
  (SELECT auth.uid()) IS NOT NULL
  AND (SELECT auth.uid()) = author_id
  AND (SELECT private.can_read_post_responses(post_id))
);
