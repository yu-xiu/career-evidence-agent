"""Load the support documentation into `support_chunks`.

Run by hand after editing anything under `docs/support/`, the same way a migration is run
by hand. Deliberately not done at startup on the server: the API deploys from `backend/`
and has no business reading the repository's docs tree at runtime, and re-embedding four
files on every boot would pay for the same vectors over and over.

    cd backend
    .venv/bin/python scripts/ingest_support.py

Needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and OPENAI_API_KEY in backend/.env.
The table is rewritten whole, so running this twice is the same as running it once.
"""

from __future__ import annotations

import asyncio
import sys
import time
from pathlib import Path

import httpx

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.db import service_client  # noqa: E402
from app.services.llm import embed  # noqa: E402
from app.services.support import Chunk, chunks_for  # noqa: E402

DOCS = BACKEND.parent / "docs" / "support"

# Category is assigned here rather than guessed from the text. It is what retrieval filters
# on, so it has to be a fact about the file, not something a model decided.
SOURCES: list[tuple[str, str, Path]] = [
    ("faq.md", "faq", DOCS / "faq.md"),
    ("terms.md", "terms", DOCS / "legal" / "terms.md"),
    ("privacy.md", "privacy", DOCS / "legal" / "privacy.md"),
    ("contact.md", "contact", DOCS / "legal" / "contact.md"),
]

# One embedding request per batch. Well inside the API's input ceiling for four small
# documents, and one round trip instead of a few dozen.
EMBED_BATCH = 64

# Rows per insert. A row carries 1536 floats, which is about 22 KB of JSON, so the whole
# set in one request is over a megabyte on a single reused HTTP/2 stream. That is what
# broke the first run: the upload died mid-body with an SSL bad record mac rather than
# with anything the database had an opinion about. Ten rows is a couple of hundred KB.
WRITE_BATCH = 10
WRITE_ATTEMPTS = 3


def read_all() -> list[Chunk]:
    chunks: list[Chunk] = []
    for name, category, path in SOURCES:
        if not path.exists():
            raise SystemExit(f"missing support document: {path}")
        found = chunks_for(name, category, path.read_text(encoding="utf-8"))
        if not found:
            raise SystemExit(f"no '##' sections found in {path}")
        print(f"{name}: {len(found)} sections")
        chunks.extend(found)
    return chunks


def write(admin, rows: list[dict]) -> None:
    """Insert in small batches, retrying a batch that failed in transit.

    Retrying is safe because the table was emptied first, so there is no row this could
    duplicate. It is worth doing because the expensive half of this script has already
    happened by now: giving up on a flaky connection would throw away every embedding we
    just paid for.
    """
    for start in range(0, len(rows), WRITE_BATCH):
        batch = rows[start : start + WRITE_BATCH]
        for attempt in range(1, WRITE_ATTEMPTS + 1):
            try:
                admin.table("support_chunks").insert(batch).execute()
                break
            except httpx.HTTPError as exc:
                if attempt == WRITE_ATTEMPTS:
                    raise SystemExit(
                        f"insert failed at row {start} after {WRITE_ATTEMPTS} attempts: {exc}\n"
                        "support_chunks is now partially written. Run this script again."
                    ) from exc
                print(f"  rows {start}-{start + len(batch)}: {exc}, retrying")
                time.sleep(attempt)
        print(f"  wrote {min(start + WRITE_BATCH, len(rows))} of {len(rows)}")


async def main() -> None:
    chunks = read_all()
    print(f"embedding {len(chunks)} chunks")

    vectors: list[list[float]] = []
    for start in range(0, len(chunks), EMBED_BATCH):
        batch = chunks[start : start + EMBED_BATCH]
        vectors.extend(await embed([c.content for c in batch], label="embed_support_ingest"))

    rows = [
        {
            "source": chunk.source,
            "category": chunk.category,
            "heading": chunk.heading,
            "content": chunk.content,
            "embedding": vector,
        }
        for chunk, vector in zip(chunks, vectors, strict=True)
    ]

    # Delete then insert, rather than upsert on some natural key. A heading can be renamed
    # or a section dropped, and an upsert would leave the old row behind answering
    # questions out of a version of the document that no longer exists.
    admin = service_client()
    admin.table("support_chunks").delete().neq(
        "id", "00000000-0000-0000-0000-000000000000"
    ).execute()
    write(admin, rows)
    print(f"wrote {len(rows)} chunks")


if __name__ == "__main__":
    asyncio.run(main())
