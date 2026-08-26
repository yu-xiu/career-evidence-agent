"""Checking that a rewrite only says what the resume already said.

The prompt asks the model not to invent. This module does not trust it. Three tests, all
decidable without a second opinion:

1. Provenance. `before` has to actually occur in the resume. A rewrite of a line the
   candidate never wrote is fabrication whatever it says.
2. Arithmetic. Every digit in `after` has to occur in `before`. Numbers are the most
   damaging thing to invent on a resume and the easiest to check, because a real one was
   already on the page. Placeholders like "[team size]" hold no digits and pass.
3. Leading the witness. A blank must not be the requirement wearing brackets. The first
   real run produced "Built OKR dashboards in Looker using [SQL and data modelling]",
   which passes tests 1 and 2 and is worse than either would have caught: it invents
   nothing itself and instead hands the candidate a sentence to lie in.

None of the three can tell whether a rewrite is good. They only bound how wrong it can be.
"""

import re

from ..agent.state import BulletRewrite

# Digit runs, so "12" is one token rather than two, and "3.5" survives as itself.
_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
_WORD = re.compile(r"[a-z0-9]+")
_PLACEHOLDER = re.compile(r"\[([^\]]+)\]")

# Share of a blank's words that may also appear in the requirement before the blank is
# judged to be restating it. Some overlap is unavoidable and fine: a requirement about
# dashboards and a blank asking "which dashboards" share a word without sharing intent.
ECHO_LIMIT = 0.6

# Words too common to count as evidence that a blank is echoing the requirement.
_STOP = {
    "a", "an", "and", "the", "of", "for", "to", "in", "on", "with", "at", "by", "or",
    "your", "you", "their", "its", "it", "this", "that", "these", "those", "s",
}


def _canonical(text: str) -> str:
    """Lowercased alphanumeric words, joined by single spaces.

    Punctuation and bullet glyphs go, because a model quoting a line back will drop a
    trailing period or turn an en dash into a hyphen, and failing it for that would throw
    away good rewrites. Words and digits are all that is compared.
    """
    return " ".join(_WORD.findall(text.lower()))


def invented_numbers(before: str, after: str) -> list[str]:
    """Numbers the rewrite states that its source line did not."""
    source = set(_NUMBER.findall(before))
    return [n for n in _NUMBER.findall(after) if n not in source]


def leading_blanks(requirement: str, after: str) -> list[str]:
    """Blanks that ask for the requirement rather than for a fact about the work.

    "[which metrics]" asks the candidate something only they can answer. "[SQL and data
    modelling]" asks them to agree with the job description, which is the one thing a
    resume line must never be shaped to do.
    """
    asked = {w for w in _WORD.findall(requirement.lower()) if w not in _STOP}
    if not asked:
        return []

    leading = []
    for blank in _PLACEHOLDER.findall(after):
        words = [w for w in _WORD.findall(blank.lower()) if w not in _STOP]
        if words and sum(w in asked for w in words) / len(words) >= ECHO_LIMIT:
            leading.append(blank)
    return leading


def verify(rewrites: list[BulletRewrite], resume_text: str) -> list[BulletRewrite]:
    """Keep the rewrites that are grounded in the resume, drop the rest silently.

    Dropping rather than flagging is deliberate. A suggestion the user has to audit is
    worse than no suggestion, because the whole promise of this tab is that everything in
    it is already true of them.
    """
    haystack = _canonical(resume_text)
    kept: list[BulletRewrite] = []
    seen: set[str] = set()

    for item in rewrites:
        source = _canonical(item.before)
        # A quote of a couple of words could match by accident and carry an unrelated
        # rewrite with it. A resume bullet is never this short.
        if len(source) < 20 or source not in haystack:
            continue
        if invented_numbers(item.before, item.after):
            continue
        if leading_blanks(item.requirement, item.after):
            continue
        # One rewrite per line. The prompt asks for this too, but two requirements landing
        # on the same bullet is exactly the case where it slips.
        if source in seen:
            continue
        seen.add(source)
        kept.append(item)

    return kept
