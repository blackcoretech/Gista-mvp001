-- Audited, owner-only disclosure of the account behind a specific anonymous post.
create schema if not exists private;

create table if not exists private.anonymous_identity_disclosures (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references auth.users(id) on delete restrict,
  post_id uuid not null references public.posts(id) on delete restrict,
  authority_name text not null,
  request_reference text not null,
  legal_basis text not null,
  reason text not null,
  legal_review_confirmed boolean not null check (legal_review_confirmed = true),
  disclosed_user_id uuid not null references auth.users(id) on delete restrict,
  disclosed_username text,
  disclosed_display_name text,
  disclosed_email text,
  post_created_at timestamptz,
  created_at timestamptz not null default now()
);

alter table private.anonymous_identity_disclosures enable row level security;
revoke all on table private.anonymous_identity_disclosures from public, anon, authenticated;

create or replace function public.disclose_anonymous_post_identity(
  p_post_id uuid,
  p_authority text,
  p_request_reference text,
  p_legal_basis text,
  p_reason text,
  p_legal_review_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_author uuid;
  v_post_created_at timestamptz;
  v_username text;
  v_display_name text;
  v_email text;
  v_disclosure_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.gista_admins a
    where a.user_id = v_actor and a.role = 'owner'
  ) then
    raise exception 'Only the designated Gista owner can disclose anonymous identities.' using errcode = '42501';
  end if;

  if p_legal_review_confirmed is distinct from true then
    raise exception 'Confirm that the request has been reviewed for a valid legal basis before disclosure.';
  end if;

  if p_post_id is null
     or pg_catalog.length(pg_catalog.btrim(coalesce(p_authority, ''))) < 2
     or pg_catalog.length(pg_catalog.btrim(coalesce(p_request_reference, ''))) < 3
     or pg_catalog.length(pg_catalog.btrim(coalesce(p_legal_basis, ''))) < 5
     or pg_catalog.length(pg_catalog.btrim(coalesce(p_reason, ''))) < 10 then
    raise exception 'A post ID, authority, request reference, legal basis, and detailed reason are required.';
  end if;

  select p.author_id, p.created_at
    into v_author, v_post_created_at
  from public.posts p
  where p.id = p_post_id and p.is_anonymous is true;

  if v_author is null then
    raise exception 'No matching anonymous post was found.';
  end if;

  select pr.username, pr.display_name
    into v_username, v_display_name
  from public.profiles pr
  where pr.id = v_author;

  select u.email into v_email
  from auth.users u
  where u.id = v_author;

  insert into private.anonymous_identity_disclosures (
    requested_by, post_id, authority_name, request_reference, legal_basis,
    reason, legal_review_confirmed, disclosed_user_id, disclosed_username,
    disclosed_display_name, disclosed_email, post_created_at
  ) values (
    v_actor, p_post_id, pg_catalog.btrim(p_authority),
    pg_catalog.btrim(p_request_reference), pg_catalog.btrim(p_legal_basis),
    pg_catalog.btrim(p_reason), true, v_author, v_username,
    v_display_name, v_email, v_post_created_at
  ) returning id into v_disclosure_id;

  return pg_catalog.jsonb_build_object(
    'disclosure_id', v_disclosure_id,
    'post_id', p_post_id,
    'account_id', v_author,
    'username', v_username,
    'display_name', v_display_name,
    'email', v_email,
    'post_created_at', v_post_created_at,
    'audit_recorded', true
  );
end;
$function$;

revoke all on function public.disclose_anonymous_post_identity(uuid, text, text, text, text, boolean) from public, anon;
grant execute on function public.disclose_anonymous_post_identity(uuid, text, text, text, text, boolean) to authenticated;
