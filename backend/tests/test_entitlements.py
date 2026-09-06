"""Plan numbers the pricing page promises, and the month a cap is counted over. No network."""

from datetime import datetime, timedelta, timezone

import pytest

from app.config import Settings, get_settings
from app.services.entitlements import (
    ACTION_NAMES,
    METERED_KINDS,
    PLANS,
    Plan,
    Quota,
    _month_slice_start,
    _month_start,
    _shift_months,
    action_name,
    enforced,
)


def test_free_on_demand_caps_match_the_pricing_page():
    limits = PLANS["free"]["limits"]
    assert limits["analysis"] == 2
    assert limits["rewrite"] == 2
    assert limits["workspace_scan"] == 2
    assert limits["interview_set"] == 2
    assert limits["interview_score"] == 3
    assert limits["screenshot_read"] == 8


def test_paid_plans_cap_analyses_only():
    assert PLANS["beta_monthly"]["limits"] == {"analysis": 200}
    assert PLANS["beta_quarterly"]["limits"] == {"analysis": 250}


def test_staff_has_no_caps():
    assert PLANS["staff"]["limits"] == {}


def test_metered_kinds_are_the_ones_the_page_names():
    assert METERED_KINDS == (
        "analysis",
        "rewrite",
        "workspace_scan",
        "interview_set",
        "interview_score",
        "screenshot_read",
    )
    for kind in METERED_KINDS:
        assert kind in ACTION_NAMES


def test_uncapped_kinds_stay_out_of_every_plan():
    """A kind the pricing page names no number for must not appear in a plan's limits."""
    for kind in ("interview_topics", "prep_plan"):
        assert kind not in METERED_KINDS
        for plan in PLANS.values():
            assert kind not in plan["limits"]


def test_action_name_picks_plural_past_one():
    assert action_name("rewrite", 1) == "resume rewrite"
    assert action_name("rewrite", 2) == "resume rewrites"
    assert action_name("workspace_scan", 2) == "Evidence Agent scans"
    assert action_name("interview_set", 2) == "interview sets"


def test_shift_months_counts_from_the_anchor():
    anchor = datetime(2026, 1, 31, 9, 0, tzinfo=timezone.utc)
    # February is short, so the anchor day is clamped, and March gets it back rather than
    # inheriting February's 28th.
    assert _shift_months(anchor, 1) == datetime(2026, 2, 28, 9, 0, tzinfo=timezone.utc)
    assert _shift_months(anchor, 2) == datetime(2026, 3, 31, 9, 0, tzinfo=timezone.utc)
    assert _shift_months(anchor, 12) == datetime(2027, 1, 31, 9, 0, tzinfo=timezone.utc)


def test_a_quarterly_period_is_counted_one_month_at_a_time():
    now = datetime.now(timezone.utc)
    # Two months into a three month period. The window has to be the month they are in, or
    # a quarterly plan would get one month of analyses to spread over the whole quarter.
    billed_from = _shift_months(now, -2) - timedelta(hours=1)
    start = _month_slice_start(billed_from)
    assert start == _shift_months(billed_from, 2)
    assert start <= now
    assert _shift_months(start, 1) > now


def test_a_fresh_period_is_its_own_window():
    now = datetime.now(timezone.utc)
    billed_from = now - timedelta(days=1)
    assert _month_slice_start(billed_from) == billed_from


# ------------------------------------------------------- whether a cap bites at all


def settings_with(monkeypatch, **env: str) -> None:
    """Rebuild `Settings` from the environment. `get_settings` is cached, so clear it."""
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    get_settings.cache_clear()


@pytest.fixture(autouse=True)
def fresh_settings():
    yield
    get_settings.cache_clear()


def test_caps_bite_by_default():
    """The default has to be the safe one. This used to depend on a Stripe key being set.

    `_env_file=None` so the answer is the declared default rather than whatever the local
    `.env` happens to say.
    """
    assert Settings(_env_file=None).enforce_quotas is True


def test_an_empty_stripe_key_does_not_turn_caps_off(monkeypatch):
    """The regression this exists for.

    Enforcement was `bool(stripe_secret_key)`, so one empty env var made every plan unlimited
    with no error and nothing in the log. Losing the key has to break buying, not capping.
    """
    settings_with(monkeypatch, STRIPE_SECRET_KEY="", ENFORCE_QUOTAS="true")
    assert enforced() is True


def test_caps_can_still_be_turned_off_on_purpose(monkeypatch):
    """A deployment with no working Checkout should not wall anyone."""
    settings_with(monkeypatch, ENFORCE_QUOTAS="false")
    assert enforced() is False


def test_nothing_is_left_to_refuse_when_caps_are_off(monkeypatch):
    settings_with(monkeypatch, ENFORCE_QUOTAS="false")
    plan = Plan(id="free", name="Free", limits={"analysis": 2}, period_start=_month_start())
    quota = Quota(plan=plan, used=99, limit=2)
    assert quota.left is None
    assert quota.reached is False


def test_a_cap_is_reached_when_caps_are_on(monkeypatch):
    settings_with(monkeypatch, ENFORCE_QUOTAS="true")
    plan = Plan(id="free", name="Free", limits={"analysis": 2}, period_start=_month_start())
    assert Quota(plan=plan, used=2, limit=2).reached is True
    assert Quota(plan=plan, used=1, limit=2).left == 1
