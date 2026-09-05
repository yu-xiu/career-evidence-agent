# Applied spec

A tracker for applications that have been sent. Path: `/applied`. Public story: `/features/applied`.

Related: [`interview-spec.md`](./interview-spec.md), [`experience-spec.md`](./experience-spec.md).

## Cards

Each row is a company, title, status, date, and optional link. Add, edit, delete. Update status as the process moves.

Each application can store interview rounds: who they met, what was asked, how it went. Save writes the notes.

Rounds and practice are different things. Rounds are what a real interviewer asked. Practice is what the person rehearsed on the Interview page.

## Plan next

Plan next is a model call (`POST /applications/{id}/prep-plan`). It reads the rounds, the practice filed under this application, the JD from the newest of those runs, and an Experience search, and writes back encouragement, focus areas, questions to expect, and actions for this week.

The plan is stored on the application row. Showing it again is free, so the button reads Show plan once one exists, and Update plan pays for a new one. That is the same rule the rewrites and the workspace scan follow.

Prep plan always redacts identifiers. There is no privacy toggle.

## Prepare interview

Prepare interview opens `/interview/{applicationId}`. Every run saved on that visit is filed under the job. Coming back, the button reads Continue prep and the card shows how many questions were scored and the average.

Deleting an application clears the link and keeps the practice.

## What is not built

Quota enforcement on the prep plan route. It records usage and refuses nobody, because the pricing page names no number for it. There is no calendar or email reminder.
