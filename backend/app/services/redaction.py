"""Strip direct identifiers before any text reaches the LLM.

Skills and achievements are what the agent needs; a phone number never is.
"""

import re

_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "[email]"),
    (re.compile(r"(?<!\d)(\+?\d[\d\s().-]{7,}\d)(?!\d)"), "[phone]"),
    (re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[id]"),
    (
        re.compile(
            r"\b\d{1,5}\s+[A-Z][a-zA-Z]*\s+"
            r"(Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct)\b\.?",
        ),
        "[address]",
    ),
    (re.compile(r"\bhttps?://(www\.)?linkedin\.com/\S+"), "[linkedin]"),
]


def redact(text: str) -> str:
    for pattern, replacement in _PATTERNS:
        text = pattern.sub(replacement, text)
    return text
