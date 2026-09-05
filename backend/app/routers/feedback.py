"""Public feedback form. Sends the note to FEEDBACK_TO_EMAIL via Resend."""

from __future__ import annotations

import ipaddress
import logging
import time
from collections import defaultdict, deque

import httpx
from fastapi import APIRouter, HTTPException, Request, status

from ..config import get_settings
from ..schemas import FeedbackIn, FeedbackOut

log = logging.getLogger(__name__)
router = APIRouter(prefix="/feedback", tags=["feedback"])

# Soft abuse brake for a public route. In-memory is enough while the product is small.
_WINDOW_S = 3600
_MAX_PER_WINDOW = 5
_hits: dict[str, deque[float]] = defaultdict(deque)
# How often the sweep below is allowed to run. Cheap enough to do often, and often enough
# that a burst of one-off keys does not sit in memory for an hour.
_SWEEP_S = 300
_swept_at = 0.0


def _public(address: str) -> bool:
    """Whether this looks like a real caller rather than a hop inside our own network."""
    try:
        parsed = ipaddress.ip_address(address)
    except ValueError:
        return False
    return not (parsed.is_private or parsed.is_loopback or parsed.is_link_local)


def _client_key(request: Request) -> str:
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


def _sweep(now: float) -> None:
    """Forget keys that have aged out.

    A bucket is only trimmed when the same key comes back, so without this `_hits` keeps one
    entry for every address it has ever seen and never gives the memory back.
    """
    global _swept_at
    if now - _swept_at < _SWEEP_S:
        return
    _swept_at = now
    for key in [k for k, bucket in _hits.items() if not bucket or now - bucket[-1] > _WINDOW_S]:
        del _hits[key]


def _rate_limit(key: str) -> None:
    now = time.monotonic()
    _sweep(now)
    bucket = _hits[key]
    while bucket and now - bucket[0] > _WINDOW_S:
        bucket.popleft()
    if len(bucket) >= _MAX_PER_WINDOW:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many comments from this network. Try again later.",
        )
    bucket.append(now)


@router.post("", response_model=FeedbackOut)
async def leave_feedback(body: FeedbackIn, request: Request) -> FeedbackOut:
    settings = get_settings()
    if not settings.resend_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Comments are not wired yet. Email us from the Contact page instead.",
        )

    _rate_limit(_client_key(request))

    message = body.message.strip()
    if not message:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Write a comment first.")

    reply = (body.replyEmail or "").strip() or None
    page = (body.page or "").strip() or "unknown"

    lines = [
        "New comment from DaResume",
        "",
        f"Page: {page}",
    ]
    if reply:
        lines.append(f"Reply to: {reply}")
    lines.extend(["", message])

    payload = {
        "from": settings.feedback_from_email,
        "to": [settings.feedback_to_email],
        "subject": f"DaResume comment ({page})",
        "text": "\n".join(lines),
    }
    if reply:
        payload["reply_to"] = reply

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {settings.resend_api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
    except httpx.HTTPError:
        log.exception("Resend request failed")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not send the comment. Try again in a moment.",
        ) from None

    if response.status_code >= 400:
        log.error("Resend rejected feedback: %s %s", response.status_code, response.text)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not send the comment. Try again in a moment.",
        )

    return FeedbackOut(status="sent")
