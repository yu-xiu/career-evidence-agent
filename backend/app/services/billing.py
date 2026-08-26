"""Stripe access and the write path for `subscriptions`.

Two rules shape this file.

Price ids live in settings, never in the request. The browser sends a plan id, and the
server decides what that costs. Otherwise a client could check out against any price in
the account.

`subscriptions` is written here with the service role, only from data Stripe gave us.
A webhook is verified before it reaches this module, and Checkout carries our own user id
in `client_reference_id`, so the row can never be steered by the browser.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

import stripe

from ..config import get_settings
from ..db import service_client

log = logging.getLogger(__name__)

PLAN_PRICE_SETTING = {
    "beta_monthly": "stripe_price_beta_monthly",
    "beta_quarterly": "stripe_price_beta_quarterly",
}


def is_live() -> bool:
    return bool(get_settings().stripe_secret_key)


def client() -> stripe.StripeClient:
    return stripe.StripeClient(get_settings().stripe_secret_key)


def price_for(plan_id: str) -> str:
    return getattr(get_settings(), PLAN_PRICE_SETTING[plan_id], "")


def plan_for_price(price_id: str | None) -> str | None:
    """Reverse of `price_for`, so a webhook can name the plan it just heard about."""
    if not price_id:
        return None
    for plan_id, attr in PLAN_PRICE_SETTING.items():
        if getattr(get_settings(), attr, "") == price_id:
            return plan_id
    return None


def customer_id_for(user_id: str) -> str | None:
    """The Stripe customer we already made for this user, if any.

    Returns None when the lookup fails. Checkout then falls back to creating a customer,
    which is a duplicate at worst. Refusing to sell because a cache read failed is worse.
    """
    try:
        found = (
            service_client()
            .table("subscriptions")
            .select("stripe_customer_id")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
            .data
        )
    except Exception:
        log.exception("could not read stripe customer for user=%s", user_id)
        return None
    return (found[0].get("stripe_customer_id") if found else None) or None


def _moment(value: Any) -> str | None:
    if not value:
        return None
    return datetime.fromtimestamp(int(value), tz=timezone.utc).isoformat()


def save(
    user_id: str,
    *,
    customer_id: str | None = None,
    subscription_id: str | None = None,
    plan_id: str | None = None,
    status: str | None = None,
    period_start: Any = None,
    period_end: Any = None,
) -> None:
    """Upsert the cached Stripe state for one user. Only given fields are written.

    A staff row is left alone. Staff is granted by hand for maintenance accounts, and a
    stray Stripe event must not quietly demote one to a paid plan.
    """
    admin = service_client()
    existing = (
        admin.table("subscriptions")
        .select("plan_id")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
        .data
    )
    if existing and existing[0].get("plan_id") == "staff":
        log.info("skipping stripe update for staff user=%s", user_id)
        return

    row: dict[str, Any] = {"user_id": user_id, "updated_at": datetime.now(timezone.utc).isoformat()}
    if customer_id:
        row["stripe_customer_id"] = customer_id
    if subscription_id:
        row["stripe_subscription_id"] = subscription_id
    if plan_id:
        row["plan_id"] = plan_id
    if status:
        row["plan_status"] = status
    start = _moment(period_start)
    if start:
        row["current_period_start"] = start
    end = _moment(period_end)
    if end:
        row["current_period_end"] = end

    admin.table("subscriptions").upsert(row, on_conflict="user_id").execute()


# Stripe has more states than the three the table allows. Anything that is not clearly
# paid and not clearly gone is treated as past_due, which reads as Free until it recovers.
_STATUS = {
    "active": "active",
    "trialing": "active",
    "past_due": "past_due",
    "unpaid": "past_due",
    "incomplete": "past_due",
    "incomplete_expired": "canceled",
    "canceled": "canceled",
    "paused": "canceled",
}


def status_for(stripe_status: str | None) -> str:
    return _STATUS.get(stripe_status or "", "past_due")


def user_id_from(obj: dict[str, Any]) -> str | None:
    """Our own user id, as stamped on the Checkout session or the subscription."""
    metadata = obj.get("metadata") or {}
    return obj.get("client_reference_id") or metadata.get("userId")


def price_id_from(subscription: dict[str, Any]) -> str | None:
    items = ((subscription.get("items") or {}).get("data")) or []
    if not items:
        return None
    return ((items[0].get("price") or {}).get("id")) or None
