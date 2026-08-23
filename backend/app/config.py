from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    # Optional: enables local HS256 token verification instead of a call to Supabase Auth.
    supabase_jwt_secret: str = ""

    openai_api_key: str = ""
    chat_model: str = "gpt-4o-mini"
    embedding_model: str = "text-embedding-3-small"
    embedding_dimensions: int = 1536

    allowed_origins: str = "http://localhost:5173"
    # Requirements scoring below this are sent to the user as a follow-up question.
    confidence_threshold: float = 0.6
    retrieval_top_k: int = 6
    max_requirements: int = 12

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
