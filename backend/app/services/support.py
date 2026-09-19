"""The support assistant behind the Ask Dar Bot widget.

Three things can answer a question and the router below picks one. Most questions are
answered from the four documents under `docs/support/`, retrieved out of `support_chunks`.
Questions about this account's plan and usage are answered from the account's own rows,
because no document knows them. Anything else is handed to a person.

Two rules shape the file.

The assistant only ever reads. It cannot change a plan, cancel a subscription, or file
anything, so the worst a wrong answer can do is mislead, and the fallback below is what
keeps it from doing even that.

It answers from retrieved text or it does not answer. A support bot that guesses a refund
rule is worse than no support bot, because the guess reads exactly like the policy. Every
path that is not confident ends at `ESCALATION` and the contact address, which is why
handing over to a person is a normal outcome here rather than an error.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from pydantic import BaseModel
from supabase import Client

from ..config import get_settings
from . import entitlements
from .llm import embed, structured

log = logging.getLogger(__name__)

Category = Literal["faq", "terms", "privacy", "contact"]
CATEGORIES: tuple[Category, ...] = ("faq", "terms", "privacy", "contact")

# `human` is not in the design note's list. It is here because a person who asks for a
# person should get one on the first try, rather than being handed a paragraph of FAQ and
# having to ask again.
Intent = Literal["faq", "terms", "privacy", "contact", "account", "human", "unknown"]

ESCALATION = (
    "I could not find enough in DaResume's support documentation to answer that "
    "reliably, and I would rather hand it to a person than guess. Leave a message "
    "below and the team will pick it up."
)

SIGN_IN_FIRST = (
    "I can only read plan and usage for the account that is signed in. Sign in and ask "
    "again, or check the Account page."
)


# --------------------------------------------------------------------- chunking


@dataclass(frozen=True)
class Chunk:
    """One `##` section of a support document, as it goes into the table."""

    source: str
    category: str
    heading: str
    content: str


def split_sections(markdown: str) -> list[tuple[str, str]]:
    """Every `##` section of a support document, as (heading, body).

    Everything above the first `##` is dropped on purpose. That block is the document's
    title and a note addressed to whatever ingests it ("split on `##` headings", "do not
    invent a policy"). Those are instructions about the file, not answers, and embedding
    them puts a chunk in the table that matches every question about the file itself.
    """
    sections: list[tuple[str, list[str]]] = []
    for line in markdown.splitlines():
        if line.startswith("## "):
            sections.append((line[3:].strip(), []))
        elif sections and line.strip() != "---":
            sections[-1][1].append(line)

    out = []
    for heading, lines in sections:
        body = "\n".join(lines).strip()
        if heading and body:
            out.append((heading, body))
    return out


def chunks_for(source: str, category: str, markdown: str) -> list[Chunk]:
    """The rows one document contributes.

    The heading rides inside `content` rather than only sitting in its own column, because
    it is often the part that carries the question. "What plan am I on" is much closer to
    "What plans and limits apply?" than to the prose underneath it.
    """
    return [
        Chunk(
            source=source,
            category=category,
            heading=heading,
            content=f"{heading}\n\n{body}",
        )
        for heading, body in split_sections(markdown)
    ]


# ------------------------------------------------------------------- escalation

# Explicit asks only. Anything looser starts catching questions the documents answer well:
# "how do I contact support" belongs in contact.md, where the address actually is, so it
# is deliberately not here.
_ASKS_FOR_A_PERSON = re.compile(
    r"""
    (talk|speak|chat|connect)\s+(to|with)\s+(a\s+|an\s+|the\s+)?
        (human|person|someone|somebody|agent|rep|representative|advisor)
    | (real|live|actual)\s+(human|person|agent|support)
    | human\s+(support|agent|being\s+please)
    | (customer\s+)?(service|support)\s+(rep|representative|agent)
    | (this|that|it)\s+(did\s*not|didn'?t|does\s*not|doesn'?t)\s+(help|answer|work)
    | not\s+what\s+i\s+(asked|meant|need|needed|wanted)
    | you\s+(did\s*not|didn'?t)\s+answer
    """,
    re.IGNORECASE | re.VERBOSE,
)


def wants_a_person(question: str) -> bool:
    """Whether the question is a request to stop talking to the bot.

    Checked before any model call, so asking for a human costs nothing and cannot be
    talked out of it by a classifier having an off day.
    """
    return bool(_ASKS_FOR_A_PERSON.search(question))


# --------------------------------------------------------------------- routing


class _Verdict(BaseModel):
    intent: Intent
    confidence: float


_CLASSIFY_SYSTEM = """You sort a question for DaResume's support assistant.

DaResume scores a resume against a job description and helps close the gaps.

Pick the one place the answer lives:
- faq: how the product works, scores, uploads, Experience, interview practice, Applied,
  plan limits and what is included.
- privacy: what is collected, stored, deleted, sent to a model, or who processes it.
- terms: the contract, acceptable use, cancellation and refund rules, liability, account
  rules, ending use.
- contact: how to reach the company, the support address, who operates DaResume.
- account: facts that are true of this one signed-in account and no other. Their plan,
  their remaining usage, their renewal date, their subscription status.
- human: they are asking for a person, or saying the assistant has not helped.
- unknown: none of the above, or it is not about DaResume at all.

"What plans exist" is faq. "What plan am I on" is account. The difference is whether the
answer changes from one person to the next.

Confidence is how sure you are of the label, from 0 to 1."""


_ANSWER_SYSTEM = """You are DaResume's customer support assistant.

Answer the question using only the context below. The context is DaResume's own
documentation and, when the question is about this account, that account's own record.

Do not invent product behaviour, policy, pricing, privacy rules, or account facts.

Two judgements come back with the answer. They are different questions and a good answer
can pass one and fail the other.

settled: whether the context holds what was actually asked for. If any part of your answer
has to tell the person that the context does not give them that, it is false, in whatever
words you put it and however accurate the rest of the sentence is. Answering a nearby
question well is also false.

supported: whether every claim you did make is in the context.

Be short and plain. Two or three sentences is usually right. Quote numbers and names
exactly as the context gives them. Never use a dash to join clauses: use a comma, a
colon, or two sentences."""


class _Grounded(BaseModel):
    answer: str
    settled: bool
    supported: bool


# ------------------------------------------------------------------- retrieval


@dataclass(frozen=True)
class Source:
    """A retrieved chunk, with enough on it to cite and to score."""

    heading: str
    source: str
    category: str
    content: str
    similarity: float


def _sources(rows: list[dict]) -> list[Source]:
    return [
        Source(
            heading=row.get("heading", ""),
            source=row.get("source", ""),
            category=row.get("category", ""),
            content=row.get("content", ""),
            similarity=float(row.get("similarity") or 0.0),
        )
        for row in rows
    ]


def _match(admin: Client, vector: list[float], category: str | None, limit: int) -> list[Source]:
    """Nearest chunks, or none when the knowledge base cannot be read.

    Swallowed on purpose. A migration that has not been run, or a table with nothing in it
    yet, both mean the same thing to the person asking: this question cannot be answered
    from documentation. That already has an answer here, and it is the handover. Raising
    would turn a deployment that is merely incomplete into a 500 in the widget, which tells
    them less and tells us nothing the log line below does not.
    """
    try:
        result = admin.rpc(
            "match_support_chunks",
            {"p_embedding": vector, "p_category": category, "p_limit": limit},
        ).execute()
    except Exception:
        log.exception("support retrieval failed, category=%s", category)
        return []
    return _sources(result.data or [])


def strong_enough(found: list[Source]) -> bool:
    """Whether anything retrieved is close enough to answer from at all.

    The closest chunk by raw similarity, not the first row. The rows are ranked by a
    boosted score, so a preferred chunk can sit above a closer one, and reading position
    zero would then judge the set by something other than its best match.

    This is a guard against a question no document touches. It is not the refusal
    decision: see `support_similarity_floor` for why similarity cannot make that call.
    """
    settings = get_settings()
    return any(source.similarity >= settings.support_similarity_floor for source in found)


def _rank(
    narrow: list[Source], wide: list[Source], category: str, boost: float, limit: int
) -> list[Source]:
    """One list out of both passes, with the classified category preferred.

    The label is a preference here, not a filter. It used to be a filter, and a wrong label
    was then fatal: the narrow pass ran alone, the unfiltered pass only replaced it when the
    narrow one came back thin, and replacing meant a correct chunk at 0.30 lost its place to
    a livelier wrong one at 0.46. Ranking both together costs a wrong label a few positions
    instead of every chunk in the right file.
    """
    ranked: dict[tuple[str, str], tuple[float, Source]] = {}
    for source in (*narrow, *wide):
        key = (source.source, source.heading)
        if key in ranked:
            continue
        score = source.similarity + (boost if source.category == category else 0.0)
        ranked[key] = (score, source)
    ordered = sorted(ranked.values(), key=lambda pair: -pair[0])
    return [source for _, source in ordered][:limit]


async def retrieve(admin: Client, question: str, intent: str, confidence: float) -> list[Source]:
    """Chunks for a question, with the classified category preferred rather than enforced.

    Both passes always run: one unfiltered, and one inside the classified category when
    that label is worth trusting. They are then ranked together. The category pass is the
    point of classifying at all, because "do you keep my resume" should be answered out of
    the privacy document rather than out of whichever FAQ entry says the word resume most
    often. Keeping the unfiltered pass alongside it is what stops a wrong label from hiding
    the answer, which matters because the classifier is confidently wrong often enough to
    measure: a labelled privacy set put it at 18%, at a median confidence of 0.98.

    A label the classifier is unsure of is not used to prefer anything, and an intent that
    is not one of the document categories has nothing to prefer, so both answer from the
    unfiltered pass alone.
    """
    settings = get_settings()
    vectors = await embed([question], label="embed_support")
    if not vectors:
        return []

    sure = confidence >= settings.support_intent_floor
    category = intent if (sure and intent in CATEGORIES) else None
    wide = _match(admin, vectors[0], None, settings.support_top_k)
    if category is None:
        return wide

    narrow = _match(admin, vectors[0], category, settings.support_top_k)
    return _rank(narrow, wide, category, settings.support_category_boost, settings.support_top_k)


# ---------------------------------------------------------------------- account


def account_facts(db: Client, user_id: str) -> str:
    """This account's plan and what it has spent, as text the model can quote.

    The same numbers the Account page shows, read through the caller's own client so RLS
    is still the thing deciding whose rows these are. Assembled here rather than phrased
    here, so a question about renewal dates and a question about analyses left both go
    through the one grounded-answer path instead of growing a formatter each.
    """
    plan = entitlements.plan_for(db, user_id)
    period: datetime = plan.period_start
    lines = [
        f"Plan: {plan.name}",
        f"Plan id: {plan.id}",
        f"Current usage period started: {period.strftime('%d %B %Y')}",
        "Caps are per month. Reopening saved work is free and is not counted.",
    ]
    for kind in entitlements.METERED_KINDS:
        quota = entitlements.Quota(
            plan=plan,
            used=entitlements.count(db, user_id, kind, period),
            limit=plan.limit_for(kind),
        )
        cap = "no cap on this plan" if quota.limit is None else str(quota.limit)
        left = "nothing is stopping the next one" if quota.left is None else f"{quota.left} left"
        lines.append(
            f"{entitlements.action_name(kind, 2)}: used {quota.used} of {cap}, {left}"
        )
    return "\n".join(lines)


# ------------------------------------------------------------------ the answer


@dataclass(frozen=True)
class Reply:
    text: str
    escalate: bool
    intent: str


def _history_block(history: list[tuple[str, str]]) -> str:
    settings = get_settings()
    recent = history[-settings.support_max_history :]
    if not recent:
        return ""
    turns = "\n".join(f"{who}: {text}" for who, text in recent)
    return f"Earlier in this conversation:\n{turns}\n\n"


async def _classify(question: str, history: list[tuple[str, str]]) -> _Verdict:
    settings = get_settings()
    try:
        verdict = await structured(
            _CLASSIFY_SYSTEM,
            f"{_history_block(history)}Question:\n{question}",
            _Verdict,
            model=settings.support_model or None,
            label="support_intent",
        )
    except Exception:
        # A classifier that fails is not a reason to refuse the question. Searching every
        # document is exactly what an unlabelled question gets anyway.
        log.exception("support intent classification failed")
        return _Verdict(intent="unknown", confidence=0.0)
    return _Verdict(intent=verdict.intent, confidence=min(1.0, max(0.0, verdict.confidence)))


async def _generate(
    question: str, history: list[tuple[str, str]], context: str
) -> _Grounded | None:
    settings = get_settings()
    try:
        return await structured(
            _ANSWER_SYSTEM,
            f"{_history_block(history)}Context:\n{context}\n\nQuestion:\n{question}",
            _Grounded,
            model=settings.support_model or None,
            label="support_answer",
        )
    except Exception:
        log.exception("support answer generation failed")
        return None


def _worth_sending(grounded: _Grounded) -> bool:
    """Whether an answer is good enough to show instead of handing the question over.

    Two conditions, and they are kept apart because they fail for different reasons and only
    one of them carries refusal. `supported` asks whether the answer invented anything.
    `settled` asks whether the context held what was asked for at all.

    They were one flag until a labelled privacy run measured it. Of five questions written to
    have no answer in the documents, three came back with an honest "the documentation does
    not specify", marked supported, and correctly so, because every claim in that sentence
    really was in the context. One flag could not tell a good answer from a polite dead end,
    and the person who needed a human was shown the dead end.
    """
    return grounded.settled and grounded.supported and bool(grounded.answer.strip())


def _why_withheld(grounded: _Grounded) -> str:
    if not grounded.settled:
        return "the context did not settle the question"
    if not grounded.supported:
        return "answer was not supported by the context"
    return "the answer came back empty"


def _escalate(intent: str, reason: str) -> Reply:
    """Hand the question to a person.

    No contact address rides along. The widget turns `escalate` into the button that opens
    the comment form, and that button is what actually reaches the team, so printing the
    address here would be a second way to do the same thing. Someone who wants the address
    itself can ask for it, and contact.md answers that like any other question.
    """
    log.info("support escalated intent=%s reason=%s", intent, reason)
    return Reply(text=ESCALATION, escalate=True, intent=intent)


def context_for(found: list[Source]) -> str:
    """The retrieved chunks as the one block the answer call reads.

    Pulled out of `ask` and named rather than left inline, because the eval runner has to
    build the same block to measure the `supported` flag. A second copy of this line in the
    runner would mean the eval was scoring a prompt the product does not send.
    """
    return "\n\n".join(f"[{s.source} / {s.heading}]\n{s.content}" for s in found)


def _cite(found: list[Source]) -> str:
    """What the answer was built from, for the log.

    The sources are not sent to the browser. Knowing which sections an answer leaned on is
    how the thresholds eventually get tuned, and that is work done against the log rather
    than in front of the person asking, who wanted an answer and not a bibliography.
    """
    return ", ".join(f"{s.source}/{s.heading}@{s.similarity:.2f}" for s in found)


async def ask(
    admin: Client,
    db: Client | None,
    user_id: str | None,
    question: str,
    history: list[tuple[str, str]],
) -> Reply:
    """Answer one support question, or hand it over.

    `admin` reads the shared documentation, which no browser is allowed to read directly.
    `db` is the caller's own client and is the only thing that touches their rows.
    """
    if wants_a_person(question):
        return _escalate("human", "asked for a person")

    verdict = await _classify(question, history)
    if verdict.intent == "human":
        return _escalate("human", "classified as a request for a person")

    if verdict.intent == "account":
        if db is None or user_id is None:
            return Reply(text=SIGN_IN_FIRST, escalate=False, intent="account")
        context = account_facts(db, user_id)
        grounded = await _generate(question, history, context)
        if grounded is None or not _worth_sending(grounded):
            return _escalate("account", "account answer was not supported")
        return Reply(text=grounded.answer, escalate=False, intent="account")

    found = await retrieve(admin, question, verdict.intent, verdict.confidence)
    if not strong_enough(found):
        return _escalate(verdict.intent, "nothing retrieved above the floor")

    context = context_for(found)
    grounded = await _generate(question, history, context)
    if grounded is None:
        return _escalate(verdict.intent, "the answer call failed")
    if not _worth_sending(grounded):
        return _escalate(verdict.intent, _why_withheld(grounded))

    log.info("support answered intent=%s sources=%s", verdict.intent, _cite(found))
    return Reply(text=grounded.answer.strip(), escalate=False, intent=verdict.intent)
