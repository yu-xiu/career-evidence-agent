# Agents

This file is for people and coding agents working in this repo.

## What the product is

DaResume scores a resume against a job description using only the resume text. It never invents experience. Experience stores what the person has done. The evidence agent and interview tools search Experience on request.

## Layout

- `frontend/` is React, Vite, and Tailwind.
- `backend/` is FastAPI, LangGraph, and Supabase.
- `backend/migrations/` is the source of truth for the database.
- `Architecture/` has longer design notes. Prefer this file and `docs/` for a short current picture.
- `docs/` has API, schema, and feature specs written in short English. Feature specs live in `docs/features/` and end in `-spec.md`. Hosted services are listed in `docs/services.md`. Support ingest is `docs/support/` (`faq.md` plus `legal/`), which the Ask Dar Bot assistant answers from. Editing anything there means re-running `backend/scripts/ingest_support.py`.

## Rules that matter

The full list is **Constraints you must not break** in `ARCHITECTURE.md`. Also read tech stack, system design, database design, and UI conventions in that file.

Do not use an em dash, an en dash, or a hyphen as punctuation in user facing text, comments, commits, or docs. Hyphens inside words are fine (`sign-in`, `follow-up`, `top-k`).

Do not invent resume facts, metrics, or employers in prompts or rewrite output.

Scoring is resume only. Do not fold Experience into the match score.

User id comes from the verified JWT, never from the request body.

Do not commit unless the user asks. Do not put secrets in git.

## Backend habits

API field names are camelCase so they match the frontend types.

Protected routes take `Depends(get_current_user)` and `Depends(user_client)`. Queries then run as the caller, and RLS filters the rows. Service role is for `/account` bookkeeping, Stripe webhook writes, and `usage_events` inserts.

New tables need RLS and a grant for `authenticated`. See `0002` and `0007`.

On demand analysis work (rewrites, workspace scan) stays out of the main graph. Persist the result on the analysis row so a later open does not rebill.

## Frontend habits

Pages live under `frontend/src/pages/`. Shared chrome is `PageShell` and `Nav`.

Keep copy short and plain. Match existing card and type styles instead of adding a new look.

If you change UI, check the other pages that share the same state.

## Database changes

Add a new numbered SQL file in `backend/migrations/`. Do not rewrite old migrations. Say in chat that the user must run it in the Supabase SQL editor.
