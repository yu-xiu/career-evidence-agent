-- Tie a practice run to the job it is for.
-- Run in the Supabase SQL editor after 0011_interview_sessions.sql.

-- Prepare interview in Applied used to be a plain page switch. Nothing about the company
-- came along, so a run could not be shown next to the application it belonged to.

-- Nullable on purpose. A run started straight from the Interview page belongs to no
-- application, and that stays the normal case.
alter table interview_sessions
  add column if not exists application_id uuid references applications on delete set null;

-- set null, never cascade. Dropping an application you did not get is not a reason to
-- lose the practice you did for it. Same rule as usage_events.analysis_id.

create index if not exists interview_sessions_application_idx
  on interview_sessions (application_id, updated_at desc);

comment on column interview_sessions.application_id is
  'The Applied row this run prepares for. Null when practice started on its own.';
