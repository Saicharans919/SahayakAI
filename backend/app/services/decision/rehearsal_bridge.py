"""Stateless typed no-write practice bridge for Blueprint v3 Gate 2 (OPS-01, ENTRY-03).

Zero DB writes, zero outbox, zero provider/network calls, zero LLM imports.
Unknown/child audiences remain strictly in isolated offline fictional learning.
"""

from decimal import Decimal

from app.schemas.decision_receipt import (
    DecisionCalculationLine,
    DecisionFactItem,
    DecisionMissingFact,
    DecisionReceiptV1,
    DecisionVerdict,
    ReceiptLanguage,
    RehearsalBridgeRequest,
    RehearsalBridgeResponse,
    RehearsalOutcome,
    RehearsalPracticeSummary,
    enforce_decision_receipt_invariants,
)


def _fmt_inr(paise: int) -> str:
    return f"₹{(Decimal(paise) / Decimal(100)).quantize(Decimal('0.01')):,.2f}"


def _loc(lang: ReceiptLanguage, te: str, hi: str, en: str) -> str:
    return te if lang == "te" else (hi if lang == "hi" else en)


def run_rehearsal_bridge(request: RehearsalBridgeRequest) -> RehearsalBridgeResponse:
    """Execute one stateless practice transition: offer -> capacity/cash -> handover -> next receipt."""
    lang = request.language_code

    # Unknown or child audiences NEVER reach the adult bridge
    if request.audience_mode in ("child", "unknown"):
        receipt = DecisionReceiptV1(
            verdict="hold",
            summary=_loc(
                lang,
                "ఇది పూర్తిగా కల్పిత ఆఫ్‌లైన్ అభ్యాస మోడ్ మాత్రమే. నిజమైన వ్యాపార వివరాలు లేదా చెల్లింపులు ఇక్కడ నమోదు కావు.",
                "यह केवल काल्पनिक ऑफ़लाइन अभ्यास मोड है। यहाँ कोई असली कारोबार या भुगतान विवरण दर्ज नहीं होता।",
                "Fictional offline learning mode only. Adult business offers, records, and external services are blocked.",
            ),
            cheapest_safe_next_step=_loc(
                lang,
                "కల్పిత ఉదాహరణతోనే అభ్యాసం కొనసాగించండి.",
                "काल्पनिक उदाहरण के साथ ही अभ्यास जारी रखें।",
                "Continue exploring using fictional learning examples only.",
            ),
            risks_and_constraints=[
                f"Audience mode '{request.audience_mode}' cannot access the adult rehearsal bridge."
            ],
            approval_required=True,
            language_code=lang,
        )
        return RehearsalBridgeResponse(
            saved=False,
            is_journal_record=False,
            fictional_learning_only=True,
            adult_bridge_blocked=True,
            outcome="pause",
            binding_constraint_code="audience_restricted",
            decline_banner=None,
            practice_summary=RehearsalPracticeSummary(
                handover_status="not_handed_over",
                payment_status="unknown",
            ),
            receipt=enforce_decision_receipt_invariants(receipt),
        )

    confirmed_facts: list[DecisionFactItem] = list(request.confirmed_facts)
    missing_facts: list[DecisionMissingFact] = []
    calculations: list[DecisionCalculationLine] = []
    risks: list[str] = []
    assumptions: list[str] = ["Practice rehearsal only — no order, sale, payment, or journal entry is saved."]
    binding_code: str | None = None

    gross_offer_paise: int | None = None
    if request.offered_price_paise is not None and request.units is not None:
        gross_offer_paise = request.offered_price_paise * request.units
        calculations.append(
            DecisionCalculationLine(
                label=f"Practice offer ({request.units} × {_fmt_inr(request.offered_price_paise)})",
                amount_paise=gross_offer_paise,
                display_value=_fmt_inr(gross_offer_paise),
                engine_source="blueprint_cash",
            )
        )
    else:
        missing_facts.append(
            DecisionMissingFact(
                key="offer_total",
                question="Confirm offer unit price and quantity if rehearsing a priced offer.",
                why_it_matters="Cannot infer order value from blank inputs.",
            )
        )

    # Capacity check
    capacity_exceeded = False
    if request.capacity_units is not None and request.units is not None:
        if request.units > request.capacity_units:
            capacity_exceeded = True
            binding_code = "capacity_exceeded"
            risks.append(
                f"Requested {request.units} units exceeds stated capacity of {request.capacity_units} units."
            )
        confirmed_facts.append(
            DecisionFactItem(
                key="capacity_units",
                label="Stated capacity",
                value=f"{request.capacity_units} units",
                source="founder_stated",
            )
        )
    elif request.capacity_units is None:
        missing_facts.append(
            DecisionMissingFact(
                key="capacity_units",
                question="How many units can you realistically deliver?",
                why_it_matters="Skipping capacity leaves delivery feasibility unchecked.",
            )
        )

    # Scenario spend vs confirmed business cash (skipping budget stays unknown, never ₹0)
    cash_gap_paise: int | None = None
    if request.scenario_spend_paise is not None:
        calculations.append(
            DecisionCalculationLine(
                label="Scenario spend",
                amount_paise=request.scenario_spend_paise,
                display_value=_fmt_inr(request.scenario_spend_paise),
                engine_source="blueprint_cash",
            )
        )
        if request.available_business_cash_paise is not None:
            calculations.append(
                DecisionCalculationLine(
                    label="Available business cash (practice)",
                    amount_paise=request.available_business_cash_paise,
                    display_value=_fmt_inr(request.available_business_cash_paise),
                    engine_source="blueprint_cash",
                )
            )
            if request.scenario_spend_paise > request.available_business_cash_paise:
                cash_gap_paise = request.scenario_spend_paise - request.available_business_cash_paise
                calculations.append(
                    DecisionCalculationLine(
                        label="Practice cash gap",
                        amount_paise=cash_gap_paise,
                        display_value=_fmt_inr(cash_gap_paise),
                        engine_source="blueprint_cash",
                    )
                )
                if binding_code is None:
                    binding_code = "cash_gap"
                risks.append(f"Scenario spend exceeds available business cash by {_fmt_inr(cash_gap_paise)}.")
        else:
            calculations.append(
                DecisionCalculationLine(
                    label="Practice cash gap",
                    amount_paise=None,
                    display_value="unknown (available cash not supplied)",
                    engine_source="blueprint_cash",
                )
            )
            missing_facts.append(
                DecisionMissingFact(
                    key="available_business_cash_paise",
                    question="Confirm available business-only cash (or keep this trial no-spend).",
                    why_it_matters="Unknown cash is never assumed to be zero or covered by debt.",
                )
            )
    else:
        calculations.append(
            DecisionCalculationLine(
                label="Scenario spend",
                amount_paise=None,
                display_value="unknown / not requested",
                engine_source="blueprint_cash",
            )
        )

    # Rehearsed handover payment classification
    cash_received_paise: int | None = None
    unpaid_receivable_paise: int | None = None
    if request.payment_status == "paid":
        cash_received_paise = gross_offer_paise
        unpaid_receivable_paise = 0 if gross_offer_paise is not None else None
    elif request.payment_status == "unpaid":
        cash_received_paise = 0 if gross_offer_paise is not None else None
        unpaid_receivable_paise = gross_offer_paise
    elif request.payment_status == "partial":
        if request.amount_received_paise is None:
            raise ValueError("amount_received_paise is required when payment_status is 'partial'.")
        if gross_offer_paise is not None and request.amount_received_paise > gross_offer_paise:
            raise ValueError("amount_received_paise cannot exceed gross offer total.")
        cash_received_paise = request.amount_received_paise
        unpaid_receivable_paise = (
            gross_offer_paise - request.amount_received_paise
            if gross_offer_paise is not None
            else None
        )
    else:
        missing_facts.append(
            DecisionMissingFact(
                key="payment_status",
                question="Confirm whether payment was paid, partial, unpaid, or still unknown.",
                why_it_matters="Handover without verified payment is not cash received.",
            )
        )

    if cash_received_paise is not None:
        calculations.append(
            DecisionCalculationLine(
                label="Rehearsed cash received",
                amount_paise=cash_received_paise,
                display_value=_fmt_inr(cash_received_paise),
                engine_source="blueprint_cash",
            )
        )
    if unpaid_receivable_paise is not None and unpaid_receivable_paise > 0:
        calculations.append(
            DecisionCalculationLine(
                label="Rehearsed unpaid receivable",
                amount_paise=unpaid_receivable_paise,
                display_value=_fmt_inr(unpaid_receivable_paise),
                engine_source="blueprint_cash",
            )
        )
        risks.append(f"Unpaid receivable of {_fmt_inr(unpaid_receivable_paise)} is not cash on hand.")

    # Outcome & verdict resolution (decline-now when capacity exceeded or founder picks not_yet)
    if capacity_exceeded:
        outcome: RehearsalOutcome = request.founder_choice or "not_yet"
        verdict: DecisionVerdict = "do_not_spend"
    elif cash_gap_paise is not None and cash_gap_paise > 0:
        outcome = request.founder_choice or "revise"
        verdict = "do_not_spend"
    elif request.founder_choice is not None:
        outcome = request.founder_choice
        verdict = (
            "go"
            if outcome in ("try", "keep_running") and not missing_facts
            else ("caution" if outcome in ("try", "keep_running") else "hold")
        )
    elif request.entry_mode == "existing_operator" and request.handover_status == "handed_over":
        outcome = "keep_running"
        verdict = "caution" if missing_facts else "go"
    else:
        outcome = "revise" if missing_facts else "try"
        verdict = "needs_more_facts" if missing_facts else "go"

    decline_banner: str | None = None
    if outcome == "not_yet" or capacity_exceeded or request.handover_status == "declined":
        decline_banner = _loc(
            lang,
            "ఈ ఆర్డర్‌ను ఇప్పుడే తిరస్కరించండి.",
            "इस ऑर्डर को अभी मना करें।",
            "Decline this order now.",
        )

    summary = _loc(
        lang,
        f"అభ్యాస ఫలితం: {outcome}. ఏమీ సేవ్ కాలేదు."
        + (f" {decline_banner}" if decline_banner else ""),
        f"अभ्यास परिणाम: {outcome}। कुछ भी सेव नहीं हुआ।"
        + (f" {decline_banner}" if decline_banner else ""),
        f"Rehearsal outcome: {outcome}. Nothing was written to your ledger."
        + (f" {decline_banner}" if decline_banner else ""),
    )
    next_step = _loc(
        lang,
        "పరిమితి దాటినట్లయితే తగ్గించండి లేదా ఖర్చు లేని పరీక్షతో కొనసాగండి.",
        "यदि क्षमता या नकदी कम है तो मात्रा घटाएं या बिना खर्च वाला परीक्षण करें।",
        "If capacity or cash falls short, resize or pause; otherwise verify actual cash collection before committing.",
    )
    receipt = enforce_decision_receipt_invariants(
        DecisionReceiptV1(
            verdict=verdict,
            summary=summary,
            confirmed_facts=confirmed_facts,
            missing_facts=missing_facts,
            assumptions_labeled_as_examples=assumptions,
            calculations=calculations,
            risks_and_constraints=risks,
            cheapest_safe_next_step=next_step,
            approval_required=True,
            language_code=lang,
        )
    )

    return RehearsalBridgeResponse(
        saved=False,
        is_journal_record=False,
        fictional_learning_only=False,
        adult_bridge_blocked=False,
        outcome=outcome,
        binding_constraint_code=binding_code,
        decline_banner=decline_banner,
        practice_summary=RehearsalPracticeSummary(
            gross_offer_paise=gross_offer_paise,
            scenario_spend_paise=request.scenario_spend_paise,
            cash_gap_paise=cash_gap_paise,
            cash_received_paise=cash_received_paise,
            unpaid_receivable_paise=unpaid_receivable_paise,
            capacity_exceeded=capacity_exceeded,
            handover_status=request.handover_status,
            payment_status=request.payment_status,
        ),
        receipt=receipt,
    )
