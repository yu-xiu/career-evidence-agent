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

from supabase import Client

from ..db import service_client

log = logging.getLogger(__name__)

PlanId = Literal["free", "beta_monthly", "beta_quarterly", "staff"]
UsageKind = Literal[
    "analysis", "rewrite", "workspace_scan", "interview_set", "interview_score", "prep_plan"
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
