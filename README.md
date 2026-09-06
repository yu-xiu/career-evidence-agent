# DaResume

Map job requirements to evidence you can actually prove, then close the gaps.

This README is the map of the full stack: every service the product uses, what it owns,
and how the pieces connect. The current service list lives in [`docs/services.md`](docs/services.md).
Deeper design lives in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
API shapes live in [`docs/api/contracts.md`](docs/api/contracts.md).

## Repo layout

| Path | Role |
| --- | --- |
| `frontend/` | React SPA (Vite, TypeScript, Tailwind). Talks to Supabase Auth and the FastAPI API. |
| `backend/` | FastAPI API, LangGraph scoring graph, Stripe and Resend integrations. |
| `backend/tests/` | Pytest for scoring, rewrite checks, fingerprints, dedup, and LLM fallback. No OpenAI, no database. |
| `backend/migrations/` | Source of truth for Postgres. Run in order in the Supabase SQL editor. |
| `docs/` | API contracts, schema, feature notes, and the service inventory (`docs/services.md`). |
| `ARCHITECTURE.md` | Current system picture, scoring rules, UI conventions, hard constraints. |
| `render.yaml` | Render Blueprint for the API service. |
| `frontend/vercel.json` | SPA rewrites so History API paths work on refresh. |

## Services and building blocks

The inventory to keep current is [`docs/services.md`](docs/services.md). Everything below is a real dependency of the live product. Nothing else sits in the path.

### Hosting and runtime

| Service | What it is | What DaResume uses it for |
| --- | --- | --- |
| **Vercel** | Frontend host | Builds and serves the Vite SPA from `frontend/`. Env: `VITE_SUPABASE_*`, `VITE_API_URL`. |
| **Render** | API host | Runs FastAPI (`uvicorn` on `0.0.0.0:$PORT`) from `backend/`. Health: `GET /healthz`. Blueprint: `render.yaml`. |
| **GitHub** | Source | Repo for Vercel and Render deploys. Also used as an OAuth identity provider through Supabase. |

### Identity and data

| Service | What it is | What DaResume uses it for |
| --- | --- | --- |
| **Supabase Auth** | Auth | Email and password, Google OAuth, GitHub OAuth. Browser holds the session via `@supabase/supabase-js`. API verifies the JWT. |
| **Supabase Postgres** | Database | One database for all product rows: profiles, Experience (`memory_*`), analyses, applications, interview sessions, subscriptions, usage events. |
| **pgvector** (on Supabase) | Vector index | Embeddings for Experience search (`memory_chunks`, `match_memory_chunks`). No second vector DB. |

The browser never talks to Postgres. FastAPI queries with the caller's JWT so **Row Level Security** filters rows. The **service role** is only for account bookkeeping, Stripe webhook writes, and `usage_events` inserts.

### AI

| Service | What it is | What DaResume uses it for |
| --- | --- | --- |
| **OpenAI** | LLM and embeddings | Chat model for extract, evaluate, verdict, ingest, rewrites, workspace scan, interview generate/evaluate, prep plans. `text-embedding-3-small` (1536 dims) for Experience. |
| **LangGraph** | Agent graph (in process) | One compiled graph for a scored run: `extract → evaluate → verdict → ingest`. Not a hosted queue. Runs inside the FastAPI process. |

Resume PDF/DOCX parsing uses **pypdf** and **python-docx** in memory. The upload is never stored.

### Payments and email

| Service | What it is | What DaResume uses it for |
| --- | --- | --- |
| **Stripe** | Billing | Checkout (`POST /billing/checkout`), Customer Portal (`POST /billing/portal`), webhooks that write `subscriptions`. Plans: Free, Beta Pro monthly, Beta Pro quarterly. Staff is granted in SQL, not sold. |
| **Resend** | Transactional email | Floating “Leave a comment” widget → `POST /feedback` → email to `FEEDBACK_TO_EMAIL`. Optional until `RESEND_API_KEY` is set. |

### Frontend stack (no separate host)

| Piece | Role |
| --- | --- |
| React 18 + TypeScript | UI. `App.tsx` owns page state and History API routing (no React Router). |
| Vite 6 | Dev server and production build. |
| Tailwind 4 | Styling. Tokens in `frontend/src/styles/theme.css`. |
| Lucide | Icons. |
| Fonts | Bricolage Grotesque (display), Geist Mono (labels), DM Sans (body). |

### What we deliberately do not use

No Redis, no second vector database (Chroma and friends), no job queue, no SSE/WebSocket stream, no Stripe.js in the browser (Checkout is a redirect URL from the API).

## How the pieces connect

```
Browser (Vercel SPA)
  │
  ├─ Supabase Auth JS ──► Supabase Auth (JWT)
  │
  └─ REST + Bearer JWT ─► FastAPI (Render)
                              │
                              ├─ verify JWT
                              ├─ user-scoped Supabase client ──► Postgres + RLS + pgvector
                              ├─ LangGraph scored run ─────────► OpenAI chat + embeddings
                              ├─ Stripe Checkout / Portal / webhook
                              └─ Resend (feedback comments)
```

| Concern | Owner |
| --- | --- |
| Pages, session, file pick | Browser |
| Sign up / sign in / OAuth | Supabase Auth |
| Auth check, CORS, routes, redaction, persist | FastAPI |
| Score resume vs JD | LangGraph + OpenAI |
| Experience search | Postgres + pgvector + OpenAI embeddings |
| Paid plans and usage period | Stripe + `subscriptions` / `usage_events` |
| Public comment emails | Resend |

## Product surfaces

Public: Landing, Features (+ story pages), Pricing, Terms, Privacy, Contact, feedback widget.

Signed in: Analysis, Resume Edits, Evidence Agent, Experience, Applied, Interview practice, Account.

Scoring is **resume only**. Experience, rewrites, and interview tools never move the match score. The agent must not invent employers, tools, or numbers.

## Setup

### 1. Supabase

Create a project. In the SQL editor, run every file in `backend/migrations/` in order
(`0001_init.sql` through the highest number).

In **Authentication → Providers**, enable Email. For the six-digit signup code, put
`{{ .Token }}` in the Confirm signup template. For local speed, you can turn Confirm email off.

Enable Google and GitHub when you want those buttons. See [`docs/features/auth-spec.md`](docs/features/auth-spec.md).

Set **Authentication → Providers → Email** minimum password length to 12, leave the
character-class checkboxes off, and turn on leaked password protection.

### 2. Backend

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

Create `backend/.env` (out of git). Minimum for local:

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `OPENAI_API_KEY`
- `ALLOWED_ORIGINS=http://localhost:5173`

Optional until you need them: Stripe keys and price ids, `RESEND_API_KEY`,
`FEEDBACK_TO_EMAIL`, `FEEDBACK_FROM_EMAIL`. Names match `backend/.env.example` and `render.yaml`.

Start from `backend/` with the project venv. Conda `(base)` or a system Python will miss `supabase` and the rest of `requirements.txt`.

```bash
source .venv/bin/activate
uvicorn app.main:app --reload --port 8000
```

Check with `curl localhost:8000/healthz`. Interactive docs: `localhost:8000/docs`.

Scoring, rewrite verification, fingerprints, Experience dedup, and the evaluate
fallback are covered by pytest. They mock the model and never open Postgres:

```bash
python -m pytest -q
```

### 3. Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env`:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_API_URL=http://localhost:8000`

```bash
npm run dev
```

## Deploy

Frontend on **Vercel**. API on **Render**. Both share one **Supabase** project.

### 1. Render (API)

Connect the repo. Root `backend`, or import the Blueprint from `render.yaml` (`daresume-api`).

Env vars:

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`
- `OPENAI_API_KEY`
- `ALLOWED_ORIGINS`: Vercel origin, no trailing slash
- Stripe: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, price ids, success/cancel/portal URLs
- Feedback: `RESEND_API_KEY`, `FEEDBACK_TO_EMAIL`, `FEEDBACK_FROM_EMAIL` (optional)

Enter email values without quotes. A dotenv file strips wrapping quotes, the Render
dashboard does not, and Resend rejects a `from` address that carries them. In Resend test
mode delivery only works to the address that owns the Resend account. Verify a domain to
send to anything else, then set `FEEDBACK_FROM_EMAIL` to an address on that domain.

Health check: `GET /healthz`. Copy the public API URL after the first deploy.

Stripe Dashboard webhook in production: `https://<api-host>/billing/webhook`. Put that
endpoint’s signing secret in `STRIPE_WEBHOOK_SECRET` (not the CLI secret).

### 2. Vercel (frontend)

Root Directory `frontend`, framework Vite, output `dist`. `vercel.json` rewrites unknown
paths to `index.html`.

Build env:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_API_URL`: Render API origin, no trailing slash

Deploy API first, then Vercel, then set `ALLOWED_ORIGINS` on Render to the Vercel origin.

### 3. Supabase Auth URLs

**Authentication → URL Configuration**

- Site URL: Vercel origin
- Redirect URLs: that origin, `https://your-app.vercel.app/**`, and localhost if you still develop locally

OAuth `redirectTo` is `window.location.origin`. A missing Redirect URL breaks Google or GitHub return.

### 4. Order

1. Migrations applied on the production Supabase project
2. Render API up (`/healthz` ok)
3. Vercel build with `VITE_API_URL` pointing at that API
4. `ALLOWED_ORIGINS` matches the Vercel origin exactly
5. Supabase Site URL and Redirect URLs updated
6. Stripe return URLs and webhook, if billing is on
7. Resend key and from address, if the comment widget should send mail

## How a run works

1. Paste a job title and JD, upload or paste a resume. The file is parsed server-side and not stored.
2. Before a new run, the app looks up this resume, title, and JD. Open the saved result or run again.
3. LangGraph extracts requirements, scores each against the resume only, writes a verdict, then files new resume entries into Experience. Each model call has a 45 second attempt timeout and a 90 second deadline. If one requirement times out, that row stands down to no opinion (confidence 0) and the rest of the run still finishes.
4. Resume Edits and the Evidence Agent run later, on request. Rewrites retouch partial bullets. Scan searches Experience for gaps. Neither changes the score. A scan call that fails says the search could not run, not that Experience is empty.

The agent must not invent experience. A gap stays a gap until the resume can prove it.

## Security notes

- RLS on every user table. Queries use the caller’s JWT.
- User id comes from the verified token, never from the request body.
- Privacy mode (default on) strips email, phone, and address before extract, evaluate, and ingest.
- Interview generate/evaluate and rewrite always redact. Workspace scan does not.
- Service role is for account bookkeeping, Stripe webhooks, and usage events, not ordinary reads.

## Further reading

| Doc | Contents |
| --- | --- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Stack, graph, scoring, database, UI rules, constraints |
| [`docs/api/contracts.md`](docs/api/contracts.md) | HTTP routes and bodies |
| [`docs/database/schema.md`](docs/database/schema.md) | Tables |
| [`docs/features/auth-spec.md`](docs/features/auth-spec.md) | Sign up, passwords, OAuth, session |
| [`docs/features/resume-analysis-spec.md`](docs/features/resume-analysis-spec.md) | Scoring and Job Match |
| [`docs/features/evidence-spec.md`](docs/features/evidence-spec.md) | Evidence Map and Evidence Agent |
| [`docs/features/resume-edits-spec.md`](docs/features/resume-edits-spec.md) | Resume Edits |
| [`docs/features/experience-spec.md`](docs/features/experience-spec.md) | Experience store |
| [`docs/features/interview-spec.md`](docs/features/interview-spec.md) | Interview practice |
| [`docs/features/applied-spec.md`](docs/features/applied-spec.md) | Application tracker |
| [`docs/features/pricing-spec.md`](docs/features/pricing-spec.md) | Plans and quotas |
| [`docs/features/pricing-playbook.md`](docs/features/pricing-playbook.md) | Stripe wiring recipe |
