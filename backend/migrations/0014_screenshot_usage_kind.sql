-- Reading a screenshot into Experience is a model call, so it gets counted.
-- Run in the Supabase SQL editor after 0013_prep_plan.sql.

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
    'prep_plan',
    'screenshot_read'
  )
);

-- No table for the screenshots themselves, and none is coming. The image is read in
-- memory and dropped; what the person saves lands in memory_entries like a typed entry.
