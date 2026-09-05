"""The abuse brake on the public comment route. No network.

The route sends mail and needs no account, so the address it holds responsible has to be one
the caller cannot choose, and the table of addresses has to give its memory back.
"""

import time

import pytest
from fastapi import HTTPException
from starlette.datastructures import Headers

from app.routers import feedback


# Routable addresses on purpose. Python's `is_private` also covers the documentation ranges
# (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24), so the usual example addresses would be
# skipped as internal hops and the tests would be testing the fallback instead.
CALLER = "93.184.216.34"
PEER = "8.8.4.4"


class Request:
    """Just enough of a Starlette request for `_client_key`."""

    def __init__(self, forwarded: str | None = None, peer: str | None = PEER):
        self.headers = Headers({"x-forwarded-for": forwarded} if forwarded else {})
        self.client = type("C", (), {"host": peer})() if peer else None


@pytest.fixture(autouse=True)
def empty_table():
    feedback._hits.clear()
    feedback._swept_at = 0.0
    yield
    feedback._hits.clear()


def test_a_spoofed_first_hop_is_ignored():
    """The left of the list is whatever the caller typed. The right is what our proxy saw."""
    assert feedback._client_key(Request(forwarded=f"1.2.3.4, {CALLER}")) == CALLER


def test_one_proxy_setting_one_address_still_works():
    assert feedback._client_key(Request(forwarded=CALLER)) == CALLER


def test_a_private_hop_does_not_become_everybody_s_bucket():
    """A second proxy in front of us would otherwise collapse every caller into one key."""
    assert feedback._client_key(Request(forwarded=f"1.2.3.4, {CALLER}, 10.0.0.3")) == CALLER


def test_a_garbage_header_falls_back_to_the_peer():
    assert feedback._client_key(Request(forwarded="not-an-address")) == PEER


def test_no_header_and_no_peer_is_still_a_key():
    assert feedback._client_key(Request(forwarded=None, peer=None)) == "unknown"


def test_the_ceiling_holds_for_one_key():
    for _ in range(feedback._MAX_PER_WINDOW):
        feedback._rate_limit(CALLER)
    with pytest.raises(HTTPException) as raised:
        feedback._rate_limit(CALLER)
    assert raised.value.status_code == 429


def test_an_aged_out_key_is_forgotten_rather_than_kept_forever():
    """Without the sweep, `_hits` keeps one entry per address it has ever seen."""
    feedback._rate_limit(CALLER)
    assert CALLER in feedback._hits

    # Far enough ahead that the entry is stale and the sweep is allowed to run.
    later = time.monotonic() + feedback._WINDOW_S + feedback._SWEEP_S + 1
    feedback._sweep(later)
    assert feedback._hits == {}


def test_the_sweep_leaves_a_key_that_is_still_inside_its_window():
    feedback._rate_limit(CALLER)
    feedback._sweep(time.monotonic() + feedback._SWEEP_S + 1)
    assert CALLER in feedback._hits
