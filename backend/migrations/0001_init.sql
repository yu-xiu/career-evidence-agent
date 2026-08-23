-- DaResume initial schema.
-- Run in the Supabase SQL editor, or: psql "$SUPABASE_DB_URL" -f migrations/0001_init.sql

create extension if not exists vector;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles

create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  headline text,
  created_at timestamptz not null default now()
);

-- New auth users get a profile row automatically.
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ------------------------------------------------------------ career memory

create table if not exists memory_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  -- 'evidence' rows are written by follow-up answers, not typed in by hand
  kind text not null check (kind in ('project', 'experience', 'skill', 'evidence')),
  title text not null,
  body text not null,
  -- kind-specific fields the UI renders: role, year, tags, impact, period, highlights, group
  metadata jsonb not null default '{}',
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists memory_entries_user_kind_idx on memory_entries (user_id, kind);

create table if not exists memory_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  entry_id uuid not null references memory_entries on delete cascade,
  content text not null,
  embedding vector(1536),
  created_at timestamptz not null default now()
);

create index if not exists memory_chunks_entry_idx on memory_chunks (entry_id);
create index if not exists memory_chunks_embedding_idx
  on memory_chunks using hnsw (embedding vector_cosine_ops);

-- ---------------------------------------------------------------- analyses

create table if not exists analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  role text,
  company text,
  jd_text text,
  resume_text text,
  resume_label text,
  overall_score int,
  summary text,
  recommendation text,
  categories jsonb not null default '[]',
  gaps jsonb not null default '[]',
  trace jsonb not null default '[]',
  status text not null default 'running' check (status in ('running', 'done', 'error')),
  error text,
  created_at timestamptz not null default now()
);

create index if not exists analyses_user_created_idx on analyses (user_id, created_at desc);

create table if not exists evidence_matches (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references analyses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  position int not null default 0,
  requirement text not null,
  status text not null check (status in ('match', 'partial', 'gap')),
  confidence numeric,
  resume_evidence text,
  memory_evidence text,
  best_pick jsonb
);

create index if not exists evidence_matches_analysis_idx on evidence_matches (analysis_id, position);

create table if not exists followups (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references analyses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  requirement text not null,
  initial_status text not null check (initial_status in ('match', 'partial', 'gap')),
  resume_summary text,
  memory_summary text,
  context text,
  question text not null,
  answer_kind text check (answer_kind in ('yes', 'no', 'details')),
  answer_text text,
  answered_at timestamptz,
  previous_status text,
  new_status text,
  resolution_note text
);

create index if not exists followups_analysis_idx on followups (analysis_id);

-- ------------------------------------------------------------- applications

create table if not exists applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  company text not null,
  title text not null,
  status text not null default 'applied'
    check (status in ('applied', 'interviewing', 'offer', 'rejected', 'withdrawn')),
  applied_date date,
  link text,
  rounds jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create index if not exists applications_user_idx on applications (user_id, created_at desc);

-- -------------------------------------------------------------------- audit

create table if not exists audit_log (
  id bigserial primary key,
  user_id uuid references auth.users on delete set null,
  action text not null,
  resource text,
  resource_id text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------- RLS

alter table profiles         enable row level security;
alter table memory_entries   enable row level security;
alter table memory_chunks    enable row level security;
alter table analyses         enable row level security;
alter table evidence_matches enable row level security;
alter table followups        enable row level security;
alter table applications     enable row level security;
alter table audit_log        enable row level security;

drop policy if exists "own profile" on profiles;
create policy "own profile" on profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own rows" on memory_entries;
create policy "own rows" on memory_entries
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on memory_chunks;
create policy "own rows" on memory_chunks
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on analyses;
create policy "own rows" on analyses
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on evidence_matches;
create policy "own rows" on evidence_matches
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on followups;
create policy "own rows" on followups
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own rows" on applications;
create policy "own rows" on applications
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Audit rows are written by the service role and are not readable by users.
drop policy if exists "no client access" on audit_log;
create policy "no client access" on audit_log for select using (false);

-- --------------------------------------------------------- vector retrieval

-- security invoker keeps RLS in effect; the user_id filter is a second guard.
create or replace function match_memory_chunks(
  p_user_id uuid,
  p_embedding vector(1536),
  p_limit int default 8
)
returns table (id uuid, entry_id uuid, content text, similarity float)
language sql
stable
security invoker
set search_path = public
as $$
  select c.id, c.entry_id, c.content,
         1 - (c.embedding <=> p_embedding) as similarity
  from memory_chunks c
  where c.user_id = p_user_id
    and c.embedding is not null
  order by c.embedding <=> p_embedding
  limit p_limit;
$$;
