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
    staging_demo_enabled: bool = False
    cofounder_reviewed_intent_stream_enabled: bool = False
    cofounder_reviewed_discovery_compare_enabled: bool = False
    cofounder_reviewed_discovery_offers_enabled: bool = False
    cofounder_reviewed_discovery_goods_enabled: bool = False
    finance_reviewed_lot_decision_enabled: bool = False
    cofounder_reviewed_intent_gateway_enabled: bool = False
    cofounder_founder_turn_interpretation_enabled: bool = False
    venture_selection_enabled: bool = False
    venture_creation_enabled: bool = False
    venture_expense_enabled: bool = False
    offline_expense_recovery_enabled: bool = False
    founder_planner_enabled: bool = False
    founder_planner_live_model_enabled: bool = False
    founder_planner_pinned_model: str = "gemini-3.5-flash-lite"
    founder_planner_allow_real_founder_data: bool = False
    founder_planner_max_attempts_per_case: int = 12
    founder_planner_max_attempts_per_owner_hour: int = 30

    # Database URLs (runtime app uses non-superuser sahayak_app for true Postgres RLS)
    database_url: str = "postgresql+asyncpg://sahayak_app:sahayak_app_dev@localhost:5432/sahayakai"
    database_admin_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/sahayakai"

    # Auth & shared-phone PIN rate-limit settings
    jwt_secret_key: str = "dev-only-change-in-production-min-32-chars"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480
    pin_max_attempts: int = 5
    pin_lockout_seconds: int = 300

    # Blueprint v3 Sprint 3 & 4 security/operational gates (safe backward-compatible defaults)
    require_cookie_session_auth: bool = False
    # A session cookie is shared by tabs. A private request must bind to the
    # owner verified by its own tab; false is an explicit legacy compatibility opt-out.
    require_cookie_owner_binding: bool = True
    require_explicit_audience_gate: bool = False
    emergency_stop_egress: bool = False
    emergency_stop_writes: bool = False
    revocation_barrier_path: str = ""
    revocation_barrier_required: bool = False

    # CORS
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173"
    )

    # Canonical Model Arena Default Slots (overridable via X-*-Model headers when APP_ENV != production)
    asr_model: str = "mock"
    llm_model: str = "mock"
    tts_model: str = "mock"
    vlm_model: str = "mock"
    embedding_model: str = "nomic-embed-text"
    arena_allow_header_override: bool = True

    # Legacy *_PROVIDER env var compatibility (used only when *_MODEL is unset or "mock")
    asr_provider: str | None = None
    tts_provider: str | None = None
    llm_provider: str | None = None
    vlm_provider: str | None = None

    # Lightweight per-IP rate limiting for public Guest Mode AI/policy endpoints
    rate_limit_enabled: bool = True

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
    def demo_qa_enabled(self) -> bool:
        """Local/test QA is allowed; staging requires private-demo opt-in."""
        return self.app_env in ("development", "test") or (
            self.app_env == "staging" and self.staging_demo_enabled
        )

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @staticmethod
    def _resolve_slot(model_val: str, legacy_provider: str | None) -> str:
        clean_model = (model_val or "").strip()
        if clean_model and clean_model.lower() != "mock":
            return clean_model
        clean_legacy = (legacy_provider or "").strip()
        if clean_legacy and clean_legacy.lower() != "mock":
            return clean_legacy
        return clean_model or "mock"

    @property
    def resolved_asr_model(self) -> str:
        return self._resolve_slot(self.asr_model, self.asr_provider)

    @property
    def resolved_llm_model(self) -> str:
        return self._resolve_slot(self.llm_model, self.llm_provider)

    @property
    def resolved_tts_model(self) -> str:
        return self._resolve_slot(self.tts_model, self.tts_provider)

    @property
    def resolved_vlm_model(self) -> str:
        return self._resolve_slot(self.vlm_model, self.vlm_provider)

    @property
    def header_override_enabled(self) -> bool:
        return self.app_env != "production" and self.arena_allow_header_override


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
