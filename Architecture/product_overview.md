# Product Overview

What the app does today, in plain terms.

**One-line pitch:** Prove what you have done, instead of rewriting your resume with words you cannot back up.

---

## User Flow

```mermaid
flowchart LR
    L[Landing] --> A[Analysis]
    L --> F[Features]
    A --> W[Agent runs] --> R[Results]
    R --> EA[Evidence agent]
    R --> I[Interview]
    I --> AP[Applied]
    W -.files resume.-> M[(Experience)]
    M -.searched on request.-> EA
    M -.evidence.-> I
```

Single page app. `App.tsx` switches pages with one `page` state, synced to the URL with the History API. No React Router. The nav bar is always visible; sign in / sign up open a modal.

---

## The Main Loop: Analysis

```mermaid
flowchart TD
    U[Upload resume + paste JD] --> S1[Parse resume]
    S1 --> S2[Extract JD requirements]
    S2 --> S3[Score the resume against each one]
    S3 --> S4[Write summary, rank gaps]
    S4 --> OUT[Results page]
    S4 --> S5[File the resume into Experience]
```

The score reads the resume and nothing else, because the resume is the only document the employer will see. Experience is written at the end, after the score is fixed, so filing your history can never inflate a match. Before every run the app looks up the same resume, title, and JD. Opening that saved row is how a repeat stays the same. Running again calls the model and can score a little differently.

The results page has five tabs.

| Tab | What you see |
| --- | --- |
| Job Match | Overall score, score per category, summary and recommendation |
| Evidence Map | Each JD requirement and the line of your resume that carries it, or nothing |
| Resume Edits | The uploaded resume on a template. Suggest rewrites retouches partial bullets |
| Skill Gaps | Missing skills ranked by priority, each with an action and a showcase project idea |
| Evidence Agent | On request, what you already have for the gaps (see below) |

---

## What Makes It Different: The Evidence Agent

The agent never invents experience. When the resume does not prove a requirement, it goes looking through everything else you have done.

```mermaid
flowchart LR
    G[Unproven requirement] --> S[Search Experience]
    S --> F{Anything close?}
    F -->|Yes| P[Name it, say what it covers]
    P --> AC[a, b, c to turn it into proof]
    F -->|No| K[Call it a real gap to build]
```

This runs when you ask for it, not on every analysis. It suggests rather than interrogates: the answer is "your OKR Dashboard is the closest thing you have, and here is what would make it count", not a list of questions to answer.

---

## Core Features

**Experience**: One card per resume entry, a heading plus its bullets, exactly as the resume presents them. Filed automatically from every resume you analyse, and editable by hand. The evidence agent and Interview read from it.

**Analysis**: Resume plus job description in, evidence map and gap list out.

**Evidence Agent**: Searches Experience for what could close each gap, and says what it would take.

**Interview**: Generates technical and behavioral questions from Experience and the JD. Answer one at a time, get a score, strengths, things to improve, and a suggested answer. You can add your own questions. Each run is saved, so you can stop, come back, and reopen your questions and scores for free.

**Applied**: Track applications and each interview round: who you met, what they asked, how it went. "Plan Next" turns past questions into a prep plan for the next round.

**Auth**: Google / GitHub, or email and password with a six digit code. The name in the nav opens Account: plan, usage, email, Stripe portal, and delete.

**Account**: The signed-in profile page. Plan comes from `subscriptions`. No row means Free. Delete removes the Auth user and cascades their data.

---

## Current State

Live against the FastAPI backend in [`ARCHITECTURE.md`](../ARCHITECTURE.md): Supabase for auth and Postgres, pgvector for retrieval over Experience, and a LangGraph agent for the scored run. Checkout and portal call Stripe when `STRIPE_SECRET_KEY` is set.
