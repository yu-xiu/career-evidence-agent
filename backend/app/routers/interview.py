import uuid

from fastapi import APIRouter, Depends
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
)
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


@router.post("/generate", response_model=list[InterviewQuestion])
async def generate(
    payload: InterviewGenerateRequest,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> list[InterviewQuestion]:
    chunks = await memory_service.search(db, user.id, payload.jdText, limit=10)
    memory_text = "\n".join(f"- {c['content']}" for c in chunks) or "No Career Memory yet."

    result = await structured(
        prompts.INTERVIEW_GENERATE_SYSTEM,
        f"Write exactly {payload.count} questions.\n\n"
        f"JOB DESCRIPTION:\n{redact(payload.jdText)}\n\nCAREER MEMORY:\n{memory_text}",
        _GeneratedList,
        temperature=0.5,
    )

    return [
        InterviewQuestion(
            id=f"q_{uuid.uuid4().hex[:8]}",
            prompt=q.prompt,
            kind="technical" if q.kind.lower().startswith("tech") else "behavioral",
            tag=q.tag,
            source="generated",
            followup=q.followup,
            memoryAnchors=q.memoryAnchors,
        )
        for q in result.questions[: payload.count]
    ]


@router.post("/evaluate", response_model=InterviewFeedback)
async def evaluate(
    payload: InterviewEvaluateRequest,
    _: CurrentUser = Depends(get_current_user),
) -> InterviewFeedback:
    followup = f"\n\nFOLLOW-UP ANSWER:\n{payload.followupAnswer}" if payload.followupAnswer else ""
    return await structured(
        prompts.INTERVIEW_EVALUATE_SYSTEM,
        f"QUESTION:\n{payload.question}\n\nANSWER:\n{redact(payload.answer)}{followup}",
        InterviewFeedback,
        temperature=0.3,
    )
