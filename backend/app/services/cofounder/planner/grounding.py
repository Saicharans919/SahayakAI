"""Deterministic grounding packet built from existing evidence, policy, location, and finance engines."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Literal

from app.schemas.decision_receipt import (
    CashCeilingInputDTO,
    DatedCashEventInputDTO,
    DatedCashScheduleInputDTO,
    DecisionFactItem,
    DecisionReceiptBuildRequest,
    DecisionReceiptV1,
    ScenarioEstimateRequest,
)
from app.schemas.founder_planner import (
    CheckedCalculationSummary,
    CheckedDatedCashProjection,
    CheckedDatedCashStep,
    PlannerEvidence,
    PlannerLocale,
    VerifiedEvidenceRecord,
    is_valid_token,
)
from app.services.cofounder.planner.financing_authority import effective_financing_authority
from app.services.cofounder.planner.store import PlannerCaseState
from app.services.decision.receipt_builder import build_deterministic_decision_receipt
from app.services.finance.blueprint_cash import cash_ceiling
from app.services.finance.dated_cash import DatedCashEvent, project_dated_cash_schedule
from app.services.knowledge.retrieval import EvidenceQuery, retrieve_evidence
from app.services.location.pincode_router import _resolve_catchment_boundary, extract_pincode
from app.services.policy.evaluator import evaluate_policy_rule, get_rules_for_category
from app.services.policy.loader import load_policy_corpus

_FOOD_CATEGORY_WORD_RE = re.compile(
    r"(?:"
    r"\b(?:food|dairy|milk|tiffin|catering|bakery|chai|tea|idli|dosa|snacks?|"
    r"pickle|pachadi|papad|namkeen|samosa|khana|nashta|doodh|paneer)\b|"
    r"పాలు|టిఫిన్|ఆహారం|వంట|టీ|పచ్చడి|"
    r"दूध|खाना|टिफिन|नाश्ता|चाय|मिठाई"
    r")",
    re.IGNORECASE,
)
_CATCHMENT_PIN_HINTS: tuple[tuple[tuple[str, ...], str], ...] = (
    (
        (
            "hyderabad",
            "musheerabad",
            "ghmc",
            "secunderabad",
            "rangareddy",
            "medchal",
            "malkajgiri",
            "హైదరాబాద్",
            "సికింద్రాబాద్",
            "हैदराबाद",
        ),
        "500020",
    ),
    (
        (
            "warangal",
            "hanumakonda",
            "hanamkonda",
            "kazipet",
            "వరంగల్",
            "హనుమకొండ",
            "కాజీపేట",
            "हनुमकोंडा",
            "वारंगल",
        ),
        "506001",
    ),
    (("vijayawada", "bezawada", "vmc", "ntr district", "విజయవాడ", "विजयवाड़ा"), "520001"),
    (("markapuram", "prakasam", "మార్కాపురం", "ప్రకాశం", "मरकापुरम"), "523316"),
    (("kurnool", "karnool", "కర్నూలు", "कुरनूल"), "518001"),
)
_PRIORITY_FOUNDER_FIELDS = frozenset(
    {
        "skills",
        "resources_equipment",
        "available_capital",
        "cash_pool",
        "work_place",
        "sell_place",
        "potential_customers",
        "constraint",
        "business_idea",
        "authored_utterance",
    }
)


@dataclass
class GroundingPacket:
    evidence_catalog: list[PlannerEvidence]
    verified_evidence: list[VerifiedEvidenceRecord]
    checked_calculations: list[CheckedCalculationSummary]
    decision_receipt: DecisionReceiptV1
    receipt_request: DecisionReceiptBuildRequest
    scenario_request: ScenarioEstimateRequest | None
    policy_facts: dict[str, Any]
    catchment_warnings: list[str]
    zero_capital_mode: bool
    has_cash_shortfall: bool
    available_business_cash_paise: int | None
    spendable_cash_unknown: bool = False
    policy_lead_details: list[dict[str, Any]] | None = None

    def to_prompt_dict(self) -> dict[str, Any]:
        details_by_id = {
            str(item.get("id")): item
            for item in (self.policy_lead_details or [])
            if isinstance(item, dict) and item.get("id")
        }
        return {
            "evidence_catalog": [e.model_dump(mode="json") for e in self.evidence_catalog],
            "policy_rule_leads": [
                {
                    "id": v.id,
                    "source_ref": v.source_ref,
                    "provenance_status": v.provenance_status,
                    "title": v.title,
                    "summary": v.summary,
                    "missing_facts": details_by_id.get(v.id, {}).get("missing_facts", []),
                    "guardrail": details_by_id.get(v.id, {}).get("guardrail", ""),
                }
                for v in self.verified_evidence
                if v.source_kind == "policy_rule_lead"
            ],
            "reviewed_guidance": [
                {
                    "id": v.id,
                    "source_ref": v.source_ref,
                    "checked_on": v.checked_on,
                    "title": v.title,
                    "summary": v.summary,
                    "scope_note": v.scope_note,
                }
                for v in self.verified_evidence
                if v.source_kind == "reviewed_guidance"
            ],
            "catchment_warnings": list(self.catchment_warnings),
            "checked_calculations": [c.model_dump(mode="json") for c in self.checked_calculations],
            "zero_capital_mode": self.zero_capital_mode,
            "has_cash_shortfall": self.has_cash_shortfall,
            "spendable_cash_unknown": self.spendable_cash_unknown,
            "available_business_cash_paise": self.available_business_cash_paise,
        }


def _slug_id(prefix: str, raw: str, idx: int) -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]+", "-", raw).strip("-._")
    tok = f"{prefix}-{clean}" if clean else f"{prefix}-{idx}"
    return tok[:90] if is_valid_token(tok[:90]) else f"{prefix}-{idx}"


def _short(text: str, max_len: int) -> str:
    clean = re.sub(r"[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]", " ", str(text or ""))
    clean = re.sub(r"\s+", " ", clean).strip()
    if len(clean) <= max_len:
        return clean
    return clean[: max_len - 1].rstrip() + "…"


def _detect_sector(category: str, text_blob: str) -> str:
    cat = (category or "").strip().lower()
    if cat == "food":
        return "food"
    if cat in {"tailoring", "retail_vending", "care_repair", "tuition", "crafts"}:
        return "nonfood"
    if _FOOD_CATEGORY_WORD_RE.search(text_blob or ""):
        return "food"
    return "unknown"


def _detect_catchment_warnings(text_blob: str, locale: PlannerLocale) -> list[str]:
    warnings: list[str] = []
    seen_codes: set[str] = set()
    pin = extract_pincode(text_blob)
    candidate_pins: list[str] = []
    if pin:
        candidate_pins.append(pin)
    low = text_blob.lower()
    for keywords, ref_pin in _CATCHMENT_PIN_HINTS:
        if any(k in low for k in keywords) and ref_pin not in candidate_pins:
            candidate_pins.append(ref_pin)
    for c_pin in candidate_pins[:3]:
        req, note, code = _resolve_catchment_boundary(c_pin, locale)
        if req and code and code not in seen_codes and note:
            seen_codes.add(code)
            warnings.append(_short(note, 220))
    return warnings


def _parse_explicit_cash_pool(
    pool_stmt: Any | None,
) -> Literal["business_only", "includes_household"] | None:
    """Strictly separate cash-source classification from monetary amounts.

    Only exact founder-confirmed `'business_only'` or `'includes_household'` values
    with no attached `paise_value` are accepted. Never infer or default from free text.
    """
    if pool_stmt is None or getattr(pool_stmt, "is_unknown", True):
        return None
    if getattr(pool_stmt, "paise_value", None) is not None:
        return None
    norm = str(getattr(pool_stmt, "value", "") or "").strip().lower()
    if norm == "business_only":
        return "business_only"
    if norm == "includes_household":
        return "includes_household"
    return None


def _build_evidence_label(field: str, value: str, is_unknown: bool) -> str:
    pretty = field.replace("_", " ")
    if is_unknown:
        return _short(f"Unknown: {pretty}", 180)
    return _short(f"{pretty}: {value}", 180)


def build_grounding_packet(
    state: PlannerCaseState,
    *,
    as_of: date | None = None,
) -> GroundingPacket:
    """Assemble deterministic evidence, policy triage, catchment warnings, and cash checks."""
    eval_date = as_of or date.fromisoformat(state.as_of)
    # Financing authority is server metadata, not a free-form fact or model
    # extraction. Keep its statements in the case audit, not the evidence catalog.
    cur = {key: stmt for key, stmt in state.current_statement_map().items() if key != "financing_requested"}
    locale = state.locale
    financing_permitted, financing_refused = effective_financing_authority(state)

    text_blob = " ".join(s.value for s in cur.values() if not s.is_unknown)
    sector = _detect_sector(state.business_category, text_blob)

    evidence_catalog: list[PlannerEvidence] = []
    verified_records: list[VerifiedEvidenceRecord] = []
    checked_calcs: list[CheckedCalculationSummary] = []
    decision_facts: list[DecisionFactItem] = []

    # 1. Founder-reported statements (strictly verbatim utterances or founder-confirmed edits)
    # Never promote `state.proposed_fact_extractions` into evidence or calculations!
    confirmed_cur = {
        k: s
        for k, s in cur.items()
        if s.provenance == "founder_confirmed_edit"
    }
    for idx, stmt in enumerate(cur.values(), start=1):
        ev_id = _slug_id("f", stmt.field, idx)
        if any(e.id == ev_id for e in evidence_catalog):
            ev_id = f"f-{idx}"
        if stmt.is_unknown:
            evidence_catalog.append(
                PlannerEvidence(
                    id=ev_id,
                    status="unknown",
                    label=_build_evidence_label(stmt.field, stmt.value, True),
                    source_ref=None,
                    checked_on=None,
                )
            )
        else:
            evidence_catalog.append(
                PlannerEvidence(
                    id=ev_id,
                    status="founder_reported",
                    label=_build_evidence_label(stmt.field, stmt.value, False),
                    source_ref=None,
                    checked_on=None,
                )
            )
            if stmt.provenance == "founder_confirmed_edit":
                decision_facts.append(
                    DecisionFactItem(
                        key=stmt.field,
                        label=stmt.field.replace("_", " ").title(),
                        value=_short(stmt.value, 220),
                        source="founder_stated",
                    )
                )

    # 2. Deterministic finance & dated cash checks (strictly from founder-confirmed edits!)
    cap_stmt = confirmed_cur.get("available_capital")
    reserve_stmt = confirmed_cur.get("household_reserve")
    pool_stmt = confirmed_cur.get("cash_pool")
    avail_cash_paise: int | None = None
    zero_capital_mode = False
    has_cash_shortfall = False
    cash_pool_or_reserve_unresolved = False
    cash_commitments_incomplete = False
    dated_cash_lowest_paise: int | None = None
    cash_ceiling_dto: CashCeilingInputDTO | None = None
    dated_cash_dto: DatedCashScheduleInputDTO | None = None

    if cap_stmt is not None and not cap_stmt.is_unknown and cap_stmt.paise_value is not None:
        total_paise = int(cap_stmt.paise_value)
        if total_paise == 0:
            zero_capital_mode = True
            avail_cash_paise = 0
            cash_ceiling_dto = CashCeilingInputDTO(
                pool="business_only",
                total_paise=0,
                reserve_paise=0,
                commitments_paise=0,
                commitments_complete=True,
            )
            checked_calcs.append(
                CheckedCalculationSummary(
                    engine_source="blueprint_cash",
                    available_business_cash_paise=0,
                    zero_capital_mode=True,
                    has_cash_shortfall=False,
                    missing_facts=[],
                    notes=["Explicit ₹0 business capital stated; upfront paid purchases are blocked."],
                )
            )
        else:
            pool_val = _parse_explicit_cash_pool(pool_stmt)
            reserve_paise = (
                int(reserve_stmt.paise_value)
                if reserve_stmt and not reserve_stmt.is_unknown and reserve_stmt.paise_value is not None
                else (0 if pool_val == "business_only" else None)
            )
            cash_ceiling_dto = CashCeilingInputDTO(
                pool=pool_val,
                total_paise=total_paise,
                reserve_paise=reserve_paise,
                commitments_complete=False,
            )
            ceil = cash_ceiling(
                pool=pool_val,
                total_paise=total_paise,
                reserve_paise=reserve_paise,
                commitments_complete=False,
            )
            avail_cash_paise = ceil.available_paise
            calc_zero_capital = ceil.available_paise == 0
            notes: list[str] = []
            if ceil.available_paise is None:
                cash_pool_or_reserve_unresolved = True
            elif ceil.available_paise > 0 and ceil.missing_facts:
                cash_commitments_incomplete = True
            if calc_zero_capital:
                zero_capital_mode = True
                notes.append(
                    "Confirmed household reserve leaves ₹0 spendable business cash; "
                    "upfront paid purchases are blocked."
                )
            if (ceil.obligations_shortfall_paise or 0) > 0:
                has_cash_shortfall = True
            if pool_val is None:
                notes.append(
                    "Cash-source classification (business_only vs includes_household) is not yet confirmed; "
                    "no spendable ceiling computed."
                )
            elif pool_val == "includes_household" and reserve_paise is None:
                notes.append(
                    "Household reserve is not yet confirmed; no spendable business cash ceiling computed."
                )
            elif ceil.missing_facts:
                notes.append(
                    "Upper-bound cash ceiling only; remaining commitments are not yet confirmed, "
                    "so spendable business cash remains unresolved."
                )
            checked_calcs.append(
                CheckedCalculationSummary(
                    engine_source="blueprint_cash",
                    available_business_cash_paise=ceil.available_paise,
                    zero_capital_mode=calc_zero_capital,
                    has_cash_shortfall=bool((ceil.obligations_shortfall_paise or 0) > 0),
                    first_shortfall_paise=(
                        ceil.obligations_shortfall_paise
                        if (ceil.obligations_shortfall_paise or 0) > 0
                        else None
                    ),
                    missing_facts=list(ceil.missing_facts),
                    notes=notes,
                )
            )

    if state.confirmed_dated_cash_schedule is not None:
        sched_in = state.confirmed_dated_cash_schedule
        start_d = date.fromisoformat(sched_in.start_date)
        confirmed_events: list[DatedCashEvent] = []
        dto_events: list[DatedCashEventInputDTO] = []
        expected_inflows: list[tuple[int, Any]] = []
        all_indexed_events: list[tuple[int, int, str, int, DatedCashEvent, str | None]] = []

        def _kind_priority(kind: str) -> int:
            if sched_in.outflows_before_inflows:
                return 0 if kind in ("reserve_hold", "outflow") else 1
            return 0 if kind == "inflow" else 1

        for idx, ev in enumerate(sched_in.events):
            day_i = (date.fromisoformat(ev.event_date) - start_d).days
            seq = ev.sequence if ev.sequence else idx
            dc_ev = DatedCashEvent(
                day_index=day_i,
                label=ev.label,
                kind=ev.kind,
                amount_paise=ev.amount_paise,
                sequence=seq,
            )
            all_indexed_events.append((day_i, _kind_priority(ev.kind), ev.kind, seq, dc_ev, ev.inflow_authority))
            if ev.kind == "inflow" and ev.inflow_authority == "expected":
                expected_inflows.append((idx, ev))
                continue
            confirmed_events.append(dc_ev)
            dto_events.append(
                DatedCashEventInputDTO(
                    day_index=day_i,
                    label=ev.label,
                    kind=ev.kind,
                    amount_paise=ev.amount_paise,
                    sequence=seq,
                )
            )

        sched = project_dated_cash_schedule(
            opening_cash_paise=sched_in.opening_cash_paise,
            events=confirmed_events,
            outflows_before_inflows=sched_in.outflows_before_inflows,
        )
        dated_cash_dto = DatedCashScheduleInputDTO(
            opening_cash_paise=sched_in.opening_cash_paise,
            events=dto_events,
            outflows_before_inflows=sched_in.outflows_before_inflows,
        )
        dated_cash_lowest_paise = sched.lowest_balance_paise
        if sched.opening_cash_paise == 0:
            zero_capital_mode = True
        if sched.has_shortfall:
            has_cash_shortfall = True
        first_short_date = (
            (start_d + timedelta(days=sched.first_shortfall_day)).isoformat()
            if sched.first_shortfall_day is not None
            else None
        )
        lowest_date = (
            (start_d + timedelta(days=sched.lowest_balance_day)).isoformat()
            if sched.lowest_balance_day is not None
            else None
        )
        notes_d = []
        if sched.has_shortfall:
            notes_d.append(
                f"First shortfall of ₹{sched.first_shortfall_paise / 100:.2f} on {first_short_date} "
                f"(day {sched.first_shortfall_day}, {sched.first_shortfall_event_label}). "
                "Later receipts cannot cover earlier outflows."
            )
        else:
            notes_d.append(
                f"Lowest projected confirmed cash balance: ₹{sched.lowest_balance_paise / 100:.2f} on {lowest_date or sched_in.start_date}."
            )
        daily_steps = [
            CheckedDatedCashStep(
                day_index=step.day_index,
                event_date=(start_d + timedelta(days=step.day_index)).isoformat(),
                label=step.label,
                kind=step.kind,
                delta_paise=step.delta_paise,
                balance_after_paise=step.balance_after_paise,
                is_shortfall=step.is_shortfall,
                inflow_authority=("confirmed" if step.kind == "inflow" else None),
                counted_in_confirmed_balance=True,
            )
            for step in sched.steps
        ]

        expected_count = len(expected_inflows)
        expected_paise = sum(ev.amount_paise for _, ev in expected_inflows)
        projected_memo: CheckedDatedCashProjection | None = None
        if expected_inflows:
            notes_d.append(
                f"Excluded {expected_count} expected/unconfirmed inflow(s) totaling ₹{expected_paise / 100:.2f} "
                "from the authoritative cash balance; see projected_with_expected_inflows for memo view."
            )
            all_events = [entry[4] for entry in all_indexed_events]
            memo_sched = project_dated_cash_schedule(
                opening_cash_paise=sched_in.opening_cash_paise,
                events=all_events,
                outflows_before_inflows=sched_in.outflows_before_inflows,
            )
            # Match output steps 1:1 with originating events using the exact same sort key.
            ordered_meta = sorted(
                enumerate(all_indexed_events),
                key=lambda item: (item[1][0], item[1][1], item[1][3], item[0]),
            )
            memo_steps = [
                CheckedDatedCashStep(
                    day_index=step.day_index,
                    event_date=(start_d + timedelta(days=step.day_index)).isoformat(),
                    label=step.label,
                    kind=step.kind,
                    delta_paise=step.delta_paise,
                    balance_after_paise=step.balance_after_paise,
                    is_shortfall=step.is_shortfall,
                    inflow_authority=meta[1][5],
                    counted_in_confirmed_balance=(meta[1][5] != "expected"),
                )
                for step, meta in zip(memo_sched.steps, ordered_meta, strict=True)
            ]
            memo_first_date = (
                (start_d + timedelta(days=memo_sched.first_shortfall_day)).isoformat()
                if memo_sched.first_shortfall_day is not None
                else None
            )
            memo_lowest_date = (
                (start_d + timedelta(days=memo_sched.lowest_balance_day)).isoformat()
                if memo_sched.lowest_balance_day is not None
                else None
            )
            projected_memo = CheckedDatedCashProjection(
                ending_balance_paise=memo_sched.ending_balance_paise,
                lowest_balance_paise=memo_sched.lowest_balance_paise,
                lowest_balance_day=memo_sched.lowest_balance_day,
                lowest_balance_date=memo_lowest_date,
                has_cash_shortfall=memo_sched.has_shortfall,
                first_shortfall_day=memo_sched.first_shortfall_day,
                first_shortfall_date=memo_first_date,
                first_shortfall_event_label=memo_sched.first_shortfall_event_label,
                first_shortfall_paise=memo_sched.first_shortfall_paise if memo_sched.has_shortfall else None,
                peak_shortfall_paise=memo_sched.peak_shortfall_paise if memo_sched.has_shortfall else None,
                minimum_extra_cash_needed_paise=memo_sched.minimum_extra_cash_needed_paise,
                daily_steps=memo_steps,
            )

        checked_calcs.append(
            CheckedCalculationSummary(
                engine_source="dated_cash",
                schedule_revision=sched_in.schedule_revision,
                confirmed_at_case_revision=sched_in.confirmed_at_case_revision,
                inflow_authority_policy="confirmed_only_authoritative",
                expected_inflows_excluded_count=expected_count,
                expected_inflows_excluded_paise=expected_paise,
                projected_with_expected_inflows=projected_memo,
                start_date=sched_in.start_date,
                opening_cash_paise=sched.opening_cash_paise,
                available_business_cash_paise=sched.opening_cash_paise,
                ending_balance_paise=sched.ending_balance_paise,
                lowest_balance_paise=sched.lowest_balance_paise,
                lowest_balance_day=sched.lowest_balance_day,
                lowest_balance_date=lowest_date,
                zero_capital_mode=sched.opening_cash_paise == 0,
                has_cash_shortfall=sched.has_shortfall,
                first_shortfall_day=sched.first_shortfall_day,
                first_shortfall_date=first_short_date,
                first_shortfall_event_label=sched.first_shortfall_event_label,
                first_shortfall_paise=sched.first_shortfall_paise if sched.has_shortfall else None,
                peak_shortfall_paise=sched.peak_shortfall_paise if sched.has_shortfall else None,
                minimum_extra_cash_needed_paise=sched.minimum_extra_cash_needed_paise,
                daily_steps=daily_steps,
                missing_facts=[],
                notes=notes_d,
            )
        )
    elif state.dated_cash_opening_paise is not None and state.dated_cash_events:
        dated_events = [
            DatedCashEvent(
                day_index=ev.day_index,
                label=ev.label,
                kind=ev.kind,
                amount_paise=ev.amount_paise,
                sequence=ev.sequence,
            )
            for ev in state.dated_cash_events
        ]
        sched = project_dated_cash_schedule(
            opening_cash_paise=state.dated_cash_opening_paise,
            events=dated_events,
            outflows_before_inflows=True,
        )
        dated_cash_dto = DatedCashScheduleInputDTO(
            opening_cash_paise=state.dated_cash_opening_paise,
            events=list(state.dated_cash_events),
            outflows_before_inflows=True,
        )
        dated_cash_lowest_paise = sched.lowest_balance_paise
        if sched.opening_cash_paise == 0:
            zero_capital_mode = True
        if sched.has_shortfall:
            has_cash_shortfall = True
        notes_d = []
        if sched.has_shortfall:
            notes_d.append(
                f"First shortfall of ₹{sched.first_shortfall_paise / 100:.2f} on day "
                f"{sched.first_shortfall_day} ({sched.first_shortfall_event_label}). "
                "Later conditional receipts cannot cover earlier outflows."
            )
        else:
            notes_d.append(
                f"Lowest projected cash balance: ₹{sched.lowest_balance_paise / 100:.2f}."
            )
        checked_calcs.append(
            CheckedCalculationSummary(
                engine_source="dated_cash",
                opening_cash_paise=sched.opening_cash_paise,
                available_business_cash_paise=state.dated_cash_opening_paise,
                ending_balance_paise=sched.ending_balance_paise,
                lowest_balance_paise=sched.lowest_balance_paise,
                lowest_balance_day=sched.lowest_balance_day,
                zero_capital_mode=state.dated_cash_opening_paise == 0,
                has_cash_shortfall=sched.has_shortfall,
                first_shortfall_day=sched.first_shortfall_day,
                first_shortfall_event_label=sched.first_shortfall_event_label,
                first_shortfall_paise=sched.first_shortfall_paise if sched.has_shortfall else None,
                peak_shortfall_paise=sched.peak_shortfall_paise if sched.has_shortfall else None,
                minimum_extra_cash_needed_paise=sched.minimum_extra_cash_needed_paise,
                daily_steps=[],
                missing_facts=[],
                notes=notes_d,
            )
        )

    # Independent ceilings can only narrow the headroom. A dated projection
    # neither replaces a reserve-bounded ceiling nor confirms unlisted obligations.
    cash_ceiling_bound = avail_cash_paise
    dated_bound = max(0, dated_cash_lowest_paise) if dated_cash_lowest_paise is not None else None
    bounds = [amount for amount in (cash_ceiling_bound, dated_bound) if amount is not None]
    headroom_bound = min(bounds) if bounds else None
    if cash_pool_or_reserve_unresolved:
        spendable_cash_unknown = True
        avail_cash_paise = None
    elif zero_capital_mode or has_cash_shortfall:
        spendable_cash_unknown = False
        avail_cash_paise = 0
    elif cash_commitments_incomplete:
        # A known positive limit is only an upper bound when commitments are
        # incomplete, even if a separate schedule contains listed cash events.
        spendable_cash_unknown = True
        avail_cash_paise = 0 if headroom_bound == 0 else None
    elif dated_bound is not None:
        spendable_cash_unknown = False
        avail_cash_paise = headroom_bound
    else:
        spendable_cash_unknown = True
        avail_cash_paise = None

    for calc in checked_calcs:
        if calc.engine_source == "dated_cash":
            # Keep original opening/lowest projections as their own fields,
            # but publish only the same reconciled available figure as the packet.
            calc.available_business_cash_paise = avail_cash_paise
            if cash_commitments_incomplete:
                calc.missing_facts.append("remaining_commitments")
                calc.notes.append("The dated schedule does not confirm remaining commitments.")
            if cash_ceiling_bound is not None and dated_bound is not None and dated_bound > cash_ceiling_bound:
                calc.notes.append("The dated balance cannot increase the separate confirmed cash ceiling.")
            if dated_bound == 0:
                calc.notes.append("No spendable headroom remains in the confirmed schedule; no upfront spend.")

    scenario_req: ScenarioEstimateRequest | None = None
    if cash_ceiling_dto is not None or dated_cash_dto is not None:
        scenario_req = ScenarioEstimateRequest(
            cash_ceiling=cash_ceiling_dto,
            dated_cash=dated_cash_dto,
        )

    # 3. Reviewed public guidance (`guidance_v1.json`) — ONLY exact admitted items become `reviewed_source`
    # Founder-reported free text is not a verified civil jurisdiction. Work
    # and selling locations are distinct; do not derive a district from either.
    # Until a verified structured jurisdiction is available, retrieve national
    # reviewed guidance only.

    topics: list[str] = ["registration", "business_support"]
    if sector == "food":
        topics.append("food_safety")
    if financing_permitted:
        topics.append("finance_preparation")

    for topic in topics:
        ev_res = retrieve_evidence(
            EvidenceQuery(
                topic=topic,  # type: ignore[arg-type]
                sector=sector,  # type: ignore[arg-type]
                language=locale,
                allow_english_fallback=False,
                limit=2,
            ),
            as_of=eval_date,
        )
        if ev_res.status != "found":
            continue
        for item in ev_res.items:
            ev_id = _slug_id("src", item.record_id, len(evidence_catalog) + 1)
            if any(e.id == ev_id for e in evidence_catalog):
                continue
            evidence_catalog.append(
                PlannerEvidence(
                    id=ev_id,
                    status="reviewed_source",
                    label=_short(f"{item.title} ({item.source_label})", 180),
                    source_ref=item.record_id,
                    checked_on=item.checked_on.isoformat(),
                )
            )
            verified_records.append(
                VerifiedEvidenceRecord(
                    id=ev_id,
                    source_kind="reviewed_guidance",
                    provenance_status="reviewed_source",
                    title=_short(item.title, 160),
                    summary=_short(item.guidance, 300),
                    source_ref=item.record_id,
                    source_url=item.source_url,
                    checked_on=item.checked_on.isoformat(),
                    scope_note=item.jurisdiction,
                )
            )

    # 4. Fail-closed policy rule triage — unverified seed rules stay `unverified_lead` / `stale_or_paused`
    policy_facts: dict[str, Any] = {"business_category": state.business_category}
    if "premises" in confirmed_cur and not confirmed_cur["premises"].is_unknown:
        low_prem = confirmed_cur["premises"].value.lower()
        if any(w in low_prem for w in ("shop", "storefront", "commercial", "rented", "దుకాణం", "दुकान")):
            policy_facts["has_physical_commercial_shop"] = True
        elif any(w in low_prem for w in ("home", "house", "ఇంటి", "घर")):
            policy_facts["has_physical_commercial_shop"] = False

    corpus = load_policy_corpus()
    cat_rules = get_rules_for_category(corpus.rules, state.business_category)
    policy_rule_codes: list[str] = []
    policy_lead_details: list[dict[str, Any]] = []
    text_blob_lower = text_blob.lower()
    for rule in cat_rules:
        if rule.rule_code == "DPDP_ACT_RULES_2025":
            continue
        if rule.rule_code == "FSSAI_REG_2026" and sector != "food":
            continue
        if (
            rule.rule_code in ("PMMY_MUDRA", "PM_SVANIDHI_2020", "DAY_NRLM_SHG_CREDIT")
            and not financing_permitted
        ):
            continue
        if (
            rule.rule_code == "PMEGP_KVIC_STATUS"
            and not financing_permitted
            and (
                financing_refused or state.financing_authority_revision is not None
                or ("pmegp" not in text_blob_lower and "kvic" not in text_blob_lower)
            )
        ):
            continue
        policy_rule_codes.append(rule.rule_code)
        ev = evaluate_policy_rule(
            rule,
            policy_facts,
            as_of=eval_date,
            business_category=state.business_category,
            require_verified_provenance=True,
        )
        p_id = _slug_id("pol", ev.rule_code.lower(), len(verified_records) + 1)
        prov_status = (
            "reviewed_source"
            if (ev.outcome == "applicable" and ev.provenance_verified)
            else ("stale_or_paused" if ev.outcome == "stale_or_paused" else "unverified_lead")
        )
        reason_loc = (
            ev.reason_te if locale == "te" else (ev.reason_hi if locale == "hi" else ev.reason_en)
        )
        guardrail_loc = (
            ev.guardrail_te
            if locale == "te"
            else (ev.guardrail_hi if locale == "hi" else ev.guardrail)
        )
        verified_records.append(
            VerifiedEvidenceRecord(
                id=p_id,
                source_kind="policy_rule_lead",
                provenance_status=prov_status,  # type: ignore[arg-type]
                title=_short(ev.scheme_name, 160),
                summary=_short(reason_loc, 300),
                source_ref=ev.rule_code,
                source_url=ev.source_url,
                checked_on=None,
                scope_note=(
                    "Source PDF hash/review pending verification; verify on official portal."
                    if not ev.provenance_verified
                    else ev.document_id
                ),
            )
        )
        policy_lead_details.append(
            {
                "id": p_id,
                "missing_facts": list(ev.missing_facts),
                "guardrail": _short(guardrail_loc, 220),
            }
        )

    # 5. Catchment / PIN boundary warnings (5 Blueprint-v3 catchments) & work vs sell place split
    catchment_warnings = _detect_catchment_warnings(text_blob, locale)
    for idx, note in enumerate(catchment_warnings, start=1):
        c_id = f"unk-catchment-{idx}"
        verified_records.append(
            VerifiedEvidenceRecord(
                id=c_id,
                source_kind="location_boundary",
                provenance_status="missing",
                title="Jurisdiction boundary check required",
                summary=note,
                source_ref=None,
                source_url=None,
                checked_on=None,
                scope_note="Do not substitute nearby district/mandal rules or prices.",
            )
        )
        if not any(e.id == c_id for e in evidence_catalog):
            evidence_catalog.append(
                PlannerEvidence(
                    id=c_id,
                    status="unknown",
                    label=_short(note, 180),
                    source_ref=None,
                    checked_on=None,
                )
            )

    work_stmt = cur.get("work_place")
    sell_stmt = cur.get("sell_place")
    if (
        work_stmt is not None
        and sell_stmt is not None
        and not work_stmt.is_unknown
        and not sell_stmt.is_unknown
    ):
        norm_work = re.sub(r"\s+", " ", work_stmt.value).strip().casefold()
        norm_sell = re.sub(r"\s+", " ", sell_stmt.value).strip().casefold()
        if norm_work and norm_sell and norm_work != norm_sell:
            split_note = (
                "పని చేసే స్థలం మరియు అమ్మే స్థలం వేర్వేరుగా ఉన్నాయి; ఒక చోటి నియమాలు లేదా ధరలు మరో చోటికి వర్తిస్తాయని ఊహించకండి."
                if locale == "te"
                else (
                    "काम की जगह और बिक्री की जगह अलग-अलग हैं; एक जगह के नियम या भाव दूसरी जगह पर लागू न मानें।"
                    if locale == "hi"
                    else "Work location and selling location differ; do not assume one jurisdiction's rules or prices apply to the other."
                )
            )
            split_id = "unk-work-sell-split"
            catchment_warnings.append(_short(split_note, 220))
            verified_records.append(
                VerifiedEvidenceRecord(
                    id=split_id,
                    source_kind="location_boundary",
                    provenance_status="missing",
                    title="Separate work and selling jurisdictions",
                    summary=_short(split_note, 300),
                    source_ref=None,
                    source_url=None,
                    checked_on=None,
                    scope_note="Verify rules and local prices independently for work_place and sell_place.",
                )
            )
            if not any(e.id == split_id for e in evidence_catalog):
                evidence_catalog.append(
                    PlannerEvidence(
                        id=split_id,
                        status="unknown",
                        label=_short(split_note, 180),
                        source_ref=None,
                        checked_on=None,
                    )
                )

    # Guarantee at least one explicit unknown anchor if catalog has no unknowns yet
    if not any(e.status == "unknown" for e in evidence_catalog):
        unk_label = (
            "స్థానిక డిమాండ్, ధరలు, సరఫరాదారులు ఇంకా నిర్ధారించలేదు"
            if locale == "te"
            else (
                "स्थानीय माँग, भाव और आपूर्तिकर्ता अभी जाँचे नहीं गए हैं"
                if locale == "hi"
                else "Local demand, suppliers, and prices are not yet verified"
            )
        )
        evidence_catalog.append(
            PlannerEvidence(
                id="unk-local-market",
                status="unknown",
                label=unk_label,
                source_ref=None,
                checked_on=None,
            )
        )

    # Preserve up to 4 reviewed sources and up to 2 explicit unknowns inside the 12-item cap,
    # filling remaining slots with priority founder facts first.
    reviewed_items = sorted(
        (e for e in evidence_catalog if e.status == "reviewed_source"),
        key=lambda e: e.id,
    )[:4]
    unknown_items = sorted(
        (e for e in evidence_catalog if e.status == "unknown"),
        key=lambda e: (0 if e.id in {"unk-work-sell-split", "unk-local-market"} else 1, e.id),
    )[:2]
    founder_slots = max(0, 12 - len(reviewed_items) - len(unknown_items))

    def _founder_priority(item: PlannerEvidence) -> tuple[int, str]:
        prefix = item.id.removeprefix("f-")
        is_prio = any(prefix == f or prefix.startswith(f + "-") for f in _PRIORITY_FOUNDER_FIELDS)
        return (0 if is_prio else 1, item.id)

    founder_items = sorted(
        (e for e in evidence_catalog if e.status == "founder_reported"),
        key=_founder_priority,
    )[:founder_slots]
    evidence_catalog = reviewed_items + founder_items + unknown_items

    # 6. Deterministic DecisionReceiptV1 (always unsaved here)
    receipt_req = DecisionReceiptBuildRequest(
        language_code=locale,
        entry_mode=state.entry_mode,
        business_category=state.business_category,
        case_revision=state.revision,
        authored_text=(
            cur["business_idea"].value[:2000]
            if "business_idea" in cur
            else (state.conversation_history[0]["text"] if state.conversation_history else None)
        ),
        confirmed_facts=decision_facts[:40],
        policy_facts=policy_facts,
        policy_rule_codes=policy_rule_codes[:20],
        include_category_rules=False,
        as_of=eval_date,
        written_quotes=[],
        scenario=scenario_req,
    )
    receipt_res = build_deterministic_decision_receipt(receipt_req)

    return GroundingPacket(
        evidence_catalog=evidence_catalog,
        verified_evidence=verified_records,
        checked_calculations=checked_calcs,
        decision_receipt=receipt_res.receipt,
        receipt_request=receipt_req,
        scenario_request=scenario_req,
        policy_facts=policy_facts,
        catchment_warnings=catchment_warnings,
        zero_capital_mode=zero_capital_mode,
        has_cash_shortfall=has_cash_shortfall,
        available_business_cash_paise=avail_cash_paise,
        spendable_cash_unknown=spendable_cash_unknown,
        policy_lead_details=policy_lead_details,
    )
