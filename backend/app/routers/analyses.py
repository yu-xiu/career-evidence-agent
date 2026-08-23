import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from supabase import Client

from ..agent.graph import AnalysisAgent
from ..auth import CurrentUser, get_current_user
from ..db import user_client
from ..schemas import AnalysisRequest, AnalysisResult, AnalysisSummary
from ..services import analyses as store
from ..services.resume import extract_text

log = logging.getLogger(__name__)
router = APIRouter(prefix="/analyses", tags=["analyses"])


@router.post("", response_model=AnalysisResult)
async def create_analysis(
    payload: AnalysisRequest,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> AnalysisResult:
    created = (
        db.table("analyses")
        .insert(
            {
                "user_id": user.id,
                "jd_text": payload.jdText,
                "resume_text": payload.resumeText,
                "resume_label": payload.resumeLabel,
                "status": "running",
            }
        )
        .execute()
    )
    analysis_id = created.data[0]["id"]

    agent = AnalysisAgent(db, user.id)
    try:
        state = await agent.run(payload.jdText, payload.resumeText)
    except Exception as exc:
        log.exception("analysis %s failed", analysis_id)
        db.table("analyses").update({"status": "error", "error": type(exc).__name__}).eq(
            "id", analysis_id
        ).execute()
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY, "The agent could not finish this analysis"
        ) from exc

    store.persist_run(db, user.id, analysis_id, state)
    return store.load(db, analysis_id)


@router.get("", response_model=list[AnalysisSummary])
def list_analyses(db: Client = Depends(user_client)) -> list[AnalysisSummary]:
    rows = (
        db.table("analyses")
        .select("id, role, company, overall_score, created_at, status")
        .order("created_at", desc=True)
        .limit(20)
        .execute()
        .data
        or []
    )
    return [
        AnalysisSummary(
            id=row["id"],
            role=row.get("role") or "Role",
            company=row.get("company") or "",
            overall=row.get("overall_score") or 0,
            analyzedAt=row["created_at"],
            status=row.get("status", "done"),
        )
        for row in rows
    ]


@router.get("/{analysis_id}", response_model=AnalysisResult)
def get_analysis(analysis_id: str, db: Client = Depends(user_client)) -> AnalysisResult:
    return store.load(db, analysis_id)


@router.post("/resume-text")
async def parse_resume(file: UploadFile = File(...), _: CurrentUser = Depends(get_current_user)):
    """Turn an uploaded resume into plain text. The file itself is not stored."""
    return {"text": await extract_text(file), "label": file.filename or "resume"}
