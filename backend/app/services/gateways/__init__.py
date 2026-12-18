"""Swappable ASR, TTS, LLM, and VLM interfaces and adapter factories."""

from app.services.gateways.factory import (
    get_llm_gateway,
    get_speech_adapter,
    get_tts_adapter,
    get_vision_adapter,
)
from app.services.gateways.interfaces import (
    DetectedNumber,
    LLMExtractionResponse,
    ModelGateway,
    SpeechAdapter,
    SpeechTranscriptionResult,
    TTSAdapter,
    TTSSynthesisResult,
    UntrustedDocumentExtraction,
    VisionAdapter,
)

__all__ = [
    "DetectedNumber",
    "LLMExtractionResponse",
    "ModelGateway",
    "SpeechAdapter",
    "SpeechTranscriptionResult",
    "TTSAdapter",
    "TTSSynthesisResult",
    "UntrustedDocumentExtraction",
    "VisionAdapter",
    "get_llm_gateway",
    "get_speech_adapter",
    "get_tts_adapter",
    "get_vision_adapter",
]
