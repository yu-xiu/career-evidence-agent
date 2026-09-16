# Support assistant spec

Ask Dar Bot. A floating widget on every page that answers product and policy questions out
of DaResume's own documentation, and hands anything else to a person.

The design note this was built from is [`../daresume_customer_support_assistant_design.md`](../daresume_customer_support_assistant_design.md).
Sections 1 to 8 of it are built. Section 10 and 11, the labelled evaluation set and its
metrics, are not, which is why every threshold below is called a first guess.

Everything here is also drawn in [`support-diagrams.md`](./support-diagrams.md): the request
sequence, the routing tree, the ingestion pipeline, and the widget's states.

## What it is allowed to say

The assistant only reads. It cannot change a plan, cancel a subscription, or file anything,
so the worst a wrong answer can do is mislead.

It answers from retrieved text or it does not answer. A support bot that guesses a refund
rule is worse than no support bot, because the guess reads exactly like the policy. Every
path that is not confident ends at the comment form, which is why
handing over to a person is a normal outcome here rather than an error state.

## The knowledge base

Four Markdown files, the four the design note names:

| File | Category | Holds |
| --- | --- | --- |
| `docs/support/faq.md` | `faq` | How the product works, plan limits, uploads, scores |
| `docs/support/legal/terms.md` | `terms` | The contract, acceptable use, cancellation |
| `docs/support/legal/privacy.md` | `privacy` | Collection, processors, privacy mode, retention |
| `docs/support/legal/contact.md` | `contact` | The support address and who operates DaResume |

Split on `##` headings, one section per chunk, currently 54 chunks and the longest under a
thousand characters. Fixed-size chunking is deliberately not used here: these documents were
written as one question or one clause per section, so the headings already are the boundary,
and cutting at 900 characters instead would split a policy clause down the middle.

Everything above the first `##` is dropped. That block is the title and a note addressed to
whatever ingests the file ("split on `##` headings", "do not invent a policy that is not
written here"). Those are instructions about the file, not answers, and embedding them puts
a chunk in the table that matches every question about the file itself.

The heading is repeated inside the embedded text rather than only sitting in its own column.
It is often the part that carries the question: "what plan am I on" is much closer to "What
plans and limits apply?" than to the prose underneath it.

Ingestion is `backend/scripts/ingest_support.py`, run by hand after editing anything under
`docs/support/`, the same way a migration is run by hand. Not done at startup: the API
deploys from `backend/` and has no business reading the repository's docs tree at runtime,
and re-embedding four files on every boot would pay for the same vectors over and over.

Rows go in ten at a time. A row carries 1536 floats, about 22 KB of JSON, so the whole set
in one request is over a megabyte on a single reused HTTP/2 stream, and the first run died
mid-body with an SSL bad record mac rather than with anything the database had an opinion
about. A batch that fails in transit is retried, which is safe because the table was emptied
first, and worth doing because the embeddings have already been paid for by then.

A knowledge base that cannot be read hands the question over rather than raising. A
migration that has not been run, a table with nothing in it, and a question no document
covers all mean the same thing to the person asking, and that already has an answer here.
The log line is where a half-finished deployment shows up, not the widget.

## The route

`POST /support/ask`, behind sign-in. See [`../api/contracts.md`](../api/contracts.md).

Signed in, unlike `POST /feedback`, for two reasons. The assistant can read the caller's own
plan and usage, which is only meaningful for a caller we can identify. And a model call on a
public route is a bill anyone can run up. A signed-out visitor gets the comment form.

Nothing is stored. The question, the retrieved text, and the answer live for the length of
the request. The conversation is held in the browser tab and sent back with the next
question, so closing the tab is what ends it, and there is no table of what people asked.

40 questions an hour per account. Keyed on the user id rather than the address, because one
office behind one address should not be one bucket.

## How a question is routed

```text
question
  -> asked for a person?          yes -> hand over
  -> classify intent
  -> intent is human?             yes -> hand over
  -> intent is account?           yes -> read this account's plan, answer from it
  -> retrieve, narrow then wide
  -> nothing close?               yes -> hand over
  -> answer, and check it is supported
  -> not supported?               yes -> hand over
  -> answer
```

**Asking for a person** is checked with a regex before any model call, so it costs nothing
and cannot be talked out of it by a classifier having an off day. The list is explicit asks
only ("talk to a human", "that didn't help"). "How do I contact support" is deliberately not
on it: contact.md holds the address, and quoting it is a better answer than a handover.

**Intent** is one structured call returning a label and a confidence. Labels are the four
categories plus `account`, `human`, and `unknown`. The line that matters is that "what plans
exist" is `faq` and "what plan am I on" is `account`: the difference is whether the answer
changes from one person to the next. A classifier that raises is treated as `unknown` rather
than as a failure, because searching every document is what an unlabelled question gets.

**Retrieval** narrows on the label, then widens. The narrow pass is the point of classifying
at all: "do you keep my resume" should be answered out of the privacy document rather than
out of whichever FAQ entry says the word resume most often. It is skipped in the two cases
where the label is not worth trusting. Below `SUPPORT_INTENT_FLOOR` the label is a guess, so
the question searches everything from the start. Above it the label can still be wrong, so a
narrow pass that finds nothing above `SUPPORT_SIMILARITY_FLOOR` gets a second, unfiltered
look rather than turning one bad guess into a refusal to answer a documented question.

**Account questions** do not touch the documents. `entitlements.plan_for` and
`entitlements.count` build the same numbers the Account page shows, as a block of text, and
that block is the context for the ordinary grounded answer. Assembled rather than phrased,
so "how many analyses do I have left" and "when does my period reset" both go through one
path instead of growing a formatter each. Read through the caller's own client, so RLS is
still the thing deciding whose rows these are.

**The answer** is one structured call returning the text and a `supported` flag. The design
note makes the support check a second call; it is folded into the first here to save a round
trip on every question. A false `supported`, an empty answer, or a call that raises all end
at the handover.

## Thresholds

| Setting | Default | What it decides |
| --- | --- | --- |
| `SUPPORT_TOP_K` | 4 | Chunks retrieved per pass |
| `SUPPORT_SIMILARITY_FLOOR` | 0.35 | Below this the assistant will not answer from a chunk |
| `SUPPORT_INTENT_FLOOR` | 0.5 | Below this the label does not filter retrieval |
| `SUPPORT_MAX_HISTORY` | 6 | Turns carried into the next question |
| `SUPPORT_MAX_PER_HOUR` | 40 | Questions one account may ask in an hour |
| `SUPPORT_MODEL` | empty | Falls back to `CHAT_MODEL` |

The design note suggests a similarity floor of 0.65. That is too high for
`text-embedding-3-small`, where a question a document really covers usually lands between
0.4 and 0.6 and an unrelated one lands below 0.25, so 0.65 would refuse almost everything.
0.35 is a first guess in the gap between those two bands, not a tuned number. Tune it against
a labelled set before trusting it, which is the part of the design note still to build.

## The widget

`frontend/src/components/SupportWidget.tsx`, fixed bottom right on every page, with a small
`ASK DAR BOT` label above the circle.

Signed in it opens the chat. Signed out it opens the comment form with a line saying what
signing in would get. `CommentForm` is the old feedback widget's body, lifted out so both
halves can use it.

The handover is one button, and it is the same button in both places it appears. Under a
reply the assistant declined to give, it says "Leave a message for support". Under a reply it
did give, a quieter link says "Not what you needed? Leave a message." Both switch the panel
to the comment form and carry the last question into the box, so a person who has already
typed it does not type it again. The form still posts to `POST /feedback` and still emails
through Resend, so a handover ends in the same inbox the comment box always did.

The answer carries no sources. An early version printed `file / heading` under each reply,
and it read as a bibliography stapled to a two-sentence answer: the person asked what the
refund rule is, not which file it lives in. Which sections an answer leaned on is still
worth knowing, because it is how the thresholds eventually get tuned, so it goes to the log
line instead, with the similarity score attached.

The handover carries no address either. The button is what reaches the team, and printing
the support email beside it would be a second way to do the same thing. Someone who wants
the address can ask for it, and `contact.md` answers that like any other question.

## What is not built

The labelled evaluation set and its metrics: intent accuracy, retrieval hit@k, fallback
precision and recall, groundedness. Until those exist the thresholds above are guesses that
happen to behave, and the honest way to describe the assistant is that it declines often
rather than that it declines correctly.

No feedback is collected on an answer, so there is nothing to tune against yet either.
