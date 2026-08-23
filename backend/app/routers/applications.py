from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from ..auth import CurrentUser, get_current_user
from ..db import user_client
from ..schemas import ApplicationIn, ApplicationOut

router = APIRouter(prefix="/applications", tags=["applications"])


def _out(row: dict) -> ApplicationOut:
    return ApplicationOut(
        id=row["id"],
        company=row["company"],
        title=row["title"],
        status=row["status"],
        appliedDate=row.get("applied_date"),
        link=row.get("link") or "",
        rounds=row.get("rounds") or [],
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
