-- Interview practice that survives a refresh.
-- Run in the Supabase SQL editor after 0010_staff_plan.sql.

-- Why: the question bank, the answers, and the scores lived in React state only. Generate
-- and Evaluate were billed as `interview_set` and `interview_score`, and then the whole
-- session was gone on reload. This is the fix `analyses` already has: pay for the model
-- once, reopen the result for free.

create table if not exists interview_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  -- What job this practice was for. Taken from the first line of the JD.
  label text not null default 'Practice session',
  jd_text text not null default '',
  -- The bank as the person built it: generated questions plus any they typed.
  questions jsonb not null default '[]',
  -- questionId -> { answer, followupAnswer, feedback }. Held apart from `questions` so
  -- generating a fresh bank cannot wipe a score that was already paid for.
  results jsonb not null default '{}',
  -- Where they stopped, so Resume opens the same question.
  queue_index int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists interview_sessions_user_idx
  on interview_sessions (user_id, updated_at desc);

alter table interview_sessions enable row level security;

drop policy if exists "own rows" on interview_sessions;
create policy "own rows" on interview_sessions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- RLS picks the rows, the grant allows touching the table at all. Both are needed.
grant select, insert, update, delete on interview_sessions to authenticated;
grant all on interview_sessions to service_role;

comment on table interview_sessions is
  'One practice run: the question bank, the answers, and the scores. Reopening one is free.';
comment on column interview_sessions.results is
  'questionId -> { answer, followupAnswer, feedback }. A missing id means not scored yet.';
comment on column interview_sessions.queue_index is
  'Question the person stopped on. Reopening starts here rather than at the top.';
