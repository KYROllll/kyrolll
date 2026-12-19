/* Subscriber updates / drops + unsubscribe support.

   Adds the `update` source so release, drop and update notifications can be
   recorded in the same one-row-per-address table, and an explicit unsubscribe
   flag so the announcement sender can skip addresses that opted out without
   deleting their row.

   Apply with the Supabase CLI (`supabase db push`) or paste into the SQL
   editor. Idempotent. */

alter table public.drop_subscribers
  drop constraint if exists drop_subscribers_source_known;
alter table public.drop_subscribers
  add constraint drop_subscribers_source_known
  check (source in ('beat', 'app', 'plugin', 'update'));

alter table public.drop_subscribers
  add column if not exists unsubscribed boolean not null default false,
  add column if not exists unsubscribed_at timestamptz;

comment on column public.drop_subscribers.unsubscribed is
  'True once the address has opted out of further mail. The row is kept so a\n  later opt-in can re-enable it; the announcement sender skips these rows.';

create index if not exists drop_subscribers_active_idx
  on public.drop_subscribers (email)
  where opted_in and not unsubscribed;

/* The wider RPC keeps its eight arguments and gains no new ones: update\n   notifications arrive as source = ''update'' with the category in metadata,\n   and unsubscribe is a service-role operation outside this function. */
