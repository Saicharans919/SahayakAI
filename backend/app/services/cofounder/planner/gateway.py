"""Strict single-attempt pinned Gemini planner gateway with verified identity, finishReason, and usage."""

from __future__ import annotations

import asyncio
import inspect
import json
import re
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from threading import Lock
from typing import Any, Literal, Protocol

import httpx

from app.core.config import Settings, get_settings
from app.schemas.founder_planner import PlannerLocale

_PINNED_MODEL_RE = re.compile(r"^gemini-[0-9]+(?:\.[0-9]+)*-[a-z0-9-]+$")
_DEFAULT_TIMEOUT_SEC = 35.0
MAX_OUTPUT_TOKENS = 4096
MAX_PROMPT_TOKENS = 65_536
MAX_TOTAL_TOKENS = MAX_PROMPT_TOKENS + MAX_OUTPUT_TOKENS
MAX_CANDIDATE_PARTS = 32
MAX_CANDIDATE_TEXT_CHARS = 131_072
_ALLOWED_PART_KEYS = frozenset({"text", "thought"})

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
    finish_reason: str
    execution_mode: Literal["live_gemini", "mock_injected"]
    attempts: int
    input_tokens: int
    output_tokens: int
    latency_ms: int


class PlannerProviderError(Exception):
    """Sanitized, transparent hold-on-failure error (never leaks keys or upstream bodies)."""

    def __init__(
        self,
        *,
        code: str,
        status_code: int,
        retryable: bool,
        requested_model: str,
        attempts: int = 1,
        provider_status: int | None = None,
        observed_model: str | None = None,
        finish_reason: str | None = None,
        budget_remaining: int | None = None,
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
        self.observed_model = observed_model
        self.finish_reason = finish_reason
        self.budget_remaining = budget_remaining
        self.message_en = message_en or (
            "The planning model could not confirm a valid response right now. "
            "Placed on hold; nothing was saved."
        )
        self.message_te = message_te or (
            "ప్లానింగ్ మోడల్ ఇప్పుడు సరైన జవాబు ఇవ్వలేకపోయింది. "
            "తాత్కాలికంగా నిలిపివేయబడింది; ఏమీ సేవ్ కాలేదు."
        )
        self.message_hi = message_hi or (
            "प्लानिंग मॉडल अभी सही जवाब नहीं दे पाया। "
            "फिलहाल रोका गया है; कुछ भी सेव नहीं हुआ।"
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
        check_authorized: Callable[[], Awaitable[None] | None],
    ) -> PlannerGatewayResult: ...


async def run_check_authorized(check_authorized: Callable[[], Awaitable[None] | None]) -> None:
    """Invoke sync or async authorization revalidation immediately before provider dispatch."""
    res = check_authorized()
    if inspect.isawaitable(res):
        await res


def _extract_single_textual_candidate(payload: dict[str, Any]) -> tuple[str, str | None, str | None]:
    """Admit ONLY a single complete pure-text candidate with zero tools or thought parts."""
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or len(candidates) != 1:
        return "", None, "candidate_count_not_one"
    first = candidates[0]
    if not isinstance(first, dict):
        return "", None, "candidate_not_object"
    finish_raw = first.get("finishReason")
    finish_reason = finish_raw.strip() if isinstance(finish_raw, str) and finish_raw.strip() else None
    if finish_reason != "STOP":
        return "", finish_reason, "finish_reason_not_stop"
    if "functionCalls" in first or "toolCalls" in first:
        return "", finish_reason, "tool_calls_disallowed"
    content = first.get("content")
    if not isinstance(content, dict):
        return "", finish_reason, "content_missing"
    role = content.get("role")
    if role is not None and role != "model":
        return "", finish_reason, "unexpected_content_role"
    parts = content.get("parts")
    if not isinstance(parts, list) or not 1 <= len(parts) <= MAX_CANDIDATE_PARTS:
        return "", finish_reason, "parts_missing_or_unbounded"
    chunks: list[str] = []
    for part in parts:
        if not isinstance(part, dict):
            return "", finish_reason, "part_not_object"
        if "thoughtSignature" in part or part.get("thought") is True:
            return "", finish_reason, "thought_part_disallowed"
        if not (set(part.keys()) <= _ALLOWED_PART_KEYS) or "text" not in part:
            return "", finish_reason, "non_text_part_disallowed"
        if part.get("thought", False) is not False or not isinstance(part["text"], str):
            return "", finish_reason, "invalid_text_part"
        chunks.append(part["text"])
    joined = "".join(chunks).strip()
    if not joined or len(joined) > MAX_CANDIDATE_TEXT_CHARS:
        return "", finish_reason, "text_empty_or_unbounded"
    return joined, finish_reason, None


def _is_exact_int(val: Any) -> bool:
    return type(val) is int


def _is_bounded_positive_int(val: Any, maximum: int) -> bool:
    return type(val) is int and 1 <= val <= maximum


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
    """Single-attempt pinned Gemini gateway with strict response attestation.

    Invariants:
    - Exactly ONE outbound HTTP attempt per call (no automatic retry loops).
    - NEVER backfills missing `modelVersion` with `self.pinned_model`.
    - Rejects any `modelVersion != self.pinned_model`.
    - Rejects any `finishReason != "STOP"`.
    - Rejects missing, boolean, or zero `usageMetadata` token counts.
    - Never substitutes another model ID, mock, or Ollama.
    """

    def __init__(
        self,
        settings: Settings | None = None,
        *,
        pinned_model: str | None = None,
        http_client: httpx.AsyncClient | None = None,
        timeout_sec: float = _DEFAULT_TIMEOUT_SEC,
    ) -> None:
        cfg = settings or get_settings()
        self.settings = cfg
        self.pinned_model = validate_pinned_gemini_model(
            pinned_model if pinned_model is not None else cfg.founder_planner_pinned_model
        )
        self._http_client = http_client
        self._timeout_sec = timeout_sec

    async def generate_plan_turn(
        self,
        *,
        system_prompt: str,
        user_payload: dict[str, Any],
        response_schema: dict[str, Any],
        check_authorized: Callable[[], Awaitable[None] | None],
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
                "candidateCount": 1,
                "temperature": 0.2,
                "maxOutputTokens": MAX_OUTPUT_TOKENS,
                "responseMimeType": "application/json",
                "responseSchema": response_schema,
            },
        }

        t0 = time.perf_counter()
        own_client = self._http_client is None
        client = (
            self._http_client
            if self._http_client is not None
            else httpx.AsyncClient(timeout=httpx.Timeout(self._timeout_sec, connect=5.0))
        )

        try:
            # Revalidate current authorization & cancellation IMMEDIATELY before provider dispatch.
            await run_check_authorized(check_authorized)
            task = asyncio.current_task()
            if task is not None and task.cancelling():
                raise asyncio.CancelledError()

            try:
                resp = await client.post(
                    url,
                    headers={"x-goog-api-key": api_key},
                    json=body,
                    timeout=self._timeout_sec,
                )
            except httpx.TimeoutException:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_TIMEOUT",
                    status_code=504,
                    retryable=True,
                    requested_model=self.pinned_model,
                    attempts=1,
                ) from None
            except httpx.ConnectError:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_UNAVAILABLE",
                    status_code=503,
                    retryable=True,
                    requested_model=self.pinned_model,
                    attempts=1,
                ) from None

            if resp.status_code in (429, 503, 504):
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_TIMEOUT" if resp.status_code == 504 else "PLANNER_PROVIDER_UNAVAILABLE",
                    status_code=504 if resp.status_code == 504 else 503,
                    retryable=True,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                )

            if resp.status_code >= 400:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_ERROR",
                    status_code=502 if resp.status_code >= 500 else 503,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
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
                    attempts=1,
                    provider_status=resp.status_code,
                ) from None

            if not isinstance(envelope, dict):
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_OUTPUT_MALFORMED",
                    status_code=502,
                    retryable=True,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                )

            # 1. Strict modelVersion attestation (never backfill with self.pinned_model!)
            raw_model = envelope.get("modelVersion")
            if not isinstance(raw_model, str) or not raw_model.strip():
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_IDENTITY_UNVERIFIED",
                    status_code=502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=None,
                )
            observed_model = raw_model.strip()
            if observed_model != self.pinned_model:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_MODEL_MISMATCH",
                    status_code=502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=observed_model,
                )

            # 2. Strict promptFeedback / finishReason / content completeness attestation
            prompt_fb = envelope.get("promptFeedback")
            if isinstance(prompt_fb, dict) and prompt_fb.get("blockReason"):
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_INCOMPLETE",
                    status_code=502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=observed_model,
                    finish_reason=str(prompt_fb.get("blockReason")),
                )

            raw_text, finish_reason, reject_reason = _extract_single_textual_candidate(envelope)
            if reject_reason is not None or finish_reason != "STOP" or not raw_text:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_INCOMPLETE",
                    status_code=502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=observed_model,
                    finish_reason=finish_reason,
                )

            # 3. Strict bounded verifiable usageMetadata attestation
            usage = envelope.get("usageMetadata")
            if not isinstance(usage, dict):
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_USAGE_UNVERIFIED",
                    status_code=502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=observed_model,
                    finish_reason=finish_reason,
                )
            prompt_tokens = usage.get("promptTokenCount")
            candidate_tokens = usage.get("candidatesTokenCount")
            total_tokens = usage.get("totalTokenCount")
            tool_use_tokens = usage.get("toolUsePromptTokenCount")
            thoughts_tokens = usage.get("thoughtsTokenCount")
            cached_tokens = usage.get("cachedContentTokenCount")

            usage_ok = (
                _is_bounded_positive_int(prompt_tokens, MAX_PROMPT_TOKENS)
                and _is_bounded_positive_int(candidate_tokens, MAX_OUTPUT_TOKENS)
                and _is_bounded_positive_int(total_tokens, MAX_TOTAL_TOKENS)
                and total_tokens == prompt_tokens + candidate_tokens
                and (tool_use_tokens is None or (_is_exact_int(tool_use_tokens) and tool_use_tokens == 0))
                and (thoughts_tokens is None or (_is_exact_int(thoughts_tokens) and thoughts_tokens == 0))
                and (cached_tokens is None or (_is_exact_int(cached_tokens) and 0 <= cached_tokens <= prompt_tokens))
            )
            if not usage_ok:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_USAGE_UNVERIFIED",
                    status_code=502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=observed_model,
                    finish_reason=finish_reason,
                )

            parsed_obj = _parse_json_object(raw_text)
            if parsed_obj is None:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_OUTPUT_MALFORMED",
                    status_code=502,
                    retryable=True,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=observed_model,
                    finish_reason=finish_reason,
                )

            elapsed_ms = max(0, int((time.perf_counter() - t0) * 1000))
            record_planner_call(execution_mode="live_gemini", failed=False)
            return PlannerGatewayResult(
                raw_payload=parsed_obj,
                requested_model=self.pinned_model,
                actual_model_id=observed_model,
                finish_reason=finish_reason,
                execution_mode="live_gemini",
                attempts=1,
                input_tokens=int(prompt_tokens),
                output_tokens=int(candidate_tokens),
                latency_ms=elapsed_ms,
            )
        finally:
            if own_client:
                await client.aclose()
