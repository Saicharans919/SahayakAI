"""Adversarial & contract tests for the hardened Founder Planning Service (all C2 release gates)."""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import Awaitable, Callable
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.api.v1 import venture_cases as reviewed_route
from app.api.v1.founder_planner import (
    get_planner_authority_verifier,
    get_planner_budget,
    get_planner_gateway,
)
from app.core.config import get_settings
from app.core.exceptions import SahayakError
from app.core.security import create_access_token, hash_session_token
from app.main import create_app
from app.schemas.founder_planner import (
    ROADMAP_PHASE_KEYS,
    ConfirmedDatedCashSchedule,
    EstablishmentRoadmap,
    FounderPlannerReviewSaveRequest,
    ModelHypothesisRecord,
    PlannerCaseRef,
    PlannerDatedCashEventInput,
    PlannerEvidence,
    PlannerTurn,
)
from app.services.cofounder.planner import store as save_store
from app.services.cofounder.planner.authority import (
    AUDIENCE_ATTESTED_PURPOSE,
    PLANNER_EGRESS_PURPOSE,
    PlannerAuthorityContext,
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
from app.services.cofounder.planner.grounding import build_grounding_packet
from app.services.cofounder.planner.store import (
    IST,
    PlannerCaseState,
    PlannerSessionStore,
    _save_request_digest,
    planner_session_store,
    save_ready,
    synthetic_test_session_store,
    trusted_ist_today,
)
from app.services.cofounder.planner.synthetic_corpus import (
    APPROVED_SYNTHETIC_SCENARIOS_BY_ID,
    is_permitted_synthetic_input,
)
from app.services.cofounder.planner.validator import (
    contains_disallowed_private_data,
    validate_and_project_model_output,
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
        check_authorized: Callable[[], Awaitable[None] | None],
    ) -> PlannerGatewayResult:
        res = check_authorized()
        if res is not None:
            await res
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
    if locale == "hi":
        hi_labels = {
            "target_customers": ("लक्षित ग्राहक", "पहले स्थानीय ग्राहकों की ज़रूरत समझें।"),
            "market_validation": ("बाज़ार जाँच", "खर्च से पहले पाँच परिवारों से बात करें।"),
            "premises": ("काम की जगह", "जाँचें कि घर की जगह सुरक्षित और उपयुक्त है या नहीं।"),
            "equipment": ("उपकरण", "केवल ज़रूरी औज़ार लिखें और स्वामित्व स्पष्ट करें।"),
            "sourcing": ("सामान की खरीद", "खरीद से पहले दो लिखित स्थानीय भाव लें।"),
            "startup_and_working_capital": ("शुरुआती और कार्यशील पूँजी", "घरेलू बचत को कारोबार की नकदी से अलग रखें।"),
            "pricing": ("कीमत निर्धारण", "कीमत तय करने से पहले लागत, समय और बर्बादी जोड़ें।"),
            "financing": ("कर्ज़ और वित्त", "जब तक संस्थापक न माँगे, कर्ज़ की सलाह नहीं दी जाती।"),
            "rules_to_verify": ("जाँचने योग्य नियम", "सरकारी पोर्टल पर पंजीकरण और स्थानीय नियम जाँचें।"),
            "selling_strategy": ("बिक्री का तरीका", "पक्के समय पर सीधे ऑर्डर से शुरुआत करें।"),
            "staged_launch": ("चरणबद्ध शुरुआत", "बड़ा कदम उठाने से पहले छोटा परीक्षण करें।"),
            "next_practical_action": ("अगला व्यावहारिक कदम", "आज बिना खर्च एक ग्राहक बातचीत करें।"),
        }
        hi_unknown = (
            extra_unknown
            if extra_unknown != "Local demand not yet checked"
            else "स्थानीय माँग अभी जाँची नहीं गई है।"
        )
        return [
            {
                "phase_key": k,
                "title": hi_labels[k][0],
                "guidance": hi_labels[k][1],
                "basis": "model_hypothesis" if k != "startup_and_working_capital" else "checked_calculation",
                "status": "pending" if k != "next_practical_action" else "ready_to_review",
                "evidence_refs": [],
                "unknowns": [hi_unknown],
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
    synthetic_test_session_store.clear()
    reset_planner_counters()
    monkeypatch.setenv("FOUNDER_PLANNER_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "false")
    monkeypatch.setenv("FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA", "false")
    monkeypatch.setenv("EMERGENCY_STOP_EGRESS", "false")
    monkeypatch.setenv("EMERGENCY_STOP_WRITES", "false")
    get_settings.cache_clear()
    yield
    planner_session_store.clear()
    synthetic_test_session_store.clear()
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


def _assert_private_no_store_headers(resp: httpx.Response) -> None:
    cc = resp.headers.get("cache-control", "").lower()
    assert "private" in cc and "no-store" in cc, f"Missing private, no-store on {resp.request.url} ({resp.status_code}): {resp.headers}"
    assert resp.headers.get("pragma", "").lower() == "no-cache", f"Missing Pragma: no-cache on {resp.request.url}"
    vary_tokens = {v.strip().lower() for v in resp.headers.get("vary", "").split(",") if v.strip()}
    assert "cookie" in vary_tokens and "authorization" in vary_tokens, f"Missing Cookie/Authorization in Vary on {resp.request.url}: {resp.headers}"


async def _grant_server_consents(client: httpx.AsyncClient, headers: dict[str, str], founder_id: UUID) -> None:
    r_forged = await client.post(
        "/v1/consents",
        headers=headers,
        json={"purpose": AUDIENCE_ATTESTED_PURPOSE, "policy_version": "v1", "action": "grant"},
    )
    assert r_forged.status_code == 422, f"Caller must not self-grant adult attestation: {r_forged.text}"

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

    assert is_permitted_synthetic_input(
        "Based on what I shared so far, please show me two distinct plausible business models and mark missing items as unknown."
    )
    assert not is_permitted_synthetic_input("My real shop in Vijayawada earns Rs 50000 daily")


# ---------------------------------------------------------------------------
# Gate 1: Full-context synthetic gate + server-only auth + pre-dispatch revalidation
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_boundary1_caller_headers_cannot_bypass_server_authority_or_synthetic_allowlist(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_gw = _FakePlannerGateway([])
    denied_auth = _FakeAuthorityVerifier(allow=False)
    allowed_auth = _FakeAuthorityVerifier(allow=True)
    budget = InMemoryPlannerAttemptBudget()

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
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": None,
                "action": {"kind": "start", "text": "I sew clothes"},
            },
        )
        assert r.status_code == 403
        assert r.json()["error"]["code"] == "AUDIENCE_NOT_ATTESTED"
        _assert_private_no_store_headers(r)
        assert len(fake_gw.calls) == 0
    finally:
        await client.aclose()

    monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA", "false")
    get_settings.cache_clear()
    raw_client = _make_unit_client(None, fake_auth=allowed_auth, fake_budget=budget)
    try:
        r = await raw_client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": None,
                "action": {"kind": "start", "text": "Unlisted real founder utterance about my shop"},
            },
        )
        assert r.status_code == 403
        assert r.json()["error"]["code"] == "SYNTHETIC_SESSION_REQUIRED"
        _assert_private_no_store_headers(r)

        rs = await raw_client.post(
            "/v1/cofounder/planner/synthetic-session",
            headers=headers,
            json={"scenario_id": "dairy_en_operating", "ttl_seconds": 900, "max_attempts": 4},
        )
        assert rs.status_code == 201, rs.text
        lease_headers = {**headers, "X-Sahayak-Synthetic-Session-Id": rs.json()["synthetic_session"]["synthetic_session_id"]}
        r2 = await raw_client.post(
            "/v1/cofounder/planner/turn",
            headers=lease_headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": None,
                "action": {"kind": "start", "text": "Unlisted real founder utterance about my shop"},
            },
        )
        assert r2.status_code == 403
        assert r2.json()["error"]["code"] == "SYNTHETIC_SESSION_SCENARIO_MISMATCH"
        _assert_private_no_store_headers(r2)
    finally:
        await raw_client.aclose()


@pytest.mark.asyncio
async def test_gate1_non_synthetic_edit_taints_case_and_blocks_subsequent_consider_and_review_task(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Non-synthetic /edit or dated-cash label taints the entire case -> 403 before budget/dispatch."""
    monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA", "false")
    get_settings.cache_clear()

    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})
    http_hits = 0

    async def _gemini_handler(_req: httpx.Request) -> httpx.Response:
        nonlocal http_hits
        http_hits += 1
        model_json = {
            "entry_mode": "challenge_idea",
            "business_category": "retail_vending",
            "stage": "compare",
            "reply": "Here are two grounded kirana models to compare.",
            "interaction_kind": "options",
            "options": [
                {
                    "id": f"opt-kirana-{http_hits}",
                    "title": f"Essentials counter {http_hits}",
                    "business_model_type": "buy_resell",
                    "reason": "Starts with small fast-moving goods.",
                    "target_customers": "Nearby families",
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["Wholesale rates unknown"],
                }
            ],
            "unknowns": ["Local rent unknown"],
            "fact_updates": [],
        }
        return httpx.Response(
            200,
            json={
                "modelVersion": "gemini-3.5-flash-lite",
                "usageMetadata": {"promptTokenCount": 40, "candidatesTokenCount": 80, "totalTokenCount": 120},
                "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(model_json)}]}}],
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(_gemini_handler)) as mock_http:
        gw = PinnedGeminiPlannerGateway(cfg, http_client=mock_http)
        budget = InMemoryPlannerAttemptBudget()
        app = create_app()
        app.dependency_overrides[get_planner_gateway] = lambda: gw
        app.dependency_overrides[get_planner_authority_verifier] = lambda: _FakeAuthorityVerifier()
        app.dependency_overrides[get_planner_budget] = lambda: budget

        # Run scenario-bound synthetic gate directly via service API (router uses enforce_synthetic_only when gw is real)
        from app.schemas.founder_planner import (
            FounderPlannerEditRequest,
            PlannerRequest,
            SyntheticTestSessionCreateRequest,
        )
        from app.services.cofounder.planner.authority import PlannerAuthorityContext
        from app.services.cofounder.planner.service import (
            create_synthetic_test_session,
            edit_planner_case,
            run_planner_turn,
        )

        dairy_start = (
            "I already run a small dairy resale route in Warangal with Rs 600 opening cash "
            "and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 collection is expected on day 4."
        )
        dairy_followup = (
            "I deliver to nearby households for 4 hours daily. Spoilage rate and exact ward jurisdiction are unknown. "
            "I do not want a loan."
        )
        kirana_followup = (
            "Day 1 ko Rs 1800 stock dena hai, Day 2 ko Rs 700 bill dena hai, aur Day 4 ko Rs 900 mil sakta hai. "
            "Loan nahi chahiye."
        )

        async def _start_dairy(sess_id: str) -> tuple[PlannerAuthorityContext, Any]:
            auth_ctx = PlannerAuthorityContext(
                founder_id=uuid4(),
                permission_epoch=1,
                session_id=sess_id,
                auth_mode="bearer",
                session_token_hash=None,
            )
            await create_synthetic_test_session(
                payload=SyntheticTestSessionCreateRequest(
                    scenario_id="dairy_en_operating",
                    ttl_seconds=900,
                    max_attempts=6,
                ),
                authority=auth_ctx,
                authority_verifier=_FakeAuthorityVerifier(),
                budget=budget,
                pinned_model="gemini-3.5-flash-lite",
                live_model_enabled=True,
                real_founder_data_allowed=False,
                emergency_stop_egress=False,
                app_env="development",
                has_injected_gateway=False,
                max_attempts_per_case=10,
            )
            turn = await run_planner_turn(
                payload=PlannerRequest(
                    version="founder-planner-ui-v1",
                    locale="en",
                    case_ref=None,
                    action={"kind": "start", "text": dairy_start},
                ),
                authority=auth_ctx,
                authority_verifier=_FakeAuthorityVerifier(),
                budget=budget,
                pinned_model="gemini-3.5-flash-lite",
                max_attempts_per_case=10,
                max_attempts_per_owner_hour=20,
                gateway=gw,
                check_authorized=lambda: None,
                enforce_synthetic_only=True,
            )
            return auth_ctx, turn

        def _dairy_sched_dict(base_day: date, *, opening: int = 60000, day1_amt: int = 30000, inflow_day: int = 4, inflow_auth: str = "expected") -> dict[str, Any]:
            return {
                "start_date": base_day.isoformat(),
                "opening_cash_paise": opening,
                "outflows_before_inflows": True,
                "events": [
                    {"event_date": (base_day + timedelta(days=1)).isoformat(), "label": "Day 1 milk purchase", "kind": "outflow", "amount_paise": day1_amt},
                    {"event_date": (base_day + timedelta(days=2)).isoformat(), "label": "Day 2 milk purchase", "kind": "outflow", "amount_paise": 30000},
                    {"event_date": (base_day + timedelta(days=3)).isoformat(), "label": "Day 3 milk purchase", "kind": "outflow", "amount_paise": 30000},
                    {"event_date": (base_day + timedelta(days=inflow_day)).isoformat(), "label": "Conditional collection", "kind": "inflow", "amount_paise": 90000, "inflow_authority": inflow_auth},
                ],
            }

        # Exact approved Dairy schedule stays approved and allows follow-up turn
        auth_ok, t1 = await _start_dairy("sess-dairy-ok")
        assert http_hits == 1
        d_as_of = date.fromisoformat(t1.case_ref.as_of)
        approved_edit = await edit_planner_case(
            case_id=t1.case_ref.case_id,
            payload=FounderPlannerEditRequest(
                expected_revision=t1.case_ref.revision,
                expected_snapshot_id=t1.case_ref.snapshot_id,
                expected_as_of=t1.case_ref.as_of,
                locale="en",
                confirm_business_category="food",
                confirm_entry_mode="existing_operator",
                dated_cash_schedule=_dairy_sched_dict(d_as_of),
            ),
            authority=auth_ok,
            authority_verifier=_FakeAuthorityVerifier(),
        )
        t_ok = await run_planner_turn(
            payload=PlannerRequest(
                version="founder-planner-ui-v1",
                locale="en",
                case_ref=approved_edit.case_ref,
                action={"kind": "review_task", "task_id": approved_edit.latest_turn.interaction.task.id},
            ),
            authority=auth_ok,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=budget,
            pinned_model="gemini-3.5-flash-lite",
            max_attempts_per_case=10,
            max_attempts_per_owner_hour=20,
            gateway=gw,
            check_authorized=lambda: None,
            enforce_synthetic_only=True,
        )
        assert http_hits == 2 and t_ok.case_ref.revision == approved_edit.case_ref.revision + 1

        # Each mutation must fail 403 REAL_FOUNDER_DATA_BLOCKED with 0 extra HTTP hits:
        # (a) shifted event_date, (b) mutated amount_paise, (c) inflow_authority promoted, (d) mutated paise_value, (e) cross-scenario mixing
        mutations: list[tuple[str, dict[str, Any]]] = [
            ("shifted_date", {"dated_cash_schedule": _dairy_sched_dict(d_as_of, inflow_day=5)}),
            ("mutated_amount", {"dated_cash_schedule": _dairy_sched_dict(d_as_of, day1_amt=30001)}),
            ("mutated_opening", {"dated_cash_schedule": _dairy_sched_dict(d_as_of, opening=60001)}),
            ("inflow_authority_confirmed", {"dated_cash_schedule": _dairy_sched_dict(d_as_of, inflow_auth="confirmed")}),
            ("mutated_paise_value", {"updates": [{"field": "available_capital", "action": "set", "value": "₹600 business only", "paise_value": 60001}]}),
        ]
        for label, edit_kwargs in mutations:
            hits_before = http_hits
            a_ctx, start_t = await _start_dairy(f"sess-mut-{label}")
            assert http_hits == hits_before + 1
            bad_edited = await edit_planner_case(
                case_id=start_t.case_ref.case_id,
                payload=FounderPlannerEditRequest(
                    expected_revision=start_t.case_ref.revision,
                    expected_snapshot_id=start_t.case_ref.snapshot_id,
                    expected_as_of=start_t.case_ref.as_of,
                    locale="en",
                    **edit_kwargs,
                ),
                authority=a_ctx,
                authority_verifier=_FakeAuthorityVerifier(),
            )
            # Clearing dated cash after a taint MUST NOT un-taint the case!
            if "dated_cash_schedule" in edit_kwargs:
                bad_edited = await edit_planner_case(
                    case_id=bad_edited.case_ref.case_id,
                    payload=FounderPlannerEditRequest(
                        expected_revision=bad_edited.case_ref.revision,
                        expected_snapshot_id=bad_edited.case_ref.snapshot_id,
                        expected_as_of=bad_edited.case_ref.as_of,
                        locale="en",
                        clear_dated_cash=True,
                    ),
                    authority=a_ctx,
                    authority_verifier=_FakeAuthorityVerifier(),
                )
            with pytest.raises(SahayakError) as exc_info:
                await run_planner_turn(
                    payload=PlannerRequest(
                        version="founder-planner-ui-v1",
                        locale="en",
                        case_ref=bad_edited.case_ref,
                        action={"kind": "review_task", "task_id": bad_edited.latest_turn.interaction.task.id},
                    ),
                    authority=a_ctx,
                    authority_verifier=_FakeAuthorityVerifier(),
                    budget=budget,
                    pinned_model="gemini-3.5-flash-lite",
                    max_attempts_per_case=10,
                    max_attempts_per_owner_hour=20,
                    gateway=gw,
                    check_authorized=lambda: None,
                    enforce_synthetic_only=True,
                )
            assert exc_info.value.status_code == 403 and exc_info.value.code == "REAL_FOUNDER_DATA_BLOCKED", label
            assert http_hits == hits_before + 1, label

        # (e) Cross-scenario mixing: Dairy start + Kirana follow-up text -> 403 before dispatch
        hits_before_mix = http_hits
        a_mix, start_mix = await _start_dairy("sess-cross-mix")
        assert http_hits == hits_before_mix + 1
        st_mix = planner_session_store.get(a_mix.founder_id, start_mix.case_ref.case_id, session_id="sess-cross-mix", permission_epoch=1)
        assert st_mix is not None
        st_mix.conversation_history.append({"role": "founder", "text": kirana_followup})
        planner_session_store.put(st_mix)
        with pytest.raises(SahayakError) as exc_mix:
            await run_planner_turn(
                payload=PlannerRequest(
                    version="founder-planner-ui-v1",
                    locale="en",
                    case_ref=start_mix.case_ref,
                    action={"kind": "consider", "hypothesis_id": start_mix.interaction.options[0].id},
                ),
                authority=a_mix,
                authority_verifier=_FakeAuthorityVerifier(),
                budget=budget,
                pinned_model="gemini-3.5-flash-lite",
                max_attempts_per_case=10,
                max_attempts_per_owner_hour=20,
                gateway=gw,
                check_authorized=lambda: None,
                enforce_synthetic_only=True,
            )
        assert exc_mix.value.status_code == 403 and exc_mix.value.code == "REAL_FOUNDER_DATA_BLOCKED"
        assert http_hits == hits_before_mix + 1
        # Keep dairy_followup referenced to confirm scenario contract stays clean
        assert dairy_followup


@pytest.mark.asyncio
async def test_gate1_predispatch_revision_recheck_blocks_concurrent_edit_with_zero_http_hits() -> None:
    """If a concurrent /edit advances revision before HTTP dispatch, fail 409 with 0 outbound hits."""
    from app.schemas.founder_planner import FounderPlannerEditRequest, PlannerRequest
    from app.services.cofounder.planner.authority import PlannerAuthorityContext
    from app.services.cofounder.planner.service import edit_planner_case, run_planner_turn

    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})
    http_hits = 0

    async def _handler(_req: httpx.Request) -> httpx.Response:
        nonlocal http_hits
        http_hits += 1
        model_json = {
            "entry_mode": "discover_skill",
            "business_category": "tailoring",
            "stage": "discover",
            "reply": "Do you own a sewing machine?",
            "interaction_kind": "question",
            "question": {"id": "q-1", "text": "Do you own a sewing machine?"},
            "unknowns": ["Local demand unknown"],
            "fact_updates": [],
        }
        return httpx.Response(
            200,
            json={
                "modelVersion": "gemini-3.5-flash-lite",
                "usageMetadata": {"promptTokenCount": 30, "candidatesTokenCount": 40, "totalTokenCount": 70},
                "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(model_json)}]}}],
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as mock_http:
        gw = PinnedGeminiPlannerGateway(cfg, http_client=mock_http)
        budget = InMemoryPlannerAttemptBudget()
        auth_ctx = PlannerAuthorityContext(
            founder_id=uuid4(),
            permission_epoch=1,
            session_id="sess-predispatch",
            auth_mode="bearer",
            session_token_hash=None,
        )
        t1 = await run_planner_turn(
            payload=PlannerRequest(
                version="founder-planner-ui-v1",
                locale="en",
                case_ref=None,
                action={"kind": "start", "text": "I know sewing"},
            ),
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=budget,
            pinned_model="gemini-3.5-flash-lite",
            max_attempts_per_case=5,
            max_attempts_per_owner_hour=10,
            gateway=gw,
            check_authorized=lambda: None,
            enforce_synthetic_only=False,
        )
        assert http_hits == 1

        # Intercept the pre-dispatch authority check inside gateway to simulate a concurrent /edit
        class _RacyAuthorityVerifier(_FakeAuthorityVerifier):
            def __init__(self) -> None:
                super().__init__()
                self.raced = False

            async def verify_planner_access(self, **kwargs: Any) -> None:
                await super().verify_planner_access(**kwargs)
                # 1st call is pre-flight; 2nd call is inside _revalidate_before_dispatch right before client.post
                if self.calls == 2 and not self.raced:
                    self.raced = True
                    await edit_planner_case(
                        case_id=t1.case_ref.case_id,
                        payload=FounderPlannerEditRequest(
                            expected_revision=t1.case_ref.revision,
                            expected_snapshot_id=t1.case_ref.snapshot_id,
                            expected_as_of=t1.case_ref.as_of,
                            locale="en",
                            updates=[{"field": "resources_equipment", "action": "withdraw", "reason": "Returned machine"}],
                        ),
                        authority=auth_ctx,
                        authority_verifier=_FakeAuthorityVerifier(),
                    )

        with pytest.raises(SahayakError) as exc_info:
            await run_planner_turn(
                payload=PlannerRequest(
                    version="founder-planner-ui-v1",
                    locale="en",
                    case_ref=t1.case_ref,
                    action={"kind": "answer", "question_id": "q-1", "text": "Yes borrowed"},
                ),
                authority=auth_ctx,
                authority_verifier=_RacyAuthorityVerifier(),
                budget=budget,
                pinned_model="gemini-3.5-flash-lite",
                max_attempts_per_case=5,
                max_attempts_per_owner_hour=10,
                gateway=gw,
                check_authorized=lambda: None,
                enforce_synthetic_only=False,
            )
        assert exc_info.value.status_code == 409
        assert exc_info.value.code == "PLANNER_CONCURRENT_MODIFICATION"
        # ZERO outbound HTTP hit for the stale turn!
        assert http_hits == 1


@pytest.mark.asyncio
async def test_gate1_gateway_revalidates_async_authority_immediately_before_http_dispatch() -> None:
    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})
    hits = 0

    async def _handler(_req: httpx.Request) -> httpx.Response:
        nonlocal hits
        hits += 1
        return httpx.Response(500, json={"error": "should never reach network"})

    async def _revoke_right_before_send() -> None:
        await asyncio.sleep(0)
        raise SahayakError(
            code="PURPOSE_GRANT_REQUIRED",
            message_en="Revoked before dispatch.",
            message_te="రద్దు చేయబడింది.",
            message_hi="रद्द कर दिया गया।",
            status_code=403,
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as http_client:
        gw = PinnedGeminiPlannerGateway(cfg, http_client=http_client)
        with pytest.raises(SahayakError) as exc_info:
            await gw.generate_plan_turn(
                system_prompt="sys",
                user_payload={"k": "v"},
                response_schema={"type": "OBJECT"},
                check_authorized=_revoke_right_before_send,
            )
        assert exc_info.value.code == "PURPOSE_GRANT_REQUIRED"
        assert hits == 0


# ---------------------------------------------------------------------------
# Gate 2: Strict provenance, model completeness, unique options & unsupported claims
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
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": None,
                "action": {"kind": "start", "text": "My dairy has Rs 600 opening and Rs 300 daily cost"},
            },
        )
        assert r1.status_code == 200, r1.text
        _assert_private_no_store_headers(r1)
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]
        detail_r = await client.get(f"/v1/cofounder/planner/cases/{cid}", headers=headers)
        _assert_private_no_store_headers(detail_r)
        detail = detail_r.json()

        assert detail["business_category"] == "custom"
        assert detail["suggested_category"] == "food"
        assert detail["entry_mode"] == "discover_skill"
        assert detail["suggested_entry_mode"] == "existing_operator"
        assert all(s["provenance"] == "founder_verbatim" for s in detail["founder_statements"])
        assert detail["checked_calculations"] == []
        draft_ids = [d["draft_id"] for d in detail["proposed_fact_extractions"] if d["status"] == "unconfirmed_model_suggestion"]
        assert len(draft_ids) == 2

        r_edit = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json={
                "expected_revision": t1["case_ref"]["revision"],
                "expected_snapshot_id": t1["case_ref"]["snapshot_id"],
                "expected_as_of": t1["case_ref"]["as_of"],
                "locale": "en",
                "confirm_draft_ids": draft_ids,
                "confirm_business_category": "food",
                "confirm_entry_mode": "existing_operator",
            },
        )
        assert r_edit.status_code == 200, r_edit.text
        _assert_private_no_store_headers(r_edit)
        edited = r_edit.json()
        assert edited["business_category"] == "food"
        assert edited["entry_mode"] == "existing_operator"
        assert edited["confirmed_dated_cash_schedule"] is not None
        sched_readback = edited["confirmed_dated_cash_schedule"]
        assert sched_readback["schedule_revision"] == 1
        assert sched_readback["confirmed_at_case_revision"] == edited["case_ref"]["revision"]
        assert sched_readback["confirmed_as_of"] == edited["case_ref"]["as_of"]
        inflow_ev = next(e for e in sched_readback["events"] if e["kind"] == "inflow")
        assert inflow_ev["inflow_authority"] == "expected"
        assert any(s["provenance"] == "founder_confirmed_edit" and s["field"] == "available_capital" for s in edited["founder_statements"])
        dated = [c for c in edited["checked_calculations"] if c["engine_source"] == "dated_cash"]
        assert len(dated) == 1
        assert dated[0]["schedule_revision"] == 1
        assert dated[0]["confirmed_at_case_revision"] == edited["case_ref"]["revision"]
        assert dated[0]["inflow_authority_policy"] == "confirmed_only_authoritative"
        assert dated[0]["expected_inflows_excluded_count"] == 1
        assert dated[0]["expected_inflows_excluded_paise"] == 90000
        assert dated[0]["has_cash_shortfall"] is True
        assert dated[0]["first_shortfall_day"] == 3
        assert dated[0]["first_shortfall_paise"] == 30000
        assert dated[0]["ending_balance_paise"] == -30000
        assert len(dated[0]["daily_steps"]) == 3
        assert dated[0]["projected_with_expected_inflows"] is not None
        assert dated[0]["projected_with_expected_inflows"]["ending_balance_paise"] == 60000
    finally:
        await client.aclose()


def test_gate2_validator_rejects_duplicate_reused_options_missing_basis_and_unsupported_claims() -> None:
    ref = PlannerCaseRef(case_id="plan-1", snapshot_id="snap-2-abc", revision=2, as_of="2026-12-28")
    catalog = [
        PlannerEvidence(id="f-1", status="founder_reported", label="Knows tailoring", source_ref=None, checked_on=None),
        PlannerEvidence(id="unk-local-market", status="unknown", label="Demand unknown", source_ref=None, checked_on=None),
    ]

    def _run(raw: dict[str, Any], *, prior_hyps: set[str] | None = None, chosen_id: str | None = None) -> list[str]:
        _turn, _rm, errs = validate_and_project_model_output(
            raw_payload=raw,
            turn_id="turn-test-2",
            case_ref=ref,
            locale="en",
            evidence_catalog=catalog,
            allowed_stage_fallback="compare",
            chosen_hypothesis_id=chosen_id,
            chosen_model_title="Chosen",
            existing_hypothesis_ids=prior_hyps,
            financing_requested=False,
            zero_capital_mode=False,
            has_cash_shortfall=False,
            previous_turn=None,
            seen_turn_ids=set(),
            seen_snapshot_ids=set(),
        )
        return errs

    # 1. Duplicate option IDs must reject (no silent rename)
    errs = _run({
        "stage": "compare",
        "reply": "Compare two options.",
        "interaction_kind": "options",
        "options": [
            {"id": "opt-dup", "title": "Home tailoring", "reason": "Uses home space.", "evidence_refs": ["f-1"], "unknowns": ["Demand unknown"]},
            {"id": "opt-dup", "title": "Alteration pickup", "reason": "Repeat service.", "evidence_refs": ["f-1"], "unknowns": ["Demand unknown"]},
        ],
        "unknowns": ["Demand unknown"],
    })
    assert "duplicate_option_ids" in errs

    # 2. Reused prior hypothesis ID must reject
    errs = _run({
        "stage": "compare",
        "reply": "Compare option.",
        "interaction_kind": "options",
        "options": [
            {"id": "opt-old", "title": "Home tailoring", "reason": "Uses home space.", "evidence_refs": ["f-1"], "unknowns": ["Demand unknown"]},
        ],
        "unknowns": ["Demand unknown"],
    }, prior_hyps={"opt-old"})
    assert "reused_option_id:opt-old" in errs

    # 3. Missing evidence_refs on option must reject
    errs = _run({
        "stage": "compare",
        "reply": "Compare option.",
        "interaction_kind": "options",
        "options": [
            {"id": "opt-a", "title": "Home tailoring", "reason": "Uses home space.", "evidence_refs": [], "unknowns": ["Demand unknown"]},
        ],
        "unknowns": ["Demand unknown"],
    })
    assert "option_1_missing_evidence_ref" in errs

    # 4. Missing unknowns on option without reviewed_source must reject (no silent fabrication)
    errs = _run({
        "stage": "compare",
        "reply": "Compare option.",
        "interaction_kind": "options",
        "options": [
            {"id": "opt-a", "title": "Home tailoring", "reason": "Uses home space.", "evidence_refs": ["f-1"], "unknowns": []},
        ],
        "unknowns": ["Demand unknown"],
    })
    assert "option_1_missing_unknowns" in errs

    # 5. Blocked task without unknowns must reject
    errs = _run({
        "stage": "establish",
        "reply": "Hold on spending.",
        "interaction_kind": "task",
        "task": {"id": "t-1", "title": "Buy stock", "reason": "Need funds first.", "status": "blocked", "evidence_refs": ["f-1"], "unknowns": []},
        "unknowns": ["Cash unknown"],
        "roadmap": _full_roadmap("en"),
    }, chosen_id="opt-a")
    assert "blocked_task_missing_unknowns" in errs

    # 6. Roadmap phase missing both evidence_refs and unknowns must reject
    bad_rm = _full_roadmap("en")
    bad_rm[0]["evidence_refs"] = []
    bad_rm[0]["unknowns"] = []
    errs = _run({
        "stage": "establish",
        "reply": "Check first action.",
        "interaction_kind": "task",
        "task": {"id": "t-1", "title": "Talk to buyers", "reason": "No spend.", "status": "ready_to_review", "evidence_refs": ["f-1"], "unknowns": ["Demand unknown"]},
        "unknowns": ["Demand unknown"],
        "roadmap": bad_rm,
    }, chosen_id="opt-a")
    assert "roadmap_phase_missing_basis:target_customers" in errs

    # 7. Unsupported earnings, demand, eligibility & license exemption claims must reject
    for claim_text, expected_err in (
        ("You can earn ₹15,000/month from home tailoring.", "reply_unsupported_earnings_claim"),
        ("There is high demand in your neighborhood for this.", "reply_unsupported_demand_claim"),
        ("You are eligible for Mudra financing today.", "reply_unsupported_eligibility_claim"),
        ("No FSSAI license needed for small home food.", "reply_unsupported_eligibility_claim"),
    ):
        errs = _run({
            "stage": "discover",
            "reply": claim_text,
            "interaction_kind": "question",
            "question": {"id": "q-1", "text": "What tools do you have?"},
            "unknowns": ["Local market unknown"],
        })
        assert expected_err in errs, f"Expected {expected_err} for {claim_text!r}, got {errs}"


# ---------------------------------------------------------------------------
# Gate 3: Exact (case_id, revision, snapshot_id, as_of) CAS, IST date & non-cacheable headers
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_boundary3_concurrent_edit_inflight_revocation_and_as_of_mismatch() -> None:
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

    gw_init = _FakePlannerGateway([turn1_resp])
    c_init = _make_unit_client(gw_init, fake_auth=auth, fake_budget=budget)
    _fid, headers = _auth_headers()
    try:
        r1 = await c_init.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I know sewing"}},
        )
        assert r1.status_code == 200
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]
        wrong_as_of = (date.fromisoformat(t1["case_ref"]["as_of"]) - timedelta(days=1)).isoformat()

        # as_of mismatch rejected on /turn, /edit, and /review-save -> 409 PLANNER_STALE_STATE
        r_stale_turn = await c_init.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": {**t1["case_ref"], "as_of": wrong_as_of},
                "action": {"kind": "answer", "question_id": "q-1", "text": "Yes"},
            },
        )
        assert r_stale_turn.status_code == 409 and r_stale_turn.json()["error"]["code"] == "PLANNER_STALE_STATE"
        _assert_private_no_store_headers(r_stale_turn)

        r_stale_edit = await c_init.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json={
                "expected_revision": t1["case_ref"]["revision"],
                "expected_snapshot_id": t1["case_ref"]["snapshot_id"],
                "expected_as_of": wrong_as_of,
                "locale": "en",
                "updates": [],
            },
        )
        assert r_stale_edit.status_code == 409 and r_stale_edit.json()["error"]["code"] == "PLANNER_STALE_STATE"

        r_stale_save = await c_init.post(
            f"/v1/cofounder/planner/cases/{cid}/review-save",
            headers=headers,
            json={
                "expected_revision": t1["case_ref"]["revision"],
                "expected_snapshot_id": t1["case_ref"]["snapshot_id"],
                "expected_as_of": wrong_as_of,
                "founder_confirmed": True,
                "plan_label": "Tailor Test Plan",
                "operation_id": f"op-stale-{uuid4().hex[:8]}",
            },
        )
        assert r_stale_save.status_code == 403 and r_stale_save.json()["error"]["code"] == "PLANNER_SAVE_COOKIE_REQUIRED"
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
        r_edit = await c_slow.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json={
                "expected_revision": t1["case_ref"]["revision"],
                "expected_snapshot_id": t1["case_ref"]["snapshot_id"],
                "expected_as_of": t1["case_ref"]["as_of"],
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
        after = (await c_slow.get(f"/v1/cofounder/planner/cases/{cid}", headers=headers)).json()
        assert after["case_ref"] == edited_ref
    finally:
        await c_slow.aclose()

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


def test_trusted_ist_today_matches_utc_plus_0530() -> None:
    expected = datetime.now(UTC).astimezone(IST).date()
    assert trusted_ist_today() == expected


@pytest.mark.asyncio
async def test_private_no_store_headers_on_2xx_4xx_and_5xx_across_private_prefixes() -> None:
    boom_gw = _FakePlannerGateway([RuntimeError("boom")])
    client = _make_unit_client(boom_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    _fid, headers = _auth_headers()
    try:
        # 2xx planner status
        _assert_private_no_store_headers(await client.get("/v1/cofounder/planner/status", headers=headers))
        # 4xx auth / consents / venture-cases / planner
        _assert_private_no_store_headers(await client.get("/v1/auth/me"))
        _assert_private_no_store_headers(await client.get("/v1/consents"))
        _assert_private_no_store_headers(await client.get("/v1/venture-cases"))
        _assert_private_no_store_headers(await client.get("/v1/cofounder/planner/cases/does-not-exist", headers=headers))
    finally:
        await client.aclose()

    # 5xx response path via raising app middleware inside transport
    from fastapi import APIRouter

    app = create_app()
    r = APIRouter()

    @r.get("/v1/cofounder/planner/_test_500")
    async def _raise_500() -> dict[str, str]:
        raise RuntimeError("synthetic 500")

    app.include_router(r)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://testserver",
    ) as c500:
        resp500 = await c500.get("/v1/cofounder/planner/_test_500")
        assert resp500.status_code == 500
        _assert_private_no_store_headers(resp500)


# ---------------------------------------------------------------------------
# Gate 4: Strict provider attestation + structured dated-cash day-by-day checks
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

    # 1. Missing modelVersion
    hits, err = await _run_case({
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_IDENTITY_UNVERIFIED"

    # 2. Mismatched modelVersion
    hits, err = await _run_case({
        "modelVersion": "gemini-2.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_MODEL_MISMATCH" and err.observed_model == "UNVERIFIED_OTHER_MODEL"

    # 3. promptFeedback.blockReason
    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "promptFeedback": {"blockReason": "SAFETY"},
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_INCOMPLETE" and err.finish_reason == "SAFETY"

    # 4. Empty candidate text with STOP
    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "   "}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_INCOMPLETE"

    # 5. Non-STOP finishReason
    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "MAX_TOKENS", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_INCOMPLETE" and err.finish_reason == "MAX_TOKENS"

    # 6. Zero usageMetadata or inconsistent totalTokenCount
    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 0, "candidatesTokenCount": 5, "totalTokenCount": 5},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_USAGE_UNVERIFIED"

    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 10, "totalTokenCount": 12},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_USAGE_UNVERIFIED"

    # 7. Reject missing/multiple candidates, tool/code parts, non-text parts, visible thought parts, and invalid thoughtSignature placement
    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_INCOMPLETE"
    assert err.rejection_reason == "candidates_missing_or_empty"
    assert err.diagnostics is not None and err.diagnostics["candidate_completeness"] == "missing_or_empty"

    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [
            {"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}},
            {"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}},
        ],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_INCOMPLETE"
    assert err.rejection_reason == "multiple_candidates_returned"
    assert err.diagnostics is not None and err.diagnostics["candidate_completeness"] == "multiple_candidates"

    for tool_candidate in (
        {"finishReason": "STOP", "content": {"parts": [{"functionCall": {"name": "write_db", "args": {}}}]}},
        {"finishReason": "STOP", "content": {"parts": [{"executableCode": {"language": "PYTHON", "code": "print(1)"}}]}},
        {"finishReason": "STOP", "functionCalls": [{"name": "write_db"}], "content": {"parts": [{"text": good_text}]}},
    ):
        hits, err = await _run_case({
            "modelVersion": "gemini-3.5-flash-lite",
            "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
            "candidates": [tool_candidate],
        })
        assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_INCOMPLETE", tool_candidate
        assert err.rejection_reason == "tool_call_part_disallowed"
        assert err.diagnostics is not None and err.diagnostics["thought_or_tool_content"] == "tool_part_present"

    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"inlineData": {"mimeType": "text/plain", "data": "abc"}}]}}],
    })
    assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_INCOMPLETE"
    assert err.rejection_reason == "non_text_part_disallowed"
    assert err.diagnostics is not None and err.diagnostics["thought_or_tool_content"] == "non_text_part_present"

    for thought_parts in (
        [{"text": "internal thought", "thought": True}],
        [{"text": "internal thought", "thought": True}, {"text": good_text}],
    ):
        hits, err = await _run_case({
            "modelVersion": "gemini-3.5-flash-lite",
            "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
            "candidates": [{"finishReason": "STOP", "content": {"parts": thought_parts}}],
        })
        assert hits == 1 and err is not None and err.code == "PLANNER_PROVIDER_INCOMPLETE"
        assert err.rejection_reason == "thought_content_part_disallowed"
        assert err.diagnostics is not None and err.diagnostics["thought_or_tool_content"] == "thought_part_present"

    # thoughtSignature placement/metadata violations
    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "{", "thoughtSignature": "sig-non-final"}, {"text": "}"}]}}],
    })
    assert hits == 1 and err is not None and err.rejection_reason == "thought_signature_non_final_part"
    assert err.diagnostics is not None and err.diagnostics["final_text_thought_signature"] == "non_final_part"

    hits, err = await _run_case({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"parts": [{"thoughtSignature": "sig-only"}]}}],
    })
    assert hits == 1 and err is not None and err.rejection_reason == "thought_signature_without_text"
    assert err.diagnostics is not None and err.diagnostics["final_text_thought_signature"] == "missing_text"

    for bad_sig in ("", "   ", 123, "x" * 32_769):
        hits, err = await _run_case({
            "modelVersion": "gemini-3.5-flash-lite",
            "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
            "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text, "thoughtSignature": bad_sig}]}}],
        })
        assert hits == 1 and err is not None and err.rejection_reason == "thought_signature_invalid_metadata"
        assert err.diagnostics is not None and err.diagnostics["final_text_thought_signature"] == "invalid_metadata"

    # 8. Reject missing usageMetadata, missing totalTokenCount, non-exact sum (with/without thoughts), out-of-bounds tokens, tool tokens, and cached > prompt
    for bad_usage, expected_reason in (
        (None, "usage_metadata_missing"),
        ({"promptTokenCount": 10, "candidatesTokenCount": 5}, "total_tokens_missing_or_out_of_bounds"),
        ({"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 50}, "token_total_accounting_mismatch"),
        ({"promptTokenCount": 10, "candidatesTokenCount": 5, "thoughtsTokenCount": 40, "totalTokenCount": 15}, "token_total_accounting_mismatch"),
        ({"promptTokenCount": 10, "candidatesTokenCount": 4097, "totalTokenCount": 4107}, "candidate_tokens_invalid_or_out_of_bounds"),
        ({"promptTokenCount": 65537, "candidatesTokenCount": 5, "totalTokenCount": 65542}, "prompt_tokens_invalid_or_out_of_bounds"),
        ({"promptTokenCount": 10, "candidatesTokenCount": 5, "thoughtsTokenCount": 16385, "totalTokenCount": 16400}, "thought_tokens_invalid_or_out_of_bounds"),
        ({"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15, "toolUsePromptTokenCount": 2}, "tool_use_tokens_disallowed"),
        ({"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15, "cachedContentTokenCount": 11}, "cached_tokens_invalid_or_out_of_bounds"),
    ):
        env_payload: dict[str, Any] = {
            "modelVersion": "gemini-3.5-flash-lite",
            "candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": good_text}]}}],
        }
        if bad_usage is not None:
            env_payload["usageMetadata"] = bad_usage
        hits, err = await _run_case(env_payload)
        assert hits == 1 and err is not None and err.code == "PLANNER_USAGE_UNVERIFIED", bad_usage
        assert err.rejection_reason == expected_reason, bad_usage

    # 9. Valid Gemini 3+ offline fixtures succeed (final-text thoughtSignature, thoughtsTokenCount accounting, multi-part text, thought=False, cachedContentTokenCount)
    async def _run_result(payload: dict[str, Any]) -> Any:
        async def _handler(_req: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json=payload)

        async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as http_client:
            gw = PinnedGeminiPlannerGateway(cfg, http_client=http_client)
            return await gw.generate_plan_turn(
                system_prompt="sys",
                user_payload={"a": 1},
                response_schema={"type": "OBJECT"},
                check_authorized=lambda: None,
            )

    res_plain = await _run_result({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": good_text}]}}],
    })
    assert res_plain.thoughts_tokens == 0 and res_plain.final_text_thought_signature_present is False

    opaque_sig = "OPAQUE_SIG_NEVER_STORED_123"
    res_sig_thoughts = await _run_result({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {
            "promptTokenCount": 10,
            "candidatesTokenCount": 5,
            "thoughtsTokenCount": 40,
            "cachedContentTokenCount": 4,
            "totalTokenCount": 55,
        },
        "candidates": [
            {
                "finishReason": "STOP",
                "content": {
                    "role": "model",
                    "parts": [{"text": good_text, "thought": False, "thoughtSignature": opaque_sig}],
                },
            }
        ],
    })
    assert res_sig_thoughts.thoughts_tokens == 40
    assert res_sig_thoughts.final_text_thought_signature_present is True
    assert opaque_sig not in json.dumps(res_sig_thoughts.raw_payload)

    res_multipart = await _run_result({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [
            {
                "finishReason": "STOP",
                "content": {
                    "role": "model",
                    "parts": [
                        {"text": good_text[:8]},
                        {"text": good_text[8:], "thoughtSignature": "FINAL_PART_SIG"},
                    ],
                },
            }
        ],
    })
    assert res_multipart.final_text_thought_signature_present is True
    assert res_multipart.raw_payload == {"reply": "ok", "stage": "discover"}

    # 10. Upstream 503 -> EXACTLY 1 attempt
    hits, err = await _run_case({"error": {"message": "secret upstream detail"}}, status_code=503)
    assert hits == 1 and err is not None and err.status_code == 503 and "secret upstream detail" not in err.message_en


@pytest.mark.asyncio
async def test_boundary4_rejects_302_duplicate_keys_explicit_nulls_padded_sigs_and_model_echo() -> None:
    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})
    good_text = json.dumps({"reply": "ok", "stage": "discover"})

    async def _send_raw(status_code: int, raw_body: bytes, *, headers: dict[str, str] | None = None) -> tuple[int, PlannerProviderError | None]:
        hits = 0

        async def _handler(_req: httpx.Request) -> httpx.Response:
            nonlocal hits
            hits += 1
            return httpx.Response(status_code, content=raw_body, headers=headers or {"content-type": "application/json"})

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

    valid_json_bytes = json.dumps({
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": good_text}]}}],
    }).encode("utf-8")

    # 1. HTTP 302 redirect (even with valid JSON body & Location header) -> rejected, no redirect follow, 1 hit
    hits, err = await _send_raw(302, valid_json_bytes, headers={"location": "https://evil.example/steal", "content-type": "application/json"})
    assert hits == 1 and err is not None
    assert err.code == "PLANNER_PROVIDER_ERROR" and err.status_code == 502 and err.provider_status == 302
    assert err.rejection_reason == "provider_http_error"

    # 2. Duplicate JSON keys in outer HTTP envelope (top-level and nested) -> rejected
    dup_envelopes = [
        b'{"modelVersion":"bad","modelVersion":"gemini-3.5-flash-lite","usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5,"totalTokenCount":15},"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"{\\"reply\\":\\"ok\\",\\"stage\\":\\"discover\\"}"}]}}]}',
        b'{"modelVersion":"gemini-3.5-flash-lite","usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5,"thoughtsTokenCount":99,"thoughtsTokenCount":0,"totalTokenCount":15},"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"{\\"reply\\":\\"ok\\",\\"stage\\":\\"discover\\"}"}]}}]}',
        b'{"modelVersion":"gemini-3.5-flash-lite","usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5,"totalTokenCount":15},"candidates":[],"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"{\\"reply\\":\\"ok\\",\\"stage\\":\\"discover\\"}"}]}}]}',
    ]
    for dup_bytes in dup_envelopes:
        hits, err = await _send_raw(200, dup_bytes)
        assert hits == 1 and err is not None
        assert err.code == "PLANNER_OUTPUT_MALFORMED" and err.rejection_reason == "response_not_json"

    # 3. Explicit null thought/tool/cached token counts -> rejected
    for null_field, expected_reason, expected_diag in (
        ("thoughtsTokenCount", "thought_tokens_invalid_or_out_of_bounds", "thought_tokens_invalid"),
        ("toolUsePromptTokenCount", "tool_use_tokens_disallowed", "tool_use_tokens_disallowed"),
        ("cachedContentTokenCount", "cached_tokens_invalid_or_out_of_bounds", "cached_tokens_invalid"),
    ):
        payload = {
            "modelVersion": "gemini-3.5-flash-lite",
            "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15, null_field: None},
            "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": good_text}]}}],
        }
        hits, err = await _send_raw(200, json.dumps(payload).encode("utf-8"))
        assert hits == 1 and err is not None
        assert err.code == "PLANNER_USAGE_UNVERIFIED", null_field
        assert err.rejection_reason == expected_reason, null_field
        assert err.diagnostics is not None and err.diagnostics["token_accounting"] == expected_diag

    # 4. Explicit null content.role -> rejected
    null_role_payload = {
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"role": None, "parts": [{"text": good_text}]}}],
    }
    hits, err = await _send_raw(200, json.dumps(null_role_payload).encode("utf-8"))
    assert hits == 1 and err is not None
    assert err.code == "PLANNER_PROVIDER_INCOMPLETE" and err.rejection_reason == "unexpected_content_role"

    # 5. Oversized whitespace-padded thoughtSignature & any whitespace inside thoughtSignature -> rejected
    for bad_sig in (" " * 40_000 + "abc" + " " * 40_000, " abc ", "ab cd", "ab\ncd"):
        sig_payload = {
            "modelVersion": "gemini-3.5-flash-lite",
            "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
            "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": good_text, "thoughtSignature": bad_sig}]}}],
        }
        hits, err = await _send_raw(200, json.dumps(sig_payload).encode("utf-8"))
        assert hits == 1 and err is not None
        assert err.code == "PLANNER_PROVIDER_INCOMPLETE"
        assert err.rejection_reason == "thought_signature_invalid_metadata"
        assert err.diagnostics is not None and err.diagnostics["final_text_thought_signature"] == "invalid_metadata"

    # 6. Oversized whitespace-padded text -> rejected
    padded_text_payload = {
        "modelVersion": "gemini-3.5-flash-lite",
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
        "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": (" " * 131_073) + good_text}]}}],
    }
    hits, err = await _send_raw(200, json.dumps(padded_text_payload).encode("utf-8"))
    assert hits == 1 and err is not None
    assert err.code == "PLANNER_PROVIDER_INCOMPLETE" and err.rejection_reason == "text_length_exceeded"

    # 7. Never echo arbitrary provider modelVersion in HTTP 502 error response
    async def _bad_model_handler(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "modelVersion": "ARBITRARY_SECRET_MODEL_STRING_999",
                "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
                "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": good_text}]}}],
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(_bad_model_handler)) as mock_http:
        gw = PinnedGeminiPlannerGateway(cfg, http_client=mock_http)
        client = _make_unit_client(gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
        _, headers = _auth_headers()
        try:
            r = await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Kirana shop"}},
            )
            assert r.status_code == 502, r.text
            body = r.json()
            assert body["error_code"] == "PLANNER_MODEL_MISMATCH"
            assert body["observed_model"] == "UNVERIFIED_OTHER_MODEL"
            assert body["rejection_reason"] == "model_version_mismatch"
            assert "ARBITRARY_SECRET_MODEL_STRING_999" not in r.text
        finally:
            await client.aclose()


@pytest.mark.asyncio
async def test_boundary4_http_502_hold_exposes_enum_diagnostics_without_raw_provider_leaks() -> None:
    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})

    async def _handler(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "modelVersion": "gemini-3.5-flash-lite",
                "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
                "candidates": [
                    {
                        "finishReason": "CUSTOM_RAW_FINISH_REASON",
                        "content": {
                            "role": "model",
                            "parts": [{"text": "SECRET_RAW_TEXT", "thoughtSignature": "SECRET_SIG_TOKEN"}],
                        },
                    }
                ],
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as mock_http:
        gw = PinnedGeminiPlannerGateway(cfg, http_client=mock_http)
        client = _make_unit_client(gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
        _, headers = _auth_headers()
        try:
            r = await client.post(
                "/v1/cofounder/planner/turn",
                headers=headers,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "en",
                    "case_ref": None,
                    "action": {"kind": "start", "text": "Kirana shop"},
                },
            )
            assert r.status_code == 502, r.text
            body = r.json()
            assert body["status"] == "hold"
            assert body["error_code"] == "PLANNER_PROVIDER_INCOMPLETE"
            assert body["finish_reason"] == "OTHER_UNKNOWN"
            assert body["rejection_reason"] == "finish_reason_not_stop"
            assert body["diagnostics"] == {
                "candidate_completeness": "malformed_structure",
                "finish_reason_status": "other_non_stop",
                "thought_or_tool_content": "not_evaluated",
                "final_text_thought_signature": "not_evaluated",
                "token_accounting": "verified",
            }
            for secret in ("SECRET_RAW_TEXT", "SECRET_SIG_TOKEN", "CUSTOM_RAW_FINISH_REASON"):
                assert secret not in r.text
        finally:
            await client.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "provider_fault",
    [
        httpx.ConnectError,
        httpx.ReadError,
        httpx.WriteError,
        httpx.CloseError,
        httpx.RemoteProtocolError,
        httpx.ProxyError,
        httpx.DecodingError,
        httpx.ReadTimeout,
        503,
    ],
)
@pytest.mark.parametrize("has_prior_turn", [False, True])
async def test_private_synthetic_transport_hold_preserves_exact_case_and_consumes_attempt(
    provider_fault: type[httpx.RequestError] | int, has_prior_turn: bool
) -> None:
    # Pinned gateway exercises the actual HTTP decoder, but its MockTransport
    # cannot make network calls. A failed start or answer never admits a turn.
    cfg = get_settings().model_copy(update={"gemini_api_key": "fake-offline-test-key"})
    scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID["kirana_hi_hinglish"]
    followup = "Main din mein 6 ghante de sakta hoon, wholesale price abhi confirm nahi hai."
    marker = "SECRET_PROVIDER_CONNECTION_DETAIL"
    hits = 0

    async def _handler(req: httpx.Request) -> httpx.Response:
        nonlocal hits
        hits += 1
        if has_prior_turn and hits == 1:
            inner = {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "पहले दुकान की जगह की पुष्टि करें।",
                "interaction_kind": "question",
                "question": {"id": "q-place", "text": "क्या दुकान के लिए जगह तय हुई है?"},
                "unknowns": ["स्थानीय माँग की पुष्टि बाकी है।"],
                "fact_updates": [],
            }
            return httpx.Response(
                200,
                json={
                    "modelVersion": "gemini-3.5-flash-lite",
                    "usageMetadata": {"promptTokenCount": 20, "candidatesTokenCount": 10, "totalTokenCount": 30},
                    "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": json.dumps(inner)}]}}],
                },
            )
        if isinstance(provider_fault, int):
            return httpx.Response(provider_fault, json={"error": {"message": marker}})
        raise provider_fault(marker, request=req)

    async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as mock_http:
        gw = PinnedGeminiPlannerGateway(cfg, http_client=mock_http)
        client = _make_unit_client(gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
        _, headers = _auth_headers()
        async with client:
            # The initial fault spends the final attempt. A continuation fault
            # has one more reservation available but must not re-use its text.
            cap = 3 if has_prior_turn else 1
            opened = await client.post(
                "/v1/cofounder/planner/synthetic-session",
                headers=headers,
                json={"scenario_id": scenario.scenario_id, "ttl_seconds": 120, "max_attempts": cap},
            )
            assert opened.status_code == 201, opened.text
            headers["X-Sahayak-Synthetic-Session-Id"] = opened.json()["synthetic_session"]["synthetic_session_id"]
            start_body = {
                "version": "founder-planner-ui-v1",
                "locale": scenario.locale,
                "case_ref": None,
                "action": {"kind": "start", "text": scenario.start_utterance},
            }
            case_path = None
            before = None
            if has_prior_turn:
                started = await client.post("/v1/cofounder/planner/turn", headers=headers, json=start_body)
                assert started.status_code == 200, started.text
                turn = started.json()
                case_path = "/v1/cofounder/planner/cases/" + turn["case_ref"]["case_id"]
                detail = await client.get(case_path, headers=headers)
                assert detail.status_code == 200
                before = detail.json()
                fail_body = {
                    **start_body,
                    "case_ref": turn["case_ref"],
                    "action": {"kind": "answer", "question_id": turn["interaction"]["id"], "text": followup},
                }
            else:
                fail_body = start_body

            hold = await client.post("/v1/cofounder/planner/turn", headers=headers, json=fail_body)
            is_timeout = provider_fault is httpx.ReadTimeout
            assert hold.status_code == (504 if is_timeout else 503), hold.text
            _assert_private_no_store_headers(hold)
            assert marker not in hold.text
            body = hold.json()
            assert body["error_code"] == ("PLANNER_PROVIDER_TIMEOUT" if is_timeout else "PLANNER_PROVIDER_UNAVAILABLE")
            assert body["status"] == "hold" and body["state_mutated"] is False
            assert body["attempts"] == 1 and body["budget_remaining"] == (1 if has_prior_turn else 0)
            assert body["provider_status"] == (provider_fault if isinstance(provider_fault, int) else None)
            assert body["rejection_reason"] == ("provider_timeout" if is_timeout else "provider_unavailable")
            assert set(body["diagnostics"].values()) == {"not_evaluated"}
            assert body["observed_model"] is None and body["finish_reason"] is None
            expected_hits = 2 if has_prior_turn else 1
            assert hits == expected_hits
            if case_path is not None:
                unchanged = await client.get(case_path, headers=headers)
                assert unchanged.status_code == 200 and unchanged.json() == before

            status_response = await client.get("/v1/cofounder/planner/synthetic-session-status", headers=headers)
            assert status_response.status_code == 200, status_response.text
            checked = status_response.json()
            assert checked["synthetic_session"]["attempts_used"] == expected_hits
            assert checked["synthetic_session"]["attempts_remaining"] == cap - expected_hits
            assert checked["turns_recorded"] == (1 if has_prior_turn else 0)
            assert checked["case_bound"] is has_prior_turn
            allowed = checked["allowed_next_turn"]
            if has_prior_turn:
                assert allowed["expected_case_ref"] == fail_body["case_ref"]
                assert allowed["can_advance"] is True
                assert followup not in allowed["allowed_actions"][0]["allowed_texts"]
            else:
                assert allowed["can_advance"] is False
                assert allowed["blocked_reason"] == "attempt_budget_exhausted"

            replay = await client.post("/v1/cofounder/planner/turn", headers=headers, json=fail_body)
            assert replay.status_code == 409
            assert replay.json()["error"]["code"] == "SYNTHETIC_UTTERANCE_ALREADY_USED"
            assert hits == expected_hits
            counters = (await client.get("/v1/cofounder/planner/status")).json()
            assert counters["real_calls_observed"] == expected_hits
            assert counters["failed_calls_observed"] == 1
            assert counters["mock_calls_observed"] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("reply", "evidence_refs"),
    [
        ("You should apply for a loan right now.", ["src-invented-999"]),
        (
            "Compare a small local shop.",
            [
                "https://example.invalid/SECRET_UNTRUSTED_PROVIDER_REF",
                {"raw": "SECRET_NESTED_PROVIDER_REF"},
            ],
        ),
    ],
)
async def test_boundary4_invalid_model_output_holds_without_auto_repair_call(
    reply: str, evidence_refs: list[Any]
) -> None:
    fake_gw = _FakePlannerGateway(
        [
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "compare",
                "reply": reply,
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-1",
                        "title": "Local kirana shop",
                        "business_model_type": "buy_resell",
                        "reason": "Sell daily essentials.",
                        "target_customers": "Nearby families",
                        "evidence_refs": evidence_refs,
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
        assert body["rejection_reason"] == "planner_output_validation_failed"
        assert "SECRET_UNTRUSTED_PROVIDER_REF" not in r.text
        assert "SECRET_NESTED_PROVIDER_REF" not in r.text
        assert "example.invalid" not in r.text
        _assert_private_no_store_headers(r)
        assert len(fake_gw.calls) == 1
    finally:
        await client.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("stage", "question", "admitted"),
    [
        (["discover"], "What tools do you have?", False),
        ({"value": "discover"}, "What tools do you have?", False),
        ("discover", "Visit https://example.invalid for an official document?", False),
        ("discover", "Call 9999999999 to check demand?", False),
        ("discover", "Can you work 4 hours a day with Rs 2000?", True),
    ],
)
async def test_private_model_question_holds_bad_stage_or_unverified_contact(
    stage: Any, question: str, admitted: bool,
) -> None:
    fake_gw = _FakePlannerGateway([
        {
            "entry_mode": "challenge_idea",
            "business_category": "retail_vending",
            "stage": stage,
            "reply": "Let us check your setup.",
            "interaction_kind": "question",
            "question": {"id": "q-setup", "text": question},
            "unknowns": ["Setup unknown"],
            "fact_updates": [],
        },
    ])
    _, headers = _auth_headers()
    async with _make_unit_client(
        fake_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget()
    ) as client:
        response = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": None,
                "action": {"kind": "start", "text": "Kirana shop"},
            },
        )
        _assert_private_no_store_headers(response)
        assert len(fake_gw.calls) == 1
        if admitted:
            assert response.status_code == 200, response.text
            assert response.json()["interaction"]["text"] == question
        else:
            assert response.status_code == 502, response.text
            body = response.json()
            assert body["error_code"] == "PLANNER_OUTPUT_REJECTED"
            assert body["rejection_reason"] == "planner_output_validation_failed"
            assert body["state_mutated"] is False
            assert "example.invalid" not in response.text and "9999999999" not in response.text


@pytest.mark.parametrize(
    ("text", "contact"),
    [
        ("Call +91 99999 99999", True),
        ("९९९९९ ९९९९९ पर संपर्क करें", True),
        ("౯౯౯౯౯ ౯౯౯౯౯ కి కాల్ చేయండి", True),
        ("Contact founder-help@example.invalid", True),
        ("Ask about business bank account and PIN 500020", False),
        ("₹600 on day 1; ₹300 on day 2", False),
    ],
)
def test_roadmap_contact_check_is_script_aware_without_altering_founder_ingress(
    text: str, contact: bool,
) -> None:
    from app.services.cofounder.planner.validator import _roadmap_contains_contact

    assert _roadmap_contains_contact(text) is contact
    # Two adjacent amounts are not a new denial on founder ingress.
    assert not contains_disallowed_private_data("60000 30000")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("phase_patch", "admitted"),
    [
        ({"basis": ["model_hypothesis"]}, False),
        ({"basis": {"value": "model_hypothesis"}}, False),
        ({"status": ["pending"]}, False),
        ({"status": {"value": "pending"}}, False),
        ({"title": "Visit https://example.invalid/UNVERIFIED_ROADMAP_LINK"}, False),
        ({"title": "Call 9999999999"}, False),
        ({"title": "Mail founder-help@example.invalid"}, False),
        ({"guidance": "Contact +91 99999 99999 for details."}, False),
        ({"guidance": "Go to www.example.invalid for the form."}, False),
        ({"unknowns": ["Call 99999 99999 to find out."]}, False),
        ({"unknowns": ["Check ｈｔｔｐｓ://example.invalid first."]}, False),
        (
            {
                "title": "Separate business bank account",
                "guidance": "Ask at a local bank about keeping the Rs 600 separate.",
                "basis": "model_hypothesis",
                "status": "pending",
            },
            True,
        ),
    ],
)
async def test_private_selected_roadmap_rejects_malformed_phases_and_unverified_destinations(
    phase_patch: dict[str, Any], admitted: bool,
) -> None:
    scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID["dairy_en_operating"]
    roadmap = _full_roadmap("en")
    phase_key = "target_customers"
    roadmap[0].update(phase_patch)
    fake_gw = _FakePlannerGateway([
        {
            "entry_mode": "existing_operator",
            "business_category": "food",
            "stage": "compare",
            "reply": "Compare a small dairy route without spending more yet.",
            "interaction_kind": "options",
            "options": [
                {
                    "id": "opt-dairy",
                    "title": "Fixed morning route",
                    "reason": "Check interest from existing nearby households.",
                    "business_model_type": "resale",
                    "target_customers": "Nearby households",
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["Demand not checked."],
                },
            ],
            "unknowns": ["Demand unknown."],
            "fact_updates": [],
        },
        {
            "entry_mode": "existing_operator",
            "business_category": "food",
            "stage": "establish",
            "reply": "Check one practical step before spending.",
            "interaction_kind": "task",
            "task": {
                "id": "task-buyer",
                "title": "Ask a buyer whether delivery time suits them",
                "reason": "No spending; confirm demand first.",
                "status": "ready_to_review",
                "evidence_refs": ["f-authored_utterance"],
                "unknowns": ["Demand unknown."],
            },
            "unknowns": ["Demand unknown."],
            "fact_updates": [],
            "roadmap": roadmap,
        },
    ])
    _, headers = _auth_headers()
    async with _make_unit_client(
        fake_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget()
    ) as client:
        opened = await client.post(
            "/v1/cofounder/planner/synthetic-session",
            headers=headers,
            json={"scenario_id": scenario.scenario_id, "ttl_seconds": 120, "max_attempts": 2},
        )
        assert opened.status_code == 201, opened.text
        headers["X-Sahayak-Synthetic-Session-Id"] = opened.json()["synthetic_session"]["synthetic_session_id"]
        start = {
            "version": "founder-planner-ui-v1",
            "locale": scenario.locale,
            "case_ref": None,
            "action": {"kind": "start", "text": scenario.start_utterance},
        }
        initial = await client.post("/v1/cofounder/planner/turn", headers=headers, json=start)
        assert initial.status_code == 200, initial.text
        t1 = initial.json()
        case_path = "/v1/cofounder/planner/cases/" + t1["case_ref"]["case_id"]
        read_before = await client.get(case_path, headers=headers)
        assert read_before.status_code == 200
        selected = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={**start, "case_ref": t1["case_ref"], "action": {"kind": "consider", "hypothesis_id": "opt-dairy"}},
        )
        _assert_private_no_store_headers(selected)
        assert len(fake_gw.calls) == 2
        read_after = await client.get(case_path, headers=headers)
        assert read_after.status_code == 200
        _assert_private_no_store_headers(read_after)
        if admitted:
            assert selected.status_code == 200, selected.text
            t2 = selected.json()
            assert t2["case_ref"]["revision"] == t1["case_ref"]["revision"] + 1
            assert read_after.json()["case_ref"] == t2["case_ref"]
            phases = read_after.json()["establishment_roadmap"]["phases"]
            assert tuple(p["phase_key"] for p in phases) == ROADMAP_PHASE_KEYS
            assert phases[0]["phase_key"] == phase_key
            assert phases[0]["title"] == phase_patch["title"] and phases[0]["guidance"] == phase_patch["guidance"]
            assert phases[0]["basis"] == "model_hypothesis" and phases[0]["status"] == "pending"
        else:
            assert selected.status_code == 502, selected.text
            body = selected.json()
            assert body["error_code"] == "PLANNER_OUTPUT_REJECTED"
            assert body["rejection_reason"] == "planner_output_validation_failed"
            assert body["state_mutated"] is False and body["attempts"] == 1 and body["budget_remaining"] == 0
            assert read_before.json() == read_after.json()
            for marker in ("example.invalid", "9999999999", "99999 99999", "UNVERIFIED_ROADMAP_LINK"):
                assert marker not in selected.text and marker not in read_after.text

        status_response = await client.get("/v1/cofounder/planner/synthetic-session-status", headers=headers)
        assert status_response.status_code == 200
        checked = status_response.json()
        assert checked["synthetic_session"]["attempts_used"] == 2
        assert checked["synthetic_session"]["attempts_remaining"] == 0
        assert checked["turns_recorded"] == (2 if admitted else 1)
        assert checked["allowed_next_turn"]["can_advance"] is False
        assert checked["allowed_next_turn"]["blocked_reason"] == "attempt_budget_exhausted"
        assert checked["mock_injected_turns"] == (2 if admitted else 1)
        assert checked["actual_live_gemini_verified"] is False


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("field", "action", "via_draft"),
    [
        ("dated_cash_event", "withdraw", False),
        ("dated_cash_event", "mark_unknown", False),
        ("available_capital", "withdraw", False),
        ("available_capital", "mark_unknown", False),
        ("available_capital", "withdraw", True),
        ("available_capital", "mark_unknown", True),
    ],
)
async def test_reviewed_cash_authority_revocation_clears_projection_and_requires_fresh_review(
    field: str, action: str, via_draft: bool,
) -> None:
    scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID["dairy_en_operating"]
    options = {
        "entry_mode": "existing_operator", "business_category": "food", "stage": "compare",
        "reply": "Compare a small dairy delivery route.",
        "interaction_kind": "options",
        "options": [{
            "id": "opt-dairy", "title": "Fixed morning route", "reason": "Check local demand first.",
            "business_model_type": "resale", "target_customers": "Nearby households",
            "evidence_refs": ["f-authored_utterance"], "unknowns": ["Demand unknown."],
        }],
        "unknowns": ["Demand unknown."], "fact_updates": [],
    }
    task = {
        "entry_mode": "existing_operator", "business_category": "food", "stage": "establish",
        "reply": "Check one practical step before spending.",
        "interaction_kind": "task",
        "task": {
            "id": "task-buyer", "title": "Ask a buyer about delivery time", "reason": "No spending.",
            "status": "ready_to_review", "evidence_refs": ["f-authored_utterance"], "unknowns": ["Demand unknown."],
        },
        "unknowns": ["Demand unknown."], "fact_updates": [], "roadmap": _full_roadmap("en"),
    }
    revised_task = {
        **task, "task": {**task["task"], "id": "task-cash-review"},
        "fact_updates": [{
            "field": "available_capital", "action": action,
            "value": "Unknown" if action == "mark_unknown" else "Capital no longer available",
            "is_unknown": action == "mark_unknown", "paise_value": None,
        }],
        # A separate model suggestion has no cash authority unless explicitly
        # reviewed. It must not sneak a replacement into the revocation edit.
        "dated_cash_opening_paise": 60_000,
        "dated_cash_events": [{"day_index": 1, "label": "Milk purchase", "kind": "outflow", "amount_paise": 30_000}],
    }
    fake_gw = _FakePlannerGateway([options, task, revised_task] if via_draft else [options, task])
    _, headers = _auth_headers()
    async with _make_unit_client(
        fake_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget()
    ) as client:
        prefix = "/v1/cofounder/planner"
        opened = await client.post(
            prefix + "/synthetic-session", headers=headers,
            json={"scenario_id": scenario.scenario_id, "ttl_seconds": 120, "max_attempts": 4},
        )
        assert opened.status_code == 201, opened.text
        headers["X-Sahayak-Synthetic-Session-Id"] = opened.json()["synthetic_session"]["synthetic_session_id"]
        start = {
            "version": "founder-planner-ui-v1", "locale": "en", "case_ref": None,
            "action": {"kind": "start", "text": scenario.start_utterance},
        }
        first = await client.post(prefix + "/turn", headers=headers, json=start)
        assert first.status_code == 200, first.text
        chosen = await client.post(
            prefix + "/turn", headers=headers,
            json={**start, "case_ref": first.json()["case_ref"], "action": {"kind": "consider", "hypothesis_id": "opt-dairy"}},
        )
        assert chosen.status_code == 200, chosen.text
        chosen_turn = chosen.json()
        case_path = prefix + "/cases/" + chosen_turn["case_ref"]["case_id"]
        day = date.fromisoformat(chosen_turn["case_ref"]["as_of"])

        def _edit_body(ref: dict[str, Any], **extra: Any) -> dict[str, Any]:
            return {
                "expected_revision": ref["revision"], "expected_snapshot_id": ref["snapshot_id"],
                "expected_as_of": ref["as_of"], "locale": "en", **extra,
            }

        approved_schedule = {
            "start_date": day.isoformat(), "opening_cash_paise": 60_000, "outflows_before_inflows": True,
            "events": [
                {"event_date": (day + timedelta(days=i)).isoformat(), "label": f"Day {i} milk purchase",
                 "kind": "outflow", "amount_paise": 30_000, "sequence": 0}
                for i in range(1, 4)
            ] + [{
                "event_date": (day + timedelta(days=4)).isoformat(), "label": "Conditional collection",
                "kind": "inflow", "amount_paise": 90_000, "sequence": 0, "inflow_authority": "expected",
            }],
        }
        initial_facts = [
            {"field": "available_capital", "action": "set", "value": "₹600 business only", "paise_value": 60_000},
            {"field": "cash_pool", "action": "set", "value": "business_only"},
        ]
        # The actual UI attach path is a single reviewed schedule edit, separate
        # from later proposal confirmation. Direct API cases also cover an
        # independently confirmed cap/pool rather than losing those facts.
        extra = {} if via_draft else {"updates": initial_facts}
        attached = await client.post(
            case_path + "/edit", headers=headers,
            json=_edit_body(chosen_turn["case_ref"], expected_dated_cash_schedule_revision=0,
                            dated_cash_schedule=approved_schedule, **extra),
        )
        assert attached.status_code == 200, attached.text
        current = attached.json()
        assert current["confirmed_dated_cash_schedule"]["schedule_revision"] == 1
        cash = next(c for c in current["checked_calculations"] if c["engine_source"] == "dated_cash")
        assert cash["opening_cash_paise"] == 60_000 and cash["first_shortfall_paise"] == 30_000
        assert cash["first_shortfall_day"] == 3 and cash["expected_inflows_excluded_paise"] == 90_000
        assert cash["available_business_cash_paise"] == 0
        assert cash["projected_with_expected_inflows"]["ending_balance_paise"] == 60_000
        if via_draft:
            reviewed = await client.post(
                prefix + "/turn", headers=headers,
                json={**start, "case_ref": current["case_ref"], "action": {
                    "kind": "review_task", "task_id": current["latest_turn"]["interaction"]["task"]["id"],
                }},
            )
            assert reviewed.status_code == 200, reviewed.text
            current = (await client.get(case_path, headers=headers)).json()
            cap_proposal = next(d for d in current["proposed_fact_extractions"] if d["field"] == "available_capital")
            dated_proposal = next(d for d in current["proposed_fact_extractions"] if d["field"] == "dated_cash_event")
            assert cap_proposal["action"] == action and cap_proposal["status"] == "unconfirmed_model_suggestion"
            revoke = {"confirm_draft_ids": [cap_proposal["draft_id"]]}
            # Both a direct new schedule and a selected model draft with cash
            # fields conflict with revocation in this same edit.
            conflict_draft = await client.post(
                case_path + "/edit", headers=headers,
                json=_edit_body(current["case_ref"], confirm_draft_ids=[cap_proposal["draft_id"], dated_proposal["draft_id"]]),
            )
            assert conflict_draft.status_code == 422, conflict_draft.text
            assert conflict_draft.json()["error"]["code"] == "PLANNER_DATED_CASH_EDIT_CONFLICT"
            assert (await client.get(case_path, headers=headers)).json() == current
        else:
            patch = {"field": field, "action": action}
            if action == "withdraw":
                patch["reason"] = "No longer confirmed"
            revoke = {"updates": [patch]}
        contradictory = await client.post(
            case_path + "/edit", headers=headers,
            json=_edit_body(current["case_ref"], expected_dated_cash_schedule_revision=1,
                            dated_cash_schedule=approved_schedule, **revoke),
        )
        assert contradictory.status_code == 422
        assert contradictory.json()["error"]["code"] == "PLANNER_DATED_CASH_EDIT_CONFLICT"
        assert (await client.get(case_path, headers=headers)).json() == current

        revoked = await client.post(case_path + "/edit", headers=headers, json=_edit_body(current["case_ref"], **revoke))
        assert revoked.status_code == 200, revoked.text
        after = revoked.json()
        assert after["case_ref"]["revision"] == current["case_ref"]["revision"] + 1
        assert after["confirmed_dated_cash_schedule"] is None
        assert not any(c["engine_source"] == "dated_cash" for c in after["checked_calculations"])
        assert not any(c["engine_source"] == "dated_cash" for c in after["decision_receipt"]["calculations"])
        assert after["establishment_roadmap"]["stale"] is True
        assert after["latest_turn"]["interaction"]["task"]["status"] == "blocked"
        assert after["persisted_venture_id"] is None
        assert [f for f in after["founder_statements"] if f["field"] != field] == [
            f for f in current["founder_statements"] if f["field"] != field
        ]
        assert (await client.get(case_path, headers=headers)).json() == after
        if via_draft:
            assert next(d for d in after["proposed_fact_extractions"] if d["draft_id"] == cap_proposal["draft_id"])["status"] == "confirmed"

        # No old schedule authority can be resurrected merely by supplying its
        # old revision. A separate fresh reviewed edit produces a monotonic rev2.
        replacement = {
            "start_date": day.isoformat(), "opening_cash_paise": 70_000,
            "events": [{"event_date": (day + timedelta(days=1)).isoformat(), "label": "New due payment",
                        "kind": "outflow", "amount_paise": 20_000}],
        }
        old_schedule_rev = await client.post(
            case_path + "/edit", headers=headers,
            json=_edit_body(after["case_ref"], expected_dated_cash_schedule_revision=1, dated_cash_schedule=replacement),
        )
        assert old_schedule_rev.status_code == 409
        repaired = await client.post(
            case_path + "/edit", headers=headers,
            json=_edit_body(after["case_ref"], expected_dated_cash_schedule_revision=0, dated_cash_schedule=replacement),
        )
        assert repaired.status_code == 200, repaired.text
        repaired_detail = repaired.json()
        assert repaired_detail["confirmed_dated_cash_schedule"]["schedule_revision"] == 2
        new_cash = next(c for c in repaired_detail["checked_calculations"] if c["engine_source"] == "dated_cash")
        assert new_cash["opening_cash_paise"] == 70_000 and new_cash["ending_balance_paise"] == 50_000
        assert not new_cash["has_cash_shortfall"] and new_cash["expected_inflows_excluded_paise"] == 0
        assert repaired_detail["persisted_venture_id"] is None
        assert (await client.get(case_path, headers=headers)).json() == repaired_detail
        assert len(fake_gw.calls) == (3 if via_draft else 2)
        status_result = await client.get(prefix + "/synthetic-session-status", headers=headers)
        assert status_result.status_code == 200
        checked = status_result.json()
        assert checked["synthetic_session"]["attempts_used"] == (3 if via_draft else 2)
        assert checked["case_ref"] == repaired_detail["case_ref"]
        assert checked["actual_live_gemini_verified"] is False
        assert checked["synthetic_approved"] is False  # sticky taint; no provider reactivation


@pytest.mark.asyncio
async def test_gate4_structured_dated_cash_day_by_day_kirana_and_dairy() -> None:
    """Verify exact confirmed-only dated cash outputs, expected memo projection, and scenario-estimate DTO."""
    start = date(2026, 12, 28)

    # Kirana: ₹2,000 opening, Day 1 -₹1,800, Day 2 -₹700, Day 4 expected +₹900
    kirana_sched = ConfirmedDatedCashSchedule(
        schedule_revision=1,
        confirmed_at_case_revision=2,
        confirmed_as_of=start.isoformat(),
        start_date=start.isoformat(),
        opening_cash_paise=200000,
        outflows_before_inflows=True,
        events=[
            PlannerDatedCashEventInput(event_date=(start + timedelta(days=1)).isoformat(), label="Stock purchase", kind="outflow", amount_paise=180000),
            PlannerDatedCashEventInput(event_date=(start + timedelta(days=2)).isoformat(), label="Due bill", kind="outflow", amount_paise=70000),
            PlannerDatedCashEventInput(event_date=(start + timedelta(days=4)).isoformat(), label="Later receipt", kind="inflow", amount_paise=90000, inflow_authority="expected"),
        ],
    )
    kirana_state = PlannerCaseState(
        owner_id=uuid4(),
        session_id="s-k",
        permission_epoch=1,
        case_id="plan-kirana",
        as_of=start.isoformat(),
        entry_mode="challenge_idea",
        business_category="retail_vending",
        locale="en",
        stage="establish",
        status="active",
        revision=2,
        current_snapshot_id="snap-2-k",
        confirmed_dated_cash_schedule=kirana_sched,
    )
    kp = build_grounding_packet(kirana_state, as_of=start)
    kc = next(c for c in kp.checked_calculations if c.engine_source == "dated_cash")
    assert kc.schedule_revision == 1
    assert kc.confirmed_at_case_revision == 2
    assert kc.inflow_authority_policy == "confirmed_only_authoritative"
    assert kc.expected_inflows_excluded_count == 1
    assert kc.expected_inflows_excluded_paise == 90000
    assert kc.has_cash_shortfall is True
    assert kc.first_shortfall_day == 2
    assert kc.first_shortfall_date == "2026-12-30"
    assert kc.first_shortfall_event_label == "Due bill"
    assert kc.first_shortfall_paise == 50000
    assert kc.lowest_balance_date == "2026-12-30"
    assert kc.ending_balance_paise == -50000
    assert kc.minimum_extra_cash_needed_paise == 50000
    assert [(s.event_date, s.balance_after_paise, s.is_shortfall, s.counted_in_confirmed_balance) for s in kc.daily_steps] == [
        ("2026-12-29", 20000, False, True),
        ("2026-12-30", -50000, True, True),
    ]
    assert kc.projected_with_expected_inflows is not None
    assert kc.projected_with_expected_inflows.ending_balance_paise == 40000
    assert [(s.event_date, s.balance_after_paise, s.is_shortfall, s.inflow_authority, s.counted_in_confirmed_balance) for s in kc.projected_with_expected_inflows.daily_steps] == [
        ("2026-12-29", 20000, False, None, True),
        ("2026-12-30", -50000, True, None, True),
        ("2027-01-01", 40000, False, "expected", False),
    ]

    # Dairy: ₹600 opening, Days 1–3 -₹300/day, Day 4 expected +₹900
    dairy_sched = ConfirmedDatedCashSchedule(
        schedule_revision=1,
        confirmed_at_case_revision=2,
        confirmed_as_of=start.isoformat(),
        start_date=start.isoformat(),
        opening_cash_paise=60000,
        outflows_before_inflows=True,
        events=[
            PlannerDatedCashEventInput(event_date=(start + timedelta(days=1)).isoformat(), label="Day 1 milk purchase", kind="outflow", amount_paise=30000),
            PlannerDatedCashEventInput(event_date=(start + timedelta(days=2)).isoformat(), label="Day 2 milk purchase", kind="outflow", amount_paise=30000),
            PlannerDatedCashEventInput(event_date=(start + timedelta(days=3)).isoformat(), label="Day 3 milk purchase", kind="outflow", amount_paise=30000),
            PlannerDatedCashEventInput(event_date=(start + timedelta(days=4)).isoformat(), label="Conditional collection", kind="inflow", amount_paise=90000, inflow_authority="expected"),
        ],
    )
    dairy_state = PlannerCaseState(
        owner_id=uuid4(),
        session_id="s-d",
        permission_epoch=1,
        case_id="plan-dairy",
        as_of=start.isoformat(),
        entry_mode="existing_operator",
        business_category="food",
        locale="en",
        stage="establish",
        status="active",
        revision=2,
        current_snapshot_id="snap-2-d",
        confirmed_dated_cash_schedule=dairy_sched,
    )
    dp = build_grounding_packet(dairy_state, as_of=start)
    dc = next(c for c in dp.checked_calculations if c.engine_source == "dated_cash")
    assert dc.schedule_revision == 1
    assert dc.confirmed_at_case_revision == 2
    assert dc.inflow_authority_policy == "confirmed_only_authoritative"
    assert dc.expected_inflows_excluded_count == 1
    assert dc.expected_inflows_excluded_paise == 90000
    assert dc.has_cash_shortfall is True
    assert dc.first_shortfall_day == 3
    assert dc.first_shortfall_date == "2026-12-31"
    assert dc.first_shortfall_paise == 30000
    assert dc.lowest_balance_date == "2026-12-31"
    assert dc.ending_balance_paise == -30000
    assert dc.minimum_extra_cash_needed_paise == 30000
    assert [(s.event_date, s.balance_after_paise, s.is_shortfall) for s in dc.daily_steps] == [
        ("2026-12-29", 30000, False),
        ("2026-12-30", 0, False),
        ("2026-12-31", -30000, True),
    ]
    assert dc.projected_with_expected_inflows is not None
    assert dc.projected_with_expected_inflows.ending_balance_paise == 60000
    assert [(s.event_date, s.balance_after_paise, s.is_shortfall, s.inflow_authority, s.counted_in_confirmed_balance) for s in dc.projected_with_expected_inflows.daily_steps] == [
        ("2026-12-29", 30000, False, None, True),
        ("2026-12-30", 0, False, None, True),
        ("2026-12-31", -30000, True, None, True),
        ("2027-01-01", 60000, False, "expected", False),
    ]

    # Confirm downstream /v1/finance/scenario-estimate executes cleanly with emitted DTO
    assert kp.scenario_request is not None and dp.scenario_request is not None
    client = _make_unit_client(_FakePlannerGateway([]), fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    _, headers = _auth_headers()
    try:
        rk = await client.post("/v1/finance/scenario-estimate", headers=headers, json=kp.scenario_request.model_dump(mode="json"))
        assert rk.status_code == 200, rk.text
        rd = await client.post("/v1/finance/scenario-estimate", headers=headers, json=dp.scenario_request.model_dump(mode="json"))
        assert rd.status_code == 200, rd.text
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_gate4_dated_cash_validation_monotonic_revision_and_inflow_authority_edge_case() -> None:
    """Validate 422 inflow_authority/clear conflicts, monotonic schedule_revision, 409 mismatch, and Day 1 inflow authority."""
    fake_gw = _FakePlannerGateway(
        [
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "Share your opening cash and dated inflows or outflows.",
                "interaction_kind": "question",
                "question": {"id": "q-cash", "text": "When is your next payment due?"},
                "unknowns": ["Dated cash schedule not confirmed"],
                "fact_updates": [],
            }
        ]
    )
    client = _make_unit_client(fake_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    _, headers = _auth_headers()
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Small essentials shop"}},
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]
        start = date.fromisoformat(t1["case_ref"]["as_of"])
        d1 = (start + timedelta(days=1)).isoformat()
        d2 = (start + timedelta(days=2)).isoformat()

        def _edit_body(ref: dict[str, Any], **extra: Any) -> dict[str, Any]:
            return {
                "expected_revision": ref["revision"],
                "expected_snapshot_id": ref["snapshot_id"],
                "expected_as_of": ref["as_of"],
                "locale": "en",
                **extra,
            }

        # 1. Inflow omitting inflow_authority -> 422
        r_missing_auth = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(
                t1["case_ref"],
                dated_cash_schedule={
                    "start_date": start.isoformat(),
                    "opening_cash_paise": 50000,
                    "events": [{"event_date": d1, "label": "Later receipt", "kind": "inflow", "amount_paise": 50000}],
                },
            ),
        )
        assert r_missing_auth.status_code == 422

        # 2. Outflow/reserve_hold specifying inflow_authority -> 422
        r_bad_outflow = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(
                t1["case_ref"],
                dated_cash_schedule={
                    "start_date": start.isoformat(),
                    "opening_cash_paise": 50000,
                    "events": [{"event_date": d2, "label": "Stock purchase", "kind": "outflow", "amount_paise": 80000, "inflow_authority": "confirmed"}],
                },
            ),
        )
        assert r_bad_outflow.status_code == 422

        # 3. clear_dated_cash=True combined with dated_cash_schedule -> 422
        r_conflict_clear = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(
                t1["case_ref"],
                clear_dated_cash=True,
                dated_cash_schedule={
                    "start_date": start.isoformat(),
                    "opening_cash_paise": 50000,
                    "events": [{"event_date": d2, "label": "Stock purchase", "kind": "outflow", "amount_paise": 80000}],
                },
            ),
        )
        assert r_conflict_clear.status_code == 422

        # 4. Schedule rev 1: Opening ₹500 + Day 1 EXPECTED inflow ₹500 + Day 2 outflow ₹800
        #    Authoritative must show ₹300 shortfall; memo projection shows NO shortfall.
        r_s1 = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(
                t1["case_ref"],
                expected_dated_cash_schedule_revision=0,
                dated_cash_schedule={
                    "start_date": start.isoformat(),
                    "opening_cash_paise": 50000,
                    "events": [
                        {"event_date": d1, "label": "Later receipt", "kind": "inflow", "amount_paise": 50000, "inflow_authority": "expected"},
                        {"event_date": d2, "label": "Stock purchase", "kind": "outflow", "amount_paise": 80000},
                    ],
                },
            ),
        )
        assert r_s1.status_code == 200, r_s1.text
        s1 = r_s1.json()
        assert s1["confirmed_dated_cash_schedule"]["schedule_revision"] == 1
        assert s1["confirmed_dated_cash_schedule"]["confirmed_at_case_revision"] == s1["case_ref"]["revision"]
        c1 = next(c for c in s1["checked_calculations"] if c["engine_source"] == "dated_cash")
        assert c1["has_cash_shortfall"] is True
        assert c1["first_shortfall_paise"] == 30000
        assert c1["ending_balance_paise"] == -30000
        assert c1["expected_inflows_excluded_count"] == 1
        assert c1["expected_inflows_excluded_paise"] == 50000
        assert c1["projected_with_expected_inflows"]["has_cash_shortfall"] is False
        assert c1["projected_with_expected_inflows"]["ending_balance_paise"] == 20000

        # Exact readback via GET /cases/{case_id}
        got1 = (await client.get(f"/v1/cofounder/planner/cases/{cid}", headers=headers)).json()
        assert got1["confirmed_dated_cash_schedule"] == s1["confirmed_dated_cash_schedule"]

        # 5. Mismatched expected_dated_cash_schedule_revision -> 409 PLANNER_STALE_STATE
        r_mismatch = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(
                s1["case_ref"],
                expected_dated_cash_schedule_revision=99,
                clear_dated_cash=True,
            ),
        )
        assert r_mismatch.status_code == 409
        assert r_mismatch.json()["error"]["code"] == "PLANNER_STALE_STATE"

        # 6. Schedule rev 2: Promote Day 1 inflow to CONFIRMED -> no shortfall, no memo projection
        r_s2 = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(
                s1["case_ref"],
                expected_dated_cash_schedule_revision=1,
                dated_cash_schedule={
                    "start_date": start.isoformat(),
                    "opening_cash_paise": 50000,
                    "events": [
                        {"event_date": d1, "label": "Later receipt", "kind": "inflow", "amount_paise": 50000, "inflow_authority": "confirmed"},
                        {"event_date": d2, "label": "Stock purchase", "kind": "outflow", "amount_paise": 80000},
                    ],
                },
            ),
        )
        assert r_s2.status_code == 200, r_s2.text
        s2 = r_s2.json()
        assert s2["confirmed_dated_cash_schedule"]["schedule_revision"] == 2
        assert s2["confirmed_dated_cash_schedule"]["confirmed_at_case_revision"] == s2["case_ref"]["revision"]
        c2 = next(c for c in s2["checked_calculations"] if c["engine_source"] == "dated_cash")
        assert c2["has_cash_shortfall"] is False
        assert c2["ending_balance_paise"] == 20000
        assert c2["expected_inflows_excluded_count"] == 0
        assert c2["projected_with_expected_inflows"] is None

        # 7. Clear schedule then re-add -> monotonic schedule_revision == 3 (never resets to 1!)
        r_clr = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(s2["case_ref"], expected_dated_cash_schedule_revision=2, clear_dated_cash=True),
        )
        assert r_clr.status_code == 200, r_clr.text
        cleared = r_clr.json()
        assert cleared["confirmed_dated_cash_schedule"] is None

        r_s3 = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(
                cleared["case_ref"],
                expected_dated_cash_schedule_revision=0,
                dated_cash_schedule={
                    "start_date": start.isoformat(),
                    "opening_cash_paise": 50000,
                    "events": [{"event_date": d2, "label": "Stock purchase", "kind": "outflow", "amount_paise": 80000}],
                },
            ),
        )
        assert r_s3.status_code == 200, r_s3.text
        s3 = r_s3.json()
        assert s3["confirmed_dated_cash_schedule"]["schedule_revision"] == 3
        assert s3["confirmed_dated_cash_schedule"]["confirmed_at_case_revision"] == s3["case_ref"]["revision"]
    finally:
        await client.aclose()


def test_review_save_current_selected_full_plan_claim_and_request_identity() -> None:
    day = trusted_ist_today().isoformat()
    owner = uuid4()
    state = PlannerCaseState(owner_id=owner, session_id="bearer:fixture", permission_epoch=1,
        case_id="plan-1", as_of=day, entry_mode="challenge_idea", business_category="retail_vending",
        locale="en", stage="establish", status="active", revision=3, current_snapshot_id="snap-3")
    state.latest_turn = PlannerTurn.model_validate({"turn_id":"turn-3", "case_ref":state.current_case_ref().model_dump(),
        "locale":"en", "stage":"establish", "reply":"Check the plan first.", "evidence":[], "unknowns":["Demand unknown"],
        "interaction":{"kind":"task", "task":{"id":"task-1", "title":"Ask customers", "reason":"Check demand",
            "status":"ready_to_review", "evidence_refs":[], "unknowns":["Demand unknown"]}}})
    state.model_hypotheses = [ModelHypothesisRecord(id="opt-1", title="Kirana corner", business_model_type="buy_resell",
        reason="Check demand", target_customers="Nearby households", status="selected", proposed_at_revision=2)]
    state.chosen_hypothesis_id = "opt-1"
    state.establishment_roadmap = EstablishmentRoadmap.model_validate({"chosen_hypothesis_id":"opt-1",
        "chosen_model_title":"Kirana corner", "generated_at_revision":3, "phases":_full_roadmap()})
    assert save_ready(state)
    for change in (lambda x: setattr(x,"status","paused"), lambda x: setattr(x,"synthetic_session_id","synth-fixture"),
        lambda x: setattr(x,"chosen_hypothesis_id",None), lambda x: setattr(x.establishment_roadmap,"stale",True),
        lambda x: setattr(x.establishment_roadmap,"generated_at_revision",2), lambda x: x.establishment_roadmap.phases.pop(),
        lambda x: setattr(x.model_hypotheses[0],"status","proposed"), lambda x: setattr(x.latest_turn.interaction.task,"status","blocked")):
        altered=state.clone(); change(altered); assert not save_ready(altered)
    store = PlannerSessionStore(); assert store.insert_if_absent(state)
    claim=store.claim_review_save(state); assert claim is not None and store.review_save_current(state,claim)
    assert store.claim_review_save(state) is None
    changed=state.clone(); changed.revision+=1
    args=dict(expected_owner_id=owner,expected_session_id=state.session_id,expected_permission_epoch=1,
        case_id=state.case_id,expected_revision=3,expected_snapshot_id="snap-3",expected_as_of=day)
    assert not store.matches_expected_state(**args)
    assert not store.compare_and_set(**args,new_state=changed)
    assert store.finish_review_save(state,claim,None)
    assert store.compare_and_set(**args,new_state=changed)
    store.clear(); assert not store.review_save_current(state,claim)
    payload=FounderPlannerReviewSaveRequest(expected_revision=3,expected_snapshot_id="snap-3",expected_as_of=day,
        founder_confirmed=True,plan_label="Test Kirana draft",operation_id="test-op-1")
    authority=PlannerAuthorityContext(owner,state.session_id,1,"bearer")
    digest=_save_request_digest(state.case_id,payload,authority)
    assert _save_request_digest(state.case_id,payload,authority)==digest
    assert _save_request_digest(state.case_id,payload.model_copy(update={"plan_label":"Other"}),authority)!=digest
    assert _save_request_digest(state.case_id,payload,PlannerAuthorityContext(owner,"bearer:other",1,"bearer"))!=digest


def test_review_save_required_barrier_disappearance_holds(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path=tmp_path/"barrier.jsonl"
    path.write_text("",encoding="utf-8")
    authority=PlannerAuthorityContext(uuid4(),"cookie:fixture",1,"cookie",hash_session_token("fixture-token"))
    monkeypatch.setenv("REVOCATION_BARRIER_REQUIRED","true")
    monkeypatch.setenv("REVOCATION_BARRIER_PATH",str(path))
    get_settings.cache_clear()
    save_store._check_save_barrier(authority)
    path.unlink()
    with pytest.raises(SahayakError) as held:
        save_store._check_save_barrier(authority)
    assert held.value.code=="REVOCATION_BARRIER_UNAVAILABLE"


def test_review_save_required_barrier_removed_between_presence_and_read(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = tmp_path / "barrier-race.jsonl"
    path.write_text("", encoding="utf-8")
    authority = PlannerAuthorityContext(uuid4(), "cookie:fixture", 1, "cookie", hash_session_token("fixture-token"))
    monkeypatch.setenv("REVOCATION_BARRIER_REQUIRED", "true")
    monkeypatch.setenv("REVOCATION_BARRIER_PATH", str(path))
    get_settings.cache_clear()
    real_read = Path.read_text
    def deleted_at_read(candidate, *args, **kwargs):
        if candidate == path:
            # is_file() above observed the file, but its actual read loses it.
            candidate.unlink()
        return real_read(candidate, *args, **kwargs)
    monkeypatch.setattr(Path, "read_text", deleted_at_read)
    assert path.is_file()
    with pytest.raises(SahayakError) as held:
        save_store._check_save_barrier(authority)
    assert held.value.code == "REVOCATION_BARRIER_UNAVAILABLE"


@pytest.mark.asyncio
async def test_review_save_duplicate_confirmation_rejected_before_writes() -> None:
    _owner, headers = _auth_headers()
    client = _make_unit_client(None, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    try:
        day=trusted_ist_today().isoformat()
        body=f'{{"expected_revision":1,"expected_snapshot_id":"snap1","expected_as_of":"{day}","founder_confirmed":false,"founder_confirmed":true,"plan_label":"Test plan","operation_id":"test-op-1"}}'
        response=await client.post("/v1/cofounder/planner/cases/plan1/review-save",headers={**headers,"Content-Type":"application/json"},content=body)
        assert response.status_code == 422
        _assert_private_no_store_headers(response)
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
    tmp_path: Path,
) -> None:
    monkeypatch.setenv("FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE", "2")
    get_settings.cache_clear()

    founder = await register_test_founder(display_name="Hardened Planner DB")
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
                        "evidence_refs": ["f-authored_utterance"],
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
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["Local distributor prices unknown"],
                },
                "unknowns": ["Local distributor prices unknown"],
                "fact_updates": [],
                "roadmap": _full_roadmap("en"),
            },
        ]
    )
    client = _make_unit_client(fake_gw)
    fid = founder["founder_id"]
    try:
        login = await client.post("/v1/auth/login", json={"phone": founder["phone"], "password": founder["password"]})
        assert login.status_code == 200, login.text
        csrf = login.json()["csrf_token"]
        assert csrf and client.cookies.get("sahayak_csrf") == csrf
        cookie = client.cookies.get("sahayak_session")
        assert cookie
        headers = {"X-Sahayak-Audience":"adult", "X-CSRF-Token":csrf, "Origin":"http://testserver"}
        r_no_consent = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Kirana shop"}},
        )
        assert r_no_consent.status_code == 403
        _assert_private_no_store_headers(r_no_consent)

        await _grant_server_consents(client, headers, fid)
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I want to start a kirana shop"}},
        )
        assert r1.status_code == 200, r1.text
        _assert_private_no_store_headers(r1)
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

        r3 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": t2["case_ref"], "action": {"kind": "review_task", "task_id": "task-quotes"}},
        )
        assert r3.status_code == 429
        assert r3.json()["error_code"] == "PLANNER_ATTEMPT_BUDGET_EXHAUSTED"
        assert len(fake_gw.calls) == 2

        op_id = f"op-durable-{uuid4().hex[:10]}"
        save_body = {
            "expected_revision": t2["case_ref"]["revision"],
            "expected_snapshot_id": t2["case_ref"]["snapshot_id"],
            "expected_as_of": t2["case_ref"]["as_of"],
            "founder_confirmed": True,
            "plan_label": "Kirana Durable Plan",
            "operation_id": op_id,
        }
        path = f"/v1/cofounder/planner/cases/{cid}/review-save"
        unsafe_link = await client.post(path, headers=headers, json={**save_body,"link_existing_venture_id":str(uuid4())})
        assert unsafe_link.status_code == 409
        denied_label = await client.post(path, headers=headers, json={**save_body,"plan_label":"Test ABCDE1234F"})
        assert denied_label.status_code == 403
        denied_lease = await client.post(path, headers={**headers,"X-Sahayak-Synthetic-Session-Id":"synth-0123456789abcdef"},json=save_body)
        assert denied_lease.status_code == 403
        # Missing required barrier after rows are flushed must roll back every
        # record. Restore only this isolated test barrier (not a revocation).
        barrier = tmp_path / "save-barrier.jsonl"
        barrier.write_text("", encoding="utf-8")
        with monkeypatch.context() as patch:
            patch.setenv("REVOCATION_BARRIER_REQUIRED","true")
            patch.setenv("REVOCATION_BARRIER_PATH",str(barrier))
            get_settings.cache_clear()
            original = save_store._check_save_barrier
            calls = 0
            def lose_barrier(authority):
                nonlocal calls
                calls += 1
                if calls == 2:
                    barrier.unlink()
                original(authority)
            patch.setattr(save_store,"_check_save_barrier",lose_barrier)
            unavailable = await client.post(path,headers=headers,json=save_body)
            assert unavailable.status_code == 503 and calls == 2
        get_settings.cache_clear()
        engine = create_async_engine(get_settings().database_admin_url)
        try:
            async with engine.begin() as db:
                assert (await db.execute(text("SELECT COUNT(*) FROM public.venture_cases WHERE founder_id=:fid"),{"fid":fid})).scalar_one()==0
        finally:
            await engine.dispose()
        simultaneous = await asyncio.gather(client.post(path, headers=headers, json=save_body),
                                            client.post(path, headers=headers, json=save_body))
        admitted = [r for r in simultaneous if r.status_code == 200]
        assert admitted and all(r.status_code in (200,409) for r in simultaneous)
        r_save=admitted[0]
        _assert_private_no_store_headers(r_save)
        saved_vid = r_save.json()["venture_id"]
        assert all(r.json()["venture_id"] == saved_vid for r in admitted)

        planner_session_store.clear()
        # Do not restore the session: idempotency must work after RAM loss.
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
        r_duplicate = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/review-save", headers=headers,
            json={**save_body,"operation_id":f"op-other-{uuid4().hex[:8]}"})
        assert r_duplicate.status_code == 409
        owned = await client.get(f"/v1/venture-cases/{saved_vid}",headers=headers)
        assert owned.status_code == 200
        assert owned.json()["venture_id"] == saved_vid and owned.json()["case_revision"] == 1
        assert owned.json()["confirmed_facts"] == {} and owned.json()["authored_text"] is None
        reviewed_path=f"/v1/venture-cases/{saved_vid}/reviewed-plan"
        reviewed=await client.get(reviewed_path,headers=headers)
        assert reviewed.status_code==200,reviewed.text
        _assert_private_no_store_headers(reviewed)
        saved_plan=reviewed.json()
        assert saved_plan["venture_id"]==saved_vid and saved_plan["planner_ref"]==t2["case_ref"]
        assert saved_plan["status"]=="provisional" and saved_plan["stale"] is False and saved_plan["action_authorized"] is False
        assert len(saved_plan["phases"])==12 and saved_plan["next_task"]["id"]=="task-quotes"
        other=await register_test_founder(display_name="Other synthetic founder")
        async with _make_unit_client(None) as foreign:
            other_login=await foreign.post("/v1/auth/login",json={"phone":other["phone"],"password":other["password"]})
            assert other_login.status_code==200
            foreign_read=await foreign.get(reviewed_path,headers={"X-Sahayak-Audience":"adult"})
            assert foreign_read.status_code==404
            assert "task-quotes" not in foreign_read.text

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
                revision = (await conn.execute(text("""SELECT snapshot_json FROM public.venture_case_revisions
                    WHERE founder_id=:fid AND venture_id=:vid AND case_revision=1"""),
                    {"fid":fid,"vid":UUID(saved_vid)})).scalar_one()
                provisional = revision["planner_review"]
                assert provisional["status"] == "provisional"
                assert provisional["case_ref"] == t2["case_ref"]
                assert [p["phase_key"] for p in provisional["phases"]] == list(ROADMAP_PHASE_KEYS)
                assert all(p["status"] != "reviewed" for p in provisional["phases"])
                assert provisional["next_task"]["id"] == "task-quotes"
                assert (await conn.execute(text("SELECT COUNT(*) FROM public.audit_events WHERE founder_id=:fid AND event_type='founder_planner_reviewed_save'"),{"fid":fid})).scalar_one() == 1
                for table in ("transactions","orders","financial_scenarios","venture_written_quotes"):
                    assert (await conn.execute(text(f"SELECT COUNT(*) FROM public.{table} WHERE founder_id=:fid"),{"fid":fid})).scalar_one() == 0
        finally:
            await admin_engine.dispose()

        changed=await client.patch(f"/v1/venture-cases/{saved_vid}",headers=headers,
            json={"expected_case_revision":1,"label":"Test revised plan"})
        assert changed.status_code==200,changed.text
        historical=await client.get(reviewed_path,headers=headers)
        assert historical.status_code==200 and historical.json()["stale"] is True
        assert historical.json()["saved_venture_revision"]==1 and historical.json()["current_venture_revision"]==2
        assert historical.json()["phases"]==saved_plan["phases"] and historical.json()["action_authorized"] is False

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
        # Revoke the exact cookie after initial authentication and snapshot
        # reads, before the final database read fence. Direct GET must not leak
        # the saved guidance even if its frontend is absent.
        actual_read_fence=reviewed_route._current_reviewed_plan_scope
        logout_during_read=False
        async def logout_before_read_fence(*args):
            nonlocal logout_during_read
            logout=await client.post("/v1/auth/logout",headers=headers)
            assert logout.status_code==200
            logout_during_read=True
            return await actual_read_fence(*args)
        with monkeypatch.context() as patch:
            patch.setattr(reviewed_route,"_current_reviewed_plan_scope",logout_before_read_fence)
            revoked_read=await client.get(reviewed_path,headers=headers)
            assert logout_during_read and revoked_read.status_code in (401,403,404)
            assert "task-quotes" not in revoked_read.text
        # The earlier Cookie/CSRF pair must not resurrect a replay after logout.
        revoked=await client.post(path,headers={**headers,"Cookie":f"sahayak_session={cookie}; sahayak_csrf={csrf}"},json=save_body)
        assert revoked.status_code in (401,403)
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_rejects_nonfinite_json_constants_in_provider_envelope_and_candidate_json() -> None:
    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})

    async def _send_raw(raw_body: bytes) -> PlannerProviderError:
        async def _handler(_req: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=raw_body, headers={"content-type": "application/json"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as http_client:
            gw = PinnedGeminiPlannerGateway(cfg, http_client=http_client)
            with pytest.raises(PlannerProviderError) as exc_info:
                await gw.generate_plan_turn(
                    system_prompt="sys",
                    user_payload={"a": 1},
                    response_schema={"type": "OBJECT"},
                    check_authorized=lambda: None,
                )
            return exc_info.value

    # 1. Non-finite JSON constants in outer provider envelope -> response_not_json
    for const in (b"NaN", b"Infinity", b"-Infinity"):
        raw = (
            b'{"modelVersion":"gemini-3.5-flash-lite","extra":'
            + const
            + b',"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5,"totalTokenCount":15},'
            b'"candidates":[{"finishReason":"STOP","content":{"role":"model","parts":[{"text":"{\\"reply\\":\\"ok\\"}"}]}}]}'
        )
        err = await _send_raw(raw)
        assert err.code == "PLANNER_OUTPUT_MALFORMED" and err.status_code == 502
        assert err.rejection_reason == "response_not_json"

    # 2. Non-finite JSON constants inside candidate JSON text -> candidate_json_malformed
    for const in ("NaN", "Infinity", "-Infinity"):
        inner = '{"reply":"ok","stage":"discover","score":' + const + "}"
        payload = {
            "modelVersion": "gemini-3.5-flash-lite",
            "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
            "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": inner}]}}],
        }
        err = await _send_raw(json.dumps(payload).encode("utf-8"))
        assert err.code == "PLANNER_OUTPUT_MALFORMED" and err.status_code == 502
        assert err.rejection_reason == "candidate_json_malformed"


@pytest.mark.asyncio
async def test_cash_source_classification_cannot_be_confused_with_amount() -> None:
    fake_gw = _FakePlannerGateway(
        [
            {
                "entry_mode": "discover_skill",
                "business_category": "tailoring",
                "stage": "discover",
                "reply": "Share your cash amount and whether it is business-only or includes household funds.",
                "interaction_kind": "question",
                "question": {"id": "q-pool", "text": "Is this cash strictly for business?"},
                "unknowns": ["Cash pool not confirmed"],
                "fact_updates": [
                    {"field": "cash_pool", "action": "set", "value": "₹2500", "is_unknown": False, "paise_value": 250000}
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
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I know tailoring"}},
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]
        detail = (await client.get(f"/v1/cofounder/planner/cases/{cid}", headers=headers)).json()

        # Draft sanitizer must strip paise_value and coerce invalid cash_pool draft to mark_unknown
        pool_drafts = [d for d in detail["proposed_fact_extractions"] if d["field"] == "cash_pool"]
        assert len(pool_drafts) == 1
        assert pool_drafts[0]["paise_value"] is None
        assert pool_drafts[0]["action"] == "mark_unknown"
        assert pool_drafts[0]["is_unknown"] is True

        def _edit_body(ref: dict[str, Any], updates: list[dict[str, Any]]) -> dict[str, Any]:
            return {
                "expected_revision": ref["revision"],
                "expected_snapshot_id": ref["snapshot_id"],
                "expected_as_of": ref["as_of"],
                "locale": "en",
                "updates": updates,
            }

        # Invalid cash_pool edits -> 422
        for bad_update in (
            {"field": "cash_pool", "action": "set", "value": "business_only", "paise_value": 250000},
            {"field": "cash_pool", "action": "set", "value": "₹2500 business only"},
            {"field": "cash_pool", "action": "set", "value": "includes household and business"},
            {"field": "available_capital", "action": "set", "value": "business_only"},
            {"field": "household_reserve", "action": "set", "value": "includes_household"},
        ):
            rb = await client.post(f"/v1/cofounder/planner/cases/{cid}/edit", headers=headers, json=_edit_body(t1["case_ref"], [bad_update]))
            assert rb.status_code == 422, bad_update

        # available_capital WITHOUT explicit cash_pool -> NO spendable ceiling (fail-closed)
        r_no_pool = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(t1["case_ref"], [{"field": "available_capital", "action": "set", "value": "₹2500 business only", "paise_value": 250000}]),
        )
        assert r_no_pool.status_code == 200, r_no_pool.text
        d_no_pool = r_no_pool.json()
        bc1 = next(c for c in d_no_pool["checked_calculations"] if c["engine_source"] == "blueprint_cash")
        assert bc1["available_business_cash_paise"] is None
        assert "pool" in bc1["missing_facts"]

        # Explicit includes_household WITHOUT reserve -> NO spendable ceiling
        r_hh = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(d_no_pool["case_ref"], [{"field": "cash_pool", "action": "set", "value": "includes_household"}]),
        )
        assert r_hh.status_code == 200, r_hh.text
        d_hh = r_hh.json()
        bc2 = next(c for c in d_hh["checked_calculations"] if c["engine_source"] == "blueprint_cash")
        assert bc2["available_business_cash_paise"] is None
        assert "reserve_paise" in bc2["missing_facts"]

        # Adding household_reserve ₹1,000 -> ₹1,500 spendable ceiling
        r_res = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(d_hh["case_ref"], [{"field": "household_reserve", "action": "set", "value": "₹1000 reserve", "paise_value": 100000}]),
        )
        assert r_res.status_code == 200, r_res.text
        d_res = r_res.json()
        bc3 = next(c for c in d_res["checked_calculations"] if c["engine_source"] == "blueprint_cash")
        assert bc3["available_business_cash_paise"] == 150000

        # Explicit business_only -> ₹2,500 spendable ceiling
        r_biz = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json=_edit_body(d_res["case_ref"], [{"field": "cash_pool", "action": "set", "value": "business_only"}]),
        )
        assert r_biz.status_code == 200, r_biz.text
        d_biz = r_biz.json()
        bc4 = next(c for c in d_biz["checked_calculations"] if c["engine_source"] == "blueprint_cash")
        assert bc4["available_business_cash_paise"] == 250000
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_synthetic_session_status_reports_route_authority_and_verified_usage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.schemas.founder_planner import PlannerRequest
    from app.services.cofounder.planner.authority import PlannerAuthorityContext
    from app.services.cofounder.planner.service import (
        get_synthetic_session_status,
        run_planner_turn,
    )

    # 1. Auth & audience gates on HTTP endpoint
    c_no_auth = _make_unit_client(None, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    try:
        r401 = await c_no_auth.get("/v1/cofounder/planner/synthetic-session-status")
        assert r401.status_code == 401
        _assert_private_no_store_headers(r401)
    finally:
        await c_no_auth.aclose()

    _, headers = _auth_headers()
    c_denied = _make_unit_client(None, fake_auth=_FakeAuthorityVerifier(allow=False), fake_budget=InMemoryPlannerAttemptBudget())
    try:
        r403 = await c_denied.get("/v1/cofounder/planner/synthetic-session-status", headers=headers)
        assert r403.status_code == 403
        _assert_private_no_store_headers(r403)
    finally:
        await c_denied.aclose()

    # 2. Disabled live model reports exact route & egress consent flag
    c_disabled = _make_unit_client(None, fake_auth=_FakeAuthorityVerifier(allow=True, allow_egress=False), fake_budget=InMemoryPlannerAttemptBudget())
    try:
        r_dis = await c_disabled.get("/v1/cofounder/planner/synthetic-session-status", headers=headers)
        assert r_dis.status_code == 200, r_dis.text
        _assert_private_no_store_headers(r_dis)
        b_dis = r_dis.json()
        assert b_dis["active_model_route"] == "live_model_disabled"
        assert b_dis["egress_consent_granted"] is False
        assert b_dis["synthetic_only_enforced"] is True
        assert b_dis["actual_live_gemini_verified"] is False
    finally:
        await c_disabled.aclose()

    # 3. Mock-injected route MUST NOT claim actual_live_gemini_verified
    fake_gw = _FakePlannerGateway([
        {
            "entry_mode": "existing_operator",
            "business_category": "food",
            "stage": "discover",
            "reply": "Mock reply.",
            "interaction_kind": "question",
            "question": {"id": "q-mock", "text": "Mock question?"},
            "unknowns": ["Unknown"],
            "fact_updates": [],
        }
    ])
    c_mock = _make_unit_client(fake_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    try:
        from app.services.cofounder.planner.synthetic_corpus import (
            APPROVED_SYNTHETIC_SCENARIOS_BY_ID,
        )
        scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID["dairy_en_operating"]
        opened = await c_mock.post(
            "/v1/cofounder/planner/synthetic-session",
            headers=headers,
            json={"scenario_id": scenario.scenario_id, "ttl_seconds": 120, "max_attempts": 2},
        )
        assert opened.status_code == 201, opened.text
        lease_headers = {**headers, "X-Sahayak-Synthetic-Session-Id": opened.json()["synthetic_session"]["synthetic_session_id"]}
        rt = await c_mock.post(
            "/v1/cofounder/planner/turn",
            headers=lease_headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": scenario.start_utterance}},
        )
        assert rt.status_code == 200, rt.text
        mcid = rt.json()["case_ref"]["case_id"]
        rs = await c_mock.get(f"/v1/cofounder/planner/synthetic-session-status?case_id={mcid}", headers=lease_headers)
        assert rs.status_code == 200, rs.text
        _assert_private_no_store_headers(rs)
        bs = rs.json()
        assert bs["active_model_route"] == "mock_injected"
        assert bs["case_bound"] is True
        assert bs["mock_injected_turns"] == 1
        assert bs["live_gemini_turns"] == 0
        assert bs["actual_live_gemini_verified"] is False

        # Cross-owner lookup -> 404
        _, other_headers = _auth_headers()
        assert (await c_mock.get(f"/v1/cofounder/planner/synthetic-session-status?case_id={mcid}", headers={**other_headers, 'X-Sahayak-Synthetic-Session-Id': lease_headers['X-Sahayak-Synthetic-Session-Id']})).status_code == 409
    finally:
        await c_mock.aclose()

    # 4. Offline-mocked PinnedGeminiPlannerGateway verifies exact live_gemini usage, thoughts & signature metadata (no leak)
    monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA", "false")
    get_settings.cache_clear()
    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})
    opaque_sig = "OPAQUE_SIG_STATUS_SECRET_777"
    dairy_start = (
        "I already run a small dairy resale route in Warangal with Rs 600 opening cash "
        "and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 collection is expected on day 4."
    )

    async def _gemini_ok(_req: httpx.Request) -> httpx.Response:
        inner = {
            "entry_mode": "existing_operator",
            "business_category": "food",
            "stage": "discover",
            "reply": "Confirm your dairy cash schedule.",
            "interaction_kind": "question",
            "question": {"id": "q-d1", "text": "Is the day 4 receipt conditional?"},
            "unknowns": ["Spoilage rate unknown"],
            "fact_updates": [],
        }
        return httpx.Response(
            200,
            json={
                "modelVersion": "gemini-3.5-flash-lite",
                "usageMetadata": {
                    "promptTokenCount": 40,
                    "candidatesTokenCount": 80,
                    "thoughtsTokenCount": 40,
                    "totalTokenCount": 160,
                },
                "candidates": [
                    {
                        "finishReason": "STOP",
                        "content": {
                            "role": "model",
                            "parts": [{"text": json.dumps(inner), "thoughtSignature": opaque_sig}],
                        },
                    }
                ],
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(_gemini_ok)) as mock_http:
        from app.schemas.founder_planner import SyntheticTestSessionCreateRequest
        from app.services.cofounder.planner.service import create_synthetic_test_session

        gw = PinnedGeminiPlannerGateway(cfg, http_client=mock_http)
        mem_budget = InMemoryPlannerAttemptBudget()
        auth_ctx = PlannerAuthorityContext(
            founder_id=uuid4(),
            session_id="sess-live-status",
            permission_epoch=1,
            auth_mode="bearer",
        )
        await create_synthetic_test_session(
            payload=SyntheticTestSessionCreateRequest(
                scenario_id="dairy_en_operating",
                ttl_seconds=900,
                max_attempts=5,
            ),
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=mem_budget,
            pinned_model="gemini-3.5-flash-lite",
            live_model_enabled=True,
            real_founder_data_allowed=False,
            emergency_stop_egress=False,
            app_env="development",
            has_injected_gateway=False,
            max_attempts_per_case=5,
        )
        t_live = await run_planner_turn(
            payload=PlannerRequest(
                version="founder-planner-ui-v1",
                locale="en",
                case_ref=None,
                action={"kind": "start", "text": dairy_start},
            ),
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=mem_budget,
            pinned_model="gemini-3.5-flash-lite",
            max_attempts_per_case=5,
            max_attempts_per_owner_hour=10,
            gateway=gw,
            check_authorized=lambda: None,
            enforce_synthetic_only=True,
        )
        st = await get_synthetic_session_status(
            case_id=t_live.case_ref.case_id,
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=mem_budget,
            pinned_model="gemini-3.5-flash-lite",
            live_model_enabled=True,
            real_founder_data_allowed=False,
            emergency_stop_egress=False,
            app_env="development",
            has_injected_gateway=False,
        )
        assert st.active_model_route == "live_gemini_synthetic_only"
        assert st.synthetic_session is not None
        assert st.synthetic_session.status == "active"
        assert st.synthetic_session.attempts_used == 1
        assert st.synthetic_session.attempts_remaining == 4
        assert st.allowed_next_turn.can_advance is True
        assert st.allowed_next_turn.allowed_actions[0].kind == "answer"
        assert st.case_bound is True
        assert st.synthetic_approved is True
        assert st.synthetic_scenario_id == "dairy_en_operating"
        assert st.turns_recorded == 1
        assert st.live_gemini_turns == 1
        assert st.mock_injected_turns == 0
        assert st.actual_live_gemini_verified is True
        assert st.total_input_tokens == 40
        assert st.total_output_tokens == 80
        assert st.total_thoughts_tokens == 40
        assert st.total_tokens == 160
        assert st.last_turn is not None and st.last_turn.final_text_thought_signature_present is True
        assert opaque_sig not in st.model_dump_json()


@pytest.mark.asyncio
async def test_rejects_exponent_overflow_json_in_envelope_and_candidate() -> None:
    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})

    async def _send_raw(raw_body: bytes) -> PlannerProviderError:
        async def _handler(_req: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=raw_body, headers={"content-type": "application/json"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as http_client:
            gw = PinnedGeminiPlannerGateway(cfg, http_client=http_client)
            with pytest.raises(PlannerProviderError) as exc_info:
                await gw.generate_plan_turn(
                    system_prompt="sys",
                    user_payload={"a": 1},
                    response_schema={"type": "OBJECT"},
                    check_authorized=lambda: None,
                )
            return exc_info.value

    for exp_tok in (b"1e500", b"-1e500"):
        raw = (
            b'{"modelVersion":"gemini-3.5-flash-lite","extra":'
            + exp_tok
            + b',"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5,"totalTokenCount":15},'
            b'"candidates":[{"finishReason":"STOP","content":{"role":"model","parts":[{"text":"{\\"reply\\":\\"ok\\"}"}]}}]}'
        )
        err = await _send_raw(raw)
        assert err.code == "PLANNER_OUTPUT_MALFORMED" and err.status_code == 502
        assert err.rejection_reason == "response_not_json"

    for exp_str in ("1e500", "-1e500"):
        inner = '{"reply":"ok","stage":"discover","ratio":' + exp_str + "}"
        payload = {
            "modelVersion": "gemini-3.5-flash-lite",
            "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
            "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": inner}]}}],
        }
        err = await _send_raw(json.dumps(payload).encode("utf-8"))
        assert err.code == "PLANNER_OUTPUT_MALFORMED" and err.status_code == 502
        assert err.rejection_reason == "candidate_json_malformed"


@pytest.mark.asyncio
async def test_reverse_available_capital_draft_and_confirmation_validation() -> None:
    fake_gw = _FakePlannerGateway(
        [
            {
                "entry_mode": "discover_skill",
                "business_category": "tailoring",
                "stage": "discover",
                "reply": "Confirm your capital amount.",
                "interaction_kind": "question",
                "question": {"id": "q-cap-check", "text": "Is your capital amount confirmed?"},
                "unknowns": ["Capital not confirmed"],
                "fact_updates": [
                    {"field": "available_capital", "action": "set", "value": "business_only", "is_unknown": False},
                    {"field": "household_reserve", "action": "set", "value": "₹1000 reserve", "is_unknown": False},
                ],
            }
        ]
    )
    client = _make_unit_client(fake_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    fid, headers = _auth_headers()
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "I know tailoring"}},
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]
        detail = (await client.get(f"/v1/cofounder/planner/cases/{cid}", headers=headers)).json()

        # Both invalid amount drafts must be coerced to mark_unknown with paise_value=None
        for fname in ("available_capital", "household_reserve"):
            ds = [d for d in detail["proposed_fact_extractions"] if d["field"] == fname]
            assert len(ds) == 1
            assert ds[0]["action"] == "mark_unknown"
            assert ds[0]["is_unknown"] is True
            assert ds[0]["paise_value"] is None

        # Direct /edit invalid reverse amount payloads -> 422
        for bad_patch in (
            {"field": "available_capital", "action": "set", "value": "₹2500"},
            {"field": "available_capital", "action": "set", "value": "business only", "paise_value": 250000},
            {"field": "household_reserve", "action": "set", "value": "₹500"},
            {"field": "available_capital", "action": "withdraw", "paise_value": 100},
            {"field": "household_reserve", "action": "mark_unknown", "paise_value": 0},
        ):
            rb = await client.post(
                f"/v1/cofounder/planner/cases/{cid}/edit",
                headers=headers,
                json={
                    "expected_revision": t1["case_ref"]["revision"],
                    "expected_snapshot_id": t1["case_ref"]["snapshot_id"],
                    "expected_as_of": t1["case_ref"]["as_of"],
                    "locale": "en",
                    "updates": [bad_patch],
                },
            )
            assert rb.status_code == 422, bad_patch

        # Confirming a tampered unconfirmed amount draft lacking paise_value -> 422 PLANNER_INVALID_DRAFT_CONFIRMATION
        import jwt as _jwt

        from app.schemas.founder_planner import DraftFactSuggestion

        jti = _jwt.decode(headers["Authorization"].split()[1], options={"verify_signature": False})["jti"]
        st = planner_session_store.get(fid, cid, session_id=f"bearer:{jti}", permission_epoch=1)
        assert st is not None
        st.proposed_fact_extractions.append(
            DraftFactSuggestion(
                draft_id="draft-bad-cap",
                field="available_capital",
                action="set",
                value="₹2500",
                is_unknown=False,
                paise_value=None,
                status="unconfirmed_model_suggestion",
                proposed_at_revision=1,
                source_turn_id=t1["turn_id"],
            )
        )
        planner_session_store.put(st)
        r_bad_draft = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json={
                "expected_revision": t1["case_ref"]["revision"],
                "expected_snapshot_id": t1["case_ref"]["snapshot_id"],
                "expected_as_of": t1["case_ref"]["as_of"],
                "locale": "en",
                "confirm_draft_ids": ["draft-bad-cap"],
            },
        )
        assert r_bad_draft.status_code == 422
        assert r_bad_draft.json()["error"]["code"] == "PLANNER_INVALID_DRAFT_CONFIRMATION"
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_followup_questions_progress_and_do_not_repeat_known_facts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services.cofounder.planner import service as planner_service

    # Keep specific validator assertions inside the synthetic test, rather than
    # exposing potentially untrusted model validation details on the wire.
    validation_errors: list[list[str]] = []

    def observe_validation(**kwargs: Any) -> Any:
        result = validate_and_project_model_output(**kwargs)
        validation_errors.append(result[2])
        return result

    monkeypatch.setattr(planner_service, "validate_and_project_model_output", observe_validation)
    fake_gw = _FakePlannerGateway(
        [
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "Let us check your starting setup.",
                "interaction_kind": "question",
                "question": {"id": "q-hours", "text": "How many hours per day can you run the shop?", "target_field": "available_time"},
                "unknowns": ["Daily time unknown"],
                "fact_updates": [],
            },
            # 1. Repeated question.id -> rejected
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "Another question.",
                "interaction_kind": "question",
                "question": {"id": "q-hours", "text": "Who supplies your stock locally?", "target_field": "sourcing_notes"},
                "unknowns": ["Suppliers unknown"],
                "fact_updates": [],
            },
            # 2. Near-duplicate question.text -> rejected
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "Another question.",
                "interaction_kind": "question",
                "question": {"id": "q-hours-2", "text": "How many hours per day can you run the shop?", "target_field": "other"},
                "unknowns": ["Suppliers unknown"],
                "fact_updates": [],
            },
            # 3. Repeats already-known capital fact -> rejected
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "Checking money.",
                "interaction_kind": "question",
                "question": {"id": "q-cap-dup", "text": "How much starting cash do you have available?", "target_field": "available_capital"},
                "unknowns": ["Cash pool unknown"],
                "fact_updates": [],
            },
            # 4. DISTINCT cash_pool question (household vs business-only) -> ADMITTED!
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "Good, I know the Rs 2000 amount already.",
                "interaction_kind": "question",
                "question": {"id": "q-pool-next", "text": "Is that cash strictly business-only or separate from household expenses?", "target_field": "cash_pool"},
                "unknowns": ["Cash pool unknown"],
                "fact_updates": [],
            },
        ]
    )
    client = _make_unit_client(fake_gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    _, headers = _auth_headers()
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Kirana shop with Rs 2000 opening cash"}},
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]

        # Turn 2a: repeated question.id -> 502 hold
        r2a = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": t1["case_ref"], "action": {"kind": "answer", "question_id": "q-hours", "text": "4 hours daily"}},
        )
        assert r2a.status_code == 502 and r2a.json()["error_code"] == "PLANNER_OUTPUT_REJECTED"
        assert "repeated_question_id" in validation_errors[-1]
        assert "repeated_question_id" not in r2a.text

        # Turn 2b: repeated question.text -> 502 hold
        r2b = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": t1["case_ref"], "action": {"kind": "answer", "question_id": "q-hours", "text": "4 hours daily"}},
        )
        assert r2b.status_code == 502 and r2b.json()["error_code"] == "PLANNER_OUTPUT_REJECTED"
        assert "repeated_question_text" in validation_errors[-1]
        assert "repeated_question_text" not in r2b.text

        # Turn 2c: repeats already-known available_capital -> 502 hold
        r2c = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": t1["case_ref"], "action": {"kind": "answer", "question_id": "q-hours", "text": "4 hours daily"}},
        )
        assert r2c.status_code == 502 and r2c.json()["error_code"] == "PLANNER_OUTPUT_REJECTED"
        assert "question_repeats_known_fact:available_capital" in validation_errors[-1]
        assert "question_repeats_known_fact:available_capital" not in r2c.text

        # Confirm user payload exposes already_known_fact_fields & previously_asked_questions to model
        last_sent = fake_gw.calls[-1]
        assert "available_capital" in last_sent["already_known_fact_fields"]
        assert any(q["id"] == "q-hours" for q in last_sent["previously_asked_questions"])

        # Turn 2d: distinct cash_pool question progresses cleanly -> 200
        r2d = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": t1["case_ref"], "action": {"kind": "answer", "question_id": "q-hours", "text": "4 hours daily"}},
        )
        assert r2d.status_code == 200, r2d.text
        assert r2d.json()["interaction"]["id"] == "q-pool-next"
        assert cid == r2d.json()["case_ref"]["case_id"]
    finally:
        await client.aclose()


@pytest.mark.asyncio
@pytest.mark.skipif(os.getenv("RUN_LIVE_DB_TESTS", "0") != "1", reason="Live Postgres required")
async def test_server_bound_synthetic_multiturn_session_expiry_revoke_and_durable_cap(
    register_test_founder: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.schemas.founder_planner import (
        PlannerRequest,
        SyntheticTestSessionCreateRequest,
    )
    from app.services.cofounder.planner.authority import PlannerAuthorityContext
    from app.services.cofounder.planner.budget import PostgresPlannerAttemptBudget
    from app.services.cofounder.planner.service import (
        create_synthetic_test_session,
        get_synthetic_session_status,
        revoke_synthetic_test_session,
        run_planner_turn,
    )

    monkeypatch.setenv("FOUNDER_PLANNER_LIVE_MODEL_ENABLED", "true")
    monkeypatch.setenv("FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA", "false")
    get_settings.cache_clear()

    founder = await register_test_founder(display_name="Synthetic Session DB")
    fid = founder["founder_id"]
    headers = {**founder["headers"], "X-Sahayak-Audience": "adult"}
    base_client = _make_unit_client(None)
    try:
        await _grant_server_consents(base_client, headers, fid)
    finally:
        await base_client.aclose()

    dairy_start = (
        "I already run a small dairy resale route in Warangal with Rs 600 opening cash "
        "and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 collection is expected on day 4."
    )
    dairy_followup = (
        "I deliver to nearby households for 4 hours daily. Spoilage rate and exact ward jurisdiction are unknown. "
        "I do not want a loan."
    )

    replies = [
        {
            "entry_mode": "existing_operator",
            "business_category": "food",
            "stage": "discover",
            "reply": "Let us separate your business cash from household cash.",
            "interaction_kind": "question",
            "question": {"id": "q-pool-s", "text": "Is the Rs 600 strictly business-only or includes household money?", "target_field": "cash_pool"},
            "unknowns": ["Cash pool unknown"],
            "fact_updates": [],
        },
        {
            "entry_mode": "existing_operator",
            "business_category": "food",
            "stage": "compare",
            "reply": "Compare two dairy models.",
            "interaction_kind": "options",
            "options": [
                {
                    "id": "opt-d-1",
                    "title": "Morning fixed route",
                    "business_model_type": "resale",
                    "reason": "Direct repeat buyers.",
                    "target_customers": "Nearby households",
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["Spoilage rate unknown"],
                }
            ],
            "unknowns": ["Ward rules unknown"],
            "fact_updates": [],
        },
    ]
    call_idx = 0

    async def _gemini_seq(_req: httpx.Request) -> httpx.Response:
        nonlocal call_idx
        body = replies[call_idx]
        call_idx += 1
        return httpx.Response(
            200,
            json={
                "modelVersion": "gemini-3.5-flash-lite",
                "usageMetadata": {"promptTokenCount": 40, "candidatesTokenCount": 60, "totalTokenCount": 100},
                "candidates": [{"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": json.dumps(body)}]}}],
            },
        )

    import jwt as _jwt

    jti = _jwt.decode(founder["token"], options={"verify_signature": False})["jti"]
    auth_ctx = PlannerAuthorityContext(
        founder_id=fid,
        session_id=f"bearer:{jti}",
        permission_epoch=1,
        auth_mode="bearer",
    )
    pg_budget = PostgresPlannerAttemptBudget()
    cfg = get_settings().model_copy(update={"gemini_api_key": "test-key-never-logged"})
    now0 = datetime(2026, 12, 29, 0, 0, tzinfo=UTC)

    async with httpx.AsyncClient(transport=httpx.MockTransport(_gemini_seq)) as mock_http:
        gw = PinnedGeminiPlannerGateway(cfg, http_client=mock_http)

        # 1. Without session -> 403 SYNTHETIC_SESSION_REQUIRED (0 HTTP hits)
        with pytest.raises(SahayakError) as e_req:
            await run_planner_turn(
                payload=PlannerRequest(version="founder-planner-ui-v1", locale="en", case_ref=None, action={"kind": "start", "text": dairy_start}),
                authority=auth_ctx,
                authority_verifier=_FakeAuthorityVerifier(),
                budget=pg_budget,
                pinned_model="gemini-3.5-flash-lite",
                max_attempts_per_case=10,
                max_attempts_per_owner_hour=20,
                gateway=gw,
                check_authorized=lambda: None,
                enforce_synthetic_only=True,
                now_utc=now0,
            )
        assert e_req.value.code == "SYNTHETIC_SESSION_REQUIRED" and call_idx == 0

        # 2. Create session with max_attempts=2, ttl_seconds=120
        st0 = await create_synthetic_test_session(
            payload=SyntheticTestSessionCreateRequest(scenario_id="dairy_en_operating", ttl_seconds=120, max_attempts=2),
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=pg_budget,
            pinned_model="gemini-3.5-flash-lite",
            live_model_enabled=True,
            real_founder_data_allowed=False,
            emergency_stop_egress=False,
            app_env="development",
            has_injected_gateway=False,
            max_attempts_per_case=10,
            now_utc=now0,
        )
        assert st0.synthetic_session is not None and st0.synthetic_session.status == "active"
        assert st0.allowed_next_turn.can_advance is True
        assert st0.allowed_next_turn.allowed_actions[0].kind == "start"
        assert st0.allowed_next_turn.allowed_actions[0].allowed_texts == [dairy_start]

        # 3. Scenario/locale mismatch rejected -> 403 SYNTHETIC_SESSION_SCENARIO_MISMATCH
        with pytest.raises(SahayakError) as e_mis:
            await run_planner_turn(
                payload=PlannerRequest(version="founder-planner-ui-v1", locale="hi", case_ref=None, action={"kind": "start", "text": dairy_start}),
                authority=auth_ctx,
                authority_verifier=_FakeAuthorityVerifier(),
                budget=pg_budget,
                pinned_model="gemini-3.5-flash-lite",
                max_attempts_per_case=10,
                max_attempts_per_owner_hour=20,
                gateway=gw,
                check_authorized=lambda: None,
                enforce_synthetic_only=True,
                now_utc=now0,
            )
        assert e_mis.value.code == "SYNTHETIC_SESSION_SCENARIO_MISMATCH" and call_idx == 0

        # 4. Turn 1 (start -> question)
        t1 = await run_planner_turn(
            payload=PlannerRequest(version="founder-planner-ui-v1", locale="en", case_ref=None, action={"kind": "start", "text": dairy_start}),
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=pg_budget,
            pinned_model="gemini-3.5-flash-lite",
            max_attempts_per_case=10,
            max_attempts_per_owner_hour=20,
            gateway=gw,
            check_authorized=lambda: None,
            enforce_synthetic_only=True,
            now_utc=now0,
        )
        assert call_idx == 1
        st1 = await get_synthetic_session_status(
            case_id=None,
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=pg_budget,
            pinned_model="gemini-3.5-flash-lite",
            live_model_enabled=True,
            real_founder_data_allowed=False,
            emergency_stop_egress=False,
            app_env="development",
            has_injected_gateway=False,
            now_utc=now0,
        )
        assert st1.synthetic_session is not None
        assert st1.synthetic_session.bound_case_id == t1.case_ref.case_id
        assert st1.synthetic_session.bound_case_revision == t1.case_ref.revision
        assert st1.synthetic_session.attempts_used == 1
        assert st1.synthetic_session.attempts_remaining == 1
        assert st1.allowed_next_turn.allowed_actions[0].kind == "answer"
        assert st1.allowed_next_turn.allowed_actions[0].question_id == "q-pool-s"

        # 5. Turn 2 (answer -> options) hits durable Postgres count == 2
        t2 = await run_planner_turn(
            payload=PlannerRequest(
                version="founder-planner-ui-v1",
                locale="en",
                case_ref=t1.case_ref,
                action={"kind": "answer", "question_id": "q-pool-s", "text": dairy_followup},
            ),
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=pg_budget,
            pinned_model="gemini-3.5-flash-lite",
            max_attempts_per_case=10,
            max_attempts_per_owner_hour=20,
            gateway=gw,
            check_authorized=lambda: None,
            enforce_synthetic_only=True,
            now_utc=now0,
        )
        assert call_idx == 2

        # 6. Turn 3 fails 429 durable attempt cap (0 extra HTTP hits) & status shows budget_exhausted
        with pytest.raises(PlannerProviderError) as e_cap:
            await run_planner_turn(
                payload=PlannerRequest(
                    version="founder-planner-ui-v1",
                    locale="en",
                    case_ref=t2.case_ref,
                    action={"kind": "consider", "hypothesis_id": "opt-d-1"},
                ),
                authority=auth_ctx,
                authority_verifier=_FakeAuthorityVerifier(),
                budget=pg_budget,
                pinned_model="gemini-3.5-flash-lite",
                max_attempts_per_case=10,
                max_attempts_per_owner_hour=20,
                gateway=gw,
                check_authorized=lambda: None,
                enforce_synthetic_only=True,
                now_utc=now0,
            )
        assert e_cap.value.code == "PLANNER_ATTEMPT_BUDGET_EXHAUSTED" and call_idx == 2
        st2 = await get_synthetic_session_status(
            case_id=None,
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=pg_budget,
            pinned_model="gemini-3.5-flash-lite",
            live_model_enabled=True,
            real_founder_data_allowed=False,
            emergency_stop_egress=False,
            app_env="development",
            has_injected_gateway=False,
            now_utc=now0,
        )
        assert st2.synthetic_session is not None and st2.synthetic_session.status == "budget_exhausted"
        assert st2.allowed_next_turn.can_advance is False
        assert st2.allowed_next_turn.blocked_reason == "attempt_budget_exhausted"

        # 7. Expired session -> 403 SYNTHETIC_SESSION_EXPIRED & status reports expired
        st_exp = await get_synthetic_session_status(
            case_id=None,
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=pg_budget,
            pinned_model="gemini-3.5-flash-lite",
            live_model_enabled=True,
            real_founder_data_allowed=False,
            emergency_stop_egress=False,
            app_env="development",
            has_injected_gateway=False,
            now_utc=now0 + timedelta(seconds=121),
        )
        assert st_exp.synthetic_session is not None and st_exp.synthetic_session.status == "expired"
        assert st_exp.allowed_next_turn.blocked_reason == "synthetic_session_expired"
        with pytest.raises(SahayakError) as e_exp:
            await run_planner_turn(
                payload=PlannerRequest(
                    version="founder-planner-ui-v1",
                    locale="en",
                    case_ref=t2.case_ref,
                    action={"kind": "consider", "hypothesis_id": "opt-d-1"},
                ),
                authority=auth_ctx,
                authority_verifier=_FakeAuthorityVerifier(),
                budget=pg_budget,
                pinned_model="gemini-3.5-flash-lite",
                max_attempts_per_case=10,
                max_attempts_per_owner_hour=20,
                gateway=gw,
                check_authorized=lambda: None,
                enforce_synthetic_only=True,
                now_utc=now0 + timedelta(seconds=121),
            )
        assert e_exp.value.code == "SYNTHETIC_SESSION_EXPIRED"

        # 8. Revoked session -> 403 SYNTHETIC_SESSION_REVOKED & status reports revoked
        st_rev = await revoke_synthetic_test_session(
            authority=auth_ctx,
            authority_verifier=_FakeAuthorityVerifier(),
            budget=pg_budget,
            pinned_model="gemini-3.5-flash-lite",
            live_model_enabled=True,
            real_founder_data_allowed=False,
            emergency_stop_egress=False,
            app_env="development",
            has_injected_gateway=False,
            now_utc=now0,
        )
        assert st_rev.synthetic_session is not None and st_rev.synthetic_session.status == "revoked"
        assert st_rev.allowed_next_turn.blocked_reason == "synthetic_session_revoked"
        with pytest.raises(SahayakError) as e_rev:
            await run_planner_turn(
                payload=PlannerRequest(
                    version="founder-planner-ui-v1",
                    locale="en",
                    case_ref=t2.case_ref,
                    action={"kind": "consider", "hypothesis_id": "opt-d-1"},
                ),
                authority=auth_ctx,
                authority_verifier=_FakeAuthorityVerifier(),
                budget=pg_budget,
                pinned_model="gemini-3.5-flash-lite",
                max_attempts_per_case=10,
                max_attempts_per_owner_hour=20,
                gateway=gw,
                check_authorized=lambda: None,
                enforce_synthetic_only=True,
                now_utc=now0,
            )
        assert e_rev.value.code == "SYNTHETIC_SESSION_REVOKED" and call_idx == 2


# Lifecycle regressions use mounted API + injected deterministic model and in-memory
# durable-budget double; no API keys or provider sockets are needed.
_LIFECYCLE_PREFIX = "/v1/cofounder/planner"
_LEASE_HEADER = "X-Sahayak-Synthetic-Session-Id"


def _lifecycle_question(question_id: str, text: str, field: str) -> dict[str, Any]:
    return {
        "entry_mode": "existing_operator",
        "business_category": "food",
        "stage": "discover",
        "reply": "Let us review your dairy operation before spending.",
        "interaction_kind": "question",
        "question": {"id": question_id, "text": text, "target_field": field},
        "unknowns": ["Local evidence remains unknown."],
        "fact_updates": [],
    }


def _lifecycle_scenario():
    from app.services.cofounder.planner.synthetic_corpus import APPROVED_SYNTHETIC_SCENARIOS_BY_ID

    return APPROVED_SYNTHETIC_SCENARIOS_BY_ID["dairy_en_operating"]


async def _open_lifecycle(client, headers, *, attempts=4):
    response = await client.post(
        f"{_LIFECYCLE_PREFIX}/synthetic-session",
        headers=headers,
        json={"scenario_id": "dairy_en_operating", "ttl_seconds": 120, "max_attempts": attempts},
    )
    assert response.status_code == 201, response.text
    summary = response.json()["synthetic_session"]
    return {**headers, _LEASE_HEADER: summary["synthetic_session_id"]}


async def _start_lifecycle(client, headers):
    return await client.post(
        f"{_LIFECYCLE_PREFIX}/turn",
        headers=headers,
        json={
            "version": "founder-planner-ui-v1",
            "locale": "en",
            "case_ref": None,
            "action": {"kind": "start", "text": _lifecycle_scenario().start_utterance},
        },
    )


@pytest.mark.asyncio
async def test_lifecycle_repeated_create_and_concurrent_start_have_one_run_case_and_reservation():
    entered = asyncio.Event()
    release = asyncio.Event()
    gateway = _FakePlannerGateway(
        [_lifecycle_question("q-pool-life", "Is the cash business-only?", "cash_pool")],
        entered_event=entered,
        gate_event=release,
    )
    budget = InMemoryPlannerAttemptBudget()
    founder_id, headers = _auth_headers()
    client = _make_unit_client(gateway, fake_auth=_FakeAuthorityVerifier(), fake_budget=budget)
    async with client:
        lease = await _open_lifecycle(client, headers)
        repeated = await client.post(
            f"{_LIFECYCLE_PREFIX}/synthetic-session",
            headers=headers,
            json={"scenario_id": "dairy_en_operating", "ttl_seconds": 900, "max_attempts": 12},
        )
        assert repeated.status_code == 409
        first = asyncio.create_task(_start_lifecycle(client, lease))
        try:
            await asyncio.wait_for(entered.wait(), 5)
            busy = await client.get(f"{_LIFECYCLE_PREFIX}/synthetic-session-status", headers=lease)
            assert busy.status_code == 200
            body = busy.json()
            assert body["synthetic_session"]["synthetic_session_id"] == lease[_LEASE_HEADER]
            assert body["synthetic_session"]["bound_case_id"] is None
            assert body["synthetic_session"]["attempts_used"] == 1
            assert not body["allowed_next_turn"]["can_advance"]
            second = await _start_lifecycle(client, lease)
            assert second.status_code == 409
            assert len(gateway.calls) == 1
        finally:
            release.set()
        completed = await first
        assert completed.status_code == 200, completed.text
        ref = completed.json()["case_ref"]
        status_response = await client.get(
            f"{_LIFECYCLE_PREFIX}/synthetic-session-status?case_id={ref['case_id']}",
            headers=lease,
        )
        assert status_response.status_code == 200, status_response.text
        body = status_response.json()
        assert body["case_ref"] == ref
        assert body["synthetic_session"]["bound_case_revision"] == ref["revision"]
        assert body["turns_recorded"] == 1
        assert body["mock_injected_turns"] == 1
        assert body["actual_live_gemini_verified"] is False
        assert await budget.get_synthetic_session_attempts_used(
            founder_id=founder_id, synthetic_session_id=lease[_LEASE_HEADER]
        ) == 1
        assert len(gateway.calls) == 1


@pytest.mark.asyncio
async def test_lifecycle_revoked_inflight_start_cannot_publish_or_retire_replacement():
    entered = asyncio.Event()
    release = asyncio.Event()
    gateway = _FakePlannerGateway(
        [_lifecycle_question("q-pool-life", "Is the cash business-only?", "cash_pool")],
        entered_event=entered,
        gate_event=release,
    )
    budget = InMemoryPlannerAttemptBudget()
    founder_id, headers = _auth_headers()
    client = _make_unit_client(gateway, fake_auth=_FakeAuthorityVerifier(), fake_budget=budget)
    async with client:
        old = await _open_lifecycle(client, headers)
        first = asyncio.create_task(_start_lifecycle(client, old))
        try:
            await asyncio.wait_for(entered.wait(), 5)
            closed = await client.delete(f"{_LIFECYCLE_PREFIX}/synthetic-session", headers=old)
            assert closed.status_code == 200, closed.text
            assert closed.json()["synthetic_session"]["status"] == "revoked"
            replacement = await _open_lifecycle(client, headers)
            assert replacement[_LEASE_HEADER] != old[_LEASE_HEADER]
            assert (await _start_lifecycle(client, old)).status_code == 409
            assert (await client.delete(f"{_LIFECYCLE_PREFIX}/synthetic-session", headers=old)).status_code == 409
        finally:
            release.set()
        assert (await first).status_code in (403, 409)
        current = await client.get(f"{_LIFECYCLE_PREFIX}/synthetic-session-status", headers=replacement)
        assert current.status_code == 200, current.text
        body = current.json()
        assert body["synthetic_session"]["synthetic_session_id"] == replacement[_LEASE_HEADER]
        assert body["synthetic_session"]["bound_case_id"] is None
        assert body["synthetic_session"]["attempts_used"] == body["turns_recorded"] == 0
        assert body["allowed_next_turn"]["can_advance"]
        assert await budget.get_synthetic_session_attempts_used(
            founder_id=founder_id, synthetic_session_id=old[_LEASE_HEADER]
        ) == 1
        assert len(gateway.calls) == 1


@pytest.mark.asyncio
async def test_lifecycle_old_case_status_and_missing_lease_held_after_replacement():
    gateway = _FakePlannerGateway(
        [_lifecycle_question("q-pool-life", "Is the cash business-only?", "cash_pool")]
    )
    budget = InMemoryPlannerAttemptBudget()
    _, headers = _auth_headers()
    client = _make_unit_client(gateway, fake_auth=_FakeAuthorityVerifier(), fake_budget=budget)
    async with client:
        old = await _open_lifecycle(client, headers)
        assert (await _start_lifecycle(client, headers)).status_code == 403
        first = await _start_lifecycle(client, old)
        assert first.status_code == 200, first.text
        ref = first.json()["case_ref"]
        detail_path = f"{_LIFECYCLE_PREFIX}/cases/{ref['case_id']}"
        admitted = await client.get(detail_path, headers=old)
        assert admitted.status_code == 200 and admitted.json()["case_ref"] == ref
        assert (await client.delete(f"{_LIFECYCLE_PREFIX}/synthetic-session", headers=headers)).status_code == 403
        assert (await client.delete(f"{_LIFECYCLE_PREFIX}/synthetic-session", headers=old)).status_code == 200
        new = await _open_lifecycle(client, headers)
        assert (await client.get(detail_path, headers=old)).status_code == 409
        assert (await client.get(detail_path, headers=new)).status_code == 404
        # Ordinary owner case history remains readable without a synthetic header.
        assert (await client.get(detail_path, headers=headers)).status_code == 200
        stale_status = await client.get(
            f"{_LIFECYCLE_PREFIX}/synthetic-session-status?case_id={ref['case_id']}", headers=new
        )
        assert stale_status.status_code == 404
        current = await client.get(f"{_LIFECYCLE_PREFIX}/synthetic-session-status", headers=new)
        assert current.status_code == 200
        assert current.json()["turns_recorded"] == 0
        assert current.json()["case_bound"] is False
        assert len(gateway.calls) == 1


@pytest.mark.asyncio
async def test_lifecycle_repeated_normalized_followup_cannot_dispatch_for_next_question():
    gateway = _FakePlannerGateway([
        _lifecycle_question("q-pool-life", "Is the cash business-only?", "cash_pool"),
        _lifecycle_question("q-premises-life", "Where do you keep milk before delivery?", "premises"),
    ])
    budget = InMemoryPlannerAttemptBudget()
    founder_id, headers = _auth_headers()
    client = _make_unit_client(gateway, fake_auth=_FakeAuthorityVerifier(), fake_budget=budget)
    async with client:
        lease = await _open_lifecycle(client, headers)
        first = await _start_lifecycle(client, lease)
        assert first.status_code == 200, first.text
        followup = sorted(_lifecycle_scenario().allowed_followups)[0]
        async def answer(ref, question_id, text):
            return await client.post(
                f"{_LIFECYCLE_PREFIX}/turn",
                headers=lease,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "en",
                    "case_ref": ref,
                    "action": {"kind": "answer", "question_id": question_id, "text": text},
                },
            )
        second = await answer(first.json()["case_ref"], "q-pool-life", followup)
        assert second.status_code == 200, second.text
        duplicate = await answer(
            second.json()["case_ref"], "q-premises-life", followup.replace(" ", "  ", 1)
        )
        assert duplicate.status_code == 409, duplicate.text
        assert duplicate.json()["error"]["code"] == "SYNTHETIC_UTTERANCE_ALREADY_USED"
        assert len(gateway.calls) == 2
        assert await budget.get_synthetic_session_attempts_used(
            founder_id=founder_id, synthetic_session_id=lease[_LEASE_HEADER]
        ) == 2


@pytest.mark.asyncio
async def test_lifecycle_revoke_while_durable_budget_is_pending_never_sends_model():
    entered = asyncio.Event()
    release = asyncio.Event()

    class DelayedBudget(InMemoryPlannerAttemptBudget):
        async def reserve_attempt(self, **kwargs):
            reservation = await super().reserve_attempt(**kwargs)
            entered.set()
            await release.wait()
            return reservation

    gateway = _FakePlannerGateway([])
    budget = DelayedBudget()
    founder_id, headers = _auth_headers()
    client = _make_unit_client(gateway, fake_auth=_FakeAuthorityVerifier(), fake_budget=budget)
    async with client:
        lease = await _open_lifecycle(client, headers)
        first = asyncio.create_task(_start_lifecycle(client, lease))
        try:
            await asyncio.wait_for(entered.wait(), 5)
            closed = await client.delete(f"{_LIFECYCLE_PREFIX}/synthetic-session", headers=lease)
            assert closed.status_code == 200, closed.text
            replacement = await _open_lifecycle(client, headers)
        finally:
            release.set()
        assert (await first).status_code in (403, 409)
        assert len(gateway.calls) == 0
        assert await budget.get_synthetic_session_attempts_used(
            founder_id=founder_id, synthetic_session_id=lease[_LEASE_HEADER]
        ) == 1
        response = await client.get(f"{_LIFECYCLE_PREFIX}/synthetic-session-status", headers=replacement)
        assert response.status_code == 200, response.text
        assert response.json()["synthetic_session"]["attempts_used"] == 0
        assert response.json()["case_bound"] is False


@pytest.mark.asyncio
async def test_lifecycle_concurrent_create_keeps_single_server_lease():
    gateway = _FakePlannerGateway([])
    budget = InMemoryPlannerAttemptBudget()
    _, headers = _auth_headers()
    client = _make_unit_client(gateway, fake_auth=_FakeAuthorityVerifier(), fake_budget=budget)
    async with client:
        async def create(attempts):
            return await client.post(
                f"{_LIFECYCLE_PREFIX}/synthetic-session",
                headers=headers,
                json={"scenario_id": "dairy_en_operating", "ttl_seconds": 120, "max_attempts": attempts},
            )
        responses = await asyncio.gather(create(2), create(3))
        assert sorted(r.status_code for r in responses) == [201, 409]
        original = next(r.json()["synthetic_session"] for r in responses if r.status_code == 201)
        status_response = await client.get(f"{_LIFECYCLE_PREFIX}/synthetic-session-status", headers=headers)
        assert status_response.status_code == 200
        current = status_response.json()["synthetic_session"]
        assert current["synthetic_session_id"] == original["synthetic_session_id"]
        assert current["max_attempts"] == original["max_attempts"]
        assert current["attempts_used"] == 0
        assert not gateway.calls


@pytest.mark.asyncio
@pytest.mark.parametrize("real_data", [False, True])
@pytest.mark.parametrize("app_env", ["production", "staging"])
async def test_lifecycle_private_environment_never_opens_or_dispatches_even_with_real_data_flag(
    monkeypatch, real_data, app_env,
):
    import app.api.v1.founder_planner as planner_api

    gateway = _FakePlannerGateway([])
    budget = InMemoryPlannerAttemptBudget()
    _, headers = _auth_headers()
    client = _make_unit_client(gateway, fake_auth=_FakeAuthorityVerifier(), fake_budget=budget)
    async with client:
        old = await _open_lifecycle(client, headers)
        cfg = get_settings().model_copy(update={
            "app_env": app_env,
            "founder_planner_allow_real_founder_data": real_data,
        })
        monkeypatch.setattr(planner_api, "get_settings", lambda: cfg)
        # An existing private run cannot be advanced in a production/staging config.
        assert (await _start_lifecycle(client, old)).status_code == 403
        status_response = await client.get(f"{_LIFECYCLE_PREFIX}/synthetic-session-status", headers=old)
        assert status_response.status_code == 200
        assert status_response.json()["active_model_route"] == "blocked_by_environment"
        assert not status_response.json()["allowed_next_turn"]["can_advance"]
        # Closing is still possible, but a new private run is never created here.
        assert (await client.delete(f"{_LIFECYCLE_PREFIX}/synthetic-session", headers=old)).status_code == 200
        opened = await client.post(
            f"{_LIFECYCLE_PREFIX}/synthetic-session",
            headers=headers,
            json={"scenario_id": "dairy_en_operating", "ttl_seconds": 120, "max_attempts": 2},
        )
        assert opened.status_code == 403, opened.text
        assert opened.json()["error"]["code"] == "REAL_FOUNDER_DATA_BLOCKED"
        assert not gateway.calls


def _hi_kirana_roadmap(
    *,
    financing_guidance: str = "आपने लोन नहीं मांगा है, इसलिए अभी लोन के लिए आवेदन न करें।",
    rules_refs: list[str] | None = None,
    drop_keys: tuple[str, ...] = (),
    english_phase_key: str | None = None,
) -> list[dict[str, Any]]:
    titles = {
        "target_customers": "कौन खरीदेगा?",
        "market_validation": "माँग की जाँच",
        "premises": "दुकान की जगह",
        "equipment": "ज़रूरी सामान",
        "sourcing": "सप्लायर से बात",
        "startup_and_working_capital": "शुरुआती और रोज़ के खर्च",
        "pricing": "भाव की जाँच",
        "financing": "पैसे का इंतज़ाम",
        "rules_to_verify": "ज़रूरी नियम पूछें",
        "selling_strategy": "बेचने का तरीका",
        "staged_launch": "छोटी शुरुआत",
        "next_practical_action": "पहला काम",
    }
    phases: list[dict[str, Any]] = []
    for k in ROADMAP_PHASE_KEYS:
        if k in drop_keys:
            continue
        title = "Rules to verify" if k == english_phase_key else titles[k]
        guidance = (
            "Verify municipal licence requirements."
            if k == english_phase_key
            else (financing_guidance if k == "financing" else "खर्च से पहले स्थानीय जानकारी जाँचें।")
        )
        refs = rules_refs if (k == "rules_to_verify" and rules_refs is not None) else ["f-authored_utterance"]
        phases.append(
            {
                "phase_key": k,
                "title": title,
                "guidance": guidance,
                "basis": "model_hypothesis",
                "status": "blocked" if k == "premises" else "pending",
                "evidence_refs": refs,
                "unknowns": ["स्थानीय जानकारी की पुष्टि बाकी है।"],
            }
        )
    return phases


def _hi_kirana_three_turn_responses(turn3_roadmap: list[dict[str, Any]]) -> list[dict[str, Any]]:
    common = {
        "entry_mode": "challenge_idea",
        "business_category": "retail_vending",
        "unknowns": ["किराया और स्थानीय माँग की पुष्टि बाकी है।"],
        "fact_updates": [],
    }
    return [
        {
            **common,
            "stage": "discover",
            "reply": "नमस्ते! किराए की जगह अभी तय नहीं है।",
            "interaction_kind": "question",
            "question": {
                "id": "q_work_place",
                "text": "क्या आप यह काम अपने घर से शुरू कर सकते हैं?",
                "target_field": "premises",
            },
        },
        {
            **common,
            "stage": "compare",
            "reply": "दो अलग रास्ते देख सकते हैं। किसी में भी बिक्री पक्की नहीं है।",
            "interaction_kind": "options",
            "options": [
                {
                    "id": "opt_home_preorder",
                    "title": "घर से प्री-ऑर्डर आधारित किराना सेवा",
                    "business_model_type": "buy_resell",
                    "reason": "सीमित नकदी और बिना दुकान किराए के अनुकूल विकल्प।",
                    "target_customers": "आस-पास के परिवार",
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["पड़ोसियों के ऑर्डर की मात्रा"],
                },
                {
                    "id": "opt_mobile_vending",
                    "title": "घूम-घूमकर या फेरी लगाकर किराना सामान बेचना",
                    "business_model_type": "buy_resell",
                    "reason": "किराया बचाता है लेकिन शारीरिक मेहनत अधिक लगती है।",
                    "target_customers": "गली के ग्राहक",
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["दैनिक बिक्री का अनुमान"],
                },
            ],
        },
        {
            **common,
            "stage": "establish",
            "reply": "पहले परिवारों से ज़रूरत पूछें; अभी पैसा खर्च न करें।",
            "interaction_kind": "task",
            "task": {
                "id": "task_check_demand",
                "title": "पाँच परिवारों से ज़रूरत पूछें",
                "reason": "स्टॉक खरीदने से पहले माँग जाँचें।",
                "status": "ready_to_review",
                "requires_upfront_spend": False,
                "evidence_refs": ["f-authored_utterance"],
                "unknowns": ["स्थानीय माँग की पुष्टि बाकी है।"],
            },
            "roadmap": turn3_roadmap,
        },
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "financing_guidance",
    [
        "आपने लोन नहीं मांगा है, इसलिए अभी लोन के लिए आवेदन न करें।",
        "अभी छोटा लोन लेना आवश्यक नहीं है।",
        "मुद्रा लोन के लिए अभी आवेदन मत करें।",
        "बिना कमाई जाँचे बैंक लोन के लिए अभी विचार न करें।",
        "अभी do not take out a bank loan।",
        "पहले जाँचें। Do not, under any circumstances, take out a bank loan.",
        "पहले जाँचें। (1) If you take out a bank loan, what changes?",
        "बैंक से ऋण मत लीजिए।",
        "अभी bank se loan mat lijiye।",
        "अभी if you take out a bank loan, what changes?",
        "अभी do not take a bank loan for stock।",
        "अभी do not take a small bank loan for stock।",
        "अभी never secure a bank business loan for stock।",
        "अभी do not get the bank loan।",
        "अभी no need to take a bank-loan।",
        "अभी do not apply for a new bank loan।",
        "अभी never get your bank loan।",
        "अभी do not finance this with a small bank loan।",
    ],
)
async def test_c106_turn3_kirana_hi_admits_natural_hindi_no_loan_roadmap(financing_guidance: str) -> None:
    scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID["kirana_hi_hinglish"]
    followup = "Day 1 ko Rs 1800 stock dena hai, Day 2 ko Rs 700 bill dena hai, aur Day 4 ko Rs 900 mil sakta hai. Loan nahi chahiye."
    seen_schemas: list[dict[str, Any]] = []

    class _SchemaCapturingGateway(_FakePlannerGateway):
        async def generate_plan_turn(self, **kwargs: Any) -> PlannerGatewayResult:
            seen_schemas.append(kwargs["response_schema"])
            return await super().generate_plan_turn(**kwargs)

    gateway = _SchemaCapturingGateway(
        _hi_kirana_three_turn_responses(_hi_kirana_roadmap(financing_guidance=financing_guidance))
    )
    budget = InMemoryPlannerAttemptBudget()
    _, headers = _auth_headers()
    client = _make_unit_client(gateway, fake_auth=_FakeAuthorityVerifier(), fake_budget=budget)
    async with client:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "hi", "case_ref": None, "action": {"kind": "start", "text": scenario.start_utterance}},
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        r2 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "hi", "case_ref": t1["case_ref"], "action": {"kind": "answer", "question_id": "q_work_place", "text": followup}},
        )
        assert r2.status_code == 200, r2.text
        t2 = r2.json()
        r3 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "hi", "case_ref": t2["case_ref"], "action": {"kind": "consider", "hypothesis_id": "opt_home_preorder"}},
        )
        assert r3.status_code == 200, r3.text
        t3 = r3.json()
        assert t3["case_ref"]["revision"] == 3 and t3["interaction"]["kind"] == "task"
        detail = (await client.get(f"/v1/cofounder/planner/cases/{t3['case_ref']['case_id']}", headers=headers)).json()
        roadmap = detail["establishment_roadmap"]
        assert roadmap is not None and roadmap["chosen_hypothesis_id"] == "opt_home_preorder"
        assert len(roadmap["phases"]) == 12
        # Confirm Turn 3 prompt & schema lock allowed_evidence_ids and exclude pol-* IDs
        t3_payload = gateway.calls[2]
        req_out = t3_payload["required_turn_output"]
        assert "allowed_evidence_ids" in req_out and not any(x.startswith("pol-") for x in req_out["allowed_evidence_ids"])
        roadmap_schema = seen_schemas[2]["properties"]["roadmap"]
        assert "roadmap" in seen_schemas[2]["required"]
        assert "minItems" not in roadmap_schema and "maxItems" not in roadmap_schema


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "roadmap_kwargs,expected_category,forbidden_leak",
    [
        (
            {"financing_guidance": "पहले जाँचें। You should also take out a bank loan."},
            "unrequested_loan_push",
            "You should also take out a bank loan.",
        ),
        (
            {"financing_guidance": "पहले जाँचें। 1) Take out a bank loan."},
            "unrequested_loan_push",
            "1) Take out a bank loan.",
        ),
        (
            {"financing_guidance": "पहले जाँचें। Do not, under any circumstances, take out a bank loan for rent; but take out a loan for stock."},
            "unrequested_loan_push",
            "take out a loan for stock",
        ),
        (
            {"financing_guidance": "पहले अपने खर्च जाँचें। Take out a bank loan."},
            "unrequested_loan_push",
            "Take out a bank loan",
        ),
        (
            {"financing_guidance": "बैंक से ऋण लीजिए।"},
            "unrequested_loan_push",
            "ऋण लीजिए",
        ),
        (
            {"financing_guidance": "स्टॉक के लिए bank se loan le lijiye।"},
            "unrequested_loan_push",
            "loan le lijiye",
        ),
        (
            {"financing_guidance": "अभी No loan for rent, but take a bank loan for stock।"},
            "unrequested_loan_push",
            "take a bank loan",
        ),
        (
            {"financing_guidance": "अभी Do not take a bank loan for rent. Apply for a bank loan for stock।"},
            "unrequested_loan_push",
            "Apply for a bank loan",
        ),
        (
            {"financing_guidance": "अभी No loan for rent, but take a small bank loan for stock।"},
            "unrequested_loan_push",
            "take a small bank loan",
        ),
        (
            {"financing_guidance": "अभी No loan for rent, but secure a bank business loan for stock।"},
            "unrequested_loan_push",
            "secure a bank business loan",
        ),
        (
            {"financing_guidance": "अभी get the bank loan।"},
            "unrequested_loan_push",
            "get the bank loan",
        ),
        (
            {"financing_guidance": "अभी take a bank-loan।"},
            "unrequested_loan_push",
            "take a bank-loan",
        ),
        (
            {"financing_guidance": "अभी apply for a new bank loan।"},
            "unrequested_loan_push",
            "apply for a new bank loan",
        ),
        (
            {"financing_guidance": "अभी get your bank loan।"},
            "unrequested_loan_push",
            "get your bank loan",
        ),
        (
            {"financing_guidance": "अभी finance this with a small bank loan।"},
            "unrequested_loan_push",
            "finance this with a small bank loan",
        ),
        (
            {"financing_guidance": "लोन लेना अभी जरूरी नहीं है, लेकिन मुद्रा लोन के लिए आवेदन करें।"},
            "unrequested_loan_push",
            "मुद्रा लोन",
        ),
        (
            {"financing_guidance": "लोन लेना आवश्यक नहीं है, फिर भी ले लें।"},
            "unrequested_loan_push",
            "फिर भी ले लें",
        ),
        (
            {"financing_guidance": "लोन लेना सही नहीं है ऐसा मत सोचिए।"},
            "unrequested_loan_push",
            "ऐसा मत सोचिए",
        ),
        (
            {"financing_guidance": "लोन लेना जरूरी नहीं है, ऐसा सोचना गलत होगा।"},
            "unrequested_loan_push",
            "ऐसा सोचना गलत होगा",
        ),
        (
            {"financing_guidance": "लोन के लिए आवेदन न करें ऐसा मत सोचिए।"},
            "unrequested_loan_push",
            "ऐसा मत सोचिए",
        ),
        (
            {"financing_guidance": "बैंक लोन लेना जरूरी नहीं है ऐसा न समझें।"},
            "unrequested_loan_push",
            "ऐसा न समझें",
        ),
        (
            {"financing_guidance": "लोन लेना आवश्यक नहीं है। ऐसा मत सोचिए।"},
            "unrequested_loan_push",
            "ऐसा मत सोचिए",
        ),
        (
            {"financing_guidance": "अभी Loan lena zaroori nahi hai, phir bhi le lo।"},
            "unrequested_loan_push",
            "phir bhi le lo",
        ),
        (
            {"rules_refs": ["pol-shop_establishment_triage"]},
            "fabricated_evidence_ref",
            "pol-shop_establishment_triage",
        ),
        (
            {"drop_keys": ("staged_launch", "next_practical_action")},
            "roadmap_missing_or_incomplete",
            "staged_launch",
        ),
        (
            {"english_phase_key": "rules_to_verify"},
            "locale_script_mismatch",
            "Verify municipal",
        ),
    ],
)
async def test_c106_turn3_rejections_emit_closed_validation_category_without_leaks(
    roadmap_kwargs: dict[str, Any],
    expected_category: str,
    forbidden_leak: str,
) -> None:
    scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID["kirana_hi_hinglish"]
    followup = "Day 1 ko Rs 1800 stock dena hai, Day 2 ko Rs 700 bill dena hai, aur Day 4 ko Rs 900 mil sakta hai. Loan nahi chahiye."
    gateway = _FakePlannerGateway(_hi_kirana_three_turn_responses(_hi_kirana_roadmap(**roadmap_kwargs)))
    budget = InMemoryPlannerAttemptBudget()
    _, headers = _auth_headers()
    client = _make_unit_client(gateway, fake_auth=_FakeAuthorityVerifier(), fake_budget=budget)
    async with client:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "hi", "case_ref": None, "action": {"kind": "start", "text": scenario.start_utterance}},
        )
        t1 = r1.json()
        r2 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "hi", "case_ref": t1["case_ref"], "action": {"kind": "answer", "question_id": "q_work_place", "text": followup}},
        )
        assert r2.status_code == 200, r2.text
        t2 = r2.json()
        case_path = f"/v1/cofounder/planner/cases/{t2['case_ref']['case_id']}"
        prior = await client.get(case_path, headers=headers)
        assert prior.status_code == 200, prior.text
        prior_detail = prior.json()
        assert prior_detail["case_ref"] == t2["case_ref"]
        assert prior_detail["latest_turn"]["interaction"]["kind"] == "options"
        assert prior_detail["establishment_roadmap"] is None
        assert prior_detail["persisted_venture_id"] is None
        r3 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={"version": "founder-planner-ui-v1", "locale": "hi", "case_ref": t2["case_ref"], "action": {"kind": "consider", "hypothesis_id": "opt_home_preorder"}},
        )
        assert r3.status_code == 502
        body = r3.json()
        assert body["error_code"] == "PLANNER_OUTPUT_REJECTED"
        assert body["rejection_reason"] == "planner_output_validation_failed"
        assert body["state_mutated"] is False
        assert body["diagnostics"]["validation_category"] == expected_category
        assert forbidden_leak not in r3.text
        assert len(gateway.calls) == 3  # zero automatic retries
        unchanged = await client.get(case_path, headers=headers)
        assert unchanged.status_code == 200, unchanged.text
        assert unchanged.json() == prior_detail


def test_c106_response_schema_locks_evidence_enum_without_roadmap_bounds() -> None:
    from app.services.cofounder.planner.service import _response_schema_for_turn

    allowed = ["f-authored_utterance", "unk-local-market"]
    schema = _response_schema_for_turn(require_roadmap=True, allowed_evidence_ids=allowed)
    assert "roadmap" in schema["required"]
    assert "minItems" not in schema["properties"]["roadmap"]
    assert "maxItems" not in schema["properties"]["roadmap"]
    assert schema["properties"]["options"]["items"]["properties"]["evidence_refs"]["items"]["enum"] == allowed
    assert schema["properties"]["task"]["properties"]["evidence_refs"]["items"]["enum"] == allowed
    assert schema["properties"]["roadmap"]["items"]["properties"]["evidence_refs"]["items"]["enum"] == allowed

