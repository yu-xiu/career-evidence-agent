# DaResume

Map job requirements to evidence you can actually prove, then close the gaps.

- `frontend/` — React + Vite + Tailwind
- `backend/` — FastAPI + LangGraph agent + Supabase (Postgres, pgvector, Auth)
- `Architecture/` — product overview and backend design

## Setup

### 1. Supabase

Create a project, then open the SQL editor and run `backend/migrations/0001_init.sql`.
It creates the tables, enables row level security on all of them, turns on `pgvector`,
and adds the `match_memory_chunks` retrieval function.

Then in **Authentication → Providers**, enable Email. If you want the six-digit code
flow the sign-up modal expects, edit the **Confirm signup** email template to include
`{{ .Token }}`. To skip email confirmation entirely during development, turn off
"Confirm email" and the user is signed in immediately.

For Google or GitHub login, follow [`Architecture/supabase_auth.md`](./Architecture/supabase_auth.md).
The buttons and `signInWithOAuth` stay in the app; you only enable the provider.

### 2. Backend

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env      # fill in Supabase + OpenAI keys
uvicorn app.main:app --reload --port 8000
```

Check it with `curl localhost:8000/healthz`. Interactive docs are at
`localhost:8000/docs`.

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env      # same Supabase URL + anon key, plus VITE_API_URL
npm run dev
```

## How a run works

1. You paste a job description and upload or paste a resume. The file is parsed
   server-side and never stored.
2. The LangGraph agent extracts requirements, runs a vector search over your Career
   Memory for each one, and scores the match.
3. Anything weak becomes a follow-up question. Your answer is saved as verified
   Career Memory, the requirement is re-scored, and the overall score moves with it.

The agent is instructed never to invent experience. A gap you confirm stays a gap.

## Security notes

Row level security is on for every table and the backend queries Postgres with the
caller's JWT, so a user can only ever read their own rows. The user id comes from the
verified token, never from the request body. Direct identifiers (email, phone, address)
are stripped before any text reaches OpenAI. See `Architecture/backend_design.md` for
the full list, including what still needs doing before production.
