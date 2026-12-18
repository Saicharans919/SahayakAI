"""Environment & header-driven factory returning active swappable speech/LLM/VLM adapters."""

import httpx

from app.core.config import Settings, get_settings
from app.services.gateways.interfaces import (
    EmbeddingAdapter,
    ModelGateway,
    SpeechAdapter,
    TTSAdapter,
    VisionAdapter,
)
from app.services.gateways.mock_adapters import (
    MockEmbeddingAdapter,
    MockModelGateway,
    MockSpeechAdapter,
    MockTTSAdapter,
    MockVisionAdapter,
)
from app.services.gateways.providers import (
    ConfiguredEmbeddingAdapter,
    ConfiguredModelGateway,
    ConfiguredSpeechAdapter,
    ConfiguredTTSAdapter,
    ConfiguredVisionAdapter,
)


def _extract_provider(slot_or_provider: str) -> tuple[str, str]:
    if ":" in slot_or_provider:
        provider, model = slot_or_provider.split(":", 1)
        return provider.strip().lower(), model.strip()
    return slot_or_provider.strip().lower(), slot_or_provider.strip()


def get_speech_adapter(
    settings: Settings | None = None,
    *,
    model_override: str | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> SpeechAdapter:
    cfg = settings or get_settings()
    target = model_override or cfg.asr_model or cfg.asr_provider
    provider, model_name = _extract_provider(target)
    if provider == "mock" and target == "mock":
        return MockSpeechAdapter()
    if provider == "mock":
        return MockSpeechAdapter(model_tag=model_name)
    return ConfiguredSpeechAdapter(
        provider, cfg, model_name=model_name, http_client=http_client
    )


def get_tts_adapter(
    settings: Settings | None = None,
    *,
    model_override: str | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> TTSAdapter:
    cfg = settings or get_settings()
    target = model_override or cfg.tts_model or cfg.tts_provider
    provider, model_name = _extract_provider(target)
    if provider == "mock" and target == "mock":
        return MockTTSAdapter()
    if provider == "mock":
        return MockTTSAdapter(model_tag=model_name)
    return ConfiguredTTSAdapter(
        provider, cfg, model_name=model_name, http_client=http_client
    )


def get_llm_gateway(
    settings: Settings | None = None,
    *,
    model_override: str | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> ModelGateway:
    cfg = settings or get_settings()
    target = model_override or cfg.llm_model or cfg.llm_provider
    provider, model_name = _extract_provider(target)
    if provider == "mock" and target == "mock":
        return MockModelGateway()
    if provider == "mock":
        return MockModelGateway(model_tag=model_name)
    return ConfiguredModelGateway(
        provider, cfg, model_name=model_name, http_client=http_client
    )


def get_vision_adapter(
    settings: Settings | None = None,
    *,
    model_override: str | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> VisionAdapter:
    cfg = settings or get_settings()
    target = model_override or cfg.vlm_model or cfg.vlm_provider
    provider, model_name = _extract_provider(target)
    if provider == "mock" and target == "mock":
        return MockVisionAdapter()
    if provider == "mock":
        return MockVisionAdapter(model_tag=model_name)
    return ConfiguredVisionAdapter(
        provider, cfg, model_name=model_name, http_client=http_client
    )


def get_embedding_adapter(
    settings: Settings | None = None,
    *,
    model_override: str | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> EmbeddingAdapter:
    cfg = settings or get_settings()
    target = model_override or cfg.embedding_model or "mock"
    provider, model_name = _extract_provider(target)
    if provider in ("mock", "nomic-embed-text") and http_client is None and cfg.app_env == "test":
        return MockEmbeddingAdapter(model_tag=model_name)
    if provider == "mock":
        return MockEmbeddingAdapter(model_tag=model_name)
    if provider == "gemini":
        return ConfiguredEmbeddingAdapter(
            "gemini", cfg, model_name=model_name, http_client=http_client
        )
    if ":" not in target:
        provider = "ollama"
        model_name = target
    return ConfiguredEmbeddingAdapter(
        provider, cfg, model_name=model_name, http_client=http_client
    )
