from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]
BACKEND = Path(__file__).resolve().parents[2]

LOCAL_ORIGINS = [
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
]


class Settings(BaseSettings):
    supabase_url: str = ""
    supabase_key: str = ""
    supabase_service_role_key: str = ""
    database_url: str = ""
    jwt_secret: str = ""
    frontend_url: str = "http://127.0.0.1:5500"

    model_config = SettingsConfigDict(
        env_file=(ROOT / ".env", BACKEND / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    def cors_origins(self) -> list[str]:
        origins = set(LOCAL_ORIGINS)
        raw = (self.frontend_url or "").strip().rstrip("/")
        if raw:
            origins.add(raw)
        return sorted(origins)


@lru_cache
def get_settings() -> Settings:
    return Settings()
