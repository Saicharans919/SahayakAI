"""Synthetic in-process requests against the registered text route; no model, DB or outbound work."""

import asyncio
import json
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import cofounder as route
from app.core import guardrails
from app.core.config import Settings
from app.core.security import create_access_token
from app.schemas.domain import CoFounderTextStreamEvent

PATH = "/v1/cofounder/stream"
SUBJECT = UUID("5c241386-10c3-4313-8c06-6726a49f71af")  # fictional
BASIS = [
    ("critique", "buyer_signal_reported", "one_check", "ask_buyer_alternative"),
    ("critique", "unknown", "needs_clarification", "clarify_buyer_signal"),
    ("discover", "available_tools_time_reported", "one_check", "compare_no_spend_tasks"),
    ("discover", "unknown", "needs_clarification", "clarify_available_tools_time"),
    ("operate", "handover_question", "one_check", "rehearse_handover"),
    ("operate", "payment_status_question", "one_check", "check_payment_record"),
    ("operate", "unknown", "needs_clarification", "clarify_operating_question"),
]


def body(intent="critique", basis="unknown", lang="en"):
    return {"reviewed_intent": {"version": 1, "intent": intent, "basis": basis},
            "language_code": lang, "hide_amounts": False}


def registered(monkeypatch, *, enabled=True, legacy=False):
    app = FastAPI()
    app.include_router(route.router, prefix="/v1")

    def forbidden(*_args, **_kwargs):
        pytest.fail("A reviewed-only request entered the legacy service")

    # Replace settings via a mock constructor specific to this module.
    monkeypatch.setattr(route, "get_settings", lambda: Settings(_env_file=None, cofounder_reviewed_intent_stream_enabled=enabled))
    monkeypatch.setattr(guardrails, "get_settings", lambda: Settings(_env_file=None, require_explicit_audience_gate=True, emergency_stop_egress=False))
    for name in ("_hydrate_context_for_founder", "founder_rls_transaction", "record_pipeline_trace",
                 "get_speech_adapter", "run_cofounder_turn"):
        monkeypatch.setattr(route, name, forbidden)
    if not legacy:
        monkeypatch.setattr(route, "stream_frames", forbidden)
        monkeypatch.setattr(route, "resolve_model_selection", forbidden)
    return app


def post(app, payload, auth=True, more=None):
    headers = {"Accept": "text/event-stream", "X-Sahayak-Audience": "adult", **(more or {})}
    if auth:
        headers["Authorization"] = "Bearer " + create_access_token(SUBJECT)
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://app.invalid") as client:
            return await client.post(PATH, json=payload, headers=headers)
    return asyncio.run(run())


def one_frame(response):
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["cache-control"] == "no-store" and response.text.endswith("\n\n")
    frames = response.text.split("\n\n")
    assert len(frames) == 2 and frames[1] == ""
    id_row, event, data = frames[0].splitlines()
    frame = json.loads(data.removeprefix("data: "))
    assert set(frame) == {"version", "turn_id", "seq", "type", "payload"}
    assert id_row == "id: " + frame["turn_id"] + ":1" and event == "event: final_turn"
    assert frame["seq"] == 1 and frame["version"] == 1 and frame["type"] == "final_turn"
    CoFounderTextStreamEvent.model_validate(frame)
    return frame


@pytest.mark.parametrize("lang", ["en", "te", "hi"])
@pytest.mark.parametrize(("intent", "basis", "status", "check"), BASIS)
def test_current_branch_is_one_closed_question(monkeypatch, lang, intent, basis, status, check):
    out = post(registered(monkeypatch), body(intent, basis, lang), more={"X-LLM-Model": "synthetic-unused"})
    frame = one_frame(out)
    assert frame["payload"] == {"reviewed_intent_result": {"version": 1, "intent": intent,
        "status": status, "next_check": check, "evidence": "noneAdmitted", "action_authorized": False}}
    assert str(SUBJECT) not in out.text


def test_default_disabled_guest_and_invalid_auth_never_fall_back(monkeypatch):
    monkeypatch.delenv("COFOUNDER_REVIEWED_INTENT_STREAM_ENABLED", raising=False)
    assert Settings(_env_file=None).cofounder_reviewed_intent_stream_enabled is False
    app = registered(monkeypatch, enabled=False)
    assert post(app, body()).status_code == 404
    assert post(app, body(), auth=False).status_code == 401
    assert post(app, body(), auth=False, more={"Authorization": "Bearer synthetic-invalid"}).status_code == 401


@pytest.mark.parametrize("changed", [
    {"message": "PrivateSyntheticMarker", "history": []}, {"founder_context": {"name": "PrivateSyntheticMarker"}},
    {"extraPrivateSyntheticMarker": "value"}, {"hide_amounts": True}, {"hide_amounts": 0},
    {"reviewed_intent": {"version": True, "intent": "operate", "basis": "unknown"}},
    {"reviewed_intent": {"version": 1.0, "intent": "operate", "basis": "unknown"}},
    {"reviewed_intent": {"version": 1, "intent": "discover", "basis": "buyer_signal_reported"}},
    {"reviewed_intent": {"version": 1, "intent": "PrivateSyntheticMarker", "basis": "unknown"}},
    {"reviewed_intent": {"version": 1, "intent": "critique", "basis": "unknown", "place": "PrivateSyntheticMarker"}},
    {"reviewed_intent": {"version": 1, "intent": "operate", "basis": "payment_verified"}}, {"language_code": "en-IN"},
])
def test_no_mixed_shape_coercion_or_private_error_echo(monkeypatch, changed):
    out = post(registered(monkeypatch), {**body(), **changed})
    assert out.status_code == 422 and out.headers["content-type"].startswith("application/json")
    assert "PrivateSyntheticMarker" not in out.text
    assert all(set(row) == {"loc", "msg", "type"} and row["loc"] == ["body"] for row in out.json()["detail"])


@pytest.mark.parametrize("field", ["reviewed_intent", "language_code", "hide_amounts"])
def test_no_defaults_for_reviewed_wire(monkeypatch, field):
    value = body(); del value[field]
    assert post(registered(monkeypatch), value).status_code == 422


def test_unchanged_legacy_cancel_still_emits_a_real_legacy_terminal(monkeypatch):
    app = registered(monkeypatch, legacy=True)
    before = one_frame(post(app, {"message": "Don't save", "language_code": "en"}, auth=False))
    assert before["payload"]["turn"]["intent"] == "cancel"
    assert "reviewed_intent_result" not in before["payload"]
    assert set(before["payload"]) == {"turn", "error", "proposals", "founder_case", "research_resources"}


def test_an_asgi_24_disconnect_ends_review_without_a_final_or_legacy_fallback(monkeypatch):
    # The registered route keeps the existing transport-level disconnect wrapper.
    # Delaying the local generator here lets a synthetic disconnect win the race.
    closed = []
    async def delayed(_request):
        try:
            await asyncio.Event().wait()
            yield "not emitted"
        finally:
            closed.append(True)

    monkeypatch.setattr(route, "reviewed_intent_frames", delayed)
    app = registered(monkeypatch)
    async def simulate():
        data = json.dumps(body()).encode()
        sent = []
        received = False
        async def receive():
            nonlocal received
            if not received:
                received = True
                return {"type": "http.request", "body": data, "more_body": False}
            await asyncio.sleep(0)
            return {"type": "http.disconnect"}
        async def send(event):
            sent.append(event)
        scope = {"type": "http", "asgi": {"version": "3.0", "spec_version": "2.4"},
                 "http_version": "1.1", "method": "POST", "path": PATH, "raw_path": PATH.encode(),
                 "root_path": "", "query_string": b"", "scheme": "http", "server": ("app.invalid", 80),
                 "client": ("test.invalid", 1), "headers": [(b"content-type", b"application/json"),
                 (b"authorization", ("Bearer " + create_access_token(SUBJECT)).encode()),
                             (b"x-sahayak-audience", b"adult")]}
        await asyncio.wait_for(app(scope, receive, send), timeout=1)
        assert any(e["type"] == "http.response.start" and e["status"] == 200 for e in sent)
        assert not any(e.get("body") for e in sent)
    asyncio.run(simulate())
    assert closed == [True]
