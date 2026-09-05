"""Signup bookkeeping and the signed-in account.

Supabase creates an `auth.users` row on the first OAuth login no matter which
button was clicked, so the Auth table cannot tell "signed up" from "just tried to
sign in". A row in `profiles` is our own record of a real signup, and register
and signin are the only paths that write it.

`GET /account` and `DELETE /account` are for the profile page. Delete removes the
Auth user. Cascades drop the person's rows.
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, Response, status
from supabase import Client

from ..auth import CurrentUser, get_current_user
from ..db import service_client, user_client
from ..schemas import AccountOut, AccountUsage, ActionUsage
from ..services import entitlements

log = logging.getLogger(__name__)
router = APIRouter(prefix="/account", tags=["account"])

# Tables that would make an account worth keeping even without a profile row.
DATA_TABLES = ("memory_entries", "analyses", "applications")


def _has_profile(admin: Client, user_id: str) -> bool:
    found = admin.table("profiles").select("id").eq("id", user_id).limit(1).execute()
    return bool(found.data)


def _display_name(admin: Client, user_id: str, email: str) -> str:
    record = admin.auth.admin.get_user_by_id(user_id).user
    meta = (record.user_metadata if record else None) or {}
    name = meta.get("name") or meta.get("full_name")
    return name or (email.split("@")[0] if email else "You")


@router.post("/register")
async def register(user: CurrentUser = Depends(get_current_user)) -> dict[str, str]:
    """Record the signup. Idempotent, so it is safe to call on every sign in."""
    admin = service_client()
    if _has_profile(admin, user.id):
        return {"status": "existing"}

    admin.table("profiles").insert(
        {"id": user.id, "display_name": _display_name(admin, user.id, user.email)}
    ).execute()
    return {"status": "created"}


@router.post("/signin")
async def signin(user: CurrentUser = Depends(get_current_user)) -> dict[str, str]:
    """Allow the session only if this user signed up before."""
    admin = service_client()
    if _has_profile(admin, user.id):
        return {"status": "ok"}

    _discard_orphan(admin, user.id)
    raise HTTPException(
        status.HTTP_403_FORBIDDEN,
        "We could not find an account for that login. Create one to continue.",
    )


def _discard_orphan(admin: Client, user_id: str) -> None:
    """Delete an Auth user that never signed up, as long as it holds no data."""
    for table in DATA_TABLES:
        rows = admin.table(table).select("id").eq("user_id", user_id).limit(1).execute()
        if rows.data:
            return
    admin.auth.admin.delete_user(user_id)


@router.get("", response_model=AccountOut)
async def get_account(
    user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(user_client),
) -> AccountOut:
    profile = (
        db.table("profiles").select("display_name, created_at").eq("id", user.id).limit(1).execute()
    )
    row = profile.data[0] if profile.data else {}
    name = row.get("display_name") or (user.email.split("@")[0] if user.email else "You")

    plan = entitlements.plan_for(db, user.id)
    actions: dict[str, ActionUsage] = {}
    for kind in entitlements.METERED_KINDS:
        quota = entitlements.Quota(
            plan=plan,
            used=entitlements.count(db, user.id, kind, plan.period_start),
            limit=plan.limit_for(kind),
        )
        actions[kind] = ActionUsage(used=quota.used, limit=quota.limit, left=quota.left)
    analysis = actions["analysis"]

    return AccountOut(
        email=user.email,
        name=name,
        createdAt=row.get("created_at"),
        planId=plan.id,
        planName=plan.name,
        usage=AccountUsage(
            analysesUsed=analysis.used,
            analysesLimit=analysis.limit,
            analysesLeft=analysis.left,
            periodStart=plan.period_start.isoformat(),
            actions=actions,
        ),
    )


@router.delete("")
async def delete_account(user: CurrentUser = Depends(get_current_user)) -> Response:
    """Remove the Auth user. Postgres cascades the rest of their rows."""
    admin = service_client()
    try:
        admin.auth.admin.delete_user(user.id)
    except Exception as exc:
        log.exception("delete account failed user=%s", user.id)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "Could not delete this account. Try again.",
        ) from exc
    return Response(status_code=204)
