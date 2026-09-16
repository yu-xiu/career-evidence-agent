"""The abuse brake on the routes that cost money. No network.

The comment route sends mail and needs no account, so the address it holds responsible has
to be one the caller cannot choose, and the table of addresses has to give its memory back.
"""

import time

import pytest
from fastapi import HTTPException
from starlette.datastructures import Headers

from app.ratelimit import Limiter, client_key

# Routable addresses on purpose. Python's `is_private` also covers the documentation ranges
# (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24), so the usual example addresses would be
# skipped as internal hops and the tests would be testing the fallback instead.
CALLER = "93.184.216.34"
PEER = "8.8.4.4"

WINDOW_S = 3600
CEILING = 5


class Request:
    """Just enough of a Starlette request for `client_key`."""

    def __init__(self, forwarded: str | None = None, peer: str | None = PEER):
        self.headers = Headers({"x-forwarded-for": forwarded} if forwarded else {})
        self.client = type("C", (), {"host": peer})() if peer else None


@pytest.fixture
def limiter():
    return Limiter(max_per_window=CEILING, window_s=WINDOW_S, message="Slow down.")


def test_a_spoofed_first_hop_is_ignored():
    """The left of the list is whatever the caller typed. The right is what our proxy saw."""
    assert client_key(Request(forwarded=f"1.2.3.4, {CALLER}")) == CALLER


def test_one_proxy_setting_one_address_still_works():
    assert client_key(Request(forwarded=CALLER)) == CALLER


def test_a_private_hop_does_not_become_everybody_s_bucket():
    """A second proxy in front of us would otherwise collapse every caller into one key."""
    assert client_key(Request(forwarded=f"1.2.3.4, {CALLER}, 10.0.0.3")) == CALLER


def test_a_garbage_header_falls_back_to_the_peer():
    assert client_key(Request(forwarded="not-an-address")) == PEER


def test_no_header_and_no_peer_is_still_a_key():
    assert client_key(Request(forwarded=None, peer=None)) == "unknown"


def test_the_ceiling_holds_for_one_key(limiter):
    for _ in range(CEILING):
        limiter.check(CALLER)
    with pytest.raises(HTTPException) as raised:
        limiter.check(CALLER)
    assert raised.value.status_code == 429


def test_one_key_reaching_the_ceiling_does_not_stop_another(limiter):
    for _ in range(CEILING):
        limiter.check(CALLER)
    limiter.check(PEER)


def test_an_aged_out_key_is_forgotten_rather_than_kept_forever(limiter):
    """Without the sweep, the table keeps one entry per key it has ever seen."""
    limiter.check(CALLER)
    assert CALLER in limiter._hits

    # Far enough ahead that the entry is stale and the sweep is allowed to run.
    later = time.monotonic() + WINDOW_S + Limiter.SWEEP_S + 1
    limiter.sweep(later)
    assert limiter._hits == {}


def test_the_sweep_leaves_a_key_that_is_still_inside_its_window(limiter):
    limiter.check(CALLER)
    limiter.sweep(time.monotonic() + Limiter.SWEEP_S + 1)
    assert CALLER in limiter._hits


def test_two_routes_do_not_share_a_ceiling():
    """Each route holds its own table, so a busy comment box cannot mute the assistant."""
    comments = Limiter(max_per_window=1, window_s=WINDOW_S, message="Slow down.")
    questions = Limiter(max_per_window=1, window_s=WINDOW_S, message="Slow down.")
    comments.check(CALLER)
    questions.check(CALLER)
