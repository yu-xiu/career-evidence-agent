# DaResume

Map job requirements to evidence you can actually prove, then close the gaps.

- `frontend/`: React + Vite + Tailwind
- `backend/`: FastAPI + LangGraph agent + Supabase (Postgres, pgvector, Auth)
- `ARCHITECTURE.md`: current system picture. API and feature notes live in `docs/`

## Setup

### 1. Supabase

Create a project, then open the SQL editor and run every file in `backend/migrations/`
in order, from `0001_init.sql` through the highest number. `0001` creates the tables,
row level security, `pgvector`, and `match_memory_chunks`. Later files add fingerprints,
on-demand columns, duplicates, billing, and the staff plan.

Then in **Authentication → Providers**, enable Email. If you want the six-digit code
flow the sign-up modal expects, edit the **Confirm signup** email template to include
`{{ .Token }}`. To skip email confirmation entirely during development, turn off
"Confirm email" and the user is signed in immediately.

Google and GitHub buttons are in the app. Enable those providers in the dashboard when
you want them. See [`docs/features/auth.md`](docs/features/auth.md).

### 2. Backend

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

Create `backend/.env` (this file stays out of git) with the names in the Render list
below: Supabase URL and keys, `OPENAI_API_KEY`, `ALLOWED_ORIGINS=http://localhost:5173`.
Stripe keys can stay empty until checkout is live.

```bash
uvicorn app.main:app --reload --port 8000
```

Check it with `curl localhost:8000/healthz`. Interactive docs are at
`localhost:8000/docs`.

### 3. Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env` with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and
`VITE_API_URL=http://localhost:8000`.

```bash
npm run dev
```

## Deploy

Frontend is a Vite SPA on Vercel. Backend is the FastAPI service on Render (`render.yaml`). They share the same Supabase project.

### 1. Render (API)

Connect the GitHub repo. Root directory is `backend`, or import the Blueprint so `render.yaml` creates `daresume-api`. Set these env vars:

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`
- `OPENAI_API_KEY`
- `ALLOWED_ORIGINS`: the Vercel origin, no trailing slash, e.g. `https://your-app.vercel.app`
- Stripe keys and price ids when checkout is live
- `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`, `STRIPE_PORTAL_RETURN_URL`: same origin as Vercel, e.g. `https://your-app.vercel.app/?billing=success`

Health check is `GET /healthz`. After the first deploy, copy the public URL (`https://daresume-api.onrender.com` or your custom domain).

If `daresume-web` already exists on Render from an older Blueprint, delete it. The frontend no longer ships from Render.

Checkout and portal call Stripe when `STRIPE_SECRET_KEY` is set. Production also needs a Dashboard webhook: `https://<api-host>/billing/webhook`. Put that endpoint's signing secret in `STRIPE_WEBHOOK_SECRET`.

### 2. Vercel (frontend)

New project, Root Directory `frontend`, framework Vite, output `dist`. `frontend/vercel.json` rewrites unknown paths to `index.html` so `/analysis/:id` and the other History API routes work.

Set these **build** env vars (Vite inlines them, so a change needs a new deploy):

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_API_URL`: the Render API origin, no trailing slash

Chicken and egg: deploy the API first, then Vercel with `VITE_API_URL`. Then set `ALLOWED_ORIGINS` on Render to the Vercel origin and let the API restart.

### 3. Supabase Auth URLs

**Authentication → URL Configuration**

- Site URL: the Vercel origin
- Redirect URLs: add that origin and `https://your-app.vercel.app/**`, and keep localhost if you still develop locally

OAuth `redirectTo` is `window.location.origin`, so a missing Redirect URL shows up as a failed Google or GitHub return.

### 4. Order

1. Migrations already applied on the production Supabase project (`0001` through the latest file)
2. Render API up, `/healthz` returns ok
3. Vercel build with `VITE_API_URL` pointing at that API
4. `ALLOWED_ORIGINS` matches the Vercel origin exactly
5. Supabase Site URL and Redirect URLs updated
6. Stripe return URLs and webhook, if billing is on

## How a run works

1. You paste a job title and job description, and upload or paste a resume. The file is parsed
   server-side and never stored.
2. Before a new run, the app looks up this resume, title, and JD. You can open the saved
   result or run again.
3. The LangGraph agent extracts requirements from the JD, scores each one against the
   resume only, writes a verdict, then files new resume entries into Experience.
4. Resume Edits and the Evidence Agent are later, on request. Rewrites retouch partial
   bullets. Scan searches Experience for gaps. Neither changes the score.

The agent is instructed never to invent experience. A gap stays a gap until the resume
can prove it. See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the graph, scoring, and
constraints.

## Security notes

Row level security is on for every user table and the backend queries Postgres with the
caller's JWT, so a user can only ever read their own rows. The user id comes from the
verified token, never from the request body. Privacy mode (on by default) strips email,
phone, and address before extract, evaluate, and ingest. Interview generate, interview
evaluate, and rewrite always redact. Workspace scan does not. Service role is used for
account bookkeeping, Stripe webhooks, and usage events, not for ordinary reads.
