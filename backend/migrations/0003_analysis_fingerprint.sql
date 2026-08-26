-- Let a repeat analysis be recognised instead of re-run.
-- Run in the Supabase SQL editor after 0002_profile_is_registration.sql.

-- An analysis is a function of three inputs: the resume, the job description, and the
-- state of My Work at the time. Storing a fingerprint of all three lets us tell the user
-- "you already ran this" and offer the saved result. Leaving My Work out would be wrong:
-- answering a follow-up adds verified evidence, so the same resume and JD should then
-- produce a better score, and reusing the old row would hide the work the user just did.

alter table analyses add column if not exists resume_hash    text;
alter table analyses add column if not exists jd_hash        text;
alter table analyses add column if not exists memory_version text;

create index if not exists analyses_fingerprint_idx
  on analyses (user_id, resume_hash, jd_hash);

-- Rows written before this migration have no fingerprint. They stay readable in history
-- and simply never match, so the worst case is one extra run.
