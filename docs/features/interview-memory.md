# Interview and Experience

Experience is the store of what the person has done. Interview and the evidence agent read from it. Analysis writes to it after the score is fixed.

## Experience

Each card is one resume entry: a heading and its bullets, as written. Roles and projects sit in one list. The person can add, edit, or delete an entry.

Ingest from analysis tries not to double file.

1. The same employer with overlapping dates is treated as the same role.
2. A project that is very similar in embedding space is parked, not merged.
3. The person then chooses merge, keep both, or discard.

Analyses still score the resume alone. Nothing in Experience can raise that score.

The evidence agent searches these entries when the person clicks Scan. It names the closest item, says what it covers, and lists up to three steps to turn it into proof. It does not write those steps onto the resume. After the person adds the work in Experience or on the resume, they run the job again so the score can see it.

## Interview

The person pastes a JD. Generate pulls nearby Experience chunks and writes four questions, technical and behavioral.

Four is one sitting, not a small bank. When all four are scored the simulator turns into a finished panel offering four more. That second call is sent every prompt already in the bank, and the route drops anything that comes back looking like one of them, so the bank widens instead of asking the same thing in new words. Each batch is a fresh `interview_set`, which is why the product asks rather than topping the bank up on its own.

Customize questions sits next to Generate as a smaller outline button and opens a dialog for typing their own, one per line. Those join the same bank. It is behind a button because a tall text box on the page reads as the place to write an answer. The draft stays on the page, so closing the dialog does not lose it. The simulator is the only place they answer.

Practice is one question at a time. They answer, then a follow-up, then they get a score, strengths, things to improve, and a suggested answer.

Every run is saved to `interview_sessions`: the bank, the answers, the scores, and the question they stopped on. The page saves after a generate, after a custom question is added, after a score comes back, and on the way to the next question. Nothing saves while they type.

Opening the page reopens the newest run on its own. Moving to Experience and back unmounts the component and drops React state, so the bank has to come from the server or it looks lost.

Older runs sit behind a Saved practice dropdown at the top of the page, the same shape as Past analyses. Open reloads the bank and the scores, so a question that was already scored shows its old feedback instead of asking for the model again. Resume starts at the first question with no score. Start a new run clears the page and the next save creates a new row.

The session routes call no model, so opening, saving, and reopening are free. Only Generate and Evaluate are billed.

## Applied

Applied is a simple tracker next to interview prep. Each row is a company, title, status, date, and link. Each application can store interview rounds. Save writes the notes.

Plan next is a model call. It reads the rounds, the practice filed under this application, the JD from the newest of those runs, and a Experience search, and writes back encouragement, focus areas, questions to expect, and actions for this week. It used to be keyword matching in the browser, which is why an application with no rounds written yet always got the same three generic questions.

The plan is stored on the application row. Showing it again is free, so the button reads Show plan once one exists, and Update plan pays for a new one. That is the same rule the rewrites and the workspace scan follow.

Prepare interview opens `/interview/{applicationId}`. Every run saved on that visit is filed under the job, the page says which company it is preparing for, and the saved list narrows to that job. Coming back, the button reads Continue prep and the card shows how many questions were scored and the average. Practice started on the Interview page itself belongs to no application, which stays the normal case.

Rounds and practice are different things. Rounds are what a real interviewer asked. Practice is what the person rehearsed. Deleting an application clears the link and keeps the practice.
