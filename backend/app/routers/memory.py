import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from postgrest.exceptions import APIError
from supabase import Client

from ..auth import CurrentUser, get_current_user
from ..db import user_client
from ..schemas import (
    DuplicateOut,
    DuplicateResolve,
    MemoryDraftOut,
    MemoryEntryIn,
    MemoryEntryOut,
    MemoryEntryPatch,
)
from ..services import entitlements
from ..services import memory as memory_service
from ..services import screenshot

log = logging.getLogger(__name__)
router = APIRouter(prefix="/memory", tags=["memory"])


def _out(row: dict) -> MemoryEntryOut:
    return MemoryEntryOut(
        id=row["id"],
        kind=row["kind"],
        title=row["title"],
        body=row["body"],
        metadata=row.get("metadata") or {},
        verified=row.get("verified", False),
        createdAt=row["created_at"],
    )


@router.get("", response_model=list[MemoryEntryOut])
def list_memory(db: Client = Depends(user_client)) -> list[MemoryEntryOut]:
    rows = db.table("memory_entries").select("*").order("created_at", desc=True).execute().data or []
    return [_out(row) for row in rows]


@router.post("", response_model=MemoryEntryOut, status_code=status.HTTP_201_CREATED)
async def create_memory(
    payload: MemoryEntryIn,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> MemoryEntryOut:
    inserted = (
        db.table("memory_entries")
        .insert(
            {
                "user_id": user.id,
                "kind": payload.kind,
                "title": payload.title,
                "body": payload.body,
                "metadata": payload.metadata,
            }
        )
        .execute()
    )
    row = inserted.data[0]
    await memory_service.reindex_entry(db, user.id, row)
    return _out(row)


@router.patch("/{entry_id}", response_model=MemoryEntryOut)
async def update_memory(
    entry_id: str,
    payload: MemoryEntryPatch,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> MemoryEntryOut:
    changes = {k: v for k, v in payload.model_dump(exclude_none=True).items()}
    if not changes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Nothing to update")

    updated = db.table("memory_entries").update(changes).eq("id", entry_id).execute()
    if not updated.data:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Entry not found")

    row = updated.data[0]
    await memory_service.reindex_entry(db, user.id, row)
    return _out(row)


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_memory(entry_id: str, db: Client = Depends(user_client)) -> None:
    db.table("memory_entries").delete().eq("id", entry_id).execute()


@router.post("/screenshots", response_model=list[MemoryDraftOut])
async def read_screenshots(
    files: list[UploadFile] = File(...),
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> list[MemoryDraftOut]:
    """Read work off screenshots into draft entries. The images are not stored.

    Nothing is written here. The drafts come back for the person to correct and save, so
    a cropped screenshot or a misread number never becomes a claim on their record.
    """
    async with entitlements.one_at_a_time(user.id, "screenshot_read"):
        entitlements.require(db, user.id, "screenshot_read")
        try:
            drafts = await screenshot.read(files)
        except TimeoutError:
            raise HTTPException(
                status.HTTP_504_GATEWAY_TIMEOUT,
                "Reading that took too long. Try one screenshot at a time.",
            )
        entitlements.record(user.id, "screenshot_read")
        return drafts


# ------------------------------------------------------- duplicate review
# Ingest parks anything that looks like work already on file instead of guessing. See
# services/dedup.py for what gets it here, and migration 0007 for why it is a table.


def _norm(line: str) -> str:
    return " ".join(line.strip().lstrip("-•*·—–").lower().split())


@router.get("/duplicates", response_model=list[DuplicateOut])
def list_duplicates(db: Client = Depends(user_client)) -> list[DuplicateOut]:
    try:
        rows = (
            db.table("memory_duplicates").select("*").order("created_at", desc=True).execute().data
            or []
        )
    except APIError as exc:
        # PGRST205: the table is not in this project's schema cache. Experience still
        # loads; duplicate review stays empty until 0007_duplicate_review.sql is run.
        if exc.code == "PGRST205":
            log.warning(
                "memory_duplicates is missing. Run backend/migrations/0007_duplicate_review.sql "
                "in the Supabase SQL editor."
            )
            return []
        raise
    if not rows:
        return []

    existing = memory_service.entries_by_id(db, [row["similar_to"] for row in rows])
    out = []
    for row in rows:
        owner = existing.get(row["similar_to"])
        # The resembled entry was deleted between ingest and now, so there is nothing left
        # to compare against and the question answers itself.
        if not owner:
            continue
        out.append(
            DuplicateOut(
                id=row["id"],
                kind=row["kind"],
                title=row["title"],
                body=row["body"],
                metadata=row.get("metadata") or {},
                similarity=float(row.get("similarity") or 0),
                existing=_out(owner),
            )
        )
    return out


@router.post("/duplicates/{duplicate_id}/resolve", response_model=MemoryEntryOut | None)
async def resolve_duplicate(
    duplicate_id: str,
    payload: DuplicateResolve,
    db: Client = Depends(user_client),
    user: CurrentUser = Depends(get_current_user),
) -> MemoryEntryOut | None:
    found = (
        db.table("memory_duplicates").select("*").eq("id", duplicate_id).limit(1).execute().data
    )
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nothing to resolve")
    candidate = found[0]

    def done() -> None:
        db.table("memory_duplicates").delete().eq("id", duplicate_id).execute()

    if payload.action == "discard":
        done()
        return None

    if payload.action == "keep":
        row = (
            db.table("memory_entries")
            .insert(
                {
                    "user_id": user.id,
                    "kind": candidate["kind"],
                    "title": candidate["title"],
                    "body": candidate["body"],
                    "metadata": candidate.get("metadata") or {},
                }
            )
            .execute()
            .data[0]
        )
        await memory_service.reindex_entry(db, user.id, row)
        done()
        return _out(row)

    target = memory_service.entries_by_id(db, [candidate["similar_to"]]).get(
        candidate["similar_to"]
    )
    if not target:
        done()
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The entry to merge into is gone")

    # Only lines the existing entry does not already have. A tailored rewrite is mostly a
    # restatement, and the point of merging is to keep whatever it added.
    seen = {_norm(line) for line in target["body"].splitlines() if _norm(line)}
    added = [
        line for line in candidate["body"].splitlines() if _norm(line) and _norm(line) not in seen
    ]

    metadata = dict(target.get("metadata") or {})
    # Fill blanks only. What the user already has on the entry wins.
    for key, value in (candidate.get("metadata") or {}).items():
        if value and not metadata.get(key) and key not in {"source", "resume_hash"}:
            metadata[key] = value

    row = (
        db.table("memory_entries")
        .update({"body": "\n".join([target["body"].rstrip(), *added]), "metadata": metadata})
        .eq("id", target["id"])
        .execute()
        .data[0]
    )
    await memory_service.reindex_entry(db, user.id, row)
    done()
    return _out(row)
