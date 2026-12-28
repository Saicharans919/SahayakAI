"""Sarvam speech wire boundaries. No storage, provider switching, or implicit retry.

Selected language is not recognition confidence. Inputs, upstream data, credentials
and audio are never included in the public errors. No money/decision work here.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import io
import json
import math
import os
import shutil
import struct
import subprocess
import unicodedata
import wave
from collections.abc import Awaitable, Callable
from typing import Any

import httpx

ASR_URL = "https://api.sarvam.ai/speech-to-text"
TTS_URL = "https://api.sarvam.ai/text-to-speech"
ASR_MODEL = "saaras:v4"
TTS_MODEL = "bulbul:v4-flash"
VOICES = {
    "en-IN": "sanchita_en_companion",
    "hi-IN": "roopa_hi_companion",
    "te-IN": "kavitha_te_conversation",
}
LEGACY_EXTRA_LANGUAGES = frozenset({"kn-IN", "ta-IN", "ml-IN"})
MAX_CLIP_SECONDS = 15
MAX_INPUT_BYTES = 3 * 1024 * 1024
MAX_TRANSCRIPT = 600
MAX_TTS_TEXT = 500
MAX_TTS_BYTES = 2 * 1024 * 1024
MAX_TTS_SECONDS = 45
FORMATS = {"audio/wav": "wav", "audio/x-wav": "wav", "audio/webm": "webm", "audio/mp4": "mp4"}
_DECODE_SLOTS = asyncio.Semaphore(2)


class SpeechRejected(RuntimeError):
    """Safe stable reason; never carries user/provider content or original HTTP exception."""


def _reject(reason: str) -> None:
    raise SpeechRejected(reason)


def _utterance(value: Any, limit: int) -> str:
    if not isinstance(value, str) or not 0 < len(value) <= limit:
        _reject("invalid_speech_text")
    text = value.strip()
    if not text or not any(c.isalnum() for c in text):
        _reject("invalid_speech_text")
    if any(unicodedata.category(c).startswith("C") and c not in {"\u200c", "\u200d"} for c in text):
        _reject("invalid_speech_text")
    return text


def _wav_seconds(raw: bytes, cap: int) -> float:
    if (
        len(raw) < 44
        or raw[:4] != b"RIFF"
        or raw[8:12] != b"WAVE"
        or int.from_bytes(raw[4:8], "little") != len(raw) - 8
    ):
        _reject("invalid_wav")
    # Reject inconsistent data, trailing second streams or forged frame counts.
    offset, fmt, data_size = 12, None, None
    while offset < len(raw):
        if offset + 8 > len(raw):
            _reject("invalid_wav")
        tag = raw[offset : offset + 4]
        size = int.from_bytes(raw[offset + 4 : offset + 8], "little")
        offset += 8
        if size > len(raw) - offset:
            _reject("invalid_wav")
        if tag == b"fmt ":
            if fmt is not None or size < 16:
                _reject("invalid_wav")
            fmt = struct.unpack_from("<HHIIHH", raw, offset)
        elif tag == b"data":
            if fmt is None or data_size is not None:
                _reject("invalid_wav")
            data_size = size
        offset += size + (size & 1)
    if offset != len(raw) or fmt is None or not data_size:
        _reject("invalid_wav")
    pcm, channels, rate, byte_rate, block_align, bits = fmt
    if (
        pcm != 1
        or channels not in (1, 2)
        or not 8000 <= rate <= 48000
        or bits not in (8, 16, 24, 32)
        or block_align != channels * bits // 8
        or byte_rate != rate * block_align
        or data_size % block_align
    ):
        _reject("invalid_wav")
    if data_size > byte_rate * cap:
        _reject("speech_too_long")
    return data_size / byte_rate


def _compressed_seconds(raw: bytes, ext: str) -> float:
    # A browser duration, filename, container duration tag or compressed byte
    # count is not proof of recording length. Decode a bounded prefix. Binding
    # input to one demuxer + pipe protocol also prohibits linked/file/network data.
    configured = os.environ.get("SAHAYAK_SPEECH_FFMPEG")
    if configured and (not os.path.isabs(configured) or not os.path.isfile(configured)):
        _reject("audio_decoder_unavailable")
    decoder = configured or shutil.which("ffmpeg")
    if not decoder:
        _reject("audio_decoder_unavailable")
    sample_rate = 8000
    args = [
        decoder,
        "-hide_banner",
        "-nostdin",
        "-loglevel",
        "error",
        "-xerror",
        "-max_alloc",
        "16777216",
        "-threads",
        "1",
        "-protocol_whitelist",
        "pipe",
        "-probesize",
        str(MAX_INPUT_BYTES),
        "-analyzeduration",
        "1000000",
        "-f",
        "matroska" if ext == "webm" else "mov",
        "-i",
        "pipe:0",
        "-map",
        "0:a:0",
        "-vn",
        "-sn",
        "-dn",
        "-t",
        str(MAX_CLIP_SECONDS + 1),
        "-threads",
        "1",
        "-af",
        "aresample=async=1:first_pts=0",
        "-ac",
        "1",
        "-ar",
        str(sample_rate),
        "-f",
        "s16le",
        "pipe:1",
    ]
    try:
        result = subprocess.run(
            args,
            input=raw,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=5,
            check=False,
            close_fds=True,
            env={
                k: os.environ[k]
                for k in ("SystemRoot", "WINDIR", "LANG", "LC_ALL")
                if k in os.environ
            },
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.TimeoutExpired):
        raise SpeechRejected("invalid_audio") from None
    if result.returncode or not result.stdout or len(result.stdout) % 2:
        _reject("invalid_audio")
    samples = len(result.stdout) // 2
    if samples > sample_rate * MAX_CLIP_SECONDS:
        _reject("speech_too_long")
    return samples / sample_rate


async def media(raw: bytes, mime: str) -> tuple[str, str, float]:
    if type(raw) is not bytes or not 0 < len(raw) <= MAX_INPUT_BYTES:
        _reject("invalid_audio_size")
    ext = FORMATS.get(mime.partition(";")[0].strip().lower())
    if ext == "wav":
        return "turn.wav", "audio/wav", _wav_seconds(raw, MAX_CLIP_SECONDS)
    if ext == "webm":
        if not raw.startswith(b"\x1a\x45\xdf\xa3") or b"webm" not in raw[:128]:
            _reject("invalid_audio_format")
    elif ext == "mp4":
        if len(raw) < 20 or raw[4:8] != b"ftyp":
            _reject("invalid_audio_format")
    else:
        _reject("invalid_audio_format")
    async with _DECODE_SLOTS:
        duration = await asyncio.to_thread(_compressed_seconds, raw, ext)
    return f"turn.{ext}", f"audio/{ext}", duration


def _object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            _reject("invalid_speech_response")
        result[key] = value
    return result


def _finite_float(number):
    result = float(number)
    if not math.isfinite(result):
        _reject("invalid_speech_response")
    return result


async def _one_request(client, url, key, max_bytes, *, before_send=None, **body):
    if not key:
        _reject("speech_credential_unavailable")
    headers = {
        "api-subscription-key": key,
        "Accept": "application/json",
        "Accept-Encoding": "identity",
    }
    # Last asynchronous step before dispatch. A fixture lease can be withdrawn
    # while a local decoder queues/runs; no network if that newer state won.
    if before_send is not None:
        await before_send()
    try:
        async with asyncio.timeout(16):
            async with client.stream(
                "POST",
                url,
                headers=headers,
                follow_redirects=False,
                timeout=httpx.Timeout(12, connect=3),
                **body,
            ) as response:
                if response.status_code != 200:
                    _reject("speech_service_unavailable")
                if (
                    response.headers.get("content-type", "").partition(";")[0].strip().lower()
                    != "application/json"
                    or response.headers.get("content-encoding", "identity").lower() != "identity"
                ):
                    _reject("invalid_speech_response")
                size = response.headers.get("content-length")
                if size is not None and (
                    not size.isascii()
                    or not size.isdigit()
                    or len(size) > 8
                    or not 0 < int(size) <= max_bytes
                ):
                    _reject("invalid_speech_response")
                chunks = bytearray()
                async for chunk in response.aiter_bytes(chunk_size=8192):
                    if len(chunk) > max_bytes - len(chunks):
                        _reject("invalid_speech_response")
                    chunks.extend(chunk)
                if size is not None and len(chunks) != int(size):
                    _reject("invalid_speech_response")
        payload = json.loads(
            chunks.decode("utf-8"),
            object_pairs_hook=_object,
            parse_float=_finite_float,
            parse_constant=lambda _: _reject("invalid_speech_response"),
        )
        if not isinstance(payload, dict):
            _reject("invalid_speech_response")
        return payload
    except SpeechRejected:
        raise
    except (httpx.HTTPError, ValueError, RecursionError, TimeoutError):
        raise SpeechRejected("speech_service_unavailable") from None


async def transcribe(
    client: httpx.AsyncClient,
    key: str,
    raw: bytes,
    hint: str,
    mime: str,
    *,
    mode: str = "codemix",
    before_send: Callable[[], Awaitable[None]] | None = None,
    priority_only: bool = True,
) -> tuple[str, str, float]:
    languages = set(VOICES) if priority_only else set(VOICES) | LEGACY_EXTRA_LANGUAGES
    if hint not in (*languages, "unknown") or mode not in {"codemix", "translate"}:
        _reject("unsupported_speech_language")
    filename, wire_mime, seconds = await media(raw, mime)
    payload = await _one_request(
        client,
        ASR_URL,
        key,
        24000,
        before_send=before_send,
        files={"file": (filename, raw, wire_mime)},
        data={"model": ASR_MODEL, "mode": mode, "language_code": hint},
    )
    transcript = _utterance(payload.get("transcript"), MAX_TRANSCRIPT)
    detected = payload.get("language_code")
    if (
        not isinstance(detected, str)
        or detected not in languages
        or hint not in ("unknown", detected)
    ):
        _reject("speech_language_unconfirmed")
    return transcript, detected, seconds


async def synthesize(
    client: httpx.AsyncClient,
    key: str,
    text: str,
    language: str,
    *,
    slow: bool = False,
    model: str = TTS_MODEL,
    before_send: Callable[[], Awaitable[None]] | None = None,
    priority_only: bool = True,
) -> str:
    text = _utterance(text, MAX_TTS_TEXT)
    if model == TTS_MODEL and language in VOICES:
        speaker = VOICES[language]
    elif not priority_only and model == TTS_MODEL and language in LEGACY_EXTRA_LANGUAGES:
        # Preserve documented v4 default for separately enabled beta languages.
        speaker = None
    elif model == "bulbul:v3" and (
        language in VOICES or not priority_only and language in LEGACY_EXTRA_LANGUAGES
    ):
        # Preserve previously registered explicit v3/beta routing. The pilot
        # selects v4 Flash only; this is never a retry/fallback from v4.
        speaker = "shubh"
    else:
        _reject("unsupported_speech_language")
    payload = await _one_request(
        client,
        TTS_URL,
        key,
        4 * ((MAX_TTS_BYTES + 2) // 3) + 1024,
        before_send=before_send,
        json={
            "model": model,
            "text": text,
            "language_code": language,
            **({"speaker": speaker} if speaker else {}),
            "pace": 0.75 if slow else 1.0,
            "output_audio_codec": "wav",
            "speech_sample_rate": 16000,
            "enable_cached_responses": False,
        },
    )
    audios = payload.get("audios")
    if (
        not isinstance(audios, list)
        or len(audios) != 1
        or not isinstance(audios[0], str)
        or not 0 < len(audios[0]) <= 4 * ((MAX_TTS_BYTES + 2) // 3)
    ):
        _reject("invalid_speech_audio")
    try:
        raw = base64.b64decode(audios[0], validate=True)
    except (ValueError, binascii.Error):
        raise SpeechRejected("invalid_speech_audio") from None
    if len(raw) > MAX_TTS_BYTES:
        _reject("invalid_speech_audio")
    _wav_seconds(raw, MAX_TTS_SECONDS)
    # Provider was asked for mono 16 kHz. Reject an unexpected format rather than mislabeling it.
    with wave.open(io.BytesIO(raw), "rb") as audio:
        if audio.getnchannels() != 1 or audio.getframerate() != 16000 or audio.getsampwidth() != 2:
            _reject("invalid_speech_audio")
    return audios[0]
