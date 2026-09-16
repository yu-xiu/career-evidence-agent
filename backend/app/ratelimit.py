"""A soft abuse brake for routes that cost money on every call.

In-memory is enough while the product runs on one instance, which `render.yaml` pins for
the same reason `entitlements.one_at_a_time` does. A second instance gives each process
its own table and every ceiling here doubles, so move this to Postgres before scaling out.
"""

from __future__ import annotations

import ipaddress
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status


def _public(address: str) -> bool:
    """Whether this looks like a real caller rather than a hop inside our own network."""
    try:
        parsed = ipaddress.ip_address(address)
    except ValueError:
        return False
    return not (parsed.is_private or parsed.is_loopback or parsed.is_link_local)


def client_key(request: Request) -> str:
    """The address to hold responsible for this request.

    Read from the right, not the left. Each proxy appends the address it heard from, so the
    left of `X-Forwarded-For` is whatever the caller typed and the right is what our own
    proxy saw. Keying on the left let one client look like a new network on every request,
    which made the ceiling below no ceiling at all. Private hops are skipped so that a
    second proxy in front of us does not collapse every caller into one shared bucket.
    """
    forwarded = request.headers.get("x-forwarded-for") or ""
    for part in reversed([p.strip() for p in forwarded.split(",") if p.strip()]):
        if _public(part):
            return part
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


class Limiter:
    """How many times one key may do something inside a rolling window."""

    # How often the sweep is allowed to run. Cheap enough to do often, and often enough
    # that a burst of one-off keys does not sit in memory for a whole window.
    SWEEP_S = 300

    def __init__(self, max_per_window: int, window_s: float, message: str):
        self.max_per_window = max_per_window
        self.window_s = window_s
        self.message = message
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._swept_at = 0.0

    def sweep(self, now: float) -> None:
        """Forget keys that have aged out.

        A bucket is only trimmed when the same key comes back, so without this the table
        keeps one entry for every key it has ever seen and never gives the memory back.
        """
        if now - self._swept_at < self.SWEEP_S:
            return
        self._swept_at = now
        stale = [
            key
            for key, bucket in self._hits.items()
            if not bucket or now - bucket[-1] > self.window_s
        ]
        for key in stale:
            del self._hits[key]

    def check(self, key: str) -> None:
        """Record one use, or refuse it with a 429."""
        now = time.monotonic()
        self.sweep(now)
        bucket = self._hits[key]
        while bucket and now - bucket[0] > self.window_s:
            bucket.popleft()
        if len(bucket) >= self.max_per_window:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=self.message,
            )
        bucket.append(now)

    def reset(self) -> None:
        self._hits.clear()
        self._swept_at = 0.0
