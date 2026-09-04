"""Reading a screenshot into draft entries. No network: the model call is stubbed."""

import asyncio
import io
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from starlette.datastructures import Headers, UploadFile

from app.services import screenshot
from app.services.screenshot import ScreenshotEntry, ScreenshotRead

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64


def image(content_type: str = "image/png", raw: bytes = PNG) -> UploadFile:
    return UploadFile(
        filename="shot.png",
        file=io.BytesIO(raw),
        headers=Headers({"content-type": content_type}),
    )


def read_with(*entries: ScreenshotEntry, files: list[UploadFile] | None = None):
    async def fake(system, user, images, schema, **kwargs):
        return ScreenshotRead(entries=list(entries))

    with patch.object(screenshot, "structured_from_images", fake):
        return asyncio.run(screenshot.read(files if files is not None else [image()]))


def test_a_role_becomes_a_draft_with_its_dates_under_period():
    drafts = read_with(
        ScreenshotEntry(
            kind="experience",
            title="Acme",
            role="Staff Engineer",
            dates="2021 to Present",
            impact="Cut p95 latency by 40%",
            body="- Owned retrieval quality\n• Led two engineers",
        )
    )
    assert len(drafts) == 1
    draft = drafts[0]
    assert draft.kind == "experience"
    assert draft.title == "Acme"
    # Glyphs are stripped: the Experience card draws its own marker.
    assert draft.body == "Owned retrieval quality\nLed two engineers"
    assert draft.metadata["period"] == "2021 to Present"
    assert "year" not in draft.metadata
    assert draft.metadata["impact"] == "Cut p95 latency by 40%"
    assert draft.metadata["source"] == "screenshot"


def test_a_project_carries_year_instead_of_period():
    drafts = read_with(
        ScreenshotEntry(kind="project", title="OKR dashboard", dates="2023", body="Built it")
    )
    assert drafts[0].metadata["year"] == "2023"
    assert "period" not in drafts[0].metadata


def test_a_heading_with_no_bullets_is_dropped():
    """A crop, not an entry. Offering it as a draft only makes the user delete it."""
    drafts = read_with(
        ScreenshotEntry(kind="experience", title="Acme", body="   \n-\n"),
        ScreenshotEntry(kind="experience", title="", body="Owned retrieval quality"),
    )
    assert drafts == []


def test_nothing_readable_gives_an_empty_list_rather_than_an_invented_entry():
    assert read_with() == []


def test_a_non_image_upload_is_refused():
    with pytest.raises(HTTPException) as raised:
        read_with(files=[image(content_type="application/pdf")])
    assert raised.value.status_code == 415


def test_an_oversized_screenshot_is_refused():
    with pytest.raises(HTTPException) as raised:
        read_with(files=[image(raw=b"0" * (screenshot.MAX_BYTES + 1))])
    assert raised.value.status_code == 413


def test_more_images_than_one_call_takes_is_refused():
    with pytest.raises(HTTPException) as raised:
        read_with(files=[image() for _ in range(screenshot.MAX_IMAGES + 1)])
    assert raised.value.status_code == 400


def test_no_image_at_all_is_refused():
    with pytest.raises(HTTPException) as raised:
        read_with(files=[])
    assert raised.value.status_code == 400
