"""Offline real PostgreSQL/cookie ASGI fixture integration, no provider egress."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import json
import os
import wave
from datetime import UTC, datetime, timedelta
from urllib.parse import urlparse
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import insert, select, text, update
from sqlalchemy.ext.asyncio import create_async_engine

from app.api.v1.founder_planner import get_planner_gateway
from app.core.config import get_settings
from app.core.database import dispose_engine
from app.core.security import hash_phone, hash_secret
from app.main import create_app
from app.models.founder import AuthSession, Consent, Founder
from app.schemas.founder_planner import PlannerCaseRef
from app.services.cofounder.planner.gateway import PlannerGatewayResult
from app.services.cofounder.planner.store import planner_session_store, synthetic_test_session_store
from app.services.gateways.google_speech import ASR_MODEL, INTERACTIONS_URL, TTS_MODEL
from tests.fixtures.private_planner_voice import (
    CLIP_ID,
    OPENING,
    PREFIX,
    ActualSpeechProcessPermit,
    ApprovedClip,
    FixtureHold,
    PrivateRunGate,
    PrivateSpeechGrant,
    PrivateVoiceFixture,
    mount_private_voice_fixture,
)

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_PRIVATE_VOICE_DB_TESTS") != "1",
    reason="Explicit isolated private voice disposable PG required; no production DB tests",
)
ORIGIN = "http://127.0.0.1:38470"
PLANNER = "/v1/cofounder/planner"
KEY = "offline-test-key-not-a-provider-credential"
FOLLOWUP = "Main din mein 6 ghante de sakta hoon, wholesale price abhi confirm nahi hai."


def digest(v: bytes) -> str:
    return hashlib.sha256(v).hexdigest()


def pcm(rate=24000, ms=120):
    # Deliberate offline non-speech fixture, never presented as actual recording.
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(b"\x01\x20" * (rate * ms // 1000))
    return out.getvalue()


def envelope(model, part):
    return {
        "model": model,
        "status": "completed",
        "steps": [{"type": "model_output", "content": [part]}],
        "usage": {
            "total_input_tokens": 9,
            "total_output_tokens": 5,
            "total_tokens": 14,
            "total_tool_use_tokens": 0,
            "total_thought_tokens": 0,
        },
    }


class PlannerMock:
    def __init__(self):
        self.calls = 0

    async def generate_plan_turn(
        self, *, system_prompt, user_payload, response_schema, check_authorized
    ):
        check = check_authorized()
        if check is not None:
            await check
        self.calls += 1
        if self.calls == 1:
            q = {"id": "q-place", "text": "क्या दुकान के लिए जगह तय हुई है?", "target_field": "premises"}
            reply = "पहले जगह की पुष्टि करें। अभी खर्च न करें।"
        else:
            q = {
                "id": "q-buyers",
                "text": "कौन से ग्राहक आपसे सामान ले सकते हैं?",
                "target_field": "potential_customers",
            }
            reply = "पहले संभावित ग्राहकों से बात करें।"
        return PlannerGatewayResult(
            raw_payload={
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": reply,
                "interaction_kind": "question",
                "question": q,
                "unknowns": ["स्थानीय माँग की पुष्टि बाकी है।"],
                "fact_updates": [],
            },
            requested_model="gemini-3.5-flash-lite",
            actual_model_id="mock-speech-planner",
            finish_reason="STOP",
            execution_mode="mock_injected",
            attempts=1,
            input_tokens=30,
            output_tokens=60,
            latency_ms=1,
        )


class VoiceMock:
    def __init__(self):
        self.models = []
        self.block_model = None
        self.entered = asyncio.Event()
        self.release = asyncio.Event()
        self.expected_reply = None
        self.asr_part = None
        self.hold_status = None

    async def __call__(self, request: httpx.Request):
        assert str(request.url) == INTERACTIONS_URL and request.method == "POST"
        assert request.headers.get("x-goog-api-key") == KEY
        body = json.loads(request.content)
        model = body["model"]
        self.models.append(model)
        assert body["store"] is False
        if self.hold_status is not None:
            return httpx.Response(self.hold_status, json={"error": {"status": "synthetic_hold"}})
        if self.block_model == model:
            self.entered.set()
            await self.release.wait()
        if model == ASR_MODEL:
            assert body["input"][0]["mime_type"] == "audio/wav"
            assert base64.b64decode(body["input"][0]["data"]) == pcm(16000)
            part = self.asr_part or {"type": "text", "text": OPENING}
        else:
            assert model == TTS_MODEL
            assert body["input"][0]["content"][0]["text"] == self.expected_reply
            part = {
                "type": "audio",
                "mime_type": "audio/wav",
                "data": base64.b64encode(pcm()).decode("ascii"),
            }
        return httpx.Response(200, json=envelope(model, part))


class Context:
    def __init__(self, client, fixture, voice, planner, owner, session_id, csrf, run, engine):
        self.client = client
        self.fixture = fixture
        self.voice = voice
        self.planner = planner
        self.owner = owner
        self.session_id = session_id
        self.csrf = csrf
        self.run = run
        self.engine = engine
        self.headers = {
            "X-Sahayak-Audience": "adult",
            "X-CSRF-Token": csrf,
            "X-Sahayak-Synthetic-Session-Id": run,
            "Origin": ORIGIN,
        }
        self.current = None

    def scope(self):
        return {
            "owner_id": str(self.owner),
            "session_generation": 1,
            "approval_epoch": 1,
            "locale": "hi",
            "case_ref": None if self.current is None else self.current["case_ref"],
            "turn_id": None if self.current is None else self.current["turn_id"],
            "question_id": None
            if self.current is None or self.current["interaction"]["kind"] != "question"
            else self.current["interaction"]["id"],
        }

    def grant(self, purposes=frozenset({"transcribe_clip", "speak_checked_reply"})):
        state = synthetic_test_session_store.get(self.owner, self.session_id, 1)
        assert state is not None
        self.fixture.install_grant(
            PrivateSpeechGrant(
                self.owner,
                self.session_id,
                1,
                self.run,
                state.expires_at,
                purposes,
                self.fixture.clip.sha256,
            )
        )

    async def stt(self, **kwargs):
        body = {
            "scope": self.scope(),
            "clip_id": CLIP_ID,
            "purpose": "recognize_synthetic_clip",
            "consent": True,
        }
        body.update(kwargs.pop("patch", {}))
        return await self.client.post(
            PREFIX + "/transcribe", json=body, headers=kwargs.pop("headers", self.headers)
        )

    async def listen(self, **kwargs):
        body = {
            "scope": self.scope(),
            "text": self.current["reply"],
            "purpose": "listen_checked_reply",
            "consent": True,
        }
        body.update(kwargs.pop("patch", {}))
        return await self.client.post(
            PREFIX + "/listen", json=body, headers=kwargs.pop("headers", self.headers)
        )

    async def revoke(self):
        return await self.client.post(
            PREFIX + "/revoke",
            headers=self.headers,
            json={"scope": self.scope(), "purpose": "revoke_voice", "confirmed": True},
        )

    async def start(self, action=None, save=True):
        if action is None:
            action = {"kind": "start", "text": OPENING}
        r = await self.client.post(
            PLANNER + "/turn",
            headers=self.headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "hi",
                "case_ref": self.scope()["case_ref"],
                "action": action,
            },
        )
        if save and r.status_code == 200:
            self.current = r.json()
        return r

    async def approve_reply(self):
        assert self.current is not None
        # Canonical readback must agree; in actual fixture trusted browser witness
        # additionally checks the displayed/admitted view before calling this.
        detail = await self.client.get(
            PLANNER + "/cases/" + self.current["case_ref"]["case_id"], headers=self.headers
        )
        status = await self.client.get(
            PLANNER + "/synthetic-session-status",
            headers=self.headers,
            params={"case_id": self.current["case_ref"]["case_id"]},
        )
        assert detail.status_code == status.status_code == 200
        assert (
            detail.json()["latest_turn"] == self.current
            and status.json()["case_ref"] == self.current["case_ref"]
        )
        self.voice.expected_reply = self.current["reply"]
        self.fixture.approve_checked_reply(
            PlannerCaseRef.model_validate(self.current["case_ref"]),
            self.current["turn_id"],
            digest(self.current["reply"].encode()),
        )

    async def native_attempts(self):
        async with self.engine.connect() as c:
            return int(
                (
                    await c.execute(
                        text(
                            "SELECT count(*) FROM audit_events WHERE founder_id=:owner AND event_type='founder_planner_provider_attempt'"
                        ),
                        {"owner": self.owner},
                    )
                ).scalar_one()
            )


@pytest.fixture
async def ctx(monkeypatch, tmp_path):
    for k, v in {
        "APP_ENV": "test",
        "REQUIRE_COOKIE_SESSION_AUTH": "true",
        "REQUIRE_EXPLICIT_AUDIENCE_GATE": "true",
        "EMERGENCY_STOP_WRITES": "true",
        "EMERGENCY_STOP_EGRESS": "false",
        "FOUNDER_PLANNER_ENABLED": "true",
        "FOUNDER_PLANNER_LIVE_MODEL_ENABLED": "false",
        "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA": "false",
        "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE": "3",
        "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR": "3",
        "CORS_ORIGINS": ORIGIN,
        "REVOCATION_BARRIER_REQUIRED": "false",
        "REVOCATION_BARRIER_PATH": "",
        "GEMINI_API_KEY": "",
        "OPENAI_API_KEY": "",
        "SARVAM_API_KEY": "",
    }.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()
    cfg = get_settings()
    for url in (cfg.database_admin_url, cfg.database_url):
        u = urlparse(url)
        assert (
            u.hostname == "127.0.0.1"
            and u.port == 59245
            and u.path == "/sahayak_private_voice_fixture_synthetic"
        )
    engine = create_async_engine(cfg.database_admin_url)
    owner = uuid4()
    phone = f"000{owner.int % 10_000_000:07d}"
    password = "synthetic-fixture-password-123"
    now = datetime.now(UTC)
    async with engine.begin() as c:
        assert (
            await c.execute(text("SELECT current_database()"))
        ).scalar_one() == "sahayak_private_voice_fixture_synthetic"
        assert (
            await c.execute(text("SELECT version_num FROM alembic_version"))
        ).scalar_one() == "0006_written_quotes_and_barriers"
        await c.execute(
            insert(Founder).values(
                id=owner,
                phone_hash=hash_phone(phone),
                display_name="Offline Synthetic Owner",
                preferred_language="hi",
                password_hash=hash_secret(password),
                pin_failed_attempts=0,
                inactivity_timeout_sec=300,
                practice_mode_enabled=False,
                permission_epoch=1,
                created_at=now,
            )
        )
        for purpose in ("adult_audience_attested", "founder_planner_egress"):
            await c.execute(
                insert(Consent).values(
                    id=uuid4(),
                    founder_id=owner,
                    purpose=purpose,
                    policy_version="private-synthetic-only-v1",
                    status="granted",
                    granted_at=now,
                    created_at=now,
                )
            )
    planner_session_store.clear()
    synthetic_test_session_store.clear()
    voice = VoiceMock()
    planner = PlannerMock()
    clip = pcm(16000)
    fixture = PrivateVoiceFixture(
        origin=ORIGIN,
        clip=ApprovedClip(clip, digest(clip), OPENING, "offline_mock_pcm"),
        journal_dir=tmp_path,
        gate=PrivateRunGate(),
        key=KEY,
        mock_transport=httpx.MockTransport(voice),
    )
    app = create_app()
    assert not any(getattr(r, "path", "").startswith(PREFIX) for r in app.routes)
    app.dependency_overrides[get_planner_gateway] = lambda: planner
    mount_private_voice_fixture(app, fixture)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("127.0.0.1", 38501)),
        base_url=ORIGIN,
        timeout=15,
    ) as client:
        login = await client.post("/v1/auth/login", json={"phone": phone, "password": password})
        assert login.status_code == 200
        csrf = login.json()["csrf_token"]
        assert csrf and client.cookies.get("sahayak_csrf") == csrf
        async with engine.connect() as c:
            sid = (
                await c.execute(select(AuthSession.id).where(AuthSession.founder_id == owner))
            ).scalar_one()
        opened = await client.post(
            PLANNER + "/synthetic-session",
            headers={"X-Sahayak-Audience": "adult", "X-CSRF-Token": csrf, "Origin": ORIGIN},
            json={"scenario_id": "kirana_hi_hinglish", "ttl_seconds": 900, "max_attempts": 3},
        )
        assert opened.status_code == 201
        run = opened.json()["synthetic_session"]["synthetic_session_id"]
        try:
            context = Context(
                client, fixture, voice, planner, owner, f"cookie:{sid}", csrf, run, engine
            )
            context.phone = phone
            context.password = password
            yield context
        finally:
            voice.release.set()
            await dispose_engine()
            planner_session_store.clear()
            synthetic_test_session_store.clear()
            await engine.dispose()
            get_settings.cache_clear()


@pytest.mark.asyncio
async def test_private_voice_explicit_review_then_planner_and_exact_reply_cap1(ctx):
    ctx.grant()
    assert (await ctx.stt(patch={"clip_id": "arbitrary"})).status_code == 422
    assert (await ctx.stt(patch={"consent": False})).status_code == 422
    assert (await ctx.stt(patch={"scope": {**ctx.scope(), "approval_epoch": 2}})).status_code == 403
    assert not ctx.voice.models
    r = await ctx.stt()
    assert r.status_code == 200
    b = r.json()
    assert (
        b["transcript"] == OPENING
        and b["confidence"] is None
        and b["requires_readback_confirmation"] is True
    )
    assert (
        b["execution_mode"] == "synthetic_mock"
        and b["model"] == ASR_MODEL
        and b["locale_hint"] == "hi-IN"
    )
    assert b["scope"] == ctx.scope() and b["synthetic_session_id"] == ctx.run
    assert ctx.planner.calls == 0 and await ctx.native_attempts() == 0
    assert (await ctx.stt()).status_code == 429 and ctx.voice.models == [ASR_MODEL]
    assert (await ctx.start()).status_code == 200
    assert ctx.planner.calls == 1 and await ctx.native_attempts() == 1
    assert (await ctx.listen()).status_code == 403 and ctx.voice.models == [ASR_MODEL]
    await ctx.approve_reply()
    assert (await ctx.listen(patch={"text": "arbitrary unchecked text"})).status_code == 403
    v = await ctx.listen()
    assert v.status_code == 200
    b = v.json()
    assert (
        b["text"] == ctx.current["reply"] and b["scope"] == ctx.scope() and b["model"] == TTS_MODEL
    )
    assert (
        b["execution_mode"] == "synthetic_mock"
        and b["sample_rate_hz"] == 24000
        and b["mime_type"] == "audio/wav"
    )
    assert b["duration_ms"] == 120 and base64.b64decode(b["audio_base64"]) == pcm()
    assert (await ctx.listen()).status_code == 429
    assert ctx.voice.models == [ASR_MODEL, TTS_MODEL]
    reservations = sorted(ctx.fixture.journal_dir.glob("*.reserve"))
    assert len(reservations) == 2
    assert all(
        KEY not in x.read_text()
        and OPENING not in x.read_text()
        and ctx.current["reply"] not in x.read_text()
        for x in reservations
    )
    closed = await ctx.revoke()
    assert closed.status_code == 200 and closed.json()["status"] == "revoked"
    assert (await ctx.listen()).status_code in (403, 409, 429)
    # Speech retirement does not revoke typed planner authority.
    answer = {"kind": "answer", "question_id": ctx.current["interaction"]["id"], "text": FOLLOWUP}
    assert (await ctx.start(answer)).status_code == 200
    assert ctx.voice.models == [ASR_MODEL, TTS_MODEL] and await ctx.native_attempts() == 2
    async with ctx.engine.connect() as c:
        for table in (
            "venture_cases",
            "venture_case_revisions",
            "financial_scenarios",
            "orders",
            "transactions",
            "venture_written_quotes",
        ):
            assert (await c.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one() == 0


@pytest.mark.asyncio
async def test_private_voice_denies_ungranted_wrong_owner_csrf_duplicate_and_upload(ctx):
    assert (await ctx.stt()).status_code == 403
    ctx.grant()
    invalid = {**ctx.headers, "X-CSRF-Token": "wrong"}
    assert (await ctx.stt(headers=invalid)).status_code == 403
    invalid = {**ctx.headers, "X-Sahayak-Audience": "child"}
    assert (await ctx.stt(headers=invalid)).status_code == 403
    wrong = {**ctx.scope(), "owner_id": str(uuid4())}
    assert (await ctx.stt(patch={"scope": wrong})).status_code == 403
    assert (await ctx.stt(patch={"audio_base64": "AAAA"})).status_code == 422
    bad = json.dumps(
        {
            "scope": ctx.scope(),
            "clip_id": CLIP_ID,
            "purpose": "recognize_synthetic_clip",
            "consent": True,
        }
    )
    bad = bad[:-1] + ',"consent":false}'
    r = await ctx.client.post(
        PREFIX + "/transcribe",
        headers={**ctx.headers, "Content-Type": "application/json"},
        content=bad,
    )
    assert r.status_code == 422
    assert not ctx.voice.models and await ctx.native_attempts() == 0
    assert not list(ctx.fixture.journal_dir.glob("*.reserve"))


@pytest.mark.asyncio
async def test_private_voice_inflight_revoke_holds_output_and_blocks_parallel_planner(ctx):
    ctx.grant()
    ctx.voice.block_model = ASR_MODEL
    task = asyncio.create_task(ctx.stt())
    try:
        await asyncio.wait_for(ctx.voice.entered.wait(), 5)
        assert ctx.fixture.gate.active_purpose == "transcribe_clip"
        assert (await ctx.start(save=False)).status_code == 409
        assert ctx.planner.calls == 0 and await ctx.native_attempts() == 0
        r = await ctx.revoke()
        assert r.status_code == 200 and r.json()["status"] == "revoked"
    finally:
        ctx.voice.release.set()
    held = await task
    assert ctx.fixture.gate.active_purpose is None
    assert held.status_code in (403, 409, 422) and "transcript" not in held.json()
    assert (
        ctx.voice.models == [ASR_MODEL]
        and len(list(ctx.fixture.journal_dir.glob("*.reserve"))) == 1
    )
    assert (await ctx.stt()).status_code in (403, 409, 429)
    assert (await ctx.start()).status_code == 200
    assert await ctx.native_attempts() == 1


@pytest.mark.asyncio
async def test_private_voice_tts_inflight_session_revocation_discards_audio(ctx):
    ctx.grant()
    assert (await ctx.start()).status_code == 200
    await ctx.approve_reply()
    ctx.voice.block_model = TTS_MODEL
    task = asyncio.create_task(ctx.listen())
    try:
        await asyncio.wait_for(ctx.voice.entered.wait(), 5)
        async with ctx.engine.begin() as c:
            await c.execute(
                update(AuthSession)
                .where(AuthSession.founder_id == ctx.owner)
                .values(revoked_at=datetime.now(UTC))
            )
    finally:
        ctx.voice.release.set()
    held = await task
    assert held.status_code in (401, 403, 409, 422) and "audio_base64" not in held.json()
    assert (
        ctx.voice.models == [TTS_MODEL]
        and len(list(ctx.fixture.journal_dir.glob("*.reserve"))) == 1
    )


@pytest.mark.asyncio
async def test_private_voice_old_reply_and_scope_not_reused_after_planner_revision(ctx):
    ctx.grant()
    assert (await ctx.start()).status_code == 200
    await ctx.approve_reply()
    prior_scope = ctx.scope()
    prior_reply = ctx.current["reply"]
    action = {"kind": "answer", "question_id": ctx.current["interaction"]["id"], "text": FOLLOWUP}
    assert (await ctx.start(action)).status_code == 200
    assert (await ctx.listen(patch={"scope": prior_scope, "text": prior_reply})).status_code in (
        403,
        409,
    )
    assert (await ctx.listen()).status_code in (403, 409)
    assert not ctx.voice.models and await ctx.native_attempts() == 2
    assert (await ctx.revoke()).status_code == 200


@pytest.mark.asyncio
async def test_private_voice_purpose_grant_does_not_authorize_other_speech(ctx):
    ctx.grant(frozenset({"transcribe_clip"}))
    assert (await ctx.stt()).status_code == 200
    assert (await ctx.start()).status_code == 200
    await ctx.approve_reply()
    assert (await ctx.listen()).status_code == 403
    assert ctx.voice.models == [ASR_MODEL]
    assert len(list(ctx.fixture.journal_dir.glob("*.reserve"))) == 1
    assert (await ctx.revoke()).status_code == 200


@pytest.mark.asyncio
async def test_private_voice_same_owner_new_authenticated_cookie_cannot_use_old_grant(ctx):
    ctx.grant()
    ctx.client.cookies.clear()
    login = await ctx.client.post(
        "/v1/auth/login", json={"phone": ctx.phone, "password": ctx.password}
    )
    assert login.status_code == 200
    new_csrf = login.json()["csrf_token"]
    assert new_csrf != ctx.csrf
    answer = await ctx.stt(headers={**ctx.headers, "X-CSRF-Token": new_csrf})
    assert answer.status_code == 403
    assert not ctx.voice.models and not list(ctx.fixture.journal_dir.glob("*.reserve"))


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["noncanonical_text", "language_annotations"])
async def test_private_voice_draft_must_fit_exact_client_contract_without_normalization(ctx, kind):
    ctx.grant()
    if kind == "noncanonical_text":
        ctx.voice.asr_part = {"type": "text", "text": "Opening cash Rs ２０００ hai."}
    else:
        ctx.voice.asr_part = {
            "type": "text",
            "text": OPENING,
            "annotations": [
                {"type": "word_info", "language_code": f"aa-{chr(65 + i)}A"} for i in range(17)
            ],
        }
    held = await ctx.stt()
    assert held.status_code in (409, 422) and "transcript" not in held.json()
    assert ctx.voice.models == [ASR_MODEL]
    assert (await ctx.stt()).status_code == 429
    assert len(list(ctx.fixture.journal_dir.glob("*.reserve"))) == 1
    assert ctx.planner.calls == 0 and await ctx.native_attempts() == 0
    assert (await ctx.revoke()).status_code == 200


@pytest.mark.asyncio
async def test_private_voice_provider_hold_consumes_reservation_without_retry_or_fallback(ctx):
    ctx.grant()
    ctx.voice.hold_status = 503
    held = await ctx.stt()
    assert held.status_code in (409, 422) and "transcript" not in held.json()
    assert ctx.voice.models == [ASR_MODEL]
    assert (await ctx.stt()).status_code == 429
    assert len(list(ctx.fixture.journal_dir.glob("*.reserve"))) == 1
    assert (await ctx.revoke()).status_code == 200
    assert ctx.planner.calls == 0 and await ctx.native_attempts() == 0


@pytest.mark.asyncio
async def test_actual_voice_process_permit_cannot_be_boolean_mock_or_wrong_process(
    ctx, monkeypatch
):
    marker_path = ctx.fixture.journal_dir / "offline-permit-marker"
    marker = "sahayak-private-voice-go-" + "a" * 32
    expiry = datetime.now(UTC) + timedelta(minutes=1)
    permit = ActualSpeechProcessPermit(
        os.getpid(), marker_path, marker, expiry, "sahayak_private_voice_fixture_synthetic", 59245
    )
    assert permit.configured() and not permit.current()
    import tests.fixtures.private_planner_voice as fixture_module

    original = get_settings()
    # Merely parse an attempted connector override; never connect to it.
    for field in ("database_url", "database_admin_url"):
        modified = original.model_copy(update={field: getattr(original, field) + "?host=127.0.0.1"})
        with monkeypatch.context() as m:
            m.setattr(fixture_module, "get_settings", lambda modified=modified: modified)
            assert not permit.configured()
    # Mock or caller boolean cannot select the actual wire/response label.
    opts = dict(
        origin=ORIGIN,
        clip=ctx.fixture.clip,
        journal_dir=ctx.fixture.journal_dir,
        gate=PrivateRunGate(),
        mode="approved_synthetic",
        key=KEY,
    )
    for invalid in (
        None,
        True,
        ActualSpeechProcessPermit(
            os.getpid() + 1,
            marker_path,
            marker,
            expiry,
            "sahayak_private_voice_fixture_synthetic",
            59245,
        ),
        ActualSpeechProcessPermit(
            os.getpid(), marker_path, marker, expiry, "sahayak_private_voice_wrong", 59245
        ),
        ActualSpeechProcessPermit(
            os.getpid(),
            marker_path,
            marker,
            expiry,
            "sahayak_private_voice_fixture_synthetic",
            5432,
        ),
    ):
        with pytest.raises(FixtureHold, match="actual_fixture_not_approved"):
            PrivateVoiceFixture(**opts, actual_process_permit=invalid)
    with pytest.raises(FixtureHold, match="actual_fixture_not_approved"):
        PrivateVoiceFixture(
            **opts, actual_process_permit=permit, mock_transport=httpx.MockTransport(ctx.voice)
        )
    # A valid local permit still cannot label offline PCM as reviewed speech.
    with pytest.raises(FixtureHold, match="clip_manifest_invalid"):
        PrivateVoiceFixture(**opts, actual_process_permit=permit)
    marker_path.write_text(marker, encoding="ascii")
    assert permit.current()
    marker_path.write_text("wrong-marker", encoding="ascii")
    assert not permit.current()
    assert not ctx.voice.models
