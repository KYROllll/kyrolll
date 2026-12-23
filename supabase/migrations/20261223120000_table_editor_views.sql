/* Table Editor views for the pre-drop dashboard.

   Views only: no tables are created, altered or dropped, and no auth/OTP
   tables or existing views (including `support_tickets` and `activity_feed`)
   are touched.

   `calendar_reminders_summary` reads `event_counters` for `ics_download` and
   separates scheduled beat reminders from the MELTDOWN MT-201 plugin drop
   (`meltdown-mt-201`). Each row keeps the item slug, surface, total count and
   last update time.

   Beat claims/licenses have no Supabase table in the migrations. The store
   keeps exclusive claims in `data/exclusive-claims.json` and the ntfy claim
   bus, so no beat-claims view is created here.

   Idempotent: safe to run more than once. Apply with `supabase db push` or
   paste into the SQL editor. */

/* ------------------------------------------- 1. calendar reminders summary */

drop view if exists public.calendar_reminders_summary;

create view public.calendar_reminders_summary as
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
