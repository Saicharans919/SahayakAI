"""Explicit opt-in CLI bridge to the existing private synthetic speech fixture.

No recording, generation of an opening clip, provider selection, public routes,
or audio persistence. Only an independently reviewed synthetic WAV qualifies.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import shutil
import stat
import subprocess
import sys
import unicodedata
from datetime import UTC, datetime, timedelta
from pathlib import Path

VOICE_ORIGIN = "http://127.0.0.1:48123"  # virtual ASGI origin, never listening
PREFIX = "/private-fixture/planner-voice"
VOICE_OPENING = "mujhe chhota kirana shop kholna hai, rented space abhi confirm nahi hai. Opening cash Rs 2000 hai."
CLIP_ID = "kirana-opening-hi-01"
ASR = "gemini-transcribe-1"
TTS = "gemini-3.8-flash-lite-tts"
MAX_CLIP = 1_500_000


class VoiceHeld(RuntimeError):
    pass


def require(ok, code):
    if not ok:
        raise VoiceHeld(code)


def digest(value):
    return hashlib.sha256(value).hexdigest()


def reviewed_clip(path: Path, sha: str) -> bytes:
    """Only explicit locally selected immutable regular WAV, never a URL/device."""
    require(path.suffix.lower() == ".wav" and re.fullmatch(r"[a-f0-9]{64}", sha), "clip_manifest_required")
    before = path.lstat()
    require(stat.S_ISREG(before.st_mode) and not getattr(before, "st_file_attributes", 0)
            & stat.FILE_ATTRIBUTE_REPARSE_POINT and 44 < before.st_size <= MAX_CLIP, "clip_file_type")
    flags = os.O_RDONLY | (os.O_BINARY if os.name == "nt" else os.O_NOFOLLOW | os.O_NONBLOCK)
    fd = os.open(path, flags)
    with os.fdopen(fd, "rb") as handle:
        meta = os.fstat(handle.fileno())
        require(os.path.samestat(before, meta) and stat.S_ISREG(meta.st_mode)
                and 44 < meta.st_size <= MAX_CLIP, "clip_file_type")
        raw = handle.read(MAX_CLIP + 1)
    require(len(raw) == meta.st_size and digest(raw) == sha, "clip_digest_mismatch")
    return raw


def usage_valid(value):
    if value is None:
        return True  # provider did not report usage; do not invent zero
    return (type(value) is dict and set(value) == {"input_tokens", "output_tokens", "total_tokens"}
            and all(type(v) is int and 0 < v <= 2_000_000 for v in value.values())
            and value["total_tokens"] == value["input_tokens"] + value["output_tokens"])


def bounded_ms(value, limit):
    return type(value) is int and 100 <= value <= limit


def same_scope(a, b):
    # JSON type-sensitive equality (Python True == 1 is not wire equality).
    return type(a) is dict and type(b) is dict and json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def admit_draft(raw, scope, lease, *, offline=False):
    from app.services.cofounder.planner.validator import contains_disallowed_private_data
    from tests.fixtures.private_planner_voice import _bounded_text

    require(type(raw) is dict and set(raw) == {
        "synthetic_session_id", "scope", "clip_id", "status", "transcript", "confidence",
        "requires_readback_confirmation", "model", "locale_hint", "provider_reported_languages",
        "duration_ms", "usage", "execution_mode",
    } and raw["synthetic_session_id"] == lease and same_scope(raw["scope"], scope)
        and raw["clip_id"] == CLIP_ID and raw["status"] == "review"
        and raw["execution_mode"] == ("synthetic_mock" if offline else "approved_synthetic")
        and raw["model"] == ASR and raw["locale_hint"] == "hi-IN"
        and raw["confidence"] is None and raw["requires_readback_confirmation"] is True
        and bounded_ms(raw["duration_ms"], 15000) and usage_valid(raw["usage"])
        and _bounded_text(raw["transcript"], 300) and not contains_disallowed_private_data(raw["transcript"])
        and unicodedata.normalize("NFKC", raw["transcript"]) == raw["transcript"],
        "voice_draft_not_admitted")
    # Provider-reported language annotations are not a detected language or confidence.
    langs = raw["provider_reported_languages"]
    require(type(langs) is list and len(langs) <= 16
            and all(type(x) is str and re.fullmatch(r"[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}", x) for x in langs)
            and len(set(langs)) == len(langs), "voice_draft_not_admitted")
    return raw["transcript"]


def admit_audio(raw, scope, lease, reply, *, offline=False):
    from app.services.gateways.google_speech import _pcm_wave

    require(type(raw) is dict and set(raw) == {
        "synthetic_session_id", "scope", "text", "status", "model", "locale_hint",
        "duration_ms", "sample_rate_hz", "mime_type", "usage", "audio_base64", "execution_mode",
    } and raw["synthetic_session_id"] == lease and same_scope(raw["scope"], scope) and raw["text"] == reply
        and raw["status"] == "ready" and raw["model"] == TTS and raw["locale_hint"] == "hi-IN"
        and raw["execution_mode"] == ("synthetic_mock" if offline else "approved_synthetic")
        and type(raw["sample_rate_hz"]) is int
        and raw["sample_rate_hz"] == 24000
        and raw["mime_type"] == "audio/wav" and bounded_ms(raw["duration_ms"], 20000)
        and usage_valid(raw["usage"]) and type(raw["audio_base64"]) is str and len(raw["audio_base64"]) <= 1_280_060,
        "voice_audio_not_admitted")
    wav = base64.b64decode(raw["audio_base64"], validate=True)
    checked = _pcm_wave(wav, max_bytes=960044, max_seconds=20)
    require(base64.b64encode(wav).decode("ascii") == raw["audio_base64"] and checked.canonical == wav
            and checked.rate == 24000 and checked.duration_ms == raw["duration_ms"], "voice_audio_not_admitted")
    return wav


def readback(draft, ask=input):
    print("Transcription draft (not sent to planner):", json.dumps(draft, ensure_ascii=False))
    print("Approved fictional opening:", VOICE_OPENING)
    correction = ask("Type the corrected exact opening, or Enter only if the draft already matches (0 stops): ")
    if correction == "0":
        raise VoiceHeld("operator_stopped_voice")
    reviewed = correction if correction else draft
    require(reviewed == VOICE_OPENING, "transcript_not_exact_synthetic_opening")
    require(ask("Type CONFIRM READBACK after checking amount, negation and meaning: ") == "CONFIRM READBACK",
            "voice_readback_not_confirmed")
    # Confirmation is NOT a model send. This separate act explicitly authorizes the next call.
    require(ask("Type SEND to send this exact reviewed opening to the planner: ") == "SEND",
            "voice_send_not_confirmed")
    return reviewed


async def current_cookie_run(proof, admin, owner):
    """Bind a fixture grant to this exact synthetic owner's current cookie row."""
    from sqlalchemy import text

    from app.core.security import hash_session_token
    from app.services.cofounder.planner.store import synthetic_test_session_store

    await proof.auth()
    await proof.status(len(proof.history))
    token = proof.client.cookies.get("sahayak_session")
    require(bool(token), "fixture_cookie_missing")
    async with admin.connect() as conn:
        row = (await conn.execute(text("""
            SELECT id,permission_epoch,expires_at FROM auth_sessions
            WHERE founder_id=:owner AND session_token_hash=:token_hash AND revoked_at IS NULL
            AND expires_at > now()
            """), {"owner": owner, "token_hash": hash_session_token(token)})).one_or_none()
    require(row is not None and row.permission_epoch == 1, "fixture_cookie_mismatch")
    session_id = f"cookie:{row.id}"
    run = synthetic_test_session_store.get(owner, session_id, 1)
    require(run is not None and run.synthetic_session_id == proof.lease, "fixture_run_mismatch")
    return session_id, min(run.expires_at, row.expires_at)


class LocalVoiceProof:
    def __init__(self, raw: bytes, sha: str, private: Path, env):
        self.raw = raw
        self.sha = sha
        self.private = private
        self.env = env
        self.player = shutil.which("aplay", path=env.get("PATH", os.defpath))
        self.fixture = None
        self.granted = False
        self.marker = private / "voice-permit"
        self.journal = private / "voice-reservations"
        self.requested = set()
        self.admitted = set()
        self.playback = "not_requested"
        self.revoked = False
        self.lease = None
        self._marker_identity = None
        self._journal_identity = None

    def bind_owned(self, db, settings):
        path = self.private.resolve(strict=True)
        meta = path.stat()
        # Python 3.12.4+ applies a private ACL for a Windows mkdir(0700).
        private = ((sys.version_info >= (3, 12, 4) and not self.private.is_junction()) if os.name == "nt"
                   else meta.st_uid == os.getuid() and not meta.st_mode & 0o077)
        require(db.private == path == Path(settings["REVOCATION_BARRIER_PATH"]).parent.resolve(strict=True)
                and self.private.is_absolute() and not self.private.is_symlink()
                and stat.S_ISDIR(meta.st_mode) and private
                and self.marker == self.private / "voice-permit" and self.journal == self.private / "voice-reservations"
                and not os.path.lexists(self.marker) and not os.path.lexists(self.journal)
                and not os.path.lexists(self.private / "checked-reply.wav"), "voice_private_scope")

    @staticmethod
    def identity(meta):
        return (meta.st_dev, meta.st_ino)

    def create_marker(self, token):
        fd = os.open(self.marker, os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_NOFOLLOW", 0), 0o600)
        with os.fdopen(fd, "w", encoding="ascii") as handle:
            self._marker_identity = self.identity(os.fstat(handle.fileno()))
            handle.write(token)

    def retire_marker(self):
        if self._marker_identity is None:
            return  # Never unlink someone else's pre-existing marker.
        try:
            meta = self.marker.lstat()
        except FileNotFoundError:
            self._marker_identity = None
            return
        require(stat.S_ISREG(meta.st_mode) and self.identity(meta) == self._marker_identity, "voice_marker_identity")
        self.marker.unlink()
        self._marker_identity = None

    def create_journal(self):
        self.journal.mkdir(mode=0o700)
        self._journal_identity = self.identity(self.journal.lstat())

    def prepare(self, app, db, settings, cfg):
        from app.services.gateways.google_speech import _pcm_wave
        from tests.fixtures.private_planner_voice import (
            OPENING,
            ActualSpeechProcessPermit,
            ApprovedClip,
            PrivateRunGate,
            PrivateVoiceFixture,
            mount_private_voice_fixture,
        )

        db.assert_owned(settings)
        self.bind_owned(db, settings)
        require(OPENING == VOICE_OPENING and db.origin == VOICE_ORIGIN
                and db.voice is True and db.mapping is not None
                and re.fullmatch(r"sahayak_private_voice_(?:browser_)?[a-f0-9]{24}", db.database_name),
                "voice_disposable_db")
        _pcm_wave(self.raw, max_bytes=MAX_CLIP, max_seconds=15)
        clip = ApprovedClip(self.raw, self.sha, OPENING, "reviewed_synthetic_speech")
        self.create_journal()
        token = "sahayak-private-voice-go-" + secrets.token_hex(16)
        self.create_marker(token)
        permit = ActualSpeechProcessPermit(os.getpid(), self.marker, token, datetime.now(UTC) + timedelta(seconds=900),
                                           db.database_name, int(db.mapping.rsplit(":", 1)[1]))
        self.fixture = PrivateVoiceFixture(origin=db.origin, clip=clip, journal_dir=self.journal, gate=PrivateRunGate(),
                                           mode="approved_synthetic", key=cfg.gemini_api_key, actual_process_permit=permit)
        mount_private_voice_fixture(app, self.fixture)
        self.expiry = permit.expires_at

    async def grant(self, proof, admin, owner):
        from tests.fixtures.private_planner_voice import PrivateSpeechGrant

        require(self.fixture is not None and proof.lease is not None and not proof.history and not self.granted,
                "voice_scope_missing")
        session_id, expiry = await current_cookie_run(proof, admin, owner)
        expiry = min(expiry, self.expiry)
        self.fixture.install_grant(PrivateSpeechGrant(owner, session_id, 1, proof.lease, expiry,
                                                       frozenset({"transcribe_clip", "speak_checked_reply"}), self.sha))
        self.granted = True
        self.lease = proof.lease

    def scope(self, proof, owner):
        turn = proof.last if proof.history else None
        require((turn is None and proof.ref is None) or (turn is not None and proof.ref == turn.case_ref), "voice_scope_stale")
        return {"owner_id": str(owner), "session_generation": 1, "approval_epoch": 1, "locale": "hi",
                "case_ref": proof.ref.model_dump(mode="json") if proof.ref else None,
                "turn_id": turn.turn_id if turn else None,
                "question_id": turn.interaction.id if turn and turn.interaction.kind == "question" else None}

    async def dispatch(self, proof, owner, kind, fields):
        require(self.granted and not self.revoked and kind in {"transcribe", "listen"} and kind not in self.requested,
                "voice_purpose_spent")
        await proof.auth()
        await proof.status(len(proof.history))
        scope = self.scope(proof, owner)
        self.requested.add(kind)  # no retry on any hold
        raw = await proof.request("POST", PREFIX + "/" + kind, scoped=True, response_limit=1_400_000 if kind == "listen" else 16_000,
                                  body={"scope": scope, **fields})
        await proof.auth()
        await proof.status(len(proof.history))
        require(scope == self.scope(proof, owner), "voice_scope_stale")
        return raw, scope

    def play(self, wav, ask=input):
        if not self.player:
            print("No preinstalled local aplay: validated audio not played.")
            self.playback = "unavailable"
            return
        if ask("Type PLAY to play the checked synthetic reply locally, or 0 to skip: ") != "PLAY":
            self.playback = "declined"
            return
        # Only exact validated returned WAV, mode-0600 in this run's private temp directory.
        path = self.private / "checked-reply.wav"
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_NOFOLLOW", 0), 0o600)
        audio_identity = self.identity(os.fstat(fd))
        process = None
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(wav)
            process = subprocess.Popen([self.player, "--quiet", str(path)], env=self.env,
                                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            ask("Press Enter to stop playback (or continue after it finishes) and revoke speech: ")
        finally:
            try:
                if process is not None:
                    if process.poll() is None:
                        process.terminate()
                        try:
                            process.wait(timeout=3)
                        except subprocess.TimeoutExpired:
                            process.kill()
                            process.wait(timeout=3)
                        self.playback = "player_process_stopped"
                    elif process.returncode == 0:
                        self.playback = "player_process_finished"
                    else:
                        self.playback = "player_held"
            finally:
                try:
                    meta = path.lstat()
                except FileNotFoundError:
                    pass
                else:
                    require(stat.S_ISREG(meta.st_mode) and self.identity(meta) == audio_identity, "voice_audio_file_identity")
                    path.unlink()
        require(self.playback in {"player_process_stopped", "player_process_finished"}, "voice_playback_held")

    async def run(self, proof, admin, owner):
        require(input("Type RECOGNIZE to send the reviewed fixed synthetic clip once: ") == "RECOGNIZE",
                "voice_recognition_declined")
        await self.grant(proof, admin, owner)
        raw, scope = await self.dispatch(proof, owner, "transcribe",
                                         {"clip_id": CLIP_ID, "purpose": "recognize_synthetic_clip", "consent": True})
        draft = admit_draft(raw, scope, self.lease)
        self.admitted.add("transcribe")
        print(json.dumps({"mode": "actual_local_synthetic_speech", "model": ASR, "usage": raw["usage"],
                          "duration_ms": raw["duration_ms"], "draft_only": True}), flush=True)
        reviewed = readback(draft, ask=input)
        await proof.advance({"kind": "start", "text": reviewed})
        require(len(proof.history) == 1, "voice_planner_opening_not_admitted")
        listen = input("Type LISTEN to synthesize only the admitted checked reply, or 0 to skip: ")
        require(listen in {"LISTEN", "0"}, "voice_listen_selection")
        if listen == "LISTEN":
            reply = proof.last.reply
            self.fixture.approve_checked_reply(proof.ref, proof.last.turn_id, digest(reply.encode("utf-8")))
            raw, scope = await self.dispatch(proof, owner, "listen", {"text": reply, "purpose": "listen_checked_reply", "consent": True})
            wav = admit_audio(raw, scope, self.lease, reply)
            self.admitted.add("listen")
            print(json.dumps({"mode": "actual_local_synthetic_speech", "model": TTS, "usage": raw["usage"],
                              "duration_ms": raw["duration_ms"], "audio_validated": True}), flush=True)
            self.play(wav, ask=input)

    async def stop(self, proof, owner):
        # Remove process activation first even if exact case/auth readback has
        # become stale. No further wire use is possible in this private process.
        self.retire_marker()
        if self.granted and not self.revoked:
            scope = self.scope(proof, owner)
            raw = await proof.request("POST", PREFIX + "/revoke", scoped=True,
                                      body={"scope": scope, "purpose": "revoke_voice", "confirmed": True})
            require(type(raw) is dict and set(raw) == {"synthetic_session_id", "scope", "status"}
                    and raw["synthetic_session_id"] == self.lease and raw["status"] == "revoked"
                    and same_scope(raw["scope"], scope), "voice_revoke_unconfirmed")
            self.revoked = True

    def witness(self):
        files = []
        if self._journal_identity is not None:
            meta = self.journal.lstat()
            require(stat.S_ISDIR(meta.st_mode) and self.identity(meta) == self._journal_identity,
                    "voice_journal_identity")
            files = list(self.journal.glob("*.reserve"))
        expected = {}
        if self.lease:
            for kind, purpose, model in (("transcribe", "transcribe_clip", ASR), ("listen", "speak_checked_reply", TTS)):
                path = self.journal / f"{self.lease}-{purpose}.reserve"
                if path in files:
                    require(kind in self.requested and stat.S_ISREG(path.lstat().st_mode)
                            and path.read_text(encoding="ascii")
                            == f"purpose={purpose}\nmodel={model}\nrun_digest={digest(self.lease.encode())}\n", "voice_reservation_scope")
                    expected[kind] = 1
        require(len(files) == len(expected) <= 2 and self.admitted <= set(expected), "voice_reservation_scope")
        summary = {"speech_reservations": expected, "admitted_speech": sorted(self.admitted),
                   "playback": self.playback, "revoked": self.revoked, "permit_removed": not self.marker.exists()}
        print(json.dumps(summary), flush=True)
        require(not self.marker.exists() and (not self.granted or self.revoked), "voice_revocation_unconfirmed")
        return summary


async def run_voice_once(voice, proof, admin, owner):
    """Retire speech on every terminal path; never mask an existing hold."""
    try:
        await voice.run(proof, admin, owner)
    except BaseException:
        try:
            await voice.stop(proof, owner)
        except Exception:
            print("Speech revoke unconfirmed; no further voice call, exact planner close and cleanup follow.", file=sys.stderr)
        raise
    else:
        await voice.stop(proof, owner)
