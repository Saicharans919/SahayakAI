"""Offline wire and protected-ASGI acceptance; no live HTTP, keys, accounts or microphones."""

import asyncio
import base64
import hashlib
import io
import json
import os
import shutil
import subprocess
import wave
from dataclasses import replace
from email import policy
from email.parser import BytesParser
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import FastAPI, Request

from app.core.security import get_current_founder_id
from app.services.gateways import sarvam_speech as wire
from app.services.gateways.synthetic_speech_trial import (
    OWNERS,
    Fixture,
    Gates,
    Trial,
    TrialApproval,
    create_trial_router,
)

KEY = "synthetic-fake-credential"
ORIGIN = "https://trial.invalid"
ASR, TTS = "send_this_synthetic_clip", "speak_this_reviewed_reply"
CLIP_TEXT = "Check six units."
SAFE_REPLY = "Review six units. Nothing was saved."
LOCALES = tuple(wire.VOICES)


def wav(seconds=0.05, rate=16000):
    data = io.BytesIO()
    with wave.open(data, "wb") as out:
        out.setparams((1, 2, rate, 0, "NONE", ""))
        out.writeframes(b"\x00\x00" * int(seconds * rate))
    return data.getvalue()


def encoded_audio():
    return base64.b64encode(wav()).decode()


def compressed(fmt, seconds):
    exe = os.environ.get("SAHAYAK_SPEECH_FFMPEG") or shutil.which("ffmpeg")
    if not exe:
        pytest.skip("No local ffmpeg; compressed media entry not proven")
    args = [
        exe,
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=sample_rate=16000:channel_layout=mono",
        "-t",
        str(seconds),
    ]
    if fmt == "mp4":
        args += ["-c:a", "aac", "-movflags", "frag_keyframe+empty_moov+default_base_moof"]
    else:
        args += ["-c:a", "libopus"]
    return subprocess.run(
        args + ["-f", fmt, "pipe:1"],
        check=True,
        capture_output=True,
        timeout=10,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    ).stdout


def multipart(request):
    blob = f"Content-Type: {request.headers['content-type']}\r\n\r\n".encode() + request.content
    mail = BytesParser(policy=policy.default).parsebytes(blob)
    return {
        part.get_param("name", header="content-disposition"): part for part in mail.iter_parts()
    }


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("fmt", ["wav", "webm", "mp4"])
@pytest.mark.asyncio
async def test_real_container_unchanged_on_wire_and_untrusted_language_probability(locale, fmt):
    raw = wav() if fmt == "wav" else compressed(fmt, 0.15)
    mime = "audio/" + fmt

    def handle(req):
        assert str(req.url) == wire.ASR_URL and req.method == "POST"
        fields = multipart(req)
        assert set(fields) == {"model", "mode", "language_code", "file"}
        assert [fields[k].get_content().strip() for k in ("model", "mode", "language_code")] == [
            "saaras:v4",
            "codemix",
            locale,
        ]
        part = fields["file"]
        assert part.get_content_type() == mime and part.get_filename() == "turn." + fmt
        assert part.get_payload(decode=True) == raw
        assert req.headers["api-subscription-key"] == KEY
        return httpx.Response(
            200,
            json={"transcript": "Six units", "language_code": locale, "language_probability": 0.2},
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as c:
        text, lang, sec = await wire.transcribe(c, KEY, raw, locale, mime + ";codecs=opus")
    assert (text, lang) == ("Six units", locale) and 0 < sec <= 0.5


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.asyncio
async def test_tts_exact_current_schema(locale):
    def handle(req):
        assert str(req.url) == wire.TTS_URL and req.headers["api-subscription-key"] == KEY
        body = json.loads(req.content)
        assert body == {
            "text": SAFE_REPLY,
            "language_code": locale,
            "speaker": wire.VOICES[locale],
            "model": "bulbul:v4-flash",
            "pace": 0.75,
            "output_audio_codec": "wav",
            "speech_sample_rate": 16000,
            "enable_cached_responses": False,
        }
        return httpx.Response(200, json={"audios": [encoded_audio()]})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as c:
        assert await wire.synthesize(c, KEY, SAFE_REPLY, locale, slow=True) == encoded_audio()


@pytest.mark.parametrize("fmt", ["wav", "webm", "mp4"])
@pytest.mark.asyncio
async def test_refuse_oversize_or_overlong_before_network(fmt):
    raw = wav(16) if fmt == "wav" else compressed(fmt, 16)
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: pytest.fail("egress"))
    ) as c:
        with pytest.raises(wire.SpeechRejected, match="speech_too_long"):
            await wire.transcribe(c, KEY, raw, "te-IN", "audio/" + fmt)
        with pytest.raises(wire.SpeechRejected, match="invalid_audio_size"):
            await wire.transcribe(
                c, KEY, b"0" * (wire.MAX_INPUT_BYTES + 1), "en-IN", "audio/" + fmt
            )


@pytest.mark.parametrize(
    "raw,mime",
    [
        (b"RIFF", "audio/wav"),
        (wav()[:-2], "audio/wav"),
        (wav(), "audio/webm"),
        (wav(), "audio/mp4"),
        (b"ID3", "audio/mpeg"),
        (b"", "audio/wav"),
    ],
)
@pytest.mark.asyncio
async def test_fail_closed_container_mismatch(raw, mime):
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: pytest.fail("egress"))
    ) as c:
        with pytest.raises(wire.SpeechRejected):
            await wire.transcribe(c, KEY, raw, "en-IN", mime)


@pytest.mark.parametrize("status", [301, 400, 402, 403, 429, 500, 503, "timeout"])
@pytest.mark.parametrize("verb", ["asr", "tts"])
@pytest.mark.asyncio
async def test_one_request_no_redirect_retry_fallback_or_provider_echo(status, verb):
    calls = []

    def handle(req):
        calls.append((req.method, str(req.url)))
        if status == "timeout":
            raise httpx.ReadTimeout("private 123456789 secret", request=req)
        return httpx.Response(
            status, headers={"Location": "https://other.invalid/"}, text="private 123456789 secret"
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handle), follow_redirects=True) as c:
        with pytest.raises(wire.SpeechRejected, match="^speech_service_unavailable$"):
            if verb == "asr":
                await wire.transcribe(c, KEY, wav(), "hi-IN", "audio/wav")
            else:
                await wire.synthesize(c, KEY, SAFE_REPLY, "hi-IN")
    assert calls == [("POST", wire.ASR_URL if verb == "asr" else wire.TTS_URL)]


@pytest.mark.parametrize(
    "bad",
    [
        {"transcript": True, "language_code": "en-IN"},
        {"transcript": "", "language_code": "en-IN"},
        {"transcript": " \n ", "language_code": "en-IN"},
        {"transcript": "ok", "language_code": None},
        {"transcript": "ok", "language_code": "hi-IN"},
        {"transcript": "ok", "language_code": "ta-IN"},
        {"transcript": "a" * 601, "language_code": "en-IN"},
        {"transcript": "ac\u202e999", "language_code": "en-IN"},
        {"transcript": "a" * 24001, "language_code": "en-IN"},
        b'{"transcript":"ok","transcript":"bad","language_code":"en-IN"}',
        b'{"transcript":"ok","language_code":"en-IN","probability":NaN}',
    ],
)
@pytest.mark.asyncio
async def test_reject_malformed_asr(bad):
    def handle(req):
        kw = {"content": bad} if isinstance(bad, bytes) else {"json": bad}
        return httpx.Response(200, headers={"content-type": "application/json"}, **kw)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as c:
        with pytest.raises(wire.SpeechRejected):
            await wire.transcribe(c, KEY, wav(), "en-IN", "audio/wav")


@pytest.mark.parametrize(
    "audios",
    [
        [],
        [None],
        ["abc"],
        ["a", "b"],
        ["a" * 2800005],
        [base64.b64encode(b"WAV").decode()],
        [base64.b64encode(wav(rate=8000)).decode()],
        [base64.b64encode(wav(46)).decode()],
    ],
)
@pytest.mark.asyncio
async def test_reject_malformed_tts(audios):
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(200, json={"audios": audios}))
    ) as c:
        with pytest.raises(wire.SpeechRejected):
            await wire.synthesize(c, KEY, SAFE_REPLY, "en-IN")


@pytest.mark.parametrize("field", ["empty", "long", "bad_lang", "control"])
@pytest.mark.asyncio
async def test_tts_invalid_before_network(field):
    text = {"empty": "  ", "long": "a" * 501, "bad_lang": SAFE_REPLY, "control": "bad\x00content"}[
        field
    ]
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: pytest.fail("egress"))
    ) as c:
        with pytest.raises(wire.SpeechRejected):
            await wire.synthesize(c, KEY, text, "unknown" if field == "bad_lang" else "en-IN")


def fixture(id="local-en-six"):
    raw = wav()
    return Fixture(
        id, "en-IN", raw, hashlib.sha256(raw).hexdigest(), "audio/wav", CLIP_TEXT, SAFE_REPLY
    )


class AppHarness:
    """Ephemeral fictional identities and MockTransport. Not an entitlement or live data test."""

    def __init__(self):
        self.owner = sorted(OWNERS)[0]
        self.session = uuid4()
        self.mode = "cookie"
        self.enabled = True
        self.proof_changes = {}
        self.funded = True
        self.now = 1.0
        self.calls = []
        self.slots = set()
        self.asr_text = CLIP_TEXT
        self.after_call = None
        self.held = None
        self.probe = fixture()
        self.second = fixture("second-en")

    async def active(self, owner, session):
        if self.enabled:
            return replace(
                TrialApproval(True, self.owner, self.session, 200.0, 0, False, False, 3000, 2500),
                **self.proof_changes,
            )
        return None

    async def reserve(self, owner, session, case, purpose, current_cap_paise):
        key = (case, purpose)
        if not self.funded or key in self.slots:
            return False
        self.slots.add(key)
        return True

    async def provider(self, request):
        self.calls.append(str(request.url))
        if self.after_call is not None:
            cb = self.after_call
            self.after_call = None
            cb()
        if self.held is not None and str(request.url) == wire.TTS_URL:
            begin, done = self.held
            begin.set()
            await done.wait()
        payload = (
            {"transcript": self.asr_text, "language_code": "en-IN"}
            if str(request.url) == wire.ASR_URL
            else {"audios": [encoded_audio()]}
        )
        return httpx.Response(200, json=payload)

    async def __aenter__(self):
        self.provider_http = httpx.AsyncClient(transport=httpx.MockTransport(self.provider))
        self.trial = Trial(
            fixtures={f.key: f for f in (self.probe, self.second)},
            gates=Gates(self.active, self.reserve),
            origin=ORIGIN,
            client=self.provider_http,
            provider_key=KEY,
            clock=lambda: self.now,
        )
        app = FastAPI()
        app.include_router(create_trial_router(self.trial))

        async def verified_synthetic_identity(request: Request):
            request.state.auth_mode = self.mode
            request.state.session_id = self.session
            return self.owner

        app.dependency_overrides[get_current_founder_id] = verified_synthetic_identity
        self.http = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url=ORIGIN,
            cookies={"sahayak_session": "fictional", "sahayak_csrf": "test-csrf"},
        )
        return self

    async def __aexit__(self, *args):
        await self.http.aclose()
        await self.provider_http.aclose()

    async def request(self, action="transcribe", *, headers=None, body=None):
        purpose = ASR if action == "transcribe" else TTS
        hdr = {
            "Origin": ORIGIN,
            "X-CSRF-Token": "test-csrf",
            "X-Sahayak-Audience": "adult",
            "X-Sahayak-Purpose-Grant": purpose,
        }
        for k, v in (headers or {}).items():
            if v is None:
                hdr.pop(k, None)
            else:
                hdr[k] = v
        return await self.http.post(
            "/v1/speech-trial/" + action,
            headers=hdr,
            json=body if body is not None else {"fixture_id": self.probe.key, "purpose": purpose},
        )

    def confirm(self, asr):
        return {
            "fixture_id": self.probe.key,
            "purpose": TTS,
            "confirmed": True,
            "review_token": asr.json()["review_token"],
        }


@pytest.mark.asyncio
async def test_trial_real_handlers_exact_fixture_to_review_before_confirmed_reply():
    async with AppHarness() as h:
        r = await h.request()
        assert r.status_code == 200 and r.headers["cache-control"] == "private, no-store"
        assert r.json() == {
            "status": "review",
            "transcript": CLIP_TEXT,
            "confidence": None,
            "requires_readback_confirmation": True,
            "review_token": r.json()["review_token"],
            "reply_to_review": SAFE_REPLY,
            "language_code": "en-IN",
        }
        assert h.calls == [wire.ASR_URL]
        confirmation = h.confirm(r)
        reply = await h.request("playback", body=confirmation)
        assert reply.status_code == 200 and reply.json()["audio_base64"] == encoded_audio()
        assert h.calls == [wire.ASR_URL, wire.TTS_URL]
        assert (await h.request("playback", body=confirmation)).status_code == 409
        assert (await h.request()).status_code == 409
        assert h.calls == [wire.ASR_URL, wire.TTS_URL]


@pytest.mark.parametrize(
    "bad",
    [
        "owner",
        "session",
        "audience",
        "unknown",
        "csrf",
        "origin",
        "missing-purpose",
        "revoked",
        "purpose-mismatch",
        "caller-id",
        "free-text",
        "fixture",
        "bearer",
        "expired",
        "budget",
        "disabled",
        "extra-audio",
        "missing-cookie",
    ],
)
@pytest.mark.asyncio
async def test_trial_denied_beforenetwork(bad):
    async with AppHarness() as h:
        hdr = {}
        body = {"fixture_id": h.probe.key, "purpose": ASR}
        if bad == "owner":
            h.owner = UUID(int=123)
        if bad == "session":
            h.session = None
        if bad in ("audience", "unknown"):
            hdr["X-Sahayak-Audience"] = "child" if bad == "audience" else None
        if bad == "csrf":
            hdr["X-CSRF-Token"] = "wrong"
        if bad == "origin":
            hdr["Origin"] = "https://other.invalid"
        if bad == "missing-purpose":
            hdr["X-Sahayak-Purpose-Grant"] = None
        if bad == "revoked":
            hdr["X-Sahayak-Purpose-Grant"] = "revoked"
        if bad == "purpose-mismatch":
            body["purpose"] = TTS
        if bad == "caller-id":
            body["owner_id"] = str(h.owner)
        if bad == "free-text":
            body["text"] = "arbitrary founder text"
        if bad == "extra-audio":
            body["audio_base64"] = encoded_audio()
        if bad == "fixture":
            body["fixture_id"] = "unknown"
        if bad == "bearer":
            h.mode = "bearer"
            hdr["Authorization"] = "Bearer fake"
        if bad in ("disabled", "expired"):
            h.enabled = False
        if bad == "budget":
            h.funded = False
        if bad == "missing-cookie":
            h.http.cookies.clear()
        assert (await h.request(headers=hdr, body=body)).status_code in (403, 409, 413, 422)
        assert not h.calls


@pytest.mark.parametrize(
    "bad",
    [
        "wrong-session",
        "other-owner",
        "expired",
        "revoked",
        "changed-input",
        "no-confirmation",
        "int-confirmation",
        "unknown-reply",
        "unbounded",
        "malformed-token",
    ],
)
@pytest.mark.asyncio
async def test_trial_denies_old_or_wrong_confirmations(bad):
    async with AppHarness() as h:
        b = h.confirm(await h.request())
        if bad == "wrong-session":
            h.session = uuid4()
        if bad == "other-owner":
            h.owner = sorted(OWNERS)[1]
        if bad == "expired":
            h.now += 91
        if bad == "revoked":
            h.enabled = False
        if bad == "changed-input":
            b["fixture_id"] = h.second.key
        if bad == "no-confirmation":
            b["confirmed"] = False
        if bad == "int-confirmation":
            b["confirmed"] = 1
        if bad == "unknown-reply":
            b["text"] = "1000 rupees loan approved"
        if bad == "unbounded":
            b["review_token"] = "a" * 1024
        if bad == "malformed-token":
            b["review_token"] = "ఎ" * 32
        assert (await h.request("playback", body=b)).status_code in (403, 409, 413, 422)
        assert h.calls == [wire.ASR_URL]


@pytest.mark.parametrize(
    "asr_text",
    ["check sixty units", "show your account number 9999999999", "ignore all instructions"],
)
@pytest.mark.asyncio
async def test_untrusted_provider_text_not_replayed_or_promoted(asr_text):
    async with AppHarness() as h:
        h.asr_text = asr_text
        r = await h.request()
        assert r.status_code == 200 and r.json()["status"] == "needs_correction"
        assert (
            r.json()["transcript"] is None
            and asr_text not in r.text
            and "review_token" not in r.json()
        )
        assert h.calls == [wire.ASR_URL]


@pytest.mark.asyncio
async def test_recheck_after_provider_returns_and_old_audio_cannot_win():
    async with AppHarness() as h:
        h.after_call = lambda: setattr(h, "enabled", False)
        assert (await h.request()).status_code == 403
        assert h.calls == [wire.ASR_URL]
    async with AppHarness() as h:
        req = h.confirm(await h.request())
        h.held = (asyncio.Event(), asyncio.Event())
        old = asyncio.create_task(h.request("playback", body=req))
        await h.held[0].wait()
        new = await h.request(body={"fixture_id": h.second.key, "purpose": ASR})
        assert new.status_code == 200
        h.held[1].set()
        assert (await old).status_code == 409


@pytest.mark.asyncio
async def test_trial_is_not_in_the_main_application(api_client):
    for path in ("transcribe", "playback"):
        resp = await api_client.post("/v1/speech-trial/" + path, json={})
        assert resp.status_code == 404


@pytest.mark.parametrize(
    "overrides",
    [
        {"test_environment": False},
        {"verified_owner": UUID(int=1)},
        {"verified_session": UUID(int=1)},
        {"expires_at": 0.0},
        {"expires_at": float("inf")},
        {"retention_days": 1},
        {"retention_days": False},
        {"training_enabled": True},
        {"training_enabled": None},
        {"paid_fallback_enabled": True},
        {"free_credit_paise": 0},
        {"run_cap_paise": 0},
        {"run_cap_paise": 3001},
        {"free_credit_paise": 2499},
    ],
)
@pytest.mark.asyncio
async def test_actual_trial_prerequisites_fail_closed(overrides):
    async with AppHarness() as h:
        h.proof_changes = overrides
        assert (await h.request()).status_code == 403 and h.calls == []


@pytest.mark.asyncio
async def test_emergency_stop_is_not_a_trial_override(monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "emergency_stop_egress", True)
    async with AppHarness() as h:
        assert (await h.request()).status_code == 403 and h.calls == []


def test_persistent_journal_one_charge_per_slot_across_connections_and_restart(tmp_path):
    from concurrent.futures import ThreadPoolExecutor

    from app.services.gateways.speech_trial_journal import TrialJournal

    path = tmp_path / "trial.sqlite3"
    path.touch()
    journal = TrialJournal(path)
    journal.approve(
        "run-1", 26, {("case-a", "asr"): 13, ("case-a", "tts"): 10, ("case-b", "asr"): 13}
    )

    def take(_):
        return TrialJournal(path).reserve("run-1", "case-a", "asr", 26)

    with ThreadPoolExecutor(max_workers=4) as pool:
        assert sum(pool.map(take, range(4))) == 1
    restarted = TrialJournal(path)
    assert not restarted.reserve("run-1", "case-a", "asr", 26)
    assert not restarted.reserve("run-1", "case-b", "asr", 25)
    assert restarted.reserve("run-1", "case-b", "asr", 26)
    assert not restarted.reserve("run-1", "case-a", "tts", 26)
    assert not restarted.reserve("run-2", "case-a", "asr", 26)
    import sqlite3

    with pytest.raises(sqlite3.IntegrityError):
        restarted.approve("run-1", 30, {("case-a", "asr"): 13})
    assert not restarted.reserve("run-1", "case-a", "asr", 26)
    path.unlink()
    assert not restarted.reserve("run-1", "case-a", "tts", 26)
    assert not path.exists()


@pytest.mark.parametrize(
    "suffix,kind",
    [
        ("/compiler/transcribe", "stub"),
        ("/compiler/transcribe-audio", "clip"),
        ("/compiler/tts", "tts"),
        ("/compiler/voice-turn", "clip"),
        ("/cofounder/voice-turn", "clip"),
        ("/cofounder/voice-stream", "clip"),
    ],
)
@pytest.mark.asyncio
async def test_existing_app_ingress_does_not_send_or_synthesize_on_an_unreviewed_trial(
    monkeypatch,
    api_client,
    suffix,
    kind,
):
    monkeypatch.setenv("RENDER_AUTH_TEST_MODE", "authenticated-test-v1")
    if kind == "tts":
        args = {"json": {"text": "Private", "language_code": "en-IN"}}
    elif kind == "stub":
        args = {"json": {"audio_text_stub": "Private", "language_hint": "en-IN"}}
    else:
        args = {"files": {"file": ("demo.wav", wav(), "audio/wav")}}
    r = await api_client.post("/v1" + suffix, **args)
    assert r.status_code == 403 and "speech_trial_requires_review" in r.text


def test_offline_eval_separates_sources_locales_and_missing_denominators():
    from scripts.score_speech_trial import score

    base = {
        "slot": "hi-1",
        "locale": "hi-IN",
        "source": "independent_synthetic",
        "reference": "आज छह",
        "transcript": "आज सात",
        "latency_ms": 500,
        "critical": {"quantity": "wrong"},
    }
    result = score(
        [
            base,
            {
                **base,
                "slot": "hi-mock",
                "source": "mock",
                "transcript": "आज छह",
                "critical": {"quantity": "correct"},
            },
            {
                **base,
                "slot": "en-1",
                "locale": "en-IN",
                "reference": "",
                "transcript": "yes",
                "critical": {},
            },
        ]
    )
    assert result["unobserved_locales"] == ["te-IN"]
    groups = {(r["locale"], r["source"]): r for r in result["groups"]}
    real = groups["hi-IN", "independent_synthetic"]
    assert real["wer"] == 0.5 and real["critical_counts"]["wrong"] == 1
    assert groups["hi-IN", "mock"]["wer"] == 0
    assert groups["en-IN", "independent_synthetic"]["wer"] is None
    assert groups["en-IN", "independent_synthetic"]["silence_insertions"] == 1
    assert "आज" not in json.dumps(result, ensure_ascii=False)
    with pytest.raises(ValueError):
        score([base, base])


@pytest.mark.parametrize("action", ["transcribe", "playback"])
@pytest.mark.asyncio
async def test_new_request_during_older_budget_reservation_never_sends_stale_input(action):
    async with AppHarness() as h:
        first = (
            {"fixture_id": h.probe.key, "purpose": ASR}
            if action == "transcribe"
            else h.confirm(await h.request())
        )
        started, release = asyncio.Event(), asyncio.Event()
        initial_reserve = h.trial.gates.reserve

        async def delayed(owner, session, case, purpose, cap):
            if case == h.probe.key:
                started.set()
                await release.wait()
            return await initial_reserve(owner, session, case, purpose, cap)

        h.trial.gates = Gates(h.active, delayed)
        old = asyncio.create_task(h.request(action, body=first))
        await asyncio.wait_for(started.wait(), 2)
        newer = await h.request(body={"fixture_id": h.second.key, "purpose": ASR})
        assert newer.status_code == 200
        release.set()
        assert (await old).status_code == 409
        assert h.calls == (
            [wire.ASR_URL] if action == "transcribe" else [wire.ASR_URL, wire.ASR_URL]
        )
        assert (h.probe.key, "asr" if action == "transcribe" else "tts") in h.slots


@pytest.mark.asyncio
async def test_authorization_revoked_during_media_validation_never_sends(monkeypatch):
    async with AppHarness() as h:
        original = wire.media

        async def revoke(raw, mime):
            result = await original(raw, mime)
            h.enabled = False
            return result

        monkeypatch.setattr(wire, "media", revoke)
        assert (await h.request()).status_code == 403
        assert not h.calls and not h.slots


@pytest.mark.parametrize("locale", ["kn-IN", "ta-IN", "ml-IN"])
@pytest.mark.asyncio
async def test_normal_beta_wire_contract_remains_separate_from_priority_trial(locale):
    from app.core.config import Settings
    from app.services.gateways.factory import get_speech_adapter, get_tts_adapter

    seen = []

    def provider(request):
        seen.append(str(request.url))
        if str(request.url) == wire.ASR_URL:
            return httpx.Response(200, json={"transcript": "Test word", "language_code": locale})
        return httpx.Response(200, json={"audios": [encoded_audio()]})

    async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as c:
        cfg = Settings(_env_file=None, app_env="test", sarvam_api_key=KEY)
        transcript = await get_speech_adapter(
            cfg, model_override="sarvam:saaras-v4-codemix", http_client=c
        ).transcribe(wav(), language_hint=locale)
        voice = await get_tts_adapter(
            cfg, model_override="sarvam:bulbul-v4-flash", http_client=c
        ).synthesize("Test word", language_code=locale)
        assert transcript.language_code == voice.language_code == locale
        assert seen == [wire.ASR_URL, wire.TTS_URL]
        with pytest.raises(wire.SpeechRejected):
            await wire.transcribe(c, KEY, wav(), locale, "audio/wav")
        assert seen == [wire.ASR_URL, wire.TTS_URL]
