import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from .config import get_settings
from .routers import (
    account,
    analyses,
    applications,
    billing,
    feedback,
    interview,
    memory,
    support,
)
from .services import entitlements

logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)

settings = get_settings()
entitlements.warn_if_scaled_out()

# Both directions get a line, because both are a way to be wrong quietly. Caps off means
# every plan is unlimited. Caps on with no Stripe key means a capped account is shown an
# upgrade it cannot buy, which at least fails where somebody can see it.
if not settings.enforce_quotas:
    log.warning("ENFORCE_QUOTAS is off: every plan is unlimited and no cap will refuse anyone")
elif not settings.stripe_secret_key:
    log.warning(
        "quotas are enforced with no STRIPE_SECRET_KEY: a capped account cannot buy a bigger "
        "cap, and POST /billing/checkout returns 503"
    )

app = FastAPI(title="DaResume API", version="0.1.0")


class CrashesAsJson(BaseHTTPMiddleware):
    """Turn an unhandled exception into an ordinary 500 response.

    Without this, Starlette's own error handler sits outside CORSMiddleware, so the 500 it
    writes carries no Access-Control-Allow-Origin header. The browser then refuses to read
    the response and reports "Failed to fetch", which looks like the server is unreachable
    and hides the real error completely. Answering from inside the CORS layer means the
    frontend sees a real status code and the log stays the place to find the cause.
    """

    async def dispatch(self, request: Request, call_next):
        try:
            return await call_next(request)
        except Exception:
            log.exception("unhandled error on %s %s", request.method, request.url.path)
            return JSONResponse({"detail": "Internal server error"}, status_code=500)


# Added before CORS on purpose. add_middleware puts the most recently added outermost, so
# CORS wraps this one and gets to stamp its headers on the 500 above.
app.add_middleware(CrashesAsJson)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(memory.router)
app.include_router(analyses.router)
app.include_router(interview.router)
app.include_router(applications.router)
app.include_router(account.router)
app.include_router(billing.router)
app.include_router(feedback.router)
app.include_router(support.router)


@app.get("/healthz", tags=["ops"])
def healthz() -> dict[str, str]:
    return {"status": "ok"}
