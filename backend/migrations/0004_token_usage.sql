-- Record what each analysis actually cost in tokens.
-- Run in the Supabase SQL editor after 0003_analysis_fingerprint.sql.

-- A run fans out into roughly two dozen model calls and the totals were being discarded,
-- so there was no way to tell whether a run is expensive because of input, generated
-- output, or invisible reasoning. Those three call for opposite fixes: input wants prompt
-- caching, output wants shorter schemas, reasoning wants fewer or cheaper calls.

-- Shape: {calls, input, output, reasoning, cached, by_node: {evaluate: {...}, ...}}.
-- Kept as jsonb rather than columns because the node list changes whenever the graph does,
-- and this is diagnostic data, never read on the request path.
alter table analyses add column if not exists token_usage jsonb not null default '{}'::jsonb;

-- Rows written before this migration keep the empty default and are simply excluded from
-- any cost query, which is correct: they have no measurement, not a measurement of zero.
