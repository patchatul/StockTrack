from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Read from environment variables / backend/.env. Never commit .env."""

    supabase_url: str
    supabase_publishable_key: str
    supabase_secret_key: str | None = None
    database_url: str
    allowed_origins: str = "http://localhost:5173,http://localhost:4173"
    rate_limit_per_minute: int = 300
    # Free market-data keys (optional: Yahoo Finance is used as a backup without a key)
    finnhub_api_key: str | None = None
    tiingo_api_key: str | None = None
    enable_docs: bool = True

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @field_validator("supabase_url")
    @classmethod
    def _strip_slash(cls, v: str) -> str:
        return v.rstrip("/")

    @field_validator("supabase_publishable_key")
    @classmethod
    def _not_secret(cls, v: str) -> str:
        if v.startswith("sb_secret_"):
            raise ValueError("SUPABASE_PUBLISHABLE_KEY contains a secret key. Use the publishable key.")
        return v

    @field_validator("supabase_secret_key")
    @classmethod
    def _empty_is_none(cls, v: str | None) -> str | None:
        return v or None

    @field_validator("finnhub_api_key", "tiingo_api_key")
    @classmethod
    def _blank_none(cls, v: str | None) -> str | None:
        return v.strip() or None if v else None

    @property
    def origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
