"""Resume upload parsing. Files are read in memory and never persisted."""

import io
import re

from fastapi import HTTPException, UploadFile, status

MAX_BYTES = 5 * 1024 * 1024
ALLOWED = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "txt",
    "text/markdown": "txt",
}

# Designed templates often draw a resume one glyph at a time, so the default
# reader puts a space between every letter and "Experience" arrives as
# "E x p e r i e n c e". A line has to be this many loose single characters, and
# this much of the line, before we treat it as one of those. "Ran A/B tests on C
# and R" is two loose letters in seven tokens and must survive untouched.
LOOSE_LETTERS = 6
LOOSE_SHARE = 0.7

# How much a gap inside one word can vary, per reader. The default reader inserts
# one space per gap it sees, so the counts are exact: letters land one space apart
# and a template that also draws a word space adds a second. Layout mode spaces
# text by where it sat on the page, so gaps drift as glyphs round onto its grid.
DEFAULT_DRIFT = 1
LAYOUT_DRIFT = 2


def looks_spaced_out(line: str) -> bool:
    tokens = line.split()
    if len(tokens) < LOOSE_LETTERS:
        return False
    loose = sum(1 for token in tokens if len(token) == 1 and token.isalnum())
    return loose >= LOOSE_LETTERS and loose >= LOOSE_SHARE * len(tokens)


def _gaps(line: str) -> list[int]:
    return [len(gap) for gap in re.findall(r" +", line.strip())]


def close_letter_gaps(line: str, drift: int = DEFAULT_DRIFT) -> str:
    """Put the words in a spaced out line back together.

    The gap between words stays wider than the gap between letters, and that width
    is the only word boundary left once every glyph was placed on its own. A line
    whose gaps are all one width holds one word, so it joins whole.
    """
    line = line.strip()
    gaps = _gaps(line)
    if not gaps:
        return line
    words = re.split(" {%d,}" % (min(gaps) + drift), line)
    return " ".join(word for word in (w.replace(" ", "") for w in words) if word)


def _signature(line: str) -> str:
    """Letters and digits only, so one line reads the same under either extractor."""
    return "".join(ch for ch in line if ch.isalnum()).casefold()


def _by_position(page) -> dict[str, str]:
    """The same page read again by position, keyed so a line can be looked up."""
    try:
        laid_out = page.extract_text(extraction_mode="layout") or ""
    except Exception:
        # Layout mode needs metrics the embedded font subset may not carry.
        return {}

    wide: dict[str, str] = {}
    for line in laid_out.split("\n"):
        key = _signature(line)
        if key:
            wide.setdefault(key, line)
    return wide


def _rejoin(lines: list[str], page) -> list[str]:
    wide: dict[str, str] | None = None
    rebuilt = []

    for line in lines:
        if not looks_spaced_out(line):
            rebuilt.append(line)
            continue

        if len(set(_gaps(line))) > 1:
            # This read already holds a gap wider than the others, which is where
            # a word ended. Reading the page again by position would only lose it.
            rebuilt.append(close_letter_gaps(line))
            continue

        # Every gap is the same width. Either the line holds one word, or the
        # template never drew the spaces and the boundaries were never written
        # down. Position tells the two apart, so it is worth the second read.
        if wide is None:
            wide = _by_position(page)
        counterpart = wide.get(_signature(line))
        rebuilt.append(
            close_letter_gaps(counterpart, LAYOUT_DRIFT) if counterpart else close_letter_gaps(line)
        )

    return rebuilt


def _pdf_text(raw: bytes) -> str:
    from pypdf import PdfReader

    pages = []
    for page in PdfReader(io.BytesIO(raw)).pages:
        lines = (page.extract_text() or "").split("\n")
        # Layout mode is the slow read, so only a page that came out spaced pays for it.
        if any(looks_spaced_out(line) for line in lines):
            lines = _rejoin(lines, page)
        pages.append("\n".join(lines))
    return "\n".join(pages)


async def extract_text(file: UploadFile) -> str:
    kind = ALLOWED.get(file.content_type or "")
    if kind is None:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Upload a PDF, DOCX, TXT, or MD file"
        )

    raw = await file.read()
    if len(raw) > MAX_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File is larger than 5 MB")

    if kind == "txt":
        text = raw.decode("utf-8", errors="ignore")
    elif kind == "pdf":
        text = _pdf_text(raw)
    else:
        import docx

        document = docx.Document(io.BytesIO(raw))
        text = "\n".join(p.text for p in document.paragraphs)

    text = text.strip()
    if len(text) < 40:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "Could not read enough text from that file. Try pasting it instead.",
        )
    return text
