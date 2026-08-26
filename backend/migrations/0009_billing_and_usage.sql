-- Who is paying, and what they have spent this period.
-- Run in the Supabase SQL editor after 0008_persist_on_demand.sql.

-- Two things were missing before this. There was nowhere to record a Stripe customer, so
-- the Account page had to call everyone Free. And there was no record of a billable action,
-- so the only way to count runs was to count `analyses` rows, which the user can delete.
-- Deleting three runs would have handed back three runs.

-- Both tables are written by the service role only. `authenticated` may read its own rows
-- and nothing more. This is the part that matters: 0002 grants every table in this schema
-- to `authenticated` by default, so a plan column on a table the user can write is a plan
-- column the user can set. The revokes below are not optional.

-- --------------------------------------------------------------- subscriptions

create table if not exists subscriptions (
  user_id uuid primary key references auth.users on delete cascade,
  -- Stripe stays the source of truth. These columns are a cache so a page load does not
  -- have to call Stripe, and they are only ever written from a verified webhook.
  stripe_customer_id text unique,
  stripe_subscription_id text,
  plan_id text not null default 'free'
    check (plan_id in ('free', 'beta_monthly', 'beta_quarterly')),
  plan_status text not null default 'active'
    check (plan_status in ('active', 'past_due', 'canceled')),
  -- The billing period Stripe is charging for. Null on Free, where the calendar month is
  -- the period. A paid plan bought on the 20th must not reset its quota on the 1st.
  current_period_start timestamptz,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- usage_events

create table if not exists usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (
    kind in ('analysis', 'rewrite', 'workspace_scan', 'interview_set', 'interview_score')
  ),
  -- set null, not cascade, on purpose. Deleting an analysis removes the run from history.
  -- It does not undo the model calls that were already made and already paid for.
  analysis_id uuid references analyses on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists usage_events_user_kind_idx
  on usage_events (user_id, kind, created_at desc);

-- ------------------------------------------------------------------------ RLS

alter table subscriptions enable row level security;
alter table usage_events  enable row level security;

drop policy if exists "read own subscription" on subscriptions;
create policy "read own subscription" on subscriptions
  for select using (user_id = auth.uid());

drop policy if exists "read own usage" on usage_events;
create policy "read own usage" on usage_events
  for select using (user_id = auth.uid());

-- ---------------------------------------------------------------------- Grants
-- Read only for the caller. Writes go through the service role, which bypasses RLS.
-- The revokes undo the blanket grant and the default privileges set in 0002.

revoke insert, update, delete on subscriptions from authenticated;
revoke insert, update, delete on usage_events  from authenticated;

grant select on subscriptions to authenticated;
grant select on usage_events  to authenticated;

grant all on subscriptions to service_role;
grant all on usage_events  to service_role;

-- ---------------------------------------------------------------- Backfill
-- One event per run already in the table, so the Account page does not report zero for
-- someone who has been using the product. Skipped once any event exists, so re-running
-- this file cannot double count.

insert into usage_events (user_id, kind, analysis_id, created_at)
select a.user_id, 'analysis', a.id, a.created_at
  from analyses a
 where not exists (select 1 from usage_events);

comment on table subscriptions is
  'Cached Stripe state per user. Written by the service role from webhooks only.';
comment on table usage_events is
  'One row per billable action. Insert only, and never removed when an analysis is deleted.';
comment on column usage_events.analysis_id is
  'The run this action belongs to, or null once that run was deleted. Not a cascade.';
