"""Strict single-attempt pinned Gemini planner gateway with verified identity, finishReason, usage, and enum-only diagnostics."""

from __future__ import annotations

import asyncio
import inspect
import json
import math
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
MAX_THOUGHT_TOKENS = 16_384
MAX_TOTAL_TOKENS = MAX_PROMPT_TOKENS + MAX_OUTPUT_TOKENS + MAX_THOUGHT_TOKENS
MAX_CANDIDATE_PARTS = 32
MAX_CANDIDATE_TEXT_CHARS = 131_072
MAX_THOUGHT_SIGNATURE_CHARS = 32_768
MAX_ENVELOPE_BYTES = 524_288
_ALLOWED_PART_KEYS = frozenset({"text", "thought", "thoughtSignature"})
_TOOL_PART_KEYS = frozenset(
    {"functionCall", "functionResponse", "executableCode", "codeExecutionResult"}
)

_KNOWN_FINISH_OR_BLOCK_REASONS: frozenset[str] = frozenset(
    {
        "STOP",
        "MAX_TOKENS",
        "SAFETY",
        "RECITATION",
        "LANGUAGE",
        "OTHER",
        "BLOCKLIST",
        "PROHIBITED_CONTENT",
        "SPII",
        "MALFORMED_FUNCTION_CALL",
        "UNEXPECTED_TOOL_CALL",
        "IMAGE_SAFETY",
        "NO_IMAGE",
        "FINISH_REASON_UNSPECIFIED",
        "BLOCK_REASON_UNSPECIFIED",
    }
)

PROVIDER_REJECTION_REASONS: frozenset[str] = frozenset(
    {
        # Candidate / content completeness
        "prompt_blocked",
        "candidates_missing_or_empty",
        "multiple_candidates_returned",
        "candidate_not_object",
        "finish_reason_missing",
        "finish_reason_not_stop",
        "content_missing",
        "unexpected_content_role",
        "parts_missing_or_empty",
        "parts_count_exceeded",
        "part_not_object",
        "tool_call_part_disallowed",
        "thought_content_part_disallowed",
        "non_text_part_disallowed",
        "invalid_text_part",
        "thought_signature_non_final_part",
        "thought_signature_without_text",
        "thought_signature_invalid_metadata",
        "text_empty",
        "text_length_exceeded",
        # Token accounting
        "usage_metadata_missing",
        "prompt_tokens_invalid_or_out_of_bounds",
        "candidate_tokens_invalid_or_out_of_bounds",
        "total_tokens_missing_or_out_of_bounds",
        "tool_use_tokens_disallowed",
        "thought_tokens_invalid_or_out_of_bounds",
        "cached_tokens_invalid_or_out_of_bounds",
        "token_total_accounting_mismatch",
        # Envelope / model / transport / output
        "credentials_missing",
        "provider_timeout",
        "provider_unavailable",
        "provider_http_error",
        "response_not_json",
        "response_not_object",
        "model_version_missing",
        "model_version_mismatch",
        "candidate_json_malformed",
        "planner_output_validation_failed",
        "attempt_budget_exhausted",
    }
)

VALIDATION_REJECTION_CATEGORIES: frozenset[str] = frozenset(
    {
        "payload_malformed",
        "stage_invalid",
        "locale_script_mismatch",
        "unrequested_loan_push",
        "unsupported_claim_or_guarantee",
        "disallowed_url_or_contact",
        "fabricated_evidence_ref",
        "missing_evidence_or_unknowns",
        "option_duplicate_or_reused",
        "question_repeated_or_multi",
        "task_invalid_or_repeated",
        "roadmap_missing_or_incomplete",
        "roadmap_phase_invalid",
        "contract_parity_failed",
        "other_validation_error",
    }
)

_DIAG_ENUMS: dict[str, frozenset[str]] = {
    "candidate_completeness": frozenset(
        {
            "single_complete",
            "missing_or_empty",
            "multiple_candidates",
            "malformed_structure",
            "parts_unbounded",
            "text_empty_or_unbounded",
            "prompt_blocked",
            "not_evaluated",
        }
    ),
    "finish_reason_status": frozenset(
        {
            "stop",
            "max_tokens",
            "safety",
            "recitation",
            "malformed_function_call",
            "unexpected_tool_call",
            "blocked_prompt",
            "missing",
            "other_non_stop",
            "not_evaluated",
        }
    ),
    "thought_or_tool_content": frozenset(
        {
            "none",
            "thought_part_present",
            "tool_part_present",
            "non_text_part_present",
            "not_evaluated",
        }
    ),
    "final_text_thought_signature": frozenset(
        {
            "absent",
            "valid_final_text",
            "non_final_part",
            "missing_text",
            "invalid_metadata",
            "not_evaluated",
        }
    ),
    "token_accounting": frozenset(
        {
            "verified",
            "verified_with_thoughts",
            "missing_metadata",
            "prompt_tokens_invalid",
            "candidate_tokens_invalid",
            "total_tokens_invalid",
            "tool_use_tokens_disallowed",
            "thought_tokens_invalid",
            "cached_tokens_invalid",
            "total_mismatch",
            "not_evaluated",
        }
    ),
}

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


def _sanitize_observed_model(raw: Any, *, expected_model: str) -> str | None:
    """Never echo an arbitrary provider modelVersion string in error responses."""
    if raw is None:
        return None
    if isinstance(raw, str):
        clean = raw.strip()
        if not clean:
            return None
        if clean == expected_model or clean == "mock-injected-planner":
            return clean
    return "UNVERIFIED_OTHER_MODEL"


def _no_duplicate_json_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in pairs:
        if k in out:
            raise ValueError(f"Duplicate JSON key: {k}")
        out[k] = v
    return out


def _reject_nonfinite_json_constant(constant: str) -> Any:
    raise ValueError(f"Non-finite JSON constant disallowed: {constant}")


def _parse_finite_json_float(raw: str) -> float:
    val = float(raw)
    if not math.isfinite(val):
        raise ValueError(f"Non-finite JSON float disallowed: {raw}")
    return val


def _sanitize_finish_reason(raw: Any) -> str | None:
    if raw is None:
        return None
    if not isinstance(raw, str):
        return "OTHER_UNKNOWN"
    clean = raw.strip()
    if not clean:
        return None
    return clean if clean in _KNOWN_FINISH_OR_BLOCK_REASONS else "OTHER_UNKNOWN"


def _finish_reason_status(finish_reason: str | None) -> str:
    if finish_reason is None:
        return "missing"
    mapping = {
        "STOP": "stop",
        "MAX_TOKENS": "max_tokens",
        "SAFETY": "safety",
        "RECITATION": "recitation",
        "MALFORMED_FUNCTION_CALL": "malformed_function_call",
        "UNEXPECTED_TOOL_CALL": "unexpected_tool_call",
    }
    return mapping.get(finish_reason, "other_non_stop")


def _build_diagnostics(
    *,
    candidate_completeness: str = "not_evaluated",
    finish_reason_status: str = "not_evaluated",
    thought_or_tool_content: str = "not_evaluated",
    final_text_thought_signature: str = "not_evaluated",
    token_accounting: str = "not_evaluated",
) -> dict[str, str]:
    raw = {
        "candidate_completeness": candidate_completeness,
        "finish_reason_status": finish_reason_status,
        "thought_or_tool_content": thought_or_tool_content,
        "final_text_thought_signature": final_text_thought_signature,
        "token_accounting": token_accounting,
    }
    return {
        key: (val if val in _DIAG_ENUMS[key] else "not_evaluated")
        for key, val in raw.items()
    }


def _sanitize_diagnostics(raw: dict[str, str] | None) -> dict[str, str] | None:
    if raw is None:
        return None
    sanitized = _build_diagnostics(
        candidate_completeness=raw.get("candidate_completeness", "not_evaluated"),
        finish_reason_status=raw.get("finish_reason_status", "not_evaluated"),
        thought_or_tool_content=raw.get("thought_or_tool_content", "not_evaluated"),
        final_text_thought_signature=raw.get("final_text_thought_signature", "not_evaluated"),
        token_accounting=raw.get("token_accounting", "not_evaluated"),
    )
    cat = raw.get("validation_category")
    if isinstance(cat, str) and cat in VALIDATION_REJECTION_CATEGORIES:
        sanitized["validation_category"] = cat
    return sanitized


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
    thoughts_tokens: int = 0
    final_text_thought_signature_present: bool = False


class PlannerProviderError(Exception):
    """Sanitized, transparent hold-on-failure error (never leaks keys, raw text, or signatures)."""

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
        rejection_reason: str | None = None,
        diagnostics: dict[str, str] | None = None,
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
        self.observed_model = _sanitize_observed_model(
            observed_model,
            expected_model=requested_model,
        )
        self.finish_reason = _sanitize_finish_reason(finish_reason)
        self.budget_remaining = budget_remaining
        self.rejection_reason = (
            rejection_reason if rejection_reason in PROVIDER_REJECTION_REASONS else None
        )
        self.diagnostics = _sanitize_diagnostics(diagnostics)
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


@dataclass(frozen=True, slots=True)
class _CandidateInspection:
    text: str
    finish_reason: str | None
    rejection_reason: str | None
    candidate_completeness: str
    finish_reason_status: str
    thought_or_tool_content: str
    final_text_thought_signature: str
    has_final_signature: bool = False


@dataclass(frozen=True, slots=True)
class _UsageInspection:
    prompt_tokens: int
    candidate_tokens: int
    thoughts_tokens: int
    rejection_reason: str | None
    token_accounting: str


def _inspect_single_textual_candidate(payload: dict[str, Any]) -> _CandidateInspection:
    """Admit ONLY a single complete pure-text candidate with zero tools or thought content.

    Per Google Gemini 3+ (`v1beta`) response format documentation, an opaque
    `thoughtSignature` metadata string MAY appear on the final non-thought text part.
    It is validated strictly as metadata (non-empty bounded string, final part only,
    paired with non-empty text) and NEVER copied, logged, or stored.
    """
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or len(candidates) == 0:
        return _CandidateInspection(
            text="",
            finish_reason=None,
            rejection_reason="candidates_missing_or_empty",
            candidate_completeness="missing_or_empty",
            finish_reason_status="missing",
            thought_or_tool_content="not_evaluated",
            final_text_thought_signature="not_evaluated",
        )
    if len(candidates) != 1:
        return _CandidateInspection(
            text="",
            finish_reason=None,
            rejection_reason="multiple_candidates_returned",
            candidate_completeness="multiple_candidates",
            finish_reason_status="not_evaluated",
            thought_or_tool_content="not_evaluated",
            final_text_thought_signature="not_evaluated",
        )
    first = candidates[0]
    if not isinstance(first, dict):
        return _CandidateInspection(
            text="",
            finish_reason=None,
            rejection_reason="candidate_not_object",
            candidate_completeness="malformed_structure",
            finish_reason_status="missing",
            thought_or_tool_content="not_evaluated",
            final_text_thought_signature="not_evaluated",
        )
    raw_finish = first.get("finishReason")
    finish_reason = _sanitize_finish_reason(raw_finish)
    fr_status = _finish_reason_status(finish_reason)
    if finish_reason is None:
        return _CandidateInspection(
            text="",
            finish_reason=None,
            rejection_reason="finish_reason_missing",
            candidate_completeness="malformed_structure",
            finish_reason_status="missing",
            thought_or_tool_content="not_evaluated",
            final_text_thought_signature="not_evaluated",
        )
    if finish_reason != "STOP":
        return _CandidateInspection(
            text="",
            finish_reason=finish_reason,
            rejection_reason="finish_reason_not_stop",
            candidate_completeness="malformed_structure",
            finish_reason_status=fr_status,
            thought_or_tool_content="not_evaluated",
            final_text_thought_signature="not_evaluated",
        )
    if "functionCalls" in first or "toolCalls" in first:
        return _CandidateInspection(
            text="",
            finish_reason=finish_reason,
            rejection_reason="tool_call_part_disallowed",
            candidate_completeness="malformed_structure",
            finish_reason_status=fr_status,
            thought_or_tool_content="tool_part_present",
            final_text_thought_signature="not_evaluated",
        )
    content = first.get("content")
    if not isinstance(content, dict):
        return _CandidateInspection(
            text="",
            finish_reason=finish_reason,
            rejection_reason="content_missing",
            candidate_completeness="malformed_structure",
            finish_reason_status=fr_status,
            thought_or_tool_content="not_evaluated",
            final_text_thought_signature="not_evaluated",
        )
    if "role" in content and content["role"] != "model":
        return _CandidateInspection(
            text="",
            finish_reason=finish_reason,
            rejection_reason="unexpected_content_role",
            candidate_completeness="malformed_structure",
            finish_reason_status=fr_status,
            thought_or_tool_content="not_evaluated",
            final_text_thought_signature="not_evaluated",
        )
    parts = content.get("parts")
    if not isinstance(parts, list) or len(parts) == 0:
        return _CandidateInspection(
            text="",
            finish_reason=finish_reason,
            rejection_reason="parts_missing_or_empty",
            candidate_completeness="missing_or_empty",
            finish_reason_status=fr_status,
            thought_or_tool_content="not_evaluated",
            final_text_thought_signature="not_evaluated",
        )
    if len(parts) > MAX_CANDIDATE_PARTS:
        return _CandidateInspection(
            text="",
            finish_reason=finish_reason,
            rejection_reason="parts_count_exceeded",
            candidate_completeness="parts_unbounded",
            finish_reason_status=fr_status,
            thought_or_tool_content="not_evaluated",
            final_text_thought_signature="not_evaluated",
        )

    chunks: list[str] = []
    raw_text_chars = 0
    has_final_sig = False
    sig_status = "absent"
    last_idx = len(parts) - 1

    for idx, part in enumerate(parts):
        if not isinstance(part, dict):
            return _CandidateInspection(
                text="",
                finish_reason=finish_reason,
                rejection_reason="part_not_object",
                candidate_completeness="malformed_structure",
                finish_reason_status=fr_status,
                thought_or_tool_content="not_evaluated",
                final_text_thought_signature=sig_status,
            )
        if any(k in _TOOL_PART_KEYS for k in part):
            return _CandidateInspection(
                text="",
                finish_reason=finish_reason,
                rejection_reason="tool_call_part_disallowed",
                candidate_completeness="malformed_structure",
                finish_reason_status=fr_status,
                thought_or_tool_content="tool_part_present",
                final_text_thought_signature=sig_status,
            )
        if part.get("thought") is True:
            return _CandidateInspection(
                text="",
                finish_reason=finish_reason,
                rejection_reason="thought_content_part_disallowed",
                candidate_completeness="malformed_structure",
                finish_reason_status=fr_status,
                thought_or_tool_content="thought_part_present",
                final_text_thought_signature=sig_status,
            )
        if not (set(part.keys()) <= _ALLOWED_PART_KEYS):
            return _CandidateInspection(
                text="",
                finish_reason=finish_reason,
                rejection_reason="non_text_part_disallowed",
                candidate_completeness="malformed_structure",
                finish_reason_status=fr_status,
                thought_or_tool_content="non_text_part_present",
                final_text_thought_signature=sig_status,
            )
        if part.get("thought", False) is not False:
            return _CandidateInspection(
                text="",
                finish_reason=finish_reason,
                rejection_reason="invalid_text_part",
                candidate_completeness="malformed_structure",
                finish_reason_status=fr_status,
                thought_or_tool_content="none",
                final_text_thought_signature=sig_status,
            )
        if "thoughtSignature" in part:
            sig_val = part.get("thoughtSignature")
            sig_invalid = (
                not isinstance(sig_val, str)
                or not (1 <= len(sig_val) <= MAX_THOUGHT_SIGNATURE_CHARS)
                or sig_val != sig_val.strip()
                or any(ch.isspace() or ord(ch) < 32 or ord(ch) == 127 for ch in sig_val)
            )
            if sig_invalid:
                return _CandidateInspection(
                    text="",
                    finish_reason=finish_reason,
                    rejection_reason="thought_signature_invalid_metadata",
                    candidate_completeness="malformed_structure",
                    finish_reason_status=fr_status,
                    thought_or_tool_content="none",
                    final_text_thought_signature="invalid_metadata",
                )
            if idx != last_idx:
                return _CandidateInspection(
                    text="",
                    finish_reason=finish_reason,
                    rejection_reason="thought_signature_non_final_part",
                    candidate_completeness="malformed_structure",
                    finish_reason_status=fr_status,
                    thought_or_tool_content="none",
                    final_text_thought_signature="non_final_part",
                )
            text_val = part.get("text")
            if not isinstance(text_val, str) or not text_val.strip():
                return _CandidateInspection(
                    text="",
                    finish_reason=finish_reason,
                    rejection_reason="thought_signature_without_text",
                    candidate_completeness="malformed_structure",
                    finish_reason_status=fr_status,
                    thought_or_tool_content="none",
                    final_text_thought_signature="missing_text",
                )
            has_final_sig = True
            sig_status = "valid_final_text"

        text_part = part.get("text")
        if not isinstance(text_part, str):
            return _CandidateInspection(
                text="",
                finish_reason=finish_reason,
                rejection_reason="invalid_text_part",
                candidate_completeness="malformed_structure",
                finish_reason_status=fr_status,
                thought_or_tool_content="none",
                final_text_thought_signature=sig_status,
            )
        raw_text_chars += len(text_part)
        if raw_text_chars > MAX_CANDIDATE_TEXT_CHARS:
            return _CandidateInspection(
                text="",
                finish_reason=finish_reason,
                rejection_reason="text_length_exceeded",
                candidate_completeness="text_empty_or_unbounded",
                finish_reason_status=fr_status,
                thought_or_tool_content="none",
                final_text_thought_signature=sig_status,
            )
        chunks.append(text_part)

    joined = "".join(chunks).strip()
    if not joined:
        return _CandidateInspection(
            text="",
            finish_reason=finish_reason,
            rejection_reason="text_empty",
            candidate_completeness="text_empty_or_unbounded",
            finish_reason_status=fr_status,
            thought_or_tool_content="none",
            final_text_thought_signature=sig_status,
        )
    if len(joined) > MAX_CANDIDATE_TEXT_CHARS:
        return _CandidateInspection(
            text="",
            finish_reason=finish_reason,
            rejection_reason="text_length_exceeded",
            candidate_completeness="text_empty_or_unbounded",
            finish_reason_status=fr_status,
            thought_or_tool_content="none",
            final_text_thought_signature=sig_status,
        )
    return _CandidateInspection(
        text=joined,
        finish_reason=finish_reason,
        rejection_reason=None,
        candidate_completeness="single_complete",
        finish_reason_status=fr_status,
        thought_or_tool_content="none",
        final_text_thought_signature=sig_status,
        has_final_signature=has_final_sig,
    )


def _is_exact_int(val: Any) -> bool:
    return type(val) is int


def _is_bounded_positive_int(val: Any, maximum: int) -> bool:
    return type(val) is int and 1 <= val <= maximum


def _inspect_usage_metadata(envelope: dict[str, Any]) -> _UsageInspection:
    """Validate bounded Gemini `usageMetadata` including `thoughtsTokenCount` accounting.

    Per Google Gemini API documentation:
    `totalTokenCount == promptTokenCount + candidatesTokenCount + thoughtsTokenCount`
    (with `toolUsePromptTokenCount` required absent or `0` when tools are disabled).
    """
    usage = envelope.get("usageMetadata")
    if not isinstance(usage, dict):
        return _UsageInspection(0, 0, 0, "usage_metadata_missing", "missing_metadata")
    prompt_tokens = usage.get("promptTokenCount")
    if not _is_bounded_positive_int(prompt_tokens, MAX_PROMPT_TOKENS):
        return _UsageInspection(0, 0, 0, "prompt_tokens_invalid_or_out_of_bounds", "prompt_tokens_invalid")
    candidate_tokens = usage.get("candidatesTokenCount")
    if not _is_bounded_positive_int(candidate_tokens, MAX_OUTPUT_TOKENS):
        return _UsageInspection(0, 0, 0, "candidate_tokens_invalid_or_out_of_bounds", "candidate_tokens_invalid")
    total_tokens = usage.get("totalTokenCount")
    if not _is_bounded_positive_int(total_tokens, MAX_TOTAL_TOKENS):
        return _UsageInspection(0, 0, 0, "total_tokens_missing_or_out_of_bounds", "total_tokens_invalid")
    if "toolUsePromptTokenCount" in usage:
        tool_use_tokens = usage["toolUsePromptTokenCount"]
        if not (_is_exact_int(tool_use_tokens) and tool_use_tokens == 0):
            return _UsageInspection(0, 0, 0, "tool_use_tokens_disallowed", "tool_use_tokens_disallowed")
    eff_thoughts = 0
    if "thoughtsTokenCount" in usage:
        thoughts_tokens = usage["thoughtsTokenCount"]
        if not (_is_exact_int(thoughts_tokens) and 0 <= thoughts_tokens <= MAX_THOUGHT_TOKENS):
            return _UsageInspection(0, 0, 0, "thought_tokens_invalid_or_out_of_bounds", "thought_tokens_invalid")
        eff_thoughts = int(thoughts_tokens)
    if "cachedContentTokenCount" in usage:
        cached_tokens = usage["cachedContentTokenCount"]
        if not (_is_exact_int(cached_tokens) and 0 <= cached_tokens <= prompt_tokens):
            return _UsageInspection(0, 0, 0, "cached_tokens_invalid_or_out_of_bounds", "cached_tokens_invalid")

    if total_tokens != prompt_tokens + candidate_tokens + eff_thoughts:
        return _UsageInspection(0, 0, 0, "token_total_accounting_mismatch", "total_mismatch")

    return _UsageInspection(
        prompt_tokens=int(prompt_tokens),
        candidate_tokens=int(candidate_tokens),
        thoughts_tokens=eff_thoughts,
        rejection_reason=None,
        token_accounting=("verified_with_thoughts" if eff_thoughts > 0 else "verified"),
    )


def _parse_json_object(raw_text: str) -> dict[str, Any] | None:
    cleaned = (raw_text or "").strip()
    if not cleaned:
        return None
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE).strip()

    try:
        parsed = json.loads(
            cleaned,
            object_pairs_hook=_no_duplicate_json_keys,
            parse_constant=_reject_nonfinite_json_constant,
            parse_float=_parse_finite_json_float,
        )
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
    - Rejects tool parts and visible thought content (`thought: true`).
    - Permits opaque `thoughtSignature` metadata strictly on the final non-thought text part.
    - Enforces bounded Gemini `usageMetadata` accounting (`prompt + candidates + thoughts == total`).
    - Never logs, stores, or echoes raw provider text or signature strings.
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
                rejection_reason="credentials_missing",
                diagnostics=_build_diagnostics(),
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
            else httpx.AsyncClient(
                timeout=httpx.Timeout(self._timeout_sec, connect=5.0),
                follow_redirects=False,
            )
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
                    follow_redirects=False,
                )
            except httpx.TimeoutException:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_TIMEOUT",
                    status_code=504,
                    retryable=True,
                    requested_model=self.pinned_model,
                    attempts=1,
                    rejection_reason="provider_timeout",
                    diagnostics=_build_diagnostics(),
                ) from None
            # A connection can fail after request dispatch (e.g. a truncated
            # response or broken HTTP exchange). Keep the same sanitized,
            # single-attempt hold; never retry or echo transport diagnostics.
            except (httpx.TransportError, httpx.DecodingError):
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_UNAVAILABLE",
                    status_code=503,
                    retryable=True,
                    requested_model=self.pinned_model,
                    attempts=1,
                    rejection_reason="provider_unavailable",
                    diagnostics=_build_diagnostics(),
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
                    rejection_reason="provider_timeout" if resp.status_code == 504 else "provider_unavailable",
                    diagnostics=_build_diagnostics(),
                )

            if resp.status_code != 200:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_ERROR",
                    status_code=503 if 400 <= resp.status_code < 500 else 502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    rejection_reason="provider_http_error",
                    diagnostics=_build_diagnostics(),
                )

            raw_bytes = resp.content
            if len(raw_bytes) > MAX_ENVELOPE_BYTES:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_OUTPUT_MALFORMED",
                    status_code=502,
                    retryable=True,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    rejection_reason="response_not_json",
                    diagnostics=_build_diagnostics(),
                )
            try:
                envelope = json.loads(
                    raw_bytes.decode("utf-8"),
                    object_pairs_hook=_no_duplicate_json_keys,
                    parse_constant=_reject_nonfinite_json_constant,
                    parse_float=_parse_finite_json_float,
                )
            except (UnicodeDecodeError, ValueError, TypeError):
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_OUTPUT_MALFORMED",
                    status_code=502,
                    retryable=True,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    rejection_reason="response_not_json",
                    diagnostics=_build_diagnostics(),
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
                    rejection_reason="response_not_object",
                    diagnostics=_build_diagnostics(),
                )

            # Inspect both candidate and usage upfront so every hold returns safe 5-axis enum diagnostics.
            usage_info = _inspect_usage_metadata(envelope)
            cand_info = _inspect_single_textual_candidate(envelope)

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
                    rejection_reason="model_version_missing",
                    diagnostics=_build_diagnostics(
                        candidate_completeness=cand_info.candidate_completeness,
                        finish_reason_status=cand_info.finish_reason_status,
                        thought_or_tool_content=cand_info.thought_or_tool_content,
                        final_text_thought_signature=cand_info.final_text_thought_signature,
                        token_accounting=usage_info.token_accounting,
                    ),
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
                    observed_model="UNVERIFIED_OTHER_MODEL",
                    rejection_reason="model_version_mismatch",
                    diagnostics=_build_diagnostics(
                        candidate_completeness=cand_info.candidate_completeness,
                        finish_reason_status=cand_info.finish_reason_status,
                        thought_or_tool_content=cand_info.thought_or_tool_content,
                        final_text_thought_signature=cand_info.final_text_thought_signature,
                        token_accounting=usage_info.token_accounting,
                    ),
                )

            # 2. Strict promptFeedback attestation
            prompt_fb = envelope.get("promptFeedback")
            if isinstance(prompt_fb, dict) and prompt_fb.get("blockReason"):
                safe_block = _sanitize_finish_reason(prompt_fb.get("blockReason"))
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_INCOMPLETE",
                    status_code=502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=observed_model,
                    finish_reason=safe_block,
                    rejection_reason="prompt_blocked",
                    diagnostics=_build_diagnostics(
                        candidate_completeness="prompt_blocked",
                        finish_reason_status="blocked_prompt",
                        thought_or_tool_content=cand_info.thought_or_tool_content,
                        final_text_thought_signature=cand_info.final_text_thought_signature,
                        token_accounting=usage_info.token_accounting,
                    ),
                )

            # 3. Strict single textual candidate attestation
            if cand_info.rejection_reason is not None or cand_info.finish_reason != "STOP" or not cand_info.text:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_PROVIDER_INCOMPLETE",
                    status_code=502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=observed_model,
                    finish_reason=cand_info.finish_reason,
                    rejection_reason=cand_info.rejection_reason or "finish_reason_not_stop",
                    diagnostics=_build_diagnostics(
                        candidate_completeness=cand_info.candidate_completeness,
                        finish_reason_status=cand_info.finish_reason_status,
                        thought_or_tool_content=cand_info.thought_or_tool_content,
                        final_text_thought_signature=cand_info.final_text_thought_signature,
                        token_accounting=usage_info.token_accounting,
                    ),
                )

            # 4. Strict bounded verifiable usageMetadata attestation
            if usage_info.rejection_reason is not None:
                record_planner_call(execution_mode="live_gemini", failed=True)
                raise PlannerProviderError(
                    code="PLANNER_USAGE_UNVERIFIED",
                    status_code=502,
                    retryable=False,
                    requested_model=self.pinned_model,
                    attempts=1,
                    provider_status=resp.status_code,
                    observed_model=observed_model,
                    finish_reason=cand_info.finish_reason,
                    rejection_reason=usage_info.rejection_reason,
                    diagnostics=_build_diagnostics(
                        candidate_completeness=cand_info.candidate_completeness,
                        finish_reason_status=cand_info.finish_reason_status,
                        thought_or_tool_content=cand_info.thought_or_tool_content,
                        final_text_thought_signature=cand_info.final_text_thought_signature,
                        token_accounting=usage_info.token_accounting,
                    ),
                )

            parsed_obj = _parse_json_object(cand_info.text)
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
                    finish_reason=cand_info.finish_reason,
                    rejection_reason="candidate_json_malformed",
                    diagnostics=_build_diagnostics(
                        candidate_completeness=cand_info.candidate_completeness,
                        finish_reason_status=cand_info.finish_reason_status,
                        thought_or_tool_content=cand_info.thought_or_tool_content,
                        final_text_thought_signature=cand_info.final_text_thought_signature,
                        token_accounting=usage_info.token_accounting,
                    ),
                )

            elapsed_ms = max(0, int((time.perf_counter() - t0) * 1000))
            record_planner_call(execution_mode="live_gemini", failed=False)
            return PlannerGatewayResult(
                raw_payload=parsed_obj,
                requested_model=self.pinned_model,
                actual_model_id=observed_model,
                finish_reason=cand_info.finish_reason,
                execution_mode="live_gemini",
                attempts=1,
                input_tokens=usage_info.prompt_tokens,
                output_tokens=usage_info.candidate_tokens,
                latency_ms=elapsed_ms,
                thoughts_tokens=usage_info.thoughts_tokens,
                final_text_thought_signature_present=cand_info.has_final_signature,
            )
        finally:
            if own_client:
                await client.aclose()
