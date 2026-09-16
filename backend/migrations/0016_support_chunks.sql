-- The support assistant's knowledge base: the four Markdown files under docs/support/,
-- split on their headings and embedded.
-- Run in the Supabase SQL editor after 0015_interview_topics_usage_kind.sql.

-- Deliberately not `memory_chunks`. That table is one person's Experience, scoped by
-- `user_id` and read under RLS. These rows are the same text for everybody, so a user
-- column there would be a lie and the RLS policy would have nothing to match on.

create table if not exists support_chunks (
  id uuid primary key default gen_random_uuid(),
  -- The file the text came from, kept so an answer can say where it read something.
  source text not null,
  category text not null check (category in ('faq', 'terms', 'privacy', 'contact')),
  heading text not null,
  content text not null,
  embedding vector(1536) not null,
  created_at timestamptz not null default now()
);

create index if not exists support_chunks_category_idx on support_chunks (category);
create index if not exists support_chunks_embedding_idx
  on support_chunks using hnsw (embedding vector_cosine_ops);

-- ------------------------------------------------------------------------ RLS
-- Retrieval happens on the server under the service role, so the browser never needs to
-- read this table. RLS on with no policy is the whole rule: it denies everyone, and the
-- service role bypasses it. The revokes matter because 0002 set default privileges that
-- hand every new table in this schema to `authenticated`.

alter table support_chunks enable row level security;

revoke all on support_chunks from anon, authenticated;
grant all on support_chunks to service_role;

-- ------------------------------------------------------------------ retrieval

-- A null `p_category` searches every document. That is the fallback the router takes when
-- the intent it picked returns nothing close, so one function covers both passes.
create or replace function match_support_chunks(
  p_embedding vector(1536),
  p_category text default null,
  p_limit int default 4
)
returns table (
  id uuid,
  source text,
  category text,
  heading text,
  content text,
  similarity float
)
language sql
stable
security invoker
set search_path = public
as $$
  select c.id, c.source, c.category, c.heading, c.content,
         1 - (c.embedding <=> p_embedding) as similarity
  from support_chunks c
  where p_category is null or c.category = p_category
  order by c.embedding <=> p_embedding
  limit p_limit;
$$;

-- Execute on a function is granted to `public` by default, which would let any signed-in
-- browser run this. It answers under `security invoker`, so it would return nothing, but
-- there is no reason to leave the door open.
revoke execute on function match_support_chunks(vector, text, int) from public;
grant execute on function match_support_chunks(vector, text, int) to service_role;

comment on table support_chunks is
  'Support documentation, split on headings and embedded. Written by scripts/ingest_support.py.';
