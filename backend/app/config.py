from __future__ import annotations

from functools import lru_cache
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic_settings import BaseSettings, SettingsConfigDict


def normalize_database_url(raw_url: str) -> str:
    """Normalize PostgreSQL/Neon URLs to use psycopg v3 with SSL."""
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]

    if url.startswith("postgresql+psycopg://"):
        parts = urlsplit(url)
        query = dict(parse_qsl(parts.query, keep_blank_values=True))
        if parts.hostname and parts.hostname.endswith(".neon.tech"):
            query.setdefault("sslmode", "require")
        url = urlunsplit(
            (parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment)
        )
    return url


def describe_database(url: str) -> dict[str, str]:
    """Return non-sensitive metadata describing the active database engine."""
    normalized = normalize_database_url(url)
    if normalized.startswith("sqlite"):
        return {
            "engine": "sqlite",
            "label": "Local SQLite (Dev)",
            "provider": "local",
        }
    parts = urlsplit(normalized)
    host = parts.hostname or ""
    if "neon.tech" in host:
        return {
            "engine": "postgresql",
            "label": "Neon PostgreSQL",
            "provider": "neon",
        }
    return {
        "engine": "postgresql",
        "label": "PostgreSQL",
        "provider": "postgres",
    }


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "sqlite:///./hackpulse_dev.db"
    jwt_secret: str = "hackpulse-dev-secret-change-in-production"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    cors_origin_regex: str | None = None
    frontend_url: str = "http://localhost:5173"
    backend_public_url: str = "http://127.0.0.1:8000"
    google_client_id: str = ""
    google_client_secret: str = ""
    github_client_id: str = ""
    github_client_secret: str = ""
    # Least-privilege default (public repos). Set "read:user user:email repo" only if private repo sync is needed.
    github_oauth_scope: str = "read:user user:email"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_from_name: str = "HackPulse"
    meeting_cron_secret: str = ""
    environment: str = "development"

    @property
    def normalized_database_url(self) -> str:
        return normalize_database_url(self.database_url)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def primary_frontend_url(self) -> str:
        return (self.frontend_url or self.cors_origin_list[0] or "http://localhost:5173").rstrip("/")

    @property
    def google_oauth_enabled(self) -> bool:
        return bool(self.google_client_id.strip() and self.google_client_secret.strip())

    @property
    def github_oauth_enabled(self) -> bool:
        return bool(self.github_client_id.strip() and self.github_client_secret.strip())

    @property
    def assistant_provider(self) -> str:
        if self.gemini_api_key.strip():
            return "gemini"
        if self.openai_api_key.strip():
            return "openai"
        return "builtin"

    @property
    def smtp_enabled(self) -> bool:
        return bool(self.smtp_host.strip() and self.smtp_user.strip() and self.smtp_password.strip())

    @property
    def db_info(self) -> dict[str, str]:
        return describe_database(self.database_url)


@lru_cache
def get_settings() -> Settings:
    return Settings()
