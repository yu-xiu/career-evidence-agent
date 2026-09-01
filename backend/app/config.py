from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    # Optional: enables local HS256 token verification instead of a call to Supabase Auth.
    supabase_jwt_secret: str = ""

    openai_api_key: str = ""
    # Judgement work: extract, evaluate, follow-ups, verdict, interview scoring.
    # Resume ingestion also runs here: deciding what counts as a project needs judgement,
    # and the cheap tier either split every bullet into a project or found none at all.
    chat_model: str = "gpt-5.6-luna"
    # Reserved for the paid top tier: stricter evaluation and sharper follow-ups.
    premium_model: str = "gpt-5.6-terra"
    embedding_model: str = "text-embedding-3-small"
    embedding_dimensions: int = 1536

    allowed_origins: str = "http://localhost:5173"

    # Stripe Checkout. Empty means POST /billing/checkout returns 503.
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    stripe_price_beta_monthly: str = ""
    stripe_price_beta_quarterly: str = ""
    stripe_success_url: str = "http://localhost:5173/?billing=success"
    stripe_cancel_url: str = "http://localhost:5173/?billing=cancel"
    stripe_portal_return_url: str = "http://localhost:5173/"

    # Public comment widget. Empty RESEND_API_KEY means POST /feedback returns 503.
    resend_api_key: str = ""
    feedback_to_email: str = "admin@darluwinai.com"
    # Resend requires a verified from address. The onboarding address works for tests
    # to your own inbox. Switch to your domain once Resend verifies it.
    feedback_from_email: str = "DaResume <onboarding@resend.dev>"

    # Requirements scoring below this are sent to the user as a follow-up question.
    confidence_threshold: float = 0.6
    retrieval_top_k: int = 6
    max_requirements: int = 12

    # Cosine similarity above which an ingested project is treated as possibly the same
    # work as one already filed, and parked for the user to decide. Not a merge threshold:
    # nothing is merged without an answer, so the cost of setting this a little low is one
    # extra question, and the cost of setting it high is a duplicate.
    duplicate_similarity: float = 0.86

    @field_validator("feedback_from_email", "feedback_to_email", mode="before")
    @classmethod
    def _unquote(cls, value: object) -> object:
        """Drop wrapping quotes.

        A dotenv file strips them, a host dashboard does not, so `"Name <a@b.com>"`
        reaches Resend with the quotes attached and is rejected as malformed.
        """
        if isinstance(value, str):
            return value.strip().strip('"').strip("'").strip()
        return value

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    def model_for_tier(self, tier: str) -> str:
        return self.premium_model if tier == "max" else self.chat_model


@lru_cache
def get_settings() -> Settings:
    return Settings()
