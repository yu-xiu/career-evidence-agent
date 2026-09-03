# Interview spec

Technical and behavioral questions from the job and saved work. Answer one at a time and get a score. Path: `/interview`, `/interview/:applicationId`. Public story: `/features/interview`.

Related: [`experience-spec.md`](./experience-spec.md), [`applied-spec.md`](./applied-spec.md).

## Generate

The person pastes a JD. Generate pulls nearby Experience chunks and writes four questions, technical and behavioral (`POST /interview/generate`, billed as `interview_set`).

Four is one sitting, not a small bank. When all four are scored the simulator turns into a finished panel offering four more. That second call is sent every prompt already in the bank, and the route drops anything that comes back looking like one of them, so the bank widens instead of asking the same thing in new words. Each batch is a fresh `interview_set`, which is why the product asks rather than topping the bank up on its own.

Customize questions sits next to Generate as a smaller outline button and opens a dialog for typing their own, one per line. Those join the same bank. It is behind a button because a tall text box on the page reads as the place to write an answer. The draft stays on the page, so closing the dialog does not lose it. The simulator is the only place they answer.

Interview generate always redacts identifiers. There is no privacy toggle.

## Practice

Practice is one question at a time. They answer, then a follow-up, then they get a score, strengths, things to improve, and a suggested answer (`POST /interview/evaluate`, billed as `interview_score`). Evaluate always redacts.

## Saved runs

Every run is saved to `interview_sessions`: the bank, the answers, the scores, and the question they stopped on. The page saves after a generate, after a custom question is added, after a score comes back, and on the way to the next question. Nothing saves while they type.

Opening the page reopens the newest run on its own. Moving to Experience and back unmounts the component and drops React state, so the bank has to come from the server or it looks lost.

Older runs sit behind a Saved practice dropdown at the top of the page, the same shape as Past analyses. Open reloads the bank and the scores, so a question that was already scored shows its old feedback instead of asking for the model again. Resume starts at the first question with no score. Start a new run clears the page and the next save creates a new row.

The session routes call no model, so opening, saving, and reopening are free. Only Generate and Evaluate are billed.

## Bound to an application

Prepare interview on Applied opens `/interview/{applicationId}`. Every run saved on that visit is filed under the job. The page says which company it is preparing for, and the saved list narrows to that job. Practice started on the Interview page itself belongs to no application, which stays the normal case.

Rounds and practice are different things. Rounds are what a real interviewer asked. Practice is what the person rehearsed. See [`applied-spec.md`](./applied-spec.md).

## What is not built

Quota enforcement on generate and evaluate. Those routes record usage. Only `POST /analyses` refuses today. SSE live scoring is not built.
