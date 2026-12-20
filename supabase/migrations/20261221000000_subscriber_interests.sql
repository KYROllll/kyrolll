/* Relational subscriber interest / notification event log.

   `drop_subscribers` stays the single source of truth for identity, consent,
   verification and unsubscribe state (one row per address). This migration
   adds `subscriber_interests`, an append-only event log linked to that row by
   `subscriber_id` (and the normalised address) that records *what* an opt-in
   asked to hear about:

     interest_type  beat | plugin | app_download | update
     item_slug      exact beat slug/id or product slug
                    (e.g. 'flesh', 'kyrolll-soul', 'meltdown-mt-201')
     item_name      human-readable item title
     source         tools | drop | beats | manager | update
     metadata       small JSON-safe context
     created_at     timestamptz

   The announcement sender can then target a single interest type and/or item
   slug (e.g. only MT-201 drop alerts or only kyrolll SOUL updates) and still
   de-duplicate + honour unsubscribe on the subscriber row.

   Security model matches the other subscriber tables:
   * RLS on, revoked from anon/authenticated, explicit deny-SELECT policy.
   * Writes only through the validated SECURITY DEFINER RPC below with a
     pinned search_path. It refuses an address that has no subscriber row so
     an interest event can never bypass the consent/opt-in register.

   Idempotent: safe to run more than once. Apply with `supabase db push` or
   paste into the SQL editor. */

create table if not exists public.subscriber_interests (
  id uuid primary key default gen_random_uuid(),
  subscriber_id uuid not null references public.drop_subscribers(id) on delete cascade,
  email text not null,
  interest_type text not null,
  item_slug text not null,
  item_name text not null default '',
  source text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint subscriber_interests_email_normalised check (email = lower(btrim(email))),
  constraint subscriber_interests_email_shape
    check (email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'),
  constraint subscriber_interests_type_known
    check (interest_type in ('beat', 'plugin', 'app_download', 'update')),
  constraint subscriber_interests_source_known
    check (source in ('tools', 'drop', 'beats', 'manager', 'update')),
  constraint subscriber_interests_slug_shape
    check (char_length(item_slug) between 1 and 200 and item_slug = lower(btrim(item_slug))),
  constraint subscriber_interests_name_length
    check (char_length(item_name) <= 200),
  constraint subscriber_interests_metadata_object
    check (jsonb_typeof(metadata) = 'object')
);

comment on table public.subscriber_interests is
  'Append-only interest/event log (beat, plugin, app_download, update), linked to the one drop_subscribers identity row. Read only by the service role for targeted Resend sends.';
comment on column public.subscriber_interests.subscriber_id is
  'The drop_subscribers row this opt-in belongs to (single source of truth for consent/unsubscribe).';
comment on column public.subscriber_interests.item_slug is
  'Exact targeted item: beat slug/id, kyrolll-soul, meltdown-mt-201, kyrolll-manager.';

create index if not exists subscriber_interests_subscriber_idx
  on public.subscriber_interests (subscriber_id);
create index if not exists subscriber_interests_email_idx
  on public.subscriber_interests (email);
create index if not exists subscriber_interests_target_idx
  on public.subscriber_interests (interest_type, item_slug, created_at desc);

alter table public.subscriber_interests enable row level security;

revoke all on table public.subscriber_interests from anon, authenticated;

/* No public read and no table-level write: the validated RPC is the only way
   in, and the service role is the only reader. */
drop policy if exists "subscriber_interests no public read" on public.subscriber_interests;
create policy "subscriber_interests no public read"
  on public.subscriber_interests
  for select
  to anon, authenticated
  using (false);

/* Validate, normalise and append one interest event. The address must already
   exist in drop_subscribers (the gate always writes that row first). */
create or replace function public.record_subscriber_interest(
  p_email text,
  p_interest_type text,
  p_item_slug text,
  p_item_name text default '',
  p_source text default 'update',
  p_metadata jsonb default '{}'::jsonb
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

  if v_source = '' then
    v_source := case v_type
      when 'beat' then 'beats'
      when 'plugin' then 'drop'
      when 'app_download' then 'manager'
      else 'update'
    end;
  end if;

  if v_source not in ('tools', 'drop', 'beats', 'manager', 'update') then
    raise exception 'unknown interest source' using errcode = '22023';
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
    (subscriber_id, email, interest_type, item_slug, item_name, source, metadata)
  values
    (v_subscriber, v_email, v_type, v_slug, v_name, v_source, v_metadata)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function
  public.record_subscriber_interest(text, text, text, text, text, jsonb)
  from public;
grant execute on function
  public.record_subscriber_interest(text, text, text, text, text, jsonb)
  to anon, authenticated, service_role;
