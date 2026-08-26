-- Short scannable names for each evidence row.
-- Run in the Supabase SQL editor after 0005_resume_only_scoring.sql.

-- Why: the evidence map used to print a full requirement sentence and a full paragraph of
-- resume evidence on every row, so twelve requirements were a wall of text and nothing could
-- be scanned. The agent now also returns a short noun phrase for each half, the row shows
-- those, and the full text moves behind a click.

-- Both are nullable with no default. Existing rows keep null, and the API falls back to the
-- full text for them, so old analyses still render correctly rather than showing blanks.
alter table evidence_matches add column if not exists requirement_label text;
alter table evidence_matches add column if not exists evidence_label text;

comment on column evidence_matches.requirement_label is
  'At most 4 words naming the requirement, e.g. "RAG pipelines". Null on rows predating labels.';
comment on column evidence_matches.evidence_label is
  'At most 4 words naming what in the resume carries it, e.g. "Onboarding redesign". Empty when nothing does.';
