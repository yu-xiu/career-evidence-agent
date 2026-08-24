"""Stripe Checkout entry.

The browser only sends `planId`. The user id comes from the JWT. Price ids stay on the
server so a client cannot swap in another Stripe product.
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, status

from ..auth import CurrentUser, get_current_user
from ..config import get_settings
from ..schemas import CheckoutIn, CheckoutOut

log = logging.getLogger(__name__)
router = APIRouter(prefix="/billing", tags=["billing"])

_PRICE_ATTR = {
    "beta_monthly": "stripe_price_beta_monthly",
    "beta_quarterly": "stripe_price_beta_quarterly",
}


@router.post("/checkout", response_model=CheckoutOut)
async def checkout(
    body: CheckoutIn,
    user: CurrentUser = Depends(get_current_user),
) -> CheckoutOut:
    settings = get_settings()
    # Stripe Session.create should stamp client_reference_id and metadata with user.id,
    # never with an id from the request body.
    log.info("checkout requested user=%s plan=%s", user.id, body.planId)
    if not settings.stripe_secret_key:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Checkout is not live yet. Stripe keys are not set.",
        )

    price_id = getattr(settings, _PRICE_ATTR[body.planId])
    if not price_id:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            f"No Stripe price is configured for {body.planId}.",
        )

    # Stripe SDK lands here: Session.create(mode="subscription", customer email from JWT,
    # line_items=[{price, quantity: 1}], success_url, cancel_url, client_reference_id=user.id,
    # metadata={"planId": body.planId, "userId": user.id}).
    raise HTTPException(
        status.HTTP_501_NOT_IMPLEMENTED,
        "Stripe Checkout is configured but the session create step is not wired yet.",
    )
