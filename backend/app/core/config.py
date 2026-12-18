"""Application settings loaded from environment variables with safe mock defaults."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_REPO_ROOT = _BACKEND_DIR.parent
_DEFAULT_POLICY_CORPUS = _REPO_ROOT / "policy_corpus"
_DEFAULT_DOMAIN_PACKS = _REPO_ROOT / "domain_packs"
_DEFAULT_FEATURES_YAML = _REPO_ROOT / "features.yaml"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(_REPO_ROOT / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "SahayakAI API"
    app_version: str = "0.2.0"
    app_env: Literal["development", "test", "staging", "production"] = "development"
    log_level: str = "INFO"

    # Database URLs (runtime app uses non-superuser sahayak_app for true Postgres RLS)
    database_url: str = "postgresql+asyncpg://sahayak_app:sahayak_app_dev@localhost:5432/sahayakai"
    database_admin_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/sahayakai"

    # Auth & shared-phone PIN rate-limit settings
    jwt_secret_key: str = "dev-only-change-in-production-min-32-chars"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480
    pin_max_attempts: int = 5
    pin_lockout_seconds: int = 300

    # CORS
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173"
    )

    # Swappable speech & model adapters (mock defaults keep local/CI runs zero-cost & deterministic)
    asr_provider: Literal[
        "mock", "bhashini", "sarvam", "whisper", "gemini", "gemini_audio", "indic_conformer"
    ] = "mock"
    tts_provider: Literal["mock", "bhashini", "sarvam", "cloud", "gemini", "gemini_tts"] = "mock"
    llm_provider: Literal["mock", "gemini", "openai", "ollama", "sarvam"] = "mock"
    vlm_provider: Literal["mock", "gemini", "openai", "ollama", "sarvam_vision"] = "mock"

    # Default Model Arena slots
    asr_model: str = "mock"
    llm_model: str = "mock"
    tts_model: str = "mock"
    vlm_model: str = "mock"
    embedding_model: str = "nomic-embed-text"
    arena_allow_header_override: bool = True

    # Optional external provider credentials
    bhashini_api_key: str = ""
    bhashini_user_id: str = ""
    sarvam_api_key: str = ""
    openai_api_key: str = ""
    gemini_api_key: str = ""
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5:7b"

    # Declarative Ring 2 config paths (works locally and inside Docker mounts)
    policy_corpus_dir: Path = _DEFAULT_POLICY_CORPUS
    domain_packs_dir: Path = _DEFAULT_DOMAIN_PACKS
    features_config_path: Path = _DEFAULT_FEATURES_YAML

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def header_override_enabled(self) -> bool:
        return self.app_env != "production" and self.arena_allow_header_override


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
