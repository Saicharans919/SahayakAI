"""Strict Google speech Interactions contract; every wire is injected MockTransport."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import json
import struct
import wave

import httpx
import pytest

from app.services.gateways.google_speech import (
    ASR_MODEL,
    INTERACTIONS_URL,
    MAX_RESPONSE_BYTES,
    TTS_MODEL,
    GoogleSpeechRejected,
    GoogleSpeechWire,
    SpeechDispatch,
    SyntheticSpeechScope,
)

KEY = "synthetic-test-key-does-not-authenticate"
TEXT = "I have ten thousand rupees. I do not want a loan."
REPLY = "Please check the exact amount before sending."


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def wav(
    *, rate: int = 16_000, ms: int = 240, channels: int = 1, width: int = 2, silent: bool = False
) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(width)
        w.setframerate(rate)
        frames = rate * ms // 1000
        sample = (b"\0\0" if silent else b"\x01\x20") if width == 2 else b"\x80"
        w.writeframes(sample * frames * channels)
    return out.getvalue()


def with_metadata(raw: bytes) -> bytes:
    chunk = b"LIST" + struct.pack("<I", 8) + b"private!"
    return raw[:4] + struct.pack("<I", len(raw) - 8 + len(chunk)) + raw[8:36] + chunk + raw[36:]


def response(model: str, parts: list[dict], *, usage: bool = True) -> dict:
    result: dict = {
        "model": model,
        "status": "completed",
        "steps": [{"type": "model_output", "content": parts}],
    }
    if usage:
        result["usage"] = {
            "total_input_tokens": 9,
            "total_output_tokens": 5,
            "total_tokens": 14,
            "total_tool_use_tokens": 0,
            "total_thought_tokens": 0,
        }
    return result


def asr_response(*, text: str = TEXT, usage: bool = True) -> dict:
    return response(ASR_MODEL, [{"type": "text", "text": text}], usage=usage)


def tts_response(raw: bytes | None = None, **extra) -> dict:
    part = {
        "type": "audio",
        "mime_type": "audio/wav",
        "data": base64.b64encode(raw if raw is not None else wav(rate=24_000)).decode("ascii"),
    }
    part.update(extra)
    return response(TTS_MODEL, [part])


def fixture(
    handler,
    *,
    clip: bytes | None = None,
    reply: str | None = REPLY,
    locale="en-IN",
    hook=None,
    post_hook=None,
):
    clip = clip if clip is not None else wav()
    dispatches: list[SpeechDispatch] = []
    requests: list[httpx.Request] = []

    async def before_send(d):
        dispatches.append(d)
        return True if hook is None else await hook(d)

    async def after_receive(d):
        return True if post_hook is None else await post_hook(d)

    async def handle(req):
        requests.append(req)
        assert str(req.url) == INTERACTIONS_URL
        assert req.headers["x-goog-api-key"] == KEY
        assert req.headers["accept-encoding"] == "identity"
        assert req.method == "POST"
        return handler(req)

    adapter = GoogleSpeechWire(
        enabled=True,
        mode="synthetic_mock",
        key=KEY,
        scope=SyntheticSpeechScope(
            locale=locale,
            clip_sha256=digest(clip),
            checked_reply_sha256=digest(reply.encode()) if reply is not None else None,
        ),
        before_send=before_send,
        after_receive=after_receive,
        mock_transport=httpx.MockTransport(handle),
    )
    return adapter, clip, dispatches, requests


@pytest.mark.asyncio
async def test_disabled_and_constructor_require_explicit_synthetic_scope():
    adapter = GoogleSpeechWire()
    with pytest.raises(GoogleSpeechRejected, match="speech_disabled"):
        await adapter.transcribe(wav(), mime_type="audio/wav", locale="en-IN")
    with pytest.raises(GoogleSpeechRejected, match="speech_disabled"):
        await adapter.synthesize(REPLY, locale="en-IN")
    with pytest.raises(GoogleSpeechRejected, match="invalid_synthetic_speech_scope"):
        GoogleSpeechWire(enabled=True)
    scope = SyntheticSpeechScope("en-IN", digest(wav()), digest(REPLY.encode()))
    with pytest.raises(GoogleSpeechRejected, match="invalid_synthetic_speech_scope"):
        GoogleSpeechWire(enabled=True, key=KEY, scope=scope, before_send=lambda _: True)
    with pytest.raises(GoogleSpeechRejected, match="invalid_synthetic_speech_scope"):
        GoogleSpeechWire(
            enabled=True,
            mode="approved_synthetic",
            key=KEY,
            scope=scope,
            before_send=lambda _: True,
            after_receive=lambda _: True,
            mock_transport=httpx.MockTransport(lambda _: None),
        )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "locale,text",
    [
        ("en-IN", TEXT),
        ("te-IN", "నా దగ్గర పది వేల రూపాయలు ఉన్నాయి. అప్పు వద్దు."),
        ("hi-IN", "मेरे पास दस हजार रुपये हैं। मुझे कर्ज़ नहीं चाहिए।"),
    ],
)
async def test_exact_verbatim_asr_wire_strips_metadata_no_invented_confidence(locale, text):
    clip = with_metadata(wav())

    def handle(req):
        body = json.loads(req.content)
        assert body == {
            "model": ASR_MODEL,
            "input": [
                {
                    "type": "audio",
                    "mime_type": "audio/wav",
                    "data": base64.b64encode(wav()).decode(),
                }
            ],
            "generation_config": {"transcription_config": {"mode": {"type": "verbatim"}}},
            "store": False,
        }
        return httpx.Response(200, json=asr_response(text=text))

    adapter, _, dispatches, requests = fixture(handle, clip=clip, locale=locale)
    result = await adapter.transcribe(clip, mime_type="audio/wav", locale=locale)
    assert result.transcript == text
    assert result.model == ASR_MODEL and result.locale_hint == locale
    assert result.provider_reported_languages == ()
    assert result.confidence is None and result.requires_readback_confirmation
    assert result.duration_ms == 240 and result.usage.total_tokens == 14
    assert len(dispatches) == len(requests) == 1
    assert dispatches[0] == SpeechDispatch(
        "transcribe_clip", ASR_MODEL, locale, digest(clip), digest(wav()), 240
    )


@pytest.mark.asyncio
async def test_checked_tts_exact_wire_and_strips_metadata():
    raw = with_metadata(wav(rate=24_000))

    def handle(req):
        body = json.loads(req.content)
        assert body == {
            "model": TTS_MODEL,
            "input": [{"type": "user_input", "content": [{"type": "text", "text": REPLY}]}],
            "response_format": {"type": "audio", "mime_type": "audio/wav", "sample_rate": 24000},
            "generation_config": {"speech_config": [{"voice": "Kore"}]},
            "store": False,
        }
        return httpx.Response(200, json=tts_response(raw))

    adapter, _, dispatches, requests = fixture(handle)
    result = await adapter.synthesize(REPLY, locale="en-IN")
    assert result.wav == wav(rate=24_000)
    assert result.mime_type == "audio/wav" and result.model == TTS_MODEL
    assert result.locale_hint == "en-IN" and result.duration_ms == 240
    assert result.sample_rate_hz == 24_000
    assert len(dispatches) == len(requests) == 1
    assert dispatches[0].purpose == "speak_checked_reply"
    assert dispatches[0].units == len(REPLY)


@pytest.mark.asyncio
async def test_exact_scope_and_locale_hold_before_hook_or_wire():
    adapter, clip, dispatches, requests = fixture(lambda _: pytest.fail("no wire"))
    with pytest.raises(GoogleSpeechRejected, match="speech_input_not_approved"):
        await adapter.transcribe(wav(ms=300), mime_type="audio/wav", locale="en-IN")
    with pytest.raises(GoogleSpeechRejected, match="speech_locale_hold"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="te-IN")
    with pytest.raises(GoogleSpeechRejected, match="speech_input_not_approved"):
        await adapter.synthesize(REPLY + " ", locale="en-IN")
    assert dispatches == requests == []


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "clip,mime",
    [
        (b"not a recording", "audio/wav"),
        (wav()[:-1], "audio/wav"),
        (wav(channels=2), "audio/wav"),
        (wav(width=1), "audio/wav"),
        (wav(ms=10), "audio/wav"),
        (wav(ms=15_001), "audio/wav"),
        (wav(silent=True), "audio/wav"),
        (wav(), "audio/webm"),
    ],
    ids=["invalid", "truncated", "stereo", "8bit", "short", "long", "silence", "mime"],
)
async def test_bad_media_never_reaches_hook_or_wire(clip, mime):
    adapter, _, dispatches, requests = fixture(lambda _: pytest.fail("no wire"), clip=clip)
    with pytest.raises(GoogleSpeechRejected):
        await adapter.transcribe(clip, mime_type=mime, locale="en-IN")
    assert dispatches == requests == []


@pytest.mark.asyncio
async def test_hook_deny_seals_attempt_no_wire_no_retry():
    async def denied(_):
        return False

    adapter, clip, dispatches, requests = fixture(lambda _: pytest.fail("no wire"), hook=denied)
    with pytest.raises(GoogleSpeechRejected, match="speech_dispatch_denied"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    with pytest.raises(GoogleSpeechRejected, match="speech_attempt_already_used"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    assert len(dispatches) == 1 and not requests


@pytest.mark.asyncio
async def test_concurrent_duplicate_cannot_claim_second_wire():
    entered = asyncio.Event()
    release = asyncio.Event()

    async def wait_for_reserve(_):
        entered.set()
        await release.wait()
        return True

    adapter, clip, dispatches, requests = fixture(
        lambda _: httpx.Response(200, json=asr_response()), hook=wait_for_reserve
    )
    first = asyncio.create_task(adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN"))
    await entered.wait()
    with pytest.raises(GoogleSpeechRejected, match="speech_attempt_already_used"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    release.set()
    assert (await first).transcript == TEXT
    assert len(dispatches) == len(requests) == 1


@pytest.mark.asyncio
async def test_one_each_asr_and_tts_separately_bound():
    def handle(req):
        return httpx.Response(
            200,
            json=asr_response()
            if json.loads(req.content)["model"] == ASR_MODEL
            else tts_response(),
        )

    adapter, clip, dispatches, requests = fixture(handle)
    await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    await adapter.synthesize(REPLY, locale="en-IN")
    with pytest.raises(GoogleSpeechRejected, match="speech_attempt_already_used"):
        await adapter.synthesize(REPLY, locale="en-IN")
    assert [d.purpose for d in dispatches] == ["transcribe_clip", "speak_checked_reply"]
    assert len(requests) == 2


@pytest.mark.asyncio
async def test_provider_reported_languages_are_metadata_not_inferred_confidence():
    env = response(
        ASR_MODEL,
        [
            {
                "type": "text",
                "text": TEXT,
                "annotations": [{"type": "word_info", "text": "rupees", "language_code": "en-IN"}],
            }
        ],
        usage=False,
    )
    adapter, clip, _, _ = fixture(lambda _: httpx.Response(200, json=env))
    result = await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    assert result.provider_reported_languages == ("en-IN",)
    assert result.confidence is None and result.usage is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "change",
    [
        {"model": "wrong-model"},
        {"model": None},
        {"model_version": "wrong-model"},
        {"status": "failed"},
        {"steps": [{"type": "tool_call", "content": [{"type": "text", "text": TEXT}]}]},
        {"steps": [{"type": "model_output", "content": [{"type": "function_call"}]}]},
        {"steps": [{"type": "model_output", "content": [{"type": "text", "text": ""}]}]},
        {
            "steps": [
                {
                    "type": "model_output",
                    "content": [{"type": "text", "text": "ok", "thought": True}],
                }
            ]
        },
        {
            "steps": [
                {
                    "type": "model_output",
                    "content": [
                        {"type": "text", "text": "ok", "annotations": [{"type": "unexpected"}]}
                    ],
                }
            ]
        },
        {"usage": {"total_input_tokens": 2, "total_output_tokens": 3, "total_tokens": 6}},
        {"usage": {"total_input_tokens": True, "total_output_tokens": 3, "total_tokens": 4}},
        {
            "usage": {
                "total_input_tokens": 2,
                "total_output_tokens": 3,
                "total_tokens": 5,
                "total_thought_tokens": 1,
            }
        },
        {"usage": None},
    ],
)
async def test_malformed_envelope_holds_after_one_wire_no_retry(change):
    env = asr_response()
    env.update(change)
    adapter, clip, _, requests = fixture(lambda _: httpx.Response(200, json=env))
    with pytest.raises(GoogleSpeechRejected):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    with pytest.raises(GoogleSpeechRejected, match="speech_attempt_already_used"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    assert len(requests) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "raw",
    [
        b'{"model":"gemini-transcribe-1","model":"gemini-transcribe-1"}',
        b'{"x":NaN}',
        b'{"x":1e999}',
        b'{"x":Infinity}',
        b'{"x":"\xff"}',
        b"[" * 1200 + b"]" * 1200,
    ],
)
async def test_duplicate_nonfinite_invalid_utf8_or_deep_json_holds(raw):
    adapter, clip, _, requests = fixture(
        lambda _: httpx.Response(200, content=raw, headers={"content-type": "application/json"})
    )
    with pytest.raises(GoogleSpeechRejected, match="speech_response_json_hold"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    assert len(requests) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [302, 400, 402, 403, 429, 503])
async def test_http_error_no_redirect_retry_or_fallback(status):
    adapter, clip, _, requests = fixture(
        lambda _: httpx.Response(
            status, headers={"Location": "https://other.example/"}, content=b"secret provider error"
        )
    )
    with pytest.raises(GoogleSpeechRejected, match="^speech_provider_http_hold$"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    assert len(requests) == 1


@pytest.mark.asyncio
async def test_transport_hold_does_not_echo_provider_details():
    def failure(_):
        raise httpx.ReadTimeout("secret provider error")

    adapter, clip, _, requests = fixture(failure)
    with pytest.raises(GoogleSpeechRejected, match="^speech_provider_transport_hold$"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    assert len(requests) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "headers",
    [
        {"content-type": "application/xml"},
        {"content-type": "application/json", "content-encoding": "gzip"},
        {"content-type": "application/json", "content-length": str(MAX_RESPONSE_BYTES + 1)},
    ],
)
async def test_response_header_type_encoding_size_hold(headers):
    adapter, clip, _, requests = fixture(
        lambda _: httpx.Response(200, stream=SmallStream(), headers=headers)
    )
    with pytest.raises(GoogleSpeechRejected, match="speech_response_(type|size)_hold"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    assert len(requests) == 1


class SmallStream(httpx.AsyncByteStream):
    async def __aiter__(self):
        yield b"{}"


class HugeStream(httpx.AsyncByteStream):
    async def __aiter__(self):
        yield b"{" + b"x" * MAX_RESPONSE_BYTES


@pytest.mark.asyncio
async def test_response_stream_bound_without_length():
    adapter, clip, _, _ = fixture(
        lambda _: httpx.Response(
            200, stream=HugeStream(), headers={"content-type": "application/json"}
        )
    )
    with pytest.raises(GoogleSpeechRejected, match="speech_response_size_hold"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "raw,extra",
    [
        (b"not wav", {}),
        (wav(rate=16_000), {}),
        (wav(rate=24_000, channels=2), {}),
        (wav(rate=24_000, ms=20_001), {}),
        (wav(rate=24_000), {"mime_type": "audio/l16"}),
        (wav(rate=24_000), {"data": "!!!"}),
        (wav(rate=24_000), {"thought": True}),
    ],
    ids=["not-wav", "wrong-rate", "stereo", "long", "wrong-mime", "bad-base64", "thought"],
)
async def test_tts_invalid_media_or_shape_holds(raw, extra):
    adapter, _, _, requests = fixture(
        lambda _: httpx.Response(200, json=tts_response(raw, **extra))
    )
    with pytest.raises(GoogleSpeechRejected):
        await adapter.synthesize(REPLY, locale="en-IN")
    assert len(requests) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["asr", "tts"])
async def test_post_wire_revocation_discards_result_without_retry(kind):
    called = []

    async def withdrawn(dispatch):
        called.append(dispatch)
        return False

    adapter, clip, pre, requests = fixture(
        lambda _: httpx.Response(200, json=asr_response() if kind == "asr" else tts_response()),
        post_hook=withdrawn,
    )

    async def run():
        if kind == "asr":
            return await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
        return await adapter.synthesize(REPLY, locale="en-IN")

    with pytest.raises(GoogleSpeechRejected, match="speech_result_revoked"):
        await run()
    with pytest.raises(GoogleSpeechRejected, match="speech_attempt_already_used"):
        await run()
    assert called == pre and len(called) == len(requests) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "locale,transcript",
    [
        ("te-IN", "₹2,000 కాదు ₹200. రేపు రావాల్సిన డబ్బు ఇంకా రాలేదు."),
        ("hi-IN", "दो हज़ार नहीं, दो सौ। कल का पैसा अभी नहीं मिला।"),
    ],
)
async def test_verbatim_correction_and_expected_money_not_normalized(locale, transcript):
    adapter, clip, _, _ = fixture(
        lambda _: httpx.Response(200, json=asr_response(text=transcript)), locale=locale
    )
    result = await adapter.transcribe(clip, mime_type="audio/wav", locale=locale)
    assert result.transcript == transcript and result.confidence is None
    assert result.requires_readback_confirmation


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ["...", "[inaudible]", "[no speech]", "(silence)"])
async def test_empty_or_non_speech_marker_holds(text):
    adapter, clip, _, requests = fixture(
        lambda _: httpx.Response(200, json=asr_response(text=text))
    )
    with pytest.raises(GoogleSpeechRejected, match="speech_no_match"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    assert len(requests) == 1


@pytest.mark.asyncio
async def test_multiple_text_parts_never_joined():
    env = response(
        ASR_MODEL, [{"type": "text", "text": "Two"}, {"type": "text", "text": "hundred"}]
    )
    adapter, clip, _, _ = fixture(lambda _: httpx.Response(200, json=env))
    with pytest.raises(GoogleSpeechRejected, match="speech_output_hold"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")


@pytest.mark.asyncio
async def test_create_response_rejects_echoed_user_input_step():
    env = asr_response()
    env["steps"].insert(0, {"type": "user_input", "content": [{"type": "text", "text": "echoed"}]})
    adapter, clip, _, _ = fixture(lambda _: httpx.Response(200, json=env))
    with pytest.raises(GoogleSpeechRejected, match="unexpected_speech_step"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")


@pytest.mark.asyncio
async def test_content_length_must_match_actual_body():
    adapter, clip, _, _ = fixture(
        lambda _: httpx.Response(
            200,
            stream=SmallStream(),
            headers={"content-type": "application/json", "content-length": "1"},
        )
    )
    with pytest.raises(GoogleSpeechRejected, match="speech_response_size_hold"):
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "extra",
    [
        {"sample_rate": 16000},
        {"sample_rate": True},
        {"channels": 2},
        {"channels": True},
        {"uri": "https://example.invalid/audio"},
    ],
)
async def test_audio_metadata_must_match_exact_pcm(extra):
    adapter, _, _, _ = fixture(lambda _: httpx.Response(200, json=tts_response(**extra)))
    with pytest.raises(GoogleSpeechRejected, match="speech_audio_output_hold"):
        await adapter.synthesize(REPLY, locale="en-IN")


@pytest.mark.asyncio
async def test_documented_audio_channels_and_sample_rate_metadata_admitted():
    adapter, _, _, _ = fixture(
        lambda _: httpx.Response(200, json=tts_response(channels=1, sample_rate=24000))
    )
    result = await adapter.synthesize(REPLY, locale="en-IN")
    assert result.sample_rate_hz == 24000 and result.wav == wav(rate=24000)


@pytest.mark.asyncio
@pytest.mark.parametrize("location", ["before", "wire", "after"])
async def test_closed_error_traceback_suppresses_secret_context(location):
    import traceback

    async def bad_hook(_):
        raise RuntimeError("secret-sentinel-must-not-appear")

    def handler(_):
        if location == "wire":
            raise httpx.ReadTimeout("secret-sentinel-must-not-appear")
        return httpx.Response(200, json=asr_response())

    adapter, clip, _, _ = fixture(
        handler,
        hook=bad_hook if location == "before" else None,
        post_hook=bad_hook if location == "after" else None,
    )
    with pytest.raises(GoogleSpeechRejected) as info:
        await adapter.transcribe(clip, mime_type="audio/wav", locale="en-IN")
    assert "secret-sentinel-must-not-appear" not in "".join(
        traceback.format_exception(info.type, info.value, info.tb)
    )
