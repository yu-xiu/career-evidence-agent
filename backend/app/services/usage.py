"""Per-run token accounting.

One analysis fans out into roughly two dozen model calls, and until now every one of them
threw its `usage` away. That left no way to answer the only question that matters for
pricing: of the cost of a run, how much is input, how much is generated output, and how
much is reasoning the user never sees. Those three want opposite fixes, so guessing is
worse than useless.

A run opens a `session()`, every call inside records against it, and the caller reads the
breakdown at the end. Recording outside a session is a no-op, so nothing has to change for
callers that do not care.
"""

from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any, Iterator

# A list rather than a running total, because asyncio.gather copies the context into each
# task. Copies share this list object, so appends from parallel calls all land here, while
# rebinding the variable itself inside a task would be invisible to the parent.
_calls: ContextVar[list["Call"] | None] = ContextVar("llm_usage_calls", default=None)


@dataclass(frozen=True)
class Call:
    label: str
    model: str
    input_tokens: int
    output_tokens: int
    """Billed output, which on reasoning models already includes `reasoning_tokens`."""
    reasoning_tokens: int
    cached_tokens: int
    """Part of `input_tokens` that hit the prompt cache and so bills at a discount."""


@contextmanager
def session() -> Iterator[list[Call]]:
    calls: list[Call] = []
    token = _calls.set(calls)
    try:
        yield calls
    finally:
        _calls.reset(token)


def record(label: str, model: str, raw: Any) -> None:
    """Note one call. `raw` is the SDK usage object, which may be missing or partial."""
    calls = _calls.get()
    if calls is None or raw is None:
        return
    prompt_details = getattr(raw, "prompt_tokens_details", None)
    output_details = getattr(raw, "completion_tokens_details", None)
    calls.append(
        Call(
            label=label,
            model=model,
            input_tokens=getattr(raw, "prompt_tokens", 0) or 0,
            output_tokens=getattr(raw, "completion_tokens", 0) or 0,
            reasoning_tokens=getattr(output_details, "reasoning_tokens", 0) or 0,
            cached_tokens=getattr(prompt_details, "cached_tokens", 0) or 0,
        )
    )


def summarize(calls: list[Call]) -> dict[str, Any]:
    """Totals plus a per-label split, small enough to store on the analysis row."""
    by_label: dict[str, dict[str, int]] = {}
    for call in calls:
        bucket = by_label.setdefault(
            call.label,
            {"calls": 0, "input": 0, "output": 0, "reasoning": 0, "cached": 0},
        )
        bucket["calls"] += 1
        bucket["input"] += call.input_tokens
        bucket["output"] += call.output_tokens
        bucket["reasoning"] += call.reasoning_tokens
        bucket["cached"] += call.cached_tokens

    return {
        "calls": len(calls),
        "input": sum(c.input_tokens for c in calls),
        "output": sum(c.output_tokens for c in calls),
        "reasoning": sum(c.reasoning_tokens for c in calls),
        "cached": sum(c.cached_tokens for c in calls),
        "by_node": by_label,
    }


def as_log_line(totals: dict[str, Any]) -> str:
    """One greppable line, so the numbers are readable without opening the database."""
    inputs = totals["input"]
    cached_pct = round(100 * totals["cached"] / inputs) if inputs else 0
    output = totals["output"]
    reasoning_pct = round(100 * totals["reasoning"] / output) if output else 0
    # Input and output split per node, because they carry very different prices and the
    # node that dominates one may not dominate the other.
    nodes = " ".join(
        f"{label}={stats['calls']}x {stats['input']}in/{stats['output']}out"
        for label, stats in sorted(
            totals["by_node"].items(),
            key=lambda kv: kv[1]["input"] + kv[1]["output"],
            reverse=True,
        )
    )
    return (
        f"tokens calls={totals['calls']} in={inputs} (cached {cached_pct}%) "
        f"out={output} (reasoning {reasoning_pct}%) | {nodes}"
    )
