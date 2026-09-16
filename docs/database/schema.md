# Database schema

Postgres lives in Supabase. Enable `vector` and `pgcrypto`. Run migrations in order from `backend/migrations/`.

Every user table has row level security. A user can only read and write their own rows. The backend queries with the caller JWT.

## profiles

Proof that the person signed up. `id` matches `auth.users.id`.

The auto insert trigger from `0001` was removed in `0002`. Only `POST /account/register` writes this row.

## memory_entries

One resume entry. Heading plus bullets, as written.

| Column | Notes |
| --- | --- |
| kind | `project`, `experience`, `skill`, or `evidence` |
| title, body | Required text |
| metadata | Extra fields such as role, period, year, tags, impact, and `source` (`resume_ingest` or `screenshot`) |
| verified | Reserved. Older follow-up answers used this. |

## memory_chunks

Embedded pieces of an entry. Used for search.

`match_memory_chunks(user_id, embedding, limit)` returns nearest chunks for that user.

## memory_duplicates

Ingest found something that looks like an existing entry. The user must merge, keep both, or discard.

| Column | Notes |
| --- | --- |
| title, body, metadata | The new candidate, unchanged |
| similar_to | The existing entry |
| similarity | Cosine score from 0 to 1 |

## analyses

One scored run.

| Column | Notes |
| --- | --- |
| role, company | Job title and company name |
| jd_text, resume_text | Inputs. The upload file is not stored. |
| resume_hash, jd_hash | Used by match to find a repeat |
| overall_score, summary, recommendation | Verdict |
| categories, gaps, trace | JSON for the results page |
| token_usage | Cost diagnostics |
| rewrites, workspace_scan | Null until generated |
| status | `running`, `done`, or `error` |

## evidence_matches

One JD requirement scored against the resume.

Status is `match`, `partial`, or `gap`. Short labels sit in `requirement_label` and `evidence_label`. Full text stays in `requirement` and `resume_evidence`.

Rows delete when the analysis deletes.

## followups

Retired. The evidence agent replaced the old question list. The table is kept so old answers are not dropped.

## applications

Job tracker. `rounds` is JSON: who, questions, notes, date.

| Column | Notes |
| --- | --- |
| rounds | Each round: who you talked with, what they asked, how it went, the date |
| prep_plan | The next round plan. Null until the user presses Plan next. Added in `0013`. |
| prep_plan_at | When it was written, so a plan made before the last round reads as stale |

`prep_plan` is stored for the same reason `analyses.rewrites` is: it costs a model call, so opening the card again has to read the copy rather than buy a second one. A new plan is only written when the user asks for one.

## interview_sessions

One practice run. Added in `0011`, before that the queue lived in the browser and a reload threw away work that had already been billed.

| Column | Notes |
| --- | --- |
| label | Named after the job when it came from Applied, else the first line of the JD |
| application_id | The Applied row this prepares for. Null when practice started on its own. |
| jd_text | The JD the questions came from |
| questions | The bank: generated questions plus any the person typed. Each item may carry a `topic` for grouping. |
| results | `questionId -> { answer, followupAnswer, feedback }`. A missing id means not scored yet. |
| queue_index | Where they stopped, so Resume opens the same question |

`results` is keyed by question id and kept apart from `questions` on purpose. Generating a fresh bank replaces the generated questions, and a positional key would hand an old score to a new question.

`application_id` was added in `0012` and is `on delete set null`, never cascade. Dropping an application you did not get is not a reason to lose the practice you did for it. Same rule as `usage_events.analysis_id`.

Reads and writes here are free. The model calls behind a session were already metered as `interview_set` and `interview_score`.

## subscriptions

Cached Stripe state, one row per user. Missing row means Free.

| Column | Notes |
| --- | --- |
| stripe_customer_id | Needed to open the Customer Portal |
| stripe_subscription_id | The active subscription, if any |
| plan_id | `free`, `beta_monthly`, `beta_quarterly`, or `staff` |
| plan_status | `active`, `past_due`, or `canceled` |
| current_period_start, current_period_end | The period Stripe is charging for. Null on Free. |

The caller can read their own row and cannot write it. Only the service role writes, from a verified webhook. A plan column the user can update is a plan the user can grant themselves.

`staff` is for maintenance and testing accounts. No quota, no Stripe subscription, no Checkout. It is set by hand in SQL, which is also why it has to live on a table the browser cannot write.

## usage_events

One row per billable action. Insert only.

| Column | Notes |
| --- | --- |
| kind | `analysis`, `rewrite`, `workspace_scan`, `interview_set`, `interview_score`, `prep_plan`, `screenshot_read` |
| analysis_id | The run it belongs to. `on delete set null`, never cascade. |

Quotas count rows here, not rows in `analyses`. Counting analyses would let someone delete old runs to win back quota, and those runs already cost money. Deleting an analysis leaves its usage events in place.

## support_chunks

The support assistant's knowledge base. One row per `##` section of the four Markdown files under `docs/support/`.

| Column | Notes |
| --- | --- |
| source | The file the text came from, such as `privacy.md`. Shown under an answer. |
| category | `faq`, `terms`, `privacy`, or `contact`. What retrieval filters on. |
| heading | The section heading, also repeated at the top of `content` |
| content | Heading plus body, which is what was embedded |

The same text for everybody, so there is no `user_id` and no policy. RLS is on with no policy at all, which denies every role and leaves the service role, which bypasses it. The revokes in `0016` matter because `0002` set default privileges that hand every new table in this schema to `authenticated`.

`match_support_chunks(embedding, category, limit)` returns the nearest chunks. A null category searches every document, which is the second pass the router takes when the first comes back thin.

Written by `backend/scripts/ingest_support.py`, run by hand after editing anything under `docs/support/`. The script rewrites the table whole rather than upserting, because a renamed heading would otherwise leave the old row behind answering out of a version of the document that no longer exists.

## audit_log

Service role only. Users cannot select it.
