# Architecture

DaResume maps a job description to proof on a resume, then helps close the gaps. The score answers one question: how does this resume read against this job? Experience, interview prep, and resume edits sit around that answer. They never change it.

This file is the current picture. Longer history lives in `Architecture/`. API paths are in `docs/api/contracts.md`. Tables are in `docs/database/schema.md`. Hosted services are in `docs/services.md`.

Read these first if you are changing code: tech stack, system design, database design, UI conventions, and constraints you must not break.

## Tech stack

| Layer | What we use | Notes |
| --- | --- | --- |
| Frontend | React 18, TypeScript, Vite 6 | SPA. `App.tsx` holds `page` and writes it to the URL with the History API. No React Router. |
| UI | Tailwind 4, Lucide icons | Tokens live in `frontend/src/styles/theme.css`. |
| Fonts | Bricolage Grotesque, Geist Mono, DM Sans | Display, mono labels, body. |
| Auth client | `@supabase/supabase-js` | Browser holds the session. |
| API | FastAPI, Uvicorn, Pydantic v2 | camelCase models in `backend/app/schemas.py`. |
| Auth server | Supabase JWT | `get_current_user`. Optional local HS256 if `supabase_jwt_secret` is set. |
| Agent | LangGraph | One compiled graph for a scored run. Nodes call the OpenAI SDK. LangChain packages are in `requirements.txt` but unused. |
| LLM | OpenAI chat | Default `chat_model`. Structured output via `beta.chat.completions.parse`. Screenshots go to `vision_model`, which falls back to `chat_model`. |
| Embeddings | `text-embedding-3-small`, 1536 dims | Written to `memory_chunks`. |
| Database | Supabase Postgres + pgvector | One store. No Chroma, no Redis. |
| Files | pypdf, python-docx | Parse in memory. Do not persist the upload. A PDF drawn one glyph at a time is rebuilt from its own gap widths when a word space was drawn (Canva), or from a second read in layout mode when it was not. See `resume-analysis-spec.md`. Screenshots are read the same way, by the model rather than a parser. |
| Hosting | Frontend on Vercel, API on Render | CORS from `allowed_origins`. |

There is no job queue, no SSE, and no second vector database. Keep it that way unless the product needs them.

## System design
**Shape.** A browser SPA, Supabase Auth, one FastAPI process, one Postgres (with pgvector), and OpenAI. The API is synchronous: a request starts the work and returns when it finishes. There is no worker, no queue, and no websocket.

**Trust boundary.** The browser may talk to Auth. It may not talk to Postgres. All data reads and writes go through FastAPI with a JWT. FastAPI then uses a user-scoped Supabase client, so RLS is the second lock.

**Who does what.**

| Piece | Owns |
| --- | --- |
| Browser | Pages, session, file pick. Parses nothing. |
| Supabase Auth | Users, tokens, OAuth. |
| FastAPI | Auth check, CORS, routes, redaction, persist. |
| LangGraph | One scored run: extract, evaluate, verdict, ingest. |
| Agent methods | Rewrite and workspace scan, only when asked. |
| OpenAI | Structured chat and embeddings. |
| Postgres | Rows, RLS, vector search. |

**Sync vs later.** Scoring is one HTTP POST. Rewrite and scan are later POSTs on the same analysis. Interview generate and evaluate are also one-shot POSTs. Applied writes are ordinary CRUD.

```
                         ┌─────────────────────┐
                         │        User         │
                         │   Browser / Client  │
                         └──────────┬──────────┘
                                    │ HTTPS
                                    ▼
                     ┌──────────────────────────────┐
                     │   Frontend: React / Vite     │
                     └──────────────┬───────────────┘
                                    │
              ┌─────────────────────┴─────────────────────┐
              │                                           │
              │ Supabase Auth JS                          │ REST + JWT
              ▼                                           ▼
   ┌──────────────────────┐                ┌──────────────────────────┐
   │   Supabase Auth      │                │   FastAPI                │
   │   issues JWT         │───────────────▶│   routers:               │
   └──────────────────────┘   verify JWT   │   /account               │
                                           │   /analyses              │
                                           │   /memory                │
                                           │   /interview             │
                                           │   /applications          │
                                           │   /billing               │
                                           └────────────┬─────────────┘
                                                        │
                              ┌─────────────────────────┼─────────────────────────┐
                              │                         │                         │
                              ▼                         ▼                         ▼
                 ┌────────────────────┐    ┌────────────────────┐    ┌────────────────────┐
                 │ Postgres + RLS     │    │ LangGraph          │    │ OpenAI             │
                 │ + pgvector         │    │ extract            │───▶│ chat (structured)  │
                 │                    │    │ evaluate           │    │ embeddings         │
                 │ profiles           │    │ verdict            │    └────────────────────┘
                 │ memory_entries     │◀───│ ingest (last)      │
                 │ memory_chunks      │    └────────────────────┘
                 │ memory_duplicates  │    ┌────────────────────┐
                 │ analyses           │───▶│ rewrite / scan     │
                 │ evidence_matches   │    │ (on request)       │
                 │ applications       │    └────────────────────┘
                 │ subscriptions      │
                 │ usage_events       │
                 └────────────────────┘
```

## Request paths

**Auth.** The browser talks to Supabase Auth. FastAPI never sees the password. Every API call sends `Authorization: Bearer <access token>`. The user id always comes from that token, never from the body. Password rules, hashing, and the sign in modal live in `docs/features/auth-spec.md`.

A `profiles` row means the person finished sign up. `POST /account/register` writes it. Email and password sign-in also call register after a successful password check, so a missing row is backfilled rather than rejected. `POST /account/signin` is the OAuth gate: no profile is 403, and an empty Auth user with no data may be deleted. Supabase can create an Auth user on the first OAuth click even when they meant to sign in, so the profile row is the real account flag.

**Experience.** Frontend to FastAPI to Postgres. Create and update also embed text into `memory_chunks`. Search uses `match_memory_chunks`.

**Analysis.** Frontend to FastAPI to LangGraph. Experience is not read during scoring. After the verdict, ingest files the resume. Before every run, paid or free, the frontend calls `POST /analyses/match`. The same resume, job title, and JD hash to a stored run.

**Resume Edits and Evidence Agent.** Separate POSTs on an existing analysis. First result is saved on the analysis row. A later open returns that JSON and does not call the model again.

**Interview.** Generate searches Experience, then asks the model for questions. Evaluate scores one answer. Both are billed. The run itself lands in `interview_sessions` through plain CRUD, so reopening a bank and its scores costs nothing.

**Applied.** CRUD on `applications`. `POST /applications/{id}/prep-plan` is a model call that reads the rounds, the practice filed under the job, and Experience, and is billed. The plan is stored on the row, so showing it again is free.

**Billing.** `POST /billing/checkout` takes `planId` only, looks the price up in settings, and calls Stripe `checkout.sessions.create`. The user id is the JWT. `POST /billing/portal` opens the Stripe Customer Portal for the customer id we stored. `POST /billing/webhook` is called by Stripe, verified by signature rather than a JWT, and is the only thing that writes `subscriptions`. Without `STRIPE_SECRET_KEY` checkout and portal return 503.

## Frontend pages

`App.tsx` holds `page`, the signed in user, and the auth modal. Each page change is a History API entry so the browser Back button returns to the previous screen. Paths live in `frontend/src/lib/route.ts`. `Nav` is always on screen. A site footer with copyright, Terms, Privacy, Contact, and “Powered by Darluwin AI Labs” sits on every page. Landing, Features, feature stories, Pricing, Terms, Privacy, and Contact are public. Every other page opens the sign in modal if there is no user.

| Page | Path | Code | Role |
| --- | --- | --- | --- |
| Landing | `/` | `LandingPage` | Pitch and preview |
| Features | `/features` | `FeaturesPage` | What the product does. Create account (or Try analysis when signed in) goes to Analysis |
| Feature story | `/features/:slug` | `FeatureDetailPage` | Public walkthrough. Cards do not open gated product pages |
| Pricing | `/pricing` | `PricingPage` | Free and Beta Pro. Checkout sends `planId` to `/billing/checkout` |
| Terms | `/terms` | `TermsPage` | Terms of use |
| Privacy | `/privacy` | `PrivacyPage` | Privacy policy |
| Contact | `/contact` | `ContactPage` | Email for Darluwin AI Labs |
| Ask Dar Bot | floating widget | `SupportWidget` | Support assistant on any page. Signed in, it answers from the support docs via `POST /support/ask`. Signed out, or when it hands over, it is the comment form, which `POST /feedback` emails via Resend. Drawn in `docs/features/support-diagrams.md` |
| Account | `/account` | `AccountPage` | Plan, usage this period, email, Stripe portal, delete account |
| Analysis | `/analysis`, `/analysis/:id` | `AnalysisPage` + `AnalysisResultsView` | Input, history, results |
| Experience | `/experience` | `CareerMemoryPage` | Cards, duplicate review, add and edit by hand, read from a screenshot |
| Interview | `/interview`, `/interview/:applicationId` | `InterviewPage` | Generate, queue, score, saved runs |
| Applied | `/applied` | `AppliedPage` | Tracker and rounds |

Results tabs lift rewrite and scan state so a tab change does not wipe them.

## Analysis graph

The scored run is one graph.

```
START → extract → evaluate → verdict → ingest_resume_to_memory → END
```

1. **extract.** Pull up to 12 requirements from the JD. Each has a category and a short label.
2. **evaluate.** For each requirement, read the resume only. Status is `match`, `partial`, or `gap`, plus confidence and the resume line that carries it.
3. **verdict.** Write the summary, recommendation, overall score, category bars, and skill gaps.
4. **ingest.** Split the resume into role and project entries. File new ones. Park lookalikes for review. Skip the model call if this exact resume hash is already in Experience.

Each node appends a `trace` event. The finished payload stores that list on the analysis row. There is no live SSE stream. While the request is in flight the UI walks a fixed `AGENT_STAGES` timer, not the real node list. The results page does not render `trace`.

`scan_workspace` and `suggest_rewrites` are methods on the same agent. They are not graph nodes. Rewrites wait for Suggest rewrites. The workspace scan waits for Scan. Opening the tab only loads the resume page, which is free. A stored result on the analysis row means a later open does not call the model again.

## Scoring

Each requirement starts from a status score: match 100, partial 55, gap 10. Confidence pulls an unsure row toward the middle, so a shaky gap does not punish the person for the model's doubt.

The overall score is the average of every requirement. A category bar is the average of the requirements in that category. The bar also stores `count`, because a one-item bar and a five-item bar should not look the same.

Experience cannot raise this number. Filing the resume happens after the number is written.

## Repeat runs

`analyses` stores `resume_hash` and `jd_hash`. Match looks for a done row with the same user and hashes. Opening that row is what makes a repeat look the same. Re-running is allowed. It calls the model again, can score a little differently, and is paid twice.

Older rows with no hash never match. History still lists them.

## On demand work

**Resume Edits** (`POST /analyses/{id}/rewrites`). Only `partial` rows. One model pass sees every partial at once, so two requirements that share a bullet do not get two conflicting rewrites. `services/rewrite.py` then checks provenance: the new line may not invent a fact, may not invent a number, and a blank must stay a placeholder. Stored in `analyses.rewrites`.

**Evidence Agent** (`POST /analyses/{id}/workspace-scan`). For each non-match, search `memory_chunks`, then one model call. It names the closest entry, says what it covers, and lists up to three next steps. It does not ask the user a quiz. Stored in `analyses.workspace_scan`.

Null on those columns means never generated. An empty list means generated and nothing to show. The UI uses that to decide whether to show the button.

**The new resume.** Resume Edits loads the uploaded resume onto the template as soon as the tab opens. That page is this version of the document, free to view and download. Suggestions only retouch bullets already on the resume, wait for Suggest rewrites, and cost 1 rewrite on the plan. They do not add missing work. Skill Gaps and the Evidence Agent are next: add experience, then analyze this job again. Keep swaps the current line onto the left. Pass leaves the original. `GET /analyses/{id}/resume-text` supplies the source text. The template matches `frontend/public/resume-template.pdf`. A stored rewrite list means a later open does not call the model again.

## Experience and duplicates

An entry is a heading plus bullets. Roles and projects share one list.

Ingest uses two checks.

1. Same employer with overlapping dates is the same role. A promotion with touching dates stays two entries.
2. A project whose embedding is at or above `duplicate_similarity` (0.86) goes to `memory_duplicates`.

The person then merges, keeps both, or discards. The machine does not merge on its own. A wrong merge would delete real work.

**From a screenshot.** `POST /memory/screenshots` takes up to 4 images, reads them with a vision model, and returns draft entries. It writes nothing. Drafts open in the ordinary entry form, and saving one is a plain `POST /memory`. A screenshot crops and a digit can be misread, so the person is the one who files it. The images are read in memory and dropped, the same rule the resume upload follows. The call is billed as `screenshot_read`.

## Privacy and security

Privacy mode is on by default for a scored run. Email, phone, SSN-like strings, street address, and LinkedIn URLs are stripped before extract, evaluate, and ingest. Name, company, and school stay. Interview generate, interview evaluate, resume rewrite, and the Applied prep plan always redact, with no toggle. Workspace scan sends resume and Experience text as stored.

Row level security is on for every user table. The API uses a Supabase client stamped with the caller JWT. Service role is for `/account` signup bookkeeping, Stripe webhook writes to `subscriptions`, and inserts into `usage_events`.

CORS is set from `allowed_origins`. Unhandled errors are turned into JSON inside the CORS layer so the browser sees a real 500 instead of "Failed to fetch".

## Cost

A scored run fans out into many model calls. Totals land in `analyses.token_usage` as JSON: input, output, reasoning, cached, and a per-node breakdown. That column is for diagnosis. The request path does not read it.

On demand tabs stay off the graph so a person who never opens them is not billed for them.

Account shows analyses used against the plan cap. Every cap is per month. Free and staff count from the first of the UTC month. A paid plan counts from a month anchored on `subscriptions.current_period_start`, so the quarterly plan gets its monthly cap three times over a quarter instead of once. `confidence_threshold` and `premium_model` remain in settings and are unused.

`entitlements.require` refuses a billable action the plan does not cover. It runs before the model call, and on `POST /analyses` also before the row is written, so a refused action costs nothing. It answers 402 with `{ code, message, planId, kind, used, limit }`. The page that was blocked reads that and shows the upgrade card in place. Free sees Subscribe. Beta Pro that has used its month of analyses has no higher tier, so the card points at the chat button in the bottom right corner.

Rewrites, workspace scan, interview generate, interview evaluate, and the Experience screenshot read refuse the same way. A stored rewrite or scan still opens at zero left. Topic sort and prep plan record usage and have no cap.

`entitlements.one_at_a_time` wraps each of those six from the check through the recording. Usage is counted from actions that have already succeeded, so the gap between the check and the count rising is the whole action, and a burst sent together would otherwise all read the same number and all run. A second action of the same kind for the same person answers 429 instead of queueing. The gate lives in one process, which holds only while `render.yaml` runs a single uvicorn worker in a single instance; `warn_if_scaled_out` logs a warning if `WEB_CONCURRENCY` says otherwise.

`entitlements.Quota.left` is the single verdict. It is null when nothing is counting, which covers staff and any deployment that sets `ENFORCE_QUOTAS` to false, because a cap with no way to pay is a broken product. That setting defaults to on and is no longer derived from `STRIPE_SECRET_KEY`, which used to mean an empty key silently made every plan unlimited. `reached` is `left == 0`. `GET /account` publishes the same numbers as `usage.actions`, so the count a page shows and the refusal the route hands back can never disagree.

## Database design

Column lists live in `docs/database/schema.md`. Migrations in `backend/migrations/` are the source of truth. Add a new numbered file. Do not edit a migration that has already been run.

```
auth.users
    └── profiles                 signup record (written only by /account/register)

user owns
    ├── memory_entries
    │       └── memory_chunks    embeddings, cascade on entry delete
    ├── memory_duplicates        parked ingest, similar_to → memory_entries
    ├── analyses
    │       └── evidence_matches cascade on analysis delete
    ├── followups                retired, keep rows, do not write
    ├── applications             rounds JSON on the row
    └── interview_sessions       one practice run, bank and scores as JSON
            application_id       optional link to applications, set null on delete

user reads, service writes
    ├── subscriptions            cached Stripe plan, one row per user
    └── usage_events             one row per billable action, insert only

service only
    └── audit_log                users cannot select
```

Rules that belong to the schema, not just the agent:

1. Every user table has RLS. Policy is `user_id = auth.uid()` (or `id = auth.uid()` on `profiles`).
2. A new table also needs a grant for `authenticated`. RLS without a grant looks like a broken API.
3. `0002` grants insert, update, and delete on every table in this schema, including tables added later. A table the user must not write needs an explicit `revoke`. `subscriptions` and `usage_events` are select only for that reason.
4. The API queries with the caller JWT (`user_client`). Service role is for `/account` and for writing `subscriptions` and `usage_events`.
5. `match_memory_chunks` is `security invoker` and filters by `user_id`.
6. Deleting an analysis deletes its evidence rows. It does not delete Experience.
7. `rewrites`, `workspace_scan`, and `prep_plan` are null until generated. Empty array means generated and empty. Do not store empty as null.
8. Do not drop `followups`. It still holds answers people typed.
9. Quotas count `usage_events`, never rows in `analyses`. A user can delete an analysis, and that must not hand back a run they already spent.

What the graph writes on a run:

| Table | When |
| --- | --- |
| `analyses` | Row created as `running`, then filled on success |
| `evidence_matches` | One row per requirement |
| `memory_entries` + `memory_chunks` | After the verdict, if the resume is new |
| `memory_duplicates` | When ingest is unsure |

## UI conventions

Match the existing chrome. Do not invent a second look.

**Layout.** `PageShell` is `max-w-6xl`, `px-5 sm:px-8`, and `pt-[var(--nav-offset)]` under the fixed nav. Landing uses the same width without the shell. Titles and body align to that padding. Do not wrap one page’s cards in a narrower `max-w-5xl` unless the user asks.

**Page header.** Mono eyebrow in tracking-widest (`ANALYSIS`, `EXPERIENCE`). Display title at `clamp(1.75rem, 4vw, 2.25rem)`. One muted sentence under it.

**Type.** `Display` is Bricolage Grotesque. `Mono` is Geist Mono. Body is DM Sans. Eyebrows and button labels are mono, 10 to 12px, letter-spaced. Use `label-xs` and `label-sm` for those labels instead of `text-[10px]` or `text-[11px]`: both step up a point on phones, where 10px reads as grit. A `text-*` utility on the same element still wins, so `label-xs sm:text-xs` grows on desktop as before.

**Phones.** Form fields are 16px below `sm`, because iOS Safari zooms the page when a focused field is smaller, which throws the layout off screen. The rule is unlayered in `theme.css` so it beats the Tailwind text utilities on those fields. Do not set an inline `fontSize` on an input or a textarea. Height reservations that keep desktop columns aligned (`min-h-*` on a card row) belong behind the breakpoint where the cards actually sit in a row, or they turn into dead space in a stacked layout.

**Color.** Page background `#f4f6fb`. Cards white. Primary blue `#4f6e9e`. Wordmark ink `#1f2a44`. “Resume” and Sign up green `#34c188`. Strong / match green `#059669`. Partial amber `#b45309`. Destructive rose `#e11d48`.

**Cards.** `bg-card rounded-xl border border-border` plus `--card-shadow`. Interview uses `.figma-card`. Do not add hover lift on cards. Feature cards on `/features` use a More details button so they read as clickable.

**Nav.** Fixed. Inner bar is 56px, plus the device safe area on notched phones. Logo mark 32px, wordmark always beside it, then a BETA pill (hidden below `sm`). At `lg` and up every link sits on the bar with auth on the right. Below `lg` the bar holds the wordmark, a green Sign up for signed out visitors, and a hamburger. Every page link plus Account, Sign in, and Sign out live in that menu, over a scrim, with rows tall enough to tap. Sign up uses brand green. Sign in is an outline.

**Footer.** On every page. Left is `© {year} Darluwin AI Labs`. Terms, Privacy, and Contact are public routes. Right is “Powered by Darluwin AI Labs”.

**Copy.** Short sentences. No em dash, no en dash, no hyphen used as punctuation. Hyphens inside words are fine. Deletes go through `ConfirmDialog`.

**State.** Shared types live in `frontend/src/types.ts`. API JSON is camelCase. If you change how a value is stored, check every page that reads it.

## Constraints you must not break

These are product rules, not style nits. A change that violates one is a bug.

1. **Never invent experience.** Prompts, rewrites, and interview text may only restate what the resume or Experience already says. No new employers, tools, or numbers.
2. **Score the resume only.** Evaluate must not read Experience. Ingest must run after the verdict. A stored row for the same resume and JD must still be valid. Re-running the model can score a little differently.
3. **Rewrites only for partials.** A match needs no edit. A gap has no source line. Verify in `services/rewrite.py` before return. A leading blank must not restate the requirement as if it were a fact.
4. **Do not auto-merge Experience.** Park lookalikes. The person chooses merge, keep, or discard.
5. **User id from the JWT only.** Never trust an id in the body.
6. **RLS on every user table.** New tables get a policy and an `authenticated` grant.
7. **Privacy mode defaults on for scoring.** Redact identifiers in extract, evaluate, and ingest unless the person turns it off. Do not fold that toggle into scan. Interview generate, interview evaluate, and rewrite stay redacted.
8. **Do not store the upload file.** Parse, keep the text on the analysis, discard the bytes.
9. **On demand stays on demand.** Do not put rewrite or workspace scan back into the main graph. Persist the first result.
10. **Null vs empty on those two columns.** Null means never asked. `[]` means asked and empty. The button depends on this.
11. **Deleting an analysis does not delete Experience.**
12. **A profile row is the account.** Register writes it. OAuth sign-in without it is 403. Email sign-in backfills via register.
13. **No second vector store.** Embeddings stay in pgvector.
14. **Copy punctuation.** No em dash, en dash, or hyphen-as-punctuation in UI, comments, commits, or docs.

## What is not built

- Supabase Storage for raw resume files
- SSE live agent trace, and a results view for the stored `trace` list
- Account export
- Password reset as a first class flow
- Quota enforcement on prep plan and topic sort. Those two record usage and refuse nobody, because no plan on the pricing page names a number for them
- A paid model tier (`premium_model` / `tier=max` has no caller)
