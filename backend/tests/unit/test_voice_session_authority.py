"""Opt-in PostgreSQL proof; NEVER point at the development or hosted database."""

import asyncio
import os
import secrets
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.api.v1.voice_session_authority import create_voice_authority_router
from app.core.config import get_settings
from app.core.database import dispose_engine, founder_rls_transaction
from app.core.security import hash_session_token
from app.main import create_app
from app.services.gateways.voice_session_authority import Approval, Principal, VoiceAuthority

ORIGIN = "https://voice.synthetic.invalid"
ENABLED = os.getenv("RUN_VOICE_AUTHORITY_DB_TESTS") == "1"
requires_db = pytest.mark.skipif(
    not ENABLED, reason="Requires disposable voice_authority_synthetic DB"
)


@pytest.mark.asyncio
async def test_default_off_before_database_access():
    p = Principal(uuid4(), uuid4(), 1, "a" * 64)
    with pytest.raises(HTTPException) as denied:
        await VoiceAuthority().start(p, expected=0, locale="en-IN", consent=True)
    assert denied.value.status_code == 403


@pytest.mark.asyncio
async def test_normal_app_does_not_mount_authority():
    async with AsyncClient(transport=ASGITransport(app=create_app()), base_url=ORIGIN) as client:
        assert (await client.post("/v1/voice-session/start", json={})).status_code == 404


@pytest.fixture
async def sandbox():
    # Guard before connecting: explicit environment opt-in, isolated DB name,
    # localhost, distinct role and disposable synthetic-only URL.
    from sqlalchemy.engine import make_url

    settings = get_settings()
    admin_url, runtime_url = map(make_url, (settings.database_admin_url, settings.database_url))
    assert ENABLED
    assert admin_url.host == runtime_url.host == "127.0.0.1"
    assert admin_url.port == runtime_url.port and admin_url.port >= 49152
    assert admin_url.database == runtime_url.database == "voice_authority_synthetic"
    assert runtime_url.username == "sahayak_app" and admin_url.username == "postgres"
    engine = create_async_engine(admin_url, echo=False)
    p = []
    auth = {}
    owners = [uuid4(), uuid4()]
    now = datetime.now(UTC)
    async with engine.begin() as db:
        assert (await db.execute(text("SELECT version_num FROM alembic_version"))).scalar_one() in (
            "0007_voice_session_authority",
            "0008_voice_purpose_approval",
        )
        for owner in owners:
            await db.execute(
                text(
                    "INSERT INTO founders(id,phone_hash,display_name,password_hash,created_at)"
                    " VALUES(:id,:phone,'Synthetic Voice','not-a-password',:now)"
                ),
                {"id": owner, "phone": uuid4().hex, "now": now},
            )
        for owner in (owners[0], owners[0], owners[1]):
            session_id = uuid4()
            cookie, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
            token_hash = hash_session_token(cookie)
            await db.execute(
                text(
                    "INSERT INTO auth_sessions(id,founder_id,session_token_hash,csrf_token_hash,"
                    "permission_epoch,expires_at,created_at) VALUES(:id,:owner,:hash,:csrf,1,:expiry,:now)"
                ),
                {
                    "id": session_id,
                    "owner": owner,
                    "hash": token_hash,
                    "csrf": hash_session_token(csrf),
                    "now": now,
                    "expiry": now + timedelta(minutes=10),
                },
            )
            principal = Principal(owner, session_id, 1, token_hash)
            p.append(principal)
            auth[session_id] = (cookie, csrf)
    grants = {
        item.session_id: Approval(
            adult=True,
            permitted=True,
            scope_id=uuid4(),
            grant_id=uuid4(),
            scope_revision=1,
            policy_version="speech-test-v1",
            expires_at=now + timedelta(minutes=5),
        )
        for item in p
    }

    async def approve(db, principal):
        return grants.get(principal.session_id)

    key = secrets.token_bytes(32)
    worker1 = VoiceAuthority(enabled=True, hmac_key=key, approve=approve)
    worker2 = VoiceAuthority(enabled=True, hmac_key=key, approve=approve)
    try:
        yield worker1, worker2, p, auth, grants, engine
    finally:
        await dispose_engine()
        async with engine.begin() as db:
            await db.execute(text("SELECT set_config('app.allow_admin_purge','on',true)"))
            for owner in owners:
                await db.execute(text("DELETE FROM founders WHERE id=:id"), {"id": owner})
        await engine.dispose()


async def reviewed(a, b, p, locale="en-IN"):
    started = await a.start(p, expected=0, locale=locale, consent=True)
    t = started["turn_token"]
    rev = await b.claim_asr(p, expected=started["revision"], token=t, locale=locale)
    result = await a.complete_asr(p, expected=rev, token=t, locale=locale)
    return result["revision"], t


def stale(errs):
    return sum(isinstance(item, HTTPException) and item.status_code == 409 for item in errs)


@requires_db
@pytest.mark.asyncio
async def test_real_pg_one_use_across_connections_and_restart(sandbox):
    a, b, ps, _, _, engine = sandbox
    p = ps[0]
    pair = await asyncio.gather(
        *[w.start(p, expected=0, locale="te-IN", consent=True) for w in (a, b)],
        return_exceptions=True,
    )
    assert stale(pair) == 1
    grant = next(x for x in pair if isinstance(x, dict))
    t = grant["turn_token"]
    rev = grant["revision"]
    pair = await asyncio.gather(
        *[w.claim_asr(p, expected=rev, token=t, locale="te-IN") for w in (a, b)],
        return_exceptions=True,
    )
    assert stale(pair) == 1
    rev = next(x for x in pair if isinstance(x, int))
    out = await b.complete_asr(p, expected=rev, token=t, locale="te-IN")
    draft = "పది కిలోలు కాదు, ఐదు కిలోలు"
    rev = (await a.confirm(p, expected=out["revision"], token=t, transcript=draft, confirmed=True))[
        "revision"
    ]
    async with engine.begin() as db:
        row = (
            (
                await db.execute(
                    text("SELECT * FROM voice_session_authority WHERE session_id=:id"),
                    {"id": p.session_id},
                )
            )
            .mappings()
            .one()
        )
        assert draft not in str(row) and t not in str(row) and row["text_mac"]
    with pytest.raises(HTTPException):
        await b.consume(p, expected=rev, token=t, transcript=draft + " ")
    assert (await b.status(p)) == {"revision": rev, "state": "confirmed"}
    pair = await asyncio.gather(
        *[w.consume(p, expected=rev, token=t, transcript=draft) for w in (a, b)],
        return_exceptions=True,
    )
    assert stale(pair) == 1
    await dispose_engine()  # Reconnect, no process-local state proves the token.
    assert await a.status(p) == {"revision": rev + 1, "state": "consumed"}
    async with engine.begin() as db:
        row = (
            await db.execute(
                text(
                    "SELECT token_mac,text_mac,scope_id,grant_id FROM voice_session_authority "
                    "WHERE session_id=:id"
                ),
                {"id": p.session_id},
            )
        ).one()
        assert all(x is None for x in row)


@requires_db
@pytest.mark.asyncio
async def test_same_owner_different_login_and_rls(sandbox):
    a, b, ps, _, _, _ = sandbox
    p = ps[0]
    rev, t = await reviewed(a, b, p)
    for other in ps[1:]:
        assert await a.status(other) == {"revision": 0, "state": "idle"}
        with pytest.raises(HTTPException):
            await b.confirm(other, expected=rev, token=t, transcript="Five packs", confirmed=True)
    async with founder_rls_transaction(p.founder_id) as db:
        # Without session-specific context, no rows visible regardless of owner.
        assert (
            await db.execute(text("SELECT count(*) FROM voice_session_authority"))
        ).scalar_one() == 0
        await db.execute(
            text("SELECT set_config('app.current_voice_session_id', :sid, true)"),
            {"sid": str(ps[1].session_id)},
        )
        assert (
            await db.execute(text("SELECT count(*) FROM voice_session_authority"))
        ).scalar_one() == 0
    forged = Principal(ps[1].founder_id, ps[2].session_id, 1, ps[2].session_hash)
    with pytest.raises(HTTPException) as denied:
        await b.status(forged)
    assert denied.value.status_code == 403


@requires_db
@pytest.mark.asyncio
async def test_reload_cancel_and_delayed_asr(sandbox):
    a, b, ps, _, _, _ = sandbox
    p = ps[0]
    begun = await a.start(p, expected=0, locale="hi-IN", consent=True)
    t = begun["turn_token"]
    rev = await a.claim_asr(p, expected=1, token=t, locale="hi-IN")
    # Reload sees revision but never capability/token.
    assert await b.status(p) == {"revision": rev, "state": "asr_claimed"}
    stopped = await b.cancel(p, expected=rev)
    newer = await b.start(p, expected=stopped["revision"], locale="hi-IN", consent=True)
    with pytest.raises(HTTPException):
        await a.complete_asr(p, expected=rev, token=t, locale="hi-IN")
    with pytest.raises(HTTPException):
        await a.cancel(p, expected=rev)
    assert await a.status(p) == {"revision": newer["revision"], "state": "granted"}


@requires_db
@pytest.mark.asyncio
async def test_revoked_approval_login_epoch_and_expiry(sandbox):
    from dataclasses import replace

    a, b, ps, _, grants, engine = sandbox
    p = ps[0]
    rev, t = await reviewed(a, b, p)
    original = grants.pop(p.session_id)
    with pytest.raises(HTTPException):
        await a.confirm(p, expected=rev, token=t, transcript="Five packs", confirmed=True)
    grants[p.session_id] = replace(original, grant_id=uuid4())
    assert await b.status(p) == {"revision": rev + 1, "state": "cancelled"}
    with pytest.raises(HTTPException):
        await b.confirm(p, expected=rev, token=t, transcript="Five packs", confirmed=True)
    for principal, change in (
        (ps[1], "revoked_at=clock_timestamp()"),
        (ps[2], "expires_at=clock_timestamp()-interval '1 second'"),
    ):
        started = await b.start(principal, expected=0, locale="en-IN", consent=True)
        async with engine.begin() as db:
            await db.execute(
                text(f"UPDATE auth_sessions SET {change} WHERE id=:id"),
                {"id": principal.session_id},
            )
        with pytest.raises(HTTPException) as denied:
            await a.claim_asr(
                principal, expected=started["revision"], token=started["turn_token"], locale="en-IN"
            )
        assert denied.value.status_code == 403


@requires_db
@pytest.mark.asyncio
async def test_scope_change_per_turn_consent_and_emergency_stop(sandbox):
    from dataclasses import replace

    a, b, ps, _, grants, _ = sandbox
    p = ps[0]
    with pytest.raises(HTTPException):
        await a.start(p, expected=0, locale="en-IN", consent=False)
    start = await a.start(p, expected=0, locale="en-IN", consent=True)
    current = grants[p.session_id]
    grants[p.session_id] = replace(current, scope_revision=2, grant_id=uuid4())
    with pytest.raises(HTTPException):
        await a.claim_asr(p, expected=start["revision"], token=start["turn_token"], locale="en-IN")
    retired = await b.status(p)
    assert retired == {"revision": start["revision"] + 1, "state": "cancelled"}
    renewed = await b.start(p, expected=retired["revision"], locale="en-IN", consent=True)
    settings = get_settings()
    old = settings.emergency_stop_egress
    try:
        settings.emergency_stop_egress = True
        with pytest.raises(HTTPException) as denied:
            await a.claim_asr(
                p, expected=renewed["revision"], token=renewed["turn_token"], locale="en-IN"
            )
        assert denied.value.status_code == 403
    finally:
        settings.emergency_stop_egress = old
    assert (await b.status(p))["state"] == "cancelled"


@requires_db
@pytest.mark.asyncio
async def test_unmounted_router_real_cookie_csrf_boundaries(sandbox):
    a, b, ps, auth, _, _ = sandbox
    app = create_app()
    app.include_router(create_voice_authority_router(a, origin=ORIGIN), prefix="/v1")
    cookie, csrf = auth[ps[0].session_id]
    headers = {"Origin": ORIGIN, "X-CSRF-Token": csrf, "X-Sahayak-Audience": "adult"}
    start = {
        "expected_revision": 0,
        "locale": "en-IN",
        "purpose": "transcribe_this_recording",
        "confirmed": True,
    }
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url=ORIGIN,
        cookies={"sahayak_session": cookie, "sahayak_csrf": csrf},
    ) as client:
        r = await client.post(
            "/v1/voice-session/start",
            json=start,
            headers={**headers, "Origin": "https://wrong.invalid"},
        )
        assert r.status_code in (401, 403)
        r = await client.post(
            "/v1/voice-session/start",
            json=start,
            headers={**headers, "X-Sahayak-Audience": "child"},
        )
        assert r.status_code == 403
        r = await client.post(
            "/v1/voice-session/start", json=start, headers={**headers, "X-CSRF-Token": "wrong"}
        )
        assert r.status_code in (401, 403)
        for invalid in (
            b'{"expected_revision":0,"locale":"en-IN","purpose":"transcribe_this_recording","confirmed":false,"confirmed":true}',
            b'{"expected_revision":0,"expected_revision":1,"locale":"en-IN","purpose":"transcribe_this_recording","confirmed":true}',
            b'{"expected_revision":NaN}',
            b'{"purpose":"\xff"}',
        ):
            invalid_response = await client.post(
                "/v1/voice-session/start",
                content=invalid,
                headers={**headers, "Content-Type": "application/json"},
            )
            assert invalid_response.status_code == 422
        assert (await b.status(ps[0])) == {"revision": 0, "state": "idle"}
        r = await client.post("/v1/voice-session/start", json=start, headers=headers)
        assert r.status_code == 200 and r.headers["Cache-Control"] == "private, no-store"
        grant = r.json()
        rev = await b.claim_asr(
            ps[0], expected=grant["revision"], token=grant["turn_token"], locale="en-IN"
        )
        confirm = {
            "expected_revision": rev,
            "turn_token": grant["turn_token"],
            "transcript": "Five packets",
            "confirmed": True,
        }
        r = await client.post("/v1/voice-session/confirm", json=confirm, headers=headers)
        assert r.status_code == 409  # No reasoning/confirmation from ASR pending.
        review = await b.complete_asr(
            ps[0], expected=rev, token=grant["turn_token"], locale="en-IN"
        )
        confirm["expected_revision"] = review["revision"]
        import json

        ambiguous = json.dumps(confirm)[:-1] + ', "transcript": "Sixty packets"}'
        r = await client.post(
            "/v1/voice-session/confirm",
            content=ambiguous,
            headers={**headers, "Content-Type": "application/json"},
        )
        assert r.status_code == 422 and "Sixty packets" not in r.text
        assert await b.status(ps[0]) == {"revision": review["revision"], "state": "review"}
        r = await client.post("/v1/voice-session/confirm", json=confirm, headers=headers)
        assert r.status_code == 200 and "transcript" not in r.json()
        r = await client.post("/v1/voice-session/status", json={}, headers=headers)
        assert set(r.json()) == {"revision", "state"}
        r = await client.post(
            "/v1/voice-session/confirm",
            headers=headers,
            json={
                **confirm,
                "transcript": "synthetic private marker" * 1000,
            },
        )
        assert r.status_code == 413 and "synthetic private marker" not in r.text


@requires_db
@pytest.mark.asyncio
async def test_mock_wire_revoked_before_dispatch_and_cancelled_before_delivery(sandbox):
    import io
    import wave

    from httpx import MockTransport, Response

    from app.services.gateways import sarvam_speech as wire

    a, b, ps, _, grants, _ = sandbox
    p = ps[0]
    clip = io.BytesIO()
    with wave.open(clip, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(16000)
        wav.writeframes(b"\x00\x00" * 1600)
    raw = clip.getvalue()
    calls = []
    granted = await a.start(p, expected=0, locale="en-IN", consent=True)
    token = granted["turn_token"]
    original = grants.pop(p.session_id)
    claimed = None

    async def claim():
        nonlocal claimed
        claimed = await b.claim_asr(p, expected=granted["revision"], token=token, locale="en-IN")

    async def mock_provider(request):
        calls.append(request.url.path)
        await a.cancel(p, expected=claimed)
        return Response(200, json={"transcript": "Five packs", "language_code": "en-IN"})

    async with AsyncClient(transport=MockTransport(mock_provider)) as client:
        with pytest.raises(HTTPException):
            await wire.transcribe(client, "mock-only", raw, "en-IN", "audio/wav", before_send=claim)
        assert calls == []
        grants[p.session_id] = original
        current = await a.status(p)
        granted = await a.start(p, expected=current["revision"], locale="en-IN", consent=True)
        token = granted["turn_token"]
        value, locale, _ = await wire.transcribe(
            client, "mock-only", raw, "en-IN", "audio/wav", before_send=claim
        )
        assert value == "Five packs" and calls == ["/speech-to-text"]
        with pytest.raises(HTTPException):
            await b.complete_asr(p, expected=claimed, token=token, locale=locale)
        # No draft is "delivered" by authority and no confirmation can be claimed.
        assert (await b.status(p))["state"] == "cancelled"


@requires_db
@pytest.mark.asyncio
async def test_epoch_lease_expiry_and_adult_gate(sandbox):
    from dataclasses import replace

    a, b, ps, _, grants, engine = sandbox
    p = ps[0]
    admitted = grants[p.session_id]
    grants[p.session_id] = replace(admitted, adult=False)
    with pytest.raises(HTTPException) as denied:
        await a.start(p, expected=0, locale="en-IN", consent=True)
    assert denied.value.status_code == 403
    grants[p.session_id] = admitted
    start = await a.start(p, expected=0, locale="en-IN", consent=True)
    async with engine.begin() as db:
        await db.execute(
            text(
                "UPDATE voice_session_authority SET expires_at=clock_timestamp()-interval '1 second' "
                "WHERE session_id=:id"
            ),
            {"id": p.session_id},
        )
    with pytest.raises(HTTPException):
        await b.claim_asr(p, expected=start["revision"], token=start["turn_token"], locale="en-IN")
    retired = await b.status(p)
    assert retired == {"revision": start["revision"] + 1, "state": "cancelled"}
    newer = await b.start(p, expected=retired["revision"], locale="en-IN", consent=True)
    async with engine.begin() as db:
        await db.execute(
            text("UPDATE founders SET permission_epoch=2 WHERE id=:id"), {"id": p.founder_id}
        )
    with pytest.raises(HTTPException) as denied:
        await a.claim_asr(p, expected=newer["revision"], token=newer["turn_token"], locale="en-IN")
    assert denied.value.status_code == 403
