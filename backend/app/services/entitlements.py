"""What a person is allowed to do, and what they have already done.

Two rules shape this file.

The plan is read from `subscriptions`, never from the request. That table is written by
the service role only, so a browser holding its own JWT cannot promote itself.

Usage is counted from `usage_events` rather than from `analyses`. Counting the analyses
table would let anyone reset their quota by deleting old runs, and the run has already
cost real money by then. Events are insert only.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Literal

from fastapi import HTTPException, status
from supabase import Client

from ..db import service_client
from . import billing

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

# Same numbers as the pricing page. `analyses` is the only one the UI shows today.
# A None limit means no quota: `staff` is for maintenance and testing accounts, which have
# no Stripe subscription to read a plan from and must not be stopped by a cap.
PLANS: dict[str, dict] = {
    "free": {"name": "Free", "analyses": 2},
    "beta_monthly": {"name": "Beta Pro", "analyses": 20},
    "beta_quarterly": {"name": "Beta Pro", "analyses": 20},
    "staff": {"name": "Staff", "analyses": None},
}


@dataclass(frozen=True)
class Plan:
    id: PlanId
    name: str
    analyses_limit: int | None
    """None means unlimited."""
    period_start: datetime


def _month_start() -> datetime:
    now = datetime.now(timezone.utc)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def _parse(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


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

    # A paid plan is metered over the period Stripe is charging for. Free and staff have no
    # period of their own, so they count against the calendar month.
    metered = plan_id not in ("free", "staff")
    period_start = _parse(row.get("current_period_start")) if metered else None
    spec = PLANS[plan_id]
    return Plan(
        id=plan_id,  # type: ignore[arg-type]
        name=spec["name"],
        analyses_limit=spec["analyses"],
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

    Tied to the Stripe key rather than a flag of its own. Capping someone while there is no
    way to buy a bigger cap is a broken product, not a paywall, so a deployment with no keys
    counts usage and stops nobody.
    """
    return billing.is_live()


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


def analyses_quota(db: Client, user_id: str) -> Quota:
    plan = plan_for(db, user_id)
    return Quota(
        plan=plan,
        used=count(db, user_id, "analysis", plan.period_start),
        limit=plan.analyses_limit,
    )


def require_analysis(db: Client, user_id: str) -> None:
    """Refuse a scored run the plan does not cover.

    Called before the analysis row is written and before any model call, so a refused run
    costs nothing and leaves no half finished history behind.

    `Quota.reached` is the only place that decides, so what the account page counts down and
    what this route refuses can never drift apart.

    The 402 body names the plan and the counts. That is what lets the page the person was
    on offer the upgrade in place, instead of sending them off to compare plans while the
    job they were about to analyse is still sitting in the form.
    """
    quota = analyses_quota(db, user_id)
    if not quota.reached:
        return

    log.info("analysis refused user=%s plan=%s used=%s", user_id, quota.plan.id, quota.used)
    raise HTTPException(
        status.HTTP_402_PAYMENT_REQUIRED,
        {
            "code": "analysis_quota_reached",
            "message": (
                f"You have used all {quota.limit} free analyses this month."
                if quota.plan.id == "free"
                else f"You have used all {quota.limit} analyses in this billing period."
            ),
            "planId": quota.plan.id,
            "used": quota.used,
            "limit": quota.limit,
        },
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
