-- Reposts are public engagement relationships. A repost never duplicates or transfers
-- ownership of the original post.
create table if not exists public.reposts (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint reposts_pkey primary key (user_id, post_id)
);

create index if not exists reposts_post_id_created_at_idx
  on public.reposts (post_id, created_at desc);
create index if not exists reposts_user_id_created_at_idx
  on public.reposts (user_id, created_at desc);

alter table public.reposts enable row level security;

drop policy if exists "Reposts are visible to everyone" on public.reposts;
drop policy if exists "Users can view permitted reposts" on public.reposts;
create policy "Users can view permitted reposts"
  on public.reposts for select
  using (
    auth.uid() = user_id
    or exists (
      select 1
      from public.profiles p
      where p.id = reposts.user_id
        and coalesce(p.is_private, false) = false
    )
    or exists (
      select 1
      from public.follows f
      where f.follower_id = auth.uid()
        and f.following_id = reposts.user_id
    )
  );

drop policy if exists "Users can create their own reposts" on public.reposts;
create policy "Users can create their own reposts"
  on public.reposts for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove their own reposts" on public.reposts;
create policy "Users can remove their own reposts"
  on public.reposts for delete
  to authenticated
  using (auth.uid() = user_id);

grant select on public.reposts to anon, authenticated;
grant insert, delete on public.reposts to authenticated;
