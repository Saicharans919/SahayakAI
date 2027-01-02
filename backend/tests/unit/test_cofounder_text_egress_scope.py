"""Actual registered legacy text/SSE route authority, fixture gateway only.

The stream retains its deterministic local path for child/unknown audiences.
No provider or private founder hydration is reachable through that path.
"""
import asyncio
import json
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import cofounder as route
from app.core import guardrails
from app.core.config import Settings
from app.core.exceptions import register_exception_handlers
from app.schemas.domain import CoFounderContextInput
from app.services.cofounder import orchestrator
from app.services.gateways.interfaces import LLMExtractionResponse

OWNER = UUID("11111111-2222-4333-8444-555555555555")
LEGACY = {"message": "I want to open a tea stall with a budget of Rs 5000.",
          "language_code": "en", "hide_amounts": False}
REVIEWED = {
    "reviewed_intent": {
        "version": 2, "intent": "critique", "friction": "founder_reported_current",
        "buyer_conversation": "yes", "observe_current_process": "yes", "mode": "no_spend_only",
    },
    "language_code": "en", "hide_amounts": False,
}


class FixtureGateway:
    provider_name = "fixture-only"

    def __init__(self, *, reviewed=False):
        self.calls = []
        self.reviewed = reviewed

    async def generate_structured(self, **kwargs):
        self.calls.append(kwargs["schema_name"])
        # This is a bounded test response, never a real provider claim.
        if self.reviewed:
            packet = json.loads(kwargs["user_input"])
            facts = {x["role"]: x for x in packet["facts"]}
            from app.services.cofounder.reviewed_intent_decision import BUYER, PROCESS
            payload = {"version": 1, "checks": [
                {"route": code, "friction_ref": facts["friction"]["ref"],
                 "feasible_ref": facts[role]["ref"]}
                for role, code in (("observation", PROCESS), ("conversation", BUYER))
                if facts[role]["value"] == "yes"
            ]}
        else:
            payload = {"intent": "explore_business", "assistant_reply": "Check customer interest before spending.",
                       "business_options": []}
        return LLMExtractionResponse(
            schema_name=kwargs["schema_name"], prompt_version=kwargs["prompt_version"],
            model_version="fixture-structured-v1", structured_payload=payload,
        )


def registered(monkeypatch, *, stopped=False):
    settings = Settings(_env_file=None, require_explicit_audience_gate=True,
                        emergency_stop_egress=stopped,
                        cofounder_reviewed_intent_stream_enabled=True,
                        cofounder_reviewed_intent_gateway_enabled=True)
    monkeypatch.setattr(route, "get_settings", lambda: settings)
    monkeypatch.setattr(guardrails, "get_settings", lambda: settings)
    gateway, reviewed_gateway = FixtureGateway(), FixtureGateway(reviewed=True)
    monkeypatch.setattr(orchestrator, "get_llm_gateway", lambda **_kwargs: gateway)
    hydrated = []

    async def hydrate(founder_id, provided, lang):
        hydrated.append(founder_id)
        return provided or CoFounderContextInput(), Decimal(0)

    monkeypatch.setattr(route, "_hydrate_context_for_founder", hydrate)
    monkeypatch.setattr(route, "record_pipeline_trace", lambda **_kwargs: None)
    selection = SimpleNamespace(llm_model="mock", asr_model="mock", tts_model="mock", vlm_model="mock")
    original_resolver = route.resolve_model_selection
    monkeypatch.setattr(route, "resolve_model_selection", lambda *_args: selection)
    app = FastAPI()
    register_exception_handlers(app)
    app.include_router(route.router, prefix="/v1")

    async def owner():
        # Simulate an authenticated founder even for nonadult mode: it must
        # never cause private account hydration on the local-only route.
        return OWNER

    async def injected_reviewed():
        return reviewed_gateway

    async def models():
        return selection

    app.dependency_overrides[route.get_optional_founder_id] = owner
    app.dependency_overrides[route.get_reviewed_intent_gateway] = injected_reviewed
    app.dependency_overrides[original_resolver] = models
    return app, gateway, reviewed_gateway, hydrated


def post(app, payload=LEGACY, *, headers=None, endpoint="stream"):
    async def send():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url="http://fixture.invalid") as client:
            return await client.post("/v1/cofounder/" + endpoint, json=payload,
                                     headers={"Accept-Language": "te", **(headers or {})})
    return asyncio.run(send())


def terminal(result):
    assert result.status_code == 200
    assert result.headers["content-type"].startswith("text/event-stream")
    assert result.headers["cache-control"] == "no-store"
    frames = [json.loads(line.removeprefix("data: ")) for line in result.text.splitlines()
              if line.startswith("data: ")]
    final = [f for f in frames if f["type"] == "final_turn"]
    assert len(final) == 1
    return final[0]["payload"]


def canonical_hold(result, status, code):
    assert result.status_code == status
    assert result.headers["content-type"].startswith("application/json")
    error = result.json()["error"]
    assert error["code"] == code
    assert all(error.get(key) for key in ("message_en", "message_te", "message_hi"))


@pytest.mark.parametrize("audience", ["child", "unknown", None, "invalid"])
def test_nonadult_ordinary_stream_is_local_and_never_hydrates_founder(monkeypatch, audience):
    app, gateway, reviewed, hydrated = registered(monkeypatch)
    headers = {} if audience is None else {"X-Sahayak-Audience": audience}
    view = terminal(post(app, headers=headers))
    assert view["turn"]["provider"] == "verified_local"
    assert gateway.calls == reviewed.calls == hydrated == []


def test_explicit_adult_permitted_stream_uses_actual_route_and_single_fixture_gateway(monkeypatch):
    app, gateway, reviewed, hydrated = registered(monkeypatch)
    view = terminal(post(app, headers={"X-Sahayak-Audience": "adult",
                                       "X-Sahayak-Purpose-Grant": "granted"}))
    assert view["turn"]["provider"] == "fixture-structured-v1"
    assert gateway.calls == ["CoFounderTurn"]
    assert reviewed.calls == []
    assert hydrated == [OWNER]


@pytest.mark.parametrize(("stopped", "grant", "status", "code"), [
    (False, "denied", 403, "PURPOSE_GRANT_DENIED"),
    (False, "revoked", 403, "PURPOSE_GRANT_DENIED"),
    (True, "granted", 503, "EMERGENCY_STOP_ACTIVE"),
])
@pytest.mark.parametrize("endpoint", ["stream", "turn"])
def test_adult_legacy_text_denial_or_stop_holds_before_gateway_and_hydration(
    monkeypatch, stopped, grant, status, code, endpoint
):
    app, gateway, reviewed, hydrated = registered(monkeypatch, stopped=stopped)
    payload = LEGACY if endpoint == "stream" else {"message": LEGACY["message"], "language_code": "en"}
    result = post(app, payload, headers={"X-Sahayak-Audience": "adult",
                                        "X-Sahayak-Purpose-Grant": grant}, endpoint=endpoint)
    canonical_hold(result, status, code)
    assert gateway.calls == reviewed.calls == hydrated == []


@pytest.mark.parametrize("audience", ["child", "unknown", None, "invalid"])
def test_nonadult_reviewed_critique_chooses_deterministic_local_route(monkeypatch, audience):
    app, gateway, reviewed, hydrated = registered(monkeypatch)
    headers = {} if audience is None else {"X-Sahayak-Audience": audience}
    view = terminal(post(app, REVIEWED, headers=headers))
    assert view["reviewed_intent_result"]["evidence"] == "noneAdmitted"
    assert gateway.calls == reviewed.calls == hydrated == []


@pytest.mark.parametrize(("stopped", "grant", "status", "code"), [
    (False, "denied", 403, "PURPOSE_GRANT_DENIED"),
    (False, "revoked", 403, "PURPOSE_GRANT_DENIED"),
    (True, "granted", 503, "EMERGENCY_STOP_ACTIVE"),
])
def test_reviewed_gateway_adult_denial_or_stop_holds_before_any_call(monkeypatch, stopped, grant, status, code):
    app, gateway, reviewed, hydrated = registered(monkeypatch, stopped=stopped)
    result = post(app, REVIEWED, headers={"X-Sahayak-Audience": "adult",
                                        "X-Sahayak-Purpose-Grant": grant})
    canonical_hold(result, status, code)
    assert gateway.calls == reviewed.calls == hydrated == []


def test_explicit_adult_reviewed_gateway_still_uses_fixture_once(monkeypatch):
    app, gateway, reviewed, hydrated = registered(monkeypatch)
    view = terminal(post(app, REVIEWED, headers={"X-Sahayak-Audience": "adult",
                                                 "X-Sahayak-Purpose-Grant": "granted"}))
    assert view["reviewed_intent_result"]["evidence"] == "noneAdmitted"
    assert len(reviewed.calls) == 1
    assert gateway.calls == hydrated == []
