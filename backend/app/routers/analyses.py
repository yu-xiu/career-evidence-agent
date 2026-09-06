import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from supabase import Client

from ..agent.graph import AnalysisAgent
from ..agent.state import UNREAD_EVIDENCE
from ..auth import CurrentUser, get_current_user
from ..db import user_client
from ..schemas import (
    AnalysisRequest,
    AnalysisResult,
    AnalysisSummary,
    BulletRewrite,
    GapSuggestion,
    WorkspaceMatch,
)
from ..services import analyses as store
from ..services import entitlements
from ..services import rewrite as rewrite_service
from ..services import usage
from ..services.resume import extract_text

log = logging.getLogger(__name__)
router = APIRouter(prefix="/analyses", tags=["analyses"])


@router.post("", response_model=AnalysisResult)
async def create_analysis(
    payload: AnalysisRequest,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> AnalysisResult:
    # The gate spans the check and the count going up, because the count only moves once the
    # run has finished. Without it, requests fired together all read the same count and all
    # pass, and the ceiling becomes how many the caller can send at once.
    async with entitlements.one_at_a_time(user.id, "analysis"):
        # Before the row and before the agent: a run the plan does not cover must not appear in
        # history, and must not spend a model call on its way to being refused.
        entitlements.require(db, user.id, "analysis")

        created = (
            db.table("analyses")
            .insert(
                {
                    "user_id": user.id,
                    # Written up front, so a run that dies still says which job it was for.
                    "role": payload.jobTitle.strip(),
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
        with usage.session() as calls:
            try:
                state = await agent.run(
                    payload.jdText,
                    payload.resumeText,
                    payload.jobTitle.strip(),
                    privacy_mode=payload.privacyMode,
                )
            except Exception as exc:
                log.exception("analysis %s failed", analysis_id)
                db.table("analyses").update({"status": "error", "error": type(exc).__name__}).eq(
                    "id", analysis_id
                ).execute()
                raise HTTPException(
                    status.HTTP_502_BAD_GATEWAY, "The agent could not finish this analysis"
                ) from exc
            tokens = usage.summarize(calls)

        log.info("analysis %s %s", analysis_id, usage.as_log_line(tokens))
        store.persist_run(db, user.id, analysis_id, state, tokens)
        entitlements.record(user.id, "analysis", analysis_id)
        return store.load(db, analysis_id)


@router.post("/{analysis_id}/workspace-scan", response_model=list[GapSuggestion])
async def workspace_scan(
    analysis_id: str,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> list[GapSuggestion]:
    """Look through Experience for anything that could close this analysis's open gaps.

    A separate request rather than part of the run. Most analyses are never followed up
    on, and this is a model call per gap, so charging every run for work that usually
    goes unread was the single most wasteful thing the graph did.
    """
    found = (
        db.table("analyses")
        .select("resume_text, workspace_scan")
        .eq("id", analysis_id)
        .limit(1)
        .execute()
        .data
    )
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Analysis not found")

    stored = found[0].get("workspace_scan")
    if stored is not None:
        return [GapSuggestion(**item) for item in stored]

    rows = (
        db.table("evidence_matches")
        .select("requirement, status")
        .eq("analysis_id", analysis_id)
        .neq("status", "match")
        .order("position")
        .execute()
        .data
        or []
    )
    if not rows:
        return []

    async with entitlements.one_at_a_time(user.id, "workspace_scan"):
        # After the stored result and after the row count, before the first model call. A scan
        # already paid for keeps opening at zero left, and an analysis with nothing to scan is
        # not worth refusing anyone over.
        entitlements.require(db, user.id, "workspace_scan")

        status_of = {row["requirement"]: row["status"] for row in rows}
        with usage.session() as calls:
            scanned = await AnalysisAgent(db, user.id).scan_workspace(
                [row["requirement"] for row in rows], found[0].get("resume_text") or ""
            )
            log.info(
                "workspace scan %s %s", analysis_id, usage.as_log_line(usage.summarize(calls))
            )

        out = [
            GapSuggestion(
                requirement=requirement,
                status=status_of[requirement],
                closest=WorkspaceMatch(**result.closest.model_dump()) if result.closest else None,
                assessment=result.assessment,
                actions=result.actions[:3],
            )
            for requirement, result in scanned
        ]
        store.save_workspace_scan(db, analysis_id, out)
        entitlements.record(user.id, "workspace_scan", analysis_id)
        return out


@router.post("/{analysis_id}/rewrites", response_model=list[BulletRewrite])
async def rewrites(
    analysis_id: str,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> list[BulletRewrite]:
    """Rewrite the resume lines behind requirements this analysis judged half proven.

    Only "partial" rows. A "match" needs no help, and a "gap" has no source line to edit,
    so anything written for one would have to be invented. That restriction is what makes
    this safe, and it is enforced here by the query rather than asked for in the prompt.
    """
    found = (
        db.table("analyses")
        .select("resume_text, jd_text, rewrites")
        .eq("id", analysis_id)
        .limit(1)
        .execute()
        .data
    )
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Analysis not found")

    stored = found[0].get("rewrites")
    if stored is not None:
        return [BulletRewrite(**item) for item in stored]

    rows = (
        db.table("evidence_matches")
        .select("requirement, requirement_label, resume_evidence")
        .eq("analysis_id", analysis_id)
        .eq("status", "partial")
        .order("position")
        .execute()
        .data
        or []
    )
    # A requirement the evaluate step could not read is filed as a partial, so it arrives
    # in this query, but there is no resume line behind it and nothing here to sharpen.
    rows = [row for row in rows if (row.get("resume_evidence") or "") != UNREAD_EVIDENCE]
    if not rows:
        return []

    async with entitlements.one_at_a_time(user.id, "rewrite"):
        # Same order as the scan: stored rewrites still open for free at zero left, and an
        # analysis with no half proven line to sharpen costs nobody a rewrite.
        entitlements.require(db, user.id, "rewrite")

        resume = found[0].get("resume_text") or ""
        with usage.session() as calls:
            drafted = await AnalysisAgent(db, user.id).suggest_rewrites(
                [
                    {
                        "requirement": row["requirement"],
                        "requirementLabel": row.get("requirement_label") or "",
                        "resumeEvidence": row.get("resume_evidence"),
                    }
                    for row in rows
                ],
                resume,
                found[0].get("jd_text") or "",
            )
            log.info("rewrites %s %s", analysis_id, usage.as_log_line(usage.summarize(calls)))

        kept = rewrite_service.verify(drafted, resume)
        if len(kept) != len(drafted):
            # Worth a line in the log: a rising drop rate means the prompt has slipped, and the
            # user never sees the difference because rejects are dropped silently.
            log.info("rewrites %s kept %d of %d", analysis_id, len(kept), len(drafted))

        # The short label lives on the evidence row, not in the rewrite model output. Attach it
        # here so the card can title itself without shouting the whole requirement sentence.
        label_of = {row["requirement"]: (row.get("requirement_label") or "").strip() for row in rows}

        def with_label(item: BulletRewrite) -> BulletRewrite:
            label = (item.requirementLabel or "").strip() or label_of.get(item.requirement, "")
            if not label:
                for req, lab in label_of.items():
                    if item.requirement in req or req in item.requirement:
                        label = lab
                        break
            data = item.model_dump()
            data["requirementLabel"] = label or item.requirement
            return BulletRewrite(**data)

        labeled = [with_label(item) for item in kept]
        store.save_rewrites(db, analysis_id, labeled)
        entitlements.record(user.id, "rewrite", analysis_id)
        return labeled


@router.post("/match", response_model=AnalysisSummary | None)
def match_analysis(
    payload: AnalysisRequest,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> AnalysisSummary | None:
    """Has this exact resume and JD already been analysed?

    Answered before running so the user can choose between the saved result and a fresh
    run. Re-running is never wrong, just slower and paid for twice.
    """
    row = store.find_matching(
        db, user.id, payload.resumeText, payload.jobTitle.strip(), payload.jdText
    )
    if not row:
        return None
    return AnalysisSummary(
        id=row["id"],
        role=row.get("role") or "Role",
        company=row.get("company") or "",
        overall=row.get("overall_score") or 0,
        analyzedAt=row["created_at"],
        status="done",
    )


@router.get("", response_model=list[AnalysisSummary])
def list_analyses(db: Client = Depends(user_client)) -> list[AnalysisSummary]:
    rows = (
        db.table("analyses")
        .select("id, role, company, overall_score, created_at, status, gaps")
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
            topGap=_top_gap(row.get("gaps") or []),
        )
        for row in rows
    ]


GAP_PRIORITY = {"critical": 0, "important": 1, "minor": 2}


def _top_gap(gaps: list[dict]) -> str:
    """Name the most costly gap. Critical beats important, and ties keep agent order."""
    named = [g for g in gaps if g.get("skill")]
    if not named:
        return ""
    return min(named, key=lambda g: GAP_PRIORITY.get(g.get("priority", "minor"), 2))["skill"]


@router.get("/{analysis_id}", response_model=AnalysisResult)
def get_analysis(analysis_id: str, db: Client = Depends(user_client)) -> AnalysisResult:
    return store.load(db, analysis_id)


@router.get("/{analysis_id}/resume-text")
def analysis_resume_text(analysis_id: str, db: Client = Depends(user_client)) -> dict[str, str]:
    """The resume text this run scored.

    Deliberately not part of `GET /analyses/{id}`. Only one thing needs the whole document,
    the download button in Resume Edits, and carrying it on every results page load would
    make the common case pay for the rare one. Free: reading back what the user sent.
    """
    found = (
        db.table("analyses")
        .select("resume_text, resume_label")
        .eq("id", analysis_id)
        .limit(1)
        .execute()
        .data
    )
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Analysis not found")
    return {
        "text": found[0].get("resume_text") or "",
        "label": found[0].get("resume_label") or "",
    }


@router.delete("/{analysis_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_analysis(analysis_id: str, db: Client = Depends(user_client)) -> None:
    """Remove one saved run. Evidence rows cascade with it. Experience is untouched."""
    deleted = db.table("analyses").delete().eq("id", analysis_id).execute()
    if not deleted.data:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Analysis not found")


@router.post("/resume-text")
async def parse_resume(file: UploadFile = File(...), _: CurrentUser = Depends(get_current_user)):
    """Turn an uploaded resume into plain text. The file itself is not stored."""
    return {"text": await extract_text(file), "label": file.filename or "resume"}
