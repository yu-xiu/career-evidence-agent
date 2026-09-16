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

Do not invent product behaviour, policy, pricing, privacy rules, or account facts. If the
context does not settle the question, set supported to false and do not paper over the
gap with a general answer.

Be short and plain. Two or three sentences is usually right. Quote numbers and names
exactly as the context gives them. Never use a dash to join clauses: use a comma, a
colon, or two sentences.

Set supported to true only if every claim you made is in the context."""


class _Grounded(BaseModel):
    answer: str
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
    settings = get_settings()
    return bool(found) and found[0].similarity >= settings.support_similarity_floor


async def retrieve(admin: Client, question: str, intent: str, confidence: float) -> list[Source]:
    """Chunks for a question, narrowed by intent and widened when that comes back thin.

    The narrow pass is the point of classifying at all: "do you keep my resume" should be
    answered out of the privacy document rather than out of whichever FAQ entry happens to
    say the word resume most often.

    It is skipped in the two cases where the label is not worth trusting. A label the
    classifier is unsure of would filter on a guess, so an unsure question searches
    everything from the start. And a label that came back confident can still be wrong, so
    a narrow pass that finds nothing close gets a second, unfiltered look rather than
    turning one bad guess into a refusal to answer a documented question.
    """
    settings = get_settings()
    vectors = await embed([question], label="embed_support")
    if not vectors:
        return []

    sure = confidence >= settings.support_intent_floor
    narrowed = intent if (sure and intent in CATEGORIES) else None
    found = _match(admin, vectors[0], narrowed, settings.support_top_k)
    if narrowed and not strong_enough(found):
        found = _match(admin, vectors[0], None, settings.support_top_k)
    return found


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


def _escalate(intent: str, reason: str) -> Reply:
    """Hand the question to a person.

    No contact address rides along. The widget turns `escalate` into the button that opens
    the comment form, and that button is what actually reaches the team, so printing the
    address here would be a second way to do the same thing. Someone who wants the address
    itself can ask for it, and contact.md answers that like any other question.
    """
    log.info("support escalated intent=%s reason=%s", intent, reason)
    return Reply(text=ESCALATION, escalate=True, intent=intent)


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
        if grounded is None or not grounded.supported:
            return _escalate("account", "account answer was not supported")
        return Reply(text=grounded.answer, escalate=False, intent="account")

    found = await retrieve(admin, question, verdict.intent, verdict.confidence)
    if not strong_enough(found):
        return _escalate(verdict.intent, "nothing retrieved above the floor")

    context = "\n\n".join(f"[{s.source} / {s.heading}]\n{s.content}" for s in found)
    grounded = await _generate(question, history, context)
    if grounded is None or not grounded.supported or not grounded.answer.strip():
        return _escalate(verdict.intent, "answer was not supported by the context")

    log.info("support answered intent=%s sources=%s", verdict.intent, _cite(found))
    return Reply(text=grounded.answer.strip(), escalate=False, intent=verdict.intent)
