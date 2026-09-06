"""What a person is allowed to do, and what they have already done.

Two rules shape this file.

The plan is read from `subscriptions`, never from the request. That table is written by
the service role only, so a browser holding its own JWT cannot promote itself.

Usage is counted from `usage_events` rather than from `analyses`. Counting the analyses
table would let anyone reset their quota by deleting old runs, and the run has already
cost real money by then. Events are insert only.
"""

from __future__ import annotations

import asyncio
import logging
import os
from calendar import monthrange
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Literal

from fastapi import HTTPException, status
from supabase import Client

from ..config import get_settings
from ..db import service_client

log = logging.getLogger(__name__)

PlanId = Literal["free", "beta_monthly", "beta_quarterly", "staff"]
UsageKind = Literal[
    "analysis",
    "rewrite",
    "workspace_scan",
    "interview_set",
    "interview_score",
    "interview_topics",
    "prep_plan",
    "screenshot_read",
]

# Same numbers as the pricing page, keyed by the usage kind each action records.
#
# A kind that is absent from a plan's `limits` has no cap. That is what "included" means on
# the paid cards: Beta Pro buys analyses by the month and everything on demand comes with
# it. `staff` is for maintenance and testing accounts, which have no Stripe subscription to
# read a plan from and must not be stopped by anything.
#
# `interview_topics` and `prep_plan` are capped nowhere on purpose. No plan on the pricing
# page names a number for them, and a cap the page never promised would refuse work the
# person was never told was rationed.
METERED_KINDS: tuple[UsageKind, ...] = (
    "analysis",
    "rewrite",
    "workspace_scan",
    "interview_set",
    "interview_score",
    "screenshot_read",
)

PLANS: dict[str, dict] = {
    "free": {
        "name": "Free",
        "limits": {
            "analysis": 2,
            "rewrite": 2,
            "workspace_scan": 2,
            "interview_set": 2,
            "interview_score": 3,
            # Generous next to the others because the constraint is not the model bill. One
            # read costs about half an analysis. It carries a number so the route can refuse
            # a loop: four 8 MB images per call, read synchronously, would saturate the API
            # long before it cost anything.
            "screenshot_read": 8,
        },
    },
    "beta_monthly": {"name": "Beta Pro", "limits": {"analysis": 200}},
    "beta_quarterly": {"name": "Beta Pro", "limits": {"analysis": 250}},
    "staff": {"name": "Staff", "limits": {}},
}

# What one of each action is called in the sentence the user reads. Singular, plural.
ACTION_NAMES: dict[str, tuple[str, str]] = {
    "analysis": ("analysis", "analyses"),
    "rewrite": ("resume rewrite", "resume rewrites"),
    "workspace_scan": ("Evidence Agent scan", "Evidence Agent scans"),
    "interview_set": ("interview set", "interview sets"),
    "interview_score": ("answer score", "answer scores"),
    "interview_topics": ("topic sort", "topic sorts"),
    "prep_plan": ("prep plan", "prep plans"),
    "screenshot_read": ("screenshot read", "screenshot reads"),
}


def action_name(kind: UsageKind, count: int) -> str:
    singular, plural = ACTION_NAMES.get(kind, (kind, kind))
    return singular if count == 1 else plural


@dataclass(frozen=True)
class Plan:
    id: PlanId
    name: str
    limits: dict[str, int]
    """Cap per usage kind. A missing key means that action has no cap on this plan."""
    period_start: datetime

    def limit_for(self, kind: UsageKind) -> int | None:
        """None means unlimited."""
        return self.limits.get(kind)

    @property
    def analyses_limit(self) -> int | None:
        return self.limit_for("analysis")


def _month_start() -> datetime:
    now = datetime.now(timezone.utc)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def _shift_months(anchor: datetime, months: int) -> datetime:
    """`anchor` moved forward by whole months, counted from the anchor every time.

    Shifting from the anchor rather than from the previous result is what stops a period
    that starts on the 31st from walking backwards: Jan 31 goes to Feb 28 and then to
    Mar 31, not to Mar 28.
    """
    total = anchor.month - 1 + months
    year = anchor.year + total // 12
    month = total % 12 + 1
    return anchor.replace(year=year, month=month, day=min(anchor.day, monthrange(year, month)[1]))


def _month_slice_start(period_start: datetime) -> datetime:
    """The start of the month inside a billing period that today falls in.

    Every cap on the pricing page is worded per month, including the quarterly plan. Its
    Stripe period is three months long, so counting from `current_period_start` would hand
    someone one month of analyses to spread over a quarter. The window is therefore a month
    anchored on the billing date, which also self corrects a `current_period_start` the
    webhook has not refreshed yet.
    """
    now = datetime.now(timezone.utc)
    months = 0
    while _shift_months(period_start, months + 1) <= now:
        months += 1
    return _shift_months(period_start, months)


def _parse(value: str | None) -> datetime | None:
    """A stored timestamp, always UTC aware.

    The column is `timestamptz`, so a value read back through the API carries an offset. The
    fallback is for a row written by hand: the window maths compares against `now`, and one
    naive datetime in that comparison would raise rather than mismeter.
    """
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def plan_for(db: Client, user_id: str) -> Plan:
    """The caller's plan. Free when there is no row, or when Stripe says they lapsed."""
    found = (
        db.table("subscriptions")
        .select("plan_id, plan_status, current_period_start")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
        .data
    )
    row = found[0] if found else {}
    plan_id = row.get("plan_id") or "free"
    if row.get("plan_status") != "active" and found:
        plan_id = "free"
    if plan_id not in PLANS:
        plan_id = "free"

    # Every cap is worded per month. A paid plan counts from its billing date, so the month
    # a person gets is the month they are paying for. Free and staff have no billing date of
    # their own and count against the calendar month.
    metered = plan_id not in ("free", "staff")
    billed_from = _parse(row.get("current_period_start")) if metered else None
    period_start = _month_slice_start(billed_from) if billed_from else None
    spec = PLANS[plan_id]
    return Plan(
        id=plan_id,  # type: ignore[arg-type]
        name=spec["name"],
        limits=dict(spec["limits"]),
        period_start=period_start or _month_start(),
    )


def count(db: Client, user_id: str, kind: UsageKind, since: datetime) -> int:
    result = (
        db.table("usage_events")
        .select("id", count="exact")
        .eq("user_id", user_id)
        .eq("kind", kind)
        .gte("created_at", since.isoformat())
        .execute()
    )
    return result.count if result.count is not None else len(result.data or [])


def enforced() -> bool:
    """Whether a cap bites at all.

    A setting of its own, defaulting to on. This used to be `bool(stripe_secret_key)`, which
    said the right thing (do not cap someone who has no way to buy a bigger cap) in a way
    that failed open: one empty env var turned every plan into unlimited, usage kept counting,
    nothing errored, and the bill was the only evidence. Turning caps off is now something a
    deployment has to say out loud, and `main` logs a line either way at startup.
    """
    return get_settings().enforce_quotas


@dataclass(frozen=True)
class Quota:
    """What one kind of billable action has left in the current period."""

    plan: Plan
    used: int
    limit: int | None
    """None means no quota."""

    @property
    def left(self) -> int | None:
        """How many are still covered. None means nothing is stopping the next one."""
        if self.limit is None or not enforced():
            return None
        return max(0, self.limit - self.used)

    @property
    def reached(self) -> bool:
        return self.left == 0


def quota_for(db: Client, user_id: str, kind: UsageKind) -> Quota:
    plan = plan_for(db, user_id)
    return Quota(
        plan=plan,
        used=count(db, user_id, kind, plan.period_start),
        limit=plan.limit_for(kind),
    )


def analyses_quota(db: Client, user_id: str) -> Quota:
    return quota_for(db, user_id, "analysis")


def require(db: Client, user_id: str, kind: UsageKind) -> None:
    """Refuse a billable action the plan does not cover.

    Every caller runs this before its model call, so a refused action costs nothing. The
    analysis route also runs it before the row is written, so a refused run leaves no half
    finished history behind. The routes that cache their result on a row check the cache
    first, because reopening work already paid for must stay free even at zero left.

    `Quota.reached` is the only place that decides, so what the account page counts down and
    what a route refuses can never drift apart.

    The 402 body names the plan, the action, and the counts. That is what lets the page the
    person was standing on offer the upgrade in place, instead of sending them off to
    compare plans while the work they asked for is still on screen.
    """
    quota = quota_for(db, user_id, kind)
    if not quota.reached:
        return

    log.info("%s refused user=%s plan=%s used=%s", kind, user_id, quota.plan.id, quota.used)
    limit = quota.limit
    named = action_name(kind, limit or 0)
    raise HTTPException(
        status.HTTP_402_PAYMENT_REQUIRED,
        {
            "code": f"{kind}_quota_reached",
            "message": (
                f"You have used all {limit} free {named} this month."
                if quota.plan.id == "free"
                else f"You have used all {limit} {named} this month."
            ),
            "planId": quota.plan.id,
            "kind": kind,
            "used": quota.used,
            "limit": limit,
        },
    )


class _Gate:
    """One person's lock for one kind, and a count of who still holds a reference to it."""

    def __init__(self) -> None:
        self.lock = asyncio.Lock()
        self.holders = 0


_gates: dict[tuple[str, str], _Gate] = {}


@asynccontextmanager
async def one_at_a_time(user_id: str, kind: UsageKind) -> AsyncIterator[None]:
    """Hold one person's billable action of one kind, and refuse a second while it runs.

    `require` counts rows that do not exist until an action has succeeded, so the window
    between the check and the count going up is the whole action, not the moment around the
    insert. Fifty requests that arrive together therefore all count zero and all run, which
    makes the ceiling the caller's concurrency rather than the number on their plan.

    Refusing rather than queueing is deliberate. A queue of fifty would each wait out the
    runs ahead of it and park fifty connections on one instance to do it. The page starts one
    of these at a time, so the only thing this turns away is a double submit or a script.

    This is in process, which is only enough because the API runs as a single uvicorn worker
    in a single instance (see `render.yaml`). `warn_if_scaled_out` is the tripwire for the day
    that stops being true. The version that does not care how many processes there are is an
    advisory lock in Postgres around the count and the insert together.
    """
    key = (user_id, kind)
    gate = _gates.get(key)
    if gate is None:
        gate = _gates[key] = _Gate()
    # Counted before the first await, so a second arrival is guaranteed to find this same
    # entry, and whoever leaves last can drop it instead of the table growing per person.
    gate.holders += 1
    try:
        if gate.lock.locked():
            log.info("%s refused user=%s: one is already running", kind, user_id)
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                f"One {action_name(kind, 1)} is already running. Wait for it to finish.",
            )
        async with gate.lock:
            yield
    finally:
        gate.holders -= 1
        if gate.holders == 0:
            _gates.pop(key, None)


def warn_if_scaled_out() -> None:
    """Say so at startup when the gate above cannot do its job.

    `one_at_a_time` keeps its table in one process. Two workers each get their own, so a cap
    goes back to being enforced once per worker. This catches the worker case only: nothing
    in the environment tells us how many instances Render is running, so that part is a note
    on `startCommand` in `render.yaml`.
    """
    workers = (os.environ.get("WEB_CONCURRENCY") or "").strip()
    if workers and workers != "1":
        log.warning(
            "WEB_CONCURRENCY=%s: quota gating is per process, so concurrent requests can pass "
            "a cap once more than one worker is serving them",
            workers,
        )


def record(user_id: str, kind: UsageKind, analysis_id: str | None = None) -> None:
    """Note one billable action, after it succeeded.

    Uses the service role because `usage_events` is read only for the caller. A failure
    here must not fail the request the user already paid for, so it is logged and dropped.
    """
    try:
        service_client().table("usage_events").insert(
            {"user_id": user_id, "kind": kind, "analysis_id": analysis_id}
        ).execute()
    except Exception:
        log.exception("could not record %s usage for user=%s", kind, user_id)
