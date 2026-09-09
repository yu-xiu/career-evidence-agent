import re
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from supabase import Client

from ..agent import prompts
from ..auth import CurrentUser, get_current_user
from ..db import user_client
from ..schemas import (
    InterviewEvaluateRequest,
    InterviewFeedback,
    InterviewGenerateRequest,
    InterviewQuestion,
    InterviewSessionIn,
    InterviewSessionOut,
    InterviewSessionSummary,
    InterviewTopicsRequest,
)
from ..services import entitlements
from ..services import memory as memory_service
from ..services.llm import structured
from ..services.redaction import redact

router = APIRouter(prefix="/interview", tags=["interview"])


class _Generated(BaseModel):
    prompt: str
    kind: str
    tag: str
    topic: str
    followup: str
    memoryAnchors: list[str]


class _GeneratedList(BaseModel):
    questions: list[_Generated]


class _Topics(BaseModel):
    topics: list[str]


def _settle_topic(raw: str, known: list[str]) -> str:
    """One theme, in the spelling the bank already uses.

    The model is asked to reuse a topic it was handed, and mostly does, but it comes back
    lowercased or pluralised often enough to matter. Two spellings of one theme are two
    groups in the bank, which is the thing grouping exists to avoid. Words that already
    carry a capital are left alone, so "SQL Tuning" does not come out as "Sql Tuning".
    """
    cleaned = " ".join(raw.split()).strip(" .,:;-")
    if not cleaned:
        return "Unsorted"
    for seen in known:
        if seen.lower().rstrip("s") == cleaned.lower().rstrip("s"):
            return seen
    return " ".join(w if any(c.isupper() for c in w) else w.capitalize() for w in cleaned.split())


# The scaffolding an interview question is wrapped in. Two questions about the same thing
# rarely share this framing, and two questions about different things often do, so leaving
# it in is what makes plain word overlap miss the duplicates it is there to catch.
_FRAMING = {
    "a", "an", "and", "about", "are", "as", "at", "be", "can", "describe", "did", "do",
    "example", "explain", "for", "from", "give", "had", "has", "have", "how", "in", "is",
    "it", "me", "of", "on", "or", "situation", "story", "tell", "that", "the", "their",
    "them", "then", "there", "this", "through", "time", "to", "us", "walk", "was", "we",
    "were", "what", "when", "where", "which", "who", "why", "will", "with", "would",
    "you", "your",
}


def _words(prompt: str) -> set[str]:
    """The subject of a question: framing removed, simple plurals folded together."""
    found = re.findall(r"[a-z0-9]+", prompt.lower())
    return {w[:-1] if len(w) > 4 and w.endswith("s") else w for w in found} - _FRAMING


def _is_repeat(prompt: str, seen: list[set[str]]) -> bool:
    """Near duplicate check, not an exact one.

    Asking for four more questions and getting "Tell me about a conflict with a
    stakeholder" back next to "Describe a conflict you had with a stakeholder" is the
    failure this guards. Nothing but the framing differs, so string equality never sees it.
    """
    words = _words(prompt)
    if not words:
        return True
    return any(len(words & other) / len(words | other) >= 0.6 for other in seen if other)


@router.post("/generate", response_model=list[InterviewQuestion])
async def generate(
    payload: InterviewGenerateRequest,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> list[InterviewQuestion]:
    async with entitlements.one_at_a_time(user.id, "interview_set"):
        # First, because the Experience search below is already an embedding call.
        entitlements.require(db, user.id, "interview_set")

        chunks = await memory_service.search(db, user.id, payload.jdText, limit=10)
        memory_text = "\n".join(f"- {c['content']}" for c in chunks) or "Experience is empty."

        already = [q.strip() for q in payload.exclude if q.strip()]
        avoid = ""
        if already:
            listed = "\n".join(f"- {q}" for q in already)
            avoid = (
                "\n\nThe candidate already has these questions in their bank. Do not ask any of"
                " them again, and do not ask a reworded version of one. Go after themes in the"
                " job description and Experience that these leave uncovered, or ask a harder"
                f" follow-on that a first pass would not reach.\n{listed}"
            )

        result = await structured(
            prompts.INTERVIEW_GENERATE_SYSTEM,
            f"Write exactly {payload.count} questions.\n\n"
            f"JOB DESCRIPTION:\n{redact(payload.jdText)}\n\nEXPERIENCE:\n{memory_text}{avoid}",
            _GeneratedList,
            label="interview_generate",
        )

        entitlements.record(user.id, "interview_set")

    # The prompt asks for new questions. This is what enforces it, and it also catches the
    # model repeating itself inside one batch.
    seen = [_words(q) for q in already]
    topics = list(payload.knownTopics)
    fresh: list[InterviewQuestion] = []
    for q in result.questions:
        if len(fresh) == payload.count or _is_repeat(q.prompt, seen):
            continue
        seen.append(_words(q.prompt))
        topic = _settle_topic(q.topic, topics)
        if topic not in topics:
            topics.append(topic)
        fresh.append(
            InterviewQuestion(
                id=f"q_{uuid.uuid4().hex[:8]}",
                prompt=q.prompt,
                kind="technical" if q.kind.lower().startswith("tech") else "behavioral",
                tag=q.tag,
                topic=topic,
                source="generated",
                followup=q.followup,
                memoryAnchors=q.memoryAnchors,
            )
        )
    return fresh


@router.post("/topics", response_model=list[str])
async def topics(
    payload: InterviewTopicsRequest,
    user: CurrentUser = Depends(get_current_user),
) -> list[str]:
    """Sort typed questions into the same themes generated ones already use.

    A question the person wrote themselves carries no theme, and guessing one from word
    overlap put "Tell me about a conflict" and "Walk me through a caching layer" in the
    same pile often enough to be worth a model call. Billed, because it is one.
    """
    listed = "\n".join(f"{i + 1}. {p}" for i, p in enumerate(payload.prompts))
    in_use = ", ".join(payload.known) if payload.known else "None yet."
    result = await structured(
        prompts.INTERVIEW_TOPIC_SYSTEM,
        f"TOPICS ALREADY IN USE:\n{in_use}\n\nQUESTIONS:\n{redact(listed)}",
        _Topics,
        label="interview_topics",
    )
    entitlements.record(user.id, "interview_topics")

    settled = list(payload.known)
    out: list[str] = []
    # One topic per question, however short the reply came back. A missing tail is a
    # grouping the person can still fix by hand, not a reason to lose their questions.
    for i in range(len(payload.prompts)):
        raw = result.topics[i] if i < len(result.topics) else ""
        topic = _settle_topic(raw, settled)
        if topic not in settled:
            settled.append(topic)
        out.append(topic)
    return out


@router.post("/evaluate", response_model=InterviewFeedback)
async def evaluate(
    payload: InterviewEvaluateRequest,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> InterviewFeedback:
    """Score one answer.

    `db` is here for the quota read alone. Nothing about a score is stored: the page owns
    the run and saves it through the session routes.
    """
    async with entitlements.one_at_a_time(user.id, "interview_score"):
        entitlements.require(db, user.id, "interview_score")

        followup = (
            f"\n\nFOLLOW-UP ANSWER:\n{payload.followupAnswer}" if payload.followupAnswer else ""
        )
        feedback = await structured(
            prompts.INTERVIEW_EVALUATE_SYSTEM,
            f"QUESTION:\n{payload.question}\n\nANSWER:\n{redact(payload.answer)}{followup}",
            InterviewFeedback,
            label="interview_evaluate",
        )
        entitlements.record(user.id, "interview_score")
        return feedback


# ------------------------------------------------------------------- sessions
# Plain CRUD. None of these call a model, so none of them record usage. Reopening a
# practice run has to be free, the same way reopening a saved analysis is.


def _row(payload: InterviewSessionIn) -> dict:
    return {
        "label": payload.label.strip() or "Practice session",
        "application_id": payload.applicationId,
        "jd_text": payload.jdText,
        "questions": [q.model_dump() for q in payload.questions],
        "results": {k: v.model_dump() for k, v in payload.results.items()},
        "queue_index": payload.queueIndex,
        # No trigger on this table, so the write sets its own timestamp.
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def _check_application(db: Client, application_id: str | None) -> None:
    """Refuse an application id that is not the caller's.

    The foreign key only proves the row exists. Referential integrity runs as the table
    owner and skips RLS, so without this a guessed id from another account is accepted and
    the run is bound to a card the person can never see. This select runs as the caller, so
    an empty result is a wrong owner.
    """
    if not application_id:
        return
    found = db.table("applications").select("id").eq("id", application_id).limit(1).execute().data
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")


def _out(row: dict) -> InterviewSessionOut:
    return InterviewSessionOut(
        id=row["id"],
        label=row.get("label") or "Practice session",
        applicationId=row.get("application_id"),
        jdText=row.get("jd_text") or "",
        questions=row.get("questions") or [],
        results=row.get("results") or {},
        queueIndex=row.get("queue_index") or 0,
        updatedAt=row.get("updated_at") or row.get("created_at") or "",
    )


def _summary(row: dict) -> InterviewSessionSummary:
    results = row.get("results") or {}
    scores = [
        item["feedback"]["score"]
        for item in results.values()
        if isinstance(item, dict) and isinstance(item.get("feedback"), dict)
    ]
    questions = row.get("questions") or []
    topics: list[str] = []
    previews: list[dict] = []
    for index, q in enumerate(questions):
        if not isinstance(q, dict):
            continue
        prompt = (q.get("prompt") or "").strip()
        topic = (q.get("topic") or "").strip()
        if topic and topic not in topics:
            topics.append(topic)
        if not prompt:
            continue
        answer = results.get(q.get("id") or "")
        feedback = answer.get("feedback") if isinstance(answer, dict) else None
        previews.append(
            {
                "index": index,
                "prompt": prompt,
                "topic": topic,
                "score": feedback.get("score") if isinstance(feedback, dict) else None,
            }
        )
    return InterviewSessionSummary(
        id=row["id"],
        label=row.get("label") or "Practice session",
        applicationId=row.get("application_id"),
        questionCount=len(questions),
        scoredCount=len(scores),
        averageScore=round(sum(scores) / len(scores)) if scores else None,
        topics=topics,
        previews=previews,
        updatedAt=row.get("updated_at") or row.get("created_at") or "",
    )


@router.get("/sessions", response_model=list[InterviewSessionSummary])
def list_sessions(
    applicationId: str | None = None,
    limit: int = 20,
    db: Client = Depends(user_client),
) -> list[InterviewSessionSummary]:
    """The newest runs, summary rows only.

    Applied asks for a bigger page than the Interview page does. It groups the whole list
    into a folder per company at once, and 20 rows across every job leaves the older cards
    looking like they were never practised. Capped so a single call cannot ask for
    everything the account has.
    """
    query = db.table("interview_sessions").select(
        "id, label, application_id, questions, results, updated_at, created_at"
    )
    # Filtering here rather than in the browser, so a run for this job is still found
    # once the person has more than a page of practice behind them.
    if applicationId:
        query = query.eq("application_id", applicationId)
    rows = (
        query.order("updated_at", desc=True)
        .limit(max(1, min(limit, 100)))
        .execute()
        .data
        or []
    )
    return [_summary(row) for row in rows]


@router.post("/sessions", response_model=InterviewSessionOut, status_code=status.HTTP_201_CREATED)
def create_session(
    payload: InterviewSessionIn,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> InterviewSessionOut:
    _check_application(db, payload.applicationId)
    created = (
        db.table("interview_sessions").insert({"user_id": user.id, **_row(payload)}).execute()
    )
    return _out(created.data[0])


@router.get("/sessions/{session_id}", response_model=InterviewSessionOut)
def get_session(session_id: str, db: Client = Depends(user_client)) -> InterviewSessionOut:
    found = (
        db.table("interview_sessions").select("*").eq("id", session_id).limit(1).execute().data
    )
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Practice session not found")
    return _out(found[0])


@router.patch("/sessions/{session_id}", response_model=InterviewSessionOut)
def update_session(
    session_id: str,
    payload: InterviewSessionIn,
    db: Client = Depends(user_client),
) -> InterviewSessionOut:
    _check_application(db, payload.applicationId)
    updated = (
        db.table("interview_sessions").update(_row(payload)).eq("id", session_id).execute()
    )
    if not updated.data:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Practice session not found")
    return _out(updated.data[0])


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(session_id: str, db: Client = Depends(user_client)) -> None:
    db.table("interview_sessions").delete().eq("id", session_id).execute()
