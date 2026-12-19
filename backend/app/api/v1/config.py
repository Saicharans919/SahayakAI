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


TIER1_LANGUAGE_SHORTS = frozenset({"te", "hi", "en"})


@router.get(
    "/bootstrap",
    response_model=BootstrapConfigResponse,
    summary="Return active feature flags, enabled domain packs, languages, & Model Arena slots",
)
async def get_bootstrap_config() -> BootstrapConfigResponse:
    settings = get_settings()
    flags = get_feature_flags()
    registry = get_domain_registry()

    enabled_packs = []
    for cat, pack in registry.items():
        if flags.is_domain_enabled(cat):
            enabled_packs.append(pack.model_dump(mode="json"))

    beta_enabled = flags.is_slice_enabled("ENABLE_BETA_LANGUAGES")
    active_languages = (
        SUPPORTED_LANGUAGES
        if beta_enabled
        else [lang for lang in SUPPORTED_LANGUAGES if lang["short"] in TIER1_LANGUAGE_SHORTS]
    )

    return BootstrapConfigResponse(
        app_env=settings.app_env,
        qa_enabled=settings.app_env in ("development", "test", "staging"),
        slices=flags.slices.model_dump(),
        domains_enabled=flags.domains.model_dump(),
        domain_packs=enabled_packs,
        supported_languages=active_languages,
        arena_catalog=get_arena_catalog(),
        active_models={
            "asr": settings.resolved_asr_model,
            "llm": settings.resolved_llm_model,
            "tts": settings.resolved_tts_model,
            "vlm": settings.resolved_vlm_model,
        },
    )
