# Backend Design: Career Evidence Agent

Stack decision: **FastAPI + LangGraph orchestrator + LangChain + Supabase (Postgres + pgvector + Auth + Storage) + Render**.

No separate Chroma service. Vectors live in Supabase `pgvector` so there is no persistent disk to maintain and no second datastore to keep in sync.

---

## 1. Layers

| Layer | Tech | Responsibility |
|---|---|---|
| API | FastAPI | Routing, Supabase JWT auth, request validation, SSE agent trace |
| Orchestrator | LangGraph | Agent state machine, tool selection, retry/loop control |
| LLM | LangChain + OpenAI | Prompting, structured output via Pydantic |
| Vector search | Supabase pgvector | Career Memory retrieval (RAG) |
| Structured data | Supabase Postgres | users, memory, analyses, evidence, followups, applications |
| Files | Supabase Storage | Raw resume files (encrypted, TTL) |
| Hosting | Render | Web Service (paid instance, no free-tier sleep) |

---

## 2. Agent tools

The orchestrator exposes these as LangChain tools. The agent picks based on state.

```python
extract_requirements(jd_text)              -> Requirement[]
search_career_memory(requirement, user_id) -> EvidenceChunk[]   # pgvector top-k
evaluate_evidence(requirement, chunks)     -> status, confidence, best_pick
ask_followup(requirement, evidence)        -> FollowupQuestion   # only partial/gap
apply_followup(followup_id, answer)        -> updated status     # HITL write-back
generate_resume_bullet(requirement)        -> str                # verified evidence only
generate_interview_questions(memory, jd)   -> Question[]
```

Rules:

- `generate_resume_bullet` may only cite evidence with `verified = true`. Never invent.
- `ask_followup` fires only when confidence is below threshold.
- Every tool call appends a trace event.

---

## 3. Agent state

```python
class AgentState(TypedDict):
    user_id: str
    analysis_id: str
    jd_text: str
    resume_text: str
    requirements: list[Requirement]
    evidence: list[EvidenceMatch]
    gaps: list[Gap]
    followups: list[Followup]
    verified_evidence: list[VerifiedEvidence]
    trace: list[TraceEvent]
    finished: bool
```

State is persisted per analysis so a follow-up answer hours later can resume and re-evaluate.

---

## 4. Flow

```mermaid
flowchart TD
    A[React frontend] -->|Supabase JWT| B[FastAPI]
    B --> C[LangGraph Orchestrator]

    C --> D[extract_requirements]
    D --> E[search_career_memory]
    E --> F[(Supabase pgvector)]
    E --> G[(Supabase Postgres)]
    E --> H[evaluate_evidence]
    H --> I{Confidence >= threshold?}

    I -->|yes| J[generate_resume_bullet<br/>generate_interview_questions]
    I -->|no| K[ask_followup]
    K --> L[User answers - HITL]
    L --> M[apply_followup<br/>write memory + re-embed]
    M --> H

    J --> N[Persist analysis result]
    C -->|SSE trace| A
```

---

## 5. API surface

```
POST   /analyses                     start analysis -> analysis_id
GET    /analyses/{id}                full result
GET    /analyses/{id}/stream         SSE agent trace
POST   /followups/{id}/answer        HITL answer -> re-score

GET    /memory                       list projects / experience / skills
POST   /memory                       add entry (triggers embedding)
PATCH  /memory/{id}                  update entry (re-embed)
DELETE /memory/{id}

POST   /interview/generate           questions from memory + JD
POST   /interview/evaluate           score an answer

GET    /applications                 tracker
POST   /applications
PATCH  /applications/{id}
DELETE /applications/{id}

POST   /account/export               data export (GDPR)
DELETE /account                      hard delete
```

---

## 6. Data model (Supabase)

**Project provisioning:** region West US (North California, `us-west-1`). Keep the Render
web service in Oregon so the API and the database stay on the same coast, so every request
makes several round trips to Postgres, and cross-region adds up.

Supabase only enables RLS automatically for tables created through the table editor. These
tables are created from SQL, so the migration enables it explicitly and writes a policy per
table. Enabling RLS without a policy denies everything, which is the safe failure but looks
like a broken app.

The schema below is the design reference. The runnable version, including every policy, is
`backend/migrations/0001_init.sql`.

```sql
-- profiles mirrors auth.users
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  created_at timestamptz default now()
);

create table memory_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('project','experience','skill')),
  title text not null,
  body text not null,
  metadata jsonb default '{}',
  verified boolean default false,
  created_at timestamptz default now()
);

-- RAG chunks
create table memory_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  entry_id uuid not null references memory_entries on delete cascade,
  content text not null,
  embedding vector(1536)
);

create index on memory_chunks
  using hnsw (embedding vector_cosine_ops);

create table analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  role text, company text,
  jd_text text,
  overall_score int,
  state jsonb,          -- AgentState snapshot
  created_at timestamptz default now()
);

create table evidence_matches (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references analyses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  requirement text not null,
  status text check (status in ('match','partial','gap')),
  confidence numeric,
  resume_evidence text,
  memory_evidence text,
  best_pick jsonb
);

create table followups (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references analyses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  requirement text not null,
  question text not null,
  answer_kind text,     -- yes | no | details
  answer_text text,
  previous_status text,
  new_status text,
  answered_at timestamptz
);

create table applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  company text, title text, status text,
  applied_date date, link text,
  rounds jsonb default '[]'
);
```

### Retrieval function

```sql
create or replace function match_memory_chunks(
  p_user_id uuid,
  p_embedding vector(1536),
  p_limit int default 8
)
returns table (id uuid, entry_id uuid, content text, similarity float)
language sql stable security invoker as $$
  select c.id, c.entry_id, c.content,
         1 - (c.embedding <=> p_embedding) as similarity
  from memory_chunks c
  where c.user_id = p_user_id
  order by c.embedding <=> p_embedding
  limit p_limit;
$$;
```

`security invoker` keeps RLS in effect. Never use `security definer` here.

---

## 7. Security design

Resumes are sensitive personal data. Treat isolation and key boundaries as day-one work, not hardening later.

### 7.1 Auth & tenant isolation

- Supabase Auth issues the JWT. FastAPI verifies it on every request and derives `user_id` from the token, never from the request body.
- **RLS on every table**, including `memory_chunks`.

```sql
alter table memory_entries enable row level security;
alter table memory_chunks  enable row level security;
alter table analyses       enable row level security;
alter table evidence_matches enable row level security;
alter table followups      enable row level security;
alter table applications   enable row level security;

create policy "own rows" on memory_entries
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
-- repeat per table
```

- Backend calls Postgres with the **anon key + the user's JWT**. The `service_role` key is used only by background jobs and is never sent to the browser.
- Vector search always filters by `user_id`. Without it, one user's evidence can surface in another user's analysis.

### 7.2 Data handling

- Raw resume files go to Supabase Storage in a private bucket with a TTL cleanup job. Postgres stores only parsed, structured fields.
- Redact before sending to the LLM: phone, street address, national ID, date of birth.
- Declared retention (e.g. 90 days for raw files). Provide export and hard delete.
- OpenAI with a zero-data-retention agreement; do not send data to models that train on inputs.

### 7.3 API protection

- Per-user rate limits, tightest on `/analyses` and interview evaluation (LLM cost + abuse surface).
- Upload validation: MIME allowlist (`pdf`, `docx`, `txt`, `md`), size cap, malware scan before parsing.
- Strict CORS: only the production frontend origin. No wildcard.
- All LLM output parsed through Pydantic; reject unexpected or privileged fields.
- Idempotency key on `POST /analyses` to avoid duplicate paid runs.

### 7.4 Secrets

- Render environment groups for secrets; nothing in the repo. `.env` is gitignored.
- Separate keys per environment (dev / staging / prod). Rotate on a schedule and on any suspected leak.
- Dependabot or equivalent for dependency CVEs.

### 7.5 Observability & compliance

- Sentry plus structured logs. **Never log resume text or full prompts**, log IDs, token counts, latency, tool names.
- Audit table: who accessed which resume/analysis and when.
- GDPR / CCPA: privacy policy, DPA with subprocessors (Supabase, OpenAI, Render), right to erasure.
- Supabase Pro for PITR backups; test a restore before launch.

### 7.6 Priority order

1. RLS + JWT isolation
2. Key boundaries and CORS
3. Encrypted storage, retention policy, delete endpoint
4. Rate limiting and upload validation
5. LLM zero retention and PII redaction
6. Audit logging and monitoring

---

## 8. Render deployment

- **Web Service** (paid instance, because the free tier sleeps and would cold-start on a customer's first request).
- Health check at `/healthz`. Autoscale on CPU once traffic warrants it.
- Env vars: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `ALLOWED_ORIGINS`.
- No persistent disk needed, which is the main reason for choosing pgvector over Chroma.
- Background jobs (file TTL cleanup, re-embedding) as a Render Cron Job.
- Frontend stays on Vercel or Render Static Site.

---

## 9. Build order

1. ✅ Supabase schema, Auth, RLS. Frontend moved off `localStorage`.
2. ✅ FastAPI skeleton, JWT auth, `/analyses` synchronous (no streaming yet).
3. ✅ Embedding pipeline for Career Memory, `match_memory_chunks` wired into retrieval.
4. ✅ LangGraph state machine; trace stored on the analysis row.
5. ✅ HITL follow-up writes verified memory, re-embeds, re-scores, exposes confidence.
6. Remaining: SSE streaming of the live trace, rate limiting, upload malware scan,
   audit logging, resume file storage with TTL, then Render deploy with monitoring.

Implementation lives in `backend/`. Schema in `backend/migrations/0001_init.sql`.

---

## 10. Migration notes

Current frontend keys to replace with API calls:

| localStorage key | Replacement |
|---|---|
| `daresume_user` | Supabase Auth session |
| `daresume_pending_signup` | Supabase email verification |
| `daresume_verified_evidence` | `followups` + `memory_entries.verified` |
| `daresume_applications` | `applications` table |

Mock modules to swap for HTTP clients: `lib/auth.ts`, `lib/analysis.ts`, `lib/interview.ts`, `lib/applied.ts`.
