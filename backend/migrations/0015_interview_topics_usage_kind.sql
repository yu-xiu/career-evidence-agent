-- Sorting typed interview questions into themes is a model call, so it gets counted.
-- Run in the Supabase SQL editor after 0014_screenshot_usage_kind.sql.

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
    'interview_topics',
    'prep_plan',
    'screenshot_read'
  )
);

-- No column for the topic itself. It rides inside interview_sessions.questions, which is
-- jsonb, so a run saved before this migration simply has questions with no topic on them
-- and the bank shows those as unsorted.
