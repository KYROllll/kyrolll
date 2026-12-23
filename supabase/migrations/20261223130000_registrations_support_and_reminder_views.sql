/* Three Table Editor views over the existing store data.

   Views only: no tables, functions, policies or indexes are created, altered
   or dropped. Existing tables, RPCs, `activity_feed`, the 2026-12-25 lock,
   artwork hiding and plug-in bundles stay untouched.

   1. site_registrations_and_reminders — one row per stored registration /
      download record or .ics reminder counter, with a clean category and kind:
        FREE BEATS   / subscriber, signup, download, drop_interest, scheduled_beat
        STUDIO TOOLS / subscriber, signup, download, drop_interest, plugin_drop
      Subscriber rows carry their email and OTP verified flag. Interest rows
      read verified from their parent subscriber row. Reminder rows are
      anonymous and carry the event counter total.

   2. support_tickets_overview — every support ticket with its full message
      and context, plus the surface/page fields already kept in context.

   3. calendar_reminders_summary — refreshed .ics summary that separates
      scheduled beats from the MELTDOWN MT-201 plug-in drop.

   All three views are readable by the service role only. Idempotent: safe to
   run more than once. Apply with `supabase db push` or paste into the SQL
   editor. */

/* ------------------------------------------- 1. site registrations & reminders */

create or replace view public.site_registrations_and_reminders as
  /* Subscriber / OTP verification records. */
  select
    case when d.section = 'STUDIO TOOLS' then 'STUDIO TOOLS' else 'FREE BEATS' end as category,
    'subscriber'::text as kind,
    coalesce(nullif(d.item_id, ''), '') as item_slug,
    coalesce(d.item_title, '') as item_name,
    coalesce(nullif(d.metadata ->> 'surface', ''), '') as surface,
    d.email as email,
    d.verified as verified,
    1::bigint as count,
    d.created_at as created_at,
    d.created_at as updated_at
  from public.drop_subscribers d
  union all
  /* Signup, download and drop-interest records. */
  select
    case when i.category = 'beats' then 'FREE BEATS' else 'STUDIO TOOLS' end as category,
    i.event_type as kind,
    i.item_slug,
    coalesce(i.item_name, ''),
    coalesce(nullif(i.metadata ->> 'surface', ''), ''),
    i.email,
    s.verified,
    1::bigint,
    i.created_at,
    i.created_at
  from public.subscriber_interests i
  left join public.drop_subscribers s on s.id = i.subscriber_id
  where i.category in ('beats', 'app_and_drops')
  union all
  /* Anonymous scheduled beat and plug-in drop .ics reminders. */
  select
    case when c.category = 'app_and_drops' or c.item_slug = 'meltdown-mt-201'
      then 'STUDIO TOOLS'
      else 'FREE BEATS'
    end as category,
    case when c.category = 'app_and_drops' or c.item_slug = 'meltdown-mt-201'
      then 'plugin_drop'
      else 'scheduled_beat'
    end as kind,
    c.item_slug,
    ''::text as item_name,
    c.surface,
    null::text as email,
    null::boolean as verified,
    c.total as count,
    c.created_at,
    c.updated_at
  from public.event_counters c
  where c.event = 'ics_download';

comment on view public.site_registrations_and_reminders is
  'Service-role view of FREE BEATS and STUDIO TOOLS registrations, downloads, subscriber OTP records and scheduled_beat / plugin_drop .ics reminders: category, kind, item_slug, item_name, surface, email, verified, count, created_at, updated_at.';

revoke all on table public.site_registrations_and_reminders from public, anon, authenticated;
grant select on table public.site_registrations_and_reminders to service_role;

/* ---------------------------------------------------- 2. support tickets overview */

create or replace view public.support_tickets_overview as
  select
    t.id,
    t.email,
    t.subject,
    t.message,
    coalesce(nullif(t.context ->> 'surface', ''), '') as surface,
    coalesce(nullif(t.context ->> 'page', ''), '') as page,
    t.context,
    t.created_at
  from public.support_tickets t;

comment on view public.support_tickets_overview is
  'Service-role view of support_tickets with full ticket details, message, context, surface and page.';

revoke all on table public.support_tickets_overview from public, anon, authenticated;
grant select on table public.support_tickets_overview to service_role;

/* ---------------------------------------------------- 3. calendar reminders summary */

create or replace view public.calendar_reminders_summary as
  select
    case
      when c.category = 'app_and_drops' or c.item_slug = 'meltdown-mt-201'
        then 'plugin_drop'
      else 'scheduled_beat'
    end as reminder_kind,
    c.item_slug,
    c.surface,
    c.total,
    c.updated_at as last_updated
  from public.event_counters c
  where c.event = 'ics_download';

comment on view public.calendar_reminders_summary is
  'Service-role view of calendar reminders: separates scheduled_beat from plugin_drop (meltdown-mt-201) with item_slug, surface, total and last_updated.';

revoke all on table public.calendar_reminders_summary from public, anon, authenticated;
grant select on table public.calendar_reminders_summary to service_role;
