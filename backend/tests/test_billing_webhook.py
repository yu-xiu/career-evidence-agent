"""What a Stripe webhook is allowed to write. No network, no database.

Two rules are worth a test of their own, because neither is easy to catch by hand. A
completed Checkout session is not always a paid one, and webhook events are neither ordered
nor delivered once, so the handler must read the subscription back rather than trust the
payload it was handed.
"""

from typing import Any
from unittest.mock import patch

import stripe

from app.routers import billing as router


def subscription(status: str = "active", price: str = "price_monthly") -> dict[str, Any]:
    return {
        "id": "sub_1",
        "status": status,
        "customer": "cus_1",
        "items": {"data": [{"price": {"id": price}}]},
        "current_period_start": 1_700_000_000,
        "current_period_end": 1_702_678_400,
    }


class Recorder:
    """Stands in for `services.billing`, keeping the pure helpers and faking the rest."""

    def __init__(self, remote: dict[str, Any] | None = None, fails: bool = False):
        self.remote = remote
        self.fails = fails
        self.saved: list[dict[str, Any]] = []

    def __enter__(self):
        def save(user_id: str, **fields: Any) -> None:
            self.saved.append({"user_id": user_id, **fields})

        def retrieve(subscription_id: str) -> dict[str, Any]:
            if self.fails:
                raise stripe.StripeError("boom")
            return self.remote or {}

        fake_client = type("C", (), {"subscriptions": type("S", (), {"retrieve": staticmethod(retrieve)})})
        self.patches = [
            patch.object(router.billing, "save", save),
            patch.object(router.billing, "is_live", lambda: True),
            patch.object(router.billing, "client", lambda: fake_client),
            # The real one reads price ids out of settings, which a test has none of.
            patch.object(
                router.billing,
                "plan_for_price",
                lambda price_id: "beta_monthly" if price_id == "price_monthly" else None,
            ),
        ]
        for item in self.patches:
            item.start()
        return self

    def __exit__(self, *exc: Any) -> None:
        for item in self.patches:
            item.stop()

    @property
    def only(self) -> dict[str, Any]:
        assert len(self.saved) == 1, self.saved
        return self.saved[0]


# ------------------------------------------------------------------------ checkout


def test_an_unpaid_session_does_not_grant_a_plan():
    """Stripe completes the session when the order is placed, not when the money lands."""
    with Recorder(subscription()) as rec:
        router._on_checkout(
            {
                "id": "cs_1",
                "client_reference_id": "user_1",
                "customer": "cus_1",
                "subscription": "sub_1",
                "payment_status": "unpaid",
                "metadata": {"userId": "user_1", "planId": "beta_monthly"},
            }
        )
    assert rec.only == {"user_id": "user_1", "customer_id": "cus_1"}
    assert "plan_id" not in rec.only
    assert "status" not in rec.only


def test_a_paid_session_records_the_plan_stripe_reports():
    with Recorder(subscription()) as rec:
        router._on_checkout(
            {
                "id": "cs_1",
                "client_reference_id": "user_1",
                "customer": "cus_1",
                "subscription": "sub_1",
                "payment_status": "paid",
                "metadata": {"userId": "user_1", "planId": "beta_quarterly"},
            }
        )
    # Quarterly in the metadata, monthly on the price. The price wins, because the metadata is
    # only an echo of what the browser asked for.
    assert rec.only["plan_id"] == "beta_monthly"
    assert rec.only["status"] == "active"
    assert rec.only["period_start"] == 1_700_000_000


def test_a_free_trial_session_still_grants_the_plan():
    with Recorder(subscription(status="trialing")) as rec:
        router._on_checkout(
            {
                "id": "cs_1",
                "client_reference_id": "user_1",
                "subscription": "sub_1",
                "payment_status": "no_payment_required",
                "metadata": {"userId": "user_1"},
            }
        )
    assert rec.only["plan_id"] == "beta_monthly"
    assert rec.only["status"] == "active"


def test_nothing_is_written_when_the_subscription_cannot_be_read():
    """Guessing sells access nobody paid for. Stripe retries, so silence is the safe answer."""
    with Recorder(fails=True) as rec:
        router._on_checkout(
            {
                "id": "cs_1",
                "client_reference_id": "user_1",
                "subscription": "sub_1",
                "payment_status": "paid",
                "metadata": {"userId": "user_1", "planId": "beta_monthly"},
            }
        )
    assert rec.saved == []


def test_a_session_with_no_user_id_is_dropped():
    with Recorder(subscription()) as rec:
        router._on_checkout({"id": "cs_1", "payment_status": "paid", "subscription": "sub_1"})
    assert rec.saved == []


# -------------------------------------------------------------------- subscription


def test_a_canceled_subscription_falls_back_to_free():
    with Recorder(subscription(status="canceled")) as rec:
        router._on_subscription(
            {"id": "sub_1", "status": "canceled", "metadata": {"userId": "user_1"}}
        )
    assert rec.only["plan_id"] == "free"
    assert rec.only["status"] == "canceled"


def test_a_stale_active_event_cannot_revive_a_canceled_plan():
    """The regression this file exists for.

    Stripe retries for days and does not order deliveries, so an update generated before a
    cancellation can arrive after it. The payload says active; Stripe says canceled.
    """
    with Recorder(subscription(status="canceled")) as rec:
        router._on_subscription(
            {
                "id": "sub_1",
                "status": "active",
                "customer": "cus_1",
                "items": {"data": [{"price": {"id": "price_monthly"}}]},
                "metadata": {"userId": "user_1"},
            }
        )
    assert rec.only["status"] == "canceled"
    assert rec.only["plan_id"] == "free"


def test_an_unclear_stripe_state_reads_as_lapsed():
    with Recorder(subscription(status="past_due")) as rec:
        router._on_subscription(
            {"id": "sub_1", "status": "past_due", "metadata": {"userId": "user_1"}}
        )
    assert rec.only["status"] == "past_due"
    # The plan id stays, so the row still remembers what they bought. `plan_for` is what
    # reads a non-active status as Free.
    assert rec.only["plan_id"] == "beta_monthly"
