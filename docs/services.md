# Services

Every third-party service the live product talks to, what it owns, and the env that wires it. Libraries that run inside our process are at the bottom so they are not mistaken for hosts.

The system picture is in [`ARCHITECTURE.md`](./ARCHITECTURE.md). Deploy order is in the root `README.md`. Do not put secrets, price ids, or live customer data in this file.

## Hosting and source

| Service | Owns | How it is wired |
| --- | --- | --- |
| Vercel | Frontend host | Builds and serves the Vite SPA from `frontend/`. `vercel.json` rewrites unknown paths to `index.html` so History API routes survive a refresh. Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`. |
| Render | API host | Runs FastAPI from `backend/` (`uvicorn` on `0.0.0.0:$PORT`). Blueprint: `render.yaml`, service name `daresume-api`, starter plan, one worker, one instance. Health: `GET /healthz`. Quota gating lives in that one process. Adding workers or a second instance needs the gate moved first. |
| GitHub | Source, CI, OAuth identity | Repo that Vercel and Render deploy from. `.github/workflows/ci.yml` runs backend pytest and a frontend build on `main`. GitHub is also an OAuth provider through Supabase Auth, not a second login stack. |

## Identity and data

| Service | Owns | How it is wired |
| --- | --- | --- |
| Supabase Auth | Users, sessions, OAuth | Email and password, Google, GitHub. The browser holds the session via `@supabase/supabase-js`. FastAPI verifies the JWT (`get_current_user`). Optional local HS256 if `SUPABASE_JWT_SECRET` is set. Confirm email, leaked password protection, and provider apps are dashboard settings. See [`features/auth-spec.md`](./features/auth-spec.md). |
| Google | OAuth identity | Enabled in Supabase, then in the Google Cloud OAuth app. Callback is the Supabase Auth callback URL. `redirectTo` is the app origin. |
| Supabase Postgres | All product rows | One database: profiles, Experience (`memory_*`), analyses, applications, interview sessions, subscriptions, usage events. Migrations in `backend/migrations/` run in the SQL editor. |
| pgvector (on Supabase) | Experience embeddings | `memory_chunks` and `match_memory_chunks`. 1536 dims. No second vector store. |

The browser never talks to Postgres. FastAPI queries with the caller JWT so RLS filters rows. The service role is only for `/account` bookkeeping, Stripe webhook writes, and `usage_events` inserts.

## AI

| Service | Owns | How it is wired |
| --- | --- | --- |
| OpenAI | Chat, vision, embeddings | `OPENAI_API_KEY`. Default chat model is `chat_model` in settings. Structured output via `beta.chat.completions.parse`. Screenshot reads use `vision_model`, which falls back to `chat_model`. Embeddings are `text-embedding-3-small`. Used by scoring, rewrite, workspace scan, interview generate and evaluate, prep plans, and Experience ingest. |

## Payments

| Service | Owns | How it is wired |
| --- | --- | --- |
| Stripe | Checkout, portal, subscription truth | Secret key and webhook secret on the API only. The browser never loads Stripe.js and never sees a price id. `POST /billing/checkout` creates a hosted session and returns its URL. `POST /billing/portal` opens the Customer Portal. `POST /billing/webhook` is called by Stripe, verified by signature, and is the only writer of `subscriptions`. Plans and caps: [`features/pricing-spec.md`](./features/pricing-spec.md). |

## Email

| Service | Owns | How it is wired |
| --- | --- | --- |
| Resend | Transactional mail | The comment form inside the floating widget posts to `POST /feedback`, which emails `FEEDBACK_TO_EMAIL` from `FEEDBACK_FROM_EMAIL`. Empty `RESEND_API_KEY` makes that route return 503. This is also where Ask Dar Bot sends a question it will not answer. Signup verification codes, if confirm email is on, are sent by Supabase Auth, not by this key. |

## Fonts

| Service | Owns | How it is wired |
| --- | --- | --- |
| Google Fonts | Typefaces over the public CSS API | App UI loads Bricolage Grotesque, Geist Mono, and DM Sans from `frontend/src/styles/fonts.css`. The resume HTML template loads Inter and Poppins for print and download. No self-hosted font files. |

## Env map

Names match `render.yaml` and the backend settings. Values stay out of git.

| Service | API (Render) | Frontend (Vercel) |
| --- | --- | --- |
| Supabase | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |
| OpenAI | `OPENAI_API_KEY` | none |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_BETA_MONTHLY`, `STRIPE_PRICE_BETA_QUARTERLY`, `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`, `STRIPE_PORTAL_RETURN_URL` | none |
| Resend | `RESEND_API_KEY`, `FEEDBACK_TO_EMAIL`, `FEEDBACK_FROM_EMAIL` | none |
| CORS / API URL | `ALLOWED_ORIGINS` (Vercel origin, no trailing slash) | `VITE_API_URL` (Render origin, no trailing slash) |
| Quotas | `ENFORCE_QUOTAS` (defaults on, set explicitly in `render.yaml`) | none |

Google and GitHub OAuth have no app env vars. They are configured in the Supabase, Google Cloud, and GitHub dashboards.

## In process, not a host

These run inside FastAPI or the browser. They are not separate services to provision.

| Piece | Role |
| --- | --- |
| LangGraph | One compiled graph for a scored run. Nodes call the OpenAI SDK. Not a hosted queue. |
| pypdf, python-docx | Parse resume uploads in memory. The bytes are not stored. A Canva-style PDF that arrives with a space between every letter is rebuilt in `services/resume.py`. |
| Stripe CLI | Local webhook forwarding only (`stripe listen --forward-to localhost:8000/billing/webhook`). |

## What we do not use

No Redis, no second vector database, no job queue, no SSE or websocket, no Stripe.js, no Supabase Storage, no Sentry, no product analytics. Keep it that way unless the product needs them.
