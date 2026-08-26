-- Persist Resume Edits and Evidence Agent results on the analysis they belong to.
-- Run in the Supabase SQL editor after 0007_duplicate_review.sql.

-- Why: both tabs used to be fire-and-forget. Switching away kept the result in React
-- state, but opening a past analysis started from a blank button, so the user paid
-- again for the same rewrite and the same scan. Evidence Map and Skill Gaps never
-- had this problem because they are stored with the run. These two columns close
-- that gap without putting the calls back into the main graph.

-- Null means "never generated". An empty array means "generated, nothing to show".
-- The UI uses that distinction to decide whether to show the generate button.

alter table analyses add column if not exists rewrites jsonb;
alter table analyses add column if not exists workspace_scan jsonb;

comment on column analyses.rewrites is
  'Resume Edits for this run. Null until the user clicks Suggest rewrites.';
comment on column analyses.workspace_scan is
  'Evidence Agent suggestions for this run. Null until the user clicks Scan.';
