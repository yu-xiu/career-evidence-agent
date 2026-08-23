from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from ..auth import CurrentUser, get_current_user
from ..db import user_client
from ..schemas import MemoryEntryIn, MemoryEntryOut, MemoryEntryPatch
from ..services import memory as memory_service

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
