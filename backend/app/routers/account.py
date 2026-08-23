"""Signup bookkeeping.

Supabase creates an `auth.users` row on the first OAuth login no matter which
button was clicked, so the Auth table cannot tell "signed up" from "just tried to
sign in". A row in `profiles` is our own record of a real signup, and these two
endpoints are the only things that write it.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from ..auth import CurrentUser, get_current_user
from ..db import service_client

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
