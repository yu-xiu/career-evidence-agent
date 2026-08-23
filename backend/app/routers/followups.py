"""Human-in-the-loop: the user answers, memory grows, the match is re-scored."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from ..agent.graph import AnalysisAgent
from ..auth import CurrentUser, get_current_user
from ..db import user_client
from ..schemas import AnalysisResult, FollowupAnswerRequest
from ..services import analyses as store
from ..services import memory as memory_service

router = APIRouter(prefix="/followups", tags=["followups"])


@router.post("/{followup_id}/answer", response_model=AnalysisResult)
async def answer_followup(
    followup_id: str,
    payload: FollowupAnswerRequest,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> AnalysisResult:
    found = db.table("followups").select("*").eq("id", followup_id).limit(1).execute().data
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Follow-up not found")
    followup = found[0]

    analysis = (
        db.table("analyses")
        .select("*")
        .eq("id", followup["analysis_id"])
        .limit(1)
        .execute()
        .data[0]
    )

    evidence_rows = (
        db.table("evidence_matches")
        .select("*")
        .eq("analysis_id", followup["analysis_id"])
        .eq("requirement", followup["requirement"])
        .limit(1)
        .execute()
        .data
    )
    evidence = evidence_rows[0] if evidence_rows else None
    previous_status = evidence["status"] if evidence else followup["initial_status"]
    details = payload.details.strip()
    now = datetime.now(timezone.utc).isoformat()

    if payload.kind == "no":
        new_status = "gap"
        confidence = 1.0
        memory_evidence = evidence["memory_evidence"] if evidence else ""
        note = (
            "Confirmed missing. This stays a real gap. Build it with a showcase project "
            "rather than claiming it."
        )
    else:
        if details:
            # The answer becomes verified Career Memory, so future analyses can use it.
            entry = (
                db.table("memory_entries")
                .insert(
                    {
                        "user_id": user.id,
                        "kind": "evidence",
                        "title": followup["requirement"],
                        "body": details,
                        "metadata": {"source": "followup", "analysis_id": followup["analysis_id"]},
                        "verified": True,
                    }
                )
                .execute()
                .data[0]
            )
            await memory_service.reindex_entry(db, user.id, entry)

        agent = AnalysisAgent(db, user.id)
        rescored = await agent.reevaluate(followup["requirement"], analysis.get("resume_text") or "")
        new_status = rescored["status"]
        confidence = rescored["confidence"]
        memory_evidence = rescored["memoryEvidence"]
        note = _note(previous_status, new_status, details)

    if evidence:
        db.table("evidence_matches").update(
            {"status": new_status, "confidence": confidence, "memory_evidence": memory_evidence}
        ).eq("id", evidence["id"]).execute()

    db.table("followups").update(
        {
            "answer_kind": payload.kind,
            "answer_text": details,
            "answered_at": now,
            "previous_status": previous_status,
            "new_status": new_status,
            "resolution_note": note,
        }
    ).eq("id", followup_id).execute()

    store.rescore(db, followup["analysis_id"])
    return store.load(db, followup["analysis_id"])


def _note(previous: str, new: str, details: str) -> str:
    detail_bit = (
        f' Saved to Career Memory as verified evidence: "{details}".'
        if details
        else " Add specifics next time so this stays grounded."
    )
    if previous != new:
        return f"Match upgraded: {previous} → {new}.{detail_bit}"
    return f"Evidence recorded.{detail_bit}"
