"""Swappable live & dry-run adapters (Sarvam, Gemini, Whisper, BHASHINI, OpenAI, Ollama).

Routing policy:
- If an external key is configured (or Ollama HTTP is explicitly active), real httpx calls run.
- In `development`/`test` with blank API keys and `strict_credentials=False`, requests fall back
  deterministically to `mock` / `dry-run` so local dev & CI run cleanly at ₹0 cost.
- In `staging`/`production` (or `strict_credentials=True`), missing keys raise RuntimeError.
"""

import base64
import io
import json
import math
import os
import re
import wave
from collections.abc import Callable
from typing import Any

import httpx

from app.core.config import Settings
from app.services.docs.sandbox import wrap_untrusted_ocr_text
from app.services.gateways.interfaces import (
    DetectedNumber,
    EmbeddingResult,
    LLMExtractionResponse,
    SpeechTranscriptionResult,
    TTSSynthesisResult,
    UntrustedDocumentExtraction,
)
from app.services.gateways.mock_adapters import (
    MockEmbeddingAdapter,
    MockModelGateway,
    MockSpeechAdapter,
    MockTTSAdapter,
    MockVisionAdapter,
)

_NUMBER_RE = re.compile(r"(?:₹\s*)?\d+(?:,\d+)*(?:\.\d+)?")


def _extract_numbers(text: str) -> list[DetectedNumber]:
    return [
        DetectedNumber(
            raw_token=m.group(0),
            parsed_value=m.group(0).replace("₹", "").replace(",", "").strip(),
            is_currency="₹" in m.group(0),
        )
        for m in _NUMBER_RE.finditer(text)
    ]


def _parse_json_dict(raw_text: str, fallback_note: str) -> dict[str, Any]:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE).strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    return {"raw_text": raw_text, "note": fallback_note}


def _normalize_768(vec: list[float]) -> list[float]:
    trimmed = [float(x) for x in vec[:768]]
    if len(trimmed) < 768:
        trimmed.extend([0.0] * (768 - len(trimmed)))
    norm = math.sqrt(sum(v * v for v in trimmed)) or 1.0
    return [round(v / norm, 6) for v in trimmed]


def _require_credential(provider: str, value: str, env_var: str) -> None:
    if not value:
        raise RuntimeError(
            f"Provider '{provider}' selected, but {env_var} is not configured. "
            "Set the key in .env or switch back to 'mock' for local dev."
        )


def _credential_for(provider: str, settings: Settings) -> tuple[str, str]:
    mapping = {
        "sarvam": (settings.sarvam_api_key, "SARVAM_API_KEY"),
        "sarvam_vision": (settings.sarvam_api_key, "SARVAM_API_KEY"),
        "gemini": (settings.gemini_api_key, "GEMINI_API_KEY"),
        "gemini_audio": (settings.gemini_api_key, "GEMINI_API_KEY"),
        "gemini_tts": (settings.gemini_api_key, "GEMINI_API_KEY"),
        "openai": (settings.openai_api_key, "OPENAI_API_KEY"),
        "whisper": (settings.openai_api_key, "OPENAI_API_KEY"),
        "bhashini": (settings.bhashini_api_key, "BHASHINI_API_KEY"),
        "indic_conformer": (settings.bhashini_api_key, "BHASHINI_API_KEY"),
    }
    return mapping.get(provider, ("", f"{provider.upper()}_API_KEY"))


def _should_dry_run(
    provider: str,
    settings: Settings,
    *,
    strict_credentials: bool,
    has_custom_client: bool,
) -> bool:
    if strict_credentials:
        return False
    if has_custom_client:
        return False
    if settings.app_env not in ("development", "test"):
        return False
    if provider == "ollama":
        if os.getenv("OLLAMA_LIVE", "").lower() in ("1", "true", "yes"):
            return False
        return True
    key_val, _ = _credential_for(provider, settings)
    return not bool(key_val)


async def _post_json(
    client_override: httpx.AsyncClient | None,
    url: str,
    *,
    headers: dict[str, str] | None = None,
    params: dict[str, str] | None = None,
    json_body: dict[str, Any] | None = None,
    data: dict[str, Any] | None = None,
    files: dict[str, Any] | None = None,
    timeout: float = 30.0,
) -> dict[str, Any]:
    if client_override is not None:
        resp = await client_override.post(
            url, headers=headers, params=params, json=json_body, data=data, files=files
        )
        resp.raise_for_status()
        return dict(resp.json())
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(
            url, headers=headers, params=params, json=json_body, data=data, files=files
        )
        resp.raise_for_status()
        return dict(resp.json())


def _clean_mime(mime_type: str | None, default: str) -> str:
    cleaned = (mime_type or "").split(";", 1)[0].strip().lower()
    return cleaned or default


def _wrap_pcm_as_wav(
    pcm_bytes: bytes,
    *,
    sample_rate: int = 24000,
    channels: int = 1,
    sample_width: int = 2,
) -> bytes:
    """Wrap raw L16 PCM audio bytes in a standard RIFF/WAVE header for browser playback."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(sample_width)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


def _normalize_gemini_model(model_name: str, default: str) -> str:
    candidate = (model_name or "").strip()
    if candidate.endswith("-audio"):
        candidate = candidate[: -len("-audio")]
    return candidate if "gemini" in candidate else default


def _safe_gemini_text(payload: dict[str, Any]) -> str:
    candidates = payload.get("candidates") or []
    if candidates and isinstance(candidates[0], dict):
        parts = candidates[0].get("content", {}).get("parts", [])
        if parts and isinstance(parts[0], dict):
            return str(parts[0].get("text") or "")
    return ""


class ConfiguredSpeechAdapter:
    """Swappable ASR adapter for Sarvam Saaras / Direct Audio Gemini / Whisper / BHASHINI."""

    def __init__(
        self,
        provider_name: str,
        settings: Settings,
        *,
        model_name: str | None = None,
        strict_credentials: bool = False,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.provider_name = provider_name
        self.settings = settings
        self.model_name = model_name or provider_name
        self.strict_credentials = strict_credentials
        self._http_client = http_client

    async def transcribe(
        self,
        audio_bytes: bytes,
        *,
        language_hint: str = "te-IN",
        mime_type: str = "audio/wav",
    ) -> SpeechTranscriptionResult:
        if _should_dry_run(
            self.provider_name,
            self.settings,
            strict_credentials=self.strict_credentials,
            has_custom_client=self._http_client is not None,
        ):
            return await MockSpeechAdapter(
                model_tag=f"dry-run:{self.provider_name}:{self.model_name}"
            ).transcribe(audio_bytes, language_hint=language_hint, mime_type=mime_type)

        key_val, key_env = _credential_for(self.provider_name, self.settings)
        _require_credential(self.provider_name, key_val, key_env)

        try:
            transcript, detected_lang = await self._call_provider(
                audio_bytes,
                language_hint=language_hint,
                mime_type=mime_type,
                api_key=key_val,
            )
        except Exception as exc:
            raise RuntimeError(
                f"ASR provider '{self.provider_name}' failed: {exc}"
            ) from exc

        nums = _extract_numbers(transcript)
        fallback_lang = "te-IN" if language_hint == "unknown" else language_hint
        return SpeechTranscriptionResult(
            transcript=transcript,
            language_code=detected_lang or fallback_lang,
            confidence=0.9,
            detected_numbers=nums,
            requires_readback_confirmation=True,
            provider=f"{self.provider_name}:{self.model_name}",
            audio_duration_sec=max(1.0, len(audio_bytes) / 16000.0),
        )

    async def _call_provider(
        self,
        audio_bytes: bytes,
        *,
        language_hint: str,
        mime_type: str,
        api_key: str,
    ) -> tuple[str, str]:
        if self.provider_name == "sarvam":
            mode = "translate" if "translate" in self.model_name.lower() else "codemix"
            data = {
                "model": "saaras:v4",
                "mode": mode,
                "language_code": "unknown" if language_hint == "unknown" else language_hint,
            }
            payload = await _post_json(
                self._http_client,
                "https://api.sarvam.ai/speech-to-text",
                headers={"api-subscription-key": api_key},
                data=data,
                files={"file": ("audio.wav", audio_bytes, "audio/wav")},
            )
            return str(payload.get("transcript", "")), str(
                payload.get("language_code") or language_hint
            )

        if self.provider_name in ("gemini", "gemini_audio"):
            model = _normalize_gemini_model(self.model_name, "gemini-3.8-flash")
            b64 = base64.b64encode(audio_bytes).decode("ascii")
            clean_audio_mime = _clean_mime(mime_type, "audio/wav")
            body = {
                "contents": [
                    {
                        "parts": [
                            {
                                "text": (
                                    "Transcribe this Indian micro-business voice note verbatim, "
                                    "preserving mixed Indic+English numbers and currency amounts. "
                                    "Output only the transcript text. "
                                    f"Language hint: {language_hint}"
                                )
                            },
                            {"inlineData": {"mimeType": clean_audio_mime, "data": b64}},
                        ]
                    }
                ]
            }
            payload = await _post_json(
                self._http_client,
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": api_key},
                json_body=body,
            )
            return _safe_gemini_text(payload).strip(), (
                "te-IN" if language_hint == "unknown" else language_hint
            )

        if self.provider_name == "whisper":
            model = "whisper-1" if "whisper" in self.model_name else self.model_name
            payload = await _post_json(
                self._http_client,
                "https://api.openai.com/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {api_key}"},
                data={"model": model},
                files={"file": ("audio.wav", audio_bytes, "audio/wav")},
            )
            return str(payload.get("text", "")), language_hint

        if self.provider_name in ("bhashini", "indic_conformer"):
            src_lang = "te" if language_hint == "unknown" else language_hint.split("-")[0]
            body = {
                "pipelineTasks": [
                    {"taskType": "asr", "config": {"language": {"sourceLanguage": src_lang}}}
                ],
                "inputData": {"audio": [{"audioContent": base64.b64encode(audio_bytes).decode()}]},
            }
            payload = await _post_json(
                self._http_client,
                "https://dhruva-api.bhashini.gov.in/services/inference/pipeline",
                headers={"Authorization": api_key, "userID": self.settings.bhashini_user_id},
                json_body=body,
            )
            outputs = payload.get("pipelineResponse") or [{}]
            source = (outputs[0].get("output") or [{}])[0].get("source", "")
            return str(source), language_hint

        raise ValueError(f"Unsupported speech provider: {self.provider_name}")


class ConfiguredTTSAdapter:
    """Swappable TTS adapter for Sarvam Bulbul v4/v3 / Gemini TTS / BHASHINI."""

    def __init__(
        self,
        provider_name: str,
        settings: Settings,
        *,
        model_name: str | None = None,
        strict_credentials: bool = False,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.provider_name = provider_name
        self.settings = settings
        self.model_name = model_name or provider_name
        self.strict_credentials = strict_credentials
        self._http_client = http_client

    async def synthesize(
        self,
        text: str,
        *,
        language_code: str = "te-IN",
        slow_mode: bool = False,
    ) -> TTSSynthesisResult:
        if _should_dry_run(
            self.provider_name,
            self.settings,
            strict_credentials=self.strict_credentials,
            has_custom_client=self._http_client is not None,
        ):
            return await MockTTSAdapter(
                model_tag=f"dry-run:{self.provider_name}:{self.model_name}"
            ).synthesize(text, language_code=language_code, slow_mode=slow_mode)

        key_val, key_env = _credential_for(self.provider_name, self.settings)
        _require_credential(self.provider_name, key_val, key_env)

        if self.provider_name == "sarvam":
            # Sarvam uses bulbul:v3 for Malayalam and bulbul:v4-flash for other Indic langs
            active_model = (
                "bulbul:v3"
                if language_code.lower().startswith("ml")
                else ("bulbul:v4-flash" if "bulbul" in self.model_name else self.model_name)
            )
            payload = await _post_json(
                self._http_client,
                "https://api.sarvam.ai/text-to-speech",
                headers={"api-subscription-key": key_val},
                json_body={
                    "inputs": [text],
                    "target_language_code": language_code,
                    "model": active_model,
                    "pace": 0.75 if slow_mode else 1.0,
                },
            )
            audios = payload.get("audios") or [""]
            return TTSSynthesisResult(
                audio_base64=str(audios[0]),
                mime_type="audio/wav",
                language_code=language_code,
                char_count=len(text),
                provider=f"sarvam:{active_model}",
                slow_mode=slow_mode,
            )

        if self.provider_name in ("gemini", "gemini_tts"):
            model = _normalize_gemini_model(self.model_name, "gemini-3.8-flash-lite-tts")
            spoken_prompt = (
                f"Speak slowly and clearly in {language_code}: {text}"
                if slow_mode
                else text
            )
            payload = await _post_json(
                self._http_client,
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": key_val},
                json_body={
                    "contents": [{"parts": [{"text": spoken_prompt}]}],
                    "generationConfig": {
                        "responseModalities": ["AUDIO"],
                        "speechConfig": {
                            "voiceConfig": {
                                "prebuiltVoiceConfig": {"voiceName": "Kore"},
                            }
                        },
                    },
                },
            )
            candidates = payload.get("candidates") or [{}]
            parts = candidates[0].get("content", {}).get("parts", [{}])
            inline = parts[0].get("inlineData", {})
            raw_b64 = str(inline.get("data", ""))
            raw_mime = str(inline.get("mimeType") or "audio/wav")
            out_mime = _clean_mime(raw_mime, "audio/wav")
            out_b64 = raw_b64
            if raw_b64 and ("pcm" in raw_mime.lower() or "l16" in raw_mime.lower()):
                rate_match = re.search(r"rate=(\d+)", raw_mime, re.IGNORECASE)
                sample_rate = int(rate_match.group(1)) if rate_match else 24000
                wav_bytes = _wrap_pcm_as_wav(
                    base64.b64decode(raw_b64), sample_rate=sample_rate
                )
                out_b64 = base64.b64encode(wav_bytes).decode("ascii")
                out_mime = "audio/wav"
            return TTSSynthesisResult(
                audio_base64=out_b64,
                mime_type=out_mime,
                language_code=language_code,
                char_count=len(text),
                provider=f"gemini_tts:{model}",
                slow_mode=slow_mode,
            )

        if self.provider_name == "bhashini":
            src_lang = language_code.split("-")[0]
            payload = await _post_json(
                self._http_client,
                "https://dhruva-api.bhashini.gov.in/services/inference/pipeline",
                headers={"Authorization": key_val, "userID": self.settings.bhashini_user_id},
                json_body={
                    "pipelineTasks": [
                        {"taskType": "tts", "config": {"language": {"sourceLanguage": src_lang}}}
                    ],
                    "inputData": {"input": [{"source": text}]},
                },
            )
            outputs = payload.get("pipelineResponse") or [{}]
            audio_b64 = (outputs[0].get("audio") or [{}])[0].get("audioContent", "")
            return TTSSynthesisResult(
                audio_base64=str(audio_b64),
                mime_type="audio/wav",
                language_code=language_code,
                char_count=len(text),
                provider="bhashini:tts",
                slow_mode=slow_mode,
            )

        raise ValueError(f"Unsupported TTS provider: {self.provider_name}")


class ConfiguredModelGateway:
    """Swappable structured-output LLM gateway for Gemini / Sarvam / Ollama / OpenAI."""

    def __init__(
        self,
        provider_name: str,
        settings: Settings,
        *,
        model_name: str | None = None,
        strict_credentials: bool = False,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.provider_name = provider_name
        self.settings = settings
        self.model_name = model_name or settings.ollama_model
        self.strict_credentials = strict_credentials
        self._http_client = http_client

    async def generate_structured(
        self,
        *,
        schema_name: str,
        system_prompt: str,
        user_input: str,
        prompt_version: str = "v1",
    ) -> LLMExtractionResponse:
        if _should_dry_run(
            self.provider_name,
            self.settings,
            strict_credentials=self.strict_credentials,
            has_custom_client=self._http_client is not None,
        ):
            return await MockModelGateway(
                model_tag=f"{self.provider_name}:{self.model_name}"
            ).generate_structured(
                schema_name=schema_name,
                system_prompt=system_prompt,
                user_input=user_input,
                prompt_version=prompt_version,
            )

        if self.provider_name == "ollama":
            base = self.settings.ollama_base_url.rstrip("/")
            model = self.settings.ollama_model if self.model_name == "ollama" else self.model_name
            payload = await _post_json(
                self._http_client,
                f"{base}/api/chat",
                json_body={
                    "model": model,
                    "format": "json",
                    "stream": False,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_input},
                    ],
                },
            )
            content = str(payload.get("message", {}).get("content", "{}"))
            return LLMExtractionResponse(
                schema_name=schema_name,
                structured_payload=_parse_json_dict(content, "ollama_json"),
                model_version=f"ollama:{model}",
                prompt_version=prompt_version,
                input_tokens=int(payload.get("prompt_eval_count", 0) or 0),
                output_tokens=int(payload.get("eval_count", 0) or 0),
            )

        key_val, key_env = _credential_for(self.provider_name, self.settings)
        _require_credential(self.provider_name, key_val, key_env)

        if self.provider_name == "gemini":
            model = _normalize_gemini_model(self.model_name, "gemini-3.8-flash")
            payload = await _post_json(
                self._http_client,
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": key_val},
                json_body={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_input}]}],
                    "generationConfig": {"responseMimeType": "application/json"},
                },
            )
            content = _safe_gemini_text(payload)
            usage = payload.get("usageMetadata", {})
            return LLMExtractionResponse(
                schema_name=schema_name,
                structured_payload=_parse_json_dict(content, "gemini_json"),
                model_version=f"gemini:{model}",
                prompt_version=prompt_version,
                input_tokens=int(usage.get("promptTokenCount", 0) or 0),
                output_tokens=int(usage.get("candidatesTokenCount", 0) or 0),
            )

        if self.provider_name == "sarvam":
            model = self.model_name if "sarvam" in self.model_name else "sarvam-105b"
            payload = await _post_json(
                self._http_client,
                "https://api.sarvam.ai/v1/chat/completions",
                headers={"api-subscription-key": key_val},
                json_body={
                    "model": model,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_input},
                    ],
                },
            )
            choices = payload.get("choices") or [{}]
            content = str(choices[0].get("message", {}).get("content", "{}"))
            usage = payload.get("usage", {})
            return LLMExtractionResponse(
                schema_name=schema_name,
                structured_payload=_parse_json_dict(content, "sarvam_json"),
                model_version=f"sarvam:{model}",
                prompt_version=prompt_version,
                input_tokens=int(usage.get("prompt_tokens", 0) or 0),
                output_tokens=int(usage.get("completion_tokens", 0) or 0),
            )

        if self.provider_name == "openai":
            model = self.model_name if self.model_name != "openai" else "gpt-4o-mini"
            payload = await _post_json(
                self._http_client,
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {key_val}"},
                json_body={
                    "model": model,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_input},
                    ],
                },
            )
            choices = payload.get("choices") or [{}]
            content = str(choices[0].get("message", {}).get("content", "{}"))
            usage = payload.get("usage", {})
            return LLMExtractionResponse(
                schema_name=schema_name,
                structured_payload=_parse_json_dict(content, "openai_json"),
                model_version=f"openai:{model}",
                prompt_version=prompt_version,
                input_tokens=int(usage.get("prompt_tokens", 0) or 0),
                output_tokens=int(usage.get("completion_tokens", 0) or 0),
            )

        raise ValueError(f"Unsupported LLM provider: {self.provider_name}")


class ConfiguredVisionAdapter:
    """Swappable isolated untrusted-document VLM adapter (A08: strict zero-tool privilege)."""

    def __init__(
        self,
        provider_name: str,
        settings: Settings,
        *,
        model_name: str | None = None,
        strict_credentials: bool = False,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.provider_name = provider_name
        self.settings = settings
        self.model_name = model_name or provider_name
        self.strict_credentials = strict_credentials
        self._http_client = http_client

    async def extract_untrusted_document(
        self,
        *,
        doc_type: str,
        redacted_text_or_caption: str,
        image_bytes: bytes | None = None,
        mime_type: str | None = None,
    ) -> UntrustedDocumentExtraction:
        if _should_dry_run(
            self.provider_name,
            self.settings,
            strict_credentials=self.strict_credentials,
            has_custom_client=self._http_client is not None,
        ):
            return await MockVisionAdapter(
                model_tag=f"dry-run:{self.provider_name}:{self.model_name}"
            ).extract_untrusted_document(
                doc_type=doc_type,
                redacted_text_or_caption=redacted_text_or_caption,
                image_bytes=image_bytes,
                mime_type=mime_type,
            )

        key_val, key_env = _credential_for(self.provider_name, self.settings)
        if self.provider_name != "ollama":
            _require_credential(self.provider_name, key_val, key_env)

        wrapped = wrap_untrusted_ocr_text(redacted_text_or_caption)
        sandbox_prompt = (
            f"{wrapped.system_instruction}\n\n"
            f"Document type: {doc_type}.\n"
            "Return strict JSON only with keys: "
            '{"vendor_name": string|null, "detected_amounts_inr": [string], '
            '"line_items": [{"item": string, "amount_inr": string}], '
            '"key_issues": [string], '
            '"plain_telugu_summary": string, '
            '"plain_hindi_summary": string, '
            '"plain_english_summary": string}. '
            "Never include bank account numbers, IFSC, Aadhaar, PAN, or phone numbers.\n\n"
            f"{wrapped.user_payload}"
        )

        # A08 invariant: never send `tools` or `function_declarations` to VLM endpoints.
        if self.provider_name == "gemini":
            model = _normalize_gemini_model(self.model_name, "gemini-3.8-flash")
            parts: list[dict[str, Any]] = [{"text": sandbox_prompt}]
            if image_bytes:
                parts.append(
                    {
                        "inlineData": {
                            "mimeType": _clean_mime(mime_type, "image/jpeg"),
                            "data": base64.b64encode(image_bytes).decode("ascii"),
                        }
                    }
                )
            payload = await _post_json(
                self._http_client,
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": key_val},
                json_body={
                    "contents": [{"role": "user", "parts": parts}],
                    "generationConfig": {"responseMimeType": "application/json"},
                },
            )
            parsed = _parse_json_dict(_safe_gemini_text(payload), "gemini_vlm")
        elif self.provider_name == "sarvam_vision":
            payload = await _post_json(
                self._http_client,
                "https://api.sarvam.ai/v1/chat/completions",
                headers={"api-subscription-key": key_val},
                json_body={
                    "model": "sarvam-vision-2.1",
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": sandbox_prompt}],
                },
            )
            raw = str((payload.get("choices") or [{}])[0].get("message", {}).get("content", "{}"))
            parsed = _parse_json_dict(raw, "sarvam_vlm")
        elif self.provider_name == "openai":
            model = "gpt-4o-mini" if self.model_name == "openai" else self.model_name
            payload = await _post_json(
                self._http_client,
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {key_val}"},
                json_body={
                    "model": model,
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": sandbox_prompt}],
                },
            )
            raw = str((payload.get("choices") or [{}])[0].get("message", {}).get("content", "{}"))
            parsed = _parse_json_dict(raw, "openai_vlm")
        else:
            raise ValueError(f"Unsupported VLM provider: {self.provider_name}")

        summary_te = str(
            parsed.get("plain_telugu_summary")
            or "పత్రం చదవబడింది. వివరాలను సరిచూసుకోండి."
        )
        return UntrustedDocumentExtraction(
            doc_type=doc_type,
            extracted_fields={"sandbox_enforced": True, **parsed},
            plain_telugu_summary=summary_te,
            tool_calls_attempted=0,
            provider=f"{self.provider_name}:{self.model_name}",
        )


class ConfiguredEmbeddingAdapter:
    """Swappable 768-dim embedding adapter matching pgvector `VECTOR(768)`."""

    def __init__(
        self,
        provider_name: str,
        settings: Settings,
        *,
        model_name: str | None = None,
        strict_credentials: bool = False,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.provider_name = provider_name
        self.settings = settings
        self.model_name = model_name or settings.embedding_model
        self.strict_credentials = strict_credentials
        self._http_client = http_client

    async def embed(self, text: str) -> EmbeddingResult:
        if _should_dry_run(
            self.provider_name,
            self.settings,
            strict_credentials=self.strict_credentials,
            has_custom_client=self._http_client is not None,
        ):
            return await MockEmbeddingAdapter(
                model_tag=f"dry-run:{self.provider_name}:{self.model_name}"
            ).embed(text)

        if self.provider_name == "ollama":
            base = self.settings.ollama_base_url.rstrip("/")
            model = self.model_name or "nomic-embed-text"
            payload = await _post_json(
                self._http_client,
                f"{base}/api/embeddings",
                json_body={"model": model, "prompt": text},
            )
            vec = _normalize_768(list(payload.get("embedding") or []))
            return EmbeddingResult(
                vector=vec,
                dimensions=768,
                provider="ollama",
                model_name=model,
            )

        if self.provider_name == "gemini":
            _require_credential("gemini", self.settings.gemini_api_key, "GEMINI_API_KEY")
            model = (
                self.model_name if "embedding" in self.model_name else "gemini-embedding-001"
            )
            payload = await _post_json(
                self._http_client,
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:embedContent",
                headers={"x-goog-api-key": self.settings.gemini_api_key},
                json_body={
                    "model": f"models/{model}",
                    "content": {"parts": [{"text": text}]},
                    "outputDimensionality": 768,
                },
            )
            values = list(payload.get("embedding", {}).get("values") or [])
            vec = _normalize_768(values)
            return EmbeddingResult(
                vector=vec,
                dimensions=768,
                provider="gemini",
                model_name=model,
            )

        raise ValueError(f"Unsupported embedding provider: {self.provider_name}")


_BUILDERS: dict[str, Callable[..., Any]] = {
    "speech": ConfiguredSpeechAdapter,
    "tts": ConfiguredTTSAdapter,
    "llm": ConfiguredModelGateway,
    "vlm": ConfiguredVisionAdapter,
    "embedding": ConfiguredEmbeddingAdapter,
}
