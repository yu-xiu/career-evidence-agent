"""Reading a screenshot of the person's own work into draft Experience entries.

The images are held in memory for the length of one request and never persisted, the same
rule the resume upload follows. What is kept is the text the person then saves.

Nothing here writes to Experience. The model transcribes, the person checks it, and the
save is a separate ordinary `POST /memory`. A screenshot is a lossy source: it crops, it
compresses, and a misread digit in a metric is a claim the person did not make.
"""

import base64
from typing import Literal

from fastapi import HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from ..agent import prompts
from ..config import get_settings
from ..schemas import MemoryDraftOut
from .llm import structured_from_images

# One screen of a resume or a profile page is a few hundred KB. The ceiling is for a
# Retina full-page capture, which is large and still worth reading.
MAX_BYTES = 8 * 1024 * 1024
# Enough for a resume that runs over two pages, or a profile scrolled in parts. Past this
# the read gets slow and the person is better off uploading the file itself.
MAX_IMAGES = 4
ALLOWED = {"image/png", "image/jpeg", "image/webp", "image/gif"}


class ScreenshotEntry(BaseModel):
    """One heading and its bullets, as the image shows them."""

    kind: Literal["experience", "project"]
    title: str = Field(description="Organisation or project name, exactly as shown")
    role: str = Field(default="", description="Job title or role on the project, if shown")
    dates: str = Field(default="", description="Date range or year, if shown")
    impact: str = Field(
        default="",
        description="A measured result the image states, with its number. Empty if there is none.",
    )
    body: str = Field(
        description="The bullets, one per line, near-verbatim. No leading bullet glyph."
    )


class ScreenshotRead(BaseModel):
    entries: list[ScreenshotEntry] = Field(default_factory=list)


def _bullets(body: str) -> str:
    """Drop leading bullet glyphs and blank lines. Experience cards draw their own marker."""
    lines = [line.strip().lstrip("-•*·—–").strip() for line in body.splitlines()]
    return "\n".join(line for line in lines if line)


async def _data_urls(files: list[UploadFile]) -> list[str]:
    if not files:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Add a screenshot first")
    if len(files) > MAX_IMAGES:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, f"Send at most {MAX_IMAGES} screenshots at a time"
        )

    urls = []
    for file in files:
        content_type = file.content_type or ""
        if content_type not in ALLOWED:
            raise HTTPException(
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Screenshots must be PNG, JPEG, or WEBP"
            )
        raw = await file.read()
        if not raw:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "That screenshot was empty")
        if len(raw) > MAX_BYTES:
            raise HTTPException(
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Each screenshot must be under 8 MB"
            )
        urls.append(f"data:{content_type};base64,{base64.b64encode(raw).decode()}")
    return urls


async def read(files: list[UploadFile]) -> list[MemoryDraftOut]:
    """Turn screenshots into draft entries, in the order the images were given."""
    urls = await _data_urls(files)
    settings = get_settings()

    result = await structured_from_images(
        prompts.READ_SCREENSHOT_SYSTEM,
        f"{len(urls)} screenshot(s) of the candidate's own work, in order.",
        urls,
        ScreenshotRead,
        model=settings.vision_model or settings.chat_model,
        # Same setting as resume ingest: enough to see which bullets belong to which
        # heading, not enough to start improving the wording.
        reasoning_effort="low",
        label="screenshot_read",
    )

    drafts = []
    for entry in result.entries[:12]:
        title = entry.title.strip()
        body = _bullets(entry.body)
        # A heading with no bullets, or bullets with no heading, is a crop rather than an
        # entry. Offering it as a draft would only make the person delete it.
        if not title or not body:
            continue
        # `year` for a project and `period` for a role is what the Experience card reads.
        dates_key = "year" if entry.kind == "project" else "period"
        drafts.append(
            MemoryDraftOut(
                kind=entry.kind,
                title=title,
                body=body,
                metadata={
                    "role": entry.role.strip(),
                    dates_key: entry.dates.strip(),
                    "impact": entry.impact.strip(),
                    "source": "screenshot",
                },
            )
        )
    return drafts
