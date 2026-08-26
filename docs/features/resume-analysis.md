# Resume analysis

The person enters a job title, pastes a job description, and uploads or pastes a resume. The agent scores the resume against each JD requirement.

## Score rules

The score uses the resume only. Experience is not read during scoring. That is the document an employer will see.

Privacy mode (on by default) strips emails, phones, and street addresses before extract, evaluate, and ingest. The progress screen is a fixed stage timer. The stored agent `trace` is not shown.

An overall score is the average of every requirement. Each category bar is the average of the requirements in that category, and the bar shows how many that is.

## Result tabs

1. Job Match: overall score, category scores, summary, recommendation.
2. Evidence Map: each requirement, the resume line that carries it, or a gap.
3. Resume Edits: retouch bullets already on this resume so they read closer to this JD. The download is this version of the document, not a final resume. Suggest rewrites is the paid step. A later open reuses the stored result.
4. Skill Gaps: what this resume does not prove. Add the work in Experience or on the resume, then analyze this job again.
5. Evidence Agent: on request, search Experience for work that could close those gaps. Writing it into Experience does not raise the score until it is also on the resume.

## Evidence rows

Each row is `match`, `partial`, or `gap`. The table shows a short label. The full text opens on click.

A rewrite is allowed only on `partial`. A match is already good. A gap has no source line, so a rewrite would invent work.

Each rewrite is checked against the stored resume. New numbers are dropped. A blank the model must not fill is left as a placeholder.

## Keeping a rewrite

On the Resume Edits tab, every blank in a suggestion is a text box. The highlight wipes in once so the person can see which parts of the line are still theirs to answer, and the list under the card says what each blank is asking for.

Keep swaps a line onto the left immediately, then the next suggestion appears. Yellow marks
only the line that card is about. Pass leaves the original line and moves on. The left page
is this version of the uploaded resume, not a final draft. Missing proof is Skill Gaps and
the Evidence Agent: add the work in Experience, then run this job again.

Kept lines, passed lines, and typed answers live in browser state for the session. They are
not saved, so a reload starts over.

Save as PDF and Download .txt sit on the left page. The file is the left preview without the
highlight colors. If the page is too long, type shrinks to fit one letter sheet.

## After the score

The agent files resume entries into Experience. Near copies are parked as duplicates for the person to review.

The run is saved. The person can open it later, delete it, or start a new analysis. The input form keeps the last texts when they go back.

If the same resume, title, and JD already ran, match offers the saved result first. That check runs before every analysis, free or paid. Opening the saved row is how a repeat stays the same. Running again calls the model and can score a little differently.

## What the agent must not do

It must not invent jobs, metrics, or tools. A gap stays a gap until the resume can prove it.
