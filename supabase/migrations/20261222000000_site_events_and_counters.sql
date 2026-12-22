/* Site event analytics + counters (no marketing email collection).

   The storefront records anonymous interaction events (button clicks, .ics
   downloads, modal opens, beat/plugin actions) instead of collecting marketing
   addresses. Each event is one append-only row in `site_events` and bumps one
   aggregate row in `event_counters` keyed by (event, surface, category,
   item_slug).

   Zero personal data: there is no email / address column anywhere. The
   browser calls `track_site_event`, a security-definer RPC that validates the
   event name, trims every field and drops metadata keys or values that look
   like an email address, a phone number or a postal address. Both tables have
   RLS on, are revoked from anon/authenticated and are readable only by the
   service role (dashboard/SQL) — never by the publishable browser key.

   Idempotent: safe to run more than once. Apply with `supabase db push` or
   paste into the SQL editor. */

/* ------------------------------------------------------------ 1. site_events */

create table if not exists public.site_events (
  id uuid primary key default gen_random_uuid(),
  event text not null,
  surface text not null default '',
  category text not null default '',
  item_slug text not null default '',
  item_name text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.site_events
  drop constraint if exists site_events_event_known;
alter table public.site_events
  add constraint site_events_event_known
  check (event in ('button_click', 'ics_download', 'modal_open', 'beat_action', 'plugin_action'));

alter table public.site_events
  drop constraint if exists site_events_metadata_object;
alter table public.site_events
  add constraint site_events_metadata_object
  check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 2000);

create index if not exists site_events_event_time_idx
  on public.site_events (event, created_at desc);
create index if not exists site_events_item_idx
  on public.site_events (item_slug, event, created_at desc);

comment on table public.site_events is
  'Anonymous interaction log: button_click, ics_download, modal_open, beat_action, plugin_action. No email or personal data.';
comment on column public.site_events.metadata is
  'Small flat JSON record (scalars only). Email-like keys and values are dropped by track_site_event.';

/* -------------------------------------------------------- 2. event_counters */

create table if not exists public.event_counters (
  event text not null,
  surface text not null default '',
  category text not null default '',
  item_slug text not null default '',
  total bigint not null default 0 check (total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (event, surface, category, item_slug)
);

alter table public.event_counters
  drop constraint if exists event_counters_event_known;
alter table public.event_counters
  add constraint event_counters_event_known
  check (event in ('button_click', 'ics_download', 'modal_open', 'beat_action', 'plugin_action'));

comment on table public.event_counters is
  'Incremented once per tracked event, keyed by event + surface + category + item_slug. No personal data.';

/* ------------------------------------------------------- 3. lock both tables */

alter table public.site_events enable row level security;
alter table public.event_counters enable row level security;

revoke all on table public.site_events from public, anon, authenticated;
revoke all on table public.event_counters from public, anon, authenticated;
grant select on table public.site_events to service_role;
grant select on table public.event_counters to service_role;

drop policy if exists site_events_deny_direct on public.site_events;
create policy site_events_deny_direct on public.site_events
  for all to anon, authenticated using (false) with check (false);
drop policy if exists event_counters_deny_direct on public.event_counters;
create policy event_counters_deny_direct on public.event_counters
  for all to anon, authenticated using (false) with check (false);

/* ------------------------------------------------- 4. track_site_event RPC */

drop function if exists public.track_site_event(text, text, text, text, text, jsonb);

create or replace function public.track_site_event(
  p_event text,
  p_surface text default '',
  p_category text default '',
  p_item_slug text default '',
  p_item_name text default '',
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event text := lower(btrim(coalesce(p_event, '')));
  v_surface text := left(lower(btrim(coalesce(p_surface, ''))), 80);
  v_category text := left(lower(btrim(coalesce(p_category, ''))), 40);
  v_slug text := left(lower(btrim(coalesce(p_item_slug, ''))), 200);
  v_name text := left(btrim(coalesce(p_item_name, '')), 200);
  v_metadata jsonb := coalesce(p_metadata, '{}'::jsonb);
begin
  if v_event not in ('button_click', 'ics_download', 'modal_open', 'beat_action', 'plugin_action') then
    raise exception 'unknown site event' using errcode = '22023';
  end if;

  if v_category <> '' and v_category not in ('beats', 'app_and_drops', 'support', 'tools') then
    v_category := '';
  end if;

  if jsonb_typeof(v_metadata) <> 'object' or octet_length(v_metadata::text) > 2000 then
    v_metadata := '{}'::jsonb;
  end if;

  /* Keep only a small flat record of scalars. Drop identity-like keys, any
     email-shaped string value and oversized values. */
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
    into v_metadata
    from (
      select key, value
        from jsonb_each(v_metadata)
       where jsonb_typeof(value) in ('string', 'number', 'boolean')
         and key !~* '(e-?mail|address|phone|contact)'
         and char_length(key) <= 40
         and not (jsonb_typeof(value) = 'string'
                  and (value #>> '{}') ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$')
         and (jsonb_typeof(value) <> 'string' or char_length(value #>> '{}') <= 200)
       order by key
       limit 24
    ) kept;

  if octet_length(v_metadata::text) > 2000 then
    v_metadata := '{}'::jsonb;
  end if;

  insert into public.site_events
    (event, surface, category, item_slug, item_name, metadata)
  values
    (v_event, v_surface, v_category, v_slug, v_name, v_metadata);

  insert into public.event_counters
    (event, surface, category, item_slug, total)
  values
    (v_event, v_surface, v_category, v_slug, 1)
  on conflict (event, surface, category, item_slug) do update
    set total = public.event_counters.total + 1,
        updated_at = now();
end;
$$;

revoke all on function
  public.track_site_event(text, text, text, text, text, jsonb)
  from public;
grant execute on function
  public.track_site_event(text, text, text, text, text, jsonb)
  to anon, authenticated, service_role;

/* --------------------------------------- 5. service-role totals convenience */

drop view if exists public.site_event_totals;

create view public.site_event_totals as
  select event, surface, category, item_slug, total, created_at, updated_at
    from public.event_counters;

comment on view public.site_event_totals is
  'Service-role view of event counters: event, surface, category, item_slug, total.';

revoke all on table public.site_event_totals from public, anon, authenticated;
grant select on table public.site_event_totals to service_role;
