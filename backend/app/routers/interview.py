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
    followup: str
    memoryAnchors: list[str]


class _GeneratedList(BaseModel):
    questions: list[_Generated]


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
    fresh: list[InterviewQuestion] = []
    for q in result.questions:
        if len(fresh) == payload.count or _is_repeat(q.prompt, seen):
            continue
        seen.append(_words(q.prompt))
        fresh.append(
            InterviewQuestion(
                id=f"q_{uuid.uuid4().hex[:8]}",
                prompt=q.prompt,
                kind="technical" if q.kind.lower().startswith("tech") else "behavioral",
                tag=q.tag,
                source="generated",
                followup=q.followup,
                memoryAnchors=q.memoryAnchors,
            )
        )
    return fresh


@router.post("/evaluate", response_model=InterviewFeedback)
async def evaluate(
    payload: InterviewEvaluateRequest,
    user: CurrentUser = Depends(get_current_user),
) -> InterviewFeedback:
    followup = f"\n\nFOLLOW-UP ANSWER:\n{payload.followupAnswer}" if payload.followupAnswer else ""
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
    return InterviewSessionSummary(
        id=row["id"],
        label=row.get("label") or "Practice session",
        applicationId=row.get("application_id"),
        questionCount=len(row.get("questions") or []),
        scoredCount=len(scores),
        averageScore=round(sum(scores) / len(scores)) if scores else None,
        updatedAt=row.get("updated_at") or row.get("created_at") or "",
    )


@router.get("/sessions", response_model=list[InterviewSessionSummary])
def list_sessions(
    applicationId: str | None = None,
    db: Client = Depends(user_client),
) -> list[InterviewSessionSummary]:
    query = db.table("interview_sessions").select(
        "id, label, application_id, questions, results, updated_at, created_at"
    )
    # Filtering here rather than in the browser, so a run for this job is still found
    # once the person has more than a page of practice behind them.
    if applicationId:
        query = query.eq("application_id", applicationId)
    rows = query.order("updated_at", desc=True).limit(20).execute().data or []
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
