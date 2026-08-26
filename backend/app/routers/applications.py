from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from ..agent import prompts
from ..auth import CurrentUser, get_current_user
from ..db import user_client
from ..schemas import ApplicationIn, ApplicationOut, PrepPlan, PrepPlanRequest
from ..services import entitlements
from ..services import memory as memory_service
from ..services.llm import structured
from ..services.redaction import redact

router = APIRouter(prefix="/applications", tags=["applications"])


def _out(row: dict) -> ApplicationOut:
    stored = row.get("prep_plan")
    return ApplicationOut(
        id=row["id"],
        company=row["company"],
        title=row["title"],
        status=row["status"],
        appliedDate=row.get("applied_date"),
        link=row.get("link") or "",
        rounds=row.get("rounds") or [],
        prepPlan=PrepPlan(**stored) if stored else None,
        prepPlanAt=row.get("prep_plan_at"),
    )


def _row(payload: ApplicationIn) -> dict:
    return {
        "company": payload.company,
        "title": payload.title,
        "status": payload.status,
        "applied_date": payload.appliedDate or None,
        "link": payload.link,
        "rounds": [r.model_dump() for r in payload.rounds],
    }


@router.get("", response_model=list[ApplicationOut])
def list_applications(db: Client = Depends(user_client)) -> list[ApplicationOut]:
    rows = db.table("applications").select("*").order("created_at", desc=True).execute().data or []
    return [_out(row) for row in rows]


@router.post("", response_model=ApplicationOut, status_code=status.HTTP_201_CREATED)
def create_application(
    payload: ApplicationIn,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> ApplicationOut:
    created = db.table("applications").insert({"user_id": user.id, **_row(payload)}).execute()
    return _out(created.data[0])


@router.patch("/{application_id}", response_model=ApplicationOut)
def update_application(
    application_id: str,
    payload: ApplicationIn,
    db: Client = Depends(user_client),
) -> ApplicationOut:
    updated = db.table("applications").update(_row(payload)).eq("id", application_id).execute()
    if not updated.data:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    return _out(updated.data[0])


@router.delete("/{application_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_application(application_id: str, db: Client = Depends(user_client)) -> None:
    db.table("applications").delete().eq("id", application_id).execute()


# -------------------------------------------------------------------- prep plan


def _rounds_text(rounds: list[dict]) -> str:
    if not rounds:
        return "No rounds recorded yet. The next conversation is the first one."
    lines = []
    for r in sorted(rounds, key=lambda r: r.get("roundNumber") or 0):
        head = f"Round {r.get('roundNumber')}"
        if r.get("withWhom"):
            head += f" with {r['withWhom']}"
        if r.get("date"):
            head += f" on {r['date']}"
        lines.append(head)
        if r.get("questionsAsked"):
            lines.append(f"  Asked: {r['questionsAsked']}")
        if r.get("reflection"):
            lines.append(f"  How it went: {r['reflection']}")
    return "\n".join(lines)


def _practice_text(sessions: list[dict]) -> str:
    """Questions this person already drilled for this application, and how they scored.

    Scores are what make this worth sending. A question answered at 40 is a focus area.
    A question answered at 90 is one the plan should stop spending time on.
    """
    lines = []
    for session in sessions:
        results = session.get("results") or {}
        for question in session.get("questions") or []:
            feedback = (results.get(question.get("id")) or {}).get("feedback")
            score = feedback.get("score") if feedback else None
            mark = f"scored {score}" if score is not None else "not answered"
            lines.append(f"- {question.get('prompt')} ({mark})")
    if not lines:
        return "No practice yet for this application."
    return "\n".join(lines[:24])


@router.post("/{application_id}/prep-plan", response_model=PrepPlan)
async def prep_plan(
    application_id: str,
    payload: PrepPlanRequest,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> PrepPlan:
    """Plan the next round from the notes, the practice, and Experience.

    Stored on the row on the way out. Opening the card again reads that copy, the same
    rule the rewrites and workspace scan follow, because this is a paid call and reading
    a plan you already paid for must stay free. Passing refresh writes a new one, which
    is what the user wants after adding a round.
    """
    found = db.table("applications").select("*").eq("id", application_id).limit(1).execute().data
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    row = found[0]

    stored = row.get("prep_plan")
    if stored and not payload.refresh:
        return PrepPlan(**stored)

    sessions = (
        db.table("interview_sessions")
        .select("jd_text, questions, results")
        .eq("application_id", application_id)
        .order("updated_at", desc=True)
        .limit(4)
        .execute()
        .data
        or []
    )
    rounds = row.get("rounds") or []

    # The application row has no JD of its own. Practice bound to it does, so the newest
    # run is the closest thing to the posting the person is actually preparing against.
    jd_text = next((s.get("jd_text") for s in sessions if s.get("jd_text")), "")

    query = " ".join(
        [row["title"], row["company"], *(r.get("questionsAsked", "") for r in rounds)]
    )
    chunks = await memory_service.search(db, user.id, query, limit=8)
    memory_text = "\n".join(f"- {c['content']}" for c in chunks) or "Experience is empty."

    jd_block = f"\n\nJOB DESCRIPTION:\n{redact(jd_text)[:8000]}" if jd_text else ""
    plan = await structured(
        prompts.PREP_PLAN_SYSTEM,
        f"ROLE: {row['title']} at {row['company']}\n"
        f"WHERE THINGS STAND: {row['status']}\n\n"
        f"ROUNDS SO FAR:\n{redact(_rounds_text(rounds))}\n\n"
        f"PRACTICE SO FAR:\n{_practice_text(sessions)}\n\n"
        f"EXPERIENCE:\n{memory_text}{jd_block}",
        PrepPlan,
        label="prep_plan",
    )
    plan = PrepPlan(
        encouragement=plan.encouragement,
        focusAreas=plan.focusAreas[:5],
        practiceQuestions=plan.practiceQuestions[:6],
        nextActions=plan.nextActions[:5],
    )

    db.table("applications").update(
        {
            "prep_plan": plan.model_dump(),
            "prep_plan_at": datetime.now(timezone.utc).isoformat(),
        }
    ).eq("id", application_id).execute()
    entitlements.record(user.id, "prep_plan")
    return plan
