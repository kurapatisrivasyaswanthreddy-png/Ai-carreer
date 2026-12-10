"""Application settings loaded from environment variables (and an optional .env file)."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(REPO_ROOT / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AI Career Intelligence Platform"
    environment: str = Field(default="development", pattern="^(development|test|production)$")
    api_prefix: str = "/api"
    frontend_url: str = "http://localhost:5173"

    database_url: str = Field(description="postgresql+psycopg://user:pass@host:5432/db")

    jwt_secret_key: str = Field(min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = Field(default=60, ge=5, le=1440)
    password_reset_expire_minutes: int = Field(default=30, ge=5, le=240)

    cors_origins: str = "http://localhost:5173"

    # Rate limiting (requests per window per client IP) for sensitive endpoints.
    rate_limit_auth_per_minute: int = 10
    rate_limit_enabled: bool = True

    # File storage (resumes, offer letters, model artefacts). Never served statically.
    storage_dir: Path = BACKEND_DIR / "storage"
    max_upload_mb: int = Field(default=5, ge=1, le=25)

    # AI
    embedding_backend: str = Field(default="auto", pattern="^(auto|sentence-transformers|hashing)$")
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    models_dir: Path = REPO_ROOT / "models"
    knowledge_dir: Path = REPO_ROOT / "knowledge_bases"
    datasets_dir: Path = REPO_ROOT / "datasets"
    agents_dir: Path = REPO_ROOT / "agents"
    # Optional OpenAI-compatible LLM endpoint (e.g. a local Ollama server). Unset = fully local, no LLM.
    llm_base_url: str | None = None
    llm_model: str | None = None
    llm_api_key: str | None = None

    # Background work. Unset REDIS_URL => tasks run inline (eager) in the API process.
    redis_url: str | None = None

    # Email: "smtp" sends through SMTP_*; "log" records the message without delivering it (dev default).
    email_backend: str = Field(default="log", pattern="^(smtp|log)$")
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False
    email_from: str = "AI Career Intelligence <no-reply@localhost>"

    # External job sources (Job Discovery Agent). Comma-separated: remotive
    job_sources: str = "remotive"

    # Bootstrap admin, created by `python -m app.cli create-admin` only.
    agent_task_timeout_seconds: float = 60
    agent_max_retries: int = 1
    max_correction_rounds: int = 2

    @field_validator("database_url")
    @classmethod
    def _require_postgres(cls, value: str) -> str:
        if not value.startswith(("postgresql", "postgres://")):
            raise ValueError("DATABASE_URL must point to a PostgreSQL database")
        # Hosted providers (Neon, Render, Supabase) hand out plain postgres:// or postgresql:// URLs; use psycopg 3.
        for prefix in ("postgresql://", "postgres://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value[len(prefix):]
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
