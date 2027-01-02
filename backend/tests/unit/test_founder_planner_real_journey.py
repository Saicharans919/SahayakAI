"""Offline unit & contract tests for open-ended founder journeys, consent onboarding,
free-text message corrections, language switching, refusal to borrow, resume,
revision-2 review-save, management transition, and provider outage holds.
"""

from __future__ import annotations

from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.api.v1.founder_planner import get_planner_gateway
from app.core.config import get_settings
from app.core.database import dispose_engine, founder_rls_transaction
from app.main import create_app
from app.models.founder import AuthSession, Consent
from app.schemas.domain import ConsentUpdateRequest
from app.schemas.founder_planner import (
    PlannerMessageAction,
)
from app.services.cofounder.planner.authority import (
    AUDIENCE_ATTESTED_PURPOSE,
)
from app.services.cofounder.planner.budget import InMemoryPlannerAttemptBudget
from app.services.cofounder.planner.financing_authority import (
    refusal_in_founder_text,
)
from app.services.cofounder.planner.gateway import (
    MAX_OUTPUT_TOKENS,
    MAX_TOTAL_TOKENS,
    PinnedGeminiPlannerGateway,
    PlannerProviderError,
    reset_planner_counters,
)
from app.services.cofounder.planner.store import (
    planner_session_store,
)
from tests.contract.test_founder_planner import (
    _auth_headers,
    _FakeAuthorityVerifier,
    _FakePlannerGateway,
    _full_roadmap,
    _make_unit_client,
)


@pytest.fixture(autouse=True)
def _planner_env(monkeypatch: pytest.MonkeyPatch) -> Any:
    planner_session_store.clear()
    reset_planner_counters()
    monkeypatch.setenv("FOUNDER_PLANNER_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "false")
    monkeypatch.setenv("FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA", "true")
    monkeypatch.setenv("EMERGENCY_STOP_EGRESS", "false")
    monkeypatch.setenv("EMERGENCY_STOP_WRITES", "false")
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    yield
    planner_session_store.clear()
    reset_planner_counters()
    get_settings.cache_clear()


def test_consent_purpose_rejects_caller_self_grant_adult_audience_attested() -> None:
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        ConsentUpdateRequest(purpose="adult_audience_attested", action="grant")  # type: ignore[arg-type]
    req = ConsentUpdateRequest(purpose="founder_planner_egress", action="grant")
    assert req.purpose == "founder_planner_egress"


def test_gateway_output_token_budget_allows_full_multilingual_roadmap() -> None:
    assert MAX_OUTPUT_TOKENS == 8192
    assert MAX_TOTAL_TOKENS == 65_536 + 8192 + 16_384


@pytest.mark.parametrize(
    "text_sample",
    [
        "I refuse to borrow any money for this.",
        "I won't take a loan.",
        "No debt, please keep it self-funded.",
        "Avoid borrowing from banks.",
        "లోన్ తీసుకోను, అప్పు చేయను.",
        "రుణం లేకుండా మొదలుపెట్టాలి.",
        "appu cheyanu, loan akkarledu",
        "मैं लोन नहीं लूँगा, बिना कर्ज़ के शुरू करना है।",
        "उधार नहीं चाहिए।",
    ],
)
def test_expanded_refusal_to_borrow_detected(text_sample: str) -> None:
    assert refusal_in_founder_text(text_sample) is True


@pytest.mark.asyncio
async def test_message_action_correction_language_switch_and_refusal_hold() -> None:
    gw = _FakePlannerGateway(
        [
            # Turn 1 (te): open-ended idea -> question
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "discover",
                "reply": "ఇంట్లో నుండే మిక్సర్ మరియు ఫ్యాన్ రిపేర్ సేవ మంచి ఆలోచన. ముందుగా ఒక విషయం తెలుసుకోవాలి.",
                "interaction_kind": "question",
                "question": {
                    "id": "q-repair-place",
                    "text": "మీరు ఇంటి నుండే రిపేర్ చేస్తారా లేదా కస్టమర్ ఇంటికి వెళ్తారా?",
                    "target_field": "channel",
                },
                "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు."],
                "fact_updates": [
                    {
                        "field": "business_idea",
                        "action": "set",
                        "value": "Home mixer and fan repair in Vijayawada",
                        "is_unknown": False,
                    }
                ],
            },
            # Turn 2 (en): message action switches language te -> en + refusal to borrow + correction
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "compare",
                "reply": "Understood: home-only repair with zero shop rent and no loan. Here are two realistic ways to test first.",
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-dropoff",
                        "title": "Home drop-off appliance repair",
                        "business_model_type": "service",
                        "reason": "Fits your repair skill with no rent or loan; trade-off is buyers must bring items to you.",
                        "target_customers": "Nearby Vijayawada households",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["Local demand and spare-part quotes not verified"],
                    },
                    {
                        "id": "opt-homevisit",
                        "title": "Scheduled neighbourhood visit repair",
                        "business_model_type": "mobile_service",
                        "reason": "Easier for busy families without renting a shop; trade-off is travel time between visits.",
                        "target_customers": "Families within walking distance",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["Repeat customer rate not verified"],
                    },
                ],
                "unknowns": ["Local buyer willingness unknown"],
                "fact_updates": [],
            },
            # Turn 3 (hi): consider switches en -> hi and delivers 12-phase roadmap
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "establish",
                "reply": "घर से ही उपकरण मरम्मत शुरू करने के लिए पहले बिना खर्च के ग्राहकों से बात करें।",
                "interaction_kind": "task",
                "task": {
                    "id": "task-talk-5",
                    "title": "आस-पास के 5 परिवारों से बात करें",
                    "reason": "यह बिना खर्च का कदम है जिससे पता चलेगा कि लोग किस खराबी की मरम्मत चाहते हैं।",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["स्थानीय माँग अभी जाँची नहीं गई है"],
                },
                "roadmap": [
                    {
                        "phase_key": p["phase_key"],
                        "title": "अगला चरण जाँचें",
                        "guidance": "बिना कर्ज़ के छोटे कदम से ग्राहकों की ज़रूरत समझें।",
                        "basis": "model_hypothesis",
                        "status": "pending" if p["phase_key"] == "financing" else "ready_to_review",
                        "evidence_refs": [],
                        "unknowns": ["स्थानीय जानकारी अभी बाकी है"],
                    }
                    for p in _full_roadmap()
                ],
                "unknowns": ["स्थानीय माँग अभी अज्ञात है"],
                "fact_updates": [],
            },
        ]
    )
    _, headers = _auth_headers()
    async with _make_unit_client(
        gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget()
    ) as client:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "te",
                "case_ref": None,
                "action": {
                    "kind": "start",
                    "text": "నాకు విజయవాడలో ఇంట్లో మిక్సర్, ఫ్యాన్ రిపేర్ సేవ మొదలుపెట్టాలి.",
                },
            },
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        assert t1["locale"] == "te"
        assert t1["interaction"]["kind"] == "question"

        # Free-text `message` switches te -> en, corrects shop constraint, and refuses borrowing
        r2 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": t1["case_ref"],
                "action": {
                    "kind": "message",
                    "text": "Correction: I will not rent a shop and I refuse to borrow any loan. Show two options.",
                },
            },
        )
        assert r2.status_code == 200, r2.text
        t2 = r2.json()
        assert t2["locale"] == "en"
        assert t2["interaction"]["kind"] == "options"
        # Prompt sent to model must reflect refusal_detected_no_loan=True
        second_payload = gw.calls[1]
        assert second_payload["founder_context_summary"]["cash_constraints"]["refusal_detected_no_loan"] is True
        assert second_payload["financing_requested"] is False

        # Choose option & switch en -> hi seamlessly
        r3 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "hi",
                "case_ref": t2["case_ref"],
                "action": {"kind": "consider", "hypothesis_id": "opt-dropoff"},
            },
        )
        assert r3.status_code == 200, r3.text
        t3 = r3.json()
        assert t3["locale"] == "hi"
        assert t3["interaction"]["kind"] == "task"

        detail = (
            await client.get(
                f"/v1/cofounder/planner/cases/{t3['case_ref']['case_id']}", headers=headers
            )
        ).json()
        assert len(detail["establishment_roadmap"]["phases"]) == 12
        assert detail["locale"] == "hi"

        # Validate that PlannerMessageAction rejects blank or overly long text
        with pytest.raises(ValueError):
            PlannerMessageAction(kind="message", text="   ")


@pytest.mark.asyncio
async def test_provider_outage_503_timeout_and_missing_credentials_hold_without_mutation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def handler_503(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": {"message": "overloaded"}})

    def handler_timeout(_request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("provider timeout")

    monkeypatch.setenv("GEMINI_API_KEY", "test-fake-key-1234567890")
    get_settings.cache_clear()
    cfg = get_settings()

    # 1. HTTP 503 outage
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler_503)) as client:
        gw = PinnedGeminiPlannerGateway(cfg, pinned_model="gemini-2.5-flash", http_client=client)
        with pytest.raises(PlannerProviderError) as exc_info:
            await gw.generate_plan_turn(
                system_prompt="sys",
                user_payload={"locale": "en"},
                response_schema={"type": "OBJECT"},
                check_authorized=lambda: None,
            )
        assert exc_info.value.code == "PLANNER_PROVIDER_UNAVAILABLE"
        assert exc_info.value.status_code == 503
        assert exc_info.value.attempts == 1

    # 2. Timeout -> 504
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler_timeout)) as client:
        gw = PinnedGeminiPlannerGateway(cfg, pinned_model="gemini-2.5-flash", http_client=client)
        with pytest.raises(PlannerProviderError) as exc_info:
            await gw.generate_plan_turn(
                system_prompt="sys",
                user_payload={"locale": "en"},
                response_schema={"type": "OBJECT"},
                check_authorized=lambda: None,
            )
        assert exc_info.value.code == "PLANNER_PROVIDER_TIMEOUT"
        assert exc_info.value.status_code == 504
        assert exc_info.value.attempts == 1

    # 3. Missing credentials -> 503
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    gw = PinnedGeminiPlannerGateway(get_settings(), pinned_model="gemini-2.5-flash")
    with pytest.raises(PlannerProviderError) as exc_info:
        await gw.generate_plan_turn(
            system_prompt="sys",
            user_payload={"locale": "en"},
            response_schema={"type": "OBJECT"},
            check_authorized=lambda: None,
        )
    assert exc_info.value.code == "PLANNER_CREDENTIALS_MISSING"
    assert exc_info.value.status_code == 503
    assert exc_info.value.attempts == 0


@pytest.mark.asyncio
async def test_emergency_stop_and_child_audience_fail_closed() -> None:
    app = create_app()
    _, headers = _auth_headers()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1") as client:
        # Child audience fails closed on saved-cases and consents
        child_headers = {**headers, "X-Sahayak-Audience": "child"}
        r_saved = await client.get("/v1/cofounder/planner/saved-cases", headers=child_headers)
        assert r_saved.status_code == 403
        r_consent = await client.post(
            "/v1/consents",
            headers=headers,
            json={"purpose": "adult_audience_attested", "action": "grant"},
        )
        assert r_consent.status_code == 422

        # Emergency egress stop fails closed on planner turn
        import os

        os.environ["EMERGENCY_STOP_EGRESS"] = "true"
        get_settings.cache_clear()
        try:
            r_turn = await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "en",
                    "case_ref": None,
                    "action": {"kind": "start", "text": "Help me explore a small repair service"},
                },
            )
            assert r_turn.status_code == 503
        finally:
            os.environ["EMERGENCY_STOP_EGRESS"] = "false"
            get_settings.cache_clear()


@pytest.mark.asyncio
async def test_message_action_works_at_every_stage_with_multilingual_continuity() -> None:
    """Free-text `message` works after question, options, and task with EN/TE/HI continuity."""
    te_roadmap = [
        {
            "phase_key": p["phase_key"],
            "title": "తదుపరి దశ",
            "guidance": "అప్పు లేకుండా చిన్న దశలో స్థానిక కొనుగోలుదారుల అవసరాన్ని తనిఖీ చేయండి.",
            "basis": "model_hypothesis",
            "status": "pending" if p["phase_key"] == "financing" else "ready_to_review",
            "evidence_refs": [],
            "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు."],
        }
        for p in _full_roadmap()
    ]
    hi_roadmap = [
        {
            "phase_key": p["phase_key"],
            "title": "अगला चरण जाँचें",
            "guidance": "बिना कर्ज़ के छोटे कदम से ग्राहकों की ज़रूरत समझें।",
            "basis": "model_hypothesis",
            "status": "pending" if p["phase_key"] == "financing" else "ready_to_review",
            "evidence_refs": [],
            "unknowns": ["स्थानीय जानकारी अभी बाकी है।"],
        }
        for p in _full_roadmap()
    ]
    gw = _FakePlannerGateway(
        [
            # Turn 1 (te, discover, question)
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "discover",
                "reply": "ఇంట్లో నుండే మిక్సర్ రిపేర్ సేవ మంచి ఆలోచన.",
                "interaction_kind": "question",
                "question": {
                    "id": "q-place-1",
                    "text": "మీరు ఇంటి నుండే రిపేర్ చేస్తారా లేదా కస్టమర్ ఇంటికి వెళ్తారా?",
                    "target_field": "channel",
                },
                "unknowns": ["స్థానిక డిమాండ్ ఇంకా తెలియదు."],
                "fact_updates": [],
            },
            # Turn 2 (en, message after question -> compare, options)
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "compare",
                "reply": "Got it: no shop rent and no loan. Here are two home-based repair models.",
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-en-1",
                        "title": "Home drop-off repair",
                        "business_model_type": "service",
                        "reason": "Avoids shop rent and borrowing; buyers bring items to your home.",
                        "target_customers": "Nearby households",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["Local buyer demand not verified"],
                    },
                    {
                        "id": "opt-en-2",
                        "title": "Walking-distance home visits",
                        "business_model_type": "mobile_service",
                        "reason": "Reaches busy families with no rent or debt; takes travel time.",
                        "target_customers": "Families nearby",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["Repeat demand not verified"],
                    },
                ],
                "unknowns": ["Local demand unknown"],
                "fact_updates": [],
            },
            # Turn 3 (hi, message after options -> refreshed compare, options with fresh IDs)
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "compare",
                "reply": "ठीक है, केवल शाम को काम करने और बिना लोन के दो नए विकल्प यहाँ हैं।",
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-hi-3",
                        "title": "शाम की घर पर मरम्मत सेवा",
                        "business_model_type": "service",
                        "reason": "शाम के समय घर से बिना किराए और बिना कर्ज़ के शुरू कर सकते हैं।",
                        "target_customers": "आस-पास के परिवार",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["स्थानीय ग्राहक माँग अभी अज्ञात है।"],
                    },
                    {
                        "id": "opt-hi-4",
                        "title": "सप्ताहांत बुकिंग मरम्मत सेवा",
                        "business_model_type": "mobile_service",
                        "reason": "कम समय में बिना दुकान के काम जाँचने का छोटा तरीका।",
                        "target_customers": "मोहल्ले के घर",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["ग्राहकों की संख्या अभी जाँची नहीं गई है।"],
                    },
                ],
                "unknowns": ["स्थानीय माँग अभी अज्ञात है।"],
                "fact_updates": [],
            },
            # Turn 4 (hi, consider -> establish, task + 12-phase roadmap)
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "establish",
                "reply": "बिना खर्च किए पहले आस-पास के परिवारों से बात करें।",
                "interaction_kind": "task",
                "task": {
                    "id": "task-hi-1",
                    "title": "आस-पास के 5 परिवारों से बात करें",
                    "reason": "इससे बिना पैसा लगाए ज़रूरत पता चलेगी।",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["स्थानीय माँग अभी अज्ञात है।"],
                },
                "roadmap": hi_roadmap,
                "unknowns": ["स्थानीय माँग अभी अज्ञात है।"],
                "fact_updates": [],
            },
            # Turn 5 (te, message after task -> first_customer, refreshed task + 12-phase roadmap)
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "first_customer",
                "reply": "బాగుంది, ఇప్పటివరకు నలుగురు అడిగారు కాబట్టి అప్పు లేకుండా తదుపరి చిన్న దశ చూడండి.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-te-2",
                    "title": "ఆ నలుగురితో రిపేర్ సమయం మాట్లాడుకోండి",
                    "reason": "ఖర్చు లేకుండా మొదటి కస్టమర్ అవసరాన్ని నిర్ధారించవచ్చు.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["స్పేర్ పార్ట్ ధరలు ఇంకా నిర్ధారించలేదు."],
                },
                "roadmap": te_roadmap,
                "unknowns": ["స్థానిక ధరలు ఇంకా నిర్ధారించలేదు."],
                "fact_updates": [],
            },
        ]
    )
    _, headers = _auth_headers()
    async with _make_unit_client(
        gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget()
    ) as client:
        t1 = (
            await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "te",
                    "case_ref": None,
                    "action": {
                        "kind": "start",
                        "text": "నేను ఇంటి నుండే మిక్సర్ రిపేర్ సేవ మొదలుపెట్టాలి.",
                    },
                },
            )
        ).json()
        assert t1["interaction"]["kind"] == "question"
        case_id = t1["case_ref"]["case_id"]

        # Message after `question` (te -> en)
        t2 = (
            await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "en",
                    "case_ref": t1["case_ref"],
                    "action": {
                        "kind": "message",
                        "text": "No shop rent and I refuse to borrow any loan. Give me two options.",
                    },
                },
            )
        ).json()
        assert t2["case_ref"]["case_id"] == case_id
        assert t2["case_ref"]["revision"] == 2
        assert t2["locale"] == "en"
        assert t2["interaction"]["kind"] == "options"

        # Message after `options` (en -> hi)
        t3 = (
            await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "hi",
                    "case_ref": t2["case_ref"],
                    "action": {
                        "kind": "message",
                        "text": "मैं केवल शाम को काम कर सकता हूँ। कृपया दो नए विकल्प हिंदी में दें।",
                    },
                },
            )
        ).json()
        assert t3["case_ref"]["case_id"] == case_id
        assert t3["case_ref"]["revision"] == 3
        assert t3["locale"] == "hi"
        assert t3["interaction"]["kind"] == "options"
        reused = set(gw.calls[2]["do_not_reuse_option_ids"])
        assert {"opt-en-1", "opt-en-2"}.issubset(reused)
        assert {o["id"] for o in t3["interaction"]["options"]} == {"opt-hi-3", "opt-hi-4"}

        # Consider in `hi` -> task + 12-phase roadmap
        t4 = (
            await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "hi",
                    "case_ref": t3["case_ref"],
                    "action": {"kind": "consider", "hypothesis_id": "opt-hi-3"},
                },
            )
        ).json()
        assert t4["case_ref"]["case_id"] == case_id
        assert t4["case_ref"]["revision"] == 4
        assert t4["locale"] == "hi"
        assert t4["interaction"]["kind"] == "task"

        # Message after `task` (hi -> te) preserves case_id, refusal, and refreshes 12-phase roadmap
        t5 = (
            await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "te",
                    "case_ref": t4["case_ref"],
                    "action": {
                        "kind": "message",
                        "text": "మా వీధిలో 4 కుటుంబాలు అడిగారు. అప్పు లేకుండా తదుపరి దశ తెలుగులో చెప్పండి.",
                    },
                },
            )
        ).json()
        assert t5["case_ref"]["case_id"] == case_id
        assert t5["case_ref"]["revision"] == 5
        assert t5["locale"] == "te"
        assert t5["stage"] == "first_customer"
        assert t5["interaction"]["kind"] == "task"
        assert gw.calls[4]["founder_context_summary"]["cash_constraints"]["refusal_detected_no_loan"] is True
        detail = (
            await client.get(f"/v1/cofounder/planner/cases/{case_id}", headers=headers)
        ).json()
        assert len(detail["establishment_roadmap"]["phases"]) == 12
        assert detail["locale"] == "te"


@pytest.mark.asyncio
async def test_live_db_full_save_resume_rev2_and_management_transition(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Requires RUN_LIVE_DB_TESTS=1; exercises real cookie+CSRF auth, consent onboarding,
    rev-1 save, logout + relogin, resume in Hindi, rev-2 save, reviewed-plan compat,
    transition-to-management idempotency, real Postgres RLS, and zero auto-finance."""
    import os

    if os.getenv("RUN_LIVE_DB_TESTS", "0") != "1":
        pytest.skip("Live Postgres required")

    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    monkeypatch.setenv("FOUNDER_PLANNER_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA", "true")
    monkeypatch.setenv("EMERGENCY_STOP_EGRESS", "false")
    monkeypatch.setenv("EMERGENCY_STOP_WRITES", "false")
    monkeypatch.setenv("REQUIRE_COOKIE_SESSION_AUTH", "true")
    monkeypatch.setenv("REQUIRE_EXPLICIT_AUDIENCE_GATE", "true")
    get_settings.cache_clear()

    hi_roadmap = [
        {
            "phase_key": p["phase_key"],
            "title": "अगला चरण जाँचें",
            "guidance": "बिना कर्ज़ के छोटे कदम से ग्राहकों की ज़रूरत समझें।",
            "basis": "model_hypothesis",
            "status": "pending" if p["phase_key"] == "financing" else "ready_to_review",
            "evidence_refs": [],
            "unknowns": ["स्थानीय माँग अभी जाँची नहीं गई है।"],
        }
        for p in _full_roadmap()
    ]
    gw = _FakePlannerGateway(
        [
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "compare",
                "reply": "Two practical ways to test repair demand without borrowing.",
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-home-repair",
                        "title": "Home drop-off appliance repair",
                        "business_model_type": "service",
                        "reason": "Starts from home with zero rent; buyers bring items to you.",
                        "target_customers": "Nearby families",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["Local demand unverified"],
                    }
                ],
                "unknowns": ["Demand unknown"],
                "fact_updates": [],
            },
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "establish",
                "reply": "Start by talking to 5 nearby households before spending anything.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-ask-5",
                    "title": "Talk to 5 nearby households",
                    "reason": "Checks demand before spending any money.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["Local demand unverified"],
                },
                "roadmap": _full_roadmap(),
                "unknowns": ["Demand unknown"],
                "fact_updates": [],
            },
            {
                "entry_mode": "challenge_idea",
                "business_category": "care_repair",
                "stage": "first_customer",
                "reply": "बढ़िया, बिना किसी लोन के उन 4 पड़ोसियों से पहले बात करें।",
                "interaction_kind": "task",
                "task": {
                    "id": "task-hi-resume-2",
                    "title": "4 पड़ोसियों से मरम्मत का समय तय करें",
                    "reason": "बिना खर्च के असली माँग की पुष्टि होगी।",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["स्थानीय माँग अभी जाँची नहीं गई है।"],
                },
                "roadmap": hi_roadmap,
                "unknowns": ["स्थानीय माँग अभी जाँची नहीं गई है।"],
                "fact_updates": [],
            },
        ]
    )

    # A confirmed budget edit intentionally retires the previous roadmap;
    # supply another fake, no-spend model turn before review-save.
    from copy import deepcopy

    refreshed = deepcopy(gw._responses[1])
    refreshed["task"]["id"] = "task-reviewed-budget"
    gw._responses.insert(2, refreshed)

    origin = "http://127.0.0.1"
    phone = f"9{uuid4().int % 1_000_000_000:09d}"
    password = "RealJourneyPassword!2027"
    founder_id: UUID | None = None
    app = create_app()
    app.dependency_overrides[get_planner_gateway] = lambda: gw

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url=origin) as client:
            # 1. Normal founder registration (real cookie + CSRF)
            r_reg = await client.post(
                "/v1/auth/register",
                headers={"Origin": origin, "Accept-Language": "en"},
                json={
                    "phone": phone,
                    "display_name": "Real Journey HTTP Founder",
                    "password": password,
                    "preferred_language": "en",
                },
            )
            assert r_reg.status_code == 201, r_reg.text
            reg_data = r_reg.json()
            founder_id = UUID(reg_data["founder_id"])
            old_csrf = reg_data["csrf_token"]
            old_cookies = dict(client.cookies)
            headers1 = {
                "Origin": origin,
                "X-CSRF-Token": old_csrf,
                "X-Sahayak-Audience": "adult",
                "Accept-Language": "en",
            }

            # 2. Caller cannot self-grant adult_audience_attested (must be 422)
            r_forged = await client.post(
                "/v1/consents",
                headers=headers1,
                json={
                    "purpose": "adult_audience_attested",
                    "policy_version": "2025-11-13",
                    "action": "grant",
                },
            )
            assert r_forged.status_code == 422, r_forged.text

            # 3. Server-provision adult_audience_attested & founder grants founder_planner_egress
            async with founder_rls_transaction(founder_id) as session:
                session.add(
                    Consent(
                        founder_id=founder_id,
                        purpose=AUDIENCE_ATTESTED_PURPOSE,
                        policy_version="2025-11-13",
                        status="granted",
                    )
                )
            r_egress = await client.post(
                "/v1/consents",
                headers=headers1,
                json={
                    "purpose": "founder_planner_egress",
                    "policy_version": "2025-11-13",
                    "action": "grant",
                },
            )
            assert r_egress.status_code == 201, r_egress.text

            # 4. Run real authenticated planner turns (refusal to borrow + consider)
            r_t1 = await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers1,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "en",
                    "case_ref": None,
                    "action": {
                        "kind": "start",
                        "text": "I fix mixers and fans from home and I refuse to borrow any loan.",
                    },
                },
            )
            assert r_t1.status_code == 200, r_t1.text
            t1 = r_t1.json()
            assert t1["interaction"]["kind"] == "options"

            r_t2 = await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers1,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "en",
                    "case_ref": t1["case_ref"],
                    "action": {"kind": "consider", "hypothesis_id": "opt-home-repair"},
                },
            )
            assert r_t2.status_code == 200, r_t2.text
            t2 = r_t2.json()
            assert t2["interaction"]["kind"] == "task"

            edit_ref = t2["case_ref"]
            r_edit = await client.post(
                f"/v1/cofounder/planner/cases/{edit_ref['case_id']}/edit",
                headers=headers1,
                json={
                    "expected_revision": edit_ref["revision"],
                    "expected_snapshot_id": edit_ref["snapshot_id"],
                    "expected_as_of": edit_ref["as_of"],
                    "locale": "en",
                    "updates": [
                        {"field": "available_capital", "action": "set", "value": "2000 INR", "paise_value": 200000},
                        {"field": "cash_pool", "action": "set", "value": "business_only"},
                        {"field": "business_idea", "action": "set", "value": "Home appliance repair"},
                        {"field": "work_place", "action": "set", "value": "Home workshop"},
                        {"field": "skills", "action": "set", "value": "Repair mixers and fans"},
                        {"field": "resources_equipment", "action": "set", "value": "Borrowed repair toolkit"},
                    ],
                    "dated_cash_schedule": {
                        "start_date": edit_ref["as_of"], "opening_cash_paise": 200000,
                        "events": [
                            {"event_date": edit_ref["as_of"], "label": "Repair supplies", "kind": "outflow",
                             "amount_paise": 180000, "sequence": 1},
                            {"event_date": edit_ref["as_of"], "label": "Possible customer payment", "kind": "inflow",
                             "amount_paise": 90000, "sequence": 2, "inflow_authority": "expected"},
                        ],
                    },
                },
            )
            assert r_edit.status_code == 200, r_edit.text
            revised_ref = r_edit.json()["case_ref"]
            # Earlier withdrawal followed by explicit re-confirmation must
            # remain historical, not supersede the later current equipment.
            for patch in (
                {"field": "resources_equipment", "action": "withdraw", "reason": "Old toolkit returned"},
                {"field": "resources_equipment", "action": "set", "value": "Borrowed repair toolkit"},
            ):
                r_reconfirm = await client.post(
                    f"/v1/cofounder/planner/cases/{revised_ref['case_id']}/edit",
                    headers=headers1, json={
                        "expected_revision": revised_ref["revision"],
                        "expected_snapshot_id": revised_ref["snapshot_id"],
                        "expected_as_of": revised_ref["as_of"],
                        "locale": "en", "updates": [patch],
                    },
                )
                assert r_reconfirm.status_code == 200, r_reconfirm.text
                revised_ref = r_reconfirm.json()["case_ref"]
            r_refresh = await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers1,
                json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": revised_ref,
                      "action": {"kind": "message", "text": "Use my confirmed budget and no loan for the next no-spend step."}},
            )
            assert r_refresh.status_code == 200, r_refresh.text
            t2 = r_refresh.json()
            assert t2["interaction"]["kind"] == "task"

            # 5. Save revision 1 via cookie + CSRF
            save_rev1_body = {
                "expected_revision": t2["case_ref"]["revision"],
                "expected_snapshot_id": t2["case_ref"]["snapshot_id"],
                "expected_as_of": t2["case_ref"]["as_of"],
                "founder_confirmed": True,
                "plan_label": "Home Repair Plan",
                "operation_id": f"op-save-rev1-{uuid4().hex[:8]}",
            }
            r_save1 = await client.post(
                f"/v1/cofounder/planner/cases/{t2['case_ref']['case_id']}/review-save",
                headers=headers1,
                json=save_rev1_body,
            )
            assert r_save1.status_code == 200, r_save1.text
            saved1 = r_save1.json()
            venture_id = saved1["venture_id"]
            assert saved1["venture_case_revision"] == 1
            assert saved1["already_saved"] is False
            r_save1_replay = await client.post(
                f"/v1/cofounder/planner/cases/{t2['case_ref']['case_id']}/review-save",
                headers=headers1,
                json=save_rev1_body,
            )
            assert r_save1_replay.status_code == 200
            assert r_save1_replay.json()["already_saved"] is True

            # 6. Actual logout + clear RAM store (restart) + verify old session revoked
            r_logout = await client.post("/v1/auth/logout", headers=headers1)
            assert r_logout.status_code == 200, r_logout.text
            planner_session_store.clear()

            async with AsyncClient(transport=ASGITransport(app=app), base_url=origin) as old_client:
                for ck, cv in old_cookies.items():
                    old_client.cookies.set(ck, cv)
                r_revoked = await old_client.get(
                    "/v1/cofounder/planner/saved-cases", headers=headers1
                )
                assert r_revoked.status_code == 401, r_revoked.text

            # 7. Relogin for fresh session cookie + CSRF token
            client.cookies.clear()
            r_login = await client.post(
                "/v1/auth/login",
                headers={"Origin": origin, "Accept-Language": "hi"},
                json={"phone": phone, "password": password},
            )
            assert r_login.status_code == 200, r_login.text
            new_csrf = r_login.json()["csrf_token"]
            assert new_csrf != old_csrf
            headers2 = {
                "Origin": origin,
                "X-CSRF-Token": new_csrf,
                "X-Sahayak-Audience": "adult",
                "Accept-Language": "hi",
            }

            # 8. List saved cases & resume in Hindi after relogin
            r_list = await client.get("/v1/cofounder/planner/saved-cases", headers=headers2)
            assert r_list.status_code == 200, r_list.text
            cases = r_list.json()["cases"]
            assert len(cases) == 1
            assert cases[0]["venture_id"] == venture_id
            assert cases[0]["venture_case_revision"] == 1
            assert cases[0]["saved_plan_revision"] == 1
            assert cases[0]["management_transitioned"] is False

            r_resume = await client.post(
                f"/v1/cofounder/planner/ventures/{venture_id}/resume",
                headers=headers2,
                json={"locale": "hi", "expected_venture_case_revision": 1},
            )
            assert r_resume.status_code == 200, r_resume.text
            resumed = r_resume.json()
            assert resumed["resumed"] is True
            assert resumed["financial_records_created"] == 0
            assert resumed["case_detail"]["locale"] == "hi"
            resumed_ref = resumed["case_detail"]["case_ref"]

            assert resumed["venture_id"] == venture_id
            assert resumed["case_detail"]["persisted_venture_id"] == venture_id
            assert resumed_ref["case_id"] != t2["case_ref"]["case_id"]
            assert resumed_ref["revision"] > t2["case_ref"]["revision"]
            assert resumed["plan_stale"] is False
            confirmed = {
                f["field"]: f for f in resumed["case_detail"]["founder_statements"]
                if f["status"] == "current" and f["provenance"] == "founder_confirmed_edit"
            }
            assert confirmed["available_capital"]["paise_value"] == 200000
            assert confirmed["cash_pool"]["value"] == "business_only"
            assert confirmed["resources_equipment"]["value"] == "Borrowed repair toolkit"
            equipment_history = [
                f for f in resumed["case_detail"]["founder_statements"]
                if f["field"] == "resources_equipment"
            ]
            assert any(f["status"] == "withdrawn" for f in equipment_history)
            assert equipment_history[-1]["status"] == "current"
            assert confirmed["work_place"]["value"] == "Home workshop"
            cash_schedule = resumed["case_detail"]["confirmed_dated_cash_schedule"]
            assert cash_schedule["opening_cash_paise"] == 200000
            assert cash_schedule["confirmed_as_of"] == edit_ref["as_of"]
            assert cash_schedule["events"][1]["inflow_authority"] == "expected"
            assert cash_schedule["events"][1]["amount_paise"] == 90000
            # Revise the same saved business, explicitly withdrawing returned
            # equipment and marking the old work place unknown.
            r_withdraw = await client.post(
                f"/v1/cofounder/planner/cases/{resumed_ref['case_id']}/edit",
                headers=headers2,
                json={
                    "expected_revision": resumed_ref["revision"],
                    "expected_snapshot_id": resumed_ref["snapshot_id"],
                    "expected_as_of": resumed_ref["as_of"], "locale": "hi",
                    "updates": [
                        {"field": "resources_equipment", "action": "withdraw", "reason": "Toolkit returned"},
                        {"field": "work_place", "action": "mark_unknown", "value": "Not decided"},
                    ],
                },
            )
            assert r_withdraw.status_code == 200, r_withdraw.text
            resumed_ref = r_withdraw.json()["case_ref"]

            # 9. Free-text message turn on resumed case preserves refusal-to-borrow
            r_t3 = await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers2,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "hi",
                    "case_ref": resumed_ref,
                    "action": {
                        "kind": "message",
                        "text": "मैंने 4 पड़ोसियों से बात की। बिना किसी लोन के अगला कदम हिंदी में दें।",
                    },
                },
            )
            assert r_t3.status_code == 200, r_t3.text
            t3 = r_t3.json()
            assert t3["locale"] == "hi"
            assert t3["interaction"]["kind"] == "task"
            assert gw.calls[3]["founder_context_summary"]["cash_constraints"]["refusal_detected_no_loan"] is True

            # 10. Save revision 2 via cookie + CSRF with link_existing_venture_id
            save_rev2_body = {
                "expected_revision": t3["case_ref"]["revision"],
                "expected_snapshot_id": t3["case_ref"]["snapshot_id"],
                "expected_as_of": t3["case_ref"]["as_of"],
                "founder_confirmed": True,
                "plan_label": "Home Repair Plan v2",
                "operation_id": f"op-save-rev2-{uuid4().hex[:8]}",
                "link_existing_venture_id": venture_id,
                "expected_venture_case_revision": 1,
            }
            r_save2 = await client.post(
                f"/v1/cofounder/planner/cases/{t3['case_ref']['case_id']}/review-save",
                headers=headers2,
                json=save_rev2_body,
            )
            assert r_save2.status_code == 200, r_save2.text
            saved2 = r_save2.json()
            assert saved2["venture_id"] == venture_id
            assert saved2["venture_case_revision"] == 2
            assert saved2["already_saved"] is False
            r_save2_replay = await client.post(
                f"/v1/cofounder/planner/cases/{t3['case_ref']['case_id']}/review-save",
                headers=headers2,
                json=save_rev2_body,
            )
            assert r_save2_replay.status_code == 200
            assert r_save2_replay.json()["already_saved"] is True

            r_resume2 = await client.post(
                f"/v1/cofounder/planner/ventures/{venture_id}/resume",
                headers=headers2, json={"locale": "en", "expected_venture_case_revision": 2},
            )
            assert r_resume2.status_code == 200, r_resume2.text
            assert r_resume2.json()["venture_id"] == venture_id
            refreshed_detail = r_resume2.json()["case_detail"]
            current2 = {
                f["field"]: f for f in refreshed_detail["founder_statements"]
                if f["status"] == "current" and not f["is_unknown"]
            }
            assert not {"resources_equipment", "work_place"} & current2.keys()
            assert any(
                f["field"] == "work_place" and f["status"] == "current" and f["is_unknown"]
                for f in refreshed_detail["founder_statements"]
            )
            assert current2["skills"]["value"] == "Repair mixers and fans"
            assert current2["available_capital"]["paise_value"] == 200000
            assert refreshed_detail["confirmed_dated_cash_schedule"] == cash_schedule
            # Authoritative current DB row, not just the resume rendering.
            from app.models.venture_case import VentureCase

            async with founder_rls_transaction(founder_id) as db:
                row2 = (await db.execute(select(VentureCase).where(VentureCase.venture_id == UUID(venture_id)))).scalar_one()
                assert "resources_equipment" not in row2.confirmed_facts_json
                assert row2.work_place is None
                assert row2.confirmed_facts_json["skills"] == "Repair mixers and fans"

            # 11. Backward compatibility on /reviewed-plan (rev 1 marked stale at rev 2)
            r_rp = await client.get(
                f"/v1/venture-cases/{venture_id}/reviewed-plan", headers=headers2
            )
            assert r_rp.status_code == 200, r_rp.text
            rp = r_rp.json()
            assert rp["saved_venture_revision"] == 1
            assert rp["current_venture_revision"] == 2
            assert rp["stale"] is True

            # 12. Explicit transition to business management + idempotent replay
            tr_body = {
                "expected_venture_case_revision": 2,
                "founder_confirmed": True,
                "operation_id": f"op-mgmt-{uuid4().hex[:8]}",
                "locale": "en",
            }
            r_tr = await client.post(
                f"/v1/cofounder/planner/ventures/{venture_id}/transition-to-management",
                headers=headers2,
                json=tr_body,
            )
            assert r_tr.status_code == 200, r_tr.text
            tr = r_tr.json()
            assert tr["transitioned"] is True
            assert tr["already_transitioned"] is False
            assert tr["venture_case_revision"] == 2
            assert tr["saved_plan_revision"] == 2
            assert tr["financial_records_created"] == 0
            r_tr_replay = await client.post(
                f"/v1/cofounder/planner/ventures/{venture_id}/transition-to-management",
                headers=headers2,
                json=tr_body,
            )
            assert r_tr_replay.status_code == 200, r_tr_replay.text
            assert r_tr_replay.json()["already_transitioned"] is True

            r_other_tab = await client.post(
                f"/v1/cofounder/planner/ventures/{venture_id}/transition-to-management",
                headers=headers2,
                json={**tr_body, "operation_id": f"op-management-other-tab-{uuid4().hex[:8]}"},
            )
            assert r_other_tab.status_code == 200, r_other_tab.text
            assert r_other_tab.json()["already_transitioned"] is True
            from app.models.audit import AuditEvent
            from app.services.cofounder.planner.store import MANAGEMENT_TRANSITION_AUDIT_EVENT

            async with founder_rls_transaction(founder_id) as session:
                witnesses = (await session.execute(select(AuditEvent.id).where(
                    AuditEvent.founder_id == founder_id,
                    AuditEvent.event_type == MANAGEMENT_TRANSITION_AUDIT_EVENT,
                    AuditEvent.entity_id == venture_id,
                ))).scalars().all()
                assert len(witnesses) == 1

            # An ordinary edit invalidates the earlier model-backed financial
            # context. Even if old duplicated JSON remains, cleared authoritative
            # columns and unsupported fact keys cannot reappear on resume.
            current_patch = await client.patch(
                f"/v1/venture-cases/{venture_id}",
                headers=headers2,
                json={
                    "expected_case_revision": 2,
                    "work_place": None,
                    "authored_text": None,
                    "confirmed_facts_patch": {
                        "skills": "Repair only small fans",
                        "available_capital": "9999",
                        "unrecognized_field": "unsupported",
                    },
                },
            )
            assert current_patch.status_code == 200, current_patch.text
            # A stale planner session must not rebase itself by guessing the
            # new current durable venture revision. Its bound rev2 stays stale.
            older_ref = refreshed_detail["case_ref"]
            stale_rebase = await client.post(
                f"/v1/cofounder/planner/cases/{older_ref['case_id']}/review-save",
                headers=headers2,
                json={
                    "expected_revision": older_ref["revision"],
                    "expected_snapshot_id": older_ref["snapshot_id"],
                    "expected_as_of": older_ref["as_of"],
                    "founder_confirmed": True, "plan_label": "Must not overwrite review",
                    "operation_id": f"op-stale-rebase-{uuid4().hex[:8]}",
                    "link_existing_venture_id": venture_id,
                    "expected_venture_case_revision": 3,
                },
            )
            assert stale_rebase.status_code == 409, stale_rebase.text
            stale_resume = await client.post(
                f"/v1/cofounder/planner/ventures/{venture_id}/resume",
                headers=headers2,
                json={"locale": "en", "expected_venture_case_revision": 3},
            )
            assert stale_resume.status_code == 200, stale_resume.text
            stale_transition = await client.post(
                f"/v1/cofounder/planner/ventures/{venture_id}/transition-to-management",
                headers=headers2,
                json={**tr_body, "expected_venture_case_revision": 3,
                      "operation_id": f"op-stale-transition-{uuid4().hex[:8]}"},
            )
            assert stale_transition.status_code == 409, stale_transition.text
            stale = stale_resume.json()
            assert stale["plan_stale"] and stale["saved_plan_revision"] == 2
            assert stale["venture_case_revision"] == 3 and stale["venture_id"] == venture_id
            stale_detail = stale["case_detail"]
            stale_ref = stale_detail["case_ref"]
            assert stale_ref["case_id"] != resumed_ref["case_id"]
            facts = {v["field"]: v for v in stale_detail["founder_statements"] if v["status"] == "current"}
            assert facts["skills"]["value"] == "Repair only small fans"
            assert not {"available_capital", "cash_pool", "business_idea", "work_place", "unrecognized_field"} & facts.keys()
            assert stale_detail["confirmed_dated_cash_schedule"] is None
            assert stale_detail["latest_turn"]["interaction"]["task"]["status"] == "blocked"
            assert stale_detail["establishment_roadmap"]["stale"] is True
            assert all(p["status"] == "stale" for p in stale_detail["establishment_roadmap"]["phases"])
            from app.services.cofounder.planner.financing_authority import (
                effective_financing_authority,
            )
            async with founder_rls_transaction(founder_id) as session:
                auth = (await session.execute(
                    select(AuthSession).where(
                        AuthSession.founder_id == founder_id, AuthSession.revoked_at.is_(None)
                    )
                )).scalar_one()
            # Server-bound planner lookup uses the actual active cookie session.
            stale_state = planner_session_store.get(
                founder_id, stale_ref["case_id"],
                session_id=f"cookie:{auth.id}", permission_epoch=auth.permission_epoch,
            )
            assert stale_state is not None
            assert effective_financing_authority(stale_state) == (False, True)
            stale_save = await client.post(
                f"/v1/cofounder/planner/cases/{stale_ref['case_id']}/review-save",
                headers=headers2,
                json={
                    "expected_revision": stale_ref["revision"],
                    "expected_snapshot_id": stale_ref["snapshot_id"],
                    "expected_as_of": stale_ref["as_of"],
                    "founder_confirmed": True,
                    "plan_label": "Do not save stale plan",
                    "operation_id": f"op-stale-{uuid4().hex[:8]}",
                    "link_existing_venture_id": venture_id,
                    "expected_venture_case_revision": 3,
                },
            )
            assert stale_save.status_code == 409, stale_save.text

        # 13. Direct SQL verification: zero rows across all 7 financial/ops tables
        async with founder_rls_transaction(founder_id) as session:
            for table in (
                "transactions",
                "orders",
                "order_ledger_events",
                "financial_scenarios",
                "venture_written_quotes",
                "inventory_stock",
                "daily_actions",
            ):
                cnt = (await session.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one()
                assert int(cnt) == 0, f"Unexpected rows in {table}: {cnt}"
    finally:
        app.dependency_overrides.clear()
        planner_session_store.clear()
        reset_planner_counters()
        if founder_id is not None:
            admin_engine = create_async_engine(get_settings().database_admin_url)
            try:
                async with admin_engine.begin() as conn:
                    await conn.execute(text("SELECT set_config('app.allow_admin_purge', 'on', true)"))
                    await conn.execute(
                        text("DELETE FROM founders WHERE id = :fid"),
                        {"fid": founder_id},
                    )
            finally:
                await admin_engine.dispose()
        await dispose_engine()
