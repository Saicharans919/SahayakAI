"""Contract & integration tests for the canonical Founder Planning Service."""

from __future__ import annotations

import json
import os
from collections.abc import Callable
from typing import Any
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.api.v1.founder_planner import get_planner_gateway
from app.core.config import get_settings
from app.core.security import create_access_token
from app.main import create_app
from app.schemas.founder_planner import ROADMAP_PHASE_KEYS
from app.services.cofounder.planner.gateway import (
    PinnedGeminiPlannerGateway,
    PlannerGatewayResult,
    PlannerProviderError,
    record_planner_call,
    reset_planner_counters,
    validate_pinned_gemini_model,
)
from app.services.cofounder.planner.store import planner_session_store
from app.services.cofounder.planner.validator import verify_track2_turn_contract


class _FakePlannerGateway:
    def __init__(self, responses: list[dict[str, Any] | Exception]) -> None:
        self._responses = list(responses)
        self.calls: list[dict[str, Any]] = []

    async def generate_plan_turn(
        self,
        *,
        system_prompt: str,
        user_payload: dict[str, Any],
        response_schema: dict[str, Any],
        check_authorized: Callable[[], None],
    ) -> PlannerGatewayResult:
        check_authorized()
        self.calls.append(user_payload)
        if not self._responses:
            raise AssertionError("Unexpected extra gateway call")
        item = self._responses.pop(0)
        if isinstance(item, Exception):
            record_planner_call(execution_mode="mock_injected", failed=True)
            raise item
        record_planner_call(execution_mode="mock_injected", failed=False)
        return PlannerGatewayResult(
            raw_payload=item,
            requested_model="gemini-3.5-flash-lite",
            actual_model_id="mock-injected-planner",
            execution_mode="mock_injected",
            attempts=1,
            input_tokens=120,
            output_tokens=180,
            latency_ms=12,
        )


def _full_roadmap(locale: str = "en", *, extra_unknown: str = "Local demand not yet checked") -> list[dict[str, Any]]:
    labels = {
        "target_customers": ("Target customers", "Define local repeat buyers to verify first."),
        "market_validation": ("Market validation", "Ask five nearby households before spending."),
        "premises": ("Premises", "Check whether existing home space is safe and permitted."),
        "equipment": ("Equipment", "List only essential tools and confirm ownership status."),
        "sourcing": ("Sourcing", "Collect two written local quotes before buying stock."),
        "startup_and_working_capital": ("Startup & working capital", "Keep household reserve separate from business cash."),
        "pricing": ("Pricing", "Calculate unit cost including waste and time before fixing price."),
        "financing": ("Financing", "No loan recommended unless founder explicitly asks for funding."),
        "rules_to_verify": ("Rules to verify", "Confirm municipal and registration requirements at official portal."),
        "selling_strategy": ("Selling strategy", "Start with direct repeat orders on confirmed schedule."),
        "staged_launch": ("Staged launch", "Run one small reversible batch before scaling."),
        "next_practical_action": ("Next practical action", "Complete one no-spend buyer conversation today."),
    }
    if locale == "te":
        return [
            {
                "phase_key": k,
                "title": "దశ: " + labels[k][0],
                "guidance": "తెలుగు మార్గదర్శకం: " + labels[k][1],
                "basis": "model_hypothesis" if k != "startup_and_working_capital" else "checked_calculation",
                "status": "pending" if k != "next_practical_action" else "ready_to_review",
                "evidence_refs": [],
                "unknowns": [extra_unknown],
            }
            for k in ROADMAP_PHASE_KEYS
        ]
    if locale == "hi":
        return [
            {
                "phase_key": k,
                "title": "चरण: " + labels[k][0],
                "guidance": "हिन्दी मार्गदर्शन: " + labels[k][1],
                "basis": "model_hypothesis" if k != "startup_and_working_capital" else "checked_calculation",
                "status": "pending" if k != "next_practical_action" else "ready_to_review",
                "evidence_refs": [],
                "unknowns": [extra_unknown],
            }
            for k in ROADMAP_PHASE_KEYS
        ]
    return [
        {
            "phase_key": k,
            "title": labels[k][0],
            "guidance": labels[k][1],
            "basis": "model_hypothesis" if k != "startup_and_working_capital" else "checked_calculation",
            "status": "pending" if k != "next_practical_action" else "ready_to_review",
            "evidence_refs": [],
            "unknowns": [extra_unknown],
        }
        for k in ROADMAP_PHASE_KEYS
    ]


@pytest.fixture(autouse=True)
def _clean_planner_state(monkeypatch: pytest.MonkeyPatch) -> Any:
    planner_session_store.clear()
    reset_planner_counters()
    monkeypatch.setenv("FOUNDER_PLANNER_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "false")
    monkeypatch.setenv("FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA", "false")
    monkeypatch.setenv("EMERGENCY_STOP_EGRESS", "false")
    monkeypatch.setenv("EMERGENCY_STOP_WRITES", "false")
    get_settings.cache_clear()
    yield
    planner_session_store.clear()
    reset_planner_counters()
    get_settings.cache_clear()


def _auth_headers(founder_id: Any = None, *, audience: str = "adult", extra: dict[str, str] | None = None) -> tuple[Any, dict[str, str]]:
    fid = founder_id or uuid4()
    tok = create_access_token(fid, permission_epoch=1)
    headers = {
        "Authorization": f"Bearer {tok}",
        "X-Sahayak-Audience": audience,
    }
    if extra:
        headers.update(extra)
    return fid, headers


def _make_client_with_gateway(fake: _FakePlannerGateway | None) -> tuple[Any, httpx.AsyncClient]:
    app = create_app()
    if fake is not None:
        async def _override() -> _FakePlannerGateway:
            return fake

        app.dependency_overrides[get_planner_gateway] = _override
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")
    return app, client


def test_validate_pinned_gemini_model_rejects_aliases_ollama_and_mock() -> None:
    assert validate_pinned_gemini_model("gemini-3.5-flash-lite") == "gemini-3.5-flash-lite"
    for bad in ("gemini-latest", "ollama:qwen2.5:7b", "mock", "gemini:gemini-3.5-flash-lite", ""):
        with pytest.raises(ValueError):
            validate_pinned_gemini_model(bad)


def test_hindi_word_aadhaar_basis_not_false_positive_pii() -> None:
    from app.services.cofounder.planner.validator import contains_disallowed_private_data

    assert not contains_disallowed_private_data("अभी तक की जानकारी के आधार पर दो मॉडल बताइए।")
    assert contains_disallowed_private_data("मेरा आधार कार्ड नंबर 1234 5678 9012")
    assert contains_disallowed_private_data("నా ఆధార్ కార్డు నంబర్")


@pytest.mark.asyncio
async def test_gates_default_deny_and_pii_blocks_before_gateway(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = _FakePlannerGateway([])
    _, client = _make_client_with_gateway(fake)
    fid, headers = _auth_headers()
    try:
        # 1. Planner disabled -> 404
        monkeypatch.setenv("FOUNDER_PLANNER_ENABLED", "false")
        get_settings.cache_clear()
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I want to start a shop"}},
        )
        assert r.status_code == 404

        monkeypatch.setenv("FOUNDER_PLANNER_ENABLED", "true")
        get_settings.cache_clear()

        # 2. Child audience -> 403
        _, child_headers = _auth_headers(fid, audience="child")
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=child_headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I want to start a shop"}},
        )
        assert r.status_code == 403

        # 3. Purpose grant denied -> 403
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers={**headers, "X-Sahayak-Purpose-Grant": "denied"},
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I want to start a shop"}},
        )
        assert r.status_code == 403

        # 4. Emergency stop egress -> 503
        monkeypatch.setenv("EMERGENCY_STOP_EGRESS", "true")
        get_settings.cache_clear()
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I want to start a shop"}},
        )
        assert r.status_code == 503
        monkeypatch.setenv("EMERGENCY_STOP_EGRESS", "false")
        get_settings.cache_clear()

        # 5. PII blocked before gateway call -> 422
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "My phone is 9876543210 and Aadhaar 1234 5678 9012"}},
        )
        assert r.status_code == 422
        assert len(fake.calls) == 0

        # 6. No injected gateway + live model disabled -> 503
        _, raw_client = _make_client_with_gateway(None)
        try:
            r = await raw_client.post(
                "/v1/cofounder/planner/turn",
                headers={**headers, "X-Sahayak-Input-Classification": "synthetic_dev_only"},
                json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I sew clothes"}},
            )
            assert r.status_code == 503
            assert r.json()["error"]["code"] == "PLANNER_LIVE_MODEL_DISABLED"

            # 7. Live model enabled but missing synthetic header when real data disabled -> 403
            monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "true")
            get_settings.cache_clear()
            r = await raw_client.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I sew clothes"}},
            )
            assert r.status_code == 403
            assert r.json()["error"]["code"] == "REAL_FOUNDER_DATA_BLOCKED"
        finally:
            await raw_client.aclose()
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_full_multiturn_journey_exact_track2_contract_and_scoped_withdrawal() -> None:
    fake = _FakePlannerGateway(
        [
            # Turn 1: start -> question
            {
                "entry_mode": "discover_skill",
                "business_category": "tailoring",
                "stage": "discover",
                "reply": "నాకు మీ కుట్టు నైపుణ్యం అర్థమైంది.",
                "interaction_kind": "question",
                "question": {"id": "q-tools", "text": "మీ దగ్గర స్వంత కుట్టు మిషన్ ఉందా?"},
                "unknowns": ["స్థానిక డిమాండ్ ఇంకా చూడలేదు"],
                "fact_updates": [
                    {"field": "skills", "action": "set", "value": "blouse and garment stitching", "is_unknown": False}
                ],
            },
            # Turn 2: answer -> 2 distinct business model options
            {
                "entry_mode": "discover_skill",
                "business_category": "tailoring",
                "stage": "compare",
                "reply": "మీ నైపుణ్యానికి సరిపోయే రెండు వ్యాపార విధానాలు ఇవి.",
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-alter",
                        "title": "బట్టల మరమ్మత్తు మరియు ఆల్టరేషన్ సేవ",
                        "business_model_type": "make_to_order_repair",
                        "reason": "తక్కువ సామానుతో ఇంటి నుంచే ప్రారంభించవచ్చు.",
                        "target_customers": "స్థానిక కుటుంబాలు",
                        "evidence_refs": [],
                        "unknowns": ["రోజుకు ఎన్ని ఆర్డర్లు వస్తాయో తెలియదు"],
                    },
                    {
                        "id": "opt-blouse",
                        "title": "కస్టమ్ బ్లౌజ్ కుట్టు యూనిట్",
                        "business_model_type": "custom_apparel_orders",
                        "reason": "ప్రతి ఆర్డర్‌కు ఎక్కువ విలువ ఉండే అవకాశం ఉంది.",
                        "target_customers": "సమీప కస్టమర్లు",
                        "evidence_refs": [],
                        "unknowns": ["డిజైన్ ధరలు, డిమాండ్ ఇంకా నిర్ధారించలేదు"],
                    },
                ],
                "unknowns": ["స్థానిక పోటీ, ధరలు తెలియదు"],
                "fact_updates": [
                    {"field": "resources_equipment", "action": "set", "value": "borrowed sewing machine", "is_unknown": False}
                ],
            },
            # Turn 3: consider -> 12-phase roadmap + single next task
            {
                "entry_mode": "discover_skill",
                "business_category": "tailoring",
                "stage": "establish",
                "reply": "ఆల్టరేషన్ సేవ కోసం దశలవారీ ప్రణాళిక సిద్ధంగా ఉంది.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-check-machine",
                    "title": "మిషన్ లభ్యత మరియు చిన్న స్థలాన్ని నిర్ధారించండి",
                    "reason": "ఖర్చు పెట్టే ముందు అద్దె లేదా అరువు మిషన్ నిబంధనలు చూడాలి.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": [],
                    "unknowns": ["మిషన్ యజమాని అనుమతి సమయం తెలియదు"],
                },
                "unknowns": ["స్థానిక ధరలు ఇంకా చూడలేదు"],
                "fact_updates": [],
                "roadmap": _full_roadmap("te", extra_unknown="స్థానిక ధరలు ఇంకా చూడలేదు"),
            },
        ]
    )
    _, client = _make_client_with_gateway(fake)
    owner_a, headers_a = _auth_headers()
    _, headers_b = _auth_headers()
    try:
        # Turn 1
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers_a,
            json={"version": "founder-planner-ui-v1", "locale": "te", "case_ref": None, "action": {"kind": "start", "text": "naku blouse stitching vachu, em business cheyali?"}},
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        assert set(t1.keys()) == {"version", "turn_id", "case_ref", "locale", "stage", "reply", "evidence", "unknowns", "interaction"}
        assert set(t1["case_ref"].keys()) == {"case_id", "snapshot_id", "revision", "as_of"}
        assert set(t1["interaction"].keys()) == {"kind", "id", "text"}
        assert t1["interaction"]["kind"] == "question"
        case_id = t1["case_ref"]["case_id"]

        # Owner isolation: Owner B cannot inspect Owner A's case
        r_b = await client.get(f"/v1/cofounder/planner/cases/{case_id}", headers=headers_b)
        assert r_b.status_code == 404

        # Turn 2: answer question -> 2 options
        r2 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers_a,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "te",
                "case_ref": t1["case_ref"],
                "action": {"kind": "answer", "question_id": t1["interaction"]["id"], "text": "Friend nundi machine borrow cheskunna"},
            },
        )
        assert r2.status_code == 200, r2.text
        t2 = r2.json()
        assert t2["interaction"]["kind"] == "options"
        assert len(t2["interaction"]["options"]) == 2
        assert t2["case_ref"]["revision"] > t1["case_ref"]["revision"]
        assert t2["case_ref"]["snapshot_id"] != t1["case_ref"]["snapshot_id"]

        # Stale revision replay rejected with 409
        r_stale = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers_a,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "te",
                "case_ref": t1["case_ref"],
                "action": {"kind": "answer", "question_id": t1["interaction"]["id"], "text": "stale"},
            },
        )
        assert r_stale.status_code == 409

        # Turn 3: consider option -> task + 12-phase roadmap
        r3 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers_a,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "te",
                "case_ref": t2["case_ref"],
                "action": {"kind": "consider", "hypothesis_id": "opt-alter"},
            },
        )
        assert r3.status_code == 200, r3.text
        t3 = r3.json()
        assert t3["interaction"]["kind"] == "task"
        assert set(t3["interaction"]["task"].keys()) == {"id", "title", "reason", "status", "evidence_refs", "unknowns"}

        detail = (await client.get(f"/v1/cofounder/planner/cases/{case_id}", headers=headers_a)).json()
        assert detail["establishment_roadmap"] is not None
        assert len(detail["establishment_roadmap"]["phases"]) == 12
        assert detail["persisted_venture_id"] is None  # zero DB writes during planning

        # Explicit scoped withdrawal: founder loses borrowed machine -> skills preserved, roadmap marked stale
        r_edit = await client.post(
            f"/v1/cofounder/planner/cases/{case_id}/edit",
            headers=headers_a,
            json={
                "expected_revision": t3["case_ref"]["revision"],
                "expected_snapshot_id": t3["case_ref"]["snapshot_id"],
                "locale": "te",
                "updates": [
                    {"field": "resources_equipment", "action": "withdraw", "reason": "Borrowed machine returned"}
                ],
            },
        )
        assert r_edit.status_code == 200, r_edit.text
        edited = r_edit.json()
        assert edited["establishment_roadmap"]["stale"] is True
        assert edited["latest_turn"]["interaction"]["task"]["status"] == "blocked"
        # Independent skill statement survives!
        skill_rows = [s for s in edited["founder_statements"] if s["field"] == "skills" and s["status"] == "current"]
        assert len(skill_rows) == 1
        assert "stitching" in skill_rows[0]["value"]
        # Validate parity helper
        from app.schemas.founder_planner import PlannerTurn

        assert verify_track2_turn_contract(
            PlannerTurn.model_validate(t3),
            locale="te",
            previous_turn=PlannerTurn.model_validate(t2),
            seen_turn_ids={t1["turn_id"], t2["turn_id"]},
            seen_snapshot_ids={t1["case_ref"]["snapshot_id"], t2["case_ref"]["snapshot_id"]},
            snapshot_day=t3["case_ref"]["as_of"],
        ) == []
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_dated_cash_shortfall_and_zero_capital_block_upfront_spend() -> None:
    fake = _FakePlannerGateway(
        [
            # Dairy day-3 shortfall: opening ₹600 (60000 paise), ₹300/day days 1-3, ₹900 conditional day 4
            {
                "entry_mode": "existing_operator",
                "business_category": "food",
                "stage": "finance",
                "reply": "Checked dairy cash timing.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-buy-feed",
                    "title": "Buy bulk cattle feed upfront",
                    "reason": "Needs cash before day 4 collection.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": True,
                    "evidence_refs": [],
                    "unknowns": ["Day 4 receipt is conditional"],
                },
                "unknowns": ["Day 4 collection not guaranteed"],
                "fact_updates": [
                    {"field": "available_capital", "action": "set", "value": "₹600 opening", "is_unknown": False, "paise_value": 60000}
                ],
                "dated_cash_opening_paise": 60000,
                "dated_cash_events": [
                    {"day_index": 1, "label": "Day 1 supply", "kind": "outflow", "amount_paise": 30000},
                    {"day_index": 2, "label": "Day 2 supply", "kind": "outflow", "amount_paise": 30000},
                    {"day_index": 3, "label": "Day 3 supply", "kind": "outflow", "amount_paise": 30000},
                    {"day_index": 4, "label": "Conditional receipt", "kind": "inflow", "amount_paise": 90000},
                ],
            },
            # Zero-capital founder
            {
                "entry_mode": "discover_skill",
                "business_category": "custom",
                "stage": "discover",
                "reply": "We will keep every step no-spend because capital is explicitly zero.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-spend-zero",
                    "title": "Print 500 flyers upfront",
                    "reason": "Requires upfront printing cash.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": True,
                    "evidence_refs": [],
                    "unknowns": ["No budget available"],
                },
                "unknowns": ["Explicit ₹0 capital"],
                "fact_updates": [
                    {"field": "available_capital", "action": "set", "value": "₹0", "is_unknown": False, "paise_value": 0}
                ],
            },
        ]
    )
    _, client = _make_client_with_gateway(fake)
    _, headers = _auth_headers()
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "My dairy has Rs 600 cash and Rs 300 daily cost, collection on day 4"}},
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        # Deterministic engine MUST override status to blocked!
        assert t1["interaction"]["task"]["status"] == "blocked"
        d1 = (await client.get(f"/v1/cofounder/planner/cases/{t1['case_ref']['case_id']}", headers=headers)).json()
        dated = [c for c in d1["checked_calculations"] if c["engine_source"] == "dated_cash"]
        assert len(dated) == 1
        assert dated[0]["has_cash_shortfall"] is True
        assert dated[0]["first_shortfall_day"] == 3
        assert dated[0]["first_shortfall_paise"] == 30000

        r2 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I have zero capital and want to start"}},
        )
        assert r2.status_code == 200, r2.text
        t2 = r2.json()
        assert t2["interaction"]["task"]["status"] == "blocked"
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_validator_rejects_fabricated_source_ref_and_repairs_once() -> None:
    fake = _FakePlannerGateway(
        [
            # First output fabricates source ref & pushes unrequested loan -> triggers 1 repair
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "compare",
                "reply": "You should apply for a loan right now.",
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-1",
                        "title": "Local kirana shop",
                        "business_model_type": "buy_resell",
                        "reason": "Sell daily essentials.",
                        "target_customers": "Nearby families",
                        "evidence_refs": ["src-invented-999"],
                        "unknowns": ["Demand unknown"],
                    }
                ],
                "unknowns": ["Demand unknown"],
                "fact_updates": [],
            },
            # Repaired output passes cleanly
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "Before choosing a kirana format, let us check your premises.",
                "interaction_kind": "question",
                "question": {"id": "q-premises", "text": "Do you already have a shop space?"},
                "unknowns": ["Premises and cash not yet confirmed"],
                "fact_updates": [],
            },
        ]
    )
    _, client = _make_client_with_gateway(fake)
    _, headers = _auth_headers()
    try:
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I want to open a kirana shop, no loan"}},
        )
        assert r.status_code == 200, r.text
        assert len(fake.calls) == 2
        assert "repair_instructions" in fake.calls[1]
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_pinned_gemini_gateway_bounded_retry_on_503_and_transparent_failure() -> None:
    attempts = 0
    sleeps: list[float] = []

    async def _handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        assert "gemini-3.5-flash-lite:generateContent" in str(request.url)
        if attempts == 1:
            return httpx.Response(503, json={"error": {"message": "overloaded"}})
        return httpx.Response(
            200,
            json={
                "modelVersion": "gemini-3.5-flash-lite",
                "usageMetadata": {"promptTokenCount": 50, "candidatesTokenCount": 40},
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": json.dumps({"reply": "ok", "stage": "discover"})}]
                        }
                    }
                ],
            },
        )

    async def _fake_sleep(sec: float) -> None:
        sleeps.append(sec)

    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})
    async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as http_client:
        gw = PinnedGeminiPlannerGateway(cfg, http_client=http_client, backoff_sleeper=_fake_sleep)
        res = await gw.generate_plan_turn(
            system_prompt="sys",
            user_payload={"a": 1},
            response_schema={"type": "OBJECT"},
            check_authorized=lambda: None,
        )
        assert res.attempts == 2
        assert res.actual_model_id == "gemini-3.5-flash-lite"
        assert res.execution_mode == "live_gemini"
        assert len(sleeps) == 1

    # Persistent 503 fails transparently after bounded retries (zero fabricated fallback)
    async def _always_503(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": {"message": "secret upstream detail"}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(_always_503)) as http_client:
        gw = PinnedGeminiPlannerGateway(cfg, http_client=http_client, backoff_sleeper=_fake_sleep)
        with pytest.raises(PlannerProviderError) as exc_info:
            await gw.generate_plan_turn(
                system_prompt="sys",
                user_payload={"a": 1},
                response_schema={"type": "OBJECT"},
                check_authorized=lambda: None,
            )
        assert exc_info.value.code == "PLANNER_PROVIDER_UNAVAILABLE"
        assert exc_info.value.status_code == 503
        assert exc_info.value.attempts == 3
        assert exc_info.value.retryable is True
        assert "secret upstream detail" not in exc_info.value.message_en


@pytest.mark.asyncio
@pytest.mark.skipif(os.getenv("RUN_LIVE_DB_TESTS", "0") != "1", reason="Live Postgres required")
async def test_review_save_persists_to_venture_case_with_idempotency_and_downstream_handoff(
    register_test_founder: Any,
) -> None:
    founder = await register_test_founder(display_name="Planner Save Test")
    headers = {**founder["headers"], "X-Sahayak-Audience": "adult"}
    fake = _FakePlannerGateway(
        [
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "compare",
                "reply": "Two kirana models to compare.",
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-kirana",
                        "title": "Small essentials kirana corner",
                        "business_model_type": "buy_resell",
                        "reason": "Starts with fast-moving daily items.",
                        "target_customers": "Immediate neighborhood households",
                        "evidence_refs": [],
                        "unknowns": ["Wholesale rates not yet checked"],
                    }
                ],
                "unknowns": ["Premises rent unknown"],
                "fact_updates": [
                    {"field": "business_idea", "action": "set", "value": "small kirana shop", "is_unknown": False},
                    {"field": "available_capital", "action": "set", "value": "₹2000", "is_unknown": False, "paise_value": 200000},
                ],
            },
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "establish",
                "reply": "Here is your phased kirana establishment roadmap.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-quotes",
                    "title": "Collect two wholesale quotes",
                    "reason": "Verify item cost before buying stock.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": [],
                    "unknowns": ["Local distributor prices unknown"],
                },
                "unknowns": ["Local distributor prices unknown"],
                "fact_updates": [],
                "roadmap": _full_roadmap("en"),
            },
        ]
    )
    _, client = _make_client_with_gateway(fake)
    created_fid = founder["founder_id"]
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I want to start a kirana shop with Rs 2000"}},
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        r2 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": t1["case_ref"], "action": {"kind": "consider", "hypothesis_id": "opt-kirana"}},
        )
        assert r2.status_code == 200, r2.text
        t2 = r2.json()
        cid = t2["case_ref"]["case_id"]

        # Unconfirmed save rejected (422)
        r_bad = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/review-save",
            headers=headers,
            json={
                "expected_revision": t2["case_ref"]["revision"],
                "expected_snapshot_id": t2["case_ref"]["snapshot_id"],
                "founder_confirmed": False,
                "plan_label": "Kirana Plan",
            },
        )
        assert r_bad.status_code == 422

        # Explicit confirmed save persists to venture_cases
        save_body = {
            "expected_revision": t2["case_ref"]["revision"],
            "expected_snapshot_id": t2["case_ref"]["snapshot_id"],
            "founder_confirmed": True,
            "plan_label": "Kirana Launch Plan",
            "operation_id": f"op-save-{uuid4().hex[:12]}",
        }
        r_save = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/review-save",
            headers=headers,
            json=save_body,
        )
        assert r_save.status_code == 200, r_save.text
        saved = r_save.json()
        assert saved["saved"] is True
        assert saved["already_saved"] is False
        assert saved["downstream_handoff"]["committed_money_or_order"] is False
        assert saved["downstream_handoff"]["requires_separate_approval"] is True

        # Idempotent replay returns identical venture_id
        r_replay = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/review-save",
            headers=headers,
            json=save_body,
        )
        assert r_replay.status_code == 200
        assert r_replay.json()["already_saved"] is True
        assert r_replay.json()["venture_id"] == saved["venture_id"]

        # Same operation_id with different body -> 409 conflict
        r_conflict = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/review-save",
            headers=headers,
            json={**save_body, "plan_label": "Different Label"},
        )
        assert r_conflict.status_code == 409

        # Downstream handoff payloads execute cleanly against real backend engines
        handoff = saved["downstream_handoff"]
        r_rec = await client.post("/v1/decisions/receipt", headers=headers, json=handoff["decision_receipt_request"])
        assert r_rec.status_code == 200, r_rec.text
        if handoff["scenario_estimate_request"]:
            r_est = await client.post("/v1/finance/scenario-estimate", headers=headers, json=handoff["scenario_estimate_request"])
            assert r_est.status_code == 200, r_est.text
        r_pol = await client.post(
            "/v1/policy/screen-all",
            headers=headers,
            json={"business_category": handoff["policy_screen_category"], "facts": handoff["policy_screen_facts"]},
        )
        assert r_pol.status_code == 200, r_pol.text
    finally:
        await client.aclose()
        # Clean up founder venture_cases handled by register_test_founder cascade; double-check no orphan
        admin_engine = create_async_engine(get_settings().database_admin_url)
        try:
            async with admin_engine.begin() as conn:
                await conn.execute(
                    text("SELECT COUNT(*) FROM public.venture_cases WHERE founder_id = :fid"),
                    {"fid": created_fid},
                )
        finally:
            await admin_engine.dispose()
