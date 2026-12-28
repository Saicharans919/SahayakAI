"""Authenticated, synthetic-only speech trial. No router is installed by default.

The trial takes approved fixture IDs, never browser audio, arbitrary text, provider
names or keys. Keep it separate from future real founder speech: successfully
reading a test recording does not demonstrate real-world recognition quality.
"""

from __future__ import annotations

import hashlib
import json
import secrets
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.config import get_settings
from app.core.security import get_current_founder_id
from app.services.gateways import sarvam_speech as wire

OWNERS = frozenset(
    {
        UUID("a1000000-0000-4000-8000-000000000001"),
        UUID("a1000000-0000-4000-8000-000000000002"),
    }
)
BODY_LIMIT = 512
MAX_SLOTS = 90


@dataclass(frozen=True, slots=True)
class Fixture:
    """Loaded by operator from independently approved synthetic recordings, not an upload."""

    key: str
    locale: str
    content: bytes
    sha256: str
    mime: str
    expected_phrase: str
    approved_reply: str

    def __post_init__(self):
        if (
            not 0 < len(self.content) <= wire.MAX_INPUT_BYTES
            or hashlib.sha256(self.content).hexdigest() != self.sha256
            or self.locale not in wire.VOICES
            or self.mime not in wire.FORMATS
            or not self.key.isascii()
            or not 1 <= len(self.key) <= 48
            or not self.key.replace("-", "").isalnum()
        ):
            raise ValueError("Unapproved trial recording")
        wire._utterance(self.expected_phrase, wire.MAX_TRANSCRIPT)
        wire._utterance(self.approved_reply, wire.MAX_TTS_TEXT)


class TranscribeFixture(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    fixture_id: str = Field(min_length=1, max_length=48)
    purpose: Literal["send_this_synthetic_clip"]


class PlayConfirmed(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    fixture_id: str = Field(min_length=1, max_length=48)
    review_token: str = Field(pattern=r"^[A-Za-z0-9_-]{32}$")
    purpose: Literal["speak_this_reviewed_reply"]
    confirmed: Literal[True]


@dataclass(frozen=True, slots=True)
class TrialApproval:
    """Externally verified operator projection; never parsed from request data.

    Production/harness activation must separately establish the truth of these
    fields, then recheck revocation/session state/Budget on each call. No gate
    infers a free balance from advertised signup-credit amounts.
    """

    test_environment: bool
    verified_owner: UUID
    verified_session: UUID
    expires_at: float
    retention_days: int
    training_enabled: bool
    paid_fallback_enabled: bool
    free_credit_paise: int
    run_cap_paise: int

    def permits(self, owner, session, now):
        return (
            self.test_environment is True
            and self.verified_owner == owner
            and self.verified_session == session
            and now < self.expires_at <= now + 3600
            and type(self.retention_days) is int
            and self.retention_days == 0
            and self.training_enabled is False
            and self.paid_fallback_enabled is False
            and type(self.run_cap_paise) is int
            and type(self.free_credit_paise) is int
            and 0 < self.run_cap_paise <= min(3000, self.free_credit_paise)
        )


@dataclass(frozen=True)
class Gates:
    # These are server-owned callbacks, NOT request booleans or config self-certification.
    # active() checks still-valid approval, 0-day retention/training OFF, free budget,
    # exact test runtime, origin, adult status, and that the authenticated session stays live.
    # reserve() must durably consume exactly one approved run/fixture/purpose slot
    # BEFORE network, across all processes/restarts, including failed requests.
    active: Callable[[UUID, UUID], Awaitable[TrialApproval | None]]
    reserve: Callable[[UUID, UUID, str, str, int], Awaitable[bool]]


class Trial:
    def __init__(
        self,
        *,
        fixtures: Mapping[str, Fixture],
        gates: Gates,
        origin: str,
        client,
        provider_key: str,
        clock,
    ):
        # Deliberately no global factory, env fallback, autoactivation, alternate providers,
        # disk store or automatically booted retry loop.
        if (
            not fixtures
            or len(fixtures) > MAX_SLOTS
            or any(k != v.key for k, v in fixtures.items())
        ):
            raise ValueError("Invalid trial manifest")
        if not origin.startswith("https://") or origin.endswith("/") or not provider_key:
            raise ValueError("Missing trial configuration")
        self.fixtures = dict(fixtures)
        self.gates, self.origin, self.client, self.key, self.clock = (
            gates,
            origin,
            client,
            provider_key,
            clock,
        )
        # No transcripts, answers, identity documents, raw audio from requests or personal details.
        self.pending: dict[tuple[UUID, UUID], tuple[str, str, float]] = {}

    async def allowed(self, owner, session):
        try:
            # An operational emergency stop is unconditional. Never loosen it on
            # the existing shared app to run a pilot; use an isolated harness.
            if (
                get_settings().emergency_stop_egress
                or owner not in OWNERS
                or type(session) is not UUID
            ):
                raise ValueError("speech_not_available")
            proof = await self.gates.active(owner, session)
            ok = type(proof) is TrialApproval and proof.permits(owner, session, self.clock())
        except Exception:
            ok = False
        if ok is not True:
            self.pending.pop((owner, session), None)
            raise HTTPException(403, "speech_not_available")

        return proof

    async def last_check_and_claim(self, owner, session, fixture, generation, purpose):
        who = (owner, session)
        proof = await self.allowed(owner, session)
        if not self.matches(who, fixture.key, generation):
            raise HTTPException(409, "review_expired")
        cap = min(proof.run_cap_paise, proof.free_credit_paise)
        try:
            ok = await self.gates.reserve(owner, session, fixture.key, purpose, cap)
        except Exception:
            ok = False
        if ok is not True:
            raise HTTPException(409, "trial_slot_unavailable")
        current = await self.allowed(owner, session)
        if (
            not self.matches(who, fixture.key, generation)
            or min(current.run_cap_paise, current.free_credit_paise) < cap
        ):
            # Reservation remains consumed. Never send stale material or silently refund.
            raise HTTPException(409, "review_expired")

    async def transcribe(self, owner, session, body):
        fixture = self.fixtures.get(body.fixture_id)
        if fixture is None:
            raise HTTPException(422, "unknown_fixture")
        # Replaces any previous decision/confirmation for this login. Old in-flight
        # results must also lose their generation, not merely old completed results.
        who = (owner, session)
        now = self.clock()
        self.pending = {k: rec for k, rec in self.pending.items() if rec[2] > now}
        generation = secrets.token_urlsafe(24)
        self.pending[who] = (fixture.key, generation, now + 90)
        try:
            await self.allowed(owner, session)
            text, locale, _ = await wire.transcribe(
                self.client,
                self.key,
                fixture.content,
                fixture.locale,
                fixture.mime,
                before_send=lambda: self.last_check_and_claim(
                    owner, session, fixture, generation, "asr"
                ),
            )
        except wire.SpeechRejected:
            if self.pending.get(who, (None, None, 0))[1] == generation:
                self.pending.pop(who, None)
            raise HTTPException(503, "speech_not_available") from None
        await self.allowed(owner, session)
        if not self.matches(who, fixture.key, generation):
            raise HTTPException(409, "review_expired")
        # Unknown/hallucinated/private content from a provider is not sent to a
        # shared test screen or passed to a model. Record the categorical failure
        # and let the operator compare offline, rather than giving silent success.
        if text != fixture.expected_phrase:
            self.pending.pop(who, None)
            return {
                "status": "needs_correction",
                "language_code": locale,
                "transcript": None,
                "confidence": None,
                "requires_readback_confirmation": True,
            }
        return {
            "status": "review",
            "language_code": locale,
            "transcript": text,
            "confidence": None,
            "requires_readback_confirmation": True,
            "review_token": generation,
            "reply_to_review": fixture.approved_reply,
        }

    def matches(self, who, key, token):
        record = self.pending.get(who)
        return bool(
            record
            and record[0] == key
            and record[2] > self.clock()
            and secrets.compare_digest(record[1], token)
        )

    async def playback(self, owner, session, body):
        await self.allowed(owner, session)
        who = (owner, session)
        fixture = self.fixtures.get(body.fixture_id)
        if not fixture or not self.matches(who, fixture.key, body.review_token):
            raise HTTPException(409, "review_expired")
        # Invalidate on use before the first await. Never replay a failed vendor call.
        generation = secrets.token_urlsafe(24)
        self.pending[who] = (fixture.key, generation, self.clock() + 90)
        try:
            encoded = await wire.synthesize(
                self.client,
                self.key,
                fixture.approved_reply,
                fixture.locale,
                before_send=lambda: self.last_check_and_claim(
                    owner, session, fixture, generation, "tts"
                ),
            )
        except wire.SpeechRejected:
            raise HTTPException(503, "speech_not_available") from None
        await self.allowed(owner, session)
        if not self.matches(who, fixture.key, generation):
            raise HTTPException(409, "review_expired")
        self.pending.pop(who, None)
        return {"audio_base64": encoded, "mime_type": "audio/wav", "language_code": fixture.locale}


async def _body(request, model):
    if request.headers.get("content-type", "").split(";")[0].lower() != "application/json":
        raise HTTPException(415, "invalid_trial_request")
    data = bytearray()
    async for part in request.stream():
        if len(data) + len(part) > BODY_LIMIT:
            raise HTTPException(413, "invalid_trial_request")
        data.extend(part)
    try:
        fields = json.loads(
            data.decode("utf-8"),
            object_pairs_hook=wire._object,
            parse_constant=lambda _: wire._reject("invalid_trial_request"),
        )
        # Pydantic Literal[True] also admits JSON integer 1; require actual confirmation.
        if model is PlayConfirmed and (
            not isinstance(fields, dict) or fields.get("confirmed") is not True
        ):
            raise ValueError("invalid confirmation")
        return model.model_validate(fields)
    except (ValidationError, ValueError, RecursionError, wire.SpeechRejected):
        raise HTTPException(422, "invalid_trial_request") from None


def create_trial_router(trial: Trial):
    """Install ONLY in a separately authorized authenticated synthetic-run harness.

    Do not add this router to the main router or public Render ingress. No opt-in
    flag can make the ordinary application expose these endpoints.
    """
    router = APIRouter(prefix="/v1/speech-trial", include_in_schema=False)

    async def authenticated(request, owner, purpose):
        session = getattr(request.state, "session_id", None)
        if (
            getattr(request.state, "auth_mode", None) != "cookie"
            or request.headers.get("x-sahayak-audience") != "adult"
            or request.headers.get("origin") != trial.origin
            or request.headers.get("authorization")
            or request.url.query
            or request.headers.get("x-sahayak-purpose-grant") != purpose
            or not request.cookies.get("sahayak_session")
            or not request.headers.get("x-csrf-token")
            or request.cookies.get("sahayak_csrf") != request.headers.get("x-csrf-token")
        ):
            raise HTTPException(403, "speech_not_available")
        await trial.allowed(owner, session)
        return session

    @router.post("/transcribe")
    async def transcribe(request: Request, owner: Annotated[UUID, Depends(get_current_founder_id)]):
        session = await authenticated(request, owner, "send_this_synthetic_clip")
        body = await _body(request, TranscribeFixture)
        result = await trial.transcribe(owner, session, body)
        return JSONResponse(result, headers={"Cache-Control": "private, no-store"})

    @router.post("/playback")
    async def playback(request: Request, owner: Annotated[UUID, Depends(get_current_founder_id)]):
        session = await authenticated(request, owner, "speak_this_reviewed_reply")
        body = await _body(request, PlayConfirmed)
        result = await trial.playback(owner, session, body)
        return JSONResponse(result, headers={"Cache-Control": "private, no-store"})

    return router
