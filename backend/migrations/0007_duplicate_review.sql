-- Suspected duplicate entries, parked for the user to decide on.
-- Run in the Supabase SQL editor after 0006_evidence_labels.sql.

-- Why this table exists: a tailored resume rewrites the same job under a different title
-- with reworded bullets, and no string comparison can recognise that. Embedding similarity
-- can spot the resemblance but cannot be trusted to act on it alone, because a wrong merge
-- silently destroys real experience. So a suspected duplicate lands here instead of in
-- memory_entries, and the My Work page asks.

create table if not exists memory_duplicates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('project', 'experience')),
  -- The candidate as ingest read it. Held verbatim so "keep both" can insert it unchanged.
  title text not null,
  body text not null,
  metadata jsonb not null default '{}',
  -- The entry it resembles. Cascade because once that entry is gone the question is moot.
  similar_to uuid not null references memory_entries on delete cascade,
  similarity real not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists memory_duplicates_user_idx
  on memory_duplicates (user_id, created_at desc);

alter table memory_duplicates enable row level security;

drop policy if exists "own rows" on memory_duplicates;
create policy "own rows" on memory_duplicates
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- RLS picks the rows, the grant allows touching the table at all. Both are needed.
grant select, insert, update, delete on memory_duplicates to authenticated;
grant all on memory_duplicates to service_role;

comment on table memory_duplicates is
  'Ingest candidates that resemble an existing entry. Resolved by the user as merge, keep both, or discard.';
comment on column memory_duplicates.similarity is
  'Cosine similarity to the resembled entry, 0 to 1, from the same embeddings used for retrieval.';
