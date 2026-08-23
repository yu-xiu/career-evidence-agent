"""Reading and writing analyses, and turning stored rows into the API shape."""

from datetime import date
from typing import Any

from fastapi import HTTPException, status
from supabase import Client

from ..agent.graph import overall_score
from ..schemas import (
    AnalysisResult,
    EvidenceFollowup,
    EvidenceRow,
    FollowupAnswer,
    FollowupResolution,
    MemoryPick,
    ScoreCategory,
    SkillGap,
    TraceEvent,
)


def persist_run(db: Client, user_id: str, analysis_id: str, state: dict[str, Any]) -> None:
    db.table("analyses").update(
        {
            "role": state.get("role", ""),
            "company": state.get("company", ""),
            "overall_score": state.get("overall", 0),
            "summary": state.get("summary", ""),
            "recommendation": state.get("recommendation", ""),
            "categories": state.get("categories", []),
            "gaps": state.get("gaps", []),
            "trace": state.get("trace", []),
            "status": "done",
        }
    ).eq("id", analysis_id).execute()

    evidence_rows = [
        {
            "analysis_id": analysis_id,
            "user_id": user_id,
            "position": index,
            "requirement": item["requirement"],
            "status": item["status"],
            "confidence": item["confidence"],
            "resume_evidence": item["resumeEvidence"],
            "memory_evidence": item["memoryEvidence"],
            "best_pick": item["bestPick"],
        }
        for index, item in enumerate(state.get("evidence", []))
    ]
    if evidence_rows:
        db.table("evidence_matches").insert(evidence_rows).execute()

    followup_rows = [
        {
            "analysis_id": analysis_id,
            "user_id": user_id,
            "requirement": item["requirement"],
            "initial_status": item["initialStatus"],
            "resume_summary": item["resumeSummary"],
            "memory_summary": item["memorySummary"],
            "context": item["context"],
            "question": item["question"],
        }
        for item in state.get("followups", [])
    ]
    if followup_rows:
        db.table("followups").insert(followup_rows).execute()


def load(db: Client, analysis_id: str) -> AnalysisResult:
    found = db.table("analyses").select("*").eq("id", analysis_id).limit(1).execute().data
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Analysis not found")
    analysis = found[0]

    evidence = (
        db.table("evidence_matches")
        .select("*")
        .eq("analysis_id", analysis_id)
        .order("position")
        .execute()
        .data
        or []
    )
    followups = (
        db.table("followups").select("*").eq("analysis_id", analysis_id).execute().data or []
    )

    return to_result(analysis, evidence, followups)


def to_result(
    analysis: dict[str, Any],
    evidence: list[dict[str, Any]],
    followups: list[dict[str, Any]],
) -> AnalysisResult:
    return AnalysisResult(
        id=analysis["id"],
        status=analysis.get("status", "done"),
        role=analysis.get("role") or "Role",
        company=analysis.get("company") or "",
        overall=analysis.get("overall_score") or 0,
        analyzedAt=_friendly_date(analysis.get("created_at", "")),
        summary=analysis.get("summary") or "",
        recommendation=analysis.get("recommendation") or "",
        categories=[ScoreCategory(**c) for c in analysis.get("categories") or []],
        gaps=[SkillGap(**g) for g in analysis.get("gaps") or []],
        trace=[TraceEvent(**t) for t in analysis.get("trace") or []],
        evidence=[
            EvidenceRow(
                status=row["status"],
                requirement=row["requirement"],
                resumeEvidence=row.get("resume_evidence") or "",
                memoryEvidence=row.get("memory_evidence") or "",
                confidence=float(row["confidence"]) if row.get("confidence") is not None else None,
                bestPick=MemoryPick(**row["best_pick"]) if row.get("best_pick") else None,
            )
            for row in evidence
        ],
        followups=[_followup_out(row) for row in followups],
    )


def _followup_out(row: dict[str, Any]) -> EvidenceFollowup:
    answer = None
    if row.get("answer_kind"):
        answer = FollowupAnswer(
            kind=row["answer_kind"],
            details=row.get("answer_text") or "",
            at=row.get("answered_at") or "",
        )

    resolution = None
    if row.get("new_status"):
        resolution = FollowupResolution(
            previousStatus=row.get("previous_status") or row["initial_status"],
            newStatus=row["new_status"],
            note=row.get("resolution_note") or "",
        )

    return EvidenceFollowup(
        id=row["id"],
        requirement=row["requirement"],
        initialStatus=row["initial_status"],
        resumeSummary=row.get("resume_summary") or "",
        memorySummary=row.get("memory_summary") or "",
        context=row.get("context") or "",
        question=row["question"],
        answer=answer,
        resolution=resolution,
    )


def rescore(db: Client, analysis_id: str) -> int:
    """Recompute the overall score from the current evidence statuses."""
    rows = (
        db.table("evidence_matches").select("status").eq("analysis_id", analysis_id).execute().data
        or []
    )
    score = overall_score([{"status": row["status"]} for row in rows])  # type: ignore[arg-type]
    db.table("analyses").update({"overall_score": score}).eq("id", analysis_id).execute()
    return score


def _friendly_date(iso: str) -> str:
    try:
        parsed = date.fromisoformat(iso[:10])
    except ValueError:
        return iso
    return parsed.strftime("%B %-d, %Y")
