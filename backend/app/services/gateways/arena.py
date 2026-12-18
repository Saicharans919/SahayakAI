"""Swappable Model Arena catalog & staging request-header model selection."""

from dataclasses import dataclass

from fastapi import Header

from app.core.config import get_settings


@dataclass(frozen=True, slots=True)
class ArenaSlotOption:
    slot_id: str
    provider: str
    model_name: str
    label: str
    mode: str = "default"
    est_cost_per_call_inr: str = "0.0000"


ASR_CANDIDATES: tuple[ArenaSlotOption, ...] = (
    ArenaSlotOption("mock", "mock", "mock-asr-v1", "Mock ASR (CI / Zero Cost)"),
    ArenaSlotOption(
        "sarvam:saaras-v4-codemix",
        "sarvam",
        "saaras:v4",
        "Sarvam Saaras v4 (Codemix)",
        mode="codemix",
        est_cost_per_call_inr="0.0800",
    ),
    ArenaSlotOption(
        "sarvam:saaras-v4-translate",
        "sarvam",
        "saaras:v4",
        "Sarvam Saaras v4 (Translate)",
        mode="translate",
        est_cost_per_call_inr="0.0800",
    ),
    ArenaSlotOption(
        "gemini:gemini-3.1-flash-lite-audio",
        "gemini_audio",
        "gemini-3.1-flash-lite",
        "Direct Audio Gemini 3.1 Flash Lite (Fast Indic)",
        est_cost_per_call_inr="0.0200",
    ),
    ArenaSlotOption(
        "gemini:gemini-3.8-flash-audio",
        "gemini_audio",
        "gemini-3.8-flash",
        "Direct Audio Gemini 3.8 Flash",
        est_cost_per_call_inr="0.0500",
    ),
    ArenaSlotOption(
        "whisper:whisper-large-v3-turbo",
        "whisper",
        "whisper-large-v3-turbo",
        "Whisper Large v3 Turbo",
        est_cost_per_call_inr="0.0400",
    ),
    ArenaSlotOption(
        "bhashini:indic-conformer",
        "bhashini",
        "IndicConformer",
        "BHASHINI / IndicConformer",
        est_cost_per_call_inr="0.0200",
    ),
)

LLM_CANDIDATES: tuple[ArenaSlotOption, ...] = (
    ArenaSlotOption("mock", "mock", "mock-structured-v1", "Mock LLM (CI / Zero Cost)"),
    ArenaSlotOption("ollama:qwen2.5:7b", "ollama", "qwen2.5:7b", "Local Ollama (qwen2.5:7b)"),
    ArenaSlotOption(
        "gemini:gemini-3.8-flash",
        "gemini",
        "gemini-3.8-flash",
        "Gemini 3.8 Flash",
        est_cost_per_call_inr="0.0300",
    ),
    ArenaSlotOption(
        "gemini:gemini-3.1-flash-lite",
        "gemini",
        "gemini-3.1-flash-lite",
        "Gemini 3.1 Flash Lite (Fast Multilingual)",
        est_cost_per_call_inr="0.0150",
    ),
    ArenaSlotOption(
        "gemini:gemini-3.5-flash-lite",
        "gemini",
        "gemini-3.5-flash-lite",
        "Gemini 3.5 Flash Lite",
        est_cost_per_call_inr="0.0150",
    ),
    ArenaSlotOption(
        "sarvam:sarvam-105b",
        "sarvam",
        "sarvam-105b",
        "Sarvam 105B",
        est_cost_per_call_inr="0.0450",
    ),
)

TTS_CANDIDATES: tuple[ArenaSlotOption, ...] = (
    ArenaSlotOption("mock", "mock", "mock-tts-v1", "Mock TTS (CI / Zero Cost)"),
    ArenaSlotOption(
        "sarvam:bulbul-v4-flash",
        "sarvam",
        "bulbul:v4-flash",
        "Sarvam Bulbul v4 Flash (hi/te/kn/ta/en)",
        est_cost_per_call_inr="0.0250",
    ),
    ArenaSlotOption(
        "sarvam:bulbul-v3",
        "sarvam",
        "bulbul:v3",
        "Sarvam Bulbul v3 (ml)",
        est_cost_per_call_inr="0.0300",
    ),
    ArenaSlotOption(
        "gemini:gemini-3.8-flash-lite-tts",
        "gemini_tts",
        "gemini-3.8-flash-lite-tts",
        "Gemini 3.8 Flash Lite TTS",
        est_cost_per_call_inr="0.0200",
    ),
    ArenaSlotOption(
        "gemini:gemini-3.8-flash-tts",
        "gemini_tts",
        "gemini-3.8-flash-tts",
        "Gemini 3.8 Flash TTS",
        est_cost_per_call_inr="0.0300",
    ),
    ArenaSlotOption("bhashini:tts", "bhashini", "bhashini-tts", "BHASHINI TTS"),
)

VLM_CANDIDATES: tuple[ArenaSlotOption, ...] = (
    ArenaSlotOption("mock", "mock", "mock-vision-v1", "Mock VLM (CI / Zero Cost)"),
    ArenaSlotOption(
        "gemini:gemini-3.5-flash-lite",
        "gemini",
        "gemini-3.5-flash-lite",
        "Gemini 3.5 Flash Lite Vision (Fast)",
        est_cost_per_call_inr="0.0200",
    ),
    ArenaSlotOption(
        "gemini:gemini-3.8-flash",
        "gemini",
        "gemini-3.8-flash",
        "Gemini 3.8 Flash Vision",
        est_cost_per_call_inr="0.0600",
    ),
    ArenaSlotOption(
        "sarvam:sarvam-vision-2.1",
        "sarvam_vision",
        "sarvam-vision-2.1",
        "Sarvam Vision 2.1",
        est_cost_per_call_inr="0.0700",
    ),
)

EMBEDDING_CANDIDATES: tuple[ArenaSlotOption, ...] = (
    ArenaSlotOption(
        "ollama:nomic-embed-text", "ollama", "nomic-embed-text", "Ollama nomic-embed-text (768d)"
    ),
    ArenaSlotOption(
        "gemini:gemini-embedding-001",
        "gemini",
        "gemini-embedding-001",
        "Gemini Embedding 001 (768d)",
    ),
    ArenaSlotOption(
        "gemini:gemini-embedding-2",
        "gemini",
        "gemini-embedding-2",
        "Gemini Embedding 2 (768d)",
    ),
)


@dataclass(frozen=True, slots=True)
class ModelSelection:
    asr_model: str = "mock"
    llm_model: str = "mock"
    tts_model: str = "mock"
    vlm_model: str = "mock"


def get_arena_catalog() -> dict[str, list[dict[str, str]]]:
    return {
        "asr": [
            {"id": c.slot_id, "provider": c.provider, "model": c.model_name, "label": c.label}
            for c in ASR_CANDIDATES
        ],
        "llm": [
            {"id": c.slot_id, "provider": c.provider, "model": c.model_name, "label": c.label}
            for c in LLM_CANDIDATES
        ],
        "tts": [
            {"id": c.slot_id, "provider": c.provider, "model": c.model_name, "label": c.label}
            for c in TTS_CANDIDATES
        ],
        "vlm": [
            {"id": c.slot_id, "provider": c.provider, "model": c.model_name, "label": c.label}
            for c in VLM_CANDIDATES
        ],
        "embedding": [
            {"id": c.slot_id, "provider": c.provider, "model": c.model_name, "label": c.label}
            for c in EMBEDDING_CANDIDATES
        ],
    }


def resolve_model_selection(
    x_asr_model: str | None = Header(default=None, alias="X-ASR-Model"),
    x_llm_model: str | None = Header(default=None, alias="X-LLM-Model"),
    x_tts_model: str | None = Header(default=None, alias="X-TTS-Model"),
    x_vlm_model: str | None = Header(default=None, alias="X-VLM-Model"),
) -> ModelSelection:
    """Resolve active models from settings, allowing header overrides only outside production."""
    settings = get_settings()
    if not settings.header_override_enabled:
        return ModelSelection(
            asr_model=settings.asr_model or settings.asr_provider,
            llm_model=settings.llm_model or settings.llm_provider,
            tts_model=settings.tts_model or settings.tts_provider,
            vlm_model=settings.vlm_model or settings.vlm_provider,
        )

    return ModelSelection(
        asr_model=(x_asr_model or settings.asr_model or settings.asr_provider).strip(),
        llm_model=(x_llm_model or settings.llm_model or settings.llm_provider).strip(),
        tts_model=(x_tts_model or settings.tts_model or settings.tts_provider).strip(),
        vlm_model=(x_vlm_model or settings.vlm_model or settings.vlm_provider).strip(),
    )
