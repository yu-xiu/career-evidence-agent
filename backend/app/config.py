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
    # Reading a screenshot of the person's own work. Empty falls back to `chat_model`,
    # which is the normal case: the escape hatch is for a deployment whose chat model
    # cannot take an image, where the whole route would otherwise fail.
    vision_model: str = ""
    embedding_model: str = "text-embedding-3-small"
    embedding_dimensions: int = 1536

    # A model call has to fail in bounded time. An analysis is one synchronous request and
    # the evaluate step runs twelve calls inside it, so a single stuck call holds the whole
    # thing open. The SDK defaults to a 600 second read timeout, which for this shape of
    # request is the same as no timeout at all.
    #
    # `llm_timeout_seconds` bounds one attempt. `llm_max_retries` is the SDK's own default,
    # named here so a future release cannot change the retry budget under us. Three attempts
    # can outrun the deadline, which is deliberate: `llm_deadline_seconds` is the ceiling on
    # one logical call, and retries fit inside it if there is room.
    llm_timeout_seconds: float = 45.0
    llm_max_retries: int = 2
    llm_deadline_seconds: float = 90.0

    allowed_origins: str = "http://localhost:5173"

    # Whether a plan's caps bite. On unless it is turned off on purpose, which is for a
    # deployment with no way to buy a bigger cap: capping someone at 2 runs while Checkout is
    # dead is a broken product, not a paywall.
    #
    # Deliberately not derived from `stripe_secret_key`, which is what it used to be. That
    # read well and failed open: one empty env var turned every plan into unlimited, usage
    # kept counting, nothing errored, and the only evidence was the model bill. A missing key
    # now breaks Checkout, which is loud, instead of the caps, which was silent.
    enforce_quotas: bool = True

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

    # Support assistant. Empty `support_model` falls back to `chat_model`, which is the
    # normal case: the escape hatch is for pointing answering a FAQ at something cheaper
    # than the model that scores a resume.
    support_model: str = ""
    support_top_k: int = 4
    # Cosine similarity a retrieved chunk has to clear before the assistant will answer
    # from it at all. A guard against a question no document touches, and nothing more.
    #
    # It used to be 0.35 and used to carry the refusal decision. A labelled privacy set
    # showed it cannot: questions the documents answer landed between 0.22 and 0.65, and
    # the five written to be unanswerable landed between 0.37 and 0.48, which is wholly
    # inside that range rather than beside it. At 0.35 every unanswerable question was
    # answered and seven answerable ones were declined. No value separates them, because
    # similarity measures what a chunk is about and refusal is a question about what it
    # supports. That decision belongs to the groundedness check in `_generate`. This number
    # only has to sit under the answerable band, where it costs one case in fifty-five.
    support_similarity_floor: float = 0.25
    # Added to a chunk's similarity when its category matches the classified intent, which
    # is what makes the label a ranking preference rather than a filter.
    #
    # The label used to filter retrieval outright, and a wrong label then cost every chunk
    # in the right file: hit@4 was 0.36 on the questions the classifier mislabelled. Ranking
    # both passes together with this boost puts that at 0.71 and lifts the whole privacy set
    # from 0.69 to 0.86. On that set 0.05 is too small to reorder anything, and 0.20 is
    # strong enough to be a filter again.
    support_category_boost: float = 0.10
    # Below this, the classifier's label is not trusted enough to prefer its category, and
    # the question is answered from an unfiltered search.
    support_intent_floor: float = 0.5
    # Turns of conversation carried into the next question.
    support_max_history: int = 6
    # Questions one account may ask in an hour. The route is behind sign-in, so this is a
    # brake on a stuck client or a bored user, not on an anonymous flood.
    support_max_per_hour: int = 40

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
