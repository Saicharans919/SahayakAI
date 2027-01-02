"""Offline protocol/authority tests; no provider or real account."""
from __future__ import annotations

import json
import os
import secrets
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from scripts.founder_react_browser import (
    LEASE_PATH,
    LOGIN,
    LOGOUT,
    STATUS,
    TURN,
    ReactBridge,
    ReactBrowser,
    cookie_values,
    envelope,
    exact_value,
)
from scripts.local_synthetic_voice import VOICE_ORIGIN
from scripts.prove_synthetic_gemini import OWNER, PHONE, ClosedIngress, Held, Proof

ROOT = Path(__file__).resolve().parents[3]
PASSWORD = "synthetic-private-operator-test"
SESSION = "s" * 43
CSRF = "c" * 43


def request(path, method="GET", *, cookies=False, csrf=False, body=None, **extra):
    headers = {"origin": VOICE_ORIGIN, "x-sahayak-audience": "adult", "sec-fetch-site": "same-origin"}
    if cookies:
        headers["cookie"] = f"sahayak_session={SESSION}; sahayak_csrf={CSRF}"
    if csrf:
        headers["x-csrf-token"] = CSRF
    if body is not None:
        headers["content-type"] = "application/json"
    headers.update(extra)
    return {"url": VOICE_ORIGIN + path, "method": method, "headers": headers,
            "body": json.dumps(body) if body is not None else ""}


def make_standin(password=PASSWORD):
    """Protocol stand-in, NOT actual planner/DB evidence. No model routes."""
    app = FastAPI()
    state = {"logged": False, "calls": []}

    def answer(payload, status=200):
        return JSONResponse(payload, status_code=status, headers={"Cache-Control": "private, no-store"})

    def owner(req):
        return req.cookies == {"sahayak_session": SESSION, "sahayak_csrf": CSRF} and state["logged"]

    @app.get("/v1/config/bootstrap")
    async def bootstrap():
        state["calls"].append("bootstrap")
        return answer({"app_env": "test", "active_models": {}, "arena_catalog": {}, "domain_packs": [],
                       "domains_enabled": {}, "qa_enabled": False, "slices": {}, "supported_languages": []})

    @app.post(LOGIN)
    async def login(req: Request):
        assert not state["logged"] and await req.json() == {"phone": PHONE, "password": password}
        state["logged"] = True
        state["calls"].append("login")
        r = answer({"access_token":"test-only-token", "csrf_token":CSRF, "founder_id":str(OWNER),
                    "display_name":"Test A", "permission_epoch":1, "practice_mode_enabled":False,
                    "preferred_language":"hi", "token_type":"bearer"})
        r.set_cookie("sahayak_session", SESSION, max_age=900, httponly=True, samesite="lax")
        r.set_cookie("sahayak_csrf", CSRF, max_age=900, httponly=False, samesite="lax")
        return r

    @app.get("/v1/auth/session")
    async def auth(req: Request):
        state["calls"].append("session")
        return answer({"authenticated":True, "auth_mode":"cookie", "csrf_token":CSRF,
                       "founder_id":str(OWNER), "permission_epoch":1}) if owner(req) else answer({"error":{"code":"SESSION_REQUIRED"}},401)

    @app.get("/v1/auth/me")
    async def me(req: Request):
        assert owner(req)
        return answer({"id":str(OWNER),"display_name":"Test A","has_pin":False,"inactivity_timeout_sec":300,
                       "pin_failed_attempts":0,"pin_locked_until":None,"practice_mode_enabled":False,"preferred_language":"hi"})

    @app.get("/v1/context/business-profile")
    async def profile(req: Request):
        assert owner(req)
        return answer({"business_category":"custom","daily_hours":"0","economic_archetype":"buy_resell",
                       "entry_mode":"start_new","equipment":[],"offer_card_type":"catalogue","offering_name":"",
                       "requires_fssai":False,"skills":[],"status":"proposed","unit_label":"","version":1})

    @app.get("/v1/context/capital-firewall")
    async def capital(req: Request):
        assert owner(req)
        return answer({"error":{"code":"CAPITAL_FIREWALL_NOT_SET"}},404)

    @app.get("/v1/consents")
    async def consents(req: Request):
        assert owner(req)
        return answer({"consents":[],"dpdp_notice":"Test"})

    @app.get(STATUS)
    async def status(req: Request):
        assert owner(req)
        state["calls"].append("status")
        return answer({"live_model_enabled":False,"actual_live_gemini_verified":False})

    @app.post(LOGOUT)
    async def logout(req: Request):
        assert owner(req) and req.headers.get("x-csrf-token") == CSRF
        state["logged"] = False
        state["calls"].append("logout")
        r = answer({"logged_out":True,"purge_local_cache_required":True})
        r.delete_cookie("sahayak_session")
        r.delete_cookie("sahayak_csrf")
        return r

    return app, state


def client_for(app, react=True):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=ClosedIngress(app, react=react)),
                            base_url=VOICE_ORIGIN, trust_env=False, follow_redirects=False,
                            headers={"origin":VOICE_ORIGIN,"x-sahayak-audience":"adult"})


@pytest.mark.asyncio
async def test_actual_asgi_transport_cookie_hold_logout():
    app, state = make_standin()
    async with client_for(app) as client:
        proof = Proof(client, offline=True)
        bridge = ReactBridge(proof, None, PASSWORD, None)
        assert (await bridge.handle(request("/v1/config/bootstrap")))["status"] == 200
        login = await bridge.handle(request(LOGIN, "POST", body={"phone":PHONE,"password":PASSWORD}))
        assert {c["name"]:c["httpOnly"] for c in login["cookies"]} == {
            "sahayak_session": True, "sahayak_csrf": False}
        status = await bridge.handle(request(STATUS, cookies=True))
        assert json.loads(status["body"]) == {"live_model_enabled":False,"actual_live_gemini_verified":False}
        assert proof.dispatched == 0 and not proof.history and proof.lease is None
        assert (await bridge.handle(request(LOGOUT,"POST",cookies=True,csrf=True)))["clearCookies"]
        assert bridge.logged_out and state["calls"] == ["bootstrap","login","session","status","logout"]
        assert not client.cookies


@pytest.mark.asyncio
@pytest.mark.parametrize("attack", [
    "wrong_origin","wrong_url","cross_site","bearer","arbitrary_path","duplicate_login",
    "duplicated_cookie","missing_cookie","wrong_csrf","offline_lease","wrong_lease","offline_turn",
])
async def test_relay_rejects_invalid_authority_before_dispatch(attack):
    app, state = make_standin()
    async with client_for(app) as client:
        proof = Proof(client, offline=True)
        bridge = ReactBridge(proof,None,PASSWORD,None)
        await bridge.handle(request(LOGIN,"POST",body={"phone":PHONE,"password":PASSWORD}))
        good = request(STATUS,cookies=True)
        bad = {
            "wrong_origin": lambda: request(STATUS,cookies=True,origin="https://example.invalid"),
            "wrong_url": lambda: {**good,"url":"https://example.invalid"+STATUS},
            "cross_site": lambda: request(STATUS,cookies=True,**{"sec-fetch-site":"cross-site"}),
            "bearer": lambda: request(STATUS,cookies=True,authorization="Bearer x"),
            "arbitrary_path": lambda: request("/v1/ops/orders",cookies=True),
            "duplicate_login": lambda: request(LOGIN,"POST",cookies=True,body={"phone":PHONE,"password":PASSWORD}),
            "duplicated_cookie": lambda: request(STATUS,cookies=True,cookie=f"sahayak_session={SESSION}; sahayak_session={SESSION}; sahayak_csrf={CSRF}"),
            "missing_cookie": lambda: request(STATUS),
            "wrong_csrf": lambda: request(LOGOUT,"POST",cookies=True,**{"x-csrf-token":"bad"}),
            "offline_lease": lambda: request(LEASE_PATH,"POST",cookies=True,csrf=True,body={"scenario_id":"kirana_hi_hinglish","ttl_seconds":900,"max_attempts":3}),
            "wrong_lease": lambda: request(STATUS,cookies=True,**{"x-sahayak-synthetic-session-id":"synth-abcdefabcdefabcd"}),
            "offline_turn": lambda: request(TURN,"POST",cookies=True,csrf=True,body={"action":{"kind":"start","text":"private input"}}),
        }[attack]()
        with pytest.raises(Held):
            await bridge.handle(bad)
        assert proof.dispatched == 0 and not proof.history and proof.lease is None
        assert state["calls"] == ["login","session"]
        with pytest.raises(Held,match="react_relay_retired"):
            await bridge.handle(good)


@pytest.mark.asyncio
async def test_ingress_default_unchanged_react_narrow_read():
    app, _ = make_standin()
    async with client_for(app,react=False) as original:
        assert (await original.get("/v1/config/bootstrap")).status_code == 403
    async with client_for(app,react=True) as relay:
        assert (await relay.get("/v1/config/bootstrap")).status_code == 200
        assert (await relay.get("/v1/ops/orders")).status_code == 403
        assert (await relay.post(LOGOUT+"?revoke_all=true")).status_code == 403
        assert (await relay.patch("/v1/auth/preferences")).status_code == 403
        assert (await relay.post("/v1/compiler/tts")).status_code == 403


def test_exact_values_reject_numeric_coercion():
    assert exact_value({"a": [1, True]}, {"a": [1, True]})
    assert not exact_value({"a": True}, {"a": 1})
    assert not exact_value({"a": [900.0]}, {"a": [900]})


def test_envelope_rejects_unknown_cookie():
    response = httpx.Response(200,json={},headers={"Set-Cookie":"other=x; Path=/"})
    with pytest.raises(Held,match="react_unexpected_cookie"):
        envelope(response)
    with pytest.raises(Held):
        cookie_values("sahayak_session=a; sahayak_session=b")


@pytest.mark.asyncio
@pytest.mark.skipif(os.environ.get("SAHAYAK_REACT_TRANSPORT_SMOKE") != "1",
                    reason="Opt-in browser/ASGI stand-in smoke, no real database")
async def test_real_react_browser_over_asgi_standin():
    password = secrets.token_urlsafe(24)
    app, state = make_standin(password)
    env = {k:os.environ[k] for k in ("PATH","HOME","TMPDIR","LANG","LC_ALL","PLAYWRIGHT_BROWSERS_PATH") if k in os.environ}
    browser = ReactBrowser(ROOT,env,"typed")
    browser.cash = None
    async with client_for(app) as client:
        proof = Proof(client, offline=True)
        await browser.run_react(proof,None,password)
        assert browser.report["offline_live_gate_held"] and browser.report["logout_verified"]
        assert proof.dispatched == 0 and "logout" in state["calls"]
