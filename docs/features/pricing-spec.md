# Pricing spec

This file is the product: names, caps, and what is wired. For a copyable recipe with no live numbers or secrets, see [`pricing-playbook.md`](./pricing-playbook.md).

Public page `/pricing`. Three columns on a wide screen: Free, Beta Pro monthly, Beta Pro quarterly. Stacked on a phone.

## Plans

**Free.** 2 analyses / month. Reopen saved runs free. Save the resume as PDF or .txt. Unlimited Experience and Applied. 2 resume rewrites, 2 Evidence Agent scans, 2 interview sets, 3 answer scores, 8 Experience screenshot reads.

The PDF and .txt row is on every card because the download is free on every plan and is never metered. It is worded as the resume on the page rather than a tailored resume: Keep and Pass live in browser state, so the file is this version of the document. See [`resume-edits-spec.md`](./resume-edits-spec.md).

**Beta Pro monthly.** $15 / month (list $20). 200 analyses / month. Same reopen and unlimited storage. Resume rewrites, Evidence Agent, interview sets, answer scoring, and screenshot reads included.

**Beta Pro quarterly.** $39 / quarter (list $45, about $13 / month). 250 analyses / month, the reason to commit to a quarter. Everything else matches monthly.

The page carries a founding price promise above the cards: the first 50 subscribers keep the price they signed up at for as long as the subscription stays active, and a later list price rise does not reach them. Nothing in the code enforces this. Stripe keeps an existing subscription on the Price it was created with, so honouring it means leaving those subscriptions alone and creating a new Price for the new rate rather than editing the old one.

The screenshot cap is looser than the others because the constraint is not the model bill. One read costs about half an analysis. It carries a number so the route can refuse a loop: four 8 MB images per call, read synchronously on a single API process, saturates the service long before it costs anything.

## Checkout

The page sends `planId` (`free`, `beta_monthly`, `beta_quarterly`). Free opens sign up or Analysis. Paid calls `POST /billing/checkout`, which creates a Stripe Checkout session and returns its URL. The browser then leaves for Stripe. There is no Stripe.js in the frontend.

Account can open `POST /billing/portal` for the Stripe Customer Portal. Without keys the route returns 503, and without a saved customer it returns 404.

## Plan and usage

The plan comes from the `subscriptions` row. No row means Free.

`POST /billing/webhook` writes that row. It verifies the Stripe signature, then handles `checkout.session.completed`, `customer.subscription.updated`, and `customer.subscription.deleted`.

A completed Checkout session only grants a plan when its `payment_status` is `paid` or `no_payment_required`. Stripe completes the session when the order is placed, so a delayed notification method can complete one before the money lands; that case stores the customer id and waits for the subscription event that follows the payment.

Every handler then retrieves the subscription and writes the row from that read rather than from the event payload, because events are retried for days and are not ordered: an update generated before a cancellation and delivered after it would otherwise put the paid plan back. The plan is named from the price on the subscription rather than from the plan id the browser sent. A canceled subscription is written back as Free, so the quota goes with it. A failed retrieve writes nothing and waits for Stripe to retry. A `staff` row is never touched by a webhook.

Local testing needs the Stripe CLI:

```
stripe listen --forward-to localhost:8000/billing/webhook
```

Put the `whsec_...` it prints into `STRIPE_WEBHOOK_SECRET` and restart the API.

Usage is counted from `usage_events`, one row written after each billable action succeeds: an analysis, a rewrite, a workspace scan, an interview set, an answer score, a screenshot read, a prep plan. Reopening a saved run writes nothing. Re-running the same job writes another event.

## The wall

`POST /analyses` refuses a run the plan does not cover. The check happens before the analysis row is written and before any model call, so a refused run costs nothing and leaves no row in Past analyses.

It answers 402 with `{ code, message, planId, kind, used, limit }`. The page that was blocked reads that and shows an upgrade card in place, with the inputs still on the form. It does not send the person to Pricing. Free sees Subscribe monthly with the quarterly price as a quieter second line. A paid account that has used its month of analyses has no higher tier, so the card points at the chat button in the bottom right corner. Manage subscription stays as a quieter link.

## The count on the analysis page

Next to Run analysis is one line: `1 of 2 analyses left this month`. An account with no cap says how many it has run and no more.

It comes from `usage.analysesLeft` on `GET /account`, refreshed after every run. At zero the footer row is replaced by the same upgrade card the 402 shows, so nobody has to spend a click to find out they are out. The 402 still guards the race where the count was read a moment too early.

Clicking Subscribe writes the resume, title, job description, file name, and privacy toggle to `sessionStorage` under `daresume.analysisDraft`. Checkout leaves the app, so without that the person pays and comes back to an empty form. The analysis page restores the draft once on mount and deletes it. Set `STRIPE_SUCCESS_URL` to the `/analysis` path so they land back on the form they were filling.

Enforcement is `ENFORCE_QUOTAS`, and it defaults to on. Turning it off is for a deployment with no working Checkout, because capping someone at 2 runs while there is no way to pay just breaks the product. Staff has no cap. A lapsed paid plan reads as Free, so it is capped at 2.

It used to be derived from `STRIPE_SECRET_KEY`, which said the same thing in a way that failed open: one empty env var made every plan unlimited, usage kept counting, nothing errored, and the model bill was the only evidence. A missing key now breaks buying, which somebody notices, rather than capping, which nobody did. The API logs a warning at startup in both directions: caps off at all, or caps on with no Stripe key.

Rewrite, workspace scan, interview set, answer score, and Experience screenshot read refuse the same way as analyses. Each answers 402 with `{ code, message, planId, kind, used, limit }` before the model call. A stored rewrite or scan still opens for free at zero left. Prep plan and topic sort record usage and have no cap, because the pricing page never named a number for them.

All six also run one at a time per person. The count a cap is measured against only moves once an action has succeeded, so the window between the check and the count going up is the whole action: requests fired together would all read the same number and all pass, which makes the ceiling the caller's concurrency rather than the number on their plan. A second action of the same kind while one is running answers 429 rather than queueing, because a queue of fifty would park fifty connections on one instance to wait its turn. The page starts one at a time, so the only thing this turns away is a double submit or a script.

That gate is in process, which is only enough while the API runs as a single uvicorn worker in a single instance. `render.yaml` says so next to `startCommand`. Adding workers or a second instance needs the gate moved to a Postgres advisory lock around the count and the insert first, or the cap goes back to being enforced once per process.

The screenshot importer reads `GET /account` when it opens, so a plan already at zero shows the wall before anyone picks four images. The 402 still guards the race.

Free that hits a cap sees Subscribe monthly on the page they were on. Beta Pro that hits its analysis cap has no higher tier, so the card points at the chat button in the bottom right corner.

Every cap is worded per month, on every plan. Free and staff count from the first of the UTC month. A paid plan counts from a month anchored on its billing date, so the quarterly plan gets 250 analyses each month of its quarter rather than 250 to spread over three. `entitlements._month_slice_start` walks `current_period_start` forward a month at a time to find the window today falls in, which also self corrects a `current_period_start` the webhook has not refreshed yet.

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
