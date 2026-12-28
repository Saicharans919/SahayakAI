"""Dormant strict Google speech wire, independent of routing and founder reasoning.

No default egress, credential discovery, uploads, fallback, automatic retry or
provider selection. Only server-preapproved synthetic clips/replies can be
processed. The caller owns durable per-run authority, consent and budget; the
before-send hook must reserve and revalidate that scope, and an independent
post-response hook must revalidate permission before any result is returned. This module does not
authorize real founder recordings or confer production privacy rights.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import io
import re
import struct
import unicodedata
import wave
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Literal

import httpx

from app.services.gateways.interfaces import strict_founder_json

INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
ASR_MODEL = "gemini-transcribe-1"
TTS_MODEL = "gemini-3.8-flash-lite-tts"
MAX_CLIP_SECONDS = 15
MAX_REPLY_SECONDS = 20
MAX_INPUT_BYTES = 1_500_000
MAX_OUTPUT_BYTES = 2_000_000
MAX_RESPONSE_BYTES = 3_000_000
MAX_TRANSCRIPT_CHARS = 600
MAX_REPLY_CHARS = 500
MAX_USAGE_TOKENS = 2_000_000
_ALLOWED_RATES = frozenset({16_000, 22_050, 24_000, 44_100, 48_000})
_LANGUAGES = frozenset({"te-IN", "hi-IN", "en-IN"})
_SHA256 = re.compile(r"[a-f0-9]{64}")
_BIDI = frozenset(
    {
        "\u061c",
        "\u200e",
        "\u200f",
        "\u202a",
        "\u202b",
        "\u202c",
        "\u202d",
        "\u202e",
        "\u2066",
        "\u2067",
        "\u2068",
        "\u2069",
    }
)

Purpose = Literal["transcribe_clip", "speak_checked_reply"]
Locale = Literal["te-IN", "hi-IN", "en-IN"]
Mode = Literal["synthetic_mock", "approved_synthetic"]


class GoogleSpeechRejected(RuntimeError):
    """Closed reason only; never propagate provider text, input or credentials."""


def _reject(reason: str) -> None:
    raise GoogleSpeechRejected(reason) from None


def _digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def _safe_text(value: object, cap: int) -> str:
    if (
        type(value) is not str
        or not 0 < len(value) <= cap
        or not value.strip()
        or any(
            (unicodedata.category(c) in {"Cc", "Cs"} and c not in "\n\t") or c in _BIDI
            for c in value
        )
    ):
        _reject("invalid_speech_text")
    return value


@dataclass(frozen=True, slots=True)
class SyntheticSpeechScope:
    """Server-owned immutable approved input digests, never browser authority.

    Create a fresh scope for a reviewed checked reply when its exact text is
    known. The durable caller must bind each purpose to one owner/session/run,
    expiry and budget. No amount of input hashing replaces that authority.
    """

    locale: Locale
    clip_sha256: str | None = None
    checked_reply_sha256: str | None = None

    def valid(self) -> bool:
        return (
            type(self.locale) is str
            and self.locale in _LANGUAGES
            and (self.clip_sha256 is not None or self.checked_reply_sha256 is not None)
            and all(
                v is None or (type(v) is str and _SHA256.fullmatch(v) is not None)
                for v in (self.clip_sha256, self.checked_reply_sha256)
            )
        )


@dataclass(frozen=True, slots=True)
class SpeechDispatch:
    purpose: Purpose
    model: str
    locale: Locale
    approved_input_sha256: str
    wire_input_sha256: str
    units: int  # milliseconds for ASR; exact Unicode characters for TTS


BeforeSend = Callable[[SpeechDispatch], Awaitable[bool]]
AfterReceive = Callable[[SpeechDispatch], Awaitable[bool]]


@dataclass(frozen=True, slots=True)
class SpeechUsage:
    input_tokens: int
    output_tokens: int
    total_tokens: int


@dataclass(frozen=True, slots=True)
class SpeechDraft:
    transcript: str
    model: str
    locale_hint: Locale
    provider_reported_languages: tuple[str, ...]
    duration_ms: int
    usage: SpeechUsage | None
    confidence: None = None
    requires_readback_confirmation: bool = True


@dataclass(frozen=True, slots=True)
class SpeechPlayback:
    wav: bytes
    model: str
    locale_hint: Locale
    duration_ms: int
    sample_rate_hz: int
    usage: SpeechUsage | None
    mime_type: Literal["audio/wav"] = "audio/wav"


@dataclass(frozen=True, slots=True)
class _Wave:
    canonical: bytes
    duration_ms: int
    rate: int


def _pcm_wave(raw: bytes, *, max_bytes: int, max_seconds: int) -> _Wave:
    """Bound complete RIFF PCM16 mono, validate chunks, strip all metadata."""
    if (
        type(raw) is not bytes
        or not 44 <= len(raw) <= max_bytes
        or raw[:4] != b"RIFF"
        or raw[8:12] != b"WAVE"
        or struct.unpack_from("<I", raw, 4)[0] + 8 != len(raw)
    ):
        _reject("invalid_wav")
    fmt = frames = None
    pos = 12
    chunks = 0
    while pos < len(raw):
        chunks += 1
        if chunks > 64 or pos + 8 > len(raw):
            _reject("invalid_wav")
        tag = raw[pos : pos + 4]
        size = struct.unpack_from("<I", raw, pos + 4)[0]
        start = pos + 8
        end = start + size
        pos = end + size % 2
        if end > len(raw) or pos > len(raw):
            _reject("invalid_wav")
        if tag == b"fmt ":
            if fmt is not None or size not in (16, 18):
                _reject("invalid_wav_format")
            fmt = raw[start:end]
        elif tag == b"data":
            if frames is not None or fmt is None:
                _reject("invalid_wav")
            frames = raw[start:end]
    if fmt is None or frames is None:
        _reject("invalid_wav")
    encoding, channels, rate, byte_rate, alignment, bits = struct.unpack_from("<HHIIHH", fmt)
    if (
        encoding != 1
        or channels != 1
        or rate not in _ALLOWED_RATES
        or byte_rate != rate * 2
        or alignment != 2
        or bits != 16
        or (len(fmt) == 18 and fmt[16:] != b"\x00\x00")
    ):
        _reject("invalid_wav_format")
    if not frames or len(frames) % 2 or len(frames) > rate * 2 * max_seconds:
        _reject("wav_duration_hold")
    if not any(frames):
        _reject("silent_wav")
    samples = len(frames) // 2
    duration_ms = (samples * 1000 + rate - 1) // rate
    if duration_ms < 100:
        _reject("wav_duration_hold")
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(frames)
    return _Wave(out.getvalue(), duration_ms, rate)


def _usage(envelope: dict) -> SpeechUsage | None:
    raw = envelope.get("usage")
    if "usage" not in envelope:
        return None  # not available, never report zero as an observation
    if type(raw) is not dict:
        _reject("invalid_speech_usage")
    values = [raw.get(k) for k in ("total_input_tokens", "total_output_tokens", "total_tokens")]
    if any(type(v) is not int or not 0 < v <= MAX_USAGE_TOKENS for v in values):
        _reject("invalid_speech_usage")
    input_tokens, output_tokens, total = values
    if total != input_tokens + output_tokens:
        _reject("invalid_speech_usage")
    for key in ("total_tool_use_tokens", "total_thought_tokens"):
        if key in raw and (type(raw[key]) is not int or raw[key] != 0):
            _reject("invalid_speech_usage")
    cached = raw.get("total_cached_tokens", 0)
    if type(cached) is not int or not 0 <= cached <= input_tokens:
        _reject("invalid_speech_usage")
    return SpeechUsage(input_tokens, output_tokens, total)


def _parts(envelope: dict, model: str) -> list[dict]:
    if envelope.get("model") != model:
        _reject("speech_model_identity_hold")
    for key in ("model_version", "modelVersion"):
        if key in envelope and envelope[key] != model:
            _reject("speech_model_identity_hold")
    if envelope.get("status") != "completed":
        _reject("speech_incomplete")
    steps = envelope.get("steps")
    if type(steps) is not list or not 1 <= len(steps) <= 16:
        _reject("speech_steps_hold")
    output: list[dict] = []
    for step in steps:
        if type(step) is not dict:
            _reject("speech_steps_hold")
        kind = step.get("type")
        if kind != "model_output":
            _reject("unexpected_speech_step")
        parts = step.get("content")
        if type(parts) is not list or not 1 <= len(parts) <= 8:
            _reject("speech_output_hold")
        if any(type(part) is not dict for part in parts):
            _reject("speech_output_hold")
        output.extend(parts)
    if not 1 <= len(output) <= 8:
        _reject("speech_output_hold")
    return output


def _draft_parts(parts: list[dict]) -> tuple[str, tuple[str, ...]]:
    # The unary verbatim interaction must provide one final text block.
    # Joining blocks would invent separators or invent a reconstructed utterance.
    if len(parts) != 1:
        _reject("speech_output_hold")
    part = parts[0]
    if part.get("type") != "text" or set(part) - {"type", "text", "annotations"}:
        _reject("nontext_speech_result")
    transcript = _safe_text(part.get("text"), MAX_TRANSCRIPT_CHARS)
    marker = " ".join(re.findall(r"[a-z]+", transcript.casefold()))
    if not any(c.isalnum() for c in transcript) or (
        all(not c.isalnum() or c.isascii() for c in transcript)
        and marker
        in {"inaudible", "unintelligible", "silence", "no speech", "no audio", "noise", "music"}
        and not any(c.isdigit() for c in transcript)
    ):
        _reject("speech_no_match")
    languages: set[str] = set()
    if "annotations" in part:
        annotations = part["annotations"]
        if type(annotations) is not list or len(annotations) > 256:
            _reject("speech_annotation_hold")
        for ann in annotations:
            if type(ann) is not dict or ann.get("type") != "word_info":
                _reject("speech_annotation_hold")
            if "language_code" in ann:
                code = ann["language_code"]
                if type(code) is not str or not re.fullmatch(
                    r"[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,3}", code
                ):
                    _reject("speech_annotation_hold")
                languages.add(code)
    # Do not translate, normalize, infer a locale or invent confidence.
    return transcript, tuple(sorted(languages))


class GoogleSpeechWire:
    """One-use-per-purpose wire for trusted internal synthetic scopes only.

    No network is possible in the default disabled or synthetic_mock mode
    (the latter accepts only an actual httpx.MockTransport). The separately
    gated approved_synthetic mode constructs an exact no-retry client and
    requires a durable caller hook. No app route constructs that mode today.
    """

    def __init__(
        self,
        *,
        enabled: bool = False,
        mode: Mode = "synthetic_mock",
        key: str = "",
        scope: SyntheticSpeechScope | None = None,
        before_send: BeforeSend | None = None,
        after_receive: AfterReceive | None = None,
        mock_transport: httpx.MockTransport | None = None,
    ) -> None:
        self._enabled = enabled is True
        self._mode = mode
        self._key = key
        self._scope = scope
        self._before_send = before_send
        self._after_receive = after_receive
        self._mock_transport = mock_transport
        self._spent: set[Purpose] = set()
        if self._enabled and (
            mode not in ("synthetic_mock", "approved_synthetic")
            or type(key) is not str
            or re.fullmatch(r"[\x21-\x7e]{20,256}", key) is None
            or type(scope) is not SyntheticSpeechScope
            or not scope.valid()
            or not callable(before_send)
            or not callable(after_receive)
            or (mode == "synthetic_mock" and type(mock_transport) is not httpx.MockTransport)
            or (mode == "approved_synthetic" and mock_transport is not None)
        ):
            _reject("invalid_synthetic_speech_scope")

    def _authorize_input(self, purpose: Purpose, locale: Locale, digest: str) -> None:
        if not self._enabled or self._scope is None:
            _reject("speech_disabled")
        if type(locale) is not str or locale not in _LANGUAGES or locale != self._scope.locale:
            _reject("speech_locale_hold")
        expected = (
            self._scope.clip_sha256
            if purpose == "transcribe_clip"
            else self._scope.checked_reply_sha256
        )
        if expected != digest:
            _reject("speech_input_not_approved")
        if purpose in self._spent:
            _reject("speech_attempt_already_used")

    async def _send(
        self, dispatch: SpeechDispatch, payload: dict
    ) -> tuple[list[dict], SpeechUsage | None]:
        self._authorize_input(dispatch.purpose, dispatch.locale, dispatch.approved_input_sha256)
        # Seal the local attempt before the awaited durable reservation. It is
        # never refunded on denial, timeout, uncertainty or malformed response.
        self._spent.add(dispatch.purpose)
        transport = (
            self._mock_transport
            if self._mode == "synthetic_mock"
            else (httpx.AsyncHTTPTransport(retries=0, trust_env=False))
        )
        try:
            async with httpx.AsyncClient(
                transport=transport,
                trust_env=False,
                follow_redirects=False,
                timeout=httpx.Timeout(35.0, connect=5.0),
            ) as client:
                try:
                    allowed = await self._before_send(dispatch)
                except Exception:
                    _reject("speech_dispatch_denied")
                if allowed is not True:
                    _reject("speech_dispatch_denied")
                async with client.stream(
                    "POST",
                    INTERACTIONS_URL,
                    json=payload,
                    headers={
                        "x-goog-api-key": self._key,
                        "Accept": "application/json",
                        "Accept-Encoding": "identity",
                    },
                    follow_redirects=False,
                ) as response:
                    if response.status_code != 200:
                        _reject("speech_provider_http_hold")
                    mime = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                    if (
                        mime != "application/json"
                        or response.headers.get("content-encoding", "identity").lower()
                        != "identity"
                    ):
                        _reject("speech_response_type_hold")
                    length = response.headers.get("content-length")
                    if length is not None and (
                        not re.fullmatch(r"[0-9]{1,9}", length) or int(length) > MAX_RESPONSE_BYTES
                    ):
                        _reject("speech_response_size_hold")
                    raw = bytearray()
                    async for chunk in response.aiter_bytes():
                        if len(raw) + len(chunk) > MAX_RESPONSE_BYTES:
                            _reject("speech_response_size_hold")
                        raw.extend(chunk)
                    if length is not None and int(length) != len(raw):
                        _reject("speech_response_size_hold")
        except (httpx.HTTPError, OSError):
            _reject("speech_provider_transport_hold")
        try:
            envelope = strict_founder_json(bytes(raw), MAX_RESPONSE_BYTES)
        except (ValueError, TypeError, RecursionError, OverflowError):
            _reject("speech_response_json_hold")
        return _parts(envelope, dispatch.model), _usage(envelope)

    async def _recheck_result(self, dispatch: SpeechDispatch) -> None:
        # Permission may have changed while a provider response was in flight.
        # This check never reserves another slot or sends a retry.
        try:
            current = await self._after_receive(dispatch)
        except Exception:
            _reject("speech_result_revoked")
        if current is not True:
            _reject("speech_result_revoked")

    async def transcribe(self, raw: bytes, *, mime_type: str, locale: Locale) -> SpeechDraft:
        if not self._enabled:
            _reject("speech_disabled")
        if mime_type != "audio/wav" or type(raw) is not bytes:
            _reject("invalid_wav")
        if len(raw) > MAX_INPUT_BYTES:
            _reject("invalid_wav")
        digest = _digest(raw)
        self._authorize_input("transcribe_clip", locale, digest)
        wav = _pcm_wave(raw, max_bytes=MAX_INPUT_BYTES, max_seconds=MAX_CLIP_SECONDS)
        dispatch = SpeechDispatch(
            "transcribe_clip",
            ASR_MODEL,
            locale,
            digest,
            _digest(wav.canonical),
            wav.duration_ms,
        )
        parts, usage = await self._send(
            dispatch,
            {
                "model": ASR_MODEL,
                "input": [
                    {
                        "type": "audio",
                        "mime_type": "audio/wav",
                        "data": base64.b64encode(wav.canonical).decode("ascii"),
                    }
                ],
                "generation_config": {"transcription_config": {"mode": {"type": "verbatim"}}},
                "store": False,
            },
        )
        transcript, reported = _draft_parts(parts)
        await self._recheck_result(dispatch)
        return SpeechDraft(transcript, ASR_MODEL, locale, reported, wav.duration_ms, usage)

    async def synthesize(self, checked_reply: str, *, locale: Locale) -> SpeechPlayback:
        if not self._enabled:
            _reject("speech_disabled")
        reply = _safe_text(checked_reply, MAX_REPLY_CHARS)
        digest = _digest(reply.encode("utf-8"))
        self._authorize_input("speak_checked_reply", locale, digest)
        dispatch = SpeechDispatch(
            "speak_checked_reply", TTS_MODEL, locale, digest, digest, len(reply)
        )
        parts, usage = await self._send(
            dispatch,
            {
                "model": TTS_MODEL,
                "input": [{"type": "user_input", "content": [{"type": "text", "text": reply}]}],
                "response_format": {
                    "type": "audio",
                    "mime_type": "audio/wav",
                    "sample_rate": 24000,
                },
                "generation_config": {"speech_config": [{"voice": "Kore"}]},
                "store": False,
            },
        )
        if len(parts) != 1 or parts[0].get("type") != "audio":
            _reject("speech_audio_output_hold")
        part = parts[0]
        if (
            set(part) - {"type", "data", "mime_type", "channels", "sample_rate"}
            or part.get("mime_type", "audio/wav") != "audio/wav"
        ):
            _reject("speech_audio_output_hold")
        for key, expected in (("channels", 1), ("sample_rate", 24_000)):
            if key in part and (type(part[key]) is not int or part[key] != expected):
                _reject("speech_audio_output_hold")
        encoded = part.get("data")
        if type(encoded) is not str or not 0 < len(encoded) <= (MAX_OUTPUT_BYTES + 2) // 3 * 4:
            _reject("speech_audio_output_hold")
        try:
            raw = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error):
            _reject("speech_audio_output_hold")
        wav = _pcm_wave(raw, max_bytes=MAX_OUTPUT_BYTES, max_seconds=MAX_REPLY_SECONDS)
        if wav.rate != 24_000:
            _reject("speech_audio_rate_hold")
        await self._recheck_result(dispatch)
        return SpeechPlayback(wav.canonical, TTS_MODEL, locale, wav.duration_ms, wav.rate, usage)
