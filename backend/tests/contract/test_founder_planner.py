"""Adversarial & contract tests for the hardened Founder Planning Service (all 4 C2 boundaries)."""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import Callable
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.api.v1.founder_planner import (
    get_planner_authority_verifier,
    get_planner_budget,
    get_planner_gateway,
)
from app.core.config import get_settings
from app.core.exceptions import SahayakError
from app.core.security import create_access_token
from app.main import create_app
from app.schemas.founder_planner import ROADMAP_PHASE_KEYS, PlannerTurn
from app.services.cofounder.planner.authority import (
    AUDIENCE_ATTESTED_PURPOSE,
    PLANNER_EGRESS_PURPOSE,
)
from app.services.cofounder.planner.budget import InMemoryPlannerAttemptBudget
from app.services.cofounder.planner.gateway import (
    PinnedGeminiPlannerGateway,
    PlannerGatewayResult,
    PlannerProviderError,
    record_planner_call,
    reset_planner_counters,
    validate_pinned_gemini_model,
)
from app.services.cofounder.planner.store import planner_session_store
from app.services.cofounder.planner.synthetic_corpus import is_permitted_synthetic_input
from app.services.cofounder.planner.validator import (
    contains_disallowed_private_data,
    verify_track2_turn_contract,
)


class _FakeAuthorityVerifier:
    def __init__(self, *, allow: bool = True, allow_egress: bool = True) -> None:
        self.allow = allow
        self.allow_egress = allow_egress
        self.calls = 0

    async def verify_planner_access(
        self,
        *,
        founder_id: UUID,
        permission_epoch: int,
        session_id: str,
        session_token_hash: str | None,
        require_egress_grant: bool,
    ) -> None:
        self.calls += 1
        if not self.allow:
            raise SahayakError(
                code="AUDIENCE_NOT_ATTESTED",
                message_en="Server-verified adult audience attestation is required.",
                message_te="సర్వర్ నిర్ధారించిన పెద్దల అనుమతి అవసరం.",
                message_hi="सर्वर द्वारा सत्यापित वयस्क पुष्टि आवश्यक है।",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        if require_egress_grant and not self.allow_egress:
            raise SahayakError(
                code="PURPOSE_GRANT_REQUIRED",
                message_en="Explicit server-recorded consent is required.",
                message_te="స్పష్టమైన సర్వర్ అనుమతి అవసరం.",
                message_hi="स्पष्ट सर्वर अनुमति आवश्यक है।",
                status_code=status.HTTP_403_FORBIDDEN,
            )


class _FakePlannerGateway:
    def __init__(
        self,
        responses: list[dict[str, Any] | Exception],
        *,
        gate_event: asyncio.Event | None = None,
        entered_event: asyncio.Event | None = None,
    ) -> None:
        self._responses = list(responses)
        self.calls: list[dict[str, Any]] = []
        self._gate_event = gate_event
        self._entered_event = entered_event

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
        if self._entered_event is not None:
            self._entered_event.set()
        if self._gate_event is not None:
            await self._gate_event.wait()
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
            finish_reason="STOP",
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


def _auth_headers(founder_id: UUID | None = None, *, audience: str = "adult", extra: dict[str, str] | None = None) -> tuple[UUID, dict[str, str]]:
    fid = founder_id or uuid4()
    tok = create_access_token(fid, permission_epoch=1)
    headers = {
        "Authorization": f"Bearer {tok}",
        "X-Sahayak-Audience": audience,
    }
    if extra:
        headers.update(extra)
    return fid, headers


def _make_unit_client(
    fake_gw: _FakePlannerGateway | None,
    *,
    fake_auth: _FakeAuthorityVerifier | None = None,
    fake_budget: InMemoryPlannerAttemptBudget | None = None,
) -> httpx.AsyncClient:
    app = create_app()
    if fake_gw is not None:
        app.dependency_overrides[get_planner_gateway] = lambda: fake_gw
    if fake_auth is not None:
        app.dependency_overrides[get_planner_authority_verifier] = lambda: fake_auth
    if fake_budget is not None:
        app.dependency_overrides[get_planner_budget] = lambda: fake_budget
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")


async def _grant_server_consents(client: httpx.AsyncClient, headers: dict[str, str], founder_id: UUID) -> None:
    # Confirm caller CANNOT self-grant server-verified adult attestation via public API
    r_forged = await client.post(
        "/v1/consents",
        headers=headers,
        json={"purpose": AUDIENCE_ATTESTED_PURPOSE, "policy_version": "v1", "action": "grant"},
    )
    assert r_forged.status_code == 422, f"Caller must not self-grant adult attestation: {r_forged.text}"

    # Seed server-verified adult_audience_attested row directly in Postgres (admin/enrollment path)
    admin_engine = create_async_engine(get_settings().database_admin_url)
    try:
        async with admin_engine.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO public.consents "
                    "(id, founder_id, purpose, policy_version, status, granted_at, created_at) "
                    "VALUES (:id, :fid, :purpose, 'v1', 'granted', now(), now())"
                ),
                {"id": uuid4(), "fid": founder_id, "purpose": AUDIENCE_ATTESTED_PURPOSE},
            )
    finally:
        await admin_engine.dispose()

    # Founder explicitly grants DPDP purpose consent for planner egress via API
    r = await client.post(
        "/v1/consents",
        headers=headers,
        json={"purpose": PLANNER_EGRESS_PURPOSE, "policy_version": "v1", "action": "grant"},
    )
    assert r.status_code == 201, r.text


def test_validate_pinned_gemini_model_and_hindi_aadhaar_basis_and_synthetic_allowlist() -> None:
    assert validate_pinned_gemini_model("gemini-3.5-flash-lite") == "gemini-3.5-flash-lite"
    for bad in ("gemini-latest", "ollama:qwen2.5:7b", "mock", "gemini:gemini-3.5-flash-lite", ""):
        with pytest.raises(ValueError):
            validate_pinned_gemini_model(bad)

    assert not contains_disallowed_private_data("अभी तक की जानकारी के आधार पर दो मॉडल बताइए।")
    assert contains_disallowed_private_data("मेरा आधार कार्ड नंबर 1234 5678 9012")
    assert contains_disallowed_private_data("నా ఆధార్ కార్డు నంబర్")

    assert is_permitted_synthetic_input("Based on what I shared so far, please show me two distinct plausible business models and mark missing items as unknown.")
    assert not is_permitted_synthetic_input("My real shop in Vijayawada earns Rs 50000 daily")


# ---------------------------------------------------------------------------
# Finding 1: No caller-controlled header auth + exact synthetic allowlist
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_boundary1_caller_headers_cannot_bypass_server_authority_or_synthetic_allowlist(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_gw = _FakePlannerGateway([])
    denied_auth = _FakeAuthorityVerifier(allow=False)
    allowed_auth = _FakeAuthorityVerifier(allow=True)
    budget = InMemoryPlannerAttemptBudget()

    # Even with ALL caller-supplied headers, unattested server authority -> 403 & 0 gateway calls
    client = _make_unit_client(fake_gw, fake_auth=denied_auth, fake_budget=budget)
    _, headers = _auth_headers(
        extra={
            "X-Sahayak-Audience": "adult",
            "X-Sahayak-Purpose-Grant": "granted",
            "X-Sahayak-Input-Classification": "synthetic_dev_only",
        }
    )
    try:
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I sew clothes"}},
        )
        assert r.status_code == 403
        assert r.json()["error"]["code"] == "AUDIENCE_NOT_ATTESTED"
        assert len(fake_gw.calls) == 0
    finally:
        await client.aclose()

    # Live mode with real data disabled rejects NON-allowlisted text even with synthetic header!
    monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA", "false")
    get_settings.cache_clear()
    raw_client = _make_unit_client(None, fake_auth=allowed_auth, fake_budget=budget)
    try:
        r = await raw_client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Unlisted real founder utterance about my shop"}},
        )
        assert r.status_code == 403
        assert r.json()["error"]["code"] == "REAL_FOUNDER_DATA_BLOCKED"
    finally:
        await raw_client.aclose()


# ---------------------------------------------------------------------------
# Finding 2: Strict provenance separation (no auto-promotion of model extractions)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_boundary2_model_extractions_stay_unconfirmed_until_explicit_founder_edit() -> None:
    fake_gw = _FakePlannerGateway(
        [
            {
                "entry_mode": "existing_operator",
                "business_category": "food",
                "stage": "discover",
                "reply": "I captured a draft of your dairy cash schedule for your confirmation.",
                "interaction_kind": "question",
                "question": {"id": "q-confirm", "text": "Can you confirm those daily amounts?"},
                "unknowns": ["Cash amounts are unconfirmed drafts"],
                "fact_updates": [
                    {"field": "available_capital", "action": "set", "value": "₹600 opening", "is_unknown": False, "paise_value": 60000}
                ],
                "dated_cash_opening_paise": 60000,
                "dated_cash_events": [
                    {"day_index": 1, "label": "Day 1 milk", "kind": "outflow", "amount_paise": 30000},
                    {"day_index": 2, "label": "Day 2 milk", "kind": "outflow", "amount_paise": 30000},
                    {"day_index": 3, "label": "Day 3 milk", "kind": "outflow", "amount_paise": 30000},
                    {"day_index": 4, "label": "Conditional receipt", "kind": "inflow", "amount_paise": 90000},
                ],
            }
        ]
    )
    client = _make_unit_client(fake_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    _, headers = _auth_headers()
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "My dairy has Rs 600 opening and Rs 300 daily cost"}},
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]
        detail = (await client.get(f"/v1/cofounder/planner/cases/{cid}", headers=headers)).json()

        # MUST NOT auto-promote model extractions into confirmed statements, category, or checked math!
        assert detail["business_category"] == "custom"
        assert detail["suggested_category"] == "food"
        assert detail["entry_mode"] == "discover_skill"
        assert detail["suggested_entry_mode"] == "existing_operator"
        assert all(s["provenance"] == "founder_verbatim" for s in detail["founder_statements"])
        assert detail["checked_calculations"] == []
        draft_ids = [d["draft_id"] for d in detail["proposed_fact_extractions"] if d["status"] == "unconfirmed_model_suggestion"]
        assert len(draft_ids) == 2

        # Explicit founder confirmation promotes drafts & triggers deterministic dated_cash check!
        r_edit = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json={
                "expected_revision": t1["case_ref"]["revision"],
                "expected_snapshot_id": t1["case_ref"]["snapshot_id"],
                "locale": "en",
                "confirm_draft_ids": draft_ids,
                "confirm_business_category": "food",
                "confirm_entry_mode": "existing_operator",
            },
        )
        assert r_edit.status_code == 200, r_edit.text
        edited = r_edit.json()
        assert edited["business_category"] == "food"
        assert edited["entry_mode"] == "existing_operator"
        assert any(s["provenance"] == "founder_confirmed_edit" and s["field"] == "available_capital" for s in edited["founder_statements"])
        dated = [c for c in edited["checked_calculations"] if c["engine_source"] == "dated_cash"]
        assert len(dated) == 1
        assert dated[0]["has_cash_shortfall"] is True
        assert dated[0]["first_shortfall_day"] == 3
        assert dated[0]["first_shortfall_paise"] == 30000
    finally:
        await client.aclose()


# ---------------------------------------------------------------------------
# Finding 3: Atomic CAS on concurrent edit + in-flight revocation
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_boundary3_concurrent_edit_and_inflight_revocation_fail_closed() -> None:
    budget = InMemoryPlannerAttemptBudget()
    auth = _FakeAuthorityVerifier()
    entered = asyncio.Event()
    release = asyncio.Event()

    turn1_resp = {
        "entry_mode": "discover_skill",
        "business_category": "tailoring",
        "stage": "discover",
        "reply": "Tell me about your sewing tools.",
        "interaction_kind": "question",
        "question": {"id": "q-1", "text": "Do you own a sewing machine?"},
        "unknowns": ["Demand unknown"],
        "fact_updates": [],
    }
    turn2_resp = {
        "entry_mode": "discover_skill",
        "business_category": "tailoring",
        "stage": "discover",
        "reply": "Late response that must be rejected.",
        "interaction_kind": "question",
        "question": {"id": "q-2", "text": "Late question?"},
        "unknowns": ["Demand unknown"],
        "fact_updates": [],
    }

    # Test A: Concurrent /edit during in-flight /turn -> 409 PLANNER_CONCURRENT_MODIFICATION
    gw_init = _FakePlannerGateway([turn1_resp])
    c_init = _make_unit_client(gw_init, fake_auth=auth, fake_budget=budget)
    fid, headers = _auth_headers()
    try:
        r1 = await c_init.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I know sewing"}},
        )
        assert r1.status_code == 200
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]
    finally:
        await c_init.aclose()

    gw_slow = _FakePlannerGateway([turn2_resp], gate_event=release, entered_event=entered)
    c_slow = _make_unit_client(gw_slow, fake_auth=auth, fake_budget=budget)
    try:
        task = asyncio.create_task(
            c_slow.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": t1["case_ref"], "action": {"kind": "answer", "question_id": "q-1", "text": "Yes borrowed"}},
            )
        )
        await entered.wait()
        # Concurrent edit advances revision while model call is in-flight
        r_edit = await c_slow.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json={
                "expected_revision": t1["case_ref"]["revision"],
                "expected_snapshot_id": t1["case_ref"]["snapshot_id"],
                "locale": "en",
                "updates": [{"field": "resources_equipment", "action": "withdraw", "reason": "Returned machine"}],
            },
        )
        assert r_edit.status_code == 200
        edited_ref = r_edit.json()["case_ref"]
        release.set()
        r_late = await task
        assert r_late.status_code == 409
        assert r_late.json()["error"]["code"] == "PLANNER_CONCURRENT_MODIFICATION"
        # Verify the concurrent edit was NOT clobbered
        after = (await c_slow.get(f"/v1/cofounder/planner/cases/{cid}", headers=headers)).json()
        assert after["case_ref"] == edited_ref
    finally:
        await c_slow.aclose()

    # Test B: In-flight consent revocation discards model result with 403
    entered2 = asyncio.Event()
    release2 = asyncio.Event()
    gw_rev = _FakePlannerGateway([turn2_resp], gate_event=release2, entered_event=entered2)
    c_rev = _make_unit_client(gw_rev, fake_auth=auth, fake_budget=budget)
    try:
        task2 = asyncio.create_task(
            c_rev.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I know sewing"}},
            )
        )
        await entered2.wait()
        auth.allow_egress = False
        release2.set()
        r_revoked = await task2
        assert r_revoked.status_code == 403
        assert r_revoked.json()["error"]["code"] == "PURPOSE_GRANT_REQUIRED"
    finally:
        await c_rev.aclose()


# ---------------------------------------------------------------------------
# Finding 4: Strict provider identity / finishReason / usage & zero request multiplication
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_boundary4_strict_provider_attestation_and_zero_auto_retries() -> None:
    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})

    async def _run_case(payload: dict[str, Any], status_code: int = 200) -> tuple[int, PlannerProviderError | None]:
        hits = 0

        async def _handler(_req: httpx.Request) -> httpx.Response:
            nonlocal hits
            hits += 1
            return httpx.Response(status_code, json=payload)

        async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as http_client:
            gw = PinnedGeminiPlannerGateway(cfg, http_client=http_client)
            try:
                await gw.generate_plan_turn(
                    system_prompt="sys",
                    user_payload={"a": 1},
                    response_schema={"type": "OBJECT"},
                    check_authorized=lambda: None,
                )
                return hits, None
            except PlannerProviderError as exc:
                return hits, exc

    good_text = json.dumps({"reply": "ok", "stage": "discover"})

    # 1. Missing modelVersion -> NEVER backfilled
    hits, err = await _run_case({
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_IDENTITY_UNVERIFIED"

    # 2. Mismatched modelVersion
    hits, err = await _run_case({
        "modelVersion": "gemini-2.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_MODEL_MISMATCH" and err.observed_model == "gemini-2.5-flash-lite"

    # 3. Non-STOP finishReason
    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5},
        "candidates": [{"finishReason": "MAX_TOKENS", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_INCOMPLETE" and err.finish_reason == "MAX_TOKENS"

    # 4. Missing/zero usageMetadata
    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 0, "candidatesTokenCount": 5},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_USAGE_UNVERIFIED"

    # 5. Upstream 503 -> EXACTLY 1 HTTP attempt (zero automatic retry multiplication!)
    hits, err = await _run_case({"error": {"message": "secret upstream detail"}}, status_code=503)
    assert hits == 1 and err is not None and err.status_code == 503 and "secret upstream detail" not in err.message_en


@pytest.mark.asyncio
async def test_boundary4_invalid_model_output_holds_without_auto_repair_call() -> None:
    fake_gw = _FakePlannerGateway(
        [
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
            }
        ]
    )
    client = _make_unit_client(fake_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    _, headers = _auth_headers()
    try:
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Kirana shop, no loan"}},
        )
        assert r.status_code == 502
        body = r.json()
        assert body["status"] == "hold"
        assert body["error_code"] == "PLANNER_OUTPUT_REJECTED"
        assert body["state_mutated"] is False
        # Zero hidden repair call!
        assert len(fake_gw.calls) == 1
    finally:
        await client.aclose()


# ---------------------------------------------------------------------------
# Full Live PostgreSQL Integration (real consents, durable budget, durable idempotency)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.skipif(os.getenv("RUN_LIVE_DB_TESTS", "0") != "1", reason="Live Postgres required")
async def test_live_db_server_consents_durable_budget_and_durable_review_save_idempotency(
    register_test_founder: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE", "2")
    get_settings.cache_clear()

    founder = await register_test_founder(display_name="Hardened Planner DB")
    headers = {**founder["headers"], "X-Sahayak-Audience": "adult"}
    fake_gw = _FakePlannerGateway(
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
                "fact_updates": [],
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
    # Use REAL Postgres authority verifier and REAL Postgres durable budget!
    client = _make_unit_client(fake_gw)
    fid = founder["founder_id"]
    try:
        # 1. Without DB consents, caller header X-Sahayak-Audience: adult fails closed!
        r_no_consent = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Kirana shop"}},
        )
        assert r_no_consent.status_code == 403

        # 2. Grant real DB consents -> turns succeed and verify exact Track 2 contract
        await _grant_server_consents(client, headers, fid)
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I want to start a kirana shop"}},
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
        assert verify_track2_turn_contract(
            PlannerTurn.model_validate(t2),
            locale="en",
            previous_turn=PlannerTurn.model_validate(t1),
            seen_turn_ids={t1["turn_id"]},
            seen_snapshot_ids={t1["case_ref"]["snapshot_id"]},
            snapshot_day=t2["case_ref"]["as_of"],
        ) == []
        cid = t2["case_ref"]["case_id"]

        # 3. 3rd turn hits DURABLE Postgres attempt budget (max_attempts_per_case=2) -> 429 & 0 extra gateway calls!
        r3 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": t2["case_ref"], "action": {"kind": "review_task", "task_id": "task-quotes"}},
        )
        assert r3.status_code == 429
        assert r3.json()["error_code"] == "PLANNER_ATTEMPT_BUDGET_EXHAUSTED"
        assert len(fake_gw.calls) == 2

        # 4. Durable review-save idempotency SURVIVES clearing in-memory planner_session_store!
        op_id = f"op-durable-{uuid4().hex[:10]}"
        save_body = {
            "expected_revision": t2["case_ref"]["revision"],
            "expected_snapshot_id": t2["case_ref"]["snapshot_id"],
            "founder_confirmed": True,
            "plan_label": "Kirana Durable Plan",
            "operation_id": op_id,
        }
        r_save = await client.post(f"/v1/cofounder/planner/cases/{cid}/review-save", headers=headers, json=save_body)
        assert r_save.status_code == 200, r_save.text
        saved_vid = r_save.json()["venture_id"]

        # Simulate process restart: restore the pre-save state into store without any memory dict
        snapshot_state = planner_session_store.get(
            fid,
            cid,
            session_id=f"bearer:{__import__('jwt').decode(founder['token'], options={'verify_signature': False})['jti']}",
            permission_epoch=1,
        )
        assert snapshot_state is not None
        planner_session_store.clear()
        snapshot_state.persisted_venture_id = None
        planner_session_store.put(snapshot_state)

        r_replay = await client.post(f"/v1/cofounder/planner/cases/{cid}/review-save", headers=headers, json=save_body)
        assert r_replay.status_code == 200, r_replay.text
        assert r_replay.json()["already_saved"] is True
        assert r_replay.json()["venture_id"] == saved_vid

        r_conflict = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/review-save",
            headers=headers,
            json={**save_body, "plan_label": "Mutated Label"},
        )
        assert r_conflict.status_code == 409

        # Confirm exactly 1 row persisted in Postgres
        admin_engine = create_async_engine(get_settings().database_admin_url)
        try:
            async with admin_engine.begin() as conn:
                cnt = (
                    await conn.execute(
                        text("SELECT COUNT(*) FROM public.venture_cases WHERE founder_id = :fid"),
                        {"fid": fid},
                    )
                ).scalar_one()
                assert int(cnt) == 1
        finally:
            await admin_engine.dispose()

        # 5. Withdrawing planner egress consent immediately blocks further turns
        r_wd = await client.post(
            "/v1/consents",
            headers=headers,
            json={"purpose": PLANNER_EGRESS_PURPOSE, "policy_version": "v1", "action": "withdraw"},
        )
        assert r_wd.status_code == 201
        r_after_wd = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Blocked after withdraw"}},
        )
        assert r_after_wd.status_code == 403
        assert r_after_wd.json()["error"]["code"] == "PURPOSE_GRANT_REQUIRED"
    finally:
        await client.aclose()
