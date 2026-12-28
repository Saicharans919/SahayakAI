"""Explicitly mounted *disposable* private synthetic voice fixture.

This file is deliberately under tests/fixtures, never imported by app.main.
It is single-worker test authority, not a production consent or voice API.
No microphone/upload, model selection, general provider access or writes.
"""

from __future__ import annotations

import base64
import hashlib
import os
import re
import unicodedata
from collections.abc import Awaitable, Callable
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Lock
from typing import Annotated, Any, Literal
from urllib.parse import urlparse
from uuid import UUID, uuid4

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.guardrails import require_adult_audience, require_egress_allowed
from app.core.security import get_current_founder_id
from app.schemas.founder_planner import PlannerCaseRef, PlannerQuestionInteraction
from app.services.cofounder.planner.authority import (
    PlannerAuthorityContext,
    PostgresPlannerAuthorityVerifier,
)
from app.services.cofounder.planner.budget import PostgresPlannerAttemptBudget
from app.services.cofounder.planner.store import (
    PlannerCaseState,
    PlannerSessionStore,
    SyntheticTestSessionStore,
    planner_session_store,
    synthetic_test_session_store,
)
from app.services.cofounder.planner.synthetic_corpus import (
    APPROVED_SYNTHETIC_SCENARIOS_BY_ID,
    validate_synthetic_case_context,
)
from app.services.cofounder.planner.validator import contains_disallowed_private_data
from app.services.gateways.google_speech import (
    ASR_MODEL,
    TTS_MODEL,
    GoogleSpeechRejected,
    GoogleSpeechWire,
    SpeechDispatch,
    SyntheticSpeechScope,
)
from app.services.gateways.interfaces import strict_founder_json

PREFIX = "/private-fixture/planner-voice"
LEASE_HEADER = "x-sahayak-synthetic-session-id"
SCENARIO = "kirana_hi_hinglish"
CLIP_ID = "kirana-opening-hi-01"
OPENING = APPROVED_SYNTHETIC_SCENARIOS_BY_ID[SCENARIO].start_utterance
MAX_BODY_BYTES = 8_192
_SHA256 = re.compile(r"[a-f0-9]{64}")
_RUN_ID = re.compile(r"synth-[a-f0-9]{16}")
Purpose = Literal["transcribe_clip", "speak_checked_reply"]
Mode = Literal["synthetic_mock", "approved_synthetic"]
Ref = tuple[str, str, int, str]
SCOPE_KEYS = {
    "owner_id",
    "session_generation",
    "approval_epoch",
    "locale",
    "case_ref",
    "turn_id",
    "question_id",
}
PURPOSES = frozenset({"transcribe_clip", "speak_checked_reply"})


class FixtureHold(RuntimeError):
    """Closed local fixture reason; no raw input or provider exception."""

    def __init__(self, code: str, status: int = 409):
        self.code = code
        self.status = status
        super().__init__(code)


def _require(ok: object, code: str, status: int = 409) -> None:
    if ok is not True:
        raise FixtureHold(code, status)


def _digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def _ref(ref: PlannerCaseRef) -> Ref:
    return (ref.case_id, ref.snapshot_id, ref.revision, ref.as_of)


def _bounded_text(value: Any, limit: int) -> bool:
    return bool(
        type(value) is str
        and 0 < len(value) <= limit
        and value.strip() == value
        and not contains_disallowed_private_data(value)
        and all(unicodedata.category(c) not in {"Cc", "Cs"} for c in value)
        and not any(
            c in "\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069"
            for c in value
        )
        and any(c.isalpha() or c.isnumeric() for c in value)
    )


def _response(body: dict[str, Any], status: int = 200) -> JSONResponse:
    return JSONResponse(
        body,
        status_code=status,
        headers={
            "Cache-Control": "private, no-store",
            "Pragma": "no-cache",
            "Vary": "Cookie, Authorization",
        },
    )


@dataclass(frozen=True, slots=True)
class ApprovedClip:
    """Immutable server-owned manifest, not proof of semantic speech accuracy.

    An actual clip needs separate human/operator approval of the exact recording
    against the fixed opening; the test PCM is deliberately a mock placeholder.
    """

    raw: bytes
    sha256: str
    spoken_text: str
    origin: Literal["offline_mock_pcm", "reviewed_synthetic_speech"]

    def validate(self, mode: Mode) -> None:
        _require(
            type(self.raw) is bytes
            and 44 < len(self.raw) <= 1_500_000
            and type(self.sha256) is str
            and _SHA256.fullmatch(self.sha256) is not None
            and _digest(self.raw) == self.sha256
            and self.spoken_text == OPENING
            and self.origin
            == ("offline_mock_pcm" if mode == "synthetic_mock" else "reviewed_synthetic_speech"),
            "clip_manifest_invalid",
            403,
        )


@dataclass(frozen=True, slots=True)
class ActualSpeechProcessPermit:
    """Trusted disposable process authority, not a request/header/boolean.

    The actual fixture may be prepared while closed. A separately authorized
    operator creates the exact marker locally; removal or expiry denies wire
    and output. The marker/nonce and provider key are never in a browser body.
    """

    process_id: int
    marker_path: Path
    marker: str
    expires_at: datetime
    database_name: str
    database_port: int

    def configured(self) -> bool:
        cfg = get_settings()
        now = datetime.now(UTC)
        try:
            runtime = urlparse(cfg.database_url)
            admin = urlparse(cfg.database_admin_url)
            db_matches = (
                type(self.database_name) is str
                and re.fullmatch(r"sahayak_private_voice_[a-z0-9_]{1,40}", self.database_name)
                is not None
                and type(self.database_port) is int
                and 1024 <= self.database_port <= 65535
                and self.database_port != 5432
                and runtime.scheme == admin.scheme == "postgresql+asyncpg"
                and runtime.hostname == admin.hostname == "127.0.0.1"
                and runtime.port == admin.port == self.database_port
                and runtime.path == admin.path == "/" + self.database_name
                and not runtime.query
                and not admin.query
                and not runtime.fragment
                and not admin.fragment
                and runtime.username == "sahayak_app"
                and admin.username == "postgres"
            )
        except (TypeError, ValueError):
            return False
        return bool(
            db_matches
            and cfg.app_env in ("development", "test")
            and type(self.process_id) is int
            and self.process_id == os.getpid()
            and self.marker_path.is_absolute()
            and self.marker_path.parent.is_dir()
            and re.fullmatch(r"sahayak-private-voice-go-[a-f0-9]{32}", self.marker) is not None
            and self.expires_at.tzinfo is not None
            and now < self.expires_at <= now + timedelta(seconds=900)
        )

    def current(self) -> bool:
        if not self.configured():
            return False
        try:
            if self.marker_path.is_symlink() or not self.marker_path.is_file():
                return False
            expected = self.marker.encode("ascii")
            with self.marker_path.open("rb") as f:
                actual = f.read(len(expected) + 1)
            return actual == expected
        except OSError:
            return False


@dataclass(frozen=True, slots=True)
class PrivateSpeechGrant:
    """Out-of-band, fixture-only grant installed by trusted local setup after login/open."""

    owner_id: UUID
    session_id: str
    epoch: int
    run_id: str
    expires_at: datetime
    purposes: frozenset[str]
    clip_sha256: str


@dataclass(frozen=True, slots=True)
class ReplyApproval:
    """Trusted fixture witness approves the exact current admitted checked reply hash."""

    ref: Ref
    turn_id: str
    sha256: str


class PrivateRunGate:
    """Shared per-fixture synchronous claim; planner and speech cannot overlap."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._claim: tuple[str, str] | None = None

    def acquire(self, purpose: str) -> tuple[str, str]:
        with self._lock:
            _require(self._claim is None, "private_run_busy")
            self._claim = (purpose, uuid4().hex)
            return self._claim

    @property
    def active_purpose(self) -> str | None:
        """Read-only external loopback harness socket-allowlist witness."""
        with self._lock:
            return self._claim[0] if self._claim is not None else None

    def matches(self, claim: tuple[str, str]) -> bool:
        with self._lock:
            return self._claim == claim

    def release(self, claim: tuple[str, str]) -> None:
        with self._lock:
            if self._claim == claim:
                self._claim = None


class PrivateVoiceFixture:
    """One disposable scope with one ASR and one TTS reservation, independently
    of planner call counts. No public grant route and no key discovery.
    """

    def __init__(
        self,
        *,
        origin: str,
        clip: ApprovedClip,
        journal_dir: Path,
        gate: PrivateRunGate,
        mode: Mode = "synthetic_mock",
        key: str = "",
        mock_transport: httpx.MockTransport | None = None,
        actual_process_permit: ActualSpeechProcessPermit | None = None,
        runs: SyntheticTestSessionStore = synthetic_test_session_store,
        cases: PlannerSessionStore = planner_session_store,
    ) -> None:
        _require(get_settings().app_env in ("development", "test"), "fixture_environment", 403)
        _require(
            re.fullmatch(r"http://127\.0\.0\.1:[0-9]{1,5}", origin) is not None,
            "fixture_origin",
            403,
        )
        _require(mode in ("synthetic_mock", "approved_synthetic"), "fixture_mode", 403)
        if mode == "synthetic_mock":
            _require(
                type(mock_transport) is httpx.MockTransport and actual_process_permit is None,
                "mock_transport_required",
                403,
            )
        else:
            _require(
                type(actual_process_permit) is ActualSpeechProcessPermit
                and actual_process_permit.configured()
                and mock_transport is None,
                "actual_fixture_not_approved",
                403,
            )
        clip.validate(mode)
        self.origin = origin
        self.clip = clip
        self.journal_dir = journal_dir.resolve(strict=True)
        _require(self.journal_dir.is_dir(), "fixture_journal_invalid", 403)
        self.gate = gate
        self.mode = mode
        self._key = key
        self._mock_transport = mock_transport
        self._actual_process_permit = actual_process_permit
        self.runs = runs
        self.cases = cases
        self.authority = PostgresPlannerAuthorityVerifier()
        self.budget = PostgresPlannerAttemptBudget()
        self._lock = Lock()
        self._grant: PrivateSpeechGrant | None = None
        self._reply: ReplyApproval | None = None
        self._generation: int | None = None
        self._revoked = False

    def install_grant(self, grant: PrivateSpeechGrant) -> None:
        """Trusted harness only, never derived from browser-supplied authority."""
        now = datetime.now(UTC)
        run = self.runs.get(grant.owner_id, grant.session_id, grant.epoch)
        _require(
            type(grant) is PrivateSpeechGrant
            and type(grant.owner_id) is UUID
            and grant.session_id.startswith("cookie:")
            and type(grant.epoch) is int
            and grant.epoch >= 1
            and _RUN_ID.fullmatch(grant.run_id) is not None
            and run is not None
            and run.synthetic_session_id == grant.run_id
            and run.scenario_id == SCENARIO
            and run.locale == "hi"
            and not run.revoked
            and run.bound_case_id is None
            and run.in_flight is None
            and not run.used_utterances
            and now < grant.expires_at <= run.expires_at
            and type(grant.purposes) is frozenset
            and bool(grant.purposes)
            and grant.purposes <= PURPOSES
            and grant.clip_sha256 == self.clip.sha256,
            "voice_grant_invalid",
            403,
        )
        with self._lock:
            _require(self._grant is None and not self._revoked, "voice_grant_already_installed")
            self._grant = grant

    def approve_checked_reply(self, ref: PlannerCaseRef, turn_id: str, reply_sha256: str) -> None:
        """Trusted fixture witness only after the exact displayed/admitted reply
        is independently checked. No endpoint for minting this authority.
        """
        grant = self._grant
        _require(grant is not None and not self._revoked, "voice_grant_required", 403)
        assert grant is not None
        scope = self._current_case(grant)
        _require(
            scope is not None
            and scope.latest_turn is not None
            and _ref(ref) == _ref(scope.current_case_ref())
            and turn_id == scope.latest_turn.turn_id
            and _SHA256.fullmatch(reply_sha256) is not None
            and _bounded_text(scope.latest_turn.reply, 500)
            and _digest(scope.latest_turn.reply.encode("utf-8")) == reply_sha256,
            "reply_not_approved",
            403,
        )
        with self._lock:
            _require(self._reply is None and not self._revoked, "reply_grant_already_installed")
            self._reply = ReplyApproval(_ref(ref), turn_id, reply_sha256)

    def _current_case(self, grant: PrivateSpeechGrant) -> PlannerCaseState | None:
        run = self.runs.get(grant.owner_id, grant.session_id, grant.epoch)
        now = datetime.now(UTC)
        _require(
            run is not None
            and run.synthetic_session_id == grant.run_id
            and run.scenario_id == SCENARIO
            and run.locale == "hi"
            and not run.revoked
            and now < run.expires_at
            and now < grant.expires_at
            and run.in_flight is None,
            "voice_current_run_required",
        )
        assert run is not None
        if run.bound_case_id is None:
            return None
        st = self.cases.get(
            grant.owner_id,
            run.bound_case_id,
            session_id=grant.session_id,
            permission_epoch=grant.epoch,
        )
        _require(
            st is not None
            and st.latest_turn is not None
            and st.synthetic_session_id == grant.run_id
            and st.synthetic_approved
            and st.synthetic_scenario_id == SCENARIO
            and st.locale == "hi"
            and st.status == "active"
            and st.revision == run.bound_case_revision
            and st.current_snapshot_id == run.bound_snapshot_id
            and st.as_of == run.bound_as_of
            and validate_synthetic_case_context(state=st),
            "voice_current_case_required",
        )
        return st

    def _scope(
        self, request: Request, founder_id: UUID, body: dict
    ) -> tuple[PlannerAuthorityContext, dict, PrivateSpeechGrant]:
        # Require actual loopback cookie + authenticated dependency; client
        # generation is merely an additional equality check, never authority.
        settings = get_settings()
        _require(
            settings.app_env in ("development", "test")
            and settings.emergency_stop_writes is True
            and settings.founder_planner_enabled is True
            and settings.founder_planner_allow_real_founder_data is False,
            "fixture_environment",
            403,
        )
        _require(
            request.client is not None
            and request.client.host in ("127.0.0.1", "::1")
            and request.headers.get("host") == self.origin.removeprefix("http://")
            and request.headers.get("origin") in (None, self.origin)
            and len(request.headers.getlist("origin")) <= 1
            and len(request.headers.getlist("x-csrf-token")) == 1
            and not request.headers.get("authorization")
            and not request.url.query,
            "fixture_origin",
            403,
        )
        _require(
            getattr(request.state, "auth_mode", None) == "cookie"
            and bool(getattr(request.state, "session_id", None))
            and bool(getattr(request.state, "session_token_hash", None)),
            "voice_cookie_required",
            403,
        )
        require_adult_audience(request)
        epoch = getattr(request.state, "permission_epoch", None)
        _require(type(epoch) is int and epoch >= 1, "voice_epoch_required", 403)
        assert isinstance(epoch, int)
        authority = PlannerAuthorityContext(
            founder_id,
            f"cookie:{request.state.session_id}",
            epoch,
            "cookie",
            request.state.session_token_hash,
        )
        scope = body.get("scope")
        grant = self._grant
        vals = request.headers.getlist(LEASE_HEADER)
        _require(
            type(scope) is dict
            and set(scope) == SCOPE_KEYS
            and grant is not None
            and len(vals) == 1
            and vals[0] == grant.run_id
            and founder_id == grant.owner_id
            and authority.session_id == grant.session_id
            and epoch == grant.epoch
            and scope.get("owner_id") == str(founder_id)
            and type(scope.get("approval_epoch")) is int
            and scope["approval_epoch"] == epoch
            and type(scope.get("session_generation")) is int
            and 1 <= scope["session_generation"] <= 2**53 - 1
            and scope.get("locale") == "hi",
            "voice_scope_denied",
            403,
        )
        assert grant is not None and isinstance(scope, dict)
        with self._lock:
            _require(
                self._generation is None or self._generation == scope["session_generation"],
                "voice_scope_generation_changed",
            )
        return authority, scope, grant

    async def _verify(
        self,
        request: Request,
        authority: PlannerAuthorityContext,
        scope: dict,
        grant: PrivateSpeechGrant,
        *,
        purpose: Purpose | None,
        claim: tuple[str, str] | None = None,
    ) -> PlannerCaseState | None:
        # Independent live cookie-session, epoch, adult and planner egress checks
        # plus the out-of-band speech grant. No client consent header can grant access.
        await self.authority.verify_planner_access(
            founder_id=authority.founder_id,
            permission_epoch=authority.permission_epoch,
            session_id=authority.session_id,
            session_token_hash=authority.session_token_hash,
            require_egress_grant=purpose is not None,
        )
        if purpose == "transcribe_clip":
            used = await self.budget.get_synthetic_session_attempts_used(
                founder_id=grant.owner_id, synthetic_session_id=grant.run_id
            )
            _require(used == 0, "voice_opening_already_attempted")
            # The budget await can outlive a grant/logout; verify again before reading current scope.
            await self.authority.verify_planner_access(
                founder_id=authority.founder_id,
                permission_epoch=authority.permission_epoch,
                session_id=authority.session_id,
                session_token_hash=authority.session_token_hash,
                require_egress_grant=True,
            )
        cfg = get_settings()
        _require(
            cfg.app_env in ("development", "test")
            and cfg.emergency_stop_writes is True
            and cfg.founder_planner_enabled is True
            and cfg.founder_planner_allow_real_founder_data is False,
            "fixture_environment",
            403,
        )
        if purpose is not None:
            require_egress_allowed(request, purpose=purpose)
            if self.mode == "approved_synthetic":
                permit = self._actual_process_permit
                _require(
                    type(permit) is ActualSpeechProcessPermit and permit.current(),
                    "actual_fixture_activation_missing",
                    403,
                )
            _require(purpose in grant.purposes, "voice_purpose_not_granted", 403)
        if claim is not None:
            _require(self.gate.matches(claim), "voice_claim_retired")
        with self._lock:
            _require(
                self._grant is grant
                and (purpose is None or not self._revoked)
                and (self._generation is None or self._generation == scope["session_generation"]),
                "voice_grant_revoked",
                403,
            )
        st = self._current_case(grant)
        if st is None:
            _require(
                scope["case_ref"] is None
                and scope["turn_id"] is None
                and scope["question_id"] is None,
                "voice_stale_case",
            )
        else:
            turn = st.latest_turn
            assert turn is not None
            question_id = (
                turn.interaction.id
                if isinstance(turn.interaction, PlannerQuestionInteraction)
                else None
            )
            _require(
                type(scope["case_ref"]) is dict
                and set(scope["case_ref"]) == {"case_id", "snapshot_id", "revision", "as_of"}
                and type(scope["case_ref"].get("revision")) is int
                and scope["case_ref"] == st.current_case_ref().model_dump(mode="json")
                and scope["turn_id"] == turn.turn_id
                and scope["question_id"] == question_id,
                "voice_stale_case",
            )
        if purpose == "transcribe_clip":
            run = self.runs.get(grant.owner_id, grant.session_id, grant.epoch)
            _require(
                st is None and run is not None and not run.used_utterances, "voice_opening_only"
            )
        if purpose == "speak_checked_reply":
            approval = self._reply
            _require(
                st is not None
                and st.latest_turn is not None
                and approval is not None
                and approval.ref == _ref(st.current_case_ref())
                and approval.turn_id == st.latest_turn.turn_id
                and approval.sha256 == _digest(st.latest_turn.reply.encode("utf-8")),
                "voice_checked_reply_not_approved",
                403,
            )
        return st

    def _reserve(
        self, grant: PrivateSpeechGrant, purpose: Purpose, dispatch: SpeechDispatch
    ) -> None:
        # Independent immutable per-purpose reservation, even if later held.
        path = self.journal_dir / f"{grant.run_id}-{purpose}.reserve"
        try:
            with path.open("x", encoding="ascii") as f:
                f.write(
                    f"purpose={purpose}\nmodel={dispatch.model}\nrun_digest={_digest(grant.run_id.encode())}\n"
                )
                f.flush()
                os.fsync(f.fileno())
        except FileExistsError:
            raise FixtureHold("voice_purpose_already_spent", 429) from None
        except OSError:
            raise FixtureHold("voice_reservation_hold") from None

    async def handle(self, kind: str, request: Request, founder_id: UUID) -> JSONResponse:
        try:
            _require(
                request.headers.get("content-type", "").split(";")[0].strip() == "application/json",
                "voice_request_type",
                422,
            )
            raw = bytearray()
            async for chunk in request.stream():
                _require(len(raw) + len(chunk) <= MAX_BODY_BYTES, "voice_request_size", 422)
                raw.extend(chunk)
            body = strict_founder_json(bytes(raw), MAX_BODY_BYTES)
            _require(type(body) is dict, "voice_request_shape", 422)
            authority, scope, grant = self._scope(request, founder_id, body)
            if kind == "revoke":
                _require(
                    set(body) == {"scope", "purpose", "confirmed"}
                    and body["purpose"] == "revoke_voice"
                    and body["confirmed"] is True,
                    "voice_request_shape",
                    422,
                )
                await self._verify(request, authority, scope, grant, purpose=None)
                with self._lock:
                    self._revoked = True
                    if self._generation is None:
                        self._generation = scope["session_generation"]
                return _response(
                    {"synthetic_session_id": grant.run_id, "scope": scope, "status": "revoked"}
                )
            if kind == "transcribe":
                purpose: Purpose = "transcribe_clip"
                _require(
                    set(body) == {"scope", "clip_id", "purpose", "consent"}
                    and body["clip_id"] == CLIP_ID
                    and body["purpose"] == "recognize_synthetic_clip"
                    and body["consent"] is True,
                    "voice_request_shape",
                    422,
                )
            elif kind == "listen":
                purpose = "speak_checked_reply"
                _require(
                    set(body) == {"scope", "text", "purpose", "consent"}
                    and body["purpose"] == "listen_checked_reply"
                    and body["consent"] is True
                    and _bounded_text(body["text"], 500),
                    "voice_request_shape",
                    422,
                )
            else:
                raise FixtureHold("voice_unknown_route", 404)

            await self._verify(request, authority, scope, grant, purpose=purpose)
            claim = self.gate.acquire(purpose)
            try:
                _require(
                    not (self.journal_dir / f"{grant.run_id}-{purpose}.reserve").exists(),
                    "voice_purpose_already_spent",
                    429,
                )
                current = await self._verify(
                    request, authority, scope, grant, purpose=purpose, claim=claim
                )
                with self._lock:
                    _require(not self._revoked, "voice_grant_revoked", 403)
                    if self._generation is None:
                        self._generation = scope["session_generation"]
                reply = None
                if purpose == "speak_checked_reply":
                    assert current is not None and current.latest_turn is not None
                    reply = current.latest_turn.reply
                    _require(body["text"] == reply, "voice_reply_mismatch", 403)
                approved_scope = SyntheticSpeechScope(
                    locale="hi-IN",
                    clip_sha256=self.clip.sha256 if purpose == "transcribe_clip" else None,
                    checked_reply_sha256=_digest(reply.encode("utf-8"))
                    if reply is not None
                    else None,
                )

                async def before(dispatch: SpeechDispatch) -> bool:
                    _require(
                        dispatch.purpose == purpose
                        and dispatch.locale == "hi-IN"
                        and dispatch.model
                        == (ASR_MODEL if purpose == "transcribe_clip" else TTS_MODEL)
                        and dispatch.approved_input_sha256
                        == (self.clip.sha256 if reply is None else _digest(reply.encode("utf-8"))),
                        "voice_dispatch_mismatch",
                    )
                    await self._verify(
                        request, authority, scope, grant, purpose=purpose, claim=claim
                    )
                    self._reserve(grant, purpose, dispatch)
                    if await request.is_disconnected():
                        return False
                    await self._verify(
                        request, authority, scope, grant, purpose=purpose, claim=claim
                    )
                    return True

                async def result_current() -> bool:
                    if await request.is_disconnected():
                        return False
                    await self._verify(
                        request, authority, scope, grant, purpose=purpose, claim=claim
                    )
                    return True

                async def after(_: SpeechDispatch) -> bool:
                    return await result_current()

                wire = GoogleSpeechWire(
                    enabled=True,
                    mode=self.mode,
                    key=self._key,
                    scope=approved_scope,
                    before_send=before,
                    after_receive=after,
                    mock_transport=self._mock_transport,
                )
                if purpose == "transcribe_clip":
                    result = await wire.transcribe(
                        self.clip.raw, mime_type="audio/wav", locale="hi-IN"
                    )
                    _require(
                        _bounded_text(result.transcript, 300)
                        and unicodedata.normalize("NFKC", result.transcript) == result.transcript
                        and len(result.provider_reported_languages) <= 16
                        and result.confidence is None
                        and result.requires_readback_confirmation is True
                        and 100 <= result.duration_ms <= 15_000,
                        "voice_draft_hold",
                    )
                    response = {
                        "synthetic_session_id": grant.run_id,
                        "scope": scope,
                        "clip_id": CLIP_ID,
                        "status": "review",
                        "transcript": result.transcript,
                        "confidence": None,
                        "requires_readback_confirmation": True,
                        "model": result.model,
                        "locale_hint": result.locale_hint,
                        "provider_reported_languages": list(result.provider_reported_languages),
                        "duration_ms": result.duration_ms,
                        "usage": asdict(result.usage) if result.usage else None,
                        "execution_mode": self.mode,
                    }
                else:
                    assert reply is not None
                    audio = await wire.synthesize(reply, locale="hi-IN")
                    _require(
                        audio.mime_type == "audio/wav"
                        and audio.sample_rate_hz == 24000
                        and 100 <= audio.duration_ms <= 20_000
                        and 44 + 4800 <= len(audio.wav) <= 44 + 960000
                        and (len(audio.wav) - 44) * 1000 <= audio.duration_ms * 48000
                        and (len(audio.wav) - 44) * 1000 > (audio.duration_ms - 1) * 48000,
                        "voice_audio_hold",
                    )
                    response = {
                        "synthetic_session_id": grant.run_id,
                        "scope": scope,
                        "text": reply,
                        "status": "ready",
                        "model": audio.model,
                        "locale_hint": audio.locale_hint,
                        "duration_ms": audio.duration_ms,
                        "sample_rate_hz": audio.sample_rate_hz,
                        "mime_type": audio.mime_type,
                        "usage": asdict(audio.usage) if audio.usage else None,
                        "audio_base64": base64.b64encode(audio.wav).decode("ascii"),
                        "execution_mode": self.mode,
                    }
                _require(await result_current() is True, "voice_result_retired")
                return _response(response)
            finally:
                self.gate.release(claim)
        except FixtureHold as exc:
            return _response({"status": "hold", "code": exc.code}, exc.status)
        except (GoogleSpeechRejected, ValueError, TypeError, RecursionError, OverflowError):
            return _response({"status": "hold", "code": "voice_fixture_hold"}, 422)


def mount_private_voice_fixture(app: FastAPI, fixture: PrivateVoiceFixture) -> None:
    """Explicit disposable mount; app.main never calls this function."""
    _require(get_settings().app_env in ("development", "test"), "fixture_environment", 403)

    @app.middleware("http")
    async def shared_planner_claim(request: Request, call_next: Callable[..., Awaitable[Any]]):
        if request.method == "POST" and request.url.path == "/v1/cofounder/planner/turn":
            try:
                claim = fixture.gate.acquire("planner")
            except FixtureHold as exc:
                return _response({"status": "hold", "code": exc.code}, exc.status)
            try:
                return await call_next(request)
            finally:
                fixture.gate.release(claim)
        return await call_next(request)

    @app.post(PREFIX + "/transcribe", include_in_schema=False)
    async def transcribe(
        request: Request, founder_id: Annotated[UUID, Depends(get_current_founder_id)]
    ):
        return await fixture.handle("transcribe", request, founder_id)

    @app.post(PREFIX + "/listen", include_in_schema=False)
    async def listen(
        request: Request, founder_id: Annotated[UUID, Depends(get_current_founder_id)]
    ):
        return await fixture.handle("listen", request, founder_id)

    @app.post(PREFIX + "/revoke", include_in_schema=False)
    async def revoke(
        request: Request, founder_id: Annotated[UUID, Depends(get_current_founder_id)]
    ):
        return await fixture.handle("revoke", request, founder_id)
