"""Reading and writing analyses, and turning stored rows into the API shape."""

import hashlib
import re
from typing import Any

from fastapi import HTTPException, status
from supabase import Client

from ..schemas import (
    AnalysisResult,
    BulletRewrite,
    EvidenceRow,
    GapSuggestion,
    ScoreCategory,
    SkillGap,
    TraceEvent,
)


def fingerprint(text: str) -> str:
    """Stable id for a block of text, ignoring differences that change nothing.

    Whitespace is collapsed so that pasting a resume and uploading the same file do not
    look like two different documents. Everything else is compared exactly, so a real
    edit, even a single word, produces a different hash.
    """
    normalized = re.sub(r"\s+", " ", text or "").strip()
    return hashlib.sha256(normalized.encode()).hexdigest()


def job_fingerprint(job_title: str, jd_text: str) -> str:
    """The job is the title plus the description, so both belong in its hash.

    The title is not decoration. It is in the verdict prompt, so the same description filed
    under a different title can legitimately produce different advice, and reusing the
    stored result would show the user the wrong role name.
    """
    return fingerprint(f"{job_title}\n{jd_text}")


def find_matching(
    db: Client, user_id: str, resume_text: str, job_title: str, jd_text: str
) -> dict[str, Any] | None:
    """The newest finished analysis of exactly these inputs, or None.

    The resume and the job are the whole fingerprint. They used to be joined by a marker for
    the state of Experience, from when scoring read Experience, but that could never match: the
    run itself filed the resume into Experience, so the marker had always moved on by the time
    anyone ran the same thing again. Scoring is resume-only now, so Experience is irrelevant
    to whether a stored result is still correct.
    """
    rows = (
        db.table("analyses")
        .select("id, role, company, overall_score, created_at")
        .eq("user_id", user_id)
        .eq("status", "done")
        .eq("resume_hash", fingerprint(resume_text))
        .eq("jd_hash", job_fingerprint(job_title, jd_text))
        .order("created_at", desc=True)
        .limit(1)
        .execute()
        .data
        or []
    )
    return rows[0] if rows else None


def persist_run(
    db: Client,
    user_id: str,
    analysis_id: str,
    state: dict[str, Any],
    tokens: dict[str, Any] | None = None,
) -> None:
    db.table("analyses").update(
        {
            # Stored per run rather than aggregated, because the interesting question is
            # which node is expensive and how that varies with resume and JD length.
            "token_usage": tokens or {},
            "role": state.get("role", ""),
            "company": state.get("company", ""),
            "overall_score": state.get("overall", 0),
            "summary": state.get("summary", ""),
            "recommendation": state.get("recommendation", ""),
            "categories": state.get("categories", []),
            "gaps": state.get("gaps", []),
            "trace": state.get("trace", []),
            "status": "done",
            "resume_hash": fingerprint(state.get("resume_text", "")),
            "jd_hash": job_fingerprint(state.get("role", ""), state.get("jd_text", "")),
        }
    ).eq("id", analysis_id).execute()

    evidence_rows = [
        {
            "analysis_id": analysis_id,
            "user_id": user_id,
            "position": index,
            "requirement": item["requirement"],
            "requirement_label": item.get("requirementLabel") or "",
            "status": item["status"],
            "confidence": item["confidence"],
            "evidence_label": item.get("evidenceLabel") or "",
            "resume_evidence": item["resumeEvidence"],
        }
        for index, item in enumerate(state.get("evidence", []))
    ]
    if evidence_rows:
        db.table("evidence_matches").insert(evidence_rows).execute()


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

    return to_result(analysis, evidence)


def to_result(analysis: dict[str, Any], evidence: list[dict[str, Any]]) -> AnalysisResult:
    return AnalysisResult(
        id=analysis["id"],
        status=analysis.get("status", "done"),
        role=analysis.get("role") or "Role",
        company=analysis.get("company") or "",
        overall=analysis.get("overall_score") or 0,
        # The raw timestamp, the same as the summary rows carry. Formatting a day here
        # would use the server's timezone, which is UTC, so anyone west of it reads
        # tomorrow's date all evening. The browser knows where the person is.
        analyzedAt=analysis.get("created_at") or "",
        summary=analysis.get("summary") or "",
        recommendation=analysis.get("recommendation") or "",
        categories=[ScoreCategory(**c) for c in analysis.get("categories") or []],
        gaps=[SkillGap(**g) for g in analysis.get("gaps") or []],
        trace=[TraceEvent(**t) for t in analysis.get("trace") or []],
        # None when the column is missing or the user has never clicked. Do not coerce
        # null to [], or Past analyses would hide the generate button forever.
        rewrites=_optional_list(analysis.get("rewrites"), BulletRewrite),
        workspaceScan=_optional_list(analysis.get("workspace_scan"), GapSuggestion),
        evidence=[
            EvidenceRow(
                status=row["status"],
                requirement=row["requirement"],
                # Rows written before labels existed fall back to the full text, which is
                # long in the collapsed row but never blank.
                requirementLabel=row.get("requirement_label") or row["requirement"],
                resumeEvidence=row.get("resume_evidence") or "",
                evidenceLabel=row.get("evidence_label") or "",
                confidence=float(row["confidence"]) if row.get("confidence") is not None else None,
            )
            for row in evidence
        ],
    )


def save_rewrites(db: Client, analysis_id: str, rewrites: list[BulletRewrite]) -> None:
    db.table("analyses").update({"rewrites": [item.model_dump() for item in rewrites]}).eq(
        "id", analysis_id
    ).execute()


def save_workspace_scan(db: Client, analysis_id: str, suggestions: list[GapSuggestion]) -> None:
    db.table("analyses").update(
        {"workspace_scan": [item.model_dump() for item in suggestions]}
    ).eq("id", analysis_id).execute()


def _optional_list(value: Any, model: type) -> list | None:
    if value is None:
        return None
    if not isinstance(value, list):
        return None
    return [model(**item) for item in value]
