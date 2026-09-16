# Support assistant diagrams

Ask Dar Bot, drawn. The prose version, with the reasoning behind each decision, is
[`support-spec.md`](./support-spec.md). This file is the same system in pictures, for
reading before the code rather than instead of it.

Mermaid rather than the ASCII boxes used in [`../ARCHITECTURE.md`](../ARCHITECTURE.md).
GitHub renders it, a sequence diagram with branches is unreadable hand drawn, and a diagram
that is painful to edit is a diagram that goes stale.

## 1. Components and the trust boundary

What owns what, and which database client touches which table.

```mermaid
flowchart LR
    subgraph browser["Browser"]
        W["SupportWidget.tsx"]
        C["CommentForm.tsx"]
    end

    subgraph api["FastAPI"]
        RS["routers/support.py"]
        RF["routers/feedback.py"]
        LIM["ratelimit.Limiter"]
        SS["services/support.py"]
        EN["services/entitlements.py"]
        LLM["services/llm.py"]
    end

    subgraph pg["Supabase Postgres"]
        SC[("support_chunks")]
        SUB[("subscriptions")]
        UE[("usage_events")]
    end

    OAI["OpenAI"]
    RES["Resend"]

    W -->|"POST /support/ask<br/>Bearer JWT"| RS
    C -->|"POST /feedback<br/>public"| RF
    W -.->|"hand over"| C

    RS --> LIM
    RF --> LIM
    RS --> SS
    SS --> LLM
    LLM --> OAI
    SS -->|"service role<br/>bypasses RLS"| SC
    SS --> EN
    EN -->|"caller's JWT<br/>under RLS"| SUB
    EN -->|"caller's JWT<br/>under RLS"| UE
    RF --> RES
```

The thing to notice is the two arrows into Postgres. `support_chunks` is the same text for
everybody and no browser is allowed to read it, so it is reached with the service role.
Anything about this person goes through a client carrying their own token, so RLS is still
what decides whose rows those are. One request uses both, and mixing them up is the bug this
split exists to prevent.

`ratelimit.Limiter` appears twice because each route holds its own instance. The comment box
keys on the caller's address, since it needs no account. The assistant keys on the user id,
since it is already behind a verified token.

## 2. Answering a question

The whole request, with the three branches it can take. `opt` is a step that may not happen,
`alt` is a fork.

```mermaid
sequenceDiagram
    autonumber
    actor P as Person
    participant W as SupportWidget
    participant R as POST /support/ask
    participant S as services/support
    participant O as OpenAI
    participant D as Postgres

    P->>W: types a question
    W->>R: question + history + page, Bearer JWT
    R->>R: verify JWT, strip question
    R->>R: Limiter.check(user.id)

    alt over 40 in the last hour
        R-->>W: 429
    end

    R->>S: ask(service client, user client, question)

    alt regex says they asked for a person
        S-->>R: ESCALATION, escalate=true
    else
        S->>O: classify intent (structured)
        O-->>S: intent + confidence

        alt intent = account
            S->>D: subscriptions (caller's JWT)
            S->>D: usage_events x6 kinds (caller's JWT)
            D-->>S: plan, caps, counts
            S->>O: answer from those facts
            O-->>S: answer + supported
        else intent = a document category
            S->>O: embed the question
            O-->>S: 1536 floats
            S->>D: match_support_chunks(vector, category)
            D-->>S: top 4 + similarity

            opt top similarity below the floor
                S->>D: match_support_chunks(vector, null)
                D-->>S: top 4 across every document
            end

            alt still below the floor
                S-->>R: ESCALATION, escalate=true
            else
                S->>O: answer from the retrieved text
                O-->>S: answer + supported
            end
        end

        opt supported = false
            S-->>R: ESCALATION, escalate=true
        end
    end

    S->>S: log the outcome<br/>answered: intent + sources + scores<br/>escalated: intent + why
    S-->>R: Reply
    R-->>W: answer, escalate, intent
    W->>P: reply, plus the handover button when escalate
```

Three things the drawing makes obvious.

The account branch never touches `support_chunks`, and the document branch never touches the
person's rows. That is why a question about a plan came back 200 while every other question
was 500 on the day the migration had not been run.

The second `match_support_chunks` call has no category. That is the recovery from a label the
classifier got wrong, and it is the only reason a wrong label is not fatal.

Every arrow to OpenAI is a cost. There are two on the cheapest path (classify, then answer)
and three when retrieval is involved (classify, embed, answer). That count is why the route
is behind sign-in and behind a limiter.

## 3. End-to-End workflow

Same shape as the design note's section 9, drawn for what the code actually does.

```mermaid
flowchart TD
    Q["user question"] --> REG{"asked for a person?"}
    REG -->|yes| HUM["human support"]
    REG -->|no| CLS["classify_intent()"]

    CLS --> ISH{"intent = human?"}
    ISH -->|yes| HUM
    ISH -->|no| ACC{"Is it account-specific?"}

    ACC -->|yes| TOOL["account_facts()"]
    TOOL --> GEN["generate_grounded_answer()"]

    ACC -->|no| SURE{"intent confidence<br/>high enough?"}
    SURE -->|yes| NARROW["retrieve_by_intent()"]
    SURE -->|no| WIDE["global_retrieval()"]

    NARROW --> QC{"retrieval quality check"}
    QC -->|good| GEN
    QC -->|poor| WIDE

    WIDE --> QC2{"still poor?"}
    QC2 -->|yes| HUM
    QC2 -->|no| GEN

    GEN --> SUP{"supported?"}
    SUP -->|yes| ANS["return answer"]
    SUP -->|no| HUM
```

What changed from the design screenshot:

| Design screenshot | Now |
| --- | --- |
| Starts at `classify_intent()` | Regex first, so "talk to a person" costs nothing |
| Account path is `call_tool()` then `return result` | `account_facts()` still goes through `generate_grounded_answer()` and `supported?` |
| Non-account always `retrieve_by_intent()` | Low confidence skips the category filter and goes straight to `global_retrieval()` |
| `global_retrieval()` only drew the failure | A good second search joins the same generate path |
| After an answer: `does this require human action?` | Removed. An answer is an answer. The widget's quiet link is how someone still leaves a message |

Every path that is not confident arrives at `human support`. That is an ordinary outcome, not an error.

The two diamonds that read a setting, and the rest of the dials:

| Setting | Default | Moves |
| --- | --- | --- |
| `SUPPORT_INTENT_FLOOR` | 0.5 | Whether an unsure label is allowed to filter retrieval |
| `SUPPORT_SIMILARITY_FLOOR` | 0.35 | How close a chunk must be before the assistant will answer at all |
| `SUPPORT_TOP_K` | 4 | Chunks handed to the answer call |
| `SUPPORT_MAX_HISTORY` | 6 | Turns carried into the next question |
| `SUPPORT_MAX_PER_HOUR` | 40 | Questions one account may ask in an hour |

The floors are guesses that have not been measured yet. Tune them against the labelled set
in section 10 of the design note before trusting either number.

## 4. The handover

What happens after the green button, and why it ends somewhere the assistant does not.

```mermaid
sequenceDiagram
    autonumber
    actor P as Person
    participant W as SupportWidget
    participant C as CommentForm
    participant F as POST /feedback
    participant RS as Resend
    actor T as Support inbox

    Note over W: escalate=true, or the person<br/>clicks the quiet link under a reply
    P->>W: clicks Leave a message
    W->>C: switch view, carry the last question
    P->>C: edits the note, optional reply email
    C->>F: message + replyEmail + page (no auth)
    F->>F: Limiter.check(client address)

    alt RESEND_API_KEY missing
        F-->>C: 503, use the Contact page
    else over 5 an hour from this address
        F-->>C: 429
    else
        F->>RS: send mail
        RS->>T: the note
        F-->>C: status sent
    end
```

The handover deliberately leaves the assistant's world. It is a different route, a different
limiter, a different key, and it needs no account, which is what lets a signed-out visitor
use the same form. No support address is printed next to the button: the button is what
reaches the team, and printing the address too would be a second way to do one thing.

## 5. Building the knowledge base

Offline, run by hand, and on its own clock. Nothing here happens during a request.

```mermaid
flowchart LR
    subgraph repo["docs/support/"]
        F1["faq.md"]
        F2["legal/terms.md"]
        F3["legal/privacy.md"]
        F4["legal/contact.md"]
    end

    F1 & F2 & F3 & F4 --> SPLIT["split_sections()<br/>cut on ## headings<br/>drop the ingester note<br/>drop --- rules"]
    SPLIT --> CH["chunks_for()<br/>heading repeated<br/>inside the text"]
    CH --> EMB["embed()<br/>64 per request"]
    EMB --> OAI["OpenAI<br/>text-embedding-3-small"]
    OAI --> ROWS["one row per ## section<br/>1536 floats each"]
    ROWS --> DEL["delete every row"]
    DEL --> INS["insert 10 at a time<br/>3 retries per batch"]
    INS --> TBL[("support_chunks<br/>hnsw cosine index")]
```

Run by hand, like a migration, and not at startup. The API deploys from `backend/` and has no
business reading the repository's docs tree at runtime, and re-embedding four files on every
boot pays for the same vectors over and over.

Delete then insert, rather than upsert on a heading. A renamed heading under an upsert leaves
the old row behind, answering out of a version of the document that no longer exists.

Ten rows a batch because a row is about 22 KB of JSON, so the whole set in one request is over
a megabyte on a single reused HTTP/2 stream. The first run died mid upload on exactly that.

## 6. The widget

Three states, and the doors between them.

```mermaid
stateDiagram-v2
    [*] --> Closed

    Closed --> Chat: click the circle<br/>signed in
    Closed --> Comment: click the circle<br/>signed out

    Chat --> Comment: escalate button<br/>or the quiet link
    Comment --> Chat: Back to Dar Bot<br/>signed in only

    Chat --> Closed: Escape, X, or the circle
    Comment --> Closed: Escape, X, Close after sending

    note right of Chat
        turns live in component state
        nothing is stored on the server
        closing the tab ends the conversation
    end note

    note right of Comment
        signed out also shows a line
        about what signing in would get
    end note
```

Closing resets the view to chat but keeps nothing else. There is no session to resume,
because the conversation was only ever in the tab.

## 7. Where the rows live

`support_chunks` next to the two tables the account branch reads.

```mermaid
erDiagram
    users ||--o| subscriptions : "has one"
    users ||--o{ usage_events : "records"

    users {
        uuid id PK
        text email
    }
    subscriptions {
        uuid user_id PK
        text plan_id
        text plan_status
        timestamptz current_period_start
    }
    usage_events {
        uuid id PK
        uuid user_id FK
        text kind
        timestamptz created_at
    }
    support_chunks {
        uuid id PK
        text source
        text category
        text heading
        text content
        vector embedding
    }
```

`support_chunks` joins to nothing, which is the point. The other two are scoped to a person
and read under RLS. This one is the same text for everybody, so a `user_id` column would be a
lie and an RLS policy would have nothing to match on. It runs with RLS enabled and no policy
at all, which denies every role and leaves the service role, which bypasses it.
