from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT_ENV, extra="ignore")

    redis_url: str = "redis://127.0.0.1:6379/0"
    database_url: str = ""
    internal_service_token: str = "internal-test-token"
    llm_base_url: str = "https://api.groq.com/openai/v1"
    llm_api_key: str = ""
    llm_model: str = "openai/gpt-oss-120b"
    llm_reasoning_effort: str = "low"
    llm_max_tokens: int = 600
    llm_timeout_seconds: float = 20.0
    retention_days: int = 90

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_base_url and self.llm_model and self.llm_api_key)

    @property
    def psycopg_url(self) -> str:
        return self.database_url.split("?")[0]


@lru_cache
def get_settings() -> Settings:
    return Settings()
