# Privacy policy

Last updated 13 September 2026.

Public page: `/privacy`. Operator: Darluwin AI Labs LLC.

This file is the privacy text for a support assistant. Ingest it as Markdown. Split on `##` headings. One section is one chunk. Quote this file for collection, processors, privacy mode, retention, and unauthorized access. Do not invent a policy that is not written here. Contract terms are in [`terms.md`](./terms.md).

---

## Who this covers

This policy describes how DaResume, operated by Darluwin AI Labs LLC, handles information when you use the product. It is written to match how the product works today, not a longer wish list.

---

## What we collect

Account: email, display name, and how you signed in (email and password, Google, or GitHub).

Content you provide: resume text, job descriptions, Experience entries, interview answers and scores, and Applied notes (company, role, rounds).

Billing: we store plan and subscription status, not your full card number.

Usage: counts of billed actions such as analyses, so we can show your plan limits.

Uploaded resume files (PDF or similar) are parsed in memory and then discarded. We keep the extracted text on the analysis, not the original file.

---

## How we use it

We use this information to run the product: sign you in, score a resume against a job, file Experience, generate interview practice, track applications, and bill a paid plan.

Darluwin AI Labs LLC does not sell your content and does not use it to train our own models.

---

## Model calls

Features that need a language model send the relevant text to a third-party provider. That is how scores, rewrites, interview questions, and similar output are produced. The provider's own terms also apply to that processing.

---

## The support assistant

A question you type into Ask Dar Bot is sent to the same language-model provider, along with the parts of our documentation that look relevant to it. When you ask about your own plan or usage, your plan name and your counts for the current period go with it.

We do not store the conversation. The question and the answer exist for as long as it takes to reply, and the conversation lives in your open browser tab. Closing the tab ends it.

If you ask the assistant to send your question to a person, it opens the comment form, and that note is emailed to the support team like any other comment.

---

## Privacy mode

On a scored analysis, privacy mode is on by default. It strips email, phone, SSN-like strings, street address, and LinkedIn URLs before extract, evaluate, and ingest. Name, company, and school stay. You can turn it off for that run.

Interview generate, interview evaluate, resume rewrites, and the Applied prep plan always redact those identifiers. There is no toggle on those paths. An Evidence Agent workspace scan does not redact: it sends resume and Experience text as stored.

---

## Who processes data for us

We use other companies to run the product. They see only what that job requires:

* A cloud database and authentication provider: sign-in and the stored product data (accounts, Experience, analyses, interview runs, and Applied records)
* A language-model provider: scores, rewrites, interview text, and embeddings
* A payments provider: checkout and subscriptions
* Website and API hosts
* Google or GitHub: only if you choose that sign-in

Account and content data are stored with that cloud database and authentication provider. We do not run the database ourselves. We do not sell personal information.

---

## Unauthorized access

No host can promise that stored data will never be accessed without authorization. If we learn of such access to data we hold, or a provider reports it to us, we will notify affected accounts at the email on the account when we have a reliable way to reach them.

We cannot control a provider's own incident response, how long they keep logs, or access that happens only on their systems. Privacy mode and deleting the account are described in the sections above.

---

## Browser storage

We keep a sign-in session in your browser. We also keep a few short-lived flags, such as a pending checkout plan after sign up. We do not run advertising trackers on this site.

---

## How long we keep it

We keep your account and content while the account exists. Delete account on the Account page removes the Auth user. Experience, analyses, interview runs, and Applied records tied to that user are removed with it.

Deleting one analysis does not delete Experience. We do not currently offer a data export.

---

## Your choices

You can turn privacy mode off for a scored run. You can edit or delete Experience yourself.

You can delete the whole account from Account. Questions go to Contact (`/contact`). Use of the product is also covered by the Terms of use (`/terms`).

---

## Children

DaResume is not directed at children under 13. We do not knowingly collect their data.

---

## Changes

We may update this policy when the product changes. The date at the top is the current version.
