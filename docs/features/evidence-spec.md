# Evidence spec

Two surfaces on an analysis result. The map scores this resume against the job. The agent then searches Experience for matches that may not be on the page.

Public story: `/features/evidence` (map and agent as two parts). In product they are tabs on `/analysis/:id`.

Related: [`resume-analysis-spec.md`](./resume-analysis-spec.md), [`experience-spec.md`](./experience-spec.md).

## Evidence Map

Each JD line becomes a requirement. Each row is `match`, `partial`, or `gap`, plus the resume line that carries it, or a gap.

The table shows a short label. The full JD wording, the resume line, and why it scored that way open on click.

The map reads the resume only. Experience is not consulted here.

A rewrite is allowed only on `partial`. A match is already good. A gap has no source line, so a rewrite would invent work. Rewrites themselves live in [`resume-edits-spec.md`](./resume-edits-spec.md).

## Evidence Agent

On request, `POST /analyses/{id}/workspace-scan` searches Experience for each non-match. One model call names the closest entry, says what it covers, and lists up to three steps to turn it into proof. It does not invent work. It does not ask a quiz.

Writing a match into Experience does not raise the score until it is also on the resume and the person analyzes this job again.

Scan waits for the Scan button. Opening the tab is free. The result is stored on `analyses.workspace_scan`. A later open reuses it and does not rebill. A 402 means the plan is out of scans. The tab stays put and shows the upgrade card.

Null on that column means never generated. An empty list means generated and nothing to show. The button depends on that.

Workspace scan does not redact. It sends resume and Experience text as stored.

## What is not built

The agent does not write proof onto the resume. It does not change the match score.
