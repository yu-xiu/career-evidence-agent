# Pricing page playbook

A reusable recipe for a public pricing page plus Stripe subscriptions. Copy the pattern into another app. Swap the plan names, copy, and quotas. Do not copy secrets, price ids, or live customer data from any project.

This file is the how. Product-specific numbers live in [`pricing-spec.md`](./pricing-spec.md).

## What you are building

Three surfaces, one source of truth.

1. **Pricing** (public). Compare plans. Start free, or send a paid plan id to the API.
2. **Account** (signed in). Show the current plan, usage against the cap, and a button that opens the Stripe Customer Portal.
3. **Stripe**. Checkout collects the card. Webhooks write the plan. The portal is where the person changes or cancels.

The browser never talks to Stripe. It never sees a price id. It sends a plan id and a JWT. The server maps the plan to a Price, stamps the user id onto the session, and later trusts only a signed webhook.

```
Pricing click
    -> POST /billing/checkout { planId }
    -> Stripe Checkout (hosted)
    -> success / cancel URL back to the app
    -> Stripe POST /billing/webhook (signed)
    -> subscriptions row updated
    -> Account reads that row
```

## Design

### Page shape

Public page. Same chrome as the rest of the app (shared nav, page shell, type scale).

Header: a mono eyebrow (`PRICING`), a display title, one muted sentence.

Body: three equal cards on a wide screen, stacked on a phone. Same row count on every card so Free vs paid lines up for a scan.

| Card | Role |
| --- | --- |
| Free | Zero price, outline CTA, no badge |
| Paid, shorter interval | Featured: stronger border, filled CTA, one badge |
| Paid, longer interval | Outline CTA, a second badge that names the savings |

Do not invent a second look for this page. Reuse card radius, border, shadow, and the existing primary color. One featured card is enough.

### Card anatomy

Top to bottom, every card:

1. Eyebrow (mono, 10px, letter-spaced). Featured eyebrow uses primary.
2. Optional badge, right aligned, same row as the eyebrow. Keep the row height even when a card has no badge.
3. Plan title (display, about `text-xl`).
4. Price (display, about `2rem`) plus a period (`/ month`, `/ quarter`).
5. Aside line (list price, or effective monthly on a longer interval). Empty cards still reserve the line so the lists start together.
6. Feature list. Same number of rows. A check icon, then one short line.
7. Full-width CTA. Featured is filled primary. The others are outline.

Busy state: disable the paid buttons and change the label to something like `Opening checkout…`. Errors sit above the grid, one muted destructive banner, not inside a card.

### Copy rules

- One verb per CTA: `Start free`, `Subscribe monthly`, `Subscribe quarterly`. Signed in on Free: send them into the product, do not open Checkout.
- Feature lines are comparable. If Free has a quota, paid says the same thing is included, not a different benefit.
- No em dash, en dash, or hyphen used as punctuation. Hyphens inside words are fine (`sign-in`, `follow-up`).
- Do not put dollar amounts or price ids in the API contract. The page catalog owns the display numbers. The server owns the Stripe Price.

### Catalog in code

Keep one `PLANS` map shared by the page and the checkout call.

Each paid row needs:

- `id`: a stable string the API accepts (`pro_monthly`, `pro_quarterly`, names of your choosing)
- `interval`: `month` or `quarter` (or whatever you sell)
- `amountCents`: what you charge now
- `listAmountCents`: optional, for a struck or “list” aside
- quota fields the Account page will read

Free is in the same map so the three cards cannot drift. Free is never sent to Stripe.

### Auth on the way to Checkout

Pricing is public. Paid checkout is not.

| State | Free CTA | Paid CTA |
| --- | --- | --- |
| Signed out | Open sign up | Remember the plan id, open sign up, checkout after success |
| Signed in | Enter the product | `POST /billing/checkout` |

Store the remembered plan in `sessionStorage` under a key you own. Clear it when you take it. Do not put it in the URL.

### Account, next to Pricing

The signed-in name opens Account. Minimum:

- Plan name (Free / paid / staff)
- Usage this period: `used / limit` plus a thin bar. Unlimited accounts show a count and no bar.
- **Manage subscription** → `POST /billing/portal` → Stripe Customer Portal
- **See plans** → Pricing
- Email
- Delete account, behind a confirm dialog

Hide Manage subscription when there is no Stripe customer (Free with no past purchase, and staff). A 404 from portal is worse than a missing button.

## Data model

Two tables. Both are **select only** for `authenticated`. Writes go through the service role. If your schema already grants insert/update/delete to every new table, **revoke** those rights explicitly. A plan column the user can update is a plan the user can grant themselves.

### `subscriptions`

One row per user. Missing row means Free.

| Column | Notes |
| --- | --- |
| `user_id` | Primary key, matches auth |
| `stripe_customer_id` | Unique. Needed for the portal. Reuse on the next Checkout so you do not mint a second customer |
| `stripe_subscription_id` | Current subscription, if any |
| `plan_id` | `free`, each paid id, and optionally `staff` |
| `plan_status` | `active`, `past_due`, `canceled` |
| `current_period_start`, `current_period_end` | Stripe's period. Null on Free and staff |

Paid usage is metered over Stripe's period, not the calendar month. Someone who subscribes on the 20th must not reset on the 1st.

Webhook events arrive out of order and are retried for days, so the object on the event is not necessarily current. Retrieve the subscription and write the row from that read, whole rather than field by field. Writing the payload lets an update that was generated before a cancellation, and delivered after it, put the paid plan back.

Never let a webhook demote `staff`. Skip the write if the current `plan_id` is staff.

### `usage_events`

One row per billable action. Insert only.

| Column | Notes |
| --- | --- |
| `kind` | Your billable verbs (`analysis`, `rewrite`, and so on) |
| `analysis_id` or similar | Optional. `on delete set null`, never cascade |

Count events, not product rows. If the user can delete a run, counting the runs table would hand quota back after the model was already paid for.

Write the event after the action succeeds. A failed write must not fail the request the person already waited for. Log it.

Backfill existing successful rows once when you add the table, then never run that insert again.

### Staff

Optional. A plan with no quota, not on the pricing page, not for sale. Grant by looking up a **registered** auth user by email and upserting `plan_id = 'staff'`. Unregistered emails insert zero rows and do not error. Confirm with a join before you walk away.

Do not use an env allowlist or a request-header bypass. Those are a second path and they ship by accident.

## API

JSON is camelCase. User id comes from the verified JWT, never the body.

| Method | Path | Caller | Job |
| --- | --- | --- | --- |
| POST | `/billing/checkout` | Signed-in user | Body `{ planId }`. Returns `{ url, planId }`. Browser `location.assign`s the url |
| POST | `/billing/portal` | Signed-in user | No body. Returns `{ url }` |
| POST | `/billing/webhook` | Stripe | Raw body. Header `Stripe-Signature`. Returns `{ status: "ok" }`. Keep it out of the OpenAPI schema |
| GET | `/account` | Signed-in user | Plan, email, name, usage this period |

Checkout and portal: no secret key → 503. No price configured for that plan → 503. Stripe SDK error → 502. Portal with no stored customer → 404.

Webhook: no webhook secret → 503. Bad signature → 400. Unknown event types: still 200, so Stripe stops retrying.

Checkout session fields that must be set on the server:

- `mode: subscription`
- `line_items`: one Price from settings, quantity 1
- `success_url`, `cancel_url`
- `client_reference_id`: JWT user id
- `metadata.userId` and `metadata.planId`
- `subscription_data.metadata` with the same pair, because the subscription object may land before the session object
- `customer` if you already stored a customer id, else `customer_email` from the JWT

Never accept a price id, customer id, or user id from the browser.

On `checkout.session.completed`, check `payment_status` first. A completed session is not a paid one: Stripe completes it when the order is placed, and a delayed notification method leaves it unpaid until the money lands. Only `paid` and `no_payment_required` may grant a plan. Anything else stores the customer id and waits for the subscription event that follows the payment.

Every subscription event, and the paid session too, then retrieves the subscription and writes the row from that read. Name the plan from **its price id**, never from the plan id you sent. A canceled (or equivalent) status maps the plan back to Free so the quota leaves with the payment. If the retrieve fails, write nothing: guessing either sells access nobody paid for or takes away access somebody did, and Stripe will retry the event.

Map Stripe statuses into the three you store. Anything not clearly paid and not clearly gone is `past_due`, which the app should treat as Free until it recovers.

## Frontend tech

| Piece | Choice |
| --- | --- |
| Page | Same SPA as the rest of the product. Pricing is a public route |
| Checkout JS | None. No Stripe.js, no Elements, no publishable key in the browser |
| Catalog | One TypeScript map of plans |
| Money | Store cents. Format at the edge (`$` plus dollars) |
| After sign up | If a paid plan was remembered, fire checkout immediately |
| Portal | Same pattern: API returns a url, browser leaves |

## Backend tech

| Piece | Choice |
| --- | --- |
| API | FastAPI (or equivalent). Billing router isolated from product routers |
| Auth on checkout/portal | Same JWT guard as the rest of the API |
| Auth on webhook | Stripe signature on the **raw** body. Do not parse JSON first |
| SDK | Official Stripe library. Secret key only on the server |
| DB writes | Service-role client, after the signature check |
| Price map | Env: one secret key, one webhook secret, one price id per paid plan, three return URLs |

Settings names to copy as a template (values stay empty in git):

```
ENFORCE_QUOTAS=true
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_<PAID_PLAN_A>=
STRIPE_PRICE_<PAID_PLAN_B>=
STRIPE_SUCCESS_URL=http://localhost:5173/?billing=success
STRIPE_CANCEL_URL=http://localhost:5173/?billing=cancel
STRIPE_PORTAL_RETURN_URL=http://localhost:5173/
```

Do not commit filled values. Do not paste live or test secrets into this file, into tickets, or into screenshots of the playbook.

## Steps (in order)

### 1. Schema before Stripe

Add `subscriptions` and `usage_events` with RLS, a select grant, and an explicit revoke of writes. Default `plan_id` is `free`. Wire `GET /account` to read the row and count events. Product routes still do not have to enforce a cap.

Until webhooks exist, every account is Free unless you set a row by hand.

### 2. Stripe Dashboard (test mode first)

1. Create one Product per thing you sell, or one Product with two Prices. Recurring.
2. Copy the Price ids into env. Never into the frontend.
3. Enable Customer Portal (Settings). Without this, portal sessions fail even with a valid customer.
4. Put the secret key in env. Restart the API.

### 3. Wire Checkout and Portal

Implement the two POST routes as above. Pricing paid CTAs call checkout. Account calls portal. Confirm a signed-in click leaves for Stripe and the cancel URL brings them back.

### 4. Wire the webhook

Implement `POST /billing/webhook`. Locally:

```
stripe listen --forward-to localhost:<api-port>/billing/webhook
```

Put the signing secret the CLI prints into `STRIPE_WEBHOOK_SECRET` and restart. That secret is not the Dashboard one. Production uses a Dashboard endpoint on the public API URL, with its own signing secret.

Handle at least:

- `checkout.session.completed`
- `customer.subscription.updated`
- `customer.subscription.deleted`

### 5. Prove the loop

1. Test card in Checkout (use Stripe's published test numbers, not a real card).
2. Confirm `subscriptions` has `stripe_customer_id`, a paid `plan_id`, and a period.
3. Refresh Account. Plan and cap should match the paid catalog.
4. Open the portal, cancel, wait for the webhook, confirm the row is Free again.
5. Staff accounts, if you have them, must stay staff through that whole sequence.

### 6. Enforce last

Do not cap unpaid users while Checkout is down. A 2-run wall with no way to pay is a broken product.

When keys are live and webhooks write plans, enforce on the billable POSTs. Use the same `plan_id` and event count Account already shows.

Give enforcement a setting of its own, defaulting to on, and turn it off deliberately for the phase where Checkout does not work yet. The tempting shortcut is to derive it from “secret key is set”, which needs no new setting and reads well. Do not: it fails open. One empty or renamed env var makes every plan unlimited, usage keeps counting, nothing errors, and the model bill is the only evidence. A missing key should break buying, which somebody notices, not capping, which nobody does. Log a line at startup in both directions.

Enforcing is also not the same as being safe from a burst. If the usage row is written after the action succeeds, then the window between the check and the count rising is the whole action, and requests sent together all pass the same check. The ceiling becomes the caller's concurrency rather than the number on the plan. Either hold one action per person and kind at a time, or claim the unit before the work under a database lock and release it if the work fails.

Paid period: Stripe timestamps. Free: calendar month (UTC is fine if you pick one and stick to it).

## What not to do

- Put a Stripe publishable key or Price id in the frontend.
- Trust `planId` from the webhook metadata as the paid plan. Reverse-lookup the Price.
- Store card numbers, payment method ids, or raw webhook payloads you do not need.
- Count deletable product rows as quota.
- Grant `authenticated` write on `subscriptions` or `usage_events`.
- Add a “bypass billing” header for local work. Set `plan_id` on your own row instead.
- Copy another project's secret key, webhook secret, Price id, customer id, or email list into the new app.

## Checklist for a new app

- [ ] Three-card public page, shared chrome, one featured paid card
- [ ] Shared plan catalog in code, cents on the client, Prices only on the server
- [ ] Signed-out paid click remembers the plan, then sign up, then checkout
- [ ] `subscriptions` + `usage_events`, user can select, only service role writes
- [ ] Checkout stamps JWT user id on the session and the subscription
- [ ] Webhook verifies the raw body, maps Price → plan, canceled → Free
- [ ] Portal uses the stored customer id
- [ ] Account shows plan, usage, portal, email, delete
- [ ] Staff (optional) is unlimited, hidden from Pricing, ignored by webhooks
- [ ] Test mode proven before live keys
- [ ] No secrets in git or in this document
