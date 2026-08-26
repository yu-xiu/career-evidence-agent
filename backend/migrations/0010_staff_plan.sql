-- A plan for the people who keep the product running.
-- Run in the Supabase SQL editor after 0009_billing_and_usage.sql.

-- Maintenance and testing accounts have to be able to run the paid paths without paying,
-- and without a Stripe subscription to read a plan from. `staff` is that plan: no quota,
-- no billing period, no Checkout. It lives in `subscriptions` like every other plan, so
-- it is written by the service role only and nobody can grant it to themselves.

alter table subscriptions drop constraint if exists subscriptions_plan_id_check;
alter table subscriptions add constraint subscriptions_plan_id_check
  check (plan_id in ('free', 'beta_monthly', 'beta_quarterly', 'staff'));

comment on column subscriptions.plan_id is
  'free, beta_monthly, beta_quarterly, or staff. staff has no quota and no Stripe subscription.';

-- To mark someone as staff, look them up by email so no uuid has to be copied by hand:
--
-- insert into subscriptions (user_id, plan_id)
-- select id, 'staff' from auth.users
--  where email = any (array['you@example.com', 'tester@example.com'])
-- on conflict (user_id) do update set plan_id = 'staff', updated_at = now();
--
-- To take it away again:
--
-- update subscriptions set plan_id = 'free', updated_at = now()
--  where user_id in (select id from auth.users where email = 'tester@example.com');
