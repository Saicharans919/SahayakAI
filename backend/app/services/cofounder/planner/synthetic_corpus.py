"""Server-owned scenario-bound allowlist of permitted synthetic developer-only planner inputs.

When `FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA=false`, live outbound model requests are
allowed ONLY in development/test and ONLY when the COMPLETE current case context matches
ONE single approved synthetic scenario end-to-end — including exact locale, utterances,
confirmed edit fields/values/paise amounts, business category/entry mode/financing flag,
and exact dated-cash schedule dates, amounts, ordering, and inflow authority.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import date, timedelta
from typing import TYPE_CHECKING, Literal

if TYPE_CHECKING:
    from app.services.cofounder.planner.store import PlannerCaseState


def normalize_synthetic_text(text: str) -> str:
    """Normalize NFC and collapse whitespace for exact allowlist comparison."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text or "")).strip()


@dataclass(frozen=True, slots=True)
class ApprovedSyntheticEdit:
    field: str
    value: str
    paise_value: int | None
    is_unknown: bool
    withdrawn: bool = False


@dataclass(frozen=True, slots=True)
class ApprovedSyntheticDatedCashEvent:
    day_offset: int
    label: str
    kind: Literal["inflow", "outflow", "reserve_hold"]
    amount_paise: int
    sequence: int = 0
    inflow_authority: Literal["confirmed", "expected"] | None = None


@dataclass(frozen=True, slots=True)
class ApprovedSyntheticDatedCashSchedule:
    opening_cash_paise: int
    outflows_before_inflows: bool
    events: tuple[ApprovedSyntheticDatedCashEvent, ...]


@dataclass(frozen=True, slots=True)
class ApprovedSyntheticScenario:
    scenario_id: str
    locale: Literal["en", "te", "hi"]
    start_utterance: str
    allowed_followups: frozenset[str]
    allowed_categories: frozenset[str]
    allowed_entry_modes: frozenset[str]
    allowed_financing_requested: frozenset[bool]
    allowed_confirmed_edits: tuple[ApprovedSyntheticEdit, ...]
    allowed_dated_cash_schedules: tuple[ApprovedSyntheticDatedCashSchedule, ...]

    @property
    def all_utterances(self) -> frozenset[str]:
        return frozenset({self.start_utterance, *self.allowed_followups})


_EN_OPTIONS_NUDGE = normalize_synthetic_text(
    "Based on what I shared so far, please show me two distinct plausible business models and mark missing items as unknown."
)
_TE_OPTIONS_NUDGE = normalize_synthetic_text(
    "ఇప్పటి వివరాలతో నాకు రెండు స్పష్టమైన వ్యాపార మోడల్స్ చూపించండి. మిగిలినవి తెలియదుగా ఉంచండి."
)
_HI_OPTIONS_NUDGE = normalize_synthetic_text(
    "अभी तक की जानकारी के आधार पर दो अलग कारोबार मॉडल बताइए। बाकी जानकारी को अज्ञात रखें।"
)

APPROVED_SYNTHETIC_SCENARIOS: tuple[ApprovedSyntheticScenario, ...] = (
    ApprovedSyntheticScenario(
        scenario_id="tailor_te_roman",
        locale="te",
        start_utterance=normalize_synthetic_text(
            "naku blouse stitching and alterations vachu, kurnool lo home nundi start cheyali. 3 hours time undi."
        ),
        allowed_followups=frozenset(
            {
                normalize_synthetic_text(
                    "Correction: naa daggara friend machine borrow cheskunna ani anukunna, kani ippudu aa machine return ichanu. Naa daggara machine ledu. Capital Rs 2500 business kosam maatrame undi, loan vaddu."
                ),
                normalize_synthetic_text(
                    "Nearby families adigaru kani confirmed orders levu. Local prices teliyadu."
                ),
                _TE_OPTIONS_NUDGE,
            }
        ),
        allowed_categories=frozenset({"custom", "tailoring"}),
        allowed_entry_modes=frozenset({"discover_skill", "challenge_idea"}),
        allowed_financing_requested=frozenset({False}),
        allowed_confirmed_edits=(
            ApprovedSyntheticEdit(
                field="available_capital",
                value=normalize_synthetic_text("₹2500 business only"),
                paise_value=250000,
                is_unknown=False,
            ),
            ApprovedSyntheticEdit(
                field="cash_pool",
                value="business_only",
                paise_value=None,
                is_unknown=False,
            ),
            ApprovedSyntheticEdit(
                field="resources_equipment",
                value=normalize_synthetic_text("Returned machine"),
                paise_value=None,
                is_unknown=True,
                withdrawn=True,
            ),
            ApprovedSyntheticEdit(
                field="resources_equipment",
                value=normalize_synthetic_text("Withdrawn by founder"),
                paise_value=None,
                is_unknown=True,
                withdrawn=True,
            ),
        ),
        allowed_dated_cash_schedules=(),
    ),
    ApprovedSyntheticScenario(
        scenario_id="kirana_hi_hinglish",
        locale="hi",
        start_utterance=normalize_synthetic_text(
            "mujhe chhota kirana shop kholna hai, rented space abhi confirm nahi hai. Opening cash Rs 2000 hai."
        ),
        allowed_followups=frozenset(
            {
                normalize_synthetic_text(
                    "Day 1 ko Rs 1800 stock dena hai, Day 2 ko Rs 700 bill dena hai, aur Day 4 ko Rs 900 mil sakta hai. Loan nahi chahiye."
                ),
                normalize_synthetic_text(
                    "Main din mein 6 ghante de sakta hoon, wholesale price abhi confirm nahi hai."
                ),
                _HI_OPTIONS_NUDGE,
            }
        ),
        allowed_categories=frozenset({"custom", "retail_vending"}),
        allowed_entry_modes=frozenset({"discover_skill", "challenge_idea"}),
        allowed_financing_requested=frozenset({False}),
        allowed_confirmed_edits=(
            ApprovedSyntheticEdit(
                field="available_capital",
                value=normalize_synthetic_text("₹2000 business only"),
                paise_value=200000,
                is_unknown=False,
            ),
            ApprovedSyntheticEdit(
                field="cash_pool",
                value="business_only",
                paise_value=None,
                is_unknown=False,
            ),
        ),
        allowed_dated_cash_schedules=(
            ApprovedSyntheticDatedCashSchedule(
                opening_cash_paise=200000,
                outflows_before_inflows=True,
                events=(
                    ApprovedSyntheticDatedCashEvent(1, "Stock purchase", "outflow", 180000, 0, None),
                    ApprovedSyntheticDatedCashEvent(2, "Due bill", "outflow", 70000, 0, None),
                    ApprovedSyntheticDatedCashEvent(4, "Later receipt", "inflow", 90000, 0, "expected"),
                ),
            ),
        ),
    ),
    ApprovedSyntheticScenario(
        scenario_id="dairy_en_operating",
        locale="en",
        start_utterance=normalize_synthetic_text(
            "I already run a small dairy resale route in Warangal with Rs 600 opening cash and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 collection is expected on day 4."
        ),
        allowed_followups=frozenset(
            {
                normalize_synthetic_text(
                    "I deliver to nearby households for 4 hours daily. Spoilage rate and exact ward jurisdiction are unknown. I do not want a loan."
                ),
                _EN_OPTIONS_NUDGE,
            }
        ),
        allowed_categories=frozenset({"custom", "food"}),
        allowed_entry_modes=frozenset({"discover_skill", "existing_operator"}),
        allowed_financing_requested=frozenset({False}),
        allowed_confirmed_edits=(
            ApprovedSyntheticEdit(
                field="available_capital",
                value=normalize_synthetic_text("₹600 business only"),
                paise_value=60000,
                is_unknown=False,
            ),
            ApprovedSyntheticEdit(
                field="cash_pool",
                value="business_only",
                paise_value=None,
                is_unknown=False,
            ),
        ),
        allowed_dated_cash_schedules=(
            ApprovedSyntheticDatedCashSchedule(
                opening_cash_paise=60000,
                outflows_before_inflows=True,
                events=(
                    ApprovedSyntheticDatedCashEvent(1, "Day 1 milk purchase", "outflow", 30000, 0, None),
                    ApprovedSyntheticDatedCashEvent(2, "Day 2 milk purchase", "outflow", 30000, 0, None),
                    ApprovedSyntheticDatedCashEvent(3, "Day 3 milk purchase", "outflow", 30000, 0, None),
                    ApprovedSyntheticDatedCashEvent(4, "Conditional collection", "inflow", 90000, 0, "expected"),
                ),
            ),
        ),
    ),
    ApprovedSyntheticScenario(
        scenario_id="zero_capital_hi",
        locale="hi",
        start_utterance=normalize_synthetic_text(
            "mere paas bilkul Rs 0 capital hai aur koi business idea nahi hai. Mujhe home cleaning aur elderly errand help aata hai, din mein 3 ghante time hai."
        ),
        allowed_followups=frozenset(
            {
                normalize_synthetic_text("No loan please. Local demand and pricing unknown hain."),
                _HI_OPTIONS_NUDGE,
            }
        ),
        allowed_categories=frozenset({"custom"}),
        allowed_entry_modes=frozenset({"discover_skill"}),
        allowed_financing_requested=frozenset({False}),
        allowed_confirmed_edits=(
            ApprovedSyntheticEdit(
                field="available_capital",
                value=normalize_synthetic_text("₹0"),
                paise_value=0,
                is_unknown=False,
            ),
        ),
        allowed_dated_cash_schedules=(),
    ),
)

APPROVED_SYNTHETIC_SCENARIOS_BY_ID: dict[str, ApprovedSyntheticScenario] = {
    s.scenario_id: s for s in APPROVED_SYNTHETIC_SCENARIOS
}

PERMITTED_SYNTHETIC_DEV_INPUTS: frozenset[str] = frozenset(
    utterance
    for scenario in APPROVED_SYNTHETIC_SCENARIOS
    for utterance in scenario.all_utterances
)

_SERVER_HISTORY_PREFIXES = ("Selected business model option: ", "Reviewed task: ")


def is_permitted_synthetic_input(text: str) -> bool:
    """Return True strictly when utterance matches a server-allowlisted synthetic dev input."""
    return normalize_synthetic_text(text) in PERMITTED_SYNTHETIC_DEV_INPUTS


def resolve_approved_synthetic_scenario(
    *,
    locale: str,
    start_text: str,
) -> ApprovedSyntheticScenario | None:
    """Resolve the single approved synthetic scenario bound to exact `(locale, start_text)`."""
    norm = normalize_synthetic_text(start_text)
    for scenario in APPROVED_SYNTHETIC_SCENARIOS:
        if scenario.locale == locale and scenario.start_utterance == norm:
            return scenario
    return None


def _matches_approved_edit(
    stmt_field: str,
    stmt_value: str,
    stmt_paise: int | None,
    stmt_is_unknown: bool,
    stmt_status: str,
    allowed: tuple[ApprovedSyntheticEdit, ...],
) -> bool:
    norm_val = normalize_synthetic_text(stmt_value)
    for tmpl in allowed:
        if (
            stmt_field == tmpl.field
            and norm_val == tmpl.value
            and stmt_paise == tmpl.paise_value
            and stmt_is_unknown is tmpl.is_unknown
        ):
            if tmpl.withdrawn:
                return stmt_status == "withdrawn"
            return stmt_status in ("current", "superseded")
    return False


def _matches_approved_schedule(
    state_as_of: str,
    schedule: object,
    allowed_schedules: tuple[ApprovedSyntheticDatedCashSchedule, ...],
) -> bool:
    if not allowed_schedules:
        return False
    start_date_str = getattr(schedule, "start_date", None)
    confirmed_as_of = getattr(schedule, "confirmed_as_of", None)
    if start_date_str != state_as_of or confirmed_as_of != state_as_of:
        return False
    try:
        start_d = date.fromisoformat(start_date_str)
    except (TypeError, ValueError):
        return False
    opening_cash_paise = getattr(schedule, "opening_cash_paise", None)
    outflows_before_inflows = getattr(schedule, "outflows_before_inflows", None)
    events = getattr(schedule, "events", ())
    for tmpl in allowed_schedules:
        if (
            opening_cash_paise != tmpl.opening_cash_paise
            or outflows_before_inflows is not tmpl.outflows_before_inflows
            or len(events) != len(tmpl.events)
        ):
            continue
        all_match = True
        for ev, t_ev in zip(events, tmpl.events, strict=True):
            expected_date = (start_d + timedelta(days=t_ev.day_offset)).isoformat()
            if (
                ev.event_date != expected_date
                or normalize_synthetic_text(ev.label) != normalize_synthetic_text(t_ev.label)
                or ev.kind != t_ev.kind
                or ev.amount_paise != t_ev.amount_paise
                or ev.sequence != t_ev.sequence
                or ev.inflow_authority != t_ev.inflow_authority
            ):
                all_match = False
                break
        if all_match:
            return True
    return False


def validate_synthetic_case_context(
    *,
    state: PlannerCaseState,
    action_text: str | None = None,
    is_start: bool = False,
) -> bool:
    """Verify the COMPLETE current case context matches ONE approved synthetic scenario.

    Binds authorization to:
    - sticky `state.synthetic_approved` taint flag & `state.synthetic_scenario_id`
    - exact scenario `locale`, `business_category`, `entry_mode`, and `financing_requested`
    - active `action_text` (start utterance on `is_start`, else scenario-specific follow-up)
    - every `founder_statements` entry (exact verbatim utterance OR exact approved edit tuple)
    - exact `confirmed_dated_cash_schedule` (dates, labels, kinds, amounts, sequence, inflow_authority)
    - every `"founder"` turn in `conversation_history`
    """
    if not state.synthetic_approved or not state.synthetic_scenario_id:
        return False
    scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID.get(state.synthetic_scenario_id)
    if scenario is None:
        return False
    if (
        state.locale != scenario.locale
        or state.business_category not in scenario.allowed_categories
        or state.entry_mode not in scenario.allowed_entry_modes
        or state.financing_requested not in scenario.allowed_financing_requested
    ):
        return False
    if action_text is not None:
        norm_action = normalize_synthetic_text(action_text)
        if is_start:
            if norm_action != scenario.start_utterance:
                return False
        elif norm_action not in scenario.allowed_followups:
            return False
    for stmt in state.founder_statements:
        if stmt.provenance == "founder_verbatim":
            if (
                stmt.field != "authored_utterance"
                or normalize_synthetic_text(stmt.value) not in scenario.all_utterances
                or stmt.paise_value is not None
                or stmt.is_unknown is not False
            ):
                return False
        else:
            if not _matches_approved_edit(
                stmt.field,
                stmt.value,
                stmt.paise_value,
                stmt.is_unknown,
                stmt.status,
                scenario.allowed_confirmed_edits,
            ):
                return False
    if state.confirmed_dated_cash_schedule is None:
        if state.dated_cash_opening_paise is not None or state.dated_cash_events:
            return False
    else:
        if not _matches_approved_schedule(
            state.as_of,
            state.confirmed_dated_cash_schedule,
            scenario.allowed_dated_cash_schedules,
        ):
            return False
    for turn in state.conversation_history:
        if turn.get("role") == "founder":
            txt = normalize_synthetic_text(str(turn.get("text") or ""))
            if txt not in scenario.all_utterances and not any(
                str(turn.get("text") or "").startswith(prefix) for prefix in _SERVER_HISTORY_PREFIXES
            ):
                return False
    return True
