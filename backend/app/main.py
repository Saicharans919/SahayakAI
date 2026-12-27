"""SahayakAI FastAPI entrypoint — Feature-Flagged Modular Monolith (zero multi-agent loops)."""

from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.api.v1.router import v1_router
from app.core.config import get_settings
from app.core.exceptions import logger as exceptions_logger
from app.core.exceptions import register_exception_handlers
from app.core.features import get_feature_flags
from app.core.reviewed_transport import install_reviewed_transport
from app.core.revocation_barrier import is_barrier_active, is_barrier_healthy
from app.prompts.loader import load_prompt_file
from app.schemas.common import AdapterStatus, HealthResponse
from app.services.blueprint.venture_creation_repository import SQLAlchemyVentureCreationRepository
from app.services.blueprint.venture_expense_repository import SQLAlchemyVentureExpenseService
from app.services.blueprint.venture_selection_repository import SQLAlchemyVentureRepository
from app.services.domain_registry import get_domain_registry
from app.services.gateways.factory import (
    get_llm_gateway,
    get_speech_adapter,
    get_tts_adapter,
    get_vision_adapter,
)
from app.services.gateways.providers import close_shared_http_client, init_shared_http_client

_PROMPT_BUNDLES = (
    "action_compiler",
    "document_sandbox",
    "finance_narrator",
    "plan_repair",
    "policy_explainer",
    "business_pack",
    "pilot_kit",
)


def create_app(*, venture_repository: SQLAlchemyVentureRepository | None = None,
               venture_creation_repository: SQLAlchemyVentureCreationRepository | None = None,
               venture_expense_service: SQLAlchemyVentureExpenseService | None = None) -> FastAPI:
    if venture_repository is not None and type(venture_repository) is not SQLAlchemyVentureRepository:
        raise TypeError("checked concrete venture repository required")
    if venture_creation_repository is not None and type(venture_creation_repository) is not SQLAlchemyVentureCreationRepository:
        raise TypeError("checked concrete venture creation repository required")
    if venture_expense_service is not None and type(venture_expense_service) is not SQLAlchemyVentureExpenseService:
        raise TypeError("checked concrete selected expense service required")
    settings = get_settings()

    # Startup validation of Ring 2 declarative packs, flags & prompts
    get_feature_flags()
    registry = get_domain_registry()
    for bundle in _PROMPT_BUNDLES:
        load_prompt_file(bundle)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        init_shared_http_client()
        try:
            yield
        finally:
            await close_shared_http_client()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
        description=(
            "SahayakAI Backend API — Feature-flagged, 5-language multi-domain Modular Monolith "
            "with pure-Python 3-archetype Decimal finance, auditable policy triage, and "
            "swappable Model Arena gateways."
        ),
    )

    class _CorsSafeErrorMiddleware(BaseHTTPMiddleware):
        async def dispatch(self, request: Request, call_next):
            try:
                return await call_next(request)
            except Exception as exc:
                exceptions_logger.exception("Unhandled server exception: %s", type(exc).__name__)
                return JSONResponse(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    content={
                        "error": {
                            "code": "INTERNAL_SERVER_ERROR",
                            "message_en": "An unexpected server error occurred. Please retry.",
                            "message_te": "సర్వర్‌లో అనుకోని లోపం వచ్చింది. మళ్లీ ప్రయత్నించండి.",
                            "message_hi": "सर्वर में अनपेक्षित त्रुटि हुई। कृपया फिर कोशिश करें।",
                            "details": {},
                        }
                    },
                )

    # Added BEFORE CORSMiddleware so CORSMiddleware wraps it and adds CORS headers to JSON 500s.
    app.add_middleware(_CorsSafeErrorMiddleware)
    install_reviewed_transport(app, settings.cors_origins_list)

    # Independently provisioned and checked factories must be explicitly
    # composed by the server. No app settings or legacy DB fallback.
    app.state.venture_repository = venture_repository
    app.state.venture_creation_repository = venture_creation_repository
    app.state.venture_expense_service = venture_expense_service
    register_exception_handlers(app)
    app.include_router(v1_router)

    @app.get("/health", response_model=HealthResponse, tags=["health"])
    async def health_check() -> HealthResponse:
        current_settings = get_settings()
        current_flags = get_feature_flags()
        enabled_domains = [
            cat for cat in sorted(registry.keys()) if current_flags.is_domain_enabled(cat)
        ]
        flat_features = current_flags.as_flat_dict()
        adapters_status = AdapterStatus(
            asr=get_speech_adapter(current_settings).provider_name,
            tts=get_tts_adapter(current_settings).provider_name,
            llm=get_llm_gateway(current_settings).provider_name,
            vlm=get_vision_adapter(current_settings).provider_name,
        )
        adapter_names = (
            adapters_status.asr,
            adapters_status.tts,
            adapters_status.llm,
            adapters_status.vlm,
        )
        all_mock = all(n.startswith(("mock", "dry-run")) for n in adapter_names)
        cohort_state = "mock_or_fixture" if all_mock else "measured_live"
        barrier_ok = is_barrier_healthy()
        return HealthResponse(
            status="ok" if barrier_ok else "degraded",
            version=current_settings.app_version,
            environment=current_settings.app_env,
            enabled_domains=enabled_domains,
            features=flat_features,
            adapters=adapters_status,
            timestamp=datetime.now(UTC),
            telemetry_cohort_state=cohort_state,
            emergency_stop_egress=current_settings.emergency_stop_egress,
            emergency_stop_writes=current_settings.emergency_stop_writes,
            cookie_only_auth=current_settings.require_cookie_session_auth,
            revocation_barrier_active=is_barrier_active(),
        )

    return app


app = create_app()
