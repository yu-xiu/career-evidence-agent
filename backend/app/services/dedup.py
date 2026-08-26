"""Deciding whether a resume entry is already in Experience.

Three rules, in the order they are cheap:

1. A role is identified by employer plus dates, not by prose. Tailoring a resume rewrites
   the job title and the bullets, but nobody rewrites who they worked for or when.
2. Failing that, two entries whose bullets are largely the same lines are the same work.
3. Whatever survives both is compared by embedding, which is the only test that survives
   rewording. That one is in the agent, because it needs the database and an API call.

Rule 3 never decides on its own. See memory_duplicates.
"""

import re
from typing import Any

from .memory import normalize_title

# Share of the smaller entry's bullets that must line up before two entries are called the
# same piece of work.
BULLET_MATCH = 0.6

# Below this a line is a heading or a fragment, and short lines collide between projects
# that have nothing to do with each other.
MIN_BULLET_CHARS = 24

MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}

# An optional month name in front of a four digit year.
_DATE = re.compile(r"(?:([a-z]{3,9})\.?\s+)?((?:19|20)\d{2})")
_ONGOING = re.compile(r"\b(present|current|now|ongoing|today)\b")

# Far enough out to outlast any resume, used as the end of an open ended range.
_OPEN_END = 9999 * 12


def _month_index(year: int, month: int) -> int:
    return year * 12 + (month - 1)


def parse_period(text: str) -> tuple[int, int] | None:
    """Read a free text date range into (start, end) as month indices, inclusive.

    Resumes write dates every way there is: "Jan 2022 - Present", "2020-2022", "Summer
    2021". Rather than parse a grammar, pull out the years, attach a month where one is
    written next to one, and take the first and last as the ends of the range. Returns None
    when there is no year at all, which is the signal that this rule cannot decide.
    """
    lowered = text.lower()
    found = [
        (MONTHS.get((name or "")[:3]), int(year)) for name, year in _DATE.findall(lowered)
    ]
    if not found:
        return None

    start_month, start_year = found[0]
    start = _month_index(start_year, start_month or 1)

    if len(found) > 1:
        end_month, end_year = found[-1]
        # A range written without a month runs to the end of its year, so that "2020-2021"
        # and "Mar 2021 - Dec 2021" are seen to overlap.
        return start, _month_index(end_year, end_month or 12)

    if _ONGOING.search(lowered):
        return start, _OPEN_END
    return start, _month_index(start_year, 12)


def periods_overlap(a: str, b: str) -> bool | None:
    """Whether two date ranges cover a common month. None when either cannot be read.

    Strict on purpose: ranges that merely touch at an endpoint do not overlap. A promotion
    reads as "PM, Jan 2020 to Jun 2021" then "Senior PM, Jun 2021 to Present", and those
    are two real entries that must not be merged into one.
    """
    first, second = parse_period(a), parse_period(b)
    if first is None or second is None:
        return None
    return max(first[0], second[0]) < min(first[1], second[1])


def bullets(body: str) -> set[str]:
    """The lines of an entry, normalized enough to survive re-extraction of one resume."""
    lines = set()
    for raw in body.splitlines():
        line = " ".join(raw.strip().lstrip("-•*·—–").lower().split())
        if len(line) >= MIN_BULLET_CHARS:
            lines.add(line)
    return lines


class MyWorkIndex:
    """What is already in Experience, used to avoid filing the same work twice.

    Matching on the title alone was the original approach and it does not hold for
    projects, whose titles the model used to compose: the same work came back as "Data
    pipelines" one run and "ML data pipelines" the next. Nor does it hold for roles, in the
    other direction: an employer name is stable enough that matching on it alone merged two
    separate stints at the same company into one.
    """

    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._roles: list[tuple[str, str]] = []
        self._titles: set[tuple[str, str]] = set()
        self._bullets: list[tuple[str, set[str]]] = []
        for row in rows:
            self.add(
                row["kind"],
                row.get("title") or "",
                row.get("body") or "",
                row.get("metadata") or {},
            )

    def holds(self, kind: str, title: str, body: str, metadata: dict[str, Any]) -> bool:
        if kind == "experience":
            verdict = self._holds_role(title, str(metadata.get("period") or ""))
            if verdict is not None:
                return verdict
        elif (kind, normalize_title(title)) in self._titles:
            return True

        lines = bullets(body)
        if not lines:
            return False
        # Compared against the smaller side on purpose. One run splits an artifact across
        # two entries where the next merges them, and a subset is still the same work.
        return any(
            other and len(lines & other) / min(len(lines), len(other)) >= BULLET_MATCH
            for stored_kind, other in self._bullets
            if stored_kind == kind
        )

    def _holds_role(self, company: str, period: str) -> bool | None:
        """Same employer and overlapping dates is the same job. None means undecided.

        A definite False ends the matter rather than falling through to the bullet test,
        because non-overlapping dates at one employer is a promotion or a return, and those
        are two entries however similarly they are written.
        """
        name = normalize_title(company)
        seen = False
        for stored_name, stored_period in self._roles:
            if stored_name != name:
                continue
            seen = True
            overlap = periods_overlap(period, stored_period)
            # Neither side wrote readable dates, so employer alone has to carry it. Two
            # stints at one company are rarer than the same job read twice.
            if overlap is None or overlap:
                return True
        return False if seen else None

    def add(self, kind: str, title: str, body: str, metadata: dict[str, Any] | None = None) -> None:
        if kind == "experience":
            self._roles.append(
                (normalize_title(title), str((metadata or {}).get("period") or ""))
            )
        self._titles.add((kind, normalize_title(title)))
        self._bullets.append((kind, bullets(body)))
