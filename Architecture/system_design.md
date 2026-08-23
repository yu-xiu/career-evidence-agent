# System Design

Current architecture of DaResume.

```
                         ┌─────────────────────┐
                         │        User         │
                         │   Browser / Client  │
                         └──────────┬──────────┘
                                    │ HTTPS
                                    ▼
                     ┌──────────────────────────────┐
                     │   Frontend: React / Vite     │
                     │   Render Static Site         │
                     │   (or Vercel)                │
                     └──────────────┬───────────────┘
                                    │
              ┌─────────────────────┴─────────────────────┐
              │                                           │
              │ Supabase Auth JS                          │ REST + JWT
              │ (email / Google / GitHub)                 │
              ▼                                           ▼
   ┌──────────────────────┐                ┌──────────────────────────┐
   │   Supabase Auth      │                │   FastAPI Backend        │
   │   issues JWT         │───────────────▶│   Render Web Service     │
   └──────────────────────┘   verify JWT   │                          │
                                           │   routers:               │
                                           │   /memory                │
                                           │   /analyses              │
                                           │   /followups             │
                                           │   /interview             │
                                           │   /applications          │
                                           └────────────┬─────────────┘
                                                        │
                              ┌─────────────────────────┼─────────────────────────┐
                              │                         │                         │
                              ▼                         ▼                         ▼
                 ┌────────────────────┐    ┌────────────────────┐    ┌────────────────────┐
                 │ Supabase Postgres  │    │ LangGraph Agent    │    │ OpenAI API         │
                 │ + pgvector         │    │                    │    │                    │
                 │                    │◀───│ extract            │───▶│ chat (structured)  │
                 │ profiles           │    │ evaluate (RAG)     │    │ embeddings         │
                 │ memory_entries     │───▶│ ask_followups      │    └────────────────────┘
                 │ memory_chunks      │    │ verdict            │
                 │ analyses           │    └────────────────────┘
                 │ evidence_matches   │
                 │ followups          │
                 │ applications       │
                 │                    │
                 │ RLS on every table │
                 └────────────────────┘
```

## Request paths

**Auth**: Browser talks to Supabase Auth directly. Session JWT is stored client-side and sent on every API call.

**Career Memory**: Frontend → FastAPI → Postgres. Create/update also embeds text into `memory_chunks` via OpenAI embeddings.

**Analysis**: Frontend → FastAPI → LangGraph:
1. Ingest resume projects & experience into Career Memory (near-verbatim; skip duplicates)
2. Extract JD requirements (LLM)
3. For each requirement: pgvector search over the user’s memory, then score match / partial / gap (LLM)
4. Ask follow-up questions for weak items
5. Write summary, gaps, score → persist to `analyses` + `evidence_matches` + `followups`

**Follow-up answer**: User confirms or denies → verified evidence written to `memory_entries` → re-embed → re-score that requirement.

**Interview**: Generate questions / evaluate answers via OpenAI; grounded in Career Memory retrieval. Not persisted as a history table yet.

**Applications**: CRUD on `applications` (tracker + interview round notes). Prep plan is computed on the client.

## What is not in the diagram (not built yet)

- Supabase Storage for raw resume files (uploads are parsed in memory and discarded)
- SSE live agent trace (trace is returned with the finished analysis)
- Dedicated interview history table
- Account export / hard delete endpoints
