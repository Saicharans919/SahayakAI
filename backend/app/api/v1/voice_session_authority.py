"""Opt-in HTTP boundary for the voice authority; not mounted in any shared app.

There is no upload, transcribe, TTS or reasoning route in this module.
A future separately reviewed transport will invoke the internal claims.
"""

from __future__ import annotations

import json
import re
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.guardrails import AUDIENCE_HEADER, PURPOSE_GRANT_HEADER
from app.core.security import CSRF_HEADER_NAME, get_current_founder_id
from app.services.gateways.sarvam_speech import SpeechRejected, _object, _reject
from app.services.gateways.voice_session_authority import Principal, VoiceAuthority

MAX_BODY = 8192


class StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Revision(StrictBody):
    expected_revision: int = Field(ge=0, le=2**63 - 2)


class Start(Revision):
    locale: Literal["en-IN", "te-IN", "hi-IN"]
    purpose: Literal["transcribe_this_recording"]
    confirmed: bool


class Confirm(Revision):
    turn_token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    transcript: str = Field(min_length=1, max_length=600)
    confirmed: bool


class Empty(StrictBody):
    pass


async def _body(request: Request, shape):
    # Standard validation error bodies may repeat submitted transcript text.
    if request.url.query:
        raise HTTPException(422, "voice_body_invalid")
    types = request.headers.getlist("content-type")
    if len(types) != 1 or not re.fullmatch(
        r"application/json(?:;[ \t]*charset=utf-8)?", types[0], re.IGNORECASE
    ):
        raise HTTPException(415, "voice_body_invalid")
    data = bytearray()
    try:
        async for part in request.stream():
            if len(data) + len(part) > MAX_BODY:
                raise HTTPException(413, "voice_body_invalid")
            data.extend(part)
        parsed = json.loads(
            data.decode("utf-8"),
            object_pairs_hook=_object,
            parse_constant=lambda _: _reject("voice_body_invalid"),
        )
        if not isinstance(parsed, dict):
            raise ValueError("voice_body_invalid")
        return shape.model_validate(parsed)
    except HTTPException:
        raise
    except (ValidationError, ValueError, SpeechRejected, RecursionError):
        raise HTTPException(422, "voice_body_invalid") from None


def _principal(request: Request, owner: UUID, origin: str, *, adult: bool = True):
    # get_current_founder_id already verifies HttpOnly session, server CSRF hash,
    # expiry, epoch, barrier and double-submit. Reject bearer/missing Origin here
    # even if older shared routes permit it. No client-provided UUIDs are accepted.
    if (
        request.headers.getlist("origin") != [origin]
        or len(request.headers.getlist(CSRF_HEADER_NAME)) != 1
        or request.headers.get("authorization") is not None
        or getattr(request.state, "auth_mode", None) != "cookie"
        or (adult and request.headers.getlist(AUDIENCE_HEADER) != ["adult"])
        or (adult and request.headers.getlist(PURPOSE_GRANT_HEADER) not in ([], ["granted"]))
    ):
        raise HTTPException(403, "voice_not_available")
    return Principal(
        owner,
        getattr(request.state, "session_id", None),
        getattr(request.state, "permission_epoch", None),
        getattr(request.state, "session_token_hash", None),
    )


def create_voice_authority_router(authority: VoiceAuthority, *, origin: str):
    if not origin.startswith("https://") or origin.endswith("/"):
        raise ValueError("Voice authority requires exact secure origin")
    router = APIRouter(prefix="/voice-session")

    def out(value):
        return JSONResponse(value, headers={"Cache-Control": "private, no-store"})

    @router.post("/status")
    async def status(request: Request, owner: Annotated[UUID, Depends(get_current_founder_id)]):
        p = _principal(request, owner, origin, adult=False)
        await _body(request, Empty)
        return out(await authority.status(p))

    @router.post("/start")
    async def start(request: Request, owner: Annotated[UUID, Depends(get_current_founder_id)]):
        p = _principal(request, owner, origin)
        payload = await _body(request, Start)
        return out(
            await authority.start(
                p,
                expected=payload.expected_revision,
                locale=payload.locale,
                consent=payload.confirmed,
            )
        )

    @router.post("/cancel")
    async def cancel(request: Request, owner: Annotated[UUID, Depends(get_current_founder_id)]):
        p = _principal(request, owner, origin, adult=False)
        payload = await _body(request, Revision)
        return out(await authority.cancel(p, expected=payload.expected_revision))

    @router.post("/confirm")
    async def confirm(request: Request, owner: Annotated[UUID, Depends(get_current_founder_id)]):
        p = _principal(request, owner, origin)
        payload = await _body(request, Confirm)
        return out(
            await authority.confirm(
                p,
                expected=payload.expected_revision,
                token=payload.turn_token,
                transcript=payload.transcript,
                confirmed=payload.confirmed,
            )
        )

    return router
