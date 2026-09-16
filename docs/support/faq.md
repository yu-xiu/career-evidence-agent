# DaResume Frequently Asked Questions

Answers match the product as built. For privacy, terms, billing, or account rules, use the pages in the app, not a generated policy.

This file is the product Q&A for a support assistant. Ingest it as Markdown. Split on `##` headings. One question is one chunk. Do not ingest `docs/features/*-spec.md` or the legal React pages. Contract text is [`legal/terms.md`](./legal/terms.md). Privacy text is [`legal/privacy.md`](./legal/privacy.md). How to reach us is [`legal/contact.md`](./legal/contact.md). All support ingest lives under `docs/support/`.

Related: [`features/resume-analysis-spec.md`](../features/resume-analysis-spec.md), [`features/resume-edits-spec.md`](../features/resume-edits-spec.md), [`features/evidence-spec.md`](../features/evidence-spec.md), [`features/experience-spec.md`](../features/experience-spec.md), [`features/interview-spec.md`](../features/interview-spec.md), [`features/applied-spec.md`](../features/applied-spec.md), [`features/pricing-spec.md`](../features/pricing-spec.md), [`features/auth-spec.md`](../features/auth-spec.md).

---

## What is DaResume?

DaResume scores a resume against a job description, then helps close the gaps.

A scored run maps each job requirement to proof on the resume (match, partial, or gap) and writes an overall score. After that score is fixed, the resume is filed into Experience. Separate tools then help you act on the gaps: Resume Edits for lines that are already on the page, the Evidence Agent for work stored in Experience, interview practice, and an Applied tracker.

The match score never reads Experience. Filing Experience, rewriting a line, or practising an interview does not change the number until the proof is on the resume and you analyze that job again.

Keywords: DaResume, product overview, resume analysis, job matching

---

## How does resume and job description matching work?

Sign in, enter a job title, paste a job description, and upload or paste a resume. DaResume extracts up to 12 requirements from the JD and scores each one against the resume text only.

Each requirement is a match, a partial, or a gap. The overall score is the average of those rows. Category bars are averages of the requirements in that category.

Results open in tabs: Job Match, Evidence Map, Resume Edits, Skill Gaps, and Evidence Agent. The run is saved. You can reopen it, delete it, or start a new analysis.

The same resume, job title, and JD can open the saved row instead of scoring again. Re-running calls the model again, can score a little differently, and uses another analysis on the plan.

Keywords: resume match, job description, JD analysis, skill match

---

## Does DaResume automatically add experience to my resume?

No. DaResume does not create jobs, skills, projects, or achievements you did not provide.

Resume Edits only retouch bullets already on this resume. A gap has no source line, so a rewrite is not offered for it. Missing work belongs in Experience or on the resume. Add it yourself, then analyze the job again.

After a scored run, ingest may file resume entries into Experience. That is a copy of what the resume already said. Near copies go to a review queue. The machine does not merge them on its own.

Keywords: hallucination, fake experience, resume accuracy, rewrite

---

## How does resume rewriting work?

Open Resume Edits on a finished analysis. The uploaded resume loads onto the page template. Viewing and downloading that page is free.

Suggest rewrites is the paid step. It only runs on partial rows: a match needs no edit, and a gap has no line to edit. One pass sees every partial at once, so two requirements that share a bullet do not get two conflicting rewrites.

A suggestion may not invent a fact or a number. A blank the model must not fill stays a placeholder. You review each card, type into any blanks, then Keep or Pass. Keep swaps the line onto the left. Pass leaves the original.

Kept lines live in the browser for this session. A reload starts over. They are not written back to Experience or to a stored resume file. Save as PDF and Download .txt export the left preview. That file is this version of the document, not a finished resume.

Keywords: resume rewrite, improve bullet points, resume editing

---

## Why does DaResume say I have a skill gap?

A skill gap means this resume does not clearly prove a requirement that was pulled from the job description.

It does not mean you lack the skill. It may mean:

* The work is not on this resume
* The skill is named but not shown
* The work is related but does not strongly match the line
* The work lives in Experience and has not been written onto the resume yet

Writing a match into Experience does not raise the score. Put the proof on the resume, then analyze this job again.

Keywords: skill gap, missing skills, job requirements

---

## What should I do if DaResume misses experience that I actually have?

Add the work in Experience (by hand or from a screenshot), or put it on the resume, then run the analysis again.

The score only reads the resume. Experience is searched later, when you click Scan on the Evidence Agent, or when interview tools look up nearby entries.

If the uploaded file came out wrong in the extract box, paste the text and run again. Stored analyses keep the text from upload time, so an older run will not pick up a later parse fix.

Keywords: missing experience, incorrect analysis, resume evidence

---

## What is resume evidence?

Resume evidence is a line on this resume (a role, project, skill, or result) that supports a job requirement.

The Evidence Map shows a short label per requirement. Open the row for the full JD wording, the resume line, and why it scored that way. The map reads the resume only.

Example: if the job asks for RAG systems, a match needs a resume line that shows that work. An Experience entry about embeddings and vector search can help you find the wording. It does not count until it is also on the resume.

Keywords: evidence, job requirement, experience matching

---

## What is Experience?

Experience is your store of what you have done. Path: `/experience`.

Each card is a heading plus bullets, as written. Roles and projects sit in one list. You can add, edit, or delete an entry. After an analysis, ingest may file resume entries here. From a screenshot transcribes a crop into drafts. You check each draft and save it, or discard it. Images are read in memory and not stored.

Nothing in Experience raises a match score until it is also on the resume and you analyze that job again.

Keywords: Experience, career memory, work history

---

## What is the Evidence Agent?

The Evidence Agent searches Experience for requirements that were not a match.

It waits for Scan. Opening the tab is free. One pass names the closest entry, says what it covers, and lists up to three steps to turn it into proof. It does not invent work. It does not write those steps onto the resume. It does not change the score.

A stored scan opens again for free. A plan that is out of scans shows an upgrade card on the tab.

Keywords: Evidence Agent, workspace scan, Experience search

---

## Can DaResume help me prepare for interviews?

Yes. On `/interview`, paste a job description and generate a sitting of four questions. Generate searches nearby Experience entries and writes technical and behavioral questions for that job.

You answer one question at a time and can request a score: strengths, things to improve, and a suggested answer. When all four are scored, you can generate four more. The route drops near-repeats so the bank widens instead of asking the same thing in new words. You can also type your own questions.

Runs are saved. Opening the page reopens the newest run. Saved practice groups by company or by topic. Prepare interview on Applied opens practice filed under that job.

Rounds on an Applied card are what a real interviewer asked. Practice is what you rehearsed.

Keywords: interview preparation, interview questions, technical interview

---

## Are interview questions the same for every user?

No. Questions are generated from the job description you paste and from Experience entries that sit near that JD. A different resume store or a different job produces a different bank.

Keywords: personalized interview, interview generation

---

## Why did my analysis result change?

The score is a function of this resume and this job description. It changes when you change either one and run again.

The same resume, title, and JD can open the saved result. Re-running is allowed. It calls the model again and can land a little differently, because the model is not bit for bit repeatable. A re-run uses another analysis on the plan.

Experience, rewrites, interview practice, and Applied notes do not move a stored score. Put the proof on the resume and analyze the job again if you want a new number.

Treat the score as assistance, not a hiring decision.

Keywords: analysis changed, different result, AI result

---

## Does a high match score guarantee that I will get an interview?

No.

The score says how this resume reads against the requirements pulled from this job description. It is not a prediction of a recruiter, a referral, a location, an interview, or an offer.

Keywords: match score, interview guarantee, hiring

---

## Does a low match score mean I should not apply?

Not necessarily.

A lower score flags requirements that are missing or only partly shown on this resume. Review the Evidence Map and Skill Gaps, decide whether the work is real, and write it onto the resume if it is. Whether you apply is your decision.

Keywords: low match, should I apply, job application

---

## Can DaResume analyze multiple job descriptions?

Yes. Each analysis is one resume against one job. Run a second job as a new analysis. Past analyses sit on `/analysis`. Usage depends on the plan.

Free includes 2 analyses a month. Beta Pro monthly includes 200 a month. Beta Pro quarterly includes 250 a month of the quarter. Reopening a saved run is free. Re-running the same job is billed again.

Keywords: multiple jobs, job descriptions, analysis limits

---

## What file types can I upload?

Upload a PDF, DOCX, TXT, or Markdown file, up to 5 MB. You can also paste the resume text.

The file is parsed in memory and discarded. Only the extracted text is stored on the analysis. If the extract box looks wrong, edit it or paste the text yourself before you run.

Keywords: upload, resume file, file format

---

## Why can't DaResume read part of my resume?

Some layouts are hard to extract, especially:

* Designed templates that place each letter on its own (common in Canva and similar builders)
* Multi-column pages
* Text that lives only inside an image
* Scanned pages with no text layer
* Unusual fonts or outlined type

DaResume tries to rebuild lines that arrived with a space between every letter. A PDF with no text layer still cannot be read. Paste the text, or use a simpler document, then run.

Keywords: resume parsing, PDF, upload problem, missing text

---

## What is privacy mode?

Privacy mode is on by default for a scored run. It strips email, phone, SSN-like strings, street address, and LinkedIn URLs before extract, evaluate, and ingest. Name, company, and school stay. You can turn it off for that run.

Interview generate, interview evaluate, resume rewrite, and the Applied prep plan always redact those identifiers. There is no toggle on those paths. An Evidence Agent scan sends resume and Experience text as stored.

Keywords: privacy mode, redaction, identifiers

---

## Is AI-generated resume content always correct?

No.

Scores, summaries, rewrite suggestions, Evidence Agent steps, interview questions, answer scores, and prep plans can misread a line or miss a fact. Review generated text before you keep it, download it, or send it to an employer.

Keywords: AI accuracy, generated content, review

---

## Can DaResume make up accomplishments or metrics for me?

No.

A rewrite may not invent a fact or a number. A missing metric stays a blank for you to fill, such as a team size you actually had. A blank that only restates the job requirement is dropped.

Do not add revenue, latency, user counts, or similar numbers unless they are yours.

Keywords: fake metrics, accomplishments, resume numbers

---

## What is Applied?

Applied is a tracker for jobs you have sent. Path: `/applied`.

Each card holds a company, title, status, date, optional link, and interview rounds. A month calendar sits next to the title and counts applications by the date you stored.

Prepare interview opens practice filed under that job. Plan next writes a prep plan from the rounds, the practice, the newest JD on those runs, and an Experience search. Showing a stored plan is free. Update plan is the paid click.

Keywords: Applied, application tracker, prep plan

---

## What plans and limits apply?

Public plans live on `/pricing`.

**Free.** 2 analyses a month, 2 resume rewrites, 2 Evidence Agent scans, 2 interview sets, 3 answer scores, and 8 Experience screenshot reads. Experience and Applied are not capped. Reopening saved work is free. Saving the resume on the page as PDF or .txt is free on every plan.

**Beta Pro monthly.** $15 a month. 200 analyses a month. Rewrites, scans, interview sets, answer scores, and screenshot reads are included.

**Beta Pro quarterly.** $39 a quarter. 250 analyses a month of the quarter. Everything else matches monthly.

A refused action returns before the model call, so it costs nothing. A stored rewrite or scan still opens at zero left. Staff is a no-quota plan granted in SQL. It is not for sale.

Manage a paid plan from Account (Stripe Customer Portal). Delete the account from Account.

Keywords: pricing, plans, quota, billing

---

## What should I do if the assistant cannot answer my question?

Use the Leave a message button. It opens the comment form in the same widget and sends the note to the support team, with your question already in the box.

You can also email the address on the Contact page (`/contact`) for questions about DaResume, billing, or the account.

Keywords: support, contact, unanswered question, help, human, agent

---

## Where can I find DaResume's policies?

Privacy: `/privacy`. Terms: `/terms`. Pricing and plan limits: `/pricing`. Account and billing: Account in the signed-in nav.

For privacy, account usage, billing, or other policy questions, use those pages. Do not invent a policy that is not written there.

Keywords: policy, privacy, billing, rules

---

## How can I contact DaResume?

See `/contact`. The current support address is listed there (Darluwin AI Labs LLC).

Paid plans and account deletion are handled from Account.

Keywords: contact, support email, customer service

---

## What is Ask Dar Bot?

Ask Dar Bot is the support assistant in the floating widget at the bottom right of every page. Sign in to use it.

It answers from DaResume's own documentation: this FAQ, the Terms of use, the Privacy policy, and the Contact page. It can also read your own plan and how much of it you have used this period.

It does not guess. When the documentation does not settle a question, it says so and offers to send the question to the support team instead. It cannot change a plan, cancel a subscription, or edit anything in your account.

Nothing you type into it is stored. The conversation lives in the open tab and ends when you close it.

Keywords: Ask Dar Bot, support assistant, chatbot, help
