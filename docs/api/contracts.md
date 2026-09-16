# API contracts

Base URL is the FastAPI app. Health check is `GET /healthz` and needs no auth.
`POST /feedback` is also public (rate limited). `POST /support/ask` is not: see Support below.

All other routes need `Authorization: Bearer <supabase access token>`.

JSON bodies and responses use camelCase.

## Feedback

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/feedback` | Send a comment from the floating widget. Emails `FEEDBACK_TO_EMAIL` via Resend. |

Body: `{ message, replyEmail?, page? }`. Returns `{ status: "sent" }`. Needs `RESEND_API_KEY`. Without it the route returns 503.

The limit is 5 per hour per address, and over it is 429. The address is the rightmost public `X-Forwarded-For` entry, the one our own proxy appended, because the leftmost is whatever the caller typed and keying on it lets one client look like a new network on every request.

## Support

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/support/ask` | One question for Ask Dar Bot. Answers from `support_chunks`, or hands over. |

Body: `{ question, history?, page? }`. `history` is `[{ role: "user" | "bot", text }]` and is sent by the client, because nothing about the conversation is stored on the server.

Returns `{ answer, escalate, intent }`. `escalate` true means the assistant declined to answer and the widget should offer the comment form.

No sources come back. Which sections an answer leaned on is how the retrieval thresholds eventually get tuned, and that is read off the log rather than handed to the person asking.

Signed in, unlike `/feedback`. The assistant can read the caller's own plan and usage, which needs an identity, and a model call on a public route is a bill anyone can run up. The limit is 40 questions an hour per account, and over it is 429. Keyed on the user id rather than the address, so one office behind one address is not one bucket.

Nothing is written. See [`features/support-spec.md`](../features/support-spec.md), drawn in [`features/support-diagrams.md`](../features/support-diagrams.md).

## Account

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/account/register` | Write a `profiles` row. Safe to call again. Used after signup and after email sign-in. |
| POST | `/account/signin` | OAuth gate: allow the session only if a profile exists. |
| GET | `/account` | Plan, email, name, and usage this period (analyses plus on demand actions). |
| DELETE | `/account` | Delete the Auth user. Cascades drop their rows. |

OAuth sign-in without a profile returns 403. An empty Auth user with no data may be deleted. Email sign-in backfills the profile via register.

`GET /account` reads the plan from `subscriptions` and counts `usage_events`. No row means Free, metered over the calendar month. A paid plan is metered over the Stripe period.

`usage` is `{ analysesUsed, analysesLimit, analysesLeft, periodStart, actions }`. `actions` is keyed by kind (`analysis`, `rewrite`, `workspace_scan`, `interview_set`, `interview_score`), each `{ used, limit, left }`. `limit` is null on staff and on a kind the plan does not cap. `left` is null whenever nothing is stopping the next one, which covers staff and any deployment that sets `ENFORCE_QUOTAS` to false. Zero means the next matching POST will be refused, and the page that would have sent it reads exactly that to show the upgrade card instead of the button.

## Analyses

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/analyses/resume-text` | Parse an uploaded resume file. The file is not stored. |
| POST | `/analyses/match` | Return a saved run if this resume, title, and JD already ran. |
| POST | `/analyses` | Start a new analysis and return the finished result. |
| GET | `/analyses` | List the last 20 runs. |
| GET | `/analyses/{id}` | Load one run, including stored rewrites and scan if any. |
| GET | `/analyses/{id}/resume-text` | The resume text this run scored. Returns `{ text, label }`. |
| DELETE | `/analyses/{id}` | Delete one run. Experience is not touched. |
| POST | `/analyses/{id}/rewrites` | Suggest rewrites for partial rows. Resume Edits calls this when the person presses Suggest rewrites. Returns stored result if present. |
| POST | `/analyses/{id}/workspace-scan` | Search Experience for gap ideas. Returns stored result if present. |

`POST /analyses` body:

```
jobTitle, jdText, resumeText, resumeLabel?, privacyMode?
```

`privacyMode` defaults to true. On a scored run, email, phone, and street address are stripped before extract, evaluate, and ingest.

`POST /analyses` returns **402** when the plan's analyses for this period are used up. The body is `{ detail: { code: "analysis_quota_reached", message, planId, kind, used, limit } }`, and the check runs before the row and before the agent, so nothing is written or billed. It is skipped only when `ENFORCE_QUOTAS` is false, which defaults to on. `POST /analyses/match` is a free lookup and never returns 402.

`POST /analyses/{id}/rewrites` and `POST /analyses/{id}/workspace-scan` return the same 402 shape with `kind` set to `rewrite` or `workspace_scan`. The check runs after a stored result is returned, so reopening work already paid for stays free at zero left.

Every billable route also answers **429** with a plain `detail` sentence when the same person already has one of that kind running. A cap is measured against actions that have finished, so without this a burst would all pass the same check at once. One at a time per person and per kind; different kinds and different people do not block each other.

A rewrite is only for `partial` evidence. A match needs no edit. A gap has no source line, so a rewrite would be invented.

`GET /analyses/{id}/resume-text` is not part of the analysis payload on purpose. Only the download in Resume Edits needs the whole document, so the results page does not carry it. It is a plain read of what the user sent, so it is free and not metered.

`rewrites` and `workspaceScan` on an analysis are `null` until generated. An empty list means generated and nothing to show.

`analyzedAt` is the raw `created_at` timestamp on both the result and the list rows. The API does not format a day out of it. The server runs on UTC, so a day formatted there reads as tomorrow for anyone west of UTC through their whole evening. The browser knows the timezone and formats it.

## Experience

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/memory` | List entries. |
| POST | `/memory` | Add an entry and embed it. |
| PATCH | `/memory/{id}` | Update an entry and re-embed it. |
| DELETE | `/memory/{id}` | Delete an entry. |
| POST | `/memory/screenshots` | Read screenshots into draft entries. Nothing is saved. |
| GET | `/memory/duplicates` | List ingest items waiting for a decision. |
| POST | `/memory/duplicates/{id}/resolve` | `merge`, `keep`, or `discard`. |

Entry kinds are `project`, `experience`, `skill`, and `evidence`. The UI mainly uses project and experience.

`POST /memory/screenshots` is multipart, with the images under a repeated `files` field. Up to 4 per call, PNG, JPEG, or WEBP, each under 8 MB. It returns `[{ kind, title, body, metadata }]` with no id, because nothing was written: the person checks each draft and saves it through `POST /memory`. The images are read in memory and dropped. An empty list means the images showed no work history, which is a normal answer and not an error. 415 is the wrong file type, 413 is too large, 400 is no images or too many, and 504 is a read that ran past the deadline. The call is a model call, counted as `screenshot_read`, and it returns the same **402** shape as analyses with `kind` set to `screenshot_read` when the plan is out. That check runs before the model, so a refused read costs nothing.

## Interview

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/interview/generate` | Make 4 questions from the JD plus a Experience search. |
| POST | `/interview/topics` | Give typed questions a theme. Reuses topics already in the bank when they fit. |
| POST | `/interview/evaluate` | Score one answer. |
| GET | `/interview/sessions` | List the newest practice runs. Summary rows only. `?applicationId=` narrows to one job, `?limit=` sizes the page (default 20, capped at 100). |
| POST | `/interview/sessions` | Save a new practice run. |
| GET | `/interview/sessions/{id}` | Load one run: bank, answers, scores, and where they stopped. |
| PATCH | `/interview/sessions/{id}` | Replace label, JD, questions, results, and queue index. |
| DELETE | `/interview/sessions/{id}` | Delete one run. |

Generate, evaluate, and topic sort are the billable calls (`interview_set`, `interview_score`, `interview_topics`). Generate and evaluate return **402** when the plan is out, same body as analyses, with `kind` set to `interview_set` or `interview_score`. Topic sort records usage and has no cap. The session routes touch no model and are never metered, so reopening a saved run is free.

Generate takes `{ jdText, count, exclude, knownTopics }`. `exclude` is the prompts already in the bank. They go into the prompt as questions not to ask again, and anything that comes back matching one of them is dropped before the response is written, so a second batch widens the bank rather than rewording the first. The route can return fewer than `count` when the model repeats itself. `knownTopics` is the themes already on screen, so a second batch joins those groups instead of opening a near duplicate beside them.

`POST /interview/topics` takes `{ prompts, known }` and returns one topic string per prompt, in the same order.

A session body is `{ label, applicationId, jdText, questions, results, queueIndex }`. `results` is keyed by question id, so regenerating the bank cannot overwrite a score that was already paid for. Each question may carry a `topic`. The list rows carry `applicationId`, `questionCount`, `scoredCount`, `averageScore`, `topics`, and `previews` instead of the answers. A preview is `{ index, prompt, topic, score }` per question, where `index` is the position in the bank and `score` is null until that question is scored. The answer text stays behind `GET /interview/sessions/{id}`.

`applicationId` is null for practice started on the Interview page. Prepare interview in Applied opens `/interview/{applicationId}`, and every run saved on that visit is filed under the job. Applied reads the same list to show what each application has covered, and asks for a bigger `limit` because it groups every run into a folder per company in one pass. The job description is not on a summary row, so opening a run in that folder fetches it with `GET /interview/sessions/{id}`.

## Applications

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/applications` | List applications. |
| POST | `/applications` | Create one. |
| PATCH | `/applications/{id}` | Replace company, title, status, dates, link, and rounds. |
| DELETE | `/applications/{id}` | Delete one. |
| POST | `/applications/{id}/prep-plan` | Plan the next round. Billable as `prep_plan`. |

Status values are `applied`, `interviewing`, `offer`, `rejected`, and `withdrawn`.

Prep plan reads the rounds on the row, the practice sessions filed under this application, and a Experience search, then returns `{ encouragement, focusAreas, practiceQuestions, nextActions }`. The JD comes from the newest practice run bound to the application, since the application row has none of its own.

The result is written back to `applications.prep_plan` and comes out on every `GET /applications`, so showing a plan again costs nothing. `{ "refresh": false }` returns the stored one. `{ "refresh": true }` pays for a new one, which is what the user wants after adding a round. PATCH cannot write `prepPlan`.

## Billing

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/billing/checkout` | Start Stripe Checkout for `beta_monthly` or `beta_quarterly`. |
| POST | `/billing/portal` | Open the Stripe Customer Portal for the signed-in user. |
| POST | `/billing/webhook` | Stripe calls this. No JWT, the signature is checked instead. |

Body of checkout is `{ planId }`. The user id comes from the JWT. Returns `{ url, planId }`.

Checkout calls Stripe `checkout.sessions.create`. Without `STRIPE_SECRET_KEY` checkout and portal return 503. Price ids stay on the server.

Portal returns 404 until the person has a `stripe_customer_id`, which the webhook writes.

The webhook needs `STRIPE_WEBHOOK_SECRET` and returns 400 on a bad signature. It handles `checkout.session.completed`, `customer.subscription.updated`, and `customer.subscription.deleted`. Any other event gets a 200 and is dropped. A session whose `payment_status` is not `paid` or `no_payment_required` stores the customer id without granting a plan. Every handler reads the subscription back from Stripe rather than trusting the event payload, so a retried or out of order delivery cannot revive a canceled plan.
