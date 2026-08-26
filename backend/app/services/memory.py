"""Experience store: chunking, embedding, and retrieval."""

from typing import Any

from supabase import Client

from ..config import get_settings
from .llm import embed

CHUNK_CHARS = 900
CHUNK_OVERLAP = 120


def entry_text(kind: str, title: str, body: str, metadata: dict[str, Any]) -> str:
    """Flatten an entry into the text that gets embedded."""
    parts = [f"{kind}: {title}", body]
    for key in ("role", "period", "year", "impact", "group"):
        value = metadata.get(key)
        if value:
            parts.append(f"{key}: {value}")
    for key in ("tags", "highlights", "items"):
        values = metadata.get(key)
        if isinstance(values, list) and values:
            parts.append(f"{key}: " + "; ".join(str(v) for v in values))
    return "\n".join(parts)


def chunk(text: str) -> list[str]:
    if len(text) <= CHUNK_CHARS:
        return [text]
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = start + CHUNK_CHARS
        chunks.append(text[start:end])
        start = end - CHUNK_OVERLAP
    return chunks


async def reindex_entry(db: Client, user_id: str, entry: dict[str, Any]) -> None:
    """Replace an entry's chunks with freshly embedded ones."""
    db.table("memory_chunks").delete().eq("entry_id", entry["id"]).execute()

    text = entry_text(entry["kind"], entry["title"], entry["body"], entry.get("metadata") or {})
    pieces = chunk(text)
    vectors = await embed(pieces, label="embed_index")

    db.table("memory_chunks").insert(
        [
            {
                "user_id": user_id,
                "entry_id": entry["id"],
                "content": piece,
                "embedding": vector,
            }
            for piece, vector in zip(pieces, vectors, strict=True)
        ]
    ).execute()


def list_entries(db: Client, kinds: list[str] | None = None) -> list[dict[str, Any]]:
    query = db.table("memory_entries").select("*").order("created_at", desc=True)
    if kinds:
        query = query.in_("kind", kinds)
    return query.execute().data or []


def normalize_title(title: str) -> str:
    return " ".join(title.lower().split())


async def search(db: Client, user_id: str, query: str, limit: int | None = None) -> list[dict[str, Any]]:
    """Top-k memory chunks for a query, always scoped to one user."""
    settings = get_settings()
    vectors = await embed([query], label="embed_search")
    if not vectors:
        return []

    result = db.rpc(
        "match_memory_chunks",
        {
            "p_user_id": user_id,
            "p_embedding": vectors[0],
            "p_limit": limit or settings.retrieval_top_k,
        },
    ).execute()
    return result.data or []


def entries_by_id(db: Client, entry_ids: list[str]) -> dict[str, dict[str, Any]]:
    if not entry_ids:
        return {}
    rows = db.table("memory_entries").select("*").in_("id", entry_ids).execute().data or []
    return {row["id"]: row for row in rows}
