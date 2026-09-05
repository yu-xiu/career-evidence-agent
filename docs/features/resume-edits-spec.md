# Resume Edits spec

Retouch bullets already on this resume so they read closer to this JD. It does not invent work. Tab on `/analysis/:id`. Public story: `/features/resume-edits`.

Related: [`resume-analysis-spec.md`](./resume-analysis-spec.md), [`evidence-spec.md`](./evidence-spec.md).

## The page

Resume Edits loads the uploaded resume onto the template as soon as the tab opens. That page is this version of the document, free to view and download. `GET /analyses/{id}/resume-text` supplies the source text. The template matches `frontend/public/resume-template.pdf`.

Suggest rewrites is the paid step (`POST /analyses/{id}/rewrites`). Opening the tab only loads the page. A stored result on `analyses.rewrites` means a later open does not call the model again. A 402 means the plan is out of rewrites. The tab stays put and shows the upgrade card.

Null on that column means never asked. `[]` means asked and empty. The button depends on this.

## What a rewrite may touch

Only `partial` rows. A match needs no edit. A gap has no source line.

One model pass sees every partial at once, so two requirements that share a bullet do not get two conflicting rewrites.

`services/rewrite.py` then checks provenance: the new line may not invent a fact, may not invent a number, and a blank the model must not fill stays a placeholder. A leading blank must not restate the requirement as if it were a fact.

Suggestions do not add missing work. Missing proof is Skill Gaps and the Evidence Agent: add the work, then analyze this job again.

## Keep and Pass

Every blank in a suggestion is a text box. The highlight wipes in once so the person can see which parts of the line are still theirs to answer. The list under the card says what each blank is asking for.

Keep swaps a line onto the left immediately, then the next suggestion appears. Yellow marks only the line that card is about. Pass leaves the original line and moves on.

Kept lines, passed lines, and typed answers live in browser state for the session. They are not saved, so a reload starts over.

Save as PDF and Download .txt sit on the left page. The file is the left preview without the highlight colors. If the page is too long, type shrinks to fit one letter sheet. The download is this version of the document, not a final resume.

Interview generate, interview evaluate, and rewrite always redact identifiers. There is no privacy toggle on this tab.

## What is not built

Kept edits are not written back to Experience or to a stored resume file. A reload loses Keep / Pass state.
