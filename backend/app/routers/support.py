"""Ask Dar Bot: one question in, one grounded answer or a handover out.

Behind sign-in on purpose. The assistant can read this account's plan and usage, which is
only meaningful for a caller we can identify, and a model call on a public route is a bill
anyone can run up. A signed-out visitor gets the comment form instead.

Nothing is stored. The question, the retrieved text, and the answer live for the length of
the request. The conversation is held in the browser tab and sent back with the next
question, so closing the tab is what ends it.
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from ..auth import CurrentUser, get_current_user
from ..config import get_settings
from ..db import service_client, user_client
from ..ratelimit import Limiter
from ..schemas import SupportAskIn, SupportAskOut
from ..services import support

log = logging.getLogger(__name__)
router = APIRouter(prefix="/support", tags=["support"])

_limiter = Limiter(
    max_per_window=get_settings().support_max_per_hour,
    window_s=3600,
    message="That is a lot of questions in one hour. Try again later, or email support.",
)


@router.post("/ask", response_model=SupportAskOut)
async def ask(
    body: SupportAskIn,
    user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(user_client),
) -> SupportAskOut:
    question = body.question.strip()
    if not question:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Ask a question first.")

    # Keyed on the account, not the address. The route is already behind a verified token,
    # and one office behind one address should not be one bucket.
    _limiter.check(user.id)

    history = [("You" if turn.role == "user" else "Assistant", turn.text) for turn in body.history]

    # The documentation is shared and the browser cannot read it, so that lookup runs under
    # the service role. Anything about this person goes through `db`, which carries their
    # own token and so is still answered under RLS.
    reply = await support.ask(service_client(), db, user.id, question, history)

    return SupportAskOut(answer=reply.text, escalate=reply.escalate, intent=reply.intent)
