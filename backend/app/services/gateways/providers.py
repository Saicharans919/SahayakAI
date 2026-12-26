"""Swappable live & dry-run adapters (Sarvam, Gemini, Whisper, BHASHINI, OpenAI, Ollama).

Routing policy:
- If an external key is configured (or Ollama HTTP is explicitly active), real httpx calls run.
- In `development`/`test` with blank API keys and `strict_credentials=False`, requests fall back
  deterministically to `mock` / `dry-run` so local dev & CI run cleanly at ₹0 cost.
- In `staging`/`production` (or `strict_credentials=True`), missing keys raise RuntimeError.
"""

import asyncio
import base64
import hashlib
import io
import json
import math
import os
import re
import wave
from collections import OrderedDict
from typing import Any

import httpx

from app.core.config import Settings
from app.core.language import (
    native_script_lock_instruction,
    normalize_bcp47_lang,
    normalize_short_lang,
    sanitize_tts_text,
)
from app.services.docs.sandbox import wrap_untrusted_ocr_text
from app.services.gateways.diagnostics import provider_for_url, provider_health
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
    cleaned = (raw_text or "").strip()
    if not cleaned:
        return {"parse_error": True, "raw_text": "", "note": fallback_note}
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE).strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    return {"parse_error": True, "raw_text": raw_text, "note": fallback_note}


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


_SHARED_HTTP_CLIENT: httpx.AsyncClient | None = None
_EMBEDDING_CACHE: OrderedDict[tuple[str, str, str], list[float]] = OrderedDict()
_EMBEDDING_CACHE_MAX = 256
_RETRYABLE_STATUS_CODES = frozenset({429, 503})
_MAX_HTTP_RETRIES = 2
_MAX_RETRY_AFTER_SEC = 2.0


def init_shared_http_client() -> httpx.AsyncClient:
    """Create the shared app-lifespan pooled httpx.AsyncClient."""
    global _SHARED_HTTP_CLIENT
    if _SHARED_HTTP_CLIENT is None or _SHARED_HTTP_CLIENT.is_closed:
        _SHARED_HTTP_CLIENT = httpx.AsyncClient(
            limits=httpx.Limits(max_connections=40, max_keepalive_connections=20),
            timeout=httpx.Timeout(25.0, connect=5.0),
        )
    return _SHARED_HTTP_CLIENT


async def close_shared_http_client() -> None:
    """Cleanly close the shared app-lifespan httpx.AsyncClient."""
    global _SHARED_HTTP_CLIENT
    if _SHARED_HTTP_CLIENT is not None and not _SHARED_HTTP_CLIENT.is_closed:
        await _SHARED_HTTP_CLIENT.aclose()
    _SHARED_HTTP_CLIENT = None


def get_shared_http_client() -> httpx.AsyncClient:
    """Return the active shared HTTP client, initializing lazily if needed."""
    return init_shared_http_client()


def clear_embedding_cache() -> None:
    _EMBEDDING_CACHE.clear()


def _parse_retry_after(resp: httpx.Response, attempt: int) -> float:
    raw = resp.headers.get("Retry-After")
    if raw:
        try:
            return min(_MAX_RETRY_AFTER_SEC, max(0.05, float(raw.strip())))
        except ValueError:
            pass
    return min(_MAX_RETRY_AFTER_SEC, 0.4 * (2**attempt))


def _gemini_fallback_model(model: str) -> str | None:
    clean = (model or "").strip()
    if clean == "gemini-2.5-flash":
        return "gemini-2.5-flash-lite"
    if clean == "gemini-2.5-pro-preview-tts":
        return "gemini-2.5-flash-preview-tts"
    if clean == "gemini-2.5-flash-preview-tts":
        return "gemini-2.5-pro-preview-tts"
    return None


async def _post_json(
    client_override: httpx.AsyncClient | None,
    url: str,
    *,
    headers: dict[str, str] | None = None,
    params: dict[str, str] | None = None,
    json_body: dict[str, Any] | None = None,
    data: dict[str, Any] | None = None,
    files: dict[str, Any] | None = None,
    timeout: float = 25.0,
) -> dict[str, Any]:
    async def send() -> dict[str, Any]:
        return await _post_json_wire(client_override, url, headers=headers, params=params,
                                     json_body=json_body, data=data, files=files, timeout=timeout)

    # Injected transports (fixtures/custom clients) never pollute observed live health.
    if client_override is not None:
        return await send()
    return await provider_health.call(provider_for_url(url), send)


async def _post_json_wire(
    client_override: httpx.AsyncClient | None, url: str, *,
    headers: dict[str, str] | None, params: dict[str, str] | None, json_body: dict[str, Any] | None,
    data: dict[str, Any] | None, files: dict[str, Any] | None, timeout: float,
) -> dict[str, Any]:
    client = client_override if client_override is not None else get_shared_http_client()
    last_exc: Exception | None = None
    for attempt in range(_MAX_HTTP_RETRIES + 1):
        try:
            req_kwargs: dict[str, Any] = {
                "headers": headers,
                "params": params,
                "json": json_body,
                "data": data,
                "files": files,
            }
            if client_override is None:
                req_kwargs["timeout"] = timeout
            resp = await client.post(url, **req_kwargs)
            if resp.status_code in _RETRYABLE_STATUS_CODES and attempt < _MAX_HTTP_RETRIES:
                await asyncio.sleep(_parse_retry_after(resp, attempt))
                continue
            resp.raise_for_status()
            parsed = resp.json()
            return dict(parsed) if isinstance(parsed, dict) else {}
        except httpx.HTTPStatusError as exc:
            last_exc = exc
            if (
                exc.response.status_code in _RETRYABLE_STATUS_CODES
                and attempt < _MAX_HTTP_RETRIES
            ):
                await asyncio.sleep(_parse_retry_after(exc.response, attempt))
                continue
            raise
        except (httpx.TimeoutException, httpx.ConnectError) as exc:
            last_exc = exc
            if attempt < _MAX_HTTP_RETRIES:
                await asyncio.sleep(min(_MAX_RETRY_AFTER_SEC, 0.3 * (2**attempt)))
                continue
            raise
    if last_exc is not None:
        raise last_exc
    raise RuntimeError(f"POST request failed for {url}")


async def _post_gemini_with_fallback(
    client_override: httpx.AsyncClient | None,
    model: str,
    api_key: str,
    json_body: dict[str, Any],
    *,
    expect_audio: bool = False,
) -> tuple[dict[str, Any], str]:
    """Call Gemini v1beta generateContent with 429/503 retry and automatic Flash->Lite fallback."""
    candidates_models = [model]
    fb = _gemini_fallback_model(model)
    if fb and fb != model:
        candidates_models.append(fb)

    last_exc: Exception | None = None
    last_payload: dict[str, Any] = {}
    last_model = model
    for idx, active_model in enumerate(candidates_models):
        last_model = active_model
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{active_model}:generateContent"
        try:
            payload = await _post_json(
                client_override,
                url,
                headers={"x-goog-api-key": api_key},
                json_body=json_body,
            )
            last_payload = payload
            has_content = (
                bool(_safe_gemini_inline_audio(payload)[0])
                if expect_audio
                else bool(_safe_gemini_text(payload).strip())
            )
            if has_content or idx == len(candidates_models) - 1:
                return payload, active_model
        except (httpx.HTTPError, RuntimeError) as exc:
            last_exc = exc
            if idx == len(candidates_models) - 1:
                raise
    if last_exc is not None:
        raise last_exc
    return last_payload, last_model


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
    candidates = payload.get("candidates")
    if isinstance(candidates, list) and candidates and isinstance(candidates[0], dict):
        content = candidates[0].get("content")
        if isinstance(content, dict):
            parts = content.get("parts")
            if isinstance(parts, list) and parts and isinstance(parts[0], dict):
                return str(parts[0].get("text") or "")
    return ""


def _safe_gemini_inline_audio(payload: dict[str, Any]) -> tuple[str, str]:
    candidates = payload.get("candidates")
    if not isinstance(candidates, list):
        return "", "audio/wav"
    for candidate in candidates:
        if not isinstance(candidate, dict):
            continue
        content = candidate.get("content")
        if not isinstance(content, dict):
            continue
        parts = content.get("parts")
        if not isinstance(parts, list):
            continue
        for part in parts:
            if not isinstance(part, dict):
                continue
            inline = part.get("inlineData") or part.get("inline_data")
            if isinstance(inline, dict):
                data = str(inline.get("data") or "")
                if data:
                    mime = str(inline.get("mimeType") or inline.get("mime_type") or "audio/wav")
                    return data, mime
    return "", "audio/wav"


def _safe_choice_content(payload: dict[str, Any]) -> str:
    choices = payload.get("choices")
    if isinstance(choices, list) and choices and isinstance(choices[0], dict):
        msg = choices[0].get("message")
        if isinstance(msg, dict):
            return str(msg.get("content") or "{}")
    return "{}"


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
            model = _normalize_gemini_model(self.model_name, "gemini-2.5-flash")
            if language_hint == "unknown":
                lang_clause = (
                    "Auto-detect spoken Indian language(s) (code-mixed Telugu, Hindi, English, etc.). "
                    "Preserve native script for Indic words."
                )
                return_lang = "unknown"
            else:
                effective_hint = normalize_bcp47_lang(language_hint, default="te-IN")
                script_rule = native_script_lock_instruction(effective_hint)
                lang_clause = f"Locked language: {effective_hint}. {script_rule}"
                return_lang = effective_hint
            b64 = base64.b64encode(audio_bytes).decode("ascii")
            clean_audio_mime = _clean_mime(mime_type, "audio/wav")
            body = {
                "contents": [
                    {
                        "parts": [
                            {
                                "text": (
                                    "Transcribe this Indian micro-business voice note verbatim. "
                                    f"{lang_clause} "
                                    "Preserve spoken amounts as standard digits (0-9) and ₹. "
                                    "Output only the transcript text."
                                )
                            },
                            {"inlineData": {"mimeType": clean_audio_mime, "data": b64}},
                        ]
                    }
                ]
            }
            payload, _used_model = await _post_gemini_with_fallback(
                self._http_client, model, api_key, body
            )
            return _safe_gemini_text(payload).strip(), return_lang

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
            model = _normalize_gemini_model(self.model_name, "gemini-2.5-flash-preview-tts")
            norm_lang = normalize_bcp47_lang(language_code, default="te-IN")
            pure_text = sanitize_tts_text(text, norm_lang)
            speech_body: dict[str, Any] = {
                "contents": [{"role": "user", "parts": [{"text": pure_text}]}],
                "generationConfig": {
                    "responseModalities": ["AUDIO"],
                    "speechConfig": {
                        "voiceConfig": {
                            "prebuiltVoiceConfig": {"voiceName": "Kore"},
                        },
                    },
                },
            }
            try:
                payload, used_model = await _post_gemini_with_fallback(
                    self._http_client, model, key_val, speech_body, expect_audio=True
                )
            except httpx.HTTPStatusError as exc:
                # Some v1beta TTS revisions reject optional speechConfig fields with 400.
                if exc.response.status_code == 400:
                    clean_body: dict[str, Any] = {
                        "contents": [{"role": "user", "parts": [{"text": pure_text}]}],
                        "generationConfig": {
                            "responseModalities": ["AUDIO"],
                        },
                    }
                    payload, used_model = await _post_gemini_with_fallback(
                        self._http_client, model, key_val, clean_body, expect_audio=True
                    )
                else:
                    raise
            raw_b64, raw_mime = _safe_gemini_inline_audio(payload)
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
                language_code=norm_lang,
                char_count=len(pure_text),
                provider=f"gemini_tts:{used_model}",
                slow_mode=slow_mode,
                fallback_to_browser=not bool(out_b64),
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
        response_schema: dict[str, Any] | None = None,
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
                response_schema=response_schema,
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
            model = _normalize_gemini_model(self.model_name, "gemini-2.5-flash")
            gen_config: dict[str, Any] = {"responseMimeType": "application/json"}
            if response_schema:
                gen_config["responseSchema"] = response_schema
            payload, used_model = await _post_gemini_with_fallback(
                self._http_client,
                model,
                key_val,
                {
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_input}]}],
                    "generationConfig": gen_config,
                },
            )
            content = _safe_gemini_text(payload)
            usage = payload.get("usageMetadata", {})
            return LLMExtractionResponse(
                schema_name=schema_name,
                structured_payload=_parse_json_dict(content, "gemini_json"),
                model_version=f"gemini:{used_model}",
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
            content = _safe_choice_content(payload)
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
            content = _safe_choice_content(payload)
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

    async def generate_multimodal_voice_turn(
        self,
        *,
        audio_bytes: bytes,
        mime_type: str,
        language_code: str,
        business_category: str = "food",
        active_screen: str | None = None,
        field_schema: dict[str, Any] | None = None,
        prompt_version: str = "voice_turn_v1",
    ) -> LLMExtractionResponse:
        """Execute a SINGLE multimodal Gemini audio->structured-JSON voice turn."""
        if _should_dry_run(
            self.provider_name,
            self.settings,
            strict_credentials=self.strict_credentials,
            has_custom_client=self._http_client is not None,
        ) or self.provider_name != "gemini":
            return LLMExtractionResponse(
                schema_name="VoiceTurn",
                structured_payload={"dry_run": True},
                model_version=f"dry-run:{self.provider_name}:{self.model_name}",
                prompt_version=prompt_version,
            )

        key_val, key_env = _credential_for(self.provider_name, self.settings)
        _require_credential(self.provider_name, key_val, key_env)
        model = _normalize_gemini_model(self.model_name, "gemini-3.8-flash")
        lang_short = normalize_short_lang(language_code, default="te")
        norm_bcp47 = normalize_bcp47_lang(lang_short)
        script_rule = native_script_lock_instruction(lang_short)
        clean_audio_mime = _clean_mime(mime_type, "audio/webm")
        schema_str = json.dumps(field_schema or {}, ensure_ascii=False)
        voice_turn_schema: dict[str, Any] = {
            "type": "OBJECT",
            "properties": {
                "transcript": {"type": "STRING"},
                "intent": {"type": "STRING"},
                "status": {
                    "type": "STRING",
                    "enum": ["ready", "needs_clarification", "cancel"],
                },
                "drafts": {
                    "type": "ARRAY",
                    "items": {
                        "type": "OBJECT",
                        "properties": {
                            "action_type": {
                                "type": "STRING",
                                "enum": [
                                    "sale",
                                    "expense",
                                    "advance",
                                    "udhaar_sale",
                                    "owner_draw",
                                    "order_cancel",
                                ],
                            },
                            "amount_inr": {"type": "STRING"},
                            "note": {"type": "STRING"},
                        },
                        "required": ["action_type", "amount_inr"],
                    },
                },
                "field_updates_json": {"type": "STRING"},
                "clarification_text": {"type": "STRING", "nullable": True},
                "spoken_confirmation": {"type": "STRING"},
            },
            "required": [
                "transcript",
                "intent",
                "status",
                "drafts",
                "spoken_confirmation",
            ],
        }
        prompt = (
            "Listen to this Indian micro-business voice note and respond in ONE JSON object.\n"
            f"Locked language: {norm_bcp47}. {script_rule}\n"
            f"Business category: {business_category}. Active screen: {active_screen or 'home'}.\n"
            f"Editable screen fields (JSON): {schema_str}\n"
            "Rules:\n"
            "- If user says cancel/stop/don't save (e.g. 'मत लिखो', 'వద్దు', 'cancel'), "
            "set status='cancel', intent='cancel', drafts=[].\n"
            "- NEVER invent or default an amount like ₹100.00. If no clear amount is spoken, "
            "set status='needs_clarification', drafts=[], and ask briefly in target language.\n"
            "- Preserve valid action types including 'owner_draw' and 'udhaar_sale'.\n"
            "- Put any screen field key/value edits as a JSON object string in field_updates_json.\n"
            "- Keep spoken_confirmation short, friendly, and 100% pure target script."
        )
        b64 = base64.b64encode(audio_bytes).decode("ascii")
        payload, used_model = await _post_gemini_with_fallback(
            self._http_client,
            model,
            key_val,
            {
                "contents": [
                    {
                        "role": "user",
                        "parts": [
                            {"text": prompt},
                            {"inlineData": {"mimeType": clean_audio_mime, "data": b64}},
                        ],
                    }
                ],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "responseSchema": voice_turn_schema,
                },
            },
        )
        parsed = _parse_json_dict(_safe_gemini_text(payload), "gemini_voice_turn")
        raw_updates = parsed.get("field_updates_json")
        if isinstance(raw_updates, str) and raw_updates.strip():
            try:
                parsed_updates = json.loads(raw_updates)
                parsed["field_updates"] = (
                    parsed_updates if isinstance(parsed_updates, dict) else {}
                )
            except Exception:
                parsed["field_updates"] = {}
        elif not isinstance(parsed.get("field_updates"), dict):
            parsed["field_updates"] = {}
        usage = payload.get("usageMetadata", {})
        return LLMExtractionResponse(
            schema_name="VoiceTurn",
            structured_payload=parsed,
            model_version=f"gemini:{used_model}",
            prompt_version=prompt_version,
            input_tokens=int(usage.get("promptTokenCount", 0) or 0),
            output_tokens=int(usage.get("candidatesTokenCount", 0) or 0),
        )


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
        language_code: str = "te",
    ) -> UntrustedDocumentExtraction:
        lang_short = normalize_short_lang(language_code, default="te")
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
                language_code=lang_short,
            )

        key_val, key_env = _credential_for(self.provider_name, self.settings)
        if self.provider_name != "ollama":
            _require_credential(self.provider_name, key_val, key_env)

        wrapped = wrap_untrusted_ocr_text(redacted_text_or_caption)
        script_rule = native_script_lock_instruction(lang_short)
        sandbox_prompt = (
            f"{wrapped.system_instruction}\n\n"
            f"Document type: {doc_type}.\n"
            f"Active summary language: {normalize_bcp47_lang(lang_short)}. {script_rule}\n"
            "Write `plain_summary` and `retry_hint` ONLY in the active summary language "
            "(do NOT waste output generating multiple languages).\n"
            "If the photo is blurry, dark, cropped, or unreadable, set is_legible=false "
            "and put a short photo retake tip in retry_hint.\n"
            "Never include bank account numbers, IFSC, Aadhaar, PAN, or phone numbers.\n\n"
            f"{wrapped.user_payload}"
        )
        ocr_schema: dict[str, Any] = {
            "type": "OBJECT",
            "properties": {
                "vendor_name": {"type": "STRING", "nullable": True},
                "detected_amounts_inr": {"type": "ARRAY", "items": {"type": "STRING"}},
                "line_items": {
                    "type": "ARRAY",
                    "items": {
                        "type": "OBJECT",
                        "properties": {
                            "item": {"type": "STRING"},
                            "amount_inr": {"type": "STRING"},
                        },
                    },
                },
                "key_issues": {"type": "ARRAY", "items": {"type": "STRING"}},
                "is_legible": {"type": "BOOLEAN"},
                "retry_hint": {"type": "STRING", "nullable": True},
                "plain_summary": {"type": "STRING"},
            },
            "required": ["is_legible", "plain_summary", "detected_amounts_inr"],
        }

        used_provider = f"{self.provider_name}:{self.model_name}"
        # A08 invariant: never send `tools` or `function_declarations` to VLM endpoints.
        if self.provider_name == "gemini":
            model = _normalize_gemini_model(self.model_name, "gemini-2.5-flash")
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
            payload, used_model = await _post_gemini_with_fallback(
                self._http_client,
                model,
                key_val,
                {
                    "contents": [{"role": "user", "parts": parts}],
                    "generationConfig": {
                        "responseMimeType": "application/json",
                        "responseSchema": ocr_schema,
                    },
                },
            )
            used_provider = f"gemini:{used_model}"
            parsed = _parse_json_dict(_safe_gemini_text(payload), "gemini_vlm")
        elif self.provider_name in ("sarvam_vision", "sarvam"):
            sarvam_content: str | list[dict[str, Any]] = sandbox_prompt
            if image_bytes:
                img_mime = _clean_mime(mime_type, "image/jpeg")
                img_b64 = base64.b64encode(image_bytes).decode("ascii")
                sarvam_content = [
                    {"type": "text", "text": sandbox_prompt},
                    {"type": "image_url", "image_url": {"url": f"data:{img_mime};base64,{img_b64}"}},
                ]
            payload = await _post_json(
                self._http_client,
                "https://api.sarvam.ai/v1/chat/completions",
                headers={"api-subscription-key": key_val},
                json_body={
                    "model": "sarvam-vision-2.1",
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": sarvam_content}],
                },
            )
            parsed = _parse_json_dict(_safe_choice_content(payload), "sarvam_vlm")
        elif self.provider_name == "openai":
            model = "gpt-4o-mini" if self.model_name == "openai" else self.model_name
            openai_content: str | list[dict[str, Any]] = sandbox_prompt
            if image_bytes:
                img_mime = _clean_mime(mime_type, "image/jpeg")
                img_b64 = base64.b64encode(image_bytes).decode("ascii")
                openai_content = [
                    {"type": "text", "text": sandbox_prompt},
                    {"type": "image_url", "image_url": {"url": f"data:{img_mime};base64,{img_b64}"}},
                ]
            payload = await _post_json(
                self._http_client,
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {key_val}"},
                json_body={
                    "model": model,
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": openai_content}],
                },
            )
            parsed = _parse_json_dict(_safe_choice_content(payload), "openai_vlm")
        else:
            raise ValueError(f"Unsupported VLM provider: {self.provider_name}")

        parse_failed = bool(parsed.get("parse_error"))
        default_summaries = {
            "te": "పత్రం చదవబడింది. వివరాలను సరిచూసుకోండి.",
            "hi": "कागज़ पढ़ लिया गया है। कृपया विवरण जाँच लें।",
            "en": "Document read. Please check the extracted details carefully.",
        }
        default_retry = {
            "te": "ఫోటో స్పష్టంగా లేదు. మంచి వెలుతురులో మళ్లీ ఫోటో తీయండి.",
            "hi": "फ़ोटो साफ़ नहीं है। अच्छी रोशनी में दोबारा फ़ोटो लें।",
            "en": "Photo looks blurry or dark. Please retake it in clear light.",
        }
        active_summary = str(
            parsed.get("plain_summary")
            or parsed.get(
                {
                    "te": "plain_telugu_summary",
                    "hi": "plain_hindi_summary",
                    "en": "plain_english_summary",
                }.get(lang_short, "plain_english_summary")
            )
            or ("" if parse_failed else default_summaries.get(lang_short, default_summaries["en"]))
        )
        is_legible = False if parse_failed else bool(parsed.get("is_legible", True))
        retry_hint = (
            str(parsed.get("retry_hint"))
            if parsed.get("retry_hint")
            else (
                default_retry.get(lang_short, default_retry["en"])
                if not is_legible
                else None
            )
        )
        extracted_fields = {"sandbox_enforced": True, "language_code": lang_short, **parsed}
        if active_summary:
            if lang_short == "te":
                extracted_fields.setdefault("plain_telugu_summary", active_summary)
            elif lang_short == "hi":
                extracted_fields.setdefault("plain_hindi_summary", active_summary)
            else:
                extracted_fields.setdefault("plain_english_summary", active_summary)

        return UntrustedDocumentExtraction(
            doc_type=doc_type,
            extracted_fields=extracted_fields,
            plain_telugu_summary=str(
                extracted_fields.get("plain_telugu_summary") or ""
            ),
            tool_calls_attempted=0,
            provider=used_provider,
            is_legible=is_legible,
            retry_hint=retry_hint,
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
            cache_key = (
                "gemini",
                model,
                hashlib.sha256(text.encode("utf-8")).hexdigest(),
            )
            cached = _EMBEDDING_CACHE.get(cache_key)
            if cached is not None:
                _EMBEDDING_CACHE.move_to_end(cache_key)
                return EmbeddingResult(
                    vector=list(cached),
                    dimensions=768,
                    provider="gemini",
                    model_name=model,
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
            _EMBEDDING_CACHE[cache_key] = list(vec)
            while len(_EMBEDDING_CACHE) > _EMBEDDING_CACHE_MAX:
                _EMBEDDING_CACHE.popitem(last=False)
            return EmbeddingResult(
                vector=vec,
                dimensions=768,
                provider="gemini",
                model_name=model,
            )

        raise ValueError(f"Unsupported embedding provider: {self.provider_name}")
