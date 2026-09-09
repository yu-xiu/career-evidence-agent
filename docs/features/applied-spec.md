# Applied spec

A tracker for applications that have been sent. Path: `/applied`. Public story: `/features/applied`.

Related: [`interview-spec.md`](./interview-spec.md), [`experience-spec.md`](./experience-spec.md).

## Cards

Each row is a company, title, status, date, and optional link. Add, edit, delete. Update status as the process moves.

Each application can store interview rounds: who they met, what was asked, how it went. Save writes the notes.

Rounds and practice are different things. Rounds are what a real interviewer asked. Practice is what the person rehearsed on the Interview page.

## Calendar

A month grid sits beside the page title, open on the page rather than behind a button. It is built from the applied dates already on the rows, so there is no new route and no new column. A day that has applications is tinted and carries the count under the date. Clicking that day zooms in on it and lists the companies, titles, current status, and posting link. Arrows move a month at a time and Today jumps back.

Each company in the zoom is a link into its own card: it closes the zoom, opens that card, and scrolls the page to it, which lands on the same rounds and Practice folder as clicking the card directly. The tracker can be long and the calendar sits at the top of it, so opening the card without moving to it would read as nothing happening. The posting link stays a separate anchor, since an anchor cannot sit inside that button.

Days with nothing on them are not clickable, so the zoom is never empty. The grid opens on the current month, or on the newest application when this month is still quiet.

Every day here is the day it is where the person is. A date field defaults through `todayKey`, which reads the local calendar parts. `Date.toISOString` is the UTC instant, so it named tomorrow for anyone west of UTC through their whole evening, which put a new application on the wrong square. Reading a stored `YYYY-MM-DD` back also goes through the parts rather than `new Date(string)`, which would parse it as UTC midnight and land on the day before.

## Practice folder

The open card carries a Practice folder: every run saved under this application, newest first. A run opens to the job description it was generated from and the questions that came back, each with its score or Not answered.

Nothing is copied to build this. A run already stores its JD, its bank, and the application it belongs to, so the folder reads what Interview wrote. The question list comes from the summary rows the page already loaded. The JD does not, because it is a whole posting per run, so opening a run fetches it through `GET /interview/sessions/{id}`. That call touches no model and is free.

Applied asks the list route for a bigger page than the Interview page does, because it files every run into a folder in one pass. Twenty rows across every job leaves the older cards looking like they were never practised.

## Plan next

Plan next is a model call (`POST /applications/{id}/prep-plan`). It reads the rounds, the practice filed under this application, the JD from the newest of those runs, and an Experience search, and writes back encouragement, focus areas, questions to expect, and actions for this week.

The plan is stored on the application row. Showing it again is free, so the button reads Show plan once one exists, and Update plan pays for a new one. That is the same rule the rewrites and the workspace scan follow.

Prep plan always redacts identifiers. There is no privacy toggle.

## Prepare interview

Prepare interview opens `/interview/{applicationId}`. Every run saved on that visit is filed under the job. Coming back, the button reads Continue prep and the card shows how many questions were scored and the average.

Deleting an application clears the link and keeps the practice.

## What is not built

Quota enforcement on the prep plan route. It records usage and refuses nobody, because the pricing page names no number for it. The calendar is read only: it counts applied dates and never schedules an interview or sends a reminder.
