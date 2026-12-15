"""Runtime settings (pydantic-settings). Values come from the environment or the repo-root .env."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(REPO_ROOT / ".env", ".env"), env_file_encoding="utf-8",
                                      extra="ignore")

    # Folder with the pipeline output. A relative path is resolved against the repository root.
    data_dir: Path = Path("data/processed")
    # Comma-separated list of allowed browser origins (rule NF-07).
    cors_origins: str = "http://localhost:5173,http://localhost:8080"
    # Requests per second per client IP for /inspect (PRD 7, Phase 2 step 20).
    inspect_rate_limit: int = 30
    # Number of rendered PNG tiles kept in memory (PRD 2.5).
    tile_cache_size: int = 2048
    # JSON request log on stdout (NF-08).
    access_log: bool = True

    @field_validator("data_dir")
    @classmethod
    def _resolve(cls, v: Path) -> Path:
        return v if v.is_absolute() else (REPO_ROOT / v).resolve()

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
