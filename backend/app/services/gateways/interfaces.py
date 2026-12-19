"""Provider-agnostic interfaces for ASR, TTS, structured-output LLM, and untrusted VLM."""

from typing import Any, Protocol

from pydantic import BaseModel, Field


class DetectedNumber(BaseModel):
    raw_token: str
    parsed_value: str
    is_currency: bool = False


class SpeechTranscriptionResult(BaseModel):
    transcript: str
    language_code: str = "te-IN"
    confidence: float = Field(ge=0.0, le=1.0)
    detected_numbers: list[DetectedNumber] = Field(default_factory=list)
    requires_readback_confirmation: bool = True
    provider: str
    audio_duration_sec: float = 0.0


class TTSSynthesisResult(BaseModel):
    audio_base64: str
    mime_type: str = "audio/wav"
    language_code: str = "te-IN"
    char_count: int
    provider: str
    slow_mode: bool = False
    fallback_to_browser: bool = False


class LLMExtractionResponse(BaseModel):
    schema_name: str
    structured_payload: dict[str, Any]
    model_version: str
    prompt_version: str
    input_tokens: int = 0
    output_tokens: int = 0


class UntrustedDocumentExtraction(BaseModel):
    doc_type: str
    extracted_fields: dict[str, Any]
    plain_telugu_summary: str
    tool_calls_attempted: int = 0
    provider: str
    is_legible: bool = True
    retry_hint: str | None = None


class EmbeddingResult(BaseModel):
    vector: list[float]
    dimensions: int = 768
    provider: str
    model_name: str


class SpeechAdapter(Protocol):
    provider_name: str

    async def transcribe(
        self,
        audio_bytes: bytes,
        *,
        language_hint: str = "te-IN",
        mime_type: str = "audio/wav",
    ) -> SpeechTranscriptionResult: ...


class TTSAdapter(Protocol):
    provider_name: str

    async def synthesize(
        self,
        text: str,
        *,
        language_code: str = "te-IN",
        slow_mode: bool = False,
    ) -> TTSSynthesisResult: ...


class ModelGateway(Protocol):
    provider_name: str

    async def generate_structured(
        self,
        *,
        schema_name: str,
        system_prompt: str,
        user_input: str,
        prompt_version: str = "v1",
        response_schema: dict[str, Any] | None = None,
    ) -> LLMExtractionResponse: ...


class VisionAdapter(Protocol):
    provider_name: str

    async def extract_untrusted_document(
        self,
        *,
        doc_type: str,
        redacted_text_or_caption: str,
        image_bytes: bytes | None = None,
        mime_type: str | None = None,
        language_code: str = "te",
    ) -> UntrustedDocumentExtraction: ...


class EmbeddingAdapter(Protocol):
    provider_name: str

    async def embed(self, text: str) -> EmbeddingResult: ...
