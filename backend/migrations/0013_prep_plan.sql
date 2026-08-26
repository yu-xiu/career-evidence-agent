-- Plan next stops being a canned list and becomes a real model call.
-- Run in the Supabase SQL editor after 0012_interview_session_application.sql.

-- Why: buildPrepPlan lived in the browser and matched keywords against the round notes.
-- With no rounds written yet it had nothing to match, so every new application got the
-- same three generic questions and the same three actions. It never read the JD, the
-- practice, or Experience.

-- Stored on the row, same rule as analyses.rewrites and analyses.workspace_scan: this
-- costs a model call, so opening the application again must not pay for it twice. The
-- user asks for a fresh one by pressing the button again.
alter table applications add column if not exists prep_plan jsonb;
alter table applications add column if not exists prep_plan_at timestamptz;

comment on column applications.prep_plan is
  'Next round plan for this application. Null until the user presses Plan next.';
comment on column applications.prep_plan_at is
  'When that plan was written. Shown so a stale plan is obvious after a new round.';

-- ------------------------------------------------------------------ usage kind

-- A new billable action needs a place in the check constraint, or the insert in
-- entitlements.record is rejected and the usage silently goes uncounted.
alter table usage_events drop constraint if exists usage_events_kind_check;
alter table usage_events add constraint usage_events_kind_check check (
  kind in (
    'analysis',
    'rewrite',
    'workspace_scan',
    'interview_set',
    'interview_score',
    'prep_plan'
  )
);
