/* Unified activity categories + the service-role activity feed.

   The store now records every activity under one of three categories:
     beats          — free-beat gate signups/downloads
     app_and_drops  — kyrolll MANAGER / kyrolll SOUL / MELTDOWN drop interest
     support        — support-desk tickets

   `subscriber_interests` gains the unified `category`, `event_type`
   (signup | download | drop_interest | ticket), unified `source`
   (web | app | manager) and an optional `message`. The old interest_type
   stays in place for targeted sends; category/event_type make the log
   readable and filterable without decoding every interest type.

   `activity_feed` is the read-only service-role view that surfaces one row
   per activity across all three sources with:
     created_at, email, category, event_type, source,
     item_slug, item_name, message, notes

   Support tickets keep their own table and appear in the feed as
   category = 'support', event_type = 'ticket' with their full message.
   Nothing is exposed to anon/authenticated: the tables stay locked and the
   view is granted to service_role only.

   Idempotent: safe to run more than once. Apply with `supabase db push` or
   paste into the SQL editor. */

/* ---------------------------------------------- 1. subscriber_interests */

alter table public.subscriber_interests
  add column if not exists category text,
  add column if not exists event_type text,
  add column if not exists message text;

update public.subscriber_interests
  set category = case when interest_type = 'beat' then 'beats' else 'app_and_drops' end
  where category is null;

update public.subscriber_interests
  set event_type = case when interest_type in ('plugin', 'update') then 'drop_interest' else 'download' end
  where event_type is null;

update public.subscriber_interests
  set message = ''
  where message is null;

/* Drop the legacy source constraint before rewriting legacy labels: a CHECK
   constraint is enforced on UPDATE, so the old values would otherwise be
   refused mid-migration. */
alter table public.subscriber_interests
  drop constraint if exists subscriber_interests_source_known;

update public.subscriber_interests
  set source = case
    when source = 'manager' then 'manager'
    when source = 'app' then 'app'
    else 'web'
  end
  where source not in ('web', 'app', 'manager');

alter table public.subscriber_interests
  alter column category set default 'beats',
  alter column category set not null,
  alter column event_type set default 'download',
  alter column event_type set not null,
  alter column message set default '',
  alter column message set not null;

alter table public.subscriber_interests
  add constraint subscriber_interests_source_known
  check (source in ('web', 'app', 'manager'));

alter table public.subscriber_interests
  drop constraint if exists subscriber_interests_category_known;
alter table public.subscriber_interests
  add constraint subscriber_interests_category_known
  check (category in ('beats', 'app_and_drops', 'support'));

alter table public.subscriber_interests
  drop constraint if exists subscriber_interests_event_type_known;
alter table public.subscriber_interests
  add constraint subscriber_interests_event_type_known
  check (event_type in ('signup', 'download', 'drop_interest', 'ticket'));

alter table public.subscriber_interests
  drop constraint if exists subscriber_interests_message_length;
alter table public.subscriber_interests
  add constraint subscriber_interests_message_length
  check (char_length(message) <= 4000);

comment on column public.subscriber_interests.category is
  'Unified activity category: beats, app_and_drops or support.';
comment on column public.subscriber_interests.event_type is
  'Activity event: signup, download, drop_interest or ticket.';
comment on column public.subscriber_interests.source is
  'Unified activity source: web, app or manager.';
comment on column public.subscriber_interests.message is
  'Optional free-text message/note attached to the activity.';

create index if not exists subscriber_interests_activity_idx
  on public.subscriber_interests (category, event_type, created_at desc);

/* Replace the six-argument RPC with a wider version. The original arguments
   stay first and every new argument is optional, so a cached older page still
   resolves. Legacy source labels are normalised to web/app/manager. */
drop function if exists public.record_subscriber_interest(text, text, text, text, text, jsonb);

create or replace function public.record_subscriber_interest(
  p_email text,
  p_interest_type text,
  p_item_slug text,
  p_item_name text default '',
  p_source text default 'web',
  p_metadata jsonb default '{}'::jsonb,
  p_category text default null,
  p_event_type text default null,
  p_message text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_type text := lower(btrim(coalesce(p_interest_type, '')));
  v_slug text := lower(btrim(coalesce(p_item_slug, '')));
  v_name text := left(btrim(coalesce(p_item_name, '')), 200);
  v_source text := lower(btrim(coalesce(p_source, '')));
  v_category text := lower(btrim(coalesce(p_category, '')));
  v_event_type text := lower(btrim(coalesce(p_event_type, '')));
  v_message text := left(btrim(coalesce(p_message, '')), 4000);
  v_metadata jsonb := coalesce(p_metadata, '{}'::jsonb);
  v_subscriber uuid;
  v_id uuid;
begin
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then
    raise exception 'invalid email address' using errcode = '22023';
  end if;

  if v_type not in ('beat', 'plugin', 'app_download', 'update') then
    raise exception 'unknown interest type' using errcode = '22023';
  end if;

  if char_length(v_slug) < 1 or char_length(v_slug) > 200 then
    raise exception 'invalid item slug' using errcode = '22023';
  end if;

  if v_category = '' then
    v_category := case when v_type = 'beat' then 'beats' else 'app_and_drops' end;
  end if;
  if v_category not in ('beats', 'app_and_drops', 'support') then
    raise exception 'unknown activity category' using errcode = '22023';
  end if;

  if v_event_type = '' then
    v_event_type := case
      when v_type in ('plugin', 'update') then 'drop_interest'
      else 'download'
    end;
  end if;
  if v_event_type not in ('signup', 'download', 'drop_interest', 'ticket') then
    raise exception 'unknown activity event type' using errcode = '22023';
  end if;

  if v_source = '' then
    v_source := case v_type
      when 'app_download' then 'manager'
      when 'app' then 'app'
      else 'web'
    end;
  end if;
  if v_source in ('beats', 'drop', 'tools', 'update') then
    v_source := 'web';
  end if;
  if v_source not in ('web', 'app', 'manager') then
    raise exception 'unknown activity source' using errcode = '22023';
  end if;

  if jsonb_typeof(v_metadata) <> 'object' or octet_length(v_metadata::text) > 4000 then
    v_metadata := '{}'::jsonb;
  end if;

  select id into v_subscriber
    from public.drop_subscribers
    where email = v_email
    limit 1;

  if v_subscriber is null then
    raise exception 'unknown subscriber' using errcode = '22023';
  end if;

  insert into public.subscriber_interests
    (subscriber_id, email, interest_type, item_slug, item_name, source,
     metadata, category, event_type, message)
  values
    (v_subscriber, v_email, v_type, v_slug, v_name, v_source,
     v_metadata, v_category, v_event_type, v_message)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function
  public.record_subscriber_interest(text, text, text, text, text, jsonb, text, text, text)
  from public;
grant execute on function
  public.record_subscriber_interest(text, text, text, text, text, jsonb, text, text, text)
  to anon, authenticated, service_role;

/* ---------------------------------------------------- 2. activity_feed view */

drop view if exists public.activity_feed;

create view public.activity_feed as
  /* Every subscriber row is a signup event. */
  select
    d.created_at,
    d.email,
    case when d.source = 'beat' then 'beats' else 'app_and_drops' end as category,
    'signup'::text as event_type,
    case d.source
      when 'beat' then 'web'
      when 'app' then 'manager'
      when 'plugin' then 'app'
      else 'web'
    end as source,
    coalesce(nullif(d.item_id, ''), case when d.source = 'beat' then '' else 'kyrolll-manager' end) as item_slug,
    coalesce(d.item_title, '') as item_name,
    ''::text as message,
    coalesce(nullif(d.metadata ->> 'surface', ''), d.metadata::text) as notes
  from public.drop_subscribers d
  union all
  /* Every interest/event row: download, drop_interest, or a custom event. */
  select
    i.created_at,
    i.email,
    i.category,
    i.event_type,
    i.source,
    i.item_slug,
    i.item_name,
    i.message,
    coalesce(nullif(i.metadata ->> 'surface', ''), i.metadata::text) as notes
  from public.subscriber_interests i
  union all
  /* Every support ticket: category support, event_type ticket, full message. */
  select
    t.created_at,
    t.email,
    'support'::text as category,
    'ticket'::text as event_type,
    'web'::text as source,
    coalesce(nullif(t.context ->> 'item_slug', ''), 'support-ticket') as item_slug,
    t.subject as item_name,
    t.message as message,
    coalesce(nullif(t.context ->> 'page', ''), t.context::text) as notes
  from public.support_tickets t;

comment on view public.activity_feed is
  'Read-only service-role activity feed: signups, downloads, drop interest and support tickets with category/event_type/source, item and message/notes.';

revoke all on table public.activity_feed from public;
revoke all on table public.activity_feed from anon, authenticated;
grant select on table public.activity_feed to service_role;
