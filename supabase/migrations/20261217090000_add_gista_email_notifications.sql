-- Gista activity email notifications.
-- Preferences live on the user's own profile; in-app notifications remain unchanged.

alter table public.profiles
  add column if not exists email_notifications_enabled boolean not null default true,
  add column if not exists email_notify_likes boolean not null default true,
  add column if not exists email_notify_comments boolean not null default true,
  add column if not exists email_notify_replies boolean not null default true,
  add column if not exists email_notify_reposts boolean not null default true,
  add column if not exists email_notify_follows boolean not null default true;

create extension if not exists pg_net;

create or replace function public.dispatch_gista_activity_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_email text;
  v_recipient_name text;
  v_actor_name text;
  v_actor_username text;
  v_url text;
  v_secret text;
  v_enabled boolean;
begin
  if new.type not in ('like', 'response', 'reply', 'repost', 'follow')
     or new.actor_id is null
     or new.actor_id = new.recipient_id then
    return new;
  end if;

  select
    coalesce(p.email_notifications_enabled, true)
      and case new.type
        when 'like' then coalesce(p.email_notify_likes, true)
        when 'response' then coalesce(p.email_notify_comments, true)
        when 'reply' then coalesce(p.email_notify_replies, true)
        when 'repost' then coalesce(p.email_notify_reposts, true)
        when 'follow' then coalesce(p.email_notify_follows, true)
        else false
      end,
    coalesce(p.display_name, p.username, 'there')
  into v_enabled, v_recipient_name
  from public.profiles p
  where p.id = new.recipient_id;

  if not coalesce(v_enabled, false) then
    return new;
  end if;

  select u.email into v_email
  from auth.users u
  where u.id = new.recipient_id;

  if v_email is null then
    return new;
  end if;

  select coalesce(p.display_name, p.username, 'Someone'), p.username
    into v_actor_name, v_actor_username
  from public.profiles p
  where p.id = new.actor_id;

  select decrypted_secret into v_url
  from vault.decrypted_secrets
  where name = 'gista_email_notification_webhook_url'
  limit 1;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'gista_email_notification_webhook_secret'
  limit 1;

  -- Missing Vault configuration safely disables email delivery without affecting
  -- the original in-app notification insert.
  if v_url is null or v_secret is null then
    return new;
  end if;

  perform net.http_post(
    url := v_url,
    body := jsonb_build_object(
      'notification_id', new.id,
      'recipient_email', v_email,
      'recipient_name', v_recipient_name,
      'actor_name', v_actor_name,
      'actor_username', v_actor_username,
      'type', new.type,
      'post_id', new.post_id,
      'response_id', new.response_id
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-gista-webhook-secret', v_secret
    ),
    timeout_milliseconds := 5000
  );

  return new;
end;
$function$;

drop trigger if exists on_gista_activity_email_notification on public.notifications;
create trigger on_gista_activity_email_notification
after insert on public.notifications
for each row
execute function public.dispatch_gista_activity_email();

revoke all on function public.dispatch_gista_activity_email() from public, anon, authenticated;
