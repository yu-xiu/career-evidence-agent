"""Stripe Checkout, the customer portal, and the webhook that records what was bought.

The browser only ever sends a plan id. The user id comes from the JWT, and the price comes
from settings, so a client cannot check out against a price we did not choose or write a
subscription for somebody else.
"""

import logging

import stripe
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from ..auth import CurrentUser, get_current_user
from ..config import get_settings
from ..schemas import CheckoutIn, CheckoutOut, PortalOut
from ..services import billing

log = logging.getLogger(__name__)
router = APIRouter(prefix="/billing", tags=["billing"])


@router.post("/checkout", response_model=CheckoutOut)
async def checkout(
    body: CheckoutIn,
    user: CurrentUser = Depends(get_current_user),
) -> CheckoutOut:
    settings = get_settings()
    log.info("checkout requested user=%s plan=%s", user.id, body.planId)
    if not billing.is_live():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Checkout is not live yet. Stripe keys are not set.",
        )

    price_id = billing.price_for(body.planId)
    if not price_id:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            f"No Stripe price is configured for {body.planId}.",
        )

    params: dict = {
        "mode": "subscription",
        "line_items": [{"price": price_id, "quantity": 1}],
        "success_url": settings.stripe_success_url,
        "cancel_url": settings.stripe_cancel_url,
        # Both, because the session carries the reference and the subscription created from
        # it carries the metadata. The webhook may see either object first.
        "client_reference_id": user.id,
        "metadata": {"userId": user.id, "planId": body.planId},
        "subscription_data": {"metadata": {"userId": user.id, "planId": body.planId}},
    }
    # Reuse the customer we already have so a second purchase does not create a duplicate.
    customer_id = billing.customer_id_for(user.id)
    if customer_id:
        params["customer"] = customer_id
    elif user.email:
        params["customer_email"] = user.email

    try:
        session = billing.client().checkout.sessions.create(params=params)
    except stripe.StripeError as exc:
        log.exception("stripe checkout failed user=%s plan=%s", user.id, body.planId)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "Stripe could not start checkout. Try again.",
        ) from exc

    if not session.url:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Stripe returned no checkout URL.")
    return CheckoutOut(url=session.url, planId=body.planId)


@router.post("/portal", response_model=PortalOut)
async def portal(user: CurrentUser = Depends(get_current_user)) -> PortalOut:
    """Open the Stripe Customer Portal so the person can change or cancel a subscription."""
    settings = get_settings()
    log.info("billing portal requested user=%s", user.id)
    if not billing.is_live():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "The billing portal is not live yet. Stripe keys are not set.",
        )

    # The customer id is read from our own table, never from the browser.
    customer_id = billing.customer_id_for(user.id)
    if not customer_id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "There is no subscription to manage on this account yet.",
        )

    try:
        session = billing.client().billing_portal.sessions.create(
            params={"customer": customer_id, "return_url": settings.stripe_portal_return_url}
        )
    except stripe.StripeError as exc:
        log.exception("stripe portal failed user=%s", user.id)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "Stripe could not open the billing portal. Try again.",
        ) from exc

    return PortalOut(url=session.url)


@router.post("/webhook", include_in_schema=False)
async def webhook(
    request: Request,
    stripe_signature: str | None = Header(default=None, alias="Stripe-Signature"),
) -> dict[str, str]:
    """Record what Stripe says happened.

    No `get_current_user` here: Stripe is the caller, not a signed in browser. The
    signature check is what makes the body trustworthy, so a missing secret is a hard fail
    rather than a route that accepts anything.
    """
    settings = get_settings()
    if not settings.stripe_webhook_secret:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Webhooks are not live yet. STRIPE_WEBHOOK_SECRET is not set.",
        )

    payload = await request.body()
    try:
        event = stripe.Webhook.construct_event(
            payload, stripe_signature or "", settings.stripe_webhook_secret
        )
    except (ValueError, stripe.SignatureVerificationError) as exc:
        log.warning("rejected stripe webhook: %s", exc)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid Stripe signature") from exc

    kind = event["type"]
    obj = event["data"]["object"]
    log.info("stripe webhook %s id=%s", kind, obj.get("id"))

    if kind == "checkout.session.completed":
        _on_checkout(obj)
    elif kind in ("customer.subscription.updated", "customer.subscription.deleted"):
        _on_subscription(obj)

    # Anything else is acknowledged and dropped. Returning 200 stops Stripe from retrying
    # events we deliberately do not handle.
    return {"status": "ok"}


def _on_checkout(session: dict) -> None:
    user_id = billing.user_id_from(session)
    if not user_id:
        log.warning("checkout session %s has no user id", session.get("id"))
        return

    subscription_id = session.get("subscription")
    plan_id = (session.get("metadata") or {}).get("planId")
    period_start = None
    period_end = None
    status_value = "active"

    # The session says who paid. The subscription says for what and until when, so read it
    # back rather than trusting the plan id we sent ourselves.
    if subscription_id and billing.is_live():
        try:
            subscription = billing.client().subscriptions.retrieve(subscription_id)
            plan_id = billing.plan_for_price(billing.price_id_from(subscription)) or plan_id
            status_value = billing.status_for(subscription.get("status"))
            period_start = subscription.get("current_period_start")
            period_end = subscription.get("current_period_end")
        except stripe.StripeError:
            log.exception("could not read subscription %s", subscription_id)

    billing.save(
        user_id,
        customer_id=session.get("customer"),
        subscription_id=subscription_id,
        plan_id=plan_id,
        status=status_value,
        period_start=period_start,
        period_end=period_end,
    )


def _on_subscription(subscription: dict) -> None:
    user_id = billing.user_id_from(subscription)
    if not user_id:
        log.warning("subscription %s has no user id", subscription.get("id"))
        return

    canceled = subscription.get("status") in ("canceled", "incomplete_expired")
    plan_id = billing.plan_for_price(billing.price_id_from(subscription))
    billing.save(
        user_id,
        customer_id=subscription.get("customer"),
        subscription_id=subscription.get("id"),
        # A canceled subscription keeps its price. Falling back to free is what makes the
        # account lose the paid quota instead of keeping it forever.
        plan_id="free" if canceled else plan_id,
        status=billing.status_for(subscription.get("status")),
        period_start=subscription.get("current_period_start"),
        period_end=subscription.get("current_period_end"),
    )
