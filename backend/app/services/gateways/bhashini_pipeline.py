"""Opt-in ULCA pipeline-config/compute binding. No discovery or network at import time.

Set BHASHINI_PIPELINE_MODE to sandbox or live when selecting BHASHINI in the
existing factory; live additionally needs BHASHINI_PIPELINE_ID and server-side
BHASHINI_API_KEY / BHASHINI_USER_ID. Without a mode override legacy routing stays intact.
Consent and upload checks remain the caller's responsibility; nothing is retained.
"""

import asyncio
import base64
import binascii
import os
import re
import unicodedata
from typing import Literal

import httpx
from pydantic import BaseModel, ConfigDict, SecretStr

from app.services.docs.redactor import redact_sensitive_identifiers
from app.services.gateways.diagnostics import provider_health
from app.services.gateways.interfaces import SpeechTranscriptionResult, TTSSynthesisResult

CONFIG_URL = "https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline"
COMPUTE_URL = "https://dhruva-api.bhashini.gov.in/services/inference/pipeline"
_LANGS = {"te", "hi", "en"}
_MIMES = {"audio/wav": "wav", "audio/x-wav": "wav", "audio/flac": "flac"}
_MAX_AUDIO_BYTES = 5 * 1024 * 1024
_MAX_WIRE_BYTES = 2 * _MAX_AUDIO_BYTES


# Keep this gateway independent of PDF, policy, configuration loading and API schemas.
_PRIVATE_ID = re.compile(
    r"(?<!\d)\d(?:[\s-]*\d){11}(?!\d)|"
    r"(?<![A-Za-z0-9])[A-Z](?:[\s-]*[A-Z]){4}(?:[\s-]*\d){4}[\s-]*[A-Z](?![A-Za-z0-9])", re.I)


def contains_private_id(value: str) -> bool:
    return bool(_PRIVATE_ID.search(unicodedata.normalize("NFKC", value)))


class BhashiniConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    mode: Literal["sandbox", "live"] = "sandbox"
    pipeline_id: str = ""
    user_id: SecretStr = SecretStr("")
    api_key: SecretStr = SecretStr("")


class BhashiniUnavailable(RuntimeError):
    """Fixed public reason code. Never contains text/audio or upstream error strings."""


def from_configured_environment(settings, http_client: httpx.AsyncClient | None = None):
    mode = os.getenv("BHASHINI_PIPELINE_MODE", "").strip().lower()
    if not mode:
        return None
    if mode not in ("sandbox", "live"):
        raise BhashiniUnavailable("bhashini_not_configured")
    return BhashiniPipeline(BhashiniConfig(
        mode=mode, pipeline_id=os.getenv("BHASHINI_PIPELINE_ID", ""),
        user_id=settings.bhashini_user_id, api_key=settings.bhashini_api_key),
        client=http_client)


class BhashiniPipeline:
    """One fixed origin for configuration and one for compute, no redirects or retries."""
    provider_name = "bhashini"

    def __init__(self, config: BhashiniConfig, *, client: httpx.AsyncClient | None = None):
        self._config, self._client = config, client

    @property
    def status(self) -> Literal["sandbox", "not_configured", "configured_unverified"]:
        c = self._config
        if c.mode == "sandbox":
            return "sandbox"
        return ("configured_unverified" if c.pipeline_id and c.api_key.get_secret_value()
                and c.user_id.get_secret_value() else "not_configured")

    async def _post(self, client: httpx.AsyncClient, url: str, *, headers: dict, body: dict) -> dict:
        import json

        async with client.stream("POST", url, headers=headers, json=body,
                                 follow_redirects=False, timeout=12.0) as response:
            if not response.is_success:
                raise BhashiniUnavailable("bhashini_unavailable")
            data = bytearray()
            async for part in response.aiter_bytes():
                if len(data) + len(part) > _MAX_WIRE_BYTES:
                    raise BhashiniUnavailable("bhashini_invalid_response")
                data.extend(part)
        value = json.loads(data)
        if not isinstance(value, dict):
            raise BhashiniUnavailable("bhashini_invalid_response")
        return value

    async def _compute(self, task: Literal["asr", "tts"], lang: str, input_data: dict, options: dict) -> dict:
        if lang not in _LANGS or self.status != "configured_unverified":
            raise BhashiniUnavailable("bhashini_not_configured")
        c = self._config

        async def operation(client):
            cfg = await self._post(client, CONFIG_URL, headers={
                "userID": c.user_id.get_secret_value(), "ulcaApiKey": c.api_key.get_secret_value()
            }, body={"pipelineTasks": [{"taskType": task, "config": {"language": {"sourceLanguage": lang}}}],
                     "pipelineRequestConfig": {"pipelineId": c.pipeline_id}})
            endpoint = cfg.get("pipelineInferenceAPIEndPoint") or {}
            auth = endpoint.get("inferenceApiKey") or {}
            if endpoint.get("callbackUrl") != COMPUTE_URL and endpoint.get("callbackURL") != COMPUTE_URL:
                raise BhashiniUnavailable("bhashini_unsupported_endpoint")
            key = auth.get("value")
            if (str(auth.get("name", "")).lower() != "authorization" or not isinstance(key, str)
                    or not key or len(key) > 4096 or not key.isascii() or not key.isprintable()):
                raise BhashiniUnavailable("bhashini_not_configured")
            services = (config for group in cfg.get("pipelineResponseConfig", [])
                        if group.get("taskType") == task for config in group.get("config", [])
                        if (config.get("language") or {}).get("sourceLanguage") == lang)
            service = next((v["serviceId"] for v in services if isinstance(v.get("serviceId"), str)
                            and re.fullmatch(r"[\w./:@-]{1,200}", v["serviceId"])), None)
            if not service:
                raise BhashiniUnavailable("bhashini_unsupported_locale")
            result = await self._post(client, COMPUTE_URL, headers={"Authorization": key}, body={
                "pipelineTasks": [{"taskType": task, "config": {"language": {"sourceLanguage": lang},
                                  "serviceId": service, **options}}], "inputData": input_data})
            return next(row for row in result.get("pipelineResponse", []) if row.get("taskType") == task)

        async def run():
            # Only operator-wired deployments may use this live path.
            if self._client is not None:
                return await operation(self._client)
            async with httpx.AsyncClient(trust_env=False) as client:
                return await operation(client)
        try:
            async with asyncio.timeout(25):
                return await run() if self._client is not None else await provider_health.call("bhashini", run)
        except (httpx.HTTPError, TimeoutError, KeyError, ValueError, TypeError, AttributeError, RuntimeError):
            raise BhashiniUnavailable("bhashini_unavailable") from None

    async def transcribe(self, audio_bytes: bytes, *, language_hint: str = "te-IN",
                         mime_type: str = "audio/wav") -> SpeechTranscriptionResult:
        if self.status == "sandbox":
            return SpeechTranscriptionResult(transcript="", confidence=0, language_code=language_hint,
                                             provider="sandbox:bhashini")
        fmt = _MIMES.get(mime_type.split(";")[0].lower())
        if not fmt or not (0 < len(audio_bytes) <= _MAX_AUDIO_BYTES):
            raise BhashiniUnavailable("bhashini_unsupported_audio")
        row = await self._compute("asr", language_hint.split("-")[0], {
            "audio": [{"audioContent": base64.b64encode(audio_bytes).decode("ascii")}]
        }, {"audioFormat": fmt})
        out = row.get("output")
        text = out[0].get("source") if isinstance(out, list) and out and isinstance(out[0], dict) else None
        if not isinstance(text, str) or not text.strip() or len(text) > 2200 or contains_private_id(text):
            raise BhashiniUnavailable("bhashini_unusable_transcript")
        return SpeechTranscriptionResult(transcript=redact_sensitive_identifiers(text).redacted_text,
            confidence=0, language_code=language_hint, provider="bhashini:ulca",
            requires_readback_confirmation=True)

    async def synthesize(self, text: str, *, language_code: str = "te-IN",
                         slow_mode: bool = False) -> TTSSynthesisResult:
        if self.status == "sandbox":
            return TTSSynthesisResult(audio_base64="", language_code=language_code, char_count=0,
                                      provider="sandbox:bhashini", fallback_to_browser=True)
        if not 0 < len(text) <= 2200 or contains_private_id(text):
            raise BhashiniUnavailable("bhashini_unsupported_text")
        clean = redact_sensitive_identifiers(text).redacted_text
        row = await self._compute("tts", language_code.split("-")[0],
            {"input": [{"source": clean}]}, {"gender": "female", "audioFormat": "wav"})
        audio = row.get("audio")
        value = audio[0].get("audioContent") if isinstance(audio, list) and audio and isinstance(audio[0], dict) else None
        try:
            raw = base64.b64decode(value, validate=True) if isinstance(value, str) else b""
        except (binascii.Error, ValueError):
            raw = b""
        if not 12 <= len(raw) <= _MAX_AUDIO_BYTES or raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
            raise BhashiniUnavailable("bhashini_unusable_audio")
        return TTSSynthesisResult(audio_base64=value, mime_type="audio/wav", language_code=language_code,
            char_count=len(clean), provider="bhashini:ulca", slow_mode=False)
