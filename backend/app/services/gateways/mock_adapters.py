"""Deterministic mock adapters for zero-cost local development, Arena dry-runs, and CI tests."""

import base64
import hashlib
import io
import math
import re
import wave

from app.prompts.loader import render_prompt
from app.services.docs.sandbox import wrap_untrusted_ocr_text
from app.services.gateways.interfaces import (
    DetectedNumber,
    EmbeddingResult,
    LLMExtractionResponse,
    SpeechTranscriptionResult,
    TTSSynthesisResult,
    UntrustedDocumentExtraction,
)

_NUMBER_RE = re.compile(r"(?:₹\s*)?\d+(?:,\d+)*(?:\.\d+)?")


class MockSpeechAdapter:
    provider_name = "mock"

    def __init__(self, *, simulate_outage: bool = False, model_tag: str = "mock") -> None:
        self.simulate_outage = simulate_outage
        self.provider_name = model_tag if model_tag != "mock" else "mock"

    async def transcribe(
        self,
        audio_bytes: bytes,
        *,
        language_hint: str = "te-IN",
        mime_type: str = "audio/wav",
    ) -> SpeechTranscriptionResult:
        _ = mime_type
        if self.simulate_outage:
            raise RuntimeError("Simulated ASR outage — trigger keypad fallback (A17).")
        decoded = audio_bytes.decode("utf-8", errors="ignore").strip()
        transcript = decoded or "పది వంద రూపాయల టిఫిన్లు, ఆరు వందల కూరగాయలు"
        effective_lang = "te-IN" if language_hint == "unknown" else language_hint
        numbers = [
            DetectedNumber(
                raw_token=m.group(0),
                parsed_value=m.group(0).replace("₹", "").replace(",", "").strip(),
                is_currency="₹" in m.group(0),
            )
            for m in _NUMBER_RE.finditer(transcript)
        ]
        return SpeechTranscriptionResult(
            transcript=transcript,
            language_code=effective_lang,
            confidence=0.92,
            detected_numbers=numbers,
            requires_readback_confirmation=True,
            provider=self.provider_name,
            audio_duration_sec=max(1.0, len(audio_bytes) / 16000.0),
        )


def _build_silent_wav(sample_rate: int = 16000, samples: int = 480) -> bytes:
    """Return a valid minimal RIFF/WAVE silent clip (never a corrupt 12-byte stub)."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(b"\x00\x00" * samples)
    return buf.getvalue()


class MockTTSAdapter:
    provider_name = "mock"

    def __init__(self, *, model_tag: str = "mock") -> None:
        self.provider_name = model_tag if model_tag != "mock" else "mock"

    async def synthesize(
        self,
        text: str,
        *,
        language_code: str = "te-IN",
        slow_mode: bool = False,
    ) -> TTSSynthesisResult:
        stub_audio = base64.b64encode(_build_silent_wav()).decode("ascii")
        return TTSSynthesisResult(
            audio_base64=stub_audio,
            mime_type="audio/wav",
            language_code=language_code,
            char_count=len(text),
            provider=self.provider_name,
            slow_mode=slow_mode,
            fallback_to_browser=True,
        )


class MockModelGateway:
    provider_name = "mock"

    def __init__(self, *, model_tag: str = "mock") -> None:
        self.provider_name = model_tag if model_tag != "mock" else "mock"

    async def generate_structured(
        self,
        *,
        schema_name: str,
        system_prompt: str,
        user_input: str,
        prompt_version: str = "v1",
        response_schema: dict | None = None,
    ) -> LLMExtractionResponse:
        _ = (system_prompt, response_schema)
        return LLMExtractionResponse(
            schema_name=schema_name,
            structured_payload={
                "source_text": user_input,
                "ambiguity_detected": False,
                "clarification_question_te": None,
                "note": "mock_structured_output",
            },
            model_version="mock-structured-v1"
            if self.provider_name == "mock"
            else f"mock-dry-run:{self.provider_name}",
            prompt_version=prompt_version,
            input_tokens=max(1, len(user_input) // 4),
            output_tokens=24,
        )


class MockVisionAdapter:
    provider_name = "mock"

    def __init__(self, *, model_tag: str = "mock") -> None:
        self.provider_name = model_tag if model_tag != "mock" else "mock"

    async def extract_untrusted_document(
        self,
        *,
        doc_type: str,
        redacted_text_or_caption: str,
        image_bytes: bytes | None = None,
        mime_type: str | None = None,
        language_code: str = "te",
    ) -> UntrustedDocumentExtraction:
        _ = (image_bytes, mime_type, language_code)
        wrapped = wrap_untrusted_ocr_text(redacted_text_or_caption)
        _, mock_summary = render_prompt("document_sandbox", "mock_summary_te")
        return UntrustedDocumentExtraction(
            doc_type=doc_type,
            extracted_fields={
                "sandbox_enforced": not wrapped.tool_calling_enabled,
                "raw_char_length": len(redacted_text_or_caption),
            },
            plain_telugu_summary=mock_summary,
            tool_calls_attempted=0,
            provider=self.provider_name,
            is_legible=True,
            retry_hint=None,
        )


def compute_deterministic_embedding_768(text: str) -> list[float]:
    """Deterministic unit-normalized 768-dim vector via token SHA-256 projection (offline CI)."""
    vec = [0.0] * 768
    tokens = re.findall(r"[\w\u0900-\u0d7f]+", text.lower()) or [text.lower() or "empty"]
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        for idx_byte in range(0, 32, 4):
            bucket = int.from_bytes(digest[idx_byte : idx_byte + 2], "big") % 768
            sign = 1.0 if digest[idx_byte + 2] % 2 == 0 else -1.0
            vec[bucket] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


class MockEmbeddingAdapter:
    provider_name = "mock"

    def __init__(self, *, model_tag: str = "mock") -> None:
        self.model_name = model_tag
        self.provider_name = model_tag if model_tag != "mock" else "mock"

    async def embed(self, text: str) -> EmbeddingResult:
        vec = compute_deterministic_embedding_768(text)
        return EmbeddingResult(
            vector=vec,
            dimensions=len(vec),
            provider=self.provider_name,
            model_name=self.model_name,
        )
