"""Comprehensive offline intelligence tests for the three founder-planner paths.

Verifies scoped policy/evidence, zero-guessing, dated cash & spendable-funds guards,
EN/TE/HI + Romanized input handling, cross-script rejection, corrections, withdrawals,
refusals, and one-step-at-a-time roadmap progression. Zero network or live model calls.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any
from uuid import uuid4

import pytest

from app.core.config import get_settings
from app.schemas.founder_planner import (
    ROADMAP_PHASE_KEYS,
    ConfirmedDatedCashSchedule,
    FounderStatementRecord,
    PlannerCaseRef,
    PlannerDatedCashEventInput,
    PlannerEvidence,
)
from app.services.cofounder.planner.budget import InMemoryPlannerAttemptBudget
from app.services.cofounder.planner.gateway import reset_planner_counters
from app.services.cofounder.planner.grounding import build_grounding_packet
from app.services.cofounder.planner.store import PlannerCaseState, planner_session_store
from app.services.cofounder.planner.validator import validate_and_project_model_output
from tests.contract.test_founder_planner import (
    _auth_headers,
    _FakeAuthorityVerifier,
    _FakePlannerGateway,
    _full_roadmap,
    _make_unit_client,
)

DAY = date(2026, 12, 30)


@pytest.fixture(autouse=True)
def _planner_env(monkeypatch: pytest.MonkeyPatch) -> Any:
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


def _state(
    *,
    locale: str = "en",
    entry_mode: str = "discover_skill",
    category: str = "custom",
    financing_requested: bool = False,
    statements: list[FounderStatementRecord] | None = None,
    schedule: ConfirmedDatedCashSchedule | None = None,
) -> PlannerCaseState:
    return PlannerCaseState(
        owner_id=uuid4(),
        session_id="sess-intel",
        permission_epoch=1,
        case_id=f"plan-{uuid4().hex[:8]}",
        as_of=DAY.isoformat(),
        entry_mode=entry_mode,  # type: ignore[arg-type]
        business_category=category,
        locale=locale,  # type: ignore[arg-type]
        stage="discover",
        status="active",
        revision=2,
        current_snapshot_id="snap-2-intel",
        financing_requested=financing_requested,
        founder_statements=list(statements or []),
        confirmed_dated_cash_schedule=schedule,
    )


def _stmt(
    field: str,
    value: str,
    *,
    provenance: str = "founder_confirmed_edit",
    paise_value: int | None = None,
    is_unknown: bool = False,
    status: str = "current",
) -> FounderStatementRecord:
    return FounderStatementRecord(
        fact_id=f"fact-{uuid4().hex[:8]}",
        field=field,  # type: ignore[arg-type]
        value=value,
        status=status,  # type: ignore[arg-type]
        provenance=provenance,  # type: ignore[arg-type]
        is_unknown=is_unknown,
        reported_at_revision=2,
        paise_value=paise_value,
    )


def _validate(
    raw: dict[str, Any],
    *,
    locale: str = "en",
    catalog: list[PlannerEvidence] | None = None,
    chosen_hypothesis_id: str | None = None,
    financing_requested: bool = False,
    zero_capital_mode: bool = False,
    has_cash_shortfall: bool = False,
    spendable_cash_unknown: bool = False,
    reviewed_task_ids: set[str] | None = None,
    known_fact_fields: set[str] | None = None,
    previous_turn: Any = None,
    available_business_cash_paise: int | None = None,
) -> tuple[Any, Any, list[str]]:
    ev_cat = catalog or [
        PlannerEvidence(
            id="f-skills",
            status="founder_reported",
            label="skills: blouse stitching",
            source_ref=None,
            checked_on=None,
        ),
        PlannerEvidence(
            id="unk-local-market",
            status="unknown",
            label="Local demand, suppliers, and prices are not yet verified",
            source_ref=None,
            checked_on=None,
        ),
    ]
    return validate_and_project_model_output(
        raw_payload=raw,
        turn_id=f"turn-{uuid4().hex[:8]}",
        case_ref=PlannerCaseRef(
            case_id="plan-val",
            snapshot_id="snap-2-val",
            revision=2,
            as_of=DAY.isoformat(),
        ),
        locale=locale,  # type: ignore[arg-type]
        evidence_catalog=ev_cat,
        allowed_stage_fallback="compare",
        chosen_hypothesis_id=chosen_hypothesis_id,
        chosen_model_title="Selected model" if chosen_hypothesis_id else None,
        known_fact_fields=known_fact_fields,
        reviewed_task_ids=reviewed_task_ids,
        financing_requested=financing_requested,
        zero_capital_mode=zero_capital_mode,
        has_cash_shortfall=has_cash_shortfall,
        spendable_cash_unknown=spendable_cash_unknown,
        available_business_cash_paise=available_business_cash_paise,
        previous_turn=previous_turn,
        seen_turn_ids=set(),
        seen_snapshot_ids=set(),
    )


# ---------------------------------------------------------------------------
# 1. Scoped policy, reviewed guidance, catchment & unknown-anchor retention
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("category", "utterance"),
    [
        ("tuition", "I teach maths to school students near home"),
        ("tailoring", "Blouse alterations near the tea stall in Kurnool"),
        ("crafts", "Handmade bags sold instead of plastic bags"),
    ],
)
def test_nonfood_category_never_receives_food_safety_or_fssai(category: str, utterance: str) -> None:
    st = _state(
        category=category,
        statements=[_stmt("business_idea", utterance, provenance="founder_verbatim")],
    )
    pkt = build_grounding_packet(st, as_of=DAY)
    refs = {v.source_ref for v in pkt.verified_evidence}
    assert "foscos_food_channel" not in refs
    assert "FSSAI_REG_2026" not in refs


def test_custom_category_food_word_boundary_no_false_positive_on_teach_or_instead() -> None:
    nonfood = _state(
        category="custom",
        statements=[_stmt("skills", "I teach maths instead of retail", provenance="founder_verbatim")],
    )
    nf_pkt = build_grounding_packet(nonfood, as_of=DAY)
    assert "foscos_food_channel" not in {v.source_ref for v in nf_pkt.verified_evidence}
    assert "FSSAI_REG_2026" not in {v.source_ref for v in nf_pkt.verified_evidence}

    food_custom = _state(
        category="custom",
        statements=[_stmt("skills", "I make tiffin and snacks from home", provenance="founder_verbatim")],
    )
    fc_pkt = build_grounding_packet(food_custom, as_of=DAY)
    assert "foscos_food_channel" in {v.source_ref for v in fc_pkt.verified_evidence}
    assert "FSSAI_REG_2026" not in {v.source_ref for v in fc_pkt.verified_evidence}

    food_confirmed = _state(
        category="food",
        statements=[_stmt("skills", "I make tiffin and snacks from home", provenance="founder_verbatim")],
    )
    f_pkt = build_grounding_packet(food_confirmed, as_of=DAY)
    assert "foscos_food_channel" in {v.source_ref for v in f_pkt.verified_evidence}
    assert "FSSAI_REG_2026" in {v.source_ref for v in f_pkt.verified_evidence}


def test_no_loan_refusal_hides_jansamarth_and_pmegp_even_on_shortfall() -> None:
    sched = ConfirmedDatedCashSchedule(
        schedule_revision=1,
        confirmed_at_case_revision=2,
        confirmed_as_of=DAY.isoformat(),
        start_date=DAY.isoformat(),
        opening_cash_paise=60000,
        events=[
            PlannerDatedCashEventInput(
                event_date=(DAY + timedelta(days=1)).isoformat(),
                label="Stock",
                kind="outflow",
                amount_paise=90000,
            )
        ],
    )
    st_no_loan = _state(
        category="retail_vending",
        financing_requested=False,
        schedule=sched,
    )
    pkt = build_grounding_packet(st_no_loan, as_of=DAY)
    assert pkt.has_cash_shortfall is True
    refs = {v.source_ref for v in pkt.verified_evidence}
    assert "jansamarth_preparation" not in refs
    assert "PMEGP_KVIC_STATUS" not in refs
    assert "DPDP_ACT_RULES_2025" not in refs

    # When financing IS explicitly requested, paused PMEGP surfaces as stale_or_paused
    st_loan = _state(category="retail_vending", financing_requested=True, schedule=sched)
    pkt_loan = build_grounding_packet(st_loan, as_of=DAY)
    by_ref = {v.source_ref: v for v in pkt_loan.verified_evidence}
    assert "jansamarth_preparation" in by_ref
    assert "PMEGP_KVIC_STATUS" in by_ref
    assert by_ref["PMEGP_KVIC_STATUS"].provenance_status == "stale_or_paused"
    assert "DPDP_ACT_RULES_2025" not in by_ref

    # Explicit mention of PMEGP also surfaces stale_or_paused warning
    st_pmegp = _state(
        category="tailoring",
        financing_requested=False,
        statements=[_stmt("business_idea", "Can I use PMEGP for sewing?", provenance="founder_verbatim")],
    )
    pkt_pmegp = build_grounding_packet(st_pmegp, as_of=DAY)
    pmegp_ev = next(v for v in pkt_pmegp.verified_evidence if v.source_ref == "PMEGP_KVIC_STATUS")
    assert pmegp_ev.provenance_status == "stale_or_paused"

    # Prompt dict includes missing_facts and localized guardrail for policy leads
    prompt_leads = pkt_loan.to_prompt_dict()["policy_rule_leads"]
    assert prompt_leads
    assert all("missing_facts" in item and "guardrail" in item for item in prompt_leads)


@pytest.mark.parametrize("locale", ["en", "te", "hi"])
def test_work_place_vs_sell_place_split_warning_without_district_guidance(locale: str) -> None:
    st = _state(
        locale=locale,
        category="crafts",
        statements=[
            _stmt("work_place", "Hanamkonda"),
            _stmt("sell_place", "Vijayawada"),
        ],
    )
    pkt = build_grounding_packet(st, as_of=DAY)
    assert any(e.id == "unk-work-sell-split" and e.status == "unknown" for e in pkt.evidence_catalog)
    assert any(v.id == "unk-work-sell-split" for v in pkt.verified_evidence)
    assert len(pkt.catchment_warnings) >= 2
    # Must remain national-only for reviewed guidance
    guidance_scopes = {
        v.scope_note for v in pkt.verified_evidence if v.source_kind == "reviewed_guidance"
    }
    assert guidance_scopes == {"IN"}


def test_evidence_catalog_preserves_unknown_anchor_with_many_founder_facts() -> None:
    many_fields = [
        ("skills", "tailoring"),
        ("education", "10th pass"),
        ("experience", "3 years home sewing"),
        ("work_place", "Kurnool"),
        ("sell_place", "Kurnool local colony"),
        ("channel", "Direct pickup"),
        ("resources_equipment", "Hand scissors"),
        ("help_available", "Sister helps weekends"),
        ("available_time", "4 hours daily"),
        ("available_capital", "₹2500"),
        ("cash_pool", "business_only"),
        ("potential_customers", "Neighbors"),
        ("buyer_observations", "Two enquiries"),
        ("sourcing_notes", "Local market"),
        ("pricing_notes", "Unknown rates"),
        ("constraint", "No loan"),
    ]
    stmts = [
        _stmt(f, v, paise_value=(250000 if f == "available_capital" else None))
        for f, v in many_fields
    ]
    pkt = build_grounding_packet(_state(category="tailoring", statements=stmts), as_of=DAY)
    assert len(pkt.evidence_catalog) <= 12
    assert any(e.status == "unknown" for e in pkt.evidence_catalog)
    assert any(e.status == "reviewed_source" for e in pkt.evidence_catalog)


# ---------------------------------------------------------------------------
# 2. Cash ceiling, spendable_cash_unknown, zero capital & shortfall containment
# ---------------------------------------------------------------------------


def test_cash_grounding_flags_unknown_zero_and_shortfall_states() -> None:
    # Unconfirmed cash_pool -> spendable_cash_unknown=True
    s_unk = _state(statements=[_stmt("available_capital", "₹2500", paise_value=250000)])
    p_unk = build_grounding_packet(s_unk, as_of=DAY)
    assert p_unk.available_business_cash_paise is None
    assert p_unk.spendable_cash_unknown is True
    assert p_unk.zero_capital_mode is False
    assert p_unk.to_prompt_dict()["spendable_cash_unknown"] is True

    # includes_household without household_reserve -> spendable_cash_unknown=True
    s_res_unk = _state(
        statements=[
            _stmt("available_capital", "₹2500", paise_value=250000),
            _stmt("cash_pool", "includes_household"),
        ]
    )
    p_res_unk = build_grounding_packet(s_res_unk, as_of=DAY)
    assert p_res_unk.available_business_cash_paise is None
    assert p_res_unk.spendable_cash_unknown is True
    assert any("Household reserve" in n for n in p_res_unk.checked_calculations[0].notes)

    # available_capital == household_reserve -> ₹0 spendable -> zero_capital_mode=True everywhere
    s_zero = _state(
        statements=[
            _stmt("available_capital", "₹2500", paise_value=250000),
            _stmt("cash_pool", "includes_household"),
            _stmt("household_reserve", "₹2500", paise_value=250000),
        ]
    )
    p_zero = build_grounding_packet(s_zero, as_of=DAY)
    assert p_zero.available_business_cash_paise == 0
    assert p_zero.zero_capital_mode is True
    assert p_zero.checked_calculations[0].zero_capital_mode is True
    assert p_zero.spendable_cash_unknown is False

    # household_reserve > available_capital -> has_cash_shortfall=True & zero_capital_mode=True everywhere
    s_short = _state(
        statements=[
            _stmt("available_capital", "₹2000", paise_value=200000),
            _stmt("cash_pool", "includes_household"),
            _stmt("household_reserve", "₹2500", paise_value=250000),
        ]
    )
    p_short = build_grounding_packet(s_short, as_of=DAY)
    assert p_short.has_cash_shortfall is True
    assert p_short.zero_capital_mode is True
    assert p_short.checked_calculations[0].zero_capital_mode is True
    assert p_short.available_business_cash_paise == 0

    # business_only capital WITHOUT complete commitments -> upper bound only, unresolved spendable cash
    s_incomplete = _state(
        statements=[
            _stmt("available_capital", "₹2500", paise_value=250000),
            _stmt("cash_pool", "business_only"),
        ]
    )
    p_inc = build_grounding_packet(s_incomplete, as_of=DAY)
    assert "remaining_commitments" in p_inc.checked_calculations[0].missing_facts
    assert p_inc.checked_calculations[0].available_business_cash_paise == 250000
    assert p_inc.available_business_cash_paise is None
    assert p_inc.spendable_cash_unknown is True
    assert p_inc.to_prompt_dict()["available_business_cash_paise"] is None
    assert p_inc.to_prompt_dict()["spendable_cash_unknown"] is True

    # Dated cash schedule with ₹0 opening -> zero_capital_mode=True
    s_dc0 = _state(
        schedule=ConfirmedDatedCashSchedule(
            schedule_revision=1,
            confirmed_at_case_revision=2,
            confirmed_as_of=DAY.isoformat(),
            start_date=DAY.isoformat(),
            opening_cash_paise=0,
            events=[
                PlannerDatedCashEventInput(
                    event_date=(DAY + timedelta(days=1)).isoformat(),
                    label="Expected order",
                    kind="inflow",
                    amount_paise=50000,
                    inflow_authority="expected",
                )
            ],
        )
    )
    p_dc0 = build_grounding_packet(s_dc0, as_of=DAY)
    assert p_dc0.zero_capital_mode is True
    assert p_dc0.spendable_cash_unknown is False


def test_disguised_upfront_spend_blocked_while_before_buying_check_allowed() -> None:
    # Disguised spend task with requires_upfront_spend=False MUST be blocked when spendable_cash_unknown=True
    turn, _rm, errs = _validate(
        {
            "stage": "establish",
            "reply": "Here is your next step.",
            "interaction_kind": "task",
            "task": {
                "id": "task-buy-stock",
                "title": "Buy initial stock from wholesaler",
                "reason": "Start displaying items right away.",
                "status": "ready_to_review",
                "requires_upfront_spend": False,
                "evidence_refs": ["f-skills"],
                "unknowns": ["Prices unknown"],
            },
            "unknowns": ["Spendable cash unknown"],
            "roadmap": _full_roadmap("en"),
        },
        chosen_hypothesis_id="opt-1",
        spendable_cash_unknown=True,
    )
    assert errs == []
    assert turn.interaction.task.status == "blocked"
    assert any("Spendable business cash" in u for u in turn.interaction.task.unknowns)

    # No-spend verification task ("before buying stock") stays ready_to_review
    turn_ok, _rm2, errs2 = _validate(
        {
            "stage": "establish",
            "reply": "Verify demand first.",
            "interaction_kind": "task",
            "task": {
                "id": "task-check-demand",
                "title": "Talk to nearby households",
                "reason": "Check demand before buying stock.",
                "status": "ready_to_review",
                "requires_upfront_spend": False,
                "evidence_refs": ["f-skills"],
                "unknowns": ["Local demand unknown"],
            },
            "unknowns": ["Local demand unknown"],
            "roadmap": _full_roadmap("en"),
        },
        chosen_hypothesis_id="opt-1",
        zero_capital_mode=True,
        has_cash_shortfall=True,
    )
    assert errs2 == []
    assert turn_ok.interaction.task.status == "ready_to_review"


# ---------------------------------------------------------------------------
# 3. Language, cross-script rejection, invented prices & loan refusals
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("locale", "bad_reply", "expected_err"),
    [
        ("hi", "తెలుగు reply mixed in हिन्दी", "reply_locale_script_mismatch:hi"),
        ("te", "తెలుగు లో हिन्दी mixed", "reply_locale_script_mismatch:te"),
        ("en", "English mixed with हिन्दी", "reply_locale_script_mismatch:en"),
        ("en", "You can charge ₹250 per blouse locally.", "reply_unsupported_price_claim"),
        ("en", "The market price is ₹120 today.", "reply_unsupported_price_claim"),
        ("hi", "स्थानीय भाव लगभग ₹120 है।", "reply_unsupported_price_claim"),
        ("te", "స్థానిక ధర సుమారు ₹120 ఉంది.", "reply_unsupported_price_claim"),
        ("en", "Consider a small loan to grow faster.", "reply_pushes_unrequested_loan"),
    ],
)
def test_validator_rejects_cross_script_prices_and_loan_pushes(
    locale: str,
    bad_reply: str,
    expected_err: str,
) -> None:
    q_text = (
        "మీరు రోజుకు ఎన్ని గంటలు ఇవ్వగలరు?"
        if locale == "te"
        else ("आप रोज़ कितने घंटे दे सकते हैं?" if locale == "hi" else "How many hours daily can you spare?")
    )
    _t, _rm, errs = _validate(
        {
            "stage": "discover",
            "reply": bad_reply,
            "interaction_kind": "question",
            "question": {"id": "q-next", "text": q_text, "target_field": "available_time"},
            "unknowns": ["Local demand unknown"],
        },
        locale=locale,
        financing_requested=False,
    )
    assert expected_err in errs


def test_validator_allows_capital_statements_and_telugu_negated_loan_refusal() -> None:
    # Telugu negated loan refusal (typo fix check: రుణం వద్దు) must NOT be rejected
    _t, _rm, errs = _validate(
        {
            "stage": "discover",
            "reply": "మీకు రుణం వద్దు అని గుర్తుంచుకున్నాము. మీ వద్ద ఉన్న ₹2000 వ్యాపార నగదుతోనే చూద్దాం.",
            "interaction_kind": "question",
            "question": {
                "id": "q-te-pool",
                "text": "ఆ ₹2000 ఇంటి ఖర్చులతో కలిసి ఉందా?",
                "target_field": "cash_pool",
            },
            "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు"],
        },
        locale="te",
        financing_requested=False,
    )
    assert errs == []

    # Wrong-script roadmap phase must be rejected
    bad_rm = _full_roadmap("hi")
    bad_rm[0]["guidance"] = "English guidance leaking into Hindi roadmap."
    _t2, _rm2, errs2 = _validate(
        {
            "stage": "establish",
            "reply": "पहले ग्राहकों से बात करें।",
            "interaction_kind": "task",
            "task": {
                "id": "t-hi-1",
                "title": "ग्राहकों से पूछें",
                "reason": "खर्च से पहले माँग जाँचें।",
                "status": "ready_to_review",
                "requires_upfront_spend": False,
                "evidence_refs": ["unk-local-market"],
                "unknowns": ["स्थानीय माँग अभी जाँची नहीं गई है।"],
            },
            "unknowns": ["स्थानीय माँग अभी जाँची नहीं गई है।"],
            "roadmap": bad_rm,
        },
        locale="hi",
        chosen_hypothesis_id="opt-hi-1",
    )
    assert "roadmap_phase_locale_script_mismatch:target_customers:hi" in errs2

    # Loan push inside unknowns and non-financing roadmap phase must be rejected
    bad_rm2 = _full_roadmap("en")
    bad_rm2[2]["guidance"] = "Take a loan to rent a commercial shop."
    _t3, _rm3, errs3 = _validate(
        {
            "stage": "establish",
            "reply": "Let us check your premises first.",
            "interaction_kind": "task",
            "task": {
                "id": "t-en-1",
                "title": "Check home workspace",
                "reason": "Avoid spending before checking space.",
                "status": "ready_to_review",
                "requires_upfront_spend": False,
                "evidence_refs": ["unk-local-market"],
                "unknowns": ["Apply for a loan later"],
            },
            "unknowns": ["Apply for a loan later"],
            "roadmap": bad_rm2,
        },
        locale="en",
        chosen_hypothesis_id="opt-en-1",
        financing_requested=False,
    )
    assert "unknowns_pushes_unrequested_loan" in errs3
    assert "roadmap_premises_pushes_unrequested_loan" in errs3


# ---------------------------------------------------------------------------
# 4. Three founder paths end-to-end: context summary, trade-offs, task advance, edits
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_three_paths_context_summary_task_advancement_and_edit_invalidation() -> None:
    # Path 1: discover_skill (no idea yet, Tenglish -> TE), start -> options -> consider -> review_task
    gw_p1 = _FakePlannerGateway(
        [
            {
                "entry_mode": "discover_skill",
                "business_category": "tailoring",
                "stage": "compare",
                "reply": "మీ కుట్టు నైపుణ్యంతో రెండు విభిన్న మోడల్స్ చూడవచ్చు.",
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-te-alt",
                        "title": "దుస్తుల మార్పుల సేవ",
                        "business_model_type": "service",
                        "reason": "తక్కువ పెట్టుబడి అవసరమవుతుంది; కానీ ప్రతిరోజూ కస్టమర్ల రాకపోకలపై ఆధారపడుతుంది.",
                        "target_customers": "సమీప కుటుంబాలు",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["స్థానిక ధరలు ఇంకా నిర్ధారించలేదు"],
                    },
                    {
                        "id": "opt-te-blouse",
                        "title": "ఆర్డర్‌పై బ్లౌజ్ కుట్టు",
                        "business_model_type": "made_to_order",
                        "reason": "ఒక్కో ఆర్డర్‌కు ఎక్కువ సమయం పడుతుంది; కానీ ముందుగా గుడ్డ కొనాల్సిన అవసరం ఉండదు.",
                        "target_customers": "పండుగల కొనుగోలుదారులు",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు"],
                    },
                ],
                "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు"],
                "fact_updates": [],
            },
            {
                "entry_mode": "discover_skill",
                "business_category": "tailoring",
                "stage": "establish",
                "reply": "ముందుగా డబ్బు ఖర్చు లేకుండా మీ మొదటి అడుగు చూద్దాం.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-te-1",
                    "title": "ముగ్గురు పొరుగువారిని అవసరాలు అడగండి",
                    "reason": "కొనే ముందు డిమాండ్ తెలుసుకోవడం మంచిది.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు"],
                },
                "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు"],
                "fact_updates": [],
                "roadmap": _full_roadmap("te"),
            },
            # Attempt repeating task-te-1 -> MUST be rejected
            {
                "entry_mode": "discover_skill",
                "business_category": "tailoring",
                "stage": "establish",
                "reply": "మళ్లీ అదే పని.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-te-1",
                    "title": "ముగ్గురు పొరుగువారిని అవసరాలు అడగండి",
                    "reason": "కొనే ముందు డిమాండ్ తెలుసుకోవడం మంచిది.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు"],
                },
                "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు"],
                "fact_updates": [],
                "roadmap": _full_roadmap("te"),
            },
            # Fresh next task -> ADMITTED
            {
                "entry_mode": "discover_skill",
                "business_category": "tailoring",
                "stage": "establish",
                "reply": "ఇప్పుడు తర్వాతి చిన్న అడుగు వేద్దాం.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-te-2",
                    "title": "స్థానిక దుకాణంలో దారం ధర అడగండి",
                    "reason": "కొనే ముందు ధరలను పోల్చి చూడటం మంచిది.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["స్థానిక ధరలు ఇంకా నిర్ధారించలేదు"],
                },
                "unknowns": ["స్థానిక ధరలు ఇంకా నిర్ధారించలేదు"],
                "fact_updates": [],
                "roadmap": _full_roadmap("te"),
            },
        ]
    )
    client = _make_unit_client(
        gw_p1,
        fake_auth=_FakeAuthorityVerifier(),
        fake_budget=InMemoryPlannerAttemptBudget(),
    )
    _, headers = _auth_headers()
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "te",
                "case_ref": None,
                "action": {
                    "kind": "start",
                    "text": "naku blouse stitching vachu, Kurnool lo home nundi start cheyali, 3 hours time undi, loan vaddu.",
                },
            },
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]
        ctx1 = gw_p1.calls[0]["founder_context_summary"]
        assert ctx1["cash_constraints"]["refusal_detected_no_loan"] is True
        # Unconfirmed verbatim utterances must NOT infer skills or work_place from keywords
        assert "skills" not in gw_p1.calls[0]["already_known_fact_fields"]
        assert "work_place" not in gw_p1.calls[0]["already_known_fact_fields"]
        assert "available_time" in gw_p1.calls[0]["already_known_fact_fields"]

        r2 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "te",
                "case_ref": t1["case_ref"],
                "action": {"kind": "consider", "hypothesis_id": "opt-te-alt"},
            },
        )
        assert r2.status_code == 200, r2.text
        t2 = r2.json()
        assert t2["interaction"]["task"]["id"] == "task-te-1"

        # Repeated task id on review_task -> 502 hold (localized safe error without echoing internal codes)
        r3_dup = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "te",
                "case_ref": t2["case_ref"],
                "action": {"kind": "review_task", "task_id": "task-te-1"},
            },
        )
        assert r3_dup.status_code == 502
        dup_body = r3_dup.json()
        assert dup_body["error_code"] == "PLANNER_OUTPUT_REJECTED"
        assert dup_body["rejection_reason"] == "planner_output_validation_failed"
        assert dup_body["state_mutated"] is False

        # Direct validator check confirms exact reason code
        _dup_t, _dup_rm, dup_errs = _validate(
            {
                "stage": "establish",
                "reply": "మళ్లీ అదే పని.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-te-1",
                    "title": "ముగ్గురు పొరుగువారిని అవసరాలు అడగండి",
                    "reason": "కొనే ముందు డిమాండ్ తెలుసుకోవడం మంచిది.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-skills"],
                    "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు"],
                },
                "unknowns": ["స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు"],
                "roadmap": _full_roadmap("te"),
            },
            locale="te",
            chosen_hypothesis_id="opt-te-alt",
            reviewed_task_ids={"task-te-1"},
        )
        assert "repeated_reviewed_task_id" in dup_errs

        # Fresh next task succeeds and receives just_reviewed_task_id
        r3_ok = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "te",
                "case_ref": t2["case_ref"],
                "action": {"kind": "review_task", "task_id": "task-te-1"},
            },
        )
        assert r3_ok.status_code == 200, r3_ok.text
        assert r3_ok.json()["interaction"]["task"]["id"] == "task-te-2"
        assert gw_p1.calls[-1]["just_reviewed_task_id"] == "task-te-1"

        # Explicit edit withdrawing borrowed machine & setting pricing_notes invalidates dependent roadmap phases only
        r_edit = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json={
                "expected_revision": r3_ok.json()["case_ref"]["revision"],
                "expected_snapshot_id": r3_ok.json()["case_ref"]["snapshot_id"],
                "expected_as_of": r3_ok.json()["case_ref"]["as_of"],
                "locale": "te",
                "updates": [
                    {"field": "skills", "action": "set", "value": "Blouse stitching"},
                    {"field": "resources_equipment", "action": "withdraw", "reason": "Returned borrowed machine"},
                    {"field": "household_reserve", "action": "set", "value": "₹1000 reserve", "paise_value": 100000},
                    {"field": "pricing_notes", "action": "set", "value": "Unverified local rates"},
                ],
            },
        )
        assert r_edit.status_code == 200, r_edit.text
        detail = r_edit.json()
        assert detail["establishment_roadmap"]["stale"] is True
        phase_status = {p["phase_key"]: p["status"] for p in detail["establishment_roadmap"]["phases"]}
        assert phase_status["equipment"] == "stale"
        assert phase_status["pricing"] == "stale"
        assert phase_status["startup_and_working_capital"] == "stale"
        assert phase_status["next_practical_action"] == "stale"
        assert len(detail["establishment_roadmap"]["phases"]) == len(ROADMAP_PHASE_KEYS)
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_existing_operator_warangal_dairy_receives_catchment_and_shortfall_in_prompt() -> None:
    gw = _FakePlannerGateway(
        [
            {
                "entry_mode": "existing_operator",
                "business_category": "food",
                "stage": "establish",
                "reply": "Confirm your dated milk purchase cash timing before spending more.",
                "interaction_kind": "question",
                "question": {
                    "id": "q-spoilage",
                    "text": "How much milk usually spoils or stays unsold each week?",
                    "target_field": "constraint",
                },
                "unknowns": ["Ward jurisdiction and spoilage rate unknown"],
                "fact_updates": [],
            }
        ]
    )
    client = _make_unit_client(
        gw,
        fake_auth=_FakeAuthorityVerifier(),
        fake_budget=InMemoryPlannerAttemptBudget(),
    )
    _, headers = _auth_headers()
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": None,
                "action": {
                    "kind": "start",
                    "text": "I already run a dairy resale route in Warangal with Rs 600 opening cash. Do not want a loan.",
                },
            },
        )
        assert r1.status_code == 200, r1.text
        sent = gw.calls[0]
        assert sent["grounding_packet"]["catchment_warnings"]
        assert sent["founder_context_summary"]["cash_constraints"]["refusal_detected_no_loan"] is True
        assert sent["grounding_packet"]["spendable_cash_unknown"] is True
        # Unconfirmed verbatim Warangal mention must NOT mark work_place as known
        assert "work_place" not in sent["already_known_fact_fields"]
    finally:
        await client.aclose()


# ---------------------------------------------------------------------------
# 5. Held-out regressions: role, negation, uncertainty, option titles & spend
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_held_out_role_negation_uncertainty_and_option_title_isolation() -> None:
    gw = _FakePlannerGateway(
        [
            # Turn 1: "I sell in Kurnool" -> asking work_place MUST be admitted
            {
                "entry_mode": "discover_skill",
                "business_category": "custom",
                "stage": "discover",
                "reply": "Selling in Kurnool is noted, but where you make items is still unknown.",
                "interaction_kind": "question",
                "question": {
                    "id": "q-work-place",
                    "text": "Which city or town will you work in?",
                    "target_field": "work_place",
                },
                "unknowns": ["Work location not confirmed"],
                "fact_updates": [],
            },
            # Turn 2: "I cannot do tailoring" -> asking skills MUST be admitted
            {
                "entry_mode": "discover_skill",
                "business_category": "custom",
                "stage": "discover",
                "reply": "Understood that tailoring is excluded.",
                "interaction_kind": "question",
                "question": {
                    "id": "q-skills",
                    "text": "What skills do you know?",
                    "target_field": "skills",
                },
                "unknowns": ["Skills not confirmed"],
                "fact_updates": [],
            },
            # Turn 3: Model proposes an option stuffed with fact-like words ("Home tailoring in Kurnool with Rs 2000 and no loan")
            {
                "entry_mode": "discover_skill",
                "business_category": "custom",
                "stage": "compare",
                "reply": "Here is one option to compare.",
                "interaction_kind": "options",
                "options": [
                    {
                        "id": "opt-noisy-title",
                        "title": "Home tailoring in Kurnool with Rs 2000 and no loan",
                        "business_model_type": "service",
                        "reason": "Fits a small test scope, though demand and tools remain unverified.",
                        "target_customers": "Nearby families",
                        "evidence_refs": ["f-authored_utterance"],
                        "unknowns": ["Local demand and tools unknown"],
                    }
                ],
                "unknowns": ["Capital and location still unconfirmed"],
                "fact_updates": [],
            },
            # Turn 4: After consider, model receives clean known facts (option title NOT promoted!)
            {
                "entry_mode": "discover_skill",
                "business_category": "custom",
                "stage": "establish",
                "reply": "Check demand before spending.",
                "interaction_kind": "task",
                "task": {
                    "id": "task-check-1",
                    "title": "Talk to three neighbors",
                    "reason": "Verify interest before buying supplies.",
                    "status": "ready_to_review",
                    "requires_upfront_spend": False,
                    "evidence_refs": ["f-authored_utterance"],
                    "unknowns": ["Local demand unknown"],
                },
                "unknowns": ["Local demand unknown"],
                "fact_updates": [],
                "roadmap": _full_roadmap("en"),
            },
        ]
    )
    client = _make_unit_client(
        gw,
        fake_auth=_FakeAuthorityVerifier(),
        fake_budget=InMemoryPlannerAttemptBudget(),
    )
    _, headers = _auth_headers()
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": None,
                "action": {"kind": "start", "text": "I sell in Kurnool. I do not know my capital yet."},
            },
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        assert "work_place" not in gw.calls[0]["already_known_fact_fields"]
        assert "available_capital" not in gw.calls[0]["already_known_fact_fields"]

        r2 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": t1["case_ref"],
                "action": {"kind": "answer", "question_id": "q-work-place", "text": "I cannot do tailoring. Hours not decided yet."},
            },
        )
        assert r2.status_code == 200, r2.text
        t2 = r2.json()
        assert "skills" not in gw.calls[1]["already_known_fact_fields"]
        assert "available_time" not in gw.calls[1]["already_known_fact_fields"]

        r3 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": t2["case_ref"],
                "action": {"kind": "answer", "question_id": "q-skills", "text": "I am checking options."},
            },
        )
        assert r3.status_code == 200, r3.text
        t3 = r3.json()

        r4 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": t3["case_ref"],
                "action": {"kind": "consider", "hypothesis_id": "opt-noisy-title"},
            },
        )
        assert r4.status_code == 200, r4.text
        sent4 = gw.calls[3]
        assert "skills" not in sent4["already_known_fact_fields"]
        assert "work_place" not in sent4["already_known_fact_fields"]
        assert "available_capital" not in sent4["already_known_fact_fields"]
        assert "financing_requested" not in sent4["already_known_fact_fields"]
        assert sent4["founder_context_summary"]["cash_constraints"]["refusal_detected_no_loan"] is False
    finally:
        await client.aclose()


@pytest.mark.asyncio
async def test_held_out_withdrawal_and_financing_reversal_override_verbatim_history() -> None:
    gw = _FakePlannerGateway(
        [
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "Let us check your details.",
                "interaction_kind": "question",
                "question": {"id": "q-1", "text": "Do you have a fixed space yet?", "target_field": "premises"},
                "unknowns": ["Space unknown"],
                "fact_updates": [],
            },
            {
                "entry_mode": "challenge_idea",
                "business_category": "retail_vending",
                "stage": "discover",
                "reply": "Confirm your current budget before planning spend.",
                "interaction_kind": "question",
                "question": {"id": "q-2", "text": "How much starting cash do you have now?", "target_field": "available_capital"},
                "unknowns": ["Capital withdrawn"],
                "fact_updates": [],
            },
        ]
    )
    client = _make_unit_client(
        gw,
        fake_auth=_FakeAuthorityVerifier(),
        fake_budget=InMemoryPlannerAttemptBudget(),
    )
    _, headers = _auth_headers()
    try:
        r1 = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": "en",
                "case_ref": None,
                "action": {"kind": "start", "text": "Kirana shop with Rs 2000 opening cash. loan vaddu."},
            },
        )
        assert r1.status_code == 200, r1.text
        t1 = r1.json()
        cid = t1["case_ref"]["case_id"]
        assert "available_capital" in gw.calls[0]["already_known_fact_fields"]
        assert gw.calls[0]["founder_context_summary"]["cash_constraints"]["refusal_detected_no_loan"] is True

        # Withdraw available_capital & explicitly set financing_requested=True via /edit
        r_edit = await client.post(
            f"/v1/cofounder/planner/cases/{cid}/edit",
            headers=headers,
            json={
                "expected_revision": t1["case_ref"]["revision"],
                "expected_snapshot_id": t1["case_ref"]["snapshot_id"],
                "expected_as_of": t1["case_ref"]["as_of"],
                "locale": "en",
                "confirm_financing_requested": True,
                "updates": [
                    {"field": "available_capital", "action": "withdraw", "reason": "Spent on family emergency"},
                ],
            },
        )
        assert r_edit.status_code == 200, r_edit.text
        ed = r_edit.json()
        assert ed["latest_turn"]["interaction"]["kind"] == "task"

        # Verify directly with service helper on current state: withdrawn capital and reversed loan refusal
        st = planner_session_store.get(
            next(iter(planner_session_store._items))[0],
            cid,
            session_id=next(iter(planner_session_store._items.values())).session_id,
            permission_epoch=1,
        )
        assert st is not None
        from app.services.cofounder.planner.service import (
            _collect_known_fact_fields,
            _detect_no_loan_refusal,
        )

        assert "available_capital" not in _collect_known_fact_fields(st)
        assert _detect_no_loan_refusal(st) is False
    finally:
        await client.aclose()


@pytest.mark.parametrize(
    ("locale", "title", "reason", "cash_constrained"),
    [
        # Classic bypass reported in review: unguarded spend in clause 1, "before buying" in clause 2
        ("en", "Buy stock; verify prices before buying supplies", "Move quickly.", False),
        ("en", "Verify prices before buying supplies, then buy stock", "Check supplier rate.", False),
        ("en", "Buy initial stock", "Check demand before buying stock.", True),
        ("en", "Buy initial stock", "Check demand before buying stock.", False),
        ("hi", "सामान खरीदें; खरीद से पहले भाव जाँचें", "आज शुरू करें।", True),
        ("te", "సరుకు కొనండి; కొనే ముందు ధర అడగండి", "ఈరోజు మొదలుపెట్టండి.", True),
    ],
)
def test_clause_scoped_spend_guard_blocks_contradictory_and_unguarded_actions(
    locale: str,
    title: str,
    reason: str,
    cash_constrained: bool,
) -> None:
    reply = (
        "पहले जाँच करें।" if locale == "hi" else ("ముందుగా తనిఖీ చేయండి." if locale == "te" else "Review the next step.")
    )
    unk = (
        "स्थानीय माँग अभी जाँची नहीं गई है।"
        if locale == "hi"
        else ("స్థానిక డిమాండ్ ఇంకా నిర్ధారించలేదు" if locale == "te" else "Local demand unknown")
    )
    turn, rm, errs = _validate(
        {
            "stage": "establish",
            "reply": reply,
            "interaction_kind": "task",
            "task": {
                "id": f"t-contra-{uuid4().hex[:6]}",
                "title": title,
                "reason": reason,
                "status": "ready_to_review",
                "requires_upfront_spend": False,
                "evidence_refs": ["unk-local-market"],
                "unknowns": [unk],
            },
            "unknowns": [unk],
            "roadmap": _full_roadmap(locale),
        },
        locale=locale,
        chosen_hypothesis_id="opt-1",
        zero_capital_mode=cash_constrained,
        spendable_cash_unknown=cash_constrained,
    )
    assert errs == []
    assert turn.interaction.task.status == "blocked"
    # Roadmap next_practical_action MUST stay synchronized as blocked
    next_phase = next(p for p in rm.phases if p.phase_key == "next_practical_action")
    assert next_phase.status == "blocked"


@pytest.mark.parametrize(
    ("locale", "title", "reason"),
    [
        ("en", "Verify prices before you buy stock", "Ask two local shops before spending."),
        ("en", "Talk to buyers before buying stock", "No spend needed today."),
        ("hi", "खरीद से पहले भाव जाँचें", "आज बिना खर्च बात करें।"),
        ("te", "కొనే ముందు ధర అడగండి", "ఖర్చు లేకుండా వివరాలు తెలుసుకోండి."),
    ],
)
def test_clause_scoped_spend_guard_allows_genuine_nospend_checks(
    locale: str,
    title: str,
    reason: str,
) -> None:
    reply = (
        "पहले जानकारी लें।" if locale == "hi" else ("ముందుగా వివరాలు సేకరించండి." if locale == "te" else "Check before spending.")
    )
    unk = (
        "स्थानीय भाव अभी जाँचे नहीं गए हैं।"
        if locale == "hi"
        else ("స్థానిక ధరలు ఇంకా నిర్ధారించలేదు" if locale == "te" else "Local prices unknown")
    )
    turn, _rm, errs = _validate(
        {
            "stage": "establish",
            "reply": reply,
            "interaction_kind": "task",
            "task": {
                "id": f"t-safe-{uuid4().hex[:6]}",
                "title": title,
                "reason": reason,
                "status": "ready_to_review",
                "requires_upfront_spend": False,
                "evidence_refs": ["unk-local-market"],
                "unknowns": [unk],
            },
            "unknowns": [unk],
            "roadmap": _full_roadmap(locale),
        },
        locale=locale,
        chosen_hypothesis_id="opt-1",
        zero_capital_mode=True,
        spendable_cash_unknown=True,
    )
    assert errs == []
    assert turn.interaction.task.status == "ready_to_review"


@pytest.mark.parametrize(
    ("locale", "text", "expected_no_loan", "must_not_know"),
    [
        (
            "te",
            "naku cooking raadu, kani papad packing chestanu; Vijayawada lo ammutanu, work place inka fix kaledu; loan vaddu",
            True,
            {"skills", "work_place", "available_capital", "available_time"},
        ),
        (
            "hi",
            "pehle socha tha dukaan rent par lunga, ab rent nahi lena; paise kitne hain abhi tay nahi hai; karz nahi chahiye",
            True,
            {"skills", "work_place", "premises", "available_capital", "available_time"},
        ),
        (
            "hi",
            "मुझे सिलाई नहीं आती, अभी पूँजी पक्की नहीं है, लोन नहीं चाहिए।",
            True,
            {"skills", "available_capital", "available_time"},
        ),
        (
            "te",
            "నాకు కుట్టు రాదు, పెట్టుబడి ఇంకా తెలియదు, రుణం వద్దు.",
            True,
            {"skills", "available_capital", "available_time"},
        ),
    ],
)
def test_held_out_en_te_hi_romanized_corrections_and_refusals(
    locale: str,
    text: str,
    expected_no_loan: bool,
    must_not_know: set[str],
) -> None:
    from app.services.cofounder.planner.service import (
        _collect_known_fact_fields,
        _detect_no_loan_refusal,
    )

    st = _state(
        locale=locale,
        statements=[_stmt("authored_utterance", text, provenance="founder_verbatim")],
    )
    st.append_history("founder", text)
    known = _collect_known_fact_fields(st)
    assert known.isdisjoint(must_not_know), f"Unexpected inferred facts {known & must_not_know} for {text!r}"
    assert _detect_no_loan_refusal(st) is expected_no_loan


def test_incomplete_commitments_block_upfront_spend_via_grounding_and_validator() -> None:
    st = _state(
        statements=[
            _stmt("available_capital", "₹2500", paise_value=250000),
            _stmt("cash_pool", "business_only"),
        ]
    )
    pkt = build_grounding_packet(st, as_of=DAY)
    assert pkt.spendable_cash_unknown is True
    assert pkt.available_business_cash_paise is None

    turn, rm, errs = _validate(
        {
            "stage": "establish",
            "reply": "Review the proposed step.",
            "interaction_kind": "task",
            "task": {
                "id": "task-rent-shop",
                "title": "Pay shop advance deposit",
                "reason": "Lock in the storefront now.",
                "status": "ready_to_review",
                "requires_upfront_spend": False,
                "evidence_refs": ["unk-local-market"],
                "unknowns": ["Remaining commitments unconfirmed"],
            },
            "unknowns": ["Remaining commitments unconfirmed"],
            "roadmap": _full_roadmap("en"),
        },
        chosen_hypothesis_id="opt-1",
        zero_capital_mode=pkt.zero_capital_mode,
        has_cash_shortfall=pkt.has_cash_shortfall,
        spendable_cash_unknown=pkt.spendable_cash_unknown,
    )
    assert errs == []
    assert turn.interaction.task.status == "blocked"
    assert next(p for p in rm.phases if p.phase_key == "next_practical_action").status == "blocked"


@pytest.mark.parametrize("text", [
    "Take out a bank loan.",
    "You should also take out a bank loan.",
    "You could now take out a bank loan.",
    "You must just take out a bank loan.",
    "1) Take out a bank loan.", "(2) Please take out a bank loan.",
    "Options:\n3. You should also take out a bank loan.",
    "Options:\n- Take out a bank loan.",
    "Take no loan for rent; 2) Take out a bank loan for stock.",
    "Do not, under any circumstances, take out a bank loan for rent; but take out a loan for stock.",
    "Avoid unnecessary rent; under any circumstances, take out a bank loan.",
    "It is wrong to say do not, under any circumstances, take out a bank loan.",
    "No loan for premises; instead take out a small bank loan for inventory.",
    "If funds are short, take out a loan for stock.",
    "You should take out a new bank loan.", "We recommend that you take out a bank loan.",
    "For stock, you need to take out a small bank loan.",
    "Do not take out the bank loan for rent. Take out a loan for stock.",
    "बैंक से ऋण लीजिए।", "आप बैंक से लोन ले लीजिये।", "पैसे कम हैं तो कर्ज़ लीजिएगा।",
    "loan le lijiye", "Stock ke liye bank se loan lijiye.", "Karz leejiye.",
    "Loan mat lijiye, lekin stock ke liye loan le lijiye.",
    "No loan? Take a loan from your bank today",
    "No loan; finance it with a bank loan",
    "No loan for rent, but take a bank loan for stock",
    "Do not take a bank loan for rent. Apply for a bank loan for stock.",
    "Seek a bank loan.",
    "Consider a bank loan.",
    "Get a bank loan.",
    "Secure a bank loan.",
    "Avail a bank loan.",
    "No loan for rent, but take a small bank loan for stock",
    "No loan for rent, but secure a bank business loan for stock",
    "Get the bank loan.",
    "Take a bank-loan.",
    "Consider any bank loan.",
    "Apply for a new bank loan.",
    "Get your bank loan.",
    "Apply for a small bank‑loan.",
    "Finance this with a small bank loan.",
    "Do not take a bank-loan for rent. Get the bank loan for stock.",
    "Avoid borrowing now but secure a business loan next week",
    "Do not take a loan. Apply for credit.",
    "लोन नहीं चाहिए। बैंक लोन ले लें।",
    "రుణం వద్దు. లోన్ తీసుకోండి.",
    "loan vaddu, loan teesukondi",
    "लोन लेना आवश्यक नहीं है, फिर भी ले लें।",
    "लोन लेना सही नहीं है ऐसा मत सोचिए।",
    "Loan lena zaroori nahi hai, phir bhi le lo.",
    "लोन लेना जरूरी नहीं है, ऐसा सोचना गलत होगा।",
    "लोन के लिए आवेदन न करें ऐसा मत सोचिए।",
    "बैंक लोन लेना जरूरी नहीं है ऐसा न समझें।",
    "लोन लेना आवश्यक नहीं है। ऐसा मत सोचिए।",
    "Loan lena zaroori nahi hai. Aisa mat sochiye.",
    "लोन लेना आवश्यक नहीं है फिर भी ले लें।",
])
def test_contradictory_loan_push_is_not_exempted(text: str) -> None:
    from app.services.cofounder.planner.validator import _pushes_unrequested_loan
    assert _pushes_unrequested_loan(text)


@pytest.mark.parametrize("text", [
    "Do not take out a bank loan.", "There is no need to take out a loan.",
    "Do not, under any circumstances, take out a bank loan.",
    "You should not (under any circumstances) take out a bank loan.",
    "1) Do not, under any circumstances, take out a bank loan.",
    "Please do not, under any circumstances, take out a bank loan.",
    "If you should also take out a bank loan, what changes?",
    "Read the description of option 1) take out a bank loan.",
    "(1) If you take out a bank loan, what changes?",
    "1) Take out the bank loan agreement.",
    "If you take out a bank loan, what changes?", "Did you take out a bank loan last year?",
    "Some founders take out a loan.", "Whether to take out a bank loan is undecided.",
    "If you can take out a loan, what does it cost?", "I don't think you should take out a loan.",
    "Did you save or take out a bank loan last year?", "Take out the bank loan agreement.",
    "Take out a bank statement, not a loan.", "Take out a bank loaner device.",
    "बैंक से ऋण मत लीजिए।", "लोन नहीं लीजिए।", "बैंक से ऋण की जानकारी लीजिए।",
    "loan mat lijiye", "bank se loan nahi lijiye", "loan ki jaankari le lijiye",
    "Do not take a loan", "Never seek a business loan",
    "Do not take a bank loan", "Never seek a bank loan",
    "Avoid applying for a loan", "No need to apply for a bank loan",
    "A bank loan is not needed",
    "Do not take a small bank loan", "Never secure a bank business loan",
    "Do not get the bank loan", "No need to take a bank-loan",
    "Do not consider any bank loan", "Do not apply for a small bank‑loan",
    "Do not apply for a new bank loan", "Never get your bank loan",
    "Do not finance this with a small bank loan",
    "लोन मत लें", "రుణం తీసుకోవద్దు", "loan mat lo", "loan teesukovaddu",
    "अभी छोटा लोन लेना आवश्यक नहीं है।",
    "आपने लोन नहीं मांगा है, इसलिए अभी लोन के लिए आवेदन न करें।",
    "मुद्रा लोन के लिए अभी आवेदन मत करें।",
    "बिना कमाई जाँचे बैंक लोन के लिए अभी विचार न करें।",
    "Loan lena zaroori nahi hai.",
    "Loan lena zaroori nahi hai",
    "लोन के लिए आवेदन न करें",

])
def test_direct_negated_loan_advice_is_not_positive(text: str) -> None:
    from app.services.cofounder.planner.validator import _pushes_unrequested_loan
    assert not _pushes_unrequested_loan(text)


@pytest.mark.parametrize("text", [
    "Will milk cost ₹30?", "I need an item that costs Rs 400",
    "అద్దె ₹400 అవుతుందా?", "क्या किराया ₹400 होगा?",
    "I know someone who works 4 hours",
    "I can work 4 hours daily. I no longer have any time.",
    "I had Rs 2000. I spent it on repairs.",
    "I have Rs 2000 opening cash. I spent it on repairs.",
])
def test_question_price_third_party_and_stale_cash_not_known(text: str) -> None:
    from app.services.cofounder.planner.service import _collect_known_fact_fields
    st = _state(statements=[_stmt("authored_utterance", text, provenance="founder_verbatim")])
    assert _collect_known_fact_fields(st).isdisjoint({"available_capital", "available_time"})


@pytest.mark.parametrize("text", [
    "I do not want a loan", "లొన్ కాదు, రుణం వద్దు", "लोन नहीं चाहिए", "loan vaddu",
    "I don’t want a loan", "I do not want any loan", "I don’t want to borrow",
    "నాకు అప్పు తీసుకోవడం ఇష్టం లేదు", "मुझे कर्ज लेना नहीं है",
])
def test_new_refusal_vetoes_prior_explicit_approval(text: str) -> None:
    from app.services.cofounder.planner.financing_authority import (
        effective_financing_authority,
        record_current_refusal,
        set_financing_authority,
    )
    st = _state(category="retail_vending")
    set_financing_authority(st, revision=2, requested=True, refused=False)
    record_current_refusal(st, text=text, revision=3)
    assert effective_financing_authority(st) == (False, True)
    assert "financing_requested" in __import__(
        "app.services.cofounder.planner.service", fromlist=["_collect_known_fact_fields"]
    )._collect_known_fact_fields(st)
    set_financing_authority(st, revision=4, requested=True, refused=False)
    assert effective_financing_authority(st) == (True, False)


def _exact_schedule(opening: int, outflow: int) -> ConfirmedDatedCashSchedule:
    return ConfirmedDatedCashSchedule(
        schedule_revision=1, confirmed_at_case_revision=2,
        confirmed_as_of=DAY.isoformat(), start_date=DAY.isoformat(),
        opening_cash_paise=opening, events=[
            PlannerDatedCashEventInput(event_date=DAY.isoformat(), label="Stock", kind="outflow",
                                        amount_paise=outflow),
        ],
    )


def test_dated_schedule_does_not_increase_household_reserve_ceiling() -> None:
    st = _state(statements=[
        _stmt("available_capital", "₹1000", paise_value=100000),
        _stmt("cash_pool", "includes_household"),
        _stmt("household_reserve", "₹900", paise_value=90000),
    ], schedule=_exact_schedule(500000, 10000))
    pkt = build_grounding_packet(st, as_of=DAY)
    assert pkt.available_business_cash_paise is None
    assert pkt.spendable_cash_unknown is True
    dated = next(x for x in pkt.checked_calculations if x.engine_source == "dated_cash")
    assert dated.available_business_cash_paise is None
    assert "remaining_commitments" in dated.missing_facts


def test_exact_dated_exhaustion_blocks_spending_without_zero_opening() -> None:
    st = _state(schedule=_exact_schedule(10000, 10000))
    pkt = build_grounding_packet(st, as_of=DAY)
    assert pkt.available_business_cash_paise == 0
    assert not pkt.zero_capital_mode and not pkt.has_cash_shortfall and not pkt.spendable_cash_unknown
    turn, _rm, errs = _validate({
        "stage": "establish", "reply": "Review the proposed step.",
        "interaction_kind": "task", "task": {
            "id": "task-rent-shop", "title": "Pay shop advance deposit",
            "reason": "Lock in the storefront now.", "status": "ready_to_review",
            "requires_upfront_spend": False, "evidence_refs": ["unk-local-market"],
            "unknowns": ["Price unconfirmed"],
        }, "unknowns": ["Price unconfirmed"], "roadmap": _full_roadmap("en"),
    }, chosen_hypothesis_id="opt-1", available_business_cash_paise=pkt.available_business_cash_paise)
    assert errs == []
    assert turn.interaction.task.status == "blocked"
    assert any("₹0" in u for u in turn.interaction.task.unknowns)

@pytest.mark.parametrize("text", ["Can we discuss a bank loan?", "loan chahiye", "రుణం ఎలా వస్తుంది?"])
def test_new_ambiguous_financing_topic_requires_explicit_reconfirmation(text: str) -> None:
    from app.services.cofounder.planner.financing_authority import (
        effective_financing_authority,
        record_current_refusal,
        set_financing_authority,
    )
    st = _state()
    set_financing_authority(st, revision=2, requested=True, refused=False)
    record_current_refusal(st, text="I sell vegetables", revision=3)
    assert effective_financing_authority(st) == (True, False)
    record_current_refusal(st, text=text, revision=4)
    assert effective_financing_authority(st) == (False, False)
    set_financing_authority(st, revision=5, requested=True, refused=False)
    assert effective_financing_authority(st) == (True, False)
