# Auth

The browser signs in through Supabase Auth. FastAPI only checks the JWT.

## Ways to sign in

1. Email and password. Signup can send a six digit code if email confirm is on.
2. Google.
3. GitHub.

Sign in and sign up open a modal. The nav stays on screen.

## Why a profile row exists

Supabase creates an Auth user on the first Google or GitHub click even when the person meant to sign in. The app cannot treat that as a real account.

A row in `profiles` means they completed sign up. `POST /account/register` writes it. Email and password sign-in call register after a successful password check, so a missing row is backfilled. `POST /account/signin` is the OAuth gate: no profile is 403.

If the Auth user has no profile and no data, the backend may delete that Auth user.

## Account page

The name in the nav opens Account. It shows the current plan, analyses used this period, the account email, and a delete control.

`GET /account` reads the plan from `subscriptions` and counts `usage_events`. No row means Free, counted from the first of the UTC month. A paid plan is counted from the Stripe period start. Product routes do not block a run that is over the cap.

`DELETE /account` deletes the Auth user. Postgres cascades Experience, analyses, and Applied. There is no export first.

## Privacy on analysis

Privacy mode is on by default for a scored run. Email, phone, and street address are removed before extract, evaluate, and ingest. The person can turn it off. Interview generate, interview evaluate, and rewrite always redact. Workspace scan does not.

Uploaded resume files are parsed and then discarded. Only the extracted text is stored on the analysis row.

## What is not built

Password reset is not a first class flow yet. There is no account export.
