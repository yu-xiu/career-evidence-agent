import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .routers import account, analyses, applications, followups, interview, memory

logging.basicConfig(level=logging.INFO)

settings = get_settings()

app = FastAPI(title="DaResume API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(memory.router)
app.include_router(analyses.router)
app.include_router(followups.router)
app.include_router(interview.router)
app.include_router(applications.router)
app.include_router(account.router)


@app.get("/healthz", tags=["ops"])
def healthz() -> dict[str, str]:
    return {"status": "ok"}
