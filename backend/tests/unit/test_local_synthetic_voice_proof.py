"""Offline-only operator/fixture contract; no real audio, Docker or provider."""
import base64
import os
import stat
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest

from app.schemas.founder_planner import PlannerCaseRef, PlannerTurn
from app.services.cofounder.planner.store import synthetic_test_session_store
from scripts import local_synthetic_voice as voice
from scripts import prove_synthetic_gemini as runner
from tests.contract.test_private_planner_voice_fixture import KEY, VoiceMock, pcm
from tests.fixtures.private_planner_voice import (
    ApprovedClip,
    PrivateRunGate,
    PrivateSpeechGrant,
    PrivateVoiceFixture,
    mount_private_voice_fixture,
)
from tests.unit.test_local_synthetic_gemini_proof import fixture, offline  # noqa: F401


def draft(scope, lease, text=voice.VOICE_OPENING):
    # Hypothetical response shape for client admission tests only; NEVER an
    # observed provider result or speech recording.
    return {"synthetic_session_id": lease, "scope": scope, "clip_id": voice.CLIP_ID, "status": "review",
            "transcript": text, "confidence": None, "requires_readback_confirmation": True, "model": voice.ASR,
            "locale_hint": "hi-IN", "provider_reported_languages": [], "duration_ms": 120, "usage": None,
            "execution_mode": "approved_synthetic"}


def audio(scope, lease, reply):
    return {"synthetic_session_id": lease, "scope": scope, "text": reply, "status": "ready", "model": voice.TTS,
            "locale_hint": "hi-IN", "duration_ms": 120, "sample_rate_hz": 24000,
            "mime_type": "audio/wav", "usage": None, "audio_base64": base64.b64encode(pcm()).decode("ascii"),
            "execution_mode": "approved_synthetic"}


def test_reviewed_clip_digest_regular_file_and_no_recording(tmp_path, monkeypatch):
    raw = pcm(16000)  # test PCM only; no semantic speech claim
    path = tmp_path / "test-only.wav"
    path.write_bytes(raw)
    assert voice.reviewed_clip(path, voice.digest(raw)) == raw
    with pytest.raises(voice.VoiceHeld, match="clip_digest_mismatch"):
        voice.reviewed_clip(path, "0" * 64)
    alias = tmp_path / "alias.wav"
    try:
        alias.symlink_to(path)
    except OSError as exc:
        if getattr(exc, "winerror", None) != 1314:
            raise
        # Unprivileged Windows cannot create links. Exercise the independent
        # reparse-point rejection on the otherwise valid, matching WAV.
        alias = path
        meta = path.stat()
        monkeypatch.setattr(Path, "lstat", lambda self: SimpleNamespace(
            st_mode=meta.st_mode, st_size=meta.st_size, st_file_attributes=stat.FILE_ATTRIBUTE_REPARSE_POINT))
    with pytest.raises((OSError, voice.VoiceHeld)):
        voice.reviewed_clip(alias, voice.digest(raw))


@pytest.mark.parametrize("answers,ok", [
    (["", "CONFIRM READBACK", "SEND"], True),
    (["", "CONFIRM READBACK", "0"], False),
    (["unapproved text"], False),
    (["0"], False),
])
def test_separate_readback_confirmation_send(answers, ok):
    answer = iter(answers)
    if ok:
        assert voice.readback(voice.VOICE_OPENING, ask=lambda _: next(answer)) == voice.VOICE_OPENING
    else:
        with pytest.raises(voice.VoiceHeld):
            voice.readback(voice.VOICE_OPENING, ask=lambda _: next(answer))


def test_voice_output_admission_is_exact_and_rejects_honest_mock():
    scope, lease = {"fixed": "scope"}, "synth-test"
    d = draft(scope, lease)
    assert voice.admit_draft(d, scope, lease) == voice.VOICE_OPENING
    for patch in ({"execution_mode": "synthetic_mock"}, {"confidence": 0.9},
                  {"model": "other"}, {"scope": {}}, {"requires_readback_confirmation": False}):
        with pytest.raises(voice.VoiceHeld):
            voice.admit_draft({**d, **patch}, scope, lease)
    a = audio(scope, lease, "checked reply")
    assert voice.admit_audio(a, scope, lease, "checked reply") == pcm()
    for patch in ({"execution_mode": "synthetic_mock"}, {"text": "other reply"},
                  {"duration_ms": 119}, {"audio_base64": "invalid!"}, {"model": "other"}):
        with pytest.raises((voice.VoiceHeld, ValueError)):
            voice.admit_audio({**a, **patch}, scope, lease, "checked reply")


@pytest.mark.asyncio
@pytest.mark.usefixtures("offline")
async def test_actual_fixture_honest_mock_stays_held_and_revoke(monkeypatch, tmp_path):
    # Real private fixture route, canonical open/status, fake auth/budget and
    # honest synthetic_mock wire. Client must never call this a live result.
    async def denied_provider(_):
        pytest.fail("planner must not be dispatched")
    async with httpx.AsyncClient(transport=httpx.MockTransport(denied_provider)) as provider:
        app, auth = fixture(monkeypatch, provider)
        monkeypatch.setenv("GEMINI_API_KEY", KEY)
        from app.core.config import get_settings
        get_settings.cache_clear()
        mock = VoiceMock()
        clip = ApprovedClip(pcm(16000), voice.digest(pcm(16000)), voice.VOICE_OPENING, "offline_mock_pcm")
        private = PrivateVoiceFixture(origin=voice.VOICE_ORIGIN, clip=clip, journal_dir=tmp_path,
                                      gate=PrivateRunGate(), key=KEY, mock_transport=httpx.MockTransport(mock))
        private.authority = auth
        from app.api.v1.founder_planner import get_planner_budget
        private.budget = app.dependency_overrides[get_planner_budget]()
        mount_private_voice_fixture(app, private)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=runner.ClosedIngress(app, voice=True)),
                                     base_url=voice.VOICE_ORIGIN, headers={"Origin": voice.VOICE_ORIGIN,
                                                                         "X-Sahayak-Audience": "adult"}) as client:
            p = runner.Proof(client)
            await p.login("offline")
            await p.open()
            st = synthetic_test_session_store.get(runner.OWNER, "cookie:offline-verified", 1)
            private.install_grant(PrivateSpeechGrant(runner.OWNER, "cookie:offline-verified", 1, p.lease, st.expires_at,
                                                    frozenset({"transcribe_clip", "speak_checked_reply"}), clip.sha256))
            v = voice.LocalVoiceProof(clip.raw, clip.sha256, tmp_path, {})
            v.fixture, v.granted, v.lease = private, True, p.lease
            raw, scope = await v.dispatch(p, runner.OWNER, "transcribe",
                                          {"clip_id": voice.CLIP_ID, "purpose": "recognize_synthetic_clip", "consent": True})
            assert raw["execution_mode"] == "synthetic_mock"
            with pytest.raises(voice.VoiceHeld, match="voice_draft_not_admitted"):
                voice.admit_draft(raw, scope, p.lease)
            assert mock.models == [voice.ASR] and p.dispatched == 0
            with pytest.raises(voice.VoiceHeld, match="voice_purpose_spent"):
                await v.dispatch(p, runner.OWNER, "transcribe", {})
            await v.stop(p, runner.OWNER)
            assert v.revoked
            await p.close()


@pytest.mark.asyncio
@pytest.mark.parametrize("hold", [None, "bad_readback", "tts_hold"])
async def test_offline_operator_sequence_disjoint_voice_and_planner(monkeypatch, tmp_path, hold):
    """Hypothetical attested response shapes, no audio/provider/actual auth."""
    raw = pcm(16000)
    v = voice.LocalVoiceProof(raw, voice.digest(raw), tmp_path, {})
    v.player = None
    v.create_journal()
    v.create_marker("test-only marker")
    calls = []
    p = SimpleNamespace(lease="synth-1234567890abcdef", history=[], ref=None)

    async def auth():
        return None

    async def status(n):
        assert len(p.history) == n

    async def grant(_proof, _admin, _owner):
        v.granted = True
        v.lease = p.lease

    async def advance(action):
        calls.append("planner")
        assert action == {"kind": "start", "text": voice.VOICE_OPENING}
        assert len(p.history) == 0
        p.ref = PlannerCaseRef(case_id="plan-1", snapshot_id="snap-1", revision=1, as_of="2026-12-29")
        p.last = PlannerTurn(turn_id="turn-1", case_ref=p.ref, locale="hi", stage="discover",
                             reply="पहले जगह की पुष्टि करें।", evidence=[], unknowns=["माँग अज्ञात है।"],
                             interaction={"kind": "question", "id": "q1", "text": "जगह कहाँ है?"})
        p.history.append(object())

    async def request(method, url, *, scoped, body, **kwargs):
        assert method == "POST" and scoped is True
        kind = url.rsplit("/", 1)[1]
        calls.append(kind)
        if kind == "revoke":
            return {"synthetic_session_id": p.lease, "scope": body["scope"], "status": "revoked"}
        purpose, model = ("transcribe_clip", voice.ASR) if kind == "transcribe" else ("speak_checked_reply", voice.TTS)
        (v.journal / f"{p.lease}-{purpose}.reserve").write_text(
            f"purpose={purpose}\nmodel={model}\nrun_digest={voice.digest(p.lease.encode())}\n")
        if kind == "transcribe":
            return draft(body["scope"], p.lease, text="Incorrect draft")
        assert body["text"] == p.last.reply
        if hold == "tts_hold":
            raise voice.VoiceHeld("voice_test_hold")
        return audio(body["scope"], p.lease, p.last.reply)

    p.auth, p.status, p.advance, p.request = auth, status, advance, request
    v.fixture = SimpleNamespace(approve_checked_reply=lambda ref, tid, d:
                                (calls.append("checked_reply_approval"),
                                 assert_reply(ref, tid, d, p)))
    monkeypatch.setattr(v, "grant", grant)
    answers = iter(["RECOGNIZE", "wrong" if hold == "bad_readback" else voice.VOICE_OPENING,
                    "CONFIRM READBACK", "SEND", "LISTEN"])
    monkeypatch.setattr("builtins.input", lambda _: next(answers))
    if hold:
        with pytest.raises(voice.VoiceHeld):
            await voice.run_voice_once(v, p, None, runner.OWNER)
    else:
        await voice.run_voice_once(v, p, None, runner.OWNER)
    assert calls == (["transcribe", "revoke"] if hold == "bad_readback" else
                     ["transcribe", "planner", "checked_reply_approval", "listen", "revoke"])
    assert not v.marker.exists() and v.revoked
    summary = v.witness()
    assert set(summary) == {"speech_reservations", "admitted_speech", "playback", "revoked", "permit_removed"}
    assert summary["revoked"] and summary["permit_removed"]
    assert summary["admitted_speech"] == (["transcribe"] if hold else ["listen", "transcribe"])
    assert summary["speech_reservations"] == (
        {"transcribe": 1} if hold == "bad_readback" else {"transcribe": 1, "listen": 1}
    )


def assert_reply(ref, tid, sha, p):
    assert (ref, tid, sha) == (p.ref, p.last.turn_id, voice.digest(p.last.reply.encode()))


def test_optional_player_stop_is_own_child_and_own_temporary_wav(monkeypatch, tmp_path):
    raw = pcm()
    v = voice.LocalVoiceProof(raw, voice.digest(raw), tmp_path, {"PATH": "/only-test"})
    v.player = "/test/aplay"
    stopped = []

    class LocalProcess:
        returncode = None

        def poll(self):
            return self.returncode

        def terminate(self):
            stopped.append("terminate")
            self.returncode = -15

        def wait(self, timeout):
            stopped.append("wait")
            return self.returncode

    def popen(args, **kwargs):
        assert args[:2] == ["/test/aplay", "--quiet"] and kwargs["env"] == {"PATH": "/only-test"}
        assert Path(args[-1]).read_bytes() == raw
        if os.name != "nt":  # Windows file permissions inherit the private directory ACL.
            assert Path(args[-1]).stat().st_mode & 0o777 == 0o600
        return LocalProcess()

    monkeypatch.setattr(voice.subprocess, "Popen", popen)
    answers = iter(["PLAY", ""])
    v.play(raw, ask=lambda _: next(answers))
    assert v.playback == "player_process_stopped" and stopped == ["terminate", "wait"]
    assert not (tmp_path / "checked-reply.wav").exists()


@pytest.mark.asyncio
async def test_voice_ingress_off_by_default_and_only_three_exact_paths():
    from starlette.responses import Response

    async def app(scope, receive, send):
        return await Response(status_code=204)(scope, receive, send)

    assert not voice.same_scope({"approval_epoch": True}, {"approval_epoch": 1})
    for enabled in (False, True):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=runner.ClosedIngress(app, voice=enabled)),
                                     base_url=voice.VOICE_ORIGIN) as client:
            for suffix in ("/transcribe", "/listen", "/revoke"):
                assert (await client.post(voice.PREFIX + suffix)).status_code == (204 if enabled else 403)
            for suffix in ("/record", "/transcribe/other", "/upload"):
                assert (await client.post(voice.PREFIX + suffix)).status_code == 403
            assert (await client.get(voice.PREFIX + "/transcribe")).status_code == 403


def test_voice_requires_manifest_before_setup(monkeypatch):
    monkeypatch.setattr(runner.sys, "argv", ["proof", "--actual-synthetic-gemini", "--actual-synthetic-voice"])
    for stream in (runner.sys.stdin, runner.sys.stdout, runner.sys.stderr):
        monkeypatch.setattr(stream, "isatty", lambda: True)
    monkeypatch.setattr(runner, "isolated_env", lambda: {})
    monkeypatch.setattr(runner.DisposableDatabase, "create", lambda *_: pytest.fail("no setup"))
    monkeypatch.setattr(runner.getpass, "getpass", lambda *_: pytest.fail("no key"))
    with pytest.raises(runner.Held, match="explicit_voice_manifest_required"):
        runner.main()


def test_voice_run_directory_and_existing_marker_are_never_adopted_or_deleted(tmp_path):
    private = tmp_path / "run"
    private.mkdir(mode=0o700)
    other = tmp_path / "other"
    other.mkdir(mode=0o700)
    db = SimpleNamespace(private=private)
    settings = {"REVOCATION_BARRIER_PATH": str(private / "revocation")}
    v = voice.LocalVoiceProof(pcm(), voice.digest(pcm()), private, {})
    v.bind_owned(db, settings)
    v.marker.write_text("preexisting")
    with pytest.raises(voice.VoiceHeld, match="voice_private_scope"):
        v.bind_owned(db, settings)
    v.retire_marker()
    assert v.marker.read_text() == "preexisting"
    w = voice.LocalVoiceProof(pcm(), voice.digest(pcm()), other, {})
    with pytest.raises(voice.VoiceHeld, match="voice_private_scope"):
        w.bind_owned(db, settings)
    w.create_marker("own")
    w.retire_marker()
    assert not w.marker.exists()
