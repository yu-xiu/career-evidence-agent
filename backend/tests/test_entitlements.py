"""Plan numbers the pricing page promises, and the month a cap is counted over. No network."""

from datetime import datetime, timedelta, timezone

from app.services.entitlements import (
    ACTION_NAMES,
    METERED_KINDS,
    PLANS,
    _month_slice_start,
    _shift_months,
    action_name,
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
