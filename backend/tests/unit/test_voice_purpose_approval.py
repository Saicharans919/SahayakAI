"""Persistent voice purpose approval proof, synthetic isolated PostgreSQL only."""

import asyncio
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from app.core.database import founder_rls_transaction
from app.main import create_app
from app.services.gateways.voice_purpose_approval import (
    ApprovalDenied,
    VerifiedAdultEvidence,
    issue_verified_approval,
    persisted_voice_authority,
    revoke_verified_approval,
)
from tests.unit.test_voice_session_authority import ORIGIN, requires_db, sandbox  # noqa: F401


async def consent(p, auth, action):
    cookie, csrf = auth[p.session_id]
    async with AsyncClient(
        transport=ASGITransport(app=create_app()),
        base_url=ORIGIN,
        cookies={"sahayak_session": cookie, "sahayak_csrf": csrf},
    ) as client:
        response = await client.post(
            "/v1/consents",
            headers={
                "Origin": ORIGIN,
                "X-CSRF-Token": csrf,
                "X-Sahayak-Audience": "adult",
            },
            json={
                "purpose": "voice_transcription",
                "policy_version": "speech-v1",
                "action": action,
            },
        )
        assert response.status_code == 201, response.status_code
        return UUID(response.json()["id"])


def proof(p):
    # Synthetic test evidence ONLY. No real identity proof workflow exists.
    return VerifiedAdultEvidence(p.founder_id, uuid4(), datetime.now(UTC) + timedelta(minutes=10))


async def issue(engine, p, consent_id, expected=0, venture=None):
    async with engine.begin() as db:
        return await issue_verified_approval(
            db,
            p,
            evidence=proof(p),
            consent_id=consent_id,
            venture_id=venture,
            expected_generation=expected,
        )


@pytest.fixture
async def persisted(sandbox):  # noqa: F811
    _, _, ps, auth, _, engine = sandbox
    async with engine.begin() as db:
        assert (await db.execute(text("SELECT version_num FROM alembic_version"))).scalar_one() == (
            "0008_voice_purpose_approval"
        )
    key = secrets.token_bytes(32)
    return (
        persisted_voice_authority(enabled=True, hmac_key=key),
        persisted_voice_authority(enabled=True, hmac_key=key),
        ps,
        auth,
        engine,
    )


@requires_db
@pytest.mark.asyncio
async def test_runtime_never_self_verifies_and_read_only(persisted):
    a, _, ps, auth, engine = persisted
    p = ps[0]
    cid = await consent(p, auth, "grant")
    with pytest.raises(HTTPException) as denied:
        await a.start(p, expected=0, locale="en-IN", consent=True)
    assert denied.value.status_code == 403
    async with founder_rls_transaction(p.founder_id) as db:
        with pytest.raises(ApprovalDenied):
            await issue_verified_approval(
                db, p, evidence=proof(p), consent_id=cid, venture_id=None, expected_generation=0
            )
        assert (
            await db.execute(
                text(
                    "SELECT has_table_privilege(current_user,'public.voice_purpose_approvals','SELECT'),"
                    "has_table_privilege(current_user,'public.voice_purpose_approvals','INSERT'),"
                    "has_table_privilege(current_user,'public.voice_purpose_approvals','UPDATE')"
                )
            )
        ).one() == (True, False, False)
    async with engine.begin() as db:
        with pytest.raises(ApprovalDenied):
            await issue_verified_approval(
                db, p, evidence=proof(ps[2]), consent_id=cid, venture_id=None, expected_generation=0
            )
    assert await issue(engine, p, cid) == 1
    start = await a.start(p, expected=0, locale="te-IN", consent=True)
    assert start["state"] == "granted"
    # Same owner different login lacks its own server approval.
    with pytest.raises(HTTPException):
        await a.start(ps[1], expected=0, locale="te-IN", consent=True)


@requires_db
@pytest.mark.asyncio
async def test_real_generic_withdraw_regrant_older_authority_never_revives(persisted):
    a, b, ps, auth, engine = persisted
    p = ps[0]
    cid = await consent(p, auth, "grant")
    await issue(engine, p, cid)
    old = await a.start(p, expected=0, locale="hi-IN", consent=True)
    asr = await b.claim_asr(p, expected=old["revision"], token=old["turn_token"], locale="hi-IN")
    # Second login's generic consent withdrawal is founder-wide and durable.
    await consent(ps[1], auth, "withdraw")
    newer_consent = await consent(ps[1], auth, "grant")
    # A regrant alone cannot revive the old operator attestation.
    with pytest.raises(HTTPException) as denied:
        await a.complete_asr(p, expected=asr, token=old["turn_token"], locale="hi-IN")
    assert denied.value.status_code == 403
    current = await b.status(p)
    assert current["state"] == "cancelled"
    with pytest.raises(ApprovalDenied):
        await issue(engine, p, cid, expected=1)
    assert await issue(engine, p, newer_consent, expected=1) == 2
    fresh = await a.start(p, expected=current["revision"], locale="hi-IN", consent=True)
    assert fresh["turn_token"] != old["turn_token"]
    with pytest.raises(HTTPException):
        await b.claim_asr(p, expected=fresh["revision"], token=old["turn_token"], locale="hi-IN")
    # Other owner authorized independently; no cross-founder withdrawal.
    other = ps[2]
    other_id = await consent(other, auth, "grant")
    await issue(engine, other, other_id)
    assert (await b.start(other, expected=0, locale="en-IN", consent=True))["state"] == "granted"


@requires_db
@pytest.mark.asyncio
async def test_withdrawal_lock_serializes_then_old_dispatch_fails(persisted):
    a, b, ps, auth, engine = persisted
    p = ps[0]
    cid = await consent(p, auth, "grant")
    await issue(engine, p, cid)
    old = await a.start(p, expected=0, locale="en-IN", consent=True)
    # Simulate the exact generic consent writer transaction holding founder
    # exclusive lock before commit. A second worker cannot dispatch stale grant.
    async with engine.begin() as db:
        await db.execute(
            text("SELECT id FROM founders WHERE id=:owner FOR UPDATE"), {"owner": p.founder_id}
        )
        now = (await db.execute(text("SELECT clock_timestamp()"))).scalar_one()
        await db.execute(
            text(
                "INSERT INTO consents(id,founder_id,purpose,policy_version,status,"
                "granted_at,withdrawn_at,created_at) VALUES(:id,:owner,'voice_transcription',"
                "'speech-v1','withdrawn',:now,:now,:now)"
            ),
            {"id": uuid4(), "owner": p.founder_id, "now": now},
        )
        task = asyncio.create_task(
            b.claim_asr(p, expected=old["revision"], token=old["turn_token"], locale="en-IN")
        )
        await asyncio.sleep(0.05)
        assert not task.done()
    with pytest.raises(HTTPException) as denied:
        await task
    assert denied.value.status_code == 403
    assert (await a.status(p))["state"] == "cancelled"


@requires_db
@pytest.mark.asyncio
async def test_operator_revoke_requires_new_consent_and_generation(persisted):
    a, b, ps, auth, engine = persisted
    p = ps[0]
    cid = await consent(p, auth, "grant")
    await issue(engine, p, cid)
    first = await a.start(p, expected=0, locale="en-IN", consent=True)
    async with engine.begin() as db:
        await revoke_verified_approval(db, p, expected_generation=1)
    with pytest.raises(ApprovalDenied):
        await issue(engine, p, cid, expected=1)
    new_id = await consent(p, auth, "grant")
    assert await issue(engine, p, new_id, expected=1) == 2
    # Old grant remains stale even when revoke and regrant weren't observed.
    with pytest.raises(HTTPException):
        await b.claim_asr(p, expected=first["revision"], token=first["turn_token"], locale="en-IN")
    current = await a.status(p)
    assert current["state"] == "cancelled"
    async with engine.begin() as db:
        with pytest.raises(ApprovalDenied):
            await revoke_verified_approval(db, p, expected_generation=1)
    assert (await a.start(p, expected=current["revision"], locale="en-IN", consent=True))[
        "state"
    ] == "granted"


@requires_db
@pytest.mark.asyncio
async def test_case_scope_owner_and_revision_check(persisted):
    a, b, ps, auth, engine = persisted
    p = ps[0]
    cid = await consent(p, auth, "grant")
    ventures = [uuid4(), uuid4()]
    async with engine.begin() as db:
        for owner, venture in zip((p.founder_id, ps[2].founder_id), ventures, strict=True):
            await db.execute(
                text(
                    "INSERT INTO venture_cases(id,founder_id,venture_id,label,entry_mode,"
                    "business_category,status,case_revision,created_at,updated_at,confirmed_facts_json,"
                    "withdrawn_dependencies_json) VALUES (:id,:owner,:venture,'Synthetic','challenge_idea',"
                    "'custom','active',1,clock_timestamp(),clock_timestamp(),'{}'::jsonb,'[]'::jsonb)"
                ),
                {"id": uuid4(), "owner": owner, "venture": venture},
            )
    with pytest.raises(ApprovalDenied):
        await issue(engine, p, cid, venture=ventures[1])
    await issue(engine, p, cid, venture=ventures[0])
    # Inspect exact synthetic scope and RLS through the runtime role.
    from app.services.gateways.voice_purpose_approval import _case, read_persisted_approval

    async with founder_rls_transaction(p.founder_id) as db:
        await db.execute(
            text("SELECT set_config('app.current_voice_session_id',:sid,true)"),
            {"sid": str(p.session_id)},
        )
        visible = await _case(db, p.founder_id, ventures[0])
        assert (
            visible is not None and visible["case_revision"] == 1 and visible["status"] == "active"
        )
        projected = await read_persisted_approval(db, p)
        assert projected is not None and projected.scope_id == ventures[0]
        assert projected.valid(datetime.now(UTC))
    start = await a.start(p, expected=0, locale="te-IN", consent=True)
    async with engine.begin() as db:
        await db.execute(
            text(
                "UPDATE venture_cases SET case_revision=case_revision+1 "
                "WHERE founder_id=:owner AND venture_id=:venture"
            ),
            {"owner": p.founder_id, "venture": ventures[0]},
        )
    with pytest.raises(HTTPException):
        await b.claim_asr(p, expected=start["revision"], token=start["turn_token"], locale="te-IN")
    assert (await a.status(p))["state"] == "cancelled"


@requires_db
@pytest.mark.asyncio
async def test_legacy_timestamp_tie_fails_closed(persisted):
    a, _, ps, auth, engine = persisted
    p = ps[0]
    cid = await consent(p, auth, "grant")
    await issue(engine, p, cid)
    async with engine.begin() as db:
        await db.execute(
            text(
                "INSERT INTO consents(id,founder_id,purpose,policy_version,status,"
                "granted_at,withdrawn_at,created_at) SELECT :id,founder_id,purpose,policy_version,"
                "'withdrawn',granted_at,granted_at,created_at FROM consents WHERE id=:old"
            ),
            {"id": uuid4(), "old": cid},
        )
    with pytest.raises(HTTPException) as denied:
        await a.start(p, expected=0, locale="en-IN", consent=True)
    assert denied.value.status_code == 403


@requires_db
@pytest.mark.asyncio
async def test_approval_deleted_and_recreated_never_reuses_grant_identity(persisted):
    a, b, ps, auth, engine = persisted
    p = ps[0]
    cid = await consent(p, auth, "grant")
    assert await issue(engine, p, cid) == 1
    first = await a.start(p, expected=0, locale="en-IN", consent=True)
    async with engine.begin() as db:
        await db.execute(
            text("DELETE FROM voice_purpose_approvals WHERE session_id=:sid"), {"sid": p.session_id}
        )
    # A re-created operator record may begin at generation 1 again; its random
    # grant identity MUST differ from the previous record.
    assert await issue(engine, p, cid) == 1
    with pytest.raises(HTTPException):
        await b.claim_asr(p, expected=first["revision"], token=first["turn_token"], locale="en-IN")
    assert (await a.status(p))["state"] == "cancelled"
