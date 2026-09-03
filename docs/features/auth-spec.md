# Auth spec

The browser signs in through Supabase Auth. FastAPI never sees the password. Every API call sends `Authorization: Bearer <access token>`. The user id always comes from that token, never from the request body.

Sign in and sign up open a modal. The nav stays on screen.

## Sign up / Login flow

Three ways in:

1. Email and password.
2. Google.
3. GitHub.

**Sign up (email).** Name, email, password. The password is checked in the browser against the rules below, then `supabase.auth.signUp` runs. If Confirm email is on, the modal asks for a 6-digit code. After a session exists, `POST /account/register` writes the `profiles` row. That row is the account.

**Sign in (email).** Email and password. `supabase.auth.signInWithPassword` runs. A successful password check already proves the account exists, so register is called in the background to backfill a missing profile. A missing row does not block the modal.

**Sign up (OAuth).** Google or GitHub. Intent `signup` is stored so the callback can call `POST /account/register`.

**Sign in (OAuth).** Same providers, intent `signin`. `POST /account/signin` allows the session only if a profile already exists. Otherwise 403, the session is thrown away, and an empty Auth user with no data may be deleted.

Supabase creates an Auth user on the first Google or GitHub click even when the person meant to sign in. The app cannot treat that as a real account. A `profiles` row means they completed sign up.

A guest who opens a signed-in page is asked to sign up. The modal can switch to sign in without closing.

## Password requirements

Length is the rule that matters. Do not use the old "uppercase + lowercase + digit + symbol" checklist.

| Rule | Required |
| --- | --- |
| At least 12 characters | Yes |
| At least one letter | Yes |
| At least one symbol (punctuation, not a space) | Yes |
| Mixed case | No |
| A digit | No |
| Spaces and common printable characters | Allowed |
| More than 72 characters | No (bcrypt truncates at 72 bytes) |

A passphrase is the intended shape: `coffee river moon 2026!`. Spaces count toward the 12. A space is not the required symbol.

Sign up placeholder: `At least 12 characters`. Hint under the field: `At least one letter, and at least one symbol.`

Reject common and leaked passwords, including `password123`, `12345678`, and anything Have I Been Pwned has seen. The browser blocks a short denylist before the request leaves. Supabase leaked password protection is the server check. Turn it on in the dashboard (see below).

Do not force a periodic password change. Reset only after a leak, an account takeover, or when the person asks.

These rules apply to **new** passwords (sign up, and reset once that exists). Existing accounts keep the password they already have. Sign in must not refuse a shorter password that was set under the old 6-character minimum.

The old UI rule was `minLength={6}` on any characters. It was never "six digits only".

### Hashing

The password is hashed by **Supabase Auth (GoTrue) with bcrypt**. FastAPI does not receive it, does not hash it, and must not store it.

Keep bcrypt. Argon2id is a stronger modern default, but switching would mean leaving Supabase Auth. bcrypt meets the floor (Argon2id, bcrypt, or scrypt). Do not store plaintext. Do not invent a home-grown cipher or a reversible "encryption" of the password.

## Email verification

Confirm email is a Supabase project setting.

When it is on, signup sends a 6-digit code. The Confirm signup template must include `{{ .Token }}`. The person can resend. The profile row is written only after `verifyOtp` succeeds and register runs.

When it is off (local speed), signup returns a session immediately and register runs in the same turn.

Unconfirmed email sign-in is refused by Supabase until they verify.

## Google / GitHub OAuth

Enable each provider in Supabase, then in the Google Cloud / GitHub OAuth app. Callback is the Supabase Auth callback URL. `redirectTo` is the app origin.

Intent travels two ways because the provider can strip the query off the callback:

1. Query param `auth_intent` on the URL when possible.
2. `localStorage` stash `daresume_oauth_intent`, discarded after 10 minutes.

The watcher waits for the session from the redirect, then calls register or signin. Until that returns, the nav must not show the account. A rejected OAuth sign-in signs out and reopens the modal with the 403 copy.

## Rate limiting

Login does not go through FastAPI, so the API limiter on `POST /feedback` does not protect sign in.

**Supabase** rate-limits Auth (sign in, signup, OTP, token refresh) by IP. Leave those limits on. If abuse shows up, add CAPTCHA (hCaptcha or Turnstile) in Authentication → Attack protection.

**The modal** adds a client delay after repeated failed **sign ins**: three failures stay instant, then 1s, 2s, 4s, up to 16s. This is a speed bump, not the real brake. A script can skip it.

Do not tell the person whether the email exists.

## Forgot password

Not a first class flow yet. Sign up still warns that reset is unavailable in beta.

When it ships:

1. Sign in modal: "Forgot password?"
2. `supabase.auth.resetPasswordForEmail` with `redirectTo` on the app origin.
3. Email link, then a recovery step that sets a new password under the same rules as sign up.
4. The session after recovery is a recovery session. Replace it with a normal sign in after the password is saved.

Do not expire passwords on a calendar. Do not email the new password in the clear.

## Session handling

`@supabase/supabase-js` holds the session in the browser (`persistSession: true`, `autoRefreshToken: true`, `detectSessionInUrl: true`).

The access token is a JWT. FastAPI verifies it (HS256 with `supabase_jwt_secret` when set, otherwise `GET {SUPABASE_URL}/auth/v1/user`). Queries then run as that user so RLS filters the rows.

Sign out calls `supabase.auth.signOut` and returns to Landing. Delete account deletes the Auth user first. Postgres cascades Experience, analyses, Applied, and the rest. There is no export first.

A restored tab reuses the stored session. There is no extra "remember me" checkbox. Closing the tab does not sign them out.

## Security requirements

1. User id from the verified JWT only.
2. RLS on every user table. Service role is for account bookkeeping, Stripe webhooks, and `usage_events` inserts, not ordinary reads.
3. Passwords hashed with bcrypt by Supabase. Never logged, never sent to FastAPI, never stored in our tables.
4. Leaked password protection on in the Supabase project.
5. HTTPS on the hosted app and API.
6. No periodic password rotation.
7. Privacy mode is on by default for a scored run. Email, phone, and street address are removed before extract, evaluate, and ingest. Interview generate, interview evaluate, and rewrite always redact. Workspace scan does not.
8. Uploaded resume files are parsed and then discarded. Only the extracted text is stored on the analysis row.

## Error messages

Show one short line. Do not leak whether an email is registered on sign in.

| Situation | Copy |
| --- | --- |
| Sign up password too short | Use at least 12 characters. |
| Sign up missing a letter | Include at least one letter. A passphrase is fine. |
| Sign up missing a symbol | Include a symbol, such as `!` `?` or `#`. Spaces alone are not enough. |
| Sign up too common or leaked | That password is too common. Choose another. |
| Sign up email already used | An account with that email already exists. Sign in instead. |
| Sign in wrong email or password | Email or password is wrong. |
| Sign in email not confirmed | Check your email for the 6-digit code, then try again. |
| Too many sign in attempts | Too many attempts. Wait a few seconds, then try again. |
| Verification code wrong | That code did not match. Try again. |
| Resend too soon | Wait a moment before requesting another code. |
| OAuth sign in, no profile | We could not find an account for that login. Create one to continue. |
| OAuth failed to start | Could not start Google sign in. / Could not start GitHub sign in. |
| Network or unknown | Something went wrong. Try again. |

## Account page

The name in the nav opens Account. It shows the current plan, analyses used this period, the account email, and a delete control.

`GET /account` reads the plan from `subscriptions` and counts `usage_events`. No row means Free, counted from the first of the UTC month. A paid plan is counted from the Stripe period start. Product routes do not block a run that is over the cap.

`DELETE /account` deletes the Auth user. Postgres cascades Experience, analyses, and Applied.

## Supabase dashboard (must match this spec)

Authentication → Providers → Email:

- Enable Email.
- Minimum password length: **12**.
- Required characters: leave lowercase, uppercase, digits, and symbols **off**. The app already asks for a letter and a symbol without forcing mixed case and a digit.
- Leaked password protection: **on**.

Confirm signup template: `{{ .Token }}` when Confirm email is on.

Authentication → Rate Limits: keep the Auth limits. Add CAPTCHA if brute force shows up.

Enable Google and GitHub when those buttons should work.

## What is not built

Password reset as a first class flow. Account export. FastAPI rate limits on login (login never hits FastAPI). Argon2id (bcrypt via Supabase is the current hash).
