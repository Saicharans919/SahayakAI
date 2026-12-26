"""Private QA route gates: local/test, explicit staging demo, never production."""

import asyncio
from datetime import UTC, date, datetime
from typing import Any

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import func, select, text

from app.api.v1.compiler import get_tts_cache_stats
from app.core.config import get_settings
from app.core.database import get_session_factory
from app.core.exceptions import SahayakError
from app.core.features import get_feature_flags
from app.core.security import hash_phone
from app.core.trace_store import clear_pipeline_traces, list_pipeline_traces
from app.models.founder import Founder
from app.models.support import SupportResource
from app.schemas.domain import (
    QaPersonaResetRequest,
    QaPersonaResetResponse,
    QaPreflightCheckItem,
    QaPreflightResponse,
)
from app.services.demo_seed import DEMO_PASSWORD, DEMO_PIN, PERSONAS, run_demo_seed
from app.services.domain_registry import get_domain_registry
from app.services.gateways.arena import get_arena_catalog
from app.services.gateways.diagnostics import ArenaDiagnostics, provider_health
from app.services.gateways.mock_adapters import MockTTSAdapter
from app.services.policy.evaluator import evaluate_policy_rule
from app.services.policy.loader import load_district_contacts, load_policy_corpus

router = APIRouter(prefix="/qa", tags=["qa"])


def _ensure_non_prod() -> None:
    if not get_settings().demo_qa_enabled:
        raise SahayakError(
            code="QA_INSPECTOR_DISABLED",
            message_en="QA Inspector routes are disabled in this environment.",
            message_te="ఈ మోడ్‌లో QA Inspector అందుబాటులో ఉండదు.",
            message_hi="इस मोड में QA Inspector उपलब्ध नहीं है।",
            status_code=status.HTTP_403_FORBIDDEN,
        )


@router.get("/arena", dependencies=[Depends(_ensure_non_prod)], response_model=ArenaDiagnostics)
async def get_arena_diagnostics(response: Response) -> ArenaDiagnostics:
    """Observed process-local provider aggregates; never return headers, URLs or prompts."""
    response.headers["Cache-Control"] = "no-store"
    return provider_health.snapshot()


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


@router.get(
    "/preflight",
    dependencies=[Depends(_ensure_non_prod)],
    response_model=QaPreflightResponse,
    summary="Live hackathon demo health preflight (dev/staging only)",
)
async def get_qa_preflight() -> QaPreflightResponse:
    settings = get_settings()
    checks: list[QaPreflightCheckItem] = []

    # 1. Database & seeded persona / district contacts health
    template_contacts = load_district_contacts()
    template_categories = [c.category for c in template_contacts.contacts]
    template_mentor_count = sum(1 for c in template_contacts.contacts if c.category == "mentor")
    template_ok = len(template_contacts.contacts) == 5 and len(set(template_categories)) == 5

    async def _probe_db() -> tuple[int, int, int]:
        factory = get_session_factory()
        async with factory() as session:
            await session.execute(text("SELECT 1"))
            phone_hashes = [hash_phone(p["phone"]) for p in PERSONAS.values()]
            persona_count = int(
                (
                    await session.execute(
                        select(func.count(Founder.id)).where(Founder.phone_hash.in_(phone_hashes))
                    )
                ).scalar_one()
            )
            resource_count = int(
                (
                    await session.execute(
                        select(func.count(SupportResource.id)).where(
                            SupportResource.is_active.is_(True)
                        )
                    )
                ).scalar_one()
            )
            mentor_count = int(
                (
                    await session.execute(
                        select(func.count(SupportResource.id)).where(
                            SupportResource.category == "mentor",
                            SupportResource.is_active.is_(True),
                        )
                    )
                ).scalar_one()
            )
            return persona_count, resource_count, mentor_count

    try:
        persona_count, resource_count, mentor_count = await asyncio.wait_for(
            _probe_db(), timeout=2.0
        )
        no_dup_mentor = mentor_count <= 1
        db_ok = template_ok and no_dup_mentor
        checks.append(
            QaPreflightCheckItem(
                key="database",
                label="Database & Seeded Personas",
                ok=db_ok,
                detail=(
                    f"Postgres reachable · {persona_count}/{len(PERSONAS)} demo personas · "
                    f"{resource_count} contacts · {mentor_count} mentor row(s)"
                    + ("" if no_dup_mentor else " (duplicate mentor rows detected)")
                ),
                meta={
                    "reachable": True,
                    "persona_count": persona_count,
                    "resource_count": resource_count,
                    "mentor_count": mentor_count,
                    "template_contacts": len(template_contacts.contacts),
                    "template_mentor_count": template_mentor_count,
                },
            )
        )
    except Exception as exc:
        checks.append(
            QaPreflightCheckItem(
                key="database",
                label="Database & Seeded Personas",
                ok=False,
                detail=(
                    f"Postgres unreachable ({type(exc).__name__}); "
                    f"contact template has {len(template_contacts.contacts)} unique entries "
                    f"({template_mentor_count} mentor)."
                ),
                meta={
                    "reachable": False,
                    "template_contacts": len(template_contacts.contacts),
                    "template_mentor_count": template_mentor_count,
                },
            )
        )

    # 2. Active Gemini v1beta model slot config & key presence (never expose key value)
    slots = {
        "asr": settings.resolved_asr_model,
        "llm": settings.resolved_llm_model,
        "tts": settings.resolved_tts_model,
        "vlm": settings.resolved_vlm_model,
        "embedding": settings.embedding_model,
    }
    gemini_key_present = bool(settings.gemini_api_key.strip())
    uses_gemini = any(str(val).lower().startswith("gemini") for val in slots.values())
    gemini_ok = (not uses_gemini) or gemini_key_present
    slot_summary = ", ".join(f"{k}={v}" for k, v in slots.items())
    checks.append(
        QaPreflightCheckItem(
            key="gemini_models",
            label="Gemini v1beta Model Slots",
            ok=gemini_ok,
            detail=(
                f"Key {'present' if gemini_key_present else 'missing'} · {slot_summary}"
                if gemini_ok
                else f"Gemini slot active but GEMINI_API_KEY is missing · {slot_summary}"
            ),
            meta={
                "gemini_key_present": gemini_key_present,
                "uses_gemini": uses_gemini,
                "slots": slots,
            },
        )
    )

    # 3. Policy corpus cache & Telangana ₹20L GST / 2025 PM SVANidhi sanity check
    try:
        corpus = load_policy_corpus()
        rule_map = {r.rule_code: r for r in corpus.rules}
        gst_eval = evaluate_policy_rule(
            rule_map["GST_TRIAGE_CGST"],
            {
                "annual_turnover_inr": "2500000",
                "uses_delivery_aggregator": False,
                "interstate_supply": False,
                "state": "Telangana",
            },
            as_of=date(2026, 6, 1),
            business_category="retail_vending",
            require_verified_provenance=False,
        )
        sv_eval = evaluate_policy_rule(
            rule_map["PM_SVANIDHI_2020"],
            {"is_urban_street_vendor": True, "has_vending_certificate_or_lor": True},
            as_of=date(2026, 6, 1),
            business_category="retail_vending",
            require_verified_provenance=False,
        )
        verified_rules = sum(1 for r in corpus.rules if r.reviewed_at is not None and not str(r.source_sha256).startswith("PENDING_"))
        gst_ok = gst_eval.outcome == "applicable" and "₹20 lakh" in gst_eval.reason_en
        tier_text = sv_eval.matched_tier or ""
        sv_ok = sv_eval.outcome == "applicable" and all(
            amt in tier_text for amt in ("15,000", "25,000", "50,000", "30,000")
        )
        policy_ok = gst_ok and sv_ok
        checks.append(
            QaPreflightCheckItem(
                key="policy_corpus",
                label="Policy Corpus & Rules Sanity",
                ok=policy_ok,
                detail=(
                    f"{len(corpus.rules)} rules cached ({verified_rules} provenance-verified) · "
                    f"Telangana ₹20L GST={'OK' if gst_ok else 'FAIL'} · "
                    f"2025 PM SVANidhi={'OK' if sv_ok else 'FAIL'}"
                ),
                meta={
                    "rule_count": len(corpus.rules),
                    "verified_rule_count": verified_rules,
                    "gst_telangana_20l_ok": gst_ok,
                    "pm_svanidhi_2025_ok": sv_ok,
                },
            )
        )
    except Exception as exc:
        checks.append(
            QaPreflightCheckItem(
                key="policy_corpus",
                label="Policy Corpus & Rules Sanity",
                ok=False,
                detail=f"Policy corpus check failed ({type(exc).__name__}).",
                meta={},
            )
        )

    # 4. TTS LRU cache, active TTS_MODEL live vs mock mode & browser fallback readiness
    import base64

    tts_stats = get_tts_cache_stats()
    resolved_tts = settings.resolved_tts_model
    tts_mode = (
        "live_gemini"
        if resolved_tts.lower().startswith("gemini") and gemini_key_present
        else ("mock" if resolved_tts.lower() == "mock" else "other")
    )
    tts_mode_label = (
        "LIVE GEMINI"
        if tts_mode == "live_gemini"
        else ("MOCK" if tts_mode == "mock" else resolved_tts.upper())
    )
    mock_tts_res = await MockTTSAdapter().synthesize("test", language_code="te-IN")
    wav_ok = len(base64.b64decode(mock_tts_res.audio_base64)) > 44
    tts_ok = mock_tts_res.fallback_to_browser and wav_ok
    checks.append(
        QaPreflightCheckItem(
            key="tts_cache",
            label="TTS Cache & Browser Fallback",
            ok=tts_ok,
            detail=(
                f"TTS_MODEL={resolved_tts} ({tts_mode_label}) · "
                f"LRU cache {tts_stats['entries']}/{tts_stats['max_entries']} · "
                f"browser fallback={'ready' if mock_tts_res.fallback_to_browser else 'off'} · "
                f"WAV stub={'valid' if wav_ok else 'invalid'}"
            ),
            meta={
                **tts_stats,
                "tts_model": resolved_tts,
                "tts_mode": tts_mode,
                "browser_fallback_ready": mock_tts_res.fallback_to_browser,
                "wav_stub_valid": wav_ok,
            },
        )
    )

    return QaPreflightResponse(
        checked_at=datetime.now(UTC),
        app_env=settings.app_env,
        overall_ok=all(c.ok for c in checks),
        checks=checks,
    )
