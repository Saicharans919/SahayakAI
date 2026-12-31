"""Public Co-Founder v2 contract on synthetic input. No DB, live model or network."""

import asyncio
import json
import re
from decimal import Decimal
from uuid import UUID

import pytest

from app.main import create_app
from app.schemas.domain import CoFounderTurnResponse

BASE = "/v1/cofounder"
EVENTS = {"stage_update", "tool_start", "tool_result", "assistant_delta", "final_turn"}
COMPOUND = (
    "At PIN 271831 I sell 20 tiffins at ₹50 each, cost ₹35 each. "
    "Which schemes and local office can help?"
)
LOCALES = {
    "en": ("I spent ₹300. Don't save.", re.compile(r"[A-Za-z]")),
    "te": ("మూడు వందలు ఖర్చయ్యాయి. ఇప్పుడు రాయి వద్దు.", re.compile(r"[\u0c00-\u0c7f]")),
    "hi": ("₹300 खर्च हुआ, पर इसे अभी मत लिखो।", re.compile(r"[\u0900-\u097f]")),
}


def frames(body):
    text = body.decode("utf-8").replace("\r\n", "\n")
    assert text.endswith("\n\n"), "A truncated SSE message is not terminal success"
    events = []
    for block in text.split("\n\n"):
        lines = [ln for ln in block.splitlines() if ln and not ln.startswith(":")]
        if not lines:
            continue
        fields = {}
        for ln in lines:
            key, sep, value = ln.partition(":")
            assert sep
            fields.setdefault(key, []).append(value.removeprefix(" "))
        item = json.loads("\n".join(fields["data"]))
        assert fields["event"] == [item["type"]]
        assert fields["id"] == [f"{item['turn_id']}:{item['seq']}"]
        assert set(item) == {"version", "turn_id", "seq", "type", "payload"}
        assert item["version"] == 1 and item["type"] in EVENTS and item["turn_id"]
        assert item["seq"] == len(events) + 1 and not isinstance(item["seq"], bool)
        if item["type"] == "assistant_delta":
            assert item["payload"]["text"].strip()
        events.append(item)
    assert events and len({e["turn_id"] for e in events}) == 1
    assert [i for i, e in enumerate(events) if e["type"] == "final_turn"] == [len(events) - 1]
    end = events[-1]["payload"]
    assert (end.get("turn") is None) != (end.get("error") is None)
    if end.get("turn") is not None:
        CoFounderTurnResponse.model_validate(end["turn"])
    else:
        assert end.get("proposals", []) == [] and end.get("founder_case") is None
    return events


async def post_stream(client, **body):
    r = await client.post(f"{BASE}/stream", json=body, headers={"Accept": "text/event-stream"})
    assert r.status_code == 200
    assert r.headers["content-type"].split(";")[0] == "text/event-stream"
    assert "no-store" in r.headers["cache-control"].lower()
    return frames(r.content)


def forbidden(*args, **kwargs):
    pytest.fail("Side effect/provider access on a deterministic or cancelled path")


def test_frozen_openapi_models_and_legacy_shapes():
    spec = create_app().openapi()
    for name in ("turn", "voice-turn", "apply", "document-pdf", "stream", "rehearse"):
        assert "post" in spec["paths"][f"{BASE}/{name}"]
    response = spec["paths"][f"{BASE}/stream"]["post"]["responses"]["200"]["content"]
    assert set(response) == {"text/event-stream"}
    c = spec["components"]["schemas"]
    u = c["CoFounderStreamEvent"]
    assert u["discriminator"]["propertyName"] == "type"
    assert set(u["discriminator"]["mapping"]) == EVENTS
    assert len(u["oneOf"]) == len(EVENTS) and all("$ref" in node for node in u["oneOf"])
    legacy, stream = c["CoFounderTurnRequest"], c["CoFounderStreamRequest"]
    assert set(stream["properties"]) == set(legacy["properties"]) | {"hide_amounts"}
    assert set(stream["required"]) == set(legacy["required"]) == {"message"}


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("stream", {"message": "hello", "internal_override": True}),
        ("stream", {"message": ""}),
        ("rehearse", {"role": "csc", "step": 4}),
        ("rehearse", {"role": "bank", "step": 1, "internal_override": True}),
    ],
)
async def test_validation_before_sse_headers(api_client, path, body):
    r = await api_client.post(f"{BASE}/{path}", json=body)
    assert r.status_code == 422 and "application/json" in r.headers["content-type"]


@pytest.mark.parametrize("lang", LOCALES)
async def test_negation_in_new_and_legacy_contracts_has_zero_model_and_drafts(
    api_client, monkeypatch, lang
):
    from app.api.v1 import cofounder as api
    from app.services.cofounder import orchestrator as brain

    monkeypatch.setattr(brain, "get_llm_gateway", forbidden)
    monkeypatch.setattr(api, "founder_rls_transaction", forbidden)
    msg, script = LOCALES[lang]
    body = {"message": msg, "language_code": lang}
    old = await api_client.post(f"{BASE}/turn", json=body)
    assert (
        old.status_code == 200
        and CoFounderTurnResponse.model_validate(old.json()).intent == "cancel"
    )
    from app.services.cofounder import streaming

    monkeypatch.setattr(streaming, "run_cofounder_turn", forbidden)
    out = await post_stream(api_client, **body)
    assert not any(e["type"].startswith("tool_") for e in out)
    final = out[-1]["payload"]
    assert final["turn"]["intent"] == "cancel" and final["turn"].get("proposal") is None
    assert final.get("proposals", []) == [] and script.search(final["turn"]["assistant_reply"])


async def test_compound_tools_return_real_nonduplicated_evidence(api_client, monkeypatch):
    from app.api.v1 import cofounder as api

    monkeypatch.setattr(api, "founder_rls_transaction", forbidden)
    out = await post_stream(
        api_client,
        message=COMPOUND,
        language_code="en",
        active_business={"business_key": "home_tiffin", "business_category": "food"},
    )
    started = [e["payload"]["tool"] for e in out if e["type"] == "tool_start"]
    ended = [e["payload"] for e in out if e["type"] == "tool_result"]
    assert len(started) == len(set(started)) and len(started) <= 5
    assert set(started) == {x["tool"] for x in ended} and len(started) == len(ended)
    assert [e for e in started if e in {"location", "economics", "schemes"}] == [
        "location",
        "economics",
        "schemes",
    ]
    for t in ("location", "economics", "schemes"):
        assert {"tool": t, "status": "ok"} in ended
        timer = [e["type"] for e in out if e["payload"].get("tool") == t]
        assert timer == ["tool_start", "tool_result"]
    final = out[-1]["payload"]
    case = final["founder_case"]
    assert (case["pincode"], case["area_type"], case["area_source"]) == (
        "271831",
        "rural_aspirational",
        "curated_pin",
    )
    cards = [final["turn"]["proposal"], *final["proposals"]]
    assert all(cards) and len({c["proposal_id"] for c in cards}) == len(cards)
    assert any(c.get("office_locator") for c in cards)
    assert any(c.get("schemes") for c in cards)
    plan = next(c["profit_plan"] for c in cards if c.get("profit_plan"))
    assert (
        Decimal(plan["selling_price_per_unit_inr"]),
        Decimal(plan["unit_cost_inr"]),
        plan["units_per_day"],
    ) == (50, 35, 20)
    assert Decimal(plan["actual_profit_inr"]) == Decimal("300.00")


async def test_hidden_amounts_in_whole_stream(api_client):
    marker = "8432.75"
    out = await post_stream(
        api_client,
        message=f"My price is ₹{marker}. Show me a profit plan.",
        language_code="en",
        hide_amounts=True,
    )
    serialized = json.dumps(out, ensure_ascii=False)
    assert marker not in serialized and "8,432" not in serialized and "₹" not in serialized
    final = out[-1]["payload"]
    assert final["turn"].get("proposal") is None and not final.get("proposals")


async def test_private_id_never_leaves_stream_or_rehearsal(api_client, monkeypatch):
    from app.services.cofounder import orchestrator as brain

    monkeypatch.setattr(brain, "get_llm_gateway", forbidden)
    # Construct a syntactically representative, wholly synthetic test token in memory.
    token = "ZZZPZ" + str(9000 + 123) + "Z"
    out = await post_stream(api_client, message=f"Put {token} in my note.", language_code="en")
    assert token not in json.dumps(out)
    rehearsal = await api_client.post(
        f"{BASE}/rehearse",
        json={
            "role": "csc",
            "step": 2,
            "language_code": "en",
            "utterance": f"Put {token} in my note.",
        },
    )
    assert rehearsal.status_code == 200 and token not in rehearsal.text


@pytest.mark.parametrize(("lang", "role"), [("te", "block_nrlm"), ("hi", "csc"), ("en", "bank")])
async def test_three_rehearsal_steps_are_localized_and_read_only(
    api_client, monkeypatch, lang, role
):
    from app.api.v1 import cofounder as api
    from app.services.cofounder import orchestrator as brain
    from app.services.cofounder import rehearsal

    monkeypatch.setattr(brain, "get_llm_gateway", forbidden)
    monkeypatch.setattr(api, "founder_rls_transaction", forbidden)
    # Exercise the prior CI collision: this opaque UUID happens to contain "8432".
    opaque_id = UUID("cb25ae84-3256-4739-9724-0937d9eebbe4")
    monkeypatch.setattr(rehearsal, "uuid4", lambda: opaque_id)
    prompts = []
    for step in (1, 2, 3):
        r = await api_client.post(
            f"{BASE}/rehearse",
            json={
                "role": role,
                "step": step,
                "language_code": lang,
                "hide_amounts": True,
                "active_business": {"business_key": "home_tiffin", "startup_budget_inr": "8432.75"},
            },
        )
        assert r.status_code == 200
        data = r.json()
        assert data.pop("turn_id") == f"practice_{opaque_id.hex}"
        assert data["role"] == role and data["step"] == step
        assert data["complete"] is (step == 3) and data["next_step"] == (
            None if step == 3 else step + 1
        )
        for key in ("prompt", "coaching_tip", "anti_scam_tip"):
            assert LOCALES[lang][1].search(data[key])
        remaining_payload = json.dumps(data, ensure_ascii=False)
        assert "8432" not in remaining_payload and "8,432" not in remaining_payload
        prompts.append(data["prompt"])
    assert len(set(prompts)) == 3
    cancel = await api_client.post(
        f"{BASE}/rehearse",
        json={"role": role, "step": 2, "language_code": lang, "utterance": LOCALES[lang][0]},
    )
    assert cancel.status_code == 200
    assert cancel.json()["complete"] is True and cancel.json()["next_step"] is None


class Wire:
    """Real incremental ASGI send capture; ASGITransport buffers a complete HTTP body."""

    def __init__(self):
        self.chunks = []
        self.first = asyncio.Event()
        self.disconnected = asyncio.Event()
        self.request_sent = False
        self.status = None

    async def receive(self):
        if not self.request_sent:
            self.request_sent = True
            body = json.dumps(
                {"message": "I am good at cooking, help me start.", "language_code": "en"}
            ).encode()
            return {"type": "http.request", "body": body, "more_body": False}
        await self.disconnected.wait()
        return {"type": "http.disconnect"}

    async def send(self, message):
        if message["type"] == "http.response.start":
            self.status = message["status"]
        if message["type"] == "http.response.body" and message.get("body"):
            self.chunks.append(message["body"])
            if b"\n\n" in b"".join(self.chunks).replace(b"\r\n", b"\n"):
                self.first.set()

    async def run(self):
        path = f"{BASE}/stream"
        await create_app()(
            {
                "type": "http",
                "asgi": {"version": "3.0", "spec_version": "2.4"},
                "http_version": "1.1",
                "scheme": "http",
                "method": "POST",
                "path": path,
                "raw_path": path.encode(),
                "root_path": "",
                "query_string": b"",
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"accept", b"text/event-stream"),
                ],
                "client": ("127.0.0.1", 42102),
                "server": ("testserver", 80),
            },
            self.receive,
            self.send,
        )


@pytest.mark.parametrize("ending", ["ok", "error", "timeout", "abort", "disconnect"])
async def test_first_frame_precedes_slow_work_and_single_terminal(monkeypatch, ending):
    from app.services.cofounder import streaming

    real_work = streaming.run_cofounder_turn
    release, entered, finished = asyncio.Event(), asyncio.Event(), asyncio.Event()
    secret_error = "private QA error sentinel"

    async def slow(*args, **kwargs):
        entered.set()
        try:
            await release.wait()
            if ending == "error":
                raise RuntimeError(secret_error)
            return await real_work(*args, **kwargs)
        finally:
            finished.set()

    monkeypatch.setattr(streaming, "run_cofounder_turn", slow)
    if ending == "timeout":
        monkeypatch.setattr(streaming, "TURN_TIMEOUT_S", 0.4)
    wire = Wire()
    task = asyncio.create_task(wire.run())
    try:
        await asyncio.wait_for(wire.first.wait(), 5)
        assert wire.status == 200
        first = b"".join(wire.chunks)
        assert b"stage_update" in first and b"final_turn" not in first
        await asyncio.wait_for(entered.wait(), 4)
        if ending == "disconnect":
            wire.disconnected.set()
            await asyncio.wait_for(task, 4)
            await asyncio.wait_for(finished.wait(), 3)
            return
        if ending == "abort":
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
            await asyncio.wait_for(finished.wait(), 3)
            return
        if ending != "timeout":
            release.set()
        await asyncio.wait_for(task, 8)
        body = b"".join(wire.chunks)
        assert secret_error.encode() not in body
        final = frames(body)[-1]["payload"]
        if ending == "ok":
            assert final["turn"] and final.get("error") is None
        else:
            assert final["error"]["code"] == ("timed_out" if ending == "timeout" else "turn_failed")
            assert isinstance(final["error"]["retryable"], bool)
    finally:
        release.set()
        if not task.done():
            task.cancel()
        await asyncio.gather(task, return_exceptions=True)


@pytest.mark.parametrize("lang", LOCALES)
async def test_pdf_privacy_blocks_generation_before_any_render(api_client, monkeypatch, lang):
    from app.api.v1 import cofounder as api

    monkeypatch.setattr(api, "generate_action_packet_pdf", forbidden)
    r = await api_client.post(
        f"{BASE}/document-pdf",
        json={
            "hide_amounts": True,
            "language_code": lang,
            "doc_type": "loan_project_note",
            "business_title": "Synthetic venture",
            "startup_budget_inr": "8432.75",
        },
    )
    assert r.status_code == 403 and "application/json" in r.headers["content-type"]
    assert not r.content.startswith(b"%PDF") and "content-disposition" not in r.headers
    assert "8432" not in r.text


@pytest.mark.parametrize(
    ("message", "evidence"),
    [
        ("I can teach maths.", r"teach|tuition|tutor|student"),
        ("I can cook.", r"cook|tiffin|meal|food|snack"),
        ("I can grow mushrooms.", r"mushroom|grow"),
    ],
)
async def test_skill_only_idea_has_small_next_step_not_confirmed_sales(
    api_client, monkeypatch, message, evidence
):
    from app.api.v1 import cofounder as api

    monkeypatch.setattr(api, "founder_rls_transaction", forbidden)
    final = (await post_stream(api_client, message=message, language_code="en"))[-1]["payload"]
    turn, case = final["turn"], final["founder_case"]
    assert turn["intent"] == "explore_business"
    card = turn["proposal"]
    assert card["business_options"] and re.search(
        evidence, card["business_options"][0]["title"], re.I
    )
    option = card["business_options"][0]
    assert len(option["first_three_steps"]) >= 2 and all(
        x.strip() for x in option["first_three_steps"]
    )
    assert not card["money_drafts"]
    assert re.search(
        r"example|illustrative|unconfirmed|not confirmed",
        card["summary"] + " " + card["title"],
        re.I,
    )
    # Exploring an idea does not mean the founder validated demand, made a sale or saved a plan.
    assert (
        case["completed_stages"] == []
        and case["pincode"] is None
        and case["area_source"] == "unknown"
    )


async def test_guidance_first_sale_then_explicit_practice_approval(api_client, monkeypatch):
    from app.api.v1 import cofounder as api

    monkeypatch.setattr(api, "founder_rls_transaction", forbidden)
    active = {"business_key": "home_tiffin", "business_category": "food", "title": "Home tiffin"}
    # A draft pitch and acquisition steps help *test demand*, not claim a sale or send the pitch.
    final = (
        await post_stream(
            api_client,
            message="How do I set fees and get customers?",
            language_code="en",
            active_business=active,
        )
    )[-1]["payload"]
    guide = final["turn"]["proposal"]["playbook_guide"]
    assert guide["marketing_script"].strip() and len(guide["customer_acquisition_steps"]) >= 2
    assert final["founder_case"]["completed_stages"] == []
    # The founder reports an actual paid sale; it is still a preview, not a ledger transaction.
    final = (
        await post_stream(
            api_client,
            message="I sold two tiffins for ₹120.",
            language_code="en",
            active_business=active,
        )
    )[-1]["payload"]
    card = final["turn"]["proposal"]
    assert card["intent"] == "record_money"
    assert len(card["money_drafts"]) == 1
    draft = card["money_drafts"][0]
    assert draft["action_type"] == "sale" and Decimal(draft["amount_inr"]) == 120
    assert final["founder_case"]["completed_stages"] == []
    assert "approve" in (card["summary"] + " " + final["turn"]["assistant_reply"]).lower()
    # Practice approval is not a real owner-ledger write.
    data = {
        k: draft[k]
        for k in ("action_id", "action_type", "amount_inr", "item", "expires_at", "preview_hash")
        if k in draft
    }
    data["operation_id"] = "guest-practice-first-sale-1"
    approve = await api_client.post(
        f"{BASE}/apply",
        json={
            "apply_type": "money_entry",
            "language_code": "en",
            "practice_mode": True,
            "money_entry": data,
        },
    )
    assert approve.status_code == 200
    result = approve.json()
    assert (
        result["applied"] is True
        and result["persisted_remotely"] is False
        and result["transaction_id"] is None
    )


def voice_blob():
    """60 ms of synthetic silence; no personal recordings, real mic or external calls."""
    import io
    import wave

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        wav.writeframes(b"\0\0" * 960)
    return buf.getvalue()


@pytest.mark.parametrize("scenario", ["compound", "cancel", "personal-id", "hide", "asr-down"])
async def test_multipart_voice_sse_runs_asr_once_and_uses_guarded_pipeline(
    api_client, monkeypatch, scenario
):
    from types import SimpleNamespace

    from app.api.v1 import cofounder as api
    from app.services.cofounder import orchestrator as brain

    audio = voice_blob()
    token = "ZZZPZ" + str(9000 + 123) + "Z"
    private_error = "offline ASR diagnostic that must not reach the client"
    calls = []

    class SyntheticASR:
        provider_name = "synthetic-asr"

        async def transcribe(self, raw, *, language_hint, mime_type):
            calls.append((raw, language_hint, mime_type))
            if scenario == "asr-down":
                raise RuntimeError(private_error)
            utterance = {
                "compound": COMPOUND,
                "cancel": LOCALES["hi"][0],
                "personal-id": f"My ID is {token}.",
                "hide": "My selling price is ₹8432.75.",
            }[scenario]
            return SimpleNamespace(provider="synthetic-asr", transcript=utterance)

    monkeypatch.setattr(api, "get_speech_adapter", lambda **_: SyntheticASR())
    if scenario in {"personal-id", "cancel", "asr-down"}:
        monkeypatch.setattr(brain, "get_llm_gateway", forbidden)
    r = await api_client.post(
        f"{BASE}/voice-stream",
        files={"file": ("practice.wav", audio, "audio/wav")},
        data={
            "language_code": "hi" if scenario == "cancel" else "en",
            "hide_amounts": str(scenario == "hide").lower(),
        },
    )
    assert len(calls) == 1 and calls[0][0] == audio and calls[0][2] == "audio/wav"
    if scenario == "asr-down":
        assert r.status_code == 503 and "application/json" in r.headers["content-type"]
        assert private_error not in r.text
        return
    assert r.status_code == 200 and "text/event-stream" in r.headers["content-type"]
    out = frames(r.content)
    final = out[-1]["payload"]
    turn = final["turn"]
    assert token not in r.text
    if scenario == "compound":
        assert final["founder_case"]["pincode"] == "271831"
        assert {"location", "economics", "schemes"} <= {
            e["payload"]["tool"]
            for e in out
            if e["type"] == "tool_result" and e["payload"]["status"] == "ok"
        }
    elif scenario == "cancel":
        assert turn["intent"] == "cancel" and turn.get("proposal") is None
    elif scenario == "hide":
        assert not final["proposals"] and turn.get("proposal") is None and "8432.75" not in r.text
    else:
        assert turn["intent"] in {"clarify", "cancel"} and turn.get("proposal") is None


@pytest.mark.parametrize(
    ("issue", "status"),
    [
        ("empty", 422),
        ("unsupported", 415),
        ("too-large", 413),
        ("bad-context", 422),
        ("mock-audio", 503),
        ("no-consent", 403),
    ],
)
async def test_voice_preconditions_skip_asr_and_model(api_client, monkeypatch, issue, status):
    from types import SimpleNamespace

    from fastapi import HTTPException

    from app.api.v1 import cofounder as api
    from app.services.cofounder import orchestrator as brain

    monkeypatch.setattr(brain, "get_llm_gateway", forbidden)

    async def consent(_founder, _lang):
        if issue == "no-consent":
            raise HTTPException(status_code=403, detail="Consent required")

    monkeypatch.setattr(api, "_require_explicit_voice_consent", consent)
    monkeypatch.setattr(
        api,
        "get_speech_adapter",
        lambda **_: SimpleNamespace(provider_name="mock-qa", transcribe=forbidden),
    )
    clip = (
        b""
        if issue == "empty"
        else (b"\0" * (8 * 1024 * 1024 + 1) if issue == "too-large" else voice_blob())
    )
    data = {"language_code": "te"}
    if issue == "bad-context":
        data["history_json"] = "{"
    r = await api_client.post(
        f"{BASE}/voice-stream",
        data=data,
        files={
            "file": ("practice.wav", clip, "image/png" if issue == "unsupported" else "audio/wav")
        },
    )
    assert r.status_code == status and "application/json" in r.headers["content-type"]


@pytest.mark.parametrize(
    ("lang", "message"), [("hi", "मैंने दो टिफिन ₹120 में बेचे।"), ("te", "నేను రెండు టిఫిన్లు ₹120కి అమ్మాను.")]
)
async def test_first_sale_summary_in_native_script_is_preview_only(api_client, lang, message):
    final = (
        await post_stream(
            api_client,
            message=message,
            language_code=lang,
            active_business={"business_key": "home_tiffin", "business_category": "food"},
        )
    )[-1]["payload"]
    turn = final["turn"]
    assert turn["intent"] == "record_money" and LOCALES[lang][1].search(turn["assistant_reply"])
    (draft,) = turn["proposal"]["money_drafts"]
    assert draft["action_type"] == "sale" and Decimal(draft["amount_inr"]) == Decimal("120")
    assert final["founder_case"]["completed_stages"] == []


async def test_hypothetical_sale_never_creates_a_money_draft(api_client):
    final = (
        await post_stream(
            api_client,
            message="If I sold two tiffins for ₹120, what could I earn?",
            language_code="en",
            active_business={"business_key": "home_tiffin", "business_category": "food"},
        )
    )[-1]["payload"]
    assert final["turn"]["intent"] != "record_money"
    assert all(not c["money_drafts"] for c in [final["turn"]["proposal"], *final["proposals"]] if c)
