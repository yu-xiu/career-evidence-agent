# Resume analysis spec

The person enters a job title, pastes a job description, and uploads or pastes a resume. The agent scores the resume against each JD requirement. Path: `/analysis`, `/analysis/:id`.

Related: [`evidence-spec.md`](./evidence-spec.md), [`resume-edits-spec.md`](./resume-edits-spec.md), [`experience-spec.md`](./experience-spec.md).

## Flow

1. Sign in. Past analyses list on the left. The form keeps the last texts when they go back.
2. Job title, JD, resume file or paste. Privacy mode is on by default.
3. `POST /analyses/match` runs before every analysis, free or paid. Same resume, title, and JD can open the saved row.
4. `POST /analyses` runs extract, evaluate, verdict, then ingest. A 402 means the plan is out of analyses. The form stays on the page with an upgrade card.
5. Results open in tabs. The run is saved. They can reopen, delete, or start a new analysis.

Re-running calls the model again, can score a little differently, and is billed again.

## Score rules

The score uses the resume only. Experience is not read during scoring. That is the document an employer will see.

Privacy mode strips emails, phones, street addresses, SSN-like strings, and LinkedIn URLs before extract, evaluate, and ingest. Name, company, and school stay. The person can turn privacy mode off for that run.

The progress screen is a fixed stage timer. The stored agent `trace` is not shown.

Each requirement starts from a status score: match 100, partial 55, gap 10. Confidence pulls an unsure row toward the middle.

An overall score is the average of every requirement. Each category bar is the average of the requirements in that category, and the bar shows how many that is.

Extract pulls up to 12 requirements from the JD. Each has a category and a short label.

## Result tabs

1. Job Match: overall score, category scores, summary, recommendation.
2. Evidence Map: see [`evidence-spec.md`](./evidence-spec.md).
3. Resume Edits: see [`resume-edits-spec.md`](./resume-edits-spec.md).
4. Skill Gaps: what this resume does not prove. Add the work in Experience or on the resume, then analyze this job again.
5. Evidence Agent: see [`evidence-spec.md`](./evidence-spec.md).

## After the score

Ingest files resume entries into Experience. Near copies are parked as duplicates. Filing happens after the verdict, so ingest cannot change the number just written.

Uploaded resume files are parsed and then discarded. Only the extracted text is stored on the analysis row.

## What the agent must not do

It must not invent jobs, metrics, or tools. A gap stays a gap until the resume can prove it. Experience, rewrites, and interview tools never move the match score.
