"""Gated /qa Inspector API routes (strictly disabled when APP_ENV=production)."""

from typing import Any

from fastapi import APIRouter, Depends, status

from app.core.config import get_settings
from app.core.exceptions import SahayakError
from app.core.features import get_feature_flags
from app.core.trace_store import clear_pipeline_traces, list_pipeline_traces
from app.schemas.domain import QaPersonaResetRequest, QaPersonaResetResponse
from app.services.demo_seed import DEMO_PASSWORD, DEMO_PIN, PERSONAS, run_demo_seed
from app.services.domain_registry import get_domain_registry
from app.services.gateways.arena import get_arena_catalog

router = APIRouter(prefix="/qa", tags=["qa"])


def _ensure_non_prod() -> None:
    if get_settings().app_env not in ("development", "test", "staging"):
        raise SahayakError(
            code="QA_INSPECTOR_DISABLED",
            message_en="QA Inspector routes are disabled in this environment.",
            message_te="ఈ మోడ్‌లో QA Inspector అందుబాటులో ఉండదు.",
            message_hi="इस मोड में QA Inspector उपलब्ध नहीं है।",
            status_code=status.HTTP_403_FORBIDDEN,
        )


@router.get(
    "/status",
    dependencies=[Depends(_ensure_non_prod)],
    response_model=dict[str, Any],
    summary=(
        "Return QA Inspector environment, demo personas, feature flags, "
        "and Model Arena catalog"
    ),
)
async def get_qa_status() -> dict[str, Any]:
    settings = get_settings()
    flags = get_feature_flags()
    registry = get_domain_registry()
    return {
        "app_env": settings.app_env,
        "header_override_enabled": settings.header_override_enabled,
        "feature_flags": flags.model_dump(),
        "loaded_domains": sorted(registry.keys()),
        "arena_catalog": get_arena_catalog(),
        "demo_credentials": {"password": DEMO_PASSWORD, "pin": DEMO_PIN},
        "personas": [
            {
                "key": key,
                "display_name": p["display_name"],
                "phone": p["phone"],
                "business_category": p["business_category"],
                "entry_mode": p["entry_mode"],
                "preferred_language": p["preferred_language"],
            }
            for key, p in PERSONAS.items()
        ],
    }


@router.post(
    "/reset-persona",
    dependencies=[Depends(_ensure_non_prod)],
    response_model=QaPersonaResetResponse,
    summary="1-click reset of a demo persona (lakshmi | anitha | ramesh) with fresh JWT",
)
async def reset_demo_persona(payload: QaPersonaResetRequest) -> QaPersonaResetResponse:
    res = await run_demo_seed(persona=payload.persona, reset=True, skip_external_embeddings=True)
    p = res["personas"][0]
    return QaPersonaResetResponse(
        persona=p["persona"],
        founder_id=p["founder_id"],
        display_name=p["display_name"],
        phone=p["phone"],
        business_category=p["business_category"],
        economic_archetype=p["economic_archetype"],
        entry_mode=p["entry_mode"],
        preferred_language=p["preferred_language"],
        access_token=p["access_token"],
    )


@router.get(
    "/traces",
    dependencies=[Depends(_ensure_non_prod)],
    response_model=list[dict[str, Any]],
    summary="Return recent PII-scrubbed pipeline traces for /qa trace viewer",
)
async def get_qa_traces(limit: int = 25) -> list[dict[str, Any]]:
    return list_pipeline_traces(limit=limit)


@router.post(
    "/traces/clear",
    dependencies=[Depends(_ensure_non_prod)],
    response_model=dict[str, bool],
    summary="Clear in-memory QA trace buffer",
)
async def clear_qa_traces() -> dict[str, bool]:
    clear_pipeline_traces()
    return {"cleared": True}
