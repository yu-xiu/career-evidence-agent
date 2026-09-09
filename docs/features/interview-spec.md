# Interview spec

Technical and behavioral questions from the job and saved work. Answer one at a time and get a score. Path: `/interview`, `/interview/:applicationId`. Public story: `/features/interview`.

Related: [`experience-spec.md`](./experience-spec.md), [`applied-spec.md`](./applied-spec.md).

## Generate

The person pastes a JD. Generate pulls nearby Experience chunks and writes four questions, technical and behavioral (`POST /interview/generate`, billed as `interview_set`).

Four is one sitting, not a small bank. When all four are scored the simulator turns into a finished panel offering four more. That second call is sent every prompt already in the bank, and the route drops anything that comes back looking like one of them, so the bank widens instead of asking the same thing in new words. Each batch is a fresh `interview_set`, which is why the product asks rather than topping the bank up on its own.

Customize questions sits next to Generate as a smaller outline button and opens a dialog for typing their own, one per line. Those join the same bank. Adding them calls `POST /interview/topics` so each line gets a theme, and reuses a theme the bank already uses when it fits. A failed sort still keeps the questions, filed under Unsorted. It is behind a button because a tall text box on the page reads as the place to write an answer. The draft stays on the page, so closing the dialog does not lose it. The simulator is the only place they answer.

The bank groups by topic. Each topic label folds. Generated questions arrive with a topic already on them. The topic is stored on the question in the session row, so reopening a run puts them back in the same groups.

Questions with no topic collect under Unsorted, which happens when a sort failed or when the run was saved before topics existed. That group carries a Sort into topics button, so the pile can be grouped without retyping it. A failed sort says so and leaves the questions alone.

The same button sits on each run in the Unsorted group of Saved practice. It loads that run, sorts only the questions missing a theme, and saves it back, so history from before topics can be grouped without opening every run. Sorting the run already on screen goes through the page's own save queue rather than around it.

Interview generate always redacts identifiers. There is no privacy toggle.

## Practice

Practice is one question at a time. They answer, then a follow-up, then they get a score, strengths, things to improve, and a suggested answer (`POST /interview/evaluate`, billed as `interview_score`). Evaluate always redacts.

Starting practice, restarting, generating four more, and opening a scored question from the bank all scroll the simulator under the nav. Next question does not, because they are already reading it.

The bank button says Restart practice only when there is something to throw away: they are past the first question, a score exists, or the answer box has text. On a fresh queue it says Back to the question and only scrolls them to the simulator. The RESTART on the simulator itself still clears the current question only.

The suggested answer is split into paragraphs. Evaluate asks the model for a blank line between beats, one beat per paragraph. The page also splits on newlines, so a reply that used single breaks still reads as separate beats. A stored answer from before this stays one block until they retry that question.

## Saved runs

Every run is saved to `interview_sessions`: the bank, the answers, the scores, and the question they stopped on. The page saves after a generate, after a custom question is added, after a score comes back, and on the way to the next question. Nothing saves while they type.

Opening the page reopens the newest run on its own. Moving to Experience and back unmounts the component and drops React state, so the bank has to come from the server or it looks lost.

Older runs sit behind a Saved practice dropdown at the top of the page, the same shape as Past analyses. File by chooses the headings: a folder per company, or the themes the questions cover. Company is the default once anything is bound to a job, because a single No company folder says nothing, and the person's own pick sticks for the rest of the visit. The switch sits inside the panel rather than on the header, which is itself a button.

A company folder holds the runs saved for that application, with the same rows the topic view uses. Runs started on the Interview page itself, and runs whose application was deleted, collect under No company. Applied shows the other half of this: the job description and the questions, filed under the company card. See [`applied-spec.md`](./applied-spec.md).

Grouped by topic, each topic label starts folded. Opening a label shows the runs that covered it and the questions under that theme, each with its score or Not answered. A run that spanned two themes appears in both groups. Clicking a question reopens that run and starts practice on that item, on its saved feedback when it already has a score. Open on the run still loads the whole bank.

The list carries the score but not the answer text. Answers are a whole run of prose, and the list is for deciding what to revisit.

Open reloads the bank and the scores, so a question that was already scored shows its old feedback instead of asking for the model again. Resume starts at the first question with no score. Start a new run clears the page and the next save creates a new row.

Clicking a question in Saved practice loads that run's answers in the same step as the bank. Reading React state after `setResults` would show a scored question as blank, because the previous run's results are still on screen until the next paint.

The session routes call no model, so opening, saving, and reopening are free. Generate, Evaluate, and sorting typed questions into topics are billed (`interview_set`, `interview_score`, `interview_topics`).

## Bound to an application

Prepare interview on Applied opens `/interview/{applicationId}`. Every run saved on that visit is filed under the job, which is what puts the JD and the questions in that company's folder on Applied. The page says which company it is preparing for, and the saved list narrows to that job. Pinned like that the list is already one job, so File by is not offered. Practice started on the Interview page itself belongs to no application, which stays the normal case.

The page loads the applications either way, since a saved run carries only the id and a company folder needs a name on it.

Rounds and practice are different things. Rounds are what a real interviewer asked. Practice is what the person rehearsed. See [`applied-spec.md`](./applied-spec.md).

## What is not built

Quota enforcement on topic sort. That route records usage and has no cap, because the pricing page never named a number for it. SSE live scoring is not built.
