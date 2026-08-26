-- Scoring reads the resume and nothing else.
-- Run in the Supabase SQL editor after 0004_token_usage.sql.

-- Why: an analysis used to search My Work per requirement and fold whatever it found into the
-- verdict. That made the score describe something no employer ever sees, and worse, the same
-- run also filed the resume into My Work, so every run changed the inputs of the next one and
-- identical resume plus JD never scored the same twice. My Work now enters only through the
-- evidence agent, on request, after the score is fixed.

-- The two evidence columns that held the My Work half of each verdict. Nothing reads them.
alter table evidence_matches drop column if exists memory_evidence;
alter table evidence_matches drop column if exists best_pick;

-- Part of the cache key back when a stored result expired whenever My Work moved. It cannot
-- expire that way any more, and leaving it would keep the old semantics half alive in the data.
-- analyses_fingerprint_idx already covers (user_id, resume_hash, jd_hash) and needs no change.
alter table analyses drop column if exists memory_version;

-- The follow-up questions are gone: that section is the evidence agent now, and it suggests
-- rather than interrogates. The table stays. It holds answers users actually typed, which is
-- real content, and dropping it to save one unused relation is not a trade worth making.
comment on table followups is
  'Retired with the evidence agent rewrite. No longer written to. Kept for the answers already in it.';
