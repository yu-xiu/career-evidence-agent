"""Public feedback form. Sends the note to FEEDBACK_TO_EMAIL via Resend."""

from __future__ import annotations

import logging

import httpx
from fastapi import APIRouter, HTTPException, Request, status

from ..config import get_settings
from ..ratelimit import Limiter, client_key
from ..schemas import FeedbackIn, FeedbackOut

log = logging.getLogger(__name__)
router = APIRouter(prefix="/feedback", tags=["feedback"])

# This route sends mail and needs no account, so the key has to be one the caller cannot
# choose. `client_key` is what makes that true.
_limiter = Limiter(
    max_per_window=5,
    window_s=3600,
    message="Too many comments from this network. Try again later.",
)


@router.post("", response_model=FeedbackOut)
async def leave_feedback(body: FeedbackIn, request: Request) -> FeedbackOut:
    settings = get_settings()
    if not settings.resend_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Comments are not wired yet. Email us from the Contact page instead.",
        )

    _limiter.check(client_key(request))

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
