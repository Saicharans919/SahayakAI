"""Bootstrap configuration endpoint exposing feature flags, enabled domain packs & Arena slots."""

from fastapi import APIRouter

from app.core.config import get_settings
from app.core.features import get_feature_flags
from app.schemas.domain import BootstrapConfigResponse
from app.services.domain_registry import get_domain_registry
from app.services.gateways.arena import get_arena_catalog

router = APIRouter(prefix="/config", tags=["config"])

SUPPORTED_LANGUAGES: list[dict[str, str]] = [
    {"code": "te-IN", "short": "te", "label": "తెలుగు", "english": "Telugu"},
    {"code": "hi-IN", "short": "hi", "label": "हिन्दी", "english": "Hindi"},
    {"code": "kn-IN", "short": "kn", "label": "ಕನ್ನಡ", "english": "Kannada"},
    {"code": "ta-IN", "short": "ta", "label": "தமிழ்", "english": "Tamil"},
    {"code": "ml-IN", "short": "ml", "label": "മലയാളം", "english": "Malayalam"},
    {"code": "en-IN", "short": "en", "label": "English", "english": "English"},
]


@router.get(
    "/bootstrap",
    response_model=BootstrapConfigResponse,
    summary="Return active feature flags, enabled domain packs, 6 languages, & Model Arena slots",
)
async def get_bootstrap_config() -> BootstrapConfigResponse:
    settings = get_settings()
    flags = get_feature_flags()
    registry = get_domain_registry()

    enabled_packs = []
    for cat, pack in registry.items():
        if flags.is_domain_enabled(cat):
            enabled_packs.append(pack.model_dump(mode="json"))

    return BootstrapConfigResponse(
        app_env=settings.app_env,
        qa_enabled=settings.app_env != "production",
        slices=flags.slices.model_dump(),
        domains_enabled=flags.domains.model_dump(),
        domain_packs=enabled_packs,
        supported_languages=SUPPORTED_LANGUAGES,
        arena_catalog=get_arena_catalog(),
        active_models={
            "asr": settings.asr_model or settings.asr_provider,
            "llm": settings.llm_model or settings.llm_provider,
            "tts": settings.tts_model or settings.tts_provider,
            "vlm": settings.vlm_model or settings.vlm_provider,
        },
    )
