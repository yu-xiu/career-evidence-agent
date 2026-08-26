# Pricing

This file is the product: names, caps, and what is wired. For a copyable recipe with no live numbers or secrets, see [`pricing-playbook.md`](./pricing-playbook.md).

Public page. Three columns on a wide screen: Free, Beta Pro monthly, Beta Pro quarterly. Stacked on a phone.

## Plans

**Free.** 2 analyses / month. Reopen saved runs free. Unlimited Experience and Applied. 1 resume rewrite, 1 Evidence Agent scan, 1 interview set, 3 answer scores.

**Beta Pro monthly.** $15 / month (list $29). 20 analyses / month. Same reopen and unlimited storage. Resume rewrites, Evidence Agent, interview sets, and answer scoring included.

**Beta Pro quarterly.** $39 / quarter (about $13 / month). Same limits as monthly.

## Checkout

The page sends `planId` (`free`, `beta_monthly`, `beta_quarterly`). Free opens sign up or Analysis. Paid calls `POST /billing/checkout`, which creates a Stripe Checkout session and returns its URL. The browser then leaves for Stripe. There is no Stripe.js in the frontend.

Account can open `POST /billing/portal` for the Stripe Customer Portal. Without keys the route returns 503, and without a saved customer it returns 404.

## Plan and usage

The plan comes from the `subscriptions` row. No row means Free.

`POST /billing/webhook` writes that row. It verifies the Stripe signature, then handles `checkout.session.completed`, `customer.subscription.updated`, and `customer.subscription.deleted`. The plan is read back from the price on the subscription rather than from the plan id the browser sent. A canceled subscription is written back as Free, so the quota goes with it. A `staff` row is never touched by a webhook.

Local testing needs the Stripe CLI:

```
stripe listen --forward-to localhost:8000/billing/webhook
```

Put the `whsec_...` it prints into `STRIPE_WEBHOOK_SECRET` and restart the API.

Usage is counted from `usage_events`, one row written after each billable action succeeds: an analysis, a rewrite, a workspace scan, an interview set, an answer score, a prep plan. Reopening a saved run writes nothing. Re-running the same job writes another event.

Limits are not enforced on the routes yet. Account shows the count against the cap, and the count can go past it.

Enforcement should switch on with `STRIPE_SECRET_KEY`, not with a bypass flag. Capping someone at 2 runs while there is no way to pay just breaks the product.

## Staff accounts

`staff` is a plan with no quota, for maintenance and testing. It is not on the pricing page and cannot be bought. Account shows the run count with no cap and hides Manage subscription, because there is no subscription behind it.

Grant it by email in the Supabase SQL editor, so no uuid has to be copied by hand:

```sql
insert into subscriptions (user_id, plan_id)
select id, 'staff' from auth.users
 where email = any (array['you@example.com', 'tester@example.com'])
on conflict (user_id) do update set plan_id = 'staff', updated_at = now();
```

Take it away with `update subscriptions set plan_id = 'free' where user_id = ...`.

Use this instead of an env allowlist or a bypass flag. It is keyed on the user id rather than a mutable email, it needs no deploy, and it leaves a record of who was exempt.

## Testing a paid plan

Same table, with `beta_monthly` in place of `staff`. That exercises the real paid path, including the quota, which a staff account does not.
