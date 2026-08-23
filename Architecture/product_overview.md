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
    R --> FU[Follow-ups]
    FU --> R
    R --> I[Interview]
    I --> AP[Applied]
    M[(Career Memory)] -.evidence.-> A
    M -.evidence.-> I
```

Single page app. `App.tsx` switches pages with one `page` state, no router. The nav bar is always visible; sign in / sign up open a modal.

---

## The Main Loop: Analysis

```mermaid
flowchart TD
    U[Upload resume + paste JD] --> S1[Parse resume]
    S1 --> S2[Extract JD requirements]
    S2 --> S3[Search Career Memory]
    S3 --> S4[Match evidence to each requirement]
    S4 --> S5[Score and rank gaps]
    S5 --> OUT[Results page]
```

The results page has four tabs.

| Tab | What you see |
| --- | --- |
| Job Match | Overall score, score per category, summary and recommendation |
| Evidence Map | Each JD requirement vs. your resume evidence and your Memory evidence, plus the best project to talk about |
| Skill Gaps | Missing skills ranked by priority, each with an action and a showcase project idea |
| Follow-ups | The agent asks you about weak items (see below) |

---

## What Makes It Different: Evidence Follow-ups

The agent never invents experience. When a requirement is only partly covered, or not covered at all, it asks you.

```mermaid
flowchart LR
    G[Weak requirement] --> Q{Have you done this?}
    Q -->|No| K[Keep as a real gap]
    Q -->|Yes, with details| UP[Upgrade the match]
    Q -->|Yes, no details| MID[Partial]
    UP --> SC[Score goes up]
    K --> SC2[Score goes down]
```

Status moves along `gap -> partial -> match`. The overall score follows. Confirmed answers are saved so they can be reused later.

---

## Core Features

**Career Memory**: Projects, Experience, and Skills. This is the evidence store that Analysis and Interview read from.

**Analysis**: Resume plus job description in, evidence map and gap list out.

**Follow-ups**: Human in the loop. You confirm or deny; the agent updates the match.

**Interview**: Generates technical and behavioral questions from your Memory and the JD. Answer one at a time, get a score, strengths, things to improve, and a suggested answer. You can add your own questions.

**Applied**: Track applications and each interview round: who you met, what they asked, how it went. "Plan Next" turns past questions into a prep plan for the next round.

**Auth**: Google / GitHub, or email and password with a six digit code.

---

## Current State

Everything runs in the browser. `lib/analysis.ts`, `lib/interview.ts`, `lib/applied.ts`, and `lib/auth.ts` are local mocks, and data lives in `localStorage`.

Real requirement extraction, retrieval over Memory, confidence scores, and writing verified evidence back need the backend described in [`backend_design.md`](./backend_design.md).
