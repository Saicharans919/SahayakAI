"""Offline canonical route + MockTransport tests; absolutely no actual model or PG."""
import json
import socket

import httpx
import pytest
from fastapi import FastAPI, Request, Response

from app.api.v1 import founder_planner as routes
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.reviewed_transport import install_reviewed_transport
from app.core.security import get_current_founder_id
from app.services.cofounder.planner.budget import InMemoryPlannerAttemptBudget
from app.services.cofounder.planner.gateway import (
    PinnedGeminiPlannerGateway,
    reset_planner_counters,
)
from app.services.cofounder.planner.store import planner_session_store, synthetic_test_session_store
from scripts import prove_synthetic_gemini as runner
from tests.contract.test_founder_planner import (
    _FakeAuthorityVerifier,
    _FakePlannerGateway,
    _full_roadmap,
)


@pytest.fixture
async def offline(monkeypatch):
    # Windows asyncio needs a loopback socketpair to create the loop itself.
    # Apply the full offline guard only for the lifetime of the running loop.
    def deny(*args, **kwargs):
        pytest.fail("offline boundary must never open a network connection")
    for k, v in runner.config({}, 55555, "test-admin", "test-runtime", "test-barrier").items():
        monkeypatch.setenv(k, v)
    monkeypatch.setenv("GEMINI_API_KEY", "offline-only-not-a-real-key")
    get_settings.cache_clear()
    planner_session_store.clear()
    synthetic_test_session_store.clear()
    reset_planner_counters()
    with monkeypatch.context() as network:
        network.setattr(socket, "getaddrinfo", deny)
        network.setattr(socket.socket, "connect", deny)
        network.setattr(socket.socket, "connect_ex", deny)
        yield
    get_settings.cache_clear()
    planner_session_store.clear()
    synthetic_test_session_store.clear()
    reset_planner_counters()


def responses():
    common = {"entry_mode": "challenge_idea", "business_category": "retail_vending", "fact_updates": []}
    return [
        {**common, "stage": "discover", "reply": "पहले खर्च और मिलने वाली रकम अलग रखें।",
         "interaction_kind": "question", "question": {"id": "q-cash", "text": "पहले दो दिनों का खर्च कितना है?", "target_field": "dated_cash_event"},
         "unknowns": ["खर्च अभी तय नहीं हैं।"]},
        {**common, "stage": "compare", "reply": "पहले माँग जाँचकर दो तरीकों पर विचार करें।",
         "interaction_kind": "options", "options": [{
             "id": "opt-preorder", "title": "पहले ऑर्डर लें", "business_model_type": "buy_resell",
             "reason": "माँग जाँचकर सामान खरीदें।", "target_customers": "पड़ोस के परिवार",
             "evidence_refs": ["f-authored_utterance"], "unknowns": ["माँग तय नहीं है।"],
         }], "unknowns": ["माँग तय नहीं है।"]},
        {**common, "stage": "establish", "reply": "पहले पड़ोस के परिवारों से बात करें।",
         "interaction_kind": "task", "task": {
             "id": "task-buyers", "title": "ज़रूरत पूछें", "reason": "माँग अभी तय नहीं है।",
             "status": "ready_to_review", "requires_upfront_spend": False,
             "evidence_refs": ["f-authored_utterance"], "unknowns": ["माँग तय नहीं है।"],
         }, "unknowns": ["माँग तय नहीं है।"], "roadmap": _full_roadmap("hi")},
    ]


def fixture(monkeypatch, provider_client, *, mock=False):
    # Actual canonical planner router and validators; only auth/authority/budget
    # and provider transport are offline substitutes. This is NOT a live proof.
    app = FastAPI()
    app.include_router(routes.router, prefix="/v1")
    install_reviewed_transport(app, [runner.ORIGIN])
    register_exception_handlers(app)
    monkeypatch.setattr(routes, "PinnedGeminiPlannerGateway",
                        lambda cfg, pinned_model: PinnedGeminiPlannerGateway(
                            cfg, pinned_model=pinned_model, http_client=provider_client))
    auth = _FakeAuthorityVerifier()
    budget = InMemoryPlannerAttemptBudget()
    app.dependency_overrides[routes.get_planner_authority_verifier] = lambda: auth
    app.dependency_overrides[routes.get_planner_budget] = lambda: budget
    if mock:
        app.dependency_overrides[routes.get_planner_gateway] = lambda: _FakePlannerGateway([])

    async def owner(request: Request):
        assert request.cookies.get("sahayak_session") == "offline-session"
        assert request.headers.get("Authorization") is None
        if request.method != "GET":
            assert request.headers.get("X-CSRF-Token") == "offline-csrf"
        request.state.auth_mode = "cookie"
        request.state.session_id = "offline-verified"
        request.state.session_token_hash = "offline-hash"
        request.state.permission_epoch = 1
        return runner.OWNER

    app.dependency_overrides[get_current_founder_id] = owner

    @app.post("/v1/auth/login")
    async def login(response: Response):
        response.set_cookie("sahayak_session", "offline-session")
        response.set_cookie("sahayak_csrf", "offline-csrf")
        return {"founder_id": str(runner.OWNER), "permission_epoch": 1}

    @app.get("/v1/auth/session")
    async def session(request: Request):
        await owner(request)
        return {"authenticated": True, "founder_id": str(runner.OWNER), "auth_mode": "cookie",
                "permission_epoch": 1, "csrf_token": "offline-csrf"}

    return app, auth


@pytest.mark.asyncio
@pytest.mark.parametrize("hold", [None, 502, 503, "mock", "revoked"])
async def test_offline_real_canonical_routes_and_terminal_hold(monkeypatch, offline, hold, capsys):
    calls = []
    replies = responses()

    async def provider(request):
        assert str(request.url) == f"https://generativelanguage.googleapis.com/v1beta/models/{runner.MODEL}:generateContent"
        calls.append(request)
        if hold == 502:
            return httpx.Response(200, json={"modelVersion": runner.MODEL, "candidates": []})
        if hold == 503:
            return httpx.Response(503)
        body = replies[len(calls) - 1]
        return httpx.Response(200, json={
            "modelVersion": runner.MODEL,
            "usageMetadata": {"promptTokenCount": 40, "candidatesTokenCount": 60, "totalTokenCount": 100},
            "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": json.dumps(body, ensure_ascii=False)}]}}],
        })

    async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as external:
        app, authority = fixture(monkeypatch, external, mock=hold == "mock")
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=runner.ClosedIngress(app)),
                                     base_url=runner.ORIGIN, headers={"Origin": runner.ORIGIN, "X-Sahayak-Audience": "adult"}) as client:
            p = runner.Proof(client)
            await p.login("offline-password")
            if hold == "mock":
                with pytest.raises(runner.Held, match="synthetic_authority"):
                    await p.open()
                assert not calls
                return
            await p.open()
            start = p.choices(await p.status(0))[0][1]
            if hold == "revoked":
                authority.allow_egress = False
                with pytest.raises(runner.Held, match="synthetic_authority"):
                    await p.advance(start)
                assert not calls
            elif hold:
                with pytest.raises(runner.Held, match=f"http_{hold}"):
                    await p.advance(start)
                assert len(calls) == 1 and p.dispatched == 1 and not p.history
                with pytest.raises(runner.Held, match="local_cap"):
                    await p.advance(start)
                assert len(calls) == 1
            else:
                await p.advance(start)
                s = await p.status(1)
                bad = s.model_copy(update={"mock_injected_turns": 1})
                with pytest.raises(runner.Held, match="live_attestation"):
                    p.scope(bad, 1)
                answer = next(action for label, action in p.choices(s) if label.startswith("Day 1"))
                with pytest.raises(runner.Held, match="action_changed"):
                    await p.advance({**answer, "text": "unapproved real input"})
                assert len(calls) == 1
                await p.advance(answer)
                await p.advance(p.choices(await p.status(2))[0][1])
                assert len(p.history) == p.dispatched == len(calls) == 3
                assert not p.choices(await p.status(3))
                with pytest.raises(runner.Held, match="local_cap"):
                    await p.advance(start)
                assert len(calls) == 3
                assert '"founder_reviewed": 0' in capsys.readouterr().out
            await p.close()
            assert p.closed
            for path in ("/v1/finance/scenario-estimate", "/v1/ops/orders",
                         runner.BASE + "/cases/anything/review-save", runner.BASE + "/cases/anything/edit"):
                assert (await client.post(path, json={})).status_code == 403
            assert len(calls) <= runner.CAP


def test_environment_and_cleanup_are_explicit(tmp_path, monkeypatch):
    monkeypatch.setattr(runner, "BACKEND", tmp_path / "backend")
    runner.BACKEND.mkdir()
    for k in ("GITHUB_ACTIONS", "RENDER", "APP_ENV", "EMERGENCY_STOP_EGRESS"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("DATABASE_URL", "other-db")
    monkeypatch.setenv("GEMINI_API_KEY", "other-key")
    monkeypatch.setenv("HTTPS_PROXY", "other-proxy")
    assert not {"DATABASE_URL", "GEMINI_API_KEY", "HTTPS_PROXY"} & runner.isolated_env().keys()
    (tmp_path / ".env").write_text("not read")
    with pytest.raises(runner.Held, match="dotenv_present"):
        runner.isolated_env()
    db = runner.DisposableDatabase({})
    calls = []
    monkeypatch.setattr(db, "docker", lambda *args: calls.append(args))
    db.clean()
    assert not calls
    db.container = "a" * 64
    db.clean()
    assert calls == [("rm", "-f", "-v", "a" * 64)]


def test_default_no_tty_flag_does_not_create_or_read_key(monkeypatch):
    monkeypatch.setattr(runner.sys, "argv", ["proof"])
    monkeypatch.setattr(runner.DisposableDatabase, "create", lambda *_: pytest.fail("no setup"))
    monkeypatch.setattr(runner.getpass, "getpass", lambda *_: pytest.fail("no key"))
    with pytest.raises(runner.Held, match="explicit_interactive_opt_in"):
        runner.main()


@pytest.mark.parametrize("voice", [False, True])
def test_provisioning_owns_only_new_local_container(monkeypatch, tmp_path, voice):
    calls = []
    cid = "b" * 64
    image_id = "sha256:" + "c" * 64
    barrier = tmp_path / "barrier"
    barrier.touch()

    def command(args, env, **kwargs):
        assert not env.get("GEMINI_API_KEY") and "DOCKER_HOST" not in env
        calls.append(args)
        if args[:len(runner.DOCKER)] == list(runner.DOCKER):
            action = args[len(runner.DOCKER)]
            if action == "image":
                return image_id
            if action == "inspect":
                return f"{cid} {image_id} true"
            if action == "create":
                assert "--pull=never" in args and "127.0.0.1::5432" in args
                assert not any(x in args for x in ("--volume", "--mount", "--network=host"))
                assert args[-1] == image_id
                from pathlib import Path
                Path(args[args.index("--cidfile") + 1]).write_text(cid)
                return cid
            if action == "port":
                assert cid in args
                return "127.0.0.1:55432"
            if action == "exec" and "psql" in args and args[-1] == "postgres":
                assert voice and cid in args
                assert kwargs["data"].startswith('ALTER DATABASE "sahayakai" RENAME TO "sahayak_private_voice_')
        return ""

    monkeypatch.setattr(runner, "command", command)
    db = runner.DisposableDatabase({"PATH": "/test"}, voice=voice)
    cfg = db.create(barrier)
    assert cfg["DATABASE_URL"].startswith("postgresql+asyncpg://sahayak_app:")
    assert cfg["DATABASE_URL"].endswith("@127.0.0.1:55432/" + db.database_name)
    assert db.database_name.startswith("sahayak_private_voice_") if voice else db.database_name == "sahayakai"
    assert sum("postgres" in args and "psql" in args and args[-1] == "postgres" for args in calls) == int(voice)
    assert cfg["FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE"] == cfg["FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR"] == "3"
    assert cfg["FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA"] == "false" and cfg["EMERGENCY_STOP_WRITES"] == "true"
    db.assert_owned(cfg)
    with pytest.raises(runner.Held, match="owned_db_required"):
        db.assert_owned({**cfg, "DATABASE_URL": "unrelated-db"})
    db.clean()
    assert calls[-1] == [*runner.DOCKER, "rm", "-f", "-v", cid]


@pytest.mark.parametrize("key,value", [("APP_ENV", "production"), ("EMERGENCY_STOP_EGRESS", "true"), ("RENDER", "true")])
def test_no_production_or_existing_egress_stop(monkeypatch, key, value):
    for k in ("GITHUB_ACTIONS", "RENDER", "APP_ENV", "EMERGENCY_STOP_EGRESS"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv(key, value)
    with pytest.raises(runner.Held, match="not_local_or_egress_stopped"):
        runner.isolated_env()


@pytest.mark.asyncio
async def test_imported_entry_without_owned_disposable_is_held():
    db = runner.DisposableDatabase({})
    with pytest.raises(runner.Held, match="owned_db_required"):
        await runner.run_proof(db, {}, "offline")
