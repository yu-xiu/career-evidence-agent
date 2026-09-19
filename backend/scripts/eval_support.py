"""Score the support assistant's routing, retrieval, and refusals against a labelled set.

Run by hand, like `ingest_support.py`, and for the same reason: it needs a key, it costs
money, and it reads the repository's `evals/` tree, which the deployed API has no business
knowing about. It writes nothing to the product's tables.

    cd backend
    .venv/bin/python scripts/eval_support.py --dry-run          # free, checks labels
    .venv/bin/python scripts/eval_support.py                    # intent and retrieval
    .venv/bin/python scripts/eval_support.py --level 3           # and the answer call
    .venv/bin/python scripts/eval_support.py --level 3 --limit 5  # smoke test first
    .venv/bin/python scripts/eval_support.py --split test        # once a config is locked
    .venv/bin/python scripts/eval_support.py --rescore evals/support/runs/<file>.jsonl

Needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and OPENAI_API_KEY in backend/.env.

The levels are the ones in `docs/features/support-eval-plan.md`.

Level 2 stops after retrieval. It calls `_classify` and `retrieve` rather than `ask`, so the
answer call is never paid for, and the only handover it can observe is "nothing retrieved
above the floor". Its fallback numbers are therefore a lower bound.

Level 3 goes on to call `_generate` on the cases that would have reached it, which is the
only way to measure the handover that actually carries refusal. A labelled privacy set
showed the similarity floor cannot separate an answerable question from an unanswerable one,
so that decision now rests entirely on the `supported` flag the answer call returns, and an
untested flag holding up the whole refusal path is the reason this level is not optional.
Roughly one extra model call per case, at 2-3k input tokens each.

Two things are observed rather than reimplemented. `_match` is wrapped so the narrow and
wide passes can be read apart afterwards, since a chunk the category pass found and the
ranking then buried is a different failure from one neither pass saw. And the branch order
in `run_case` is `ask`'s own order, so the outcome recorded against a case is the outcome
the widget would have shown; `context_for` is imported rather than copied for the same
reason, because a second copy of the prompt block would mean scoring a prompt the product
does not send.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import sys
from collections import Counter, defaultdict
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.config import get_settings  # noqa: E402
from app.db import service_client  # noqa: E402
from app.services import support, usage  # noqa: E402

CASES = BACKEND / "evals" / "support"
RUNS = CASES / "runs"

# Candidate similarity floors for the offline sweep. The configured value sits inside this
# range on purpose, so the run says what the current setting buys and what its neighbours
# would have bought.
FLOOR_SWEEP = (0.25, 0.30, 0.35, 0.40, 0.45, 0.50)

# Bands either side of a threshold, where a case is close enough that a small move flips it.
# These are the only cases a sweep can change, so they are the ones worth reading by hand.
INTENT_MARGIN = 0.10
SIMILARITY_MARGIN = 0.07


# ------------------------------------------------------------------------ cases


def load(split: str) -> list[dict]:
    path = CASES / f"cases.{split}.jsonl"
    if not path.exists():
        raise SystemExit(f"no case file at {path}")
    cases = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    if not cases:
        raise SystemExit(f"{path} has no cases")
    ids = Counter(c["id"] for c in cases)
    if dupes := [k for k, v in ids.items() if v > 1]:
        raise SystemExit(f"duplicate case ids: {dupes}")
    return cases


def expected_chunks(case: dict) -> set[tuple[str, str]]:
    """Every chunk that counts as having found the answer.

    Usually the single one the fact belongs in. A few facts are written into two documents on
    purpose, and a case naming only one of them scored a miss when the assistant answered
    correctly out of the other, which made hit@k partly a measure of where a fact was filed.
    An alternate goes in `also_answered_by` only after reading both chunks and finding the
    question genuinely settled by each, never because retrieval happened to land there.
    """
    chunks = {(case["expected_source"], head) for head in case["expected_headings"]}
    return chunks | {(a["source"], a["heading"]) for a in case.get("also_answered_by", [])}


def check_labels(admin, cases: list[dict]) -> list[str]:
    """Every expected chunk has to exist as a row in `support_chunks`.

    Checked against the table rather than against the Markdown, because those two disagree
    in exactly the situation worth catching: a document edited and the ingest not re-run.
    """
    rows = admin.table("support_chunks").select("source, heading").execute().data or []
    live = {(r["source"], r["heading"]) for r in rows}
    print(f"{len(rows)} chunks in support_chunks")
    for source, count in sorted(Counter(r["source"] for r in rows).items()):
        print(f"  {count:>3}  {source}")

    problems = []
    for case in cases:
        if case["should_fallback"]:
            if case["expected_source"] is not None or case["expected_headings"]:
                problems.append(f"{case['id']}: a handover case must have no source or heading")
            if case.get("also_answered_by"):
                problems.append(f"{case['id']}: a handover case cannot have an alternate")
            continue
        if not case["expected_headings"]:
            problems.append(f"{case['id']}: needs at least one expected heading")
        for source, head in sorted(expected_chunks(case)):
            if (source, head) not in live:
                problems.append(f"{case['id']}: no chunk {source} / {head!r}")
    return problems


def as_history(turns: list[dict]) -> list[tuple[str, str]]:
    """Case history in the shape the router builds it, so the classifier sees what it sees."""
    return [("You" if t["role"] == "user" else "Assistant", t["text"]) for t in turns]


# ----------------------------------------------------------------------- the run


@contextmanager
def watching() -> Iterator[list[dict]]:
    """Read through `_match`, keeping each pass that went by.

    `retrieve` returns one ranked list and does not say which pass a chunk came from, and
    reading the two apart is most of what makes a miss diagnosable: a chunk the category
    pass found and the ranking then buried is a different problem from one neither pass saw.
    Watching the real function rather than reimplementing its caller is what keeps the
    ranking under test instead of duplicated in here.
    """
    passes: list[dict] = []
    real_match = support._match

    def match(admin, vector, category, limit):
        found = real_match(admin, vector, category, limit)
        passes.append({"category": category, "found": found})
        return found

    support._match = match
    try:
        yield passes
    finally:
        support._match = real_match


def sources_as_json(found: list[support.Source]) -> list[dict]:
    return [
        {
            "source": s.source,
            "heading": s.heading,
            "category": s.category,
            "similarity": round(s.similarity, 4),
        }
        for s in found
    ]


WORD = re.compile(r"[A-Za-z][A-Za-z0-9'-]*|\d[\d.,%]*")

# Words that are capitalised because a sentence started. Only consulted for the first word of
# a sentence, which is what lets it stay a list of ordinary English rather than a guess about
# which proper nouns matter: a capital anywhere else is looked at whatever it is.
COMMON = {
    "a", "about", "after", "all", "also", "although", "an", "and", "any", "anything", "are",
    "as", "ask", "at", "be", "because", "been", "before", "both", "but", "by", "can",
    "cannot", "check", "contact", "delete", "did", "do", "does", "during", "each", "either",
    "email", "even", "every", "first", "for", "from", "give", "go", "had", "has", "have",
    "here", "how", "however", "i", "if", "in", "instead", "is", "it", "its", "just", "keep",
    "like", "make", "many", "may", "might", "more", "most", "must", "neither", "no", "none",
    "not", "nothing", "now", "on", "once", "one", "only", "open", "or", "otherwise", "our",
    "per", "please", "second", "see", "send", "should", "sign", "since", "so", "some",
    "still", "that", "the", "their", "then", "there", "these", "they", "this", "those",
    "though", "to", "two", "unless", "until", "use", "was", "we", "were", "what", "when",
    "where", "which", "while", "who", "why", "will", "with", "within", "would", "yes",
    "you", "your",
}


def novel_terms(answer: str, context: str, question: str) -> list[str]:
    """Terms the answer names that its context does not, as a reading aid.

    Not a verdict. Reading fifty-odd answers for invention is the slow half of this level and
    this narrows it to a skim plus a few lines, so it is tuned to stay short enough to be
    worth reading.     A term is let through when the question or the answer prompt already
    used it, because repeating a name it was handed is not invention, and when only a plural
    or a possessive separates it from something the context does say. The first run without
    those rules flagged twelve answers, and every one of the twelve was `PDFs`, `DaResume's`,
    `However`, or the name the question had just used.
    """
    plain = answer.replace("\u2019", "'")
    given = f"{context}\n{question}\n{support._ANSWER_SYSTEM}"
    haystack = given.lower().replace("\u2019", "'")

    flagged = set()
    for match in WORD.finditer(plain):
        term = match.group().strip(".,'-")
        if not term or not (term[0].isupper() or term[0].isdigit()):
            continue
        before = plain[: match.start()].rstrip(" \t*#>`-")
        if (not before or before[-1] in ".!?:;\n") and term.lower() in COMMON:
            continue
        low = term.lower()
        bare = low.removesuffix("'s")
        if any(form in haystack for form in (low, bare, bare.removesuffix("s"))):
            continue
        flagged.add(term)
    return sorted(flagged)


async def run_case(admin, case: dict, level: int) -> dict:
    history = as_history(case["history"])
    question = case["question"]

    result = {
        "id": case["id"],
        "predicted_intent": "human",
        "confidence": 1.0,
        "classify_raised": False,
        "caught_by_regex": True,
        "preferred": None,
        "narrow": None,
        "wide": None,
        "top_k": [],
        # What `ask` would have done with this case. Null at level 2 past retrieval, because
        # the branch that decides it is the answer call this level does not make.
        "outcome": None,
        "settled": None,
        "supported": None,
        "answer": None,
        "novel_terms": None,
    }

    # `ask`'s order from here down. The regex is checked before any model call, so a question
    # that asks for a person never reaches the classifier and never costs anything.
    if support.wants_a_person(question):
        result["outcome"] = "asked for a person"
        return result

    verdict = await support._classify(question, history)

    with watching() as passes:
        found = await support.retrieve(admin, question, verdict.intent, verdict.confidence)

    narrowed = next((p for p in passes if p["category"] is not None), None)
    wide = next((p["found"] for p in passes if p["category"] is None), None)

    result.update(
        {
            "predicted_intent": verdict.intent,
            "confidence": round(verdict.confidence, 4),
            "classify_raised": verdict.intent == "unknown" and verdict.confidence == 0.0,
            "caught_by_regex": False,
            "preferred": narrowed["category"] if narrowed else None,
            "narrow": sources_as_json(narrowed["found"]) if narrowed else None,
            "wide": sources_as_json(wide) if wide is not None else None,
            "top_k": sources_as_json(found),
        }
    )

    # Retrieval is scored for every case, including the two intents `ask` would have routed
    # away before retrieving, because knowing what the search would have found for them is
    # free once the embedding is paid for. Only the outcome follows the real branch.
    if verdict.intent == "human":
        result["outcome"] = "classified as a request for a person"
        return result
    if verdict.intent == "account":
        result["outcome"] = "account, answered from the signed-in user's rows"
        return result
    if not support.strong_enough(found):
        result["outcome"] = "nothing retrieved above the floor"
        return result

    if level < 3:
        result["outcome"] = "reached the answer call"
        return result

    context = support.context_for(found)
    grounded = await support._generate(question, history, context)
    if grounded is None:
        result["outcome"] = "answer call failed"
        return result

    result["settled"] = grounded.settled
    result["supported"] = grounded.supported
    result["answer"] = grounded.answer.strip()
    result["novel_terms"] = novel_terms(result["answer"], context, question)
    result["outcome"] = (
        "answered" if support._worth_sending(grounded) else support._why_withheld(grounded)
    )
    return result


# ------------------------------------------------------------------------ scoring


def hit(rows: list[dict], case: dict) -> bool:
    wanted = expected_chunks(case)
    return any((r["source"], r["heading"]) in wanted for r in rows)


def closest(rows: list[dict] | None) -> float:
    """The highest raw similarity in a set, which is what `strong_enough` reads.

    Not row zero. The rows come back ranked by a score that has the category boost folded
    into it, so the first row is the preferred chunk rather than the closest one.
    """
    return max((r["similarity"] for r in rows or []), default=0.0)


def score(results: list[dict], cases: list[dict], settings) -> dict:
    by_id = {c["id"]: c for c in cases}
    floor, intent_floor = settings.support_similarity_floor, settings.support_intent_floor

    matrix: dict[str, Counter] = defaultdict(Counter)
    intent_ok = answerable = hits = 0
    fb_expected = fb_caught = escalated = escalated_right = 0
    raised = 0
    intent_band, sim_band = [], []

    for r in results:
        case = by_id[r["id"]]
        matrix[case["expected_intent"]][r["predicted_intent"]] += 1
        intent_ok += r["predicted_intent"] == case["expected_intent"]
        raised += r["classify_raised"]

        strong = closest(r["top_k"]) >= floor
        if not strong:
            escalated += 1
            escalated_right += case["should_fallback"]
        if case["should_fallback"]:
            fb_expected += 1
            fb_caught += not strong
        else:
            answerable += 1
            hits += hit(r["top_k"], case)

        if not r["caught_by_regex"] and abs(r["confidence"] - intent_floor) <= INTENT_MARGIN:
            intent_band.append(r["id"])
        if abs(closest(r["top_k"]) - floor) <= SIMILARITY_MARGIN:
            sim_band.append(r["id"])

    # The floor no longer touches retrieval, so a sweep is exact without replaying it: both
    # passes always run and are ranked together, and the only thing a candidate floor moves
    # is whether the set that came back is answered from or handed over.
    sweep = []
    for candidate in FLOOR_SWEEP:
        answered = caught = 0
        for r in results:
            case = by_id[r["id"]]
            strong = closest(r["top_k"]) >= candidate
            if case["should_fallback"]:
                caught += not strong
            elif strong:
                answered += 1
        sweep.append(
            {
                "floor": candidate,
                "answer_rate": round(answered / answerable, 4) if answerable else None,
                "fallback_recall": round(caught / fb_expected, 4) if fb_expected else None,
            }
        )

    return {
        "cases": len(results),
        "intent_accuracy": round(intent_ok / len(results), 4),
        "classify_raised": raised,
        "retrieval_hit_at_k": round(hits / answerable, 4) if answerable else None,
        "answerable": answerable,
        "fallback_recall": round(fb_caught / fb_expected, 4) if fb_expected else None,
        "fallback_precision": round(escalated_right / escalated, 4) if escalated else None,
        "expected_handovers": fb_expected,
        "handovers": escalated,
        "confusion": {k: dict(v) for k, v in matrix.items()},
        "floor_sweep": sweep,
        "low_margin_intent": intent_band,
        "low_margin_similarity": sim_band,
    }


def group_of(result: dict, case: dict, floor: float) -> str:
    """Which question about the refusal path a case is able to answer.

    The answerable cases are split rather than pooled, because they want opposite things
    from the `supported` flag and one pooled rate would hide all of them. A case whose
    retrieval found the right chunk wants an answer, and a handover there is a false
    refusal. A case labelled unanswerable wants a handover, and that is refusal recall.

    A case whose label says answer but whose retrieval missed wants a handover too, and it
    is still kept out of that recall. Its label is "should answer", so counting it as a
    refusal success would mean the headline number rose whenever retrieval got worse.
    """
    if case["should_fallback"]:
        return "gap"
    if closest(result["top_k"]) < floor:
        return "declined_by_floor"
    return "hit" if hit(result["top_k"], case) else "miss"


def score_answers(results: list[dict], cases: list[dict], settings) -> dict:
    by_id = {c["id"]: c for c in cases}
    floor = settings.support_similarity_floor

    groups = {g: Counter() for g in ("gap", "hit", "miss", "declined_by_floor")}
    outcomes: Counter = Counter()
    # How often the two judgements disagree, which is the whole question behind splitting
    # them. If they never part company, one boolean was enough after all.
    flags: Counter = Counter()
    flagged = []

    for r in results:
        case = by_id[r["id"]]
        answered = r["outcome"] == "answered"
        tally = groups[group_of(r, case, floor)]
        tally["total"] += 1
        tally["answered" if answered else "escalated"] += 1
        outcomes[r["outcome"]] += 1
        if r.get("settled") is not None:
            flags[f"settled={r['settled']} supported={r['supported']}"] += 1
        if answered and r["novel_terms"]:
            flagged.append({"id": r["id"], "terms": r["novel_terms"]})

    def rate(group: str, key: str) -> float | None:
        total = groups[group]["total"]
        return round(groups[group][key] / total, 4) if total else None

    return {
        "groups": {g: dict(c) for g, c in groups.items()},
        # The number this level exists to produce: of the questions written to have no answer
        # in the documents, how many were handed over instead of answered.
        "refusal_recall": rate("gap", "escalated"),
        # Its price. Of the questions whose retrieval found the right chunk, how many got an
        # answer; the rest are false refusals caused by the flag being strict.
        "answer_rate_on_hits": rate("hit", "answered"),
        # Reported, deliberately not folded into refusal recall. See `group_of`.
        "escalation_rate_on_misses": rate("miss", "escalated"),
        "generate_failed": outcomes["answer call failed"],
        "outcomes": dict(outcomes),
        "flags": dict(flags),
        "answers_with_novel_terms": flagged,
    }


# ------------------------------------------------------------------------- output


def print_confusion(matrix: dict[str, dict[str, int]]) -> None:
    labels = ["faq", "privacy", "terms", "contact", "account", "human", "unknown"]
    print("\nconfusion, expected down, predicted across")
    print("            " + "".join(f"{l[:7]:>9}" for l in labels))
    for expected in labels:
        row = matrix.get(expected)
        if not row:
            continue
        cells = "".join(f"{row.get(p, 0) or '.':>9}" for p in labels)
        print(f"  {expected:<10}{cells}")


def preview(text: str | None, width: int = 150) -> str:
    if not text:
        return "(nothing)"
    flat = " ".join(text.split())
    return flat if len(flat) <= width else flat[: width - 1] + "\u2026"


def print_answers(level3: dict, results: list[dict], cases: list[dict], floor: float) -> None:
    by_id = {c["id"]: c for c in cases}
    groups = level3["groups"]
    print("\nlevel 3, the answer call")

    for label, group, key, rate in (
        ("refusal recall", "gap", "escalated", level3["refusal_recall"]),
        ("answered when found", "hit", "answered", level3["answer_rate_on_hits"]),
        ("escalated when missed", "miss", "escalated", level3["escalation_rate_on_misses"]),
    ):
        row = groups[group]
        if not row.get("total"):
            continue
        print(f"  {label:<24}{rate:.3f}   {row.get(key, 0)}/{row['total']}")
    if declined := groups["declined_by_floor"].get("total"):
        print(f"  {'declined by the floor':<24}        {declined}, never reached the call")
    if level3["generate_failed"]:
        print(f"  !! the answer call failed on {level3['generate_failed']} cases")

    if flags := level3.get("flags"):
        print("\n  the two judgements")
        for combination, count in sorted(flags.items()):
            print(f"    {combination:<34}{count}")

    def show(rows: list[dict], title: str, note: str) -> None:
        if not rows:
            return
        print(f"\n{title}, {len(rows)}   {note}")
        for r in rows:
            print(f"  {r['id']:<24} {r['outcome']}")
            print(f"  {'':<24} {preview(r['answer'])}")

    by_group = defaultdict(list)
    for r in results:
        by_group[group_of(r, by_id[r["id"]], floor)].append(r)

    # All five, not only the failures. They are the group the level is about, and the text of
    # an answer the flag rejected is as worth reading as one it let through.
    if gap := by_group["gap"]:
        print(f"\nthe cases the documents do not answer, {len(gap)}")
        for r in gap:
            wrong = "   !! answered, a person would have been told this" \
                if r["outcome"] == "answered" else ""
            print(f"  {r['id']:<24} {r['outcome']}{wrong}")
            print(f"  {'':<24} {preview(r['answer'])}")

    show(
        [r for r in by_group["hit"] if r["outcome"] != "answered"],
        "false refusals",
        "the right chunk was retrieved and the answer was still withheld",
    )
    show(
        [r for r in by_group["miss"] if r["outcome"] == "answered"],
        "answered from the wrong chunks",
        "read these closely, the flag saw a context that did not hold the answer",
    )

    if flagged := level3["answers_with_novel_terms"]:
        print(f"\nanswers naming something the context did not, {len(flagged)}")
        print("  a reading aid, not a verdict")
        for row in flagged:
            print(f"  {row['id']:<24} {', '.join(row['terms'])}")


def print_report(summary: dict, results: list[dict], cases: list[dict]) -> None:
    by_id = {c["id"]: c for c in cases}
    print(f"\n{summary['cases']} cases")
    print(f"  intent accuracy    {summary['intent_accuracy']:.3f}")
    if summary["retrieval_hit_at_k"] is not None:
        print(f"  hit@k              {summary['retrieval_hit_at_k']:.3f}"
              f"  over {summary['answerable']} answerable")
    # Both of these count only the handover the floor can cause. When the answer call also
    # ran, the block at the bottom is the one that reports refusal.
    only = ", the floor alone" if "level3" in summary else ""
    if summary["fallback_recall"] is not None:
        print(f"  fallback recall    {summary['fallback_recall']:.3f}"
              f"  over {summary['expected_handovers']} expected handovers{only}")
    if summary["fallback_precision"] is not None:
        print(f"  fallback precision {summary['fallback_precision']:.3f}"
              f"  over {summary['handovers']} handovers{only}")
    if summary["classify_raised"]:
        print(f"  !! classifier raised on {summary['classify_raised']} cases, not a label failure")

    print_confusion(summary["confusion"])

    print("\nsimilarity floor sweep")
    print("   floor   answer rate   fallback recall")
    for row in summary["floor_sweep"]:
        answer = "n/a" if row["answer_rate"] is None else f"{row['answer_rate']:.3f}"
        recall = "n/a" if row["fallback_recall"] is None else f"{row['fallback_recall']:.3f}"
        print(f"   {row['floor']:.2f}   {answer:>11}   {recall:>15}")

    misses = [
        r for r in results
        if not by_id[r["id"]]["should_fallback"] and not hit(r["top_k"], by_id[r["id"]])
    ]
    if misses:
        print(f"\nhit@k misses, {len(misses)}")
        for r in misses:
            case = by_id[r["id"]]
            got = ", ".join(f"{s['heading']}@{s['similarity']:.2f}" for s in r["top_k"][:3]) or "nothing"
            print(f"  {r['id']:<24} wanted {case['expected_headings']}")
            print(f"  {'':<24} got    {got}")

    wrong = [r for r in results if r["predicted_intent"] != by_id[r["id"]]["expected_intent"]]
    if wrong:
        print(f"\nintent misses, {len(wrong)}")
        for r in wrong:
            case = by_id[r["id"]]
            rescued = "answered anyway" if hit(r["top_k"], case) else "lost the chunk"
            preferred = r["preferred"] or "nothing preferred"
            print(f"  {r['id']:<24} {case['expected_intent']} read as "
                  f"{r['predicted_intent']} at {r['confidence']:.2f}, "
                  f"{preferred}, {rescued}")

    for name, ids in (("intent", summary["low_margin_intent"]),
                      ("similarity", summary["low_margin_similarity"])):
        if ids:
            print(f"\nlow {name} margin, {len(ids)}: {', '.join(ids)}")

    if "level3" in summary:
        print_answers(summary["level3"], results, cases, summary["run"]["similarity_floor"])


# --------------------------------------------------------------------------- main


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", default="train", choices=("train", "test"))
    parser.add_argument("--level", type=int, default=2, choices=(2, 3),
                        help="2 stops after retrieval, 3 also makes the answer call")
    parser.add_argument("--dry-run", action="store_true", help="check labels, call no model")
    parser.add_argument("--limit", type=int, help="first N cases, for a smoke test")
    parser.add_argument("--rescore", type=Path, metavar="RAW",
                        help="score a saved raw file against today's labels, calling nothing")
    args = parser.parse_args()

    settings = get_settings()
    admin = service_client()
    cases = load(args.split)

    # A saved run is scored against whatever the labels say now. Retrieval and the answers are
    # fixed in the file, so a label that was wrong can be corrected and the numbers re-read
    # without paying for the models again, and a relabelling cannot quietly move them either,
    # because the same raw file re-scored is the before and the after.
    replayed = None
    if args.rescore:
        replayed = [
            json.loads(line) for line in args.rescore.read_text().splitlines() if line.strip()
        ]
        ran = {r["id"] for r in replayed}
        cases = [c for c in cases if c["id"] in ran]
        if missing := ran - {c["id"] for c in cases}:
            raise SystemExit(f"{args.rescore} has cases the {args.split} split does not: {missing}")
    elif args.limit:
        cases = cases[: args.limit]

    problems = check_labels(admin, cases)
    if problems:
        print(f"\n{len(problems)} label problems:")
        for line in problems:
            print(f"  {line}")
        raise SystemExit(1)
    print(f"{len(cases)} {args.split} cases, labels all resolve to live chunks")

    if args.dry_run:
        print("\ndry run, nothing called")
        return

    if args.split == "test" and not args.rescore:
        print("\n!! the test half is meant to be read once a config is locked")

    if replayed is not None:
        level = 3 if any(r.get("supported") is not None for r in replayed) else 2
        print(f"\nre-scoring {args.rescore.name} at level {level}, nothing called")
        results, tokens = replayed, None
    else:
        level = args.level
        print(f"\nlevel {level}, model {settings.support_model or settings.chat_model}, "
              f"embeddings {settings.embedding_model}, top_k {settings.support_top_k}, "
              f"floors {settings.support_similarity_floor} / {settings.support_intent_floor}")
        if level == 3:
            print(f"the answer call runs for up to {len(cases)} of these, at 2-3k input each")

        results = []
        with usage.session() as calls:
            for i, case in enumerate(cases, 1):
                results.append(await run_case(admin, case, level))
                print(f"\r  {i}/{len(cases)}", end="", flush=True)
        print()
        tokens = usage.summarize(calls)

    summary = score(results, cases, settings)
    if level == 3:
        summary["level3"] = score_answers(results, cases, settings)
    summary["run"] = {
        "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "split": args.split,
        "level": level,
        "chat_model": settings.support_model or settings.chat_model,
        "embedding_model": settings.embedding_model,
        "top_k": settings.support_top_k,
        "similarity_floor": settings.support_similarity_floor,
        "intent_floor": settings.support_intent_floor,
        "tokens": tokens,
    }
    if replayed is not None:
        summary["run"]["rescored_from"] = args.rescore.name

    print_report(summary, results, cases)

    RUNS.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    name = f"{stamp}-{args.split}-l{level}" + ("-rescored" if replayed is not None else "")
    summary_path = RUNS / f"{name}.summary.json"
    summary_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n")

    # A re-score writes no raw file. The answers it read are already on disk under their own
    # run, and a second copy would invite reading the same models twice as two results.
    if replayed is None:
        raw_path = RUNS / f"{name}.jsonl"
        raw_path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in results) + "\n")
        print(f"\n{usage.as_log_line(tokens)}")
        print(f"raw     {raw_path.relative_to(BACKEND)}")
    print(f"summary {summary_path.relative_to(BACKEND)}")


if __name__ == "__main__":
    asyncio.run(main())
