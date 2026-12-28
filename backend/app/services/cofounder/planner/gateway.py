"""Pinned Gemini planner gateway with bounded authorized retries and zero model substitution."""

from __future__ import annotations

import asyncio
import json
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from threading import Lock
from typing import Any, Literal, Protocol

import httpx

from app.core.config import Settings, get_settings
from app.schemas.founder_planner import PlannerLocale

_PINNED_MODEL_RE = re.compile(r"^gemini-[0-9]+(?:\.[0-9]+)*-[a-z0-9-]+$")
_RETRYABLE_STATUS_CODES = frozenset({429, 503, 504})
_MAX_RETRIES = 2
_MAX_RETRY_AFTER_SEC = 4.0
_DEFAULT_BACKOFF_SEC = (0.8, 1.8)
_DEFAULT_TIMEOUT_SEC = 35.0

_counter_lock = Lock()
_counters = {"real_calls": 0, "mock_calls": 0, "failed_calls": 0}


def record_planner_call(*, execution_mode: Literal["live_gemini", "mock_injected"], failed: bool = False) -> None:
    with _counter_lock:
        if execution_mode == "live_gemini":
            _counters["real_calls"] += 1
        else:
            _counters["mock_calls"] += 1
        if failed:
            _counters["failed_calls"] += 1


def get_planner_counters() -> dict[str, int]:
    with _counter_lock:
        return dict(_counters)


def reset_planner_counters() -> None:
    with _counter_lock:
        _counters["real_calls"] = 0
        _counters["mock_calls"] = 0
        _counters["failed_calls"] = 0


def validate_pinned_gemini_model(model_id: str) -> str:
    clean = (model_id or "").strip()
    lower = clean.lower()
    if (
        not clean
        or "latest" in lower
        or "ollama" in lower
        or "mock" in lower
        or ":" in clean
        or not _PINNED_MODEL_RE.fullmatch(clean)
    ):
        raise ValueError(
            "FOUNDER_PLANNER_PINNED_MODEL must be an exact pinned Gemini model ID "
            "(for example 'gemini-3.5-flash-lite'), never an alias, Ollama, or mock."
        )
    return clean


@dataclass(frozen=True, slots=True)
class PlannerGatewayResult:
    raw_payload: dict[str, Any]
    requested_model: str
    actual_model_id: str
    execution_mode: Literal["live_gemini", "mock_injected"]
    attempts: int
    input_tokens: int
    output_tokens: int
    latency_ms: int


class PlannerProviderError(Exception):
    """Sanitized, transparent model-provider failure (never leaks keys or upstream bodies)."""

    def __init__(
        self,
        *,
        code: str,
        status_code: int,
        retryable: bool,
        requested_model: str,
        attempts: int = 1,
        provider_status: int | None = None,
        message_en: str | None = None,
        message_te: str | None = None,
        message_hi: str | None = None,
    ) -> None:
        self.code = code
        self.status_code = status_code
        self.retryable = retryable
        self.requested_model = requested_model
        self.attempts = attempts
        self.provider_status = provider_status
        self.message_en = message_en or (
            "The planning model could not confirm a valid response right now. "
            "Nothing was saved. You can retry this exact request."
        )
        self.message_te = message_te or (
            "ప్లానింగ్ మోడల్ ఇప్పుడు సరైన జవాబు ఇవ్వలేకపోయింది. "
            "ఏమీ సేవ్ కాలేదు. ఇదే ప్రశ్నను మళ్లీ ప్రయత్నించవచ్చు."
        )
        self.message_hi = message_hi or (
            "प्लानिंग मॉडल अभी सही जवाब नहीं दे पाया। "
            "कुछ भी सेव नहीं हुआ। आप यही अनुरोध फिर से भेज सकते हैं।"
        )
        super().__init__(self.message_en)

    def localized_message(self, locale: PlannerLocale) -> str:
        if locale == "te":
            return self.message_te
        if locale == "hi":
            return self.message_hi
        return self.message_en


class PlannerGateway(Protocol):
    """Protocol implemented by PinnedGeminiPlannerGateway and deterministic test fakes."""

    async def generate_plan_turn(
        self,
        *,
        system_prompt: str,
        user_payload: dict[str, Any],
        response_schema: dict[str, Any],
        check_authorized: Callable[[], None],
    ) -> PlannerGatewayResult: ...


def _parse_retry_after(resp: httpx.Response, attempt: int) -> float:
    raw = resp.headers.get("Retry-After")
    if raw:
        try:
            return min(_MAX_RETRY_AFTER_SEC, max(0.05, float(raw.strip())))
        except ValueError:
            pass
    idx = min(attempt, len(_DEFAULT_BACKOFF_SEC) - 1)
    return min(_MAX_RETRY_AFTER_SEC, _DEFAULT_BACKOFF_SEC[idx])


def _extract_gemini_text(payload: dict[str, Any]) -> str:
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        return ""
    first = candidates[0]
    if not isinstance(first, dict):
        return ""
    content = first.get("content")
    if not isinstance(content, dict):
        return ""
    parts = content.get("parts")
    if not isinstance(parts, list):
        return ""
    chunks: list[str] = []
    for part in parts:
        if isinstance(part, dict) and isinstance(part.get("text"), str):
            chunks.append(part["text"])
    return "".join(chunks).strip()


def _parse_json_object(raw_text: str) -> dict[str, Any] | None:
    cleaned = (raw_text or "").strip()
    if not cleaned:
        return None
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE).strip()

    def _no_dupes(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for k, v in pairs:
            if k in out:
                raise ValueError(f"Duplicate JSON key: {k}")
            out[k] = v
        return out

    try:
        parsed = json.loads(cleaned, object_pairs_hook=_no_dupes)
    except (ValueError, TypeError):
        return None
    return parsed if isinstance(parsed, dict) else None


class PinnedGeminiPlannerGateway:
    """Calls exactly one pinned Gemini model via v1beta generateContent.

    Invariants:
    - Never substitutes another model ID or alias.
    - Never falls back to mock or Ollama.
    - Re-runs `check_authorized()` before every outbound attempt (including after backoff sleep).
    - Bounded retries strictly for 429 / 503 / 504 / timeout / connect errors.
    """

    def __init__(
        self,
        settings: Settings | None = None,
        *,
        pinned_model: str | None = None,
        http_client: httpx.AsyncClient | None = None,
        timeout_sec: float = _DEFAULT_TIMEOUT_SEC,
        max_retries: int = _MAX_RETRIES,
        backoff_sleeper: Callable[[float], Any] | None = None,
    ) -> None:
        cfg = settings or get_settings()
        self.settings = cfg
        self.pinned_model = validate_pinned_gemini_model(
            pinned_model if pinned_model is not None else cfg.founder_planner_pinned_model
        )
        self._http_client = http_client
        self._timeout_sec = timeout_sec
        self._max_retries = max(0, min(max_retries, _MAX_RETRIES))
        self._sleep = backoff_sleeper or asyncio.sleep

    async def generate_plan_turn(
        self,
        *,
        system_prompt: str,
        user_payload: dict[str, Any],
        response_schema: dict[str, Any],
        check_authorized: Callable[[], None],
    ) -> PlannerGatewayResult:
        api_key = (self.settings.gemini_api_key or "").strip()
        if not api_key:
            record_planner_call(execution_mode="live_gemini", failed=True)
            raise PlannerProviderError(
                code="PLANNER_CREDENTIALS_MISSING",
                status_code=503,
                retryable=False,
                requested_model=self.pinned_model,
                attempts=0,
                message_en="The planning model is not configured on the server.",
                message_te="ప్లానింగ్ మోడల్ సర్వర్‌లో సెట్ చేయబడలేదు.",
                message_hi="प्लानिंग मॉडल सर्वर पर सेट नहीं किया गया है।",
            )

        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.pinned_model}:generateContent"
        )
        body: dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": json.dumps(
                                user_payload, ensure_ascii=False, separators=(",", ":")
                            )
                        }
                    ],
                }
            ],
            "generationConfig": {
                "temperature": 0.2,
                "maxOutputTokens": 4096,
                "responseMimeType": "application/json",
                "responseSchema": response_schema,
            },
        }

        t0 = time.perf_counter()
        attempts = 0
        last_status: int | None = None
        last_code = "PLANNER_PROVIDER_UNAVAILABLE"
        last_http_status = 503

        own_client = self._http_client is None
        client = (
            self._http_client
            if self._http_client is not None
            else httpx.AsyncClient(timeout=httpx.Timeout(self._timeout_sec, connect=5.0))
        )

        try:
            for attempt in range(self._max_retries + 1):
                # Re-check authorization, emergency stop & task cancellation BEFORE every attempt.
                check_authorized()
                task = asyncio.current_task()
                if task is not None and task.cancelling():
                    raise asyncio.CancelledError()

                attempts = attempt + 1
                try:
                    resp = await client.post(
                        url,
                        headers={"x-goog-api-key": api_key},
                        json=body,
                        timeout=self._timeout_sec,
                    )
                except httpx.TimeoutException:
                    last_code = "PLANNER_PROVIDER_TIMEOUT"
                    last_http_status = 504
                    last_status = None
                    if attempt < self._max_retries:
                        await self._sleep(min(_MAX_RETRY_AFTER_SEC, _DEFAULT_BACKOFF_SEC[attempt]))
                        continue
                    record_planner_call(execution_mode="live_gemini", failed=True)
                    raise PlannerProviderError(
                        code=last_code,
                        status_code=last_http_status,
                        retryable=True,
                        requested_model=self.pinned_model,
                        attempts=attempts,
                    ) from None
                except httpx.ConnectError:
                    last_code = "PLANNER_PROVIDER_UNAVAILABLE"
                    last_http_status = 503
                    last_status = None
                    if attempt < self._max_retries:
                        await self._sleep(min(_MAX_RETRY_AFTER_SEC, _DEFAULT_BACKOFF_SEC[attempt]))
                        continue
                    record_planner_call(execution_mode="live_gemini", failed=True)
                    raise PlannerProviderError(
                        code=last_code,
                        status_code=last_http_status,
                        retryable=True,
                        requested_model=self.pinned_model,
                        attempts=attempts,
                    ) from None

                last_status = resp.status_code
                if resp.status_code in _RETRYABLE_STATUS_CODES:
                    last_code = (
                        "PLANNER_PROVIDER_TIMEOUT"
                        if resp.status_code == 504
                        else "PLANNER_PROVIDER_UNAVAILABLE"
                    )
                    last_http_status = 504 if resp.status_code == 504 else 503
                    if attempt < self._max_retries:
                        await self._sleep(_parse_retry_after(resp, attempt))
                        continue
                    record_planner_call(execution_mode="live_gemini", failed=True)
                    raise PlannerProviderError(
                        code=last_code,
                        status_code=last_http_status,
                        retryable=True,
                        requested_model=self.pinned_model,
                        attempts=attempts,
                        provider_status=resp.status_code,
                    )

                if resp.status_code >= 400:
                    # Non-retryable upstream status (400/401/403/404/422 etc.)
                    record_planner_call(execution_mode="live_gemini", failed=True)
                    raise PlannerProviderError(
                        code="PLANNER_PROVIDER_ERROR",
                        status_code=502 if resp.status_code >= 500 else 503,
                        retryable=False,
                        requested_model=self.pinned_model,
                        attempts=attempts,
                        provider_status=resp.status_code,
                    )

                try:
                    envelope = resp.json()
                except ValueError:
                    record_planner_call(execution_mode="live_gemini", failed=True)
                    raise PlannerProviderError(
                        code="PLANNER_OUTPUT_MALFORMED",
                        status_code=502,
                        retryable=True,
                        requested_model=self.pinned_model,
                        attempts=attempts,
                        provider_status=resp.status_code,
                    ) from None

                if not isinstance(envelope, dict):
                    record_planner_call(execution_mode="live_gemini", failed=True)
                    raise PlannerProviderError(
                        code="PLANNER_OUTPUT_MALFORMED",
                        status_code=502,
                        retryable=True,
                        requested_model=self.pinned_model,
                        attempts=attempts,
                        provider_status=resp.status_code,
                    )

                raw_text = _extract_gemini_text(envelope)
                parsed_obj = _parse_json_object(raw_text)
                if parsed_obj is None:
                    record_planner_call(execution_mode="live_gemini", failed=True)
                    raise PlannerProviderError(
                        code="PLANNER_OUTPUT_MALFORMED",
                        status_code=502,
                        retryable=True,
                        requested_model=self.pinned_model,
                        attempts=attempts,
                        provider_status=resp.status_code,
                    )

                usage = envelope.get("usageMetadata") or {}
                if not isinstance(usage, dict):
                    usage = {}
                actual_model = str(envelope.get("modelVersion") or self.pinned_model).strip()
                elapsed_ms = max(0, int((time.perf_counter() - t0) * 1000))
                record_planner_call(execution_mode="live_gemini", failed=False)
                return PlannerGatewayResult(
                    raw_payload=parsed_obj,
                    requested_model=self.pinned_model,
                    actual_model_id=actual_model or self.pinned_model,
                    execution_mode="live_gemini",
                    attempts=attempts,
                    input_tokens=int(usage.get("promptTokenCount", 0) or 0),
                    output_tokens=int(usage.get("candidatesTokenCount", 0) or 0),
                    latency_ms=elapsed_ms,
                )
        finally:
            if own_client:
                await client.aclose()

        record_planner_call(execution_mode="live_gemini", failed=True)
        raise PlannerProviderError(
            code=last_code,
            status_code=last_http_status,
            retryable=True,
            requested_model=self.pinned_model,
            attempts=attempts,
            provider_status=last_status,
        )
