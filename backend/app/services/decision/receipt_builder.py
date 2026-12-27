"""Pure deterministic Decision Receipt v1 builder & withdrawal invalidator (REASON-01..04, EVID-04/05).

Zero LLM imports, zero DB writes, zero network calls.
All money math executes in integer paise via `blueprint_cash` and `dated_cash`.
All policy rules evaluate fail-closed via `policy/evaluator.py` (`require_verified_provenance=True`).
"""

from datetime import date
from decimal import Decimal

from app.schemas.decision_receipt import (
    BillPreviewResultDTO,
    CashCeilingResultDTO,
    DatedCashScheduleResultDTO,
    DatedCashStepDTO,
    DecisionCalculationLine,
    DecisionDependencyPin,
    DecisionEvidenceCitation,
    DecisionFactItem,
    DecisionMissingFact,
    DecisionReceiptBuildRequest,
    DecisionReceiptBuildResponse,
    DecisionReceiptV1,
    DecisionVerdict,
    DecisionWithdrawalCheckRequest,
    DecisionWithdrawalCheckResponse,
    MoqPurchaseResultDTO,
    ReceiptLanguage,
    ScenarioEstimateResponse,
    enforce_decision_receipt_invariants,
)
from app.services.finance.blueprint_cash import bill_preview, cash_ceiling, sales_summary
from app.services.finance.dated_cash import (
    DatedCashEvent,
    compute_moq_purchase_plan,
    project_dated_cash_schedule,
)
from app.services.policy.evaluator import evaluate_policy_rule, get_rules_for_category
from app.services.policy.loader import load_policy_corpus


def _fmt_inr_from_paise(paise: int) -> str:
    amount = (Decimal(paise) / Decimal(100)).quantize(Decimal("0.01"))
    return f"₹{amount:,.2f}"


def _loc(lang: ReceiptLanguage, te: str, hi: str, en: str) -> str:
    return te if lang == "te" else (hi if lang == "hi" else en)


def _localized_summary(
    lang: ReceiptLanguage,
    verdict: DecisionVerdict,
    *,
    shortfall_day: int | None = None,
    shortfall_paise: int | None = None,
    cash_gap_paise: int | None = None,
    has_invalidated_quote: bool = False,
) -> str:
    if has_invalidated_quote:
        return _loc(
            lang,
            "ఒకటి లేదా అంతకంటే ఎక్కువ కోటేషన్లు ఉపసంహరించబడినందున లేదా గడువు ముగిసినందున సంబంధిత ఖర్చు మరియు లోటు అంచనాలు తాత్కాలికంగా తెలియదుగా మార్చబడ్డాయి. మీ స్వతంత్ర నైపుణ్యాలు మరియు కస్టమర్ వివరాలు సురక్షితంగా ఉన్నాయి.",
            "एक या अधिक कोटेशन वापस ले लिए जाने या समाप्त हो जाने के कारण संबंधित लागत और कमी अब अज्ञात हैं। आपके स्वतंत्र कौशल और ग्राहक विवरण सुरक्षित रखे गए हैं।",
            "One or more quotes were withdrawn or expired, so dependent cost and gap lines are invalidated to unknown. Your independent skills and buyer notes are preserved.",
        )
    if verdict == "do_not_spend":
        detail = ""
        if shortfall_day is not None and shortfall_paise is not None:
            amt = _fmt_inr_from_paise(shortfall_paise)
            detail = _loc(
                lang,
                f" రోజు {shortfall_day}న {amt} నగదు లోటు వస్తుంది.",
                f" दिन {shortfall_day} पर {amt} की नकदी कमी है।",
                f" First cash shortfall of {amt} occurs on day {shortfall_day}.",
            )
        elif cash_gap_paise is not None and cash_gap_paise > 0:
            amt = _fmt_inr_from_paise(cash_gap_paise)
            detail = _loc(
                lang,
                f" అందుబాటులో ఉన్న నగదు కంటే {amt} ఎక్కువ అవసరం.",
                f" उपलब्ध नकदी से {amt} अधिक चाहिए।",
                f" Cash gap of {amt} exceeds confirmed available business cash.",
            )
        return _loc(
            lang,
            f"ఇప్పుడే డబ్బు ఖర్చు చేయవద్దు.{detail}",
            f"अभी पैसे खर्च न करें।{detail}",
            f"Do not spend yet.{detail}",
        )
    if verdict == "needs_more_facts":
        return _loc(
            lang,
            "పూర్తి నిర్ణయానికి ముందు కొన్ని ముఖ్యమైన వివరాలు ఇంకా నిర్ధారించాలి.",
            "अंतिम निर्णय से पहले कुछ ज़रूरी जानकारी की पुष्टि बाकी है।",
            "Additional facts must be confirmed before a spending commitment.",
        )
    if verdict == "caution":
        return _loc(
            lang,
            "జాగ్రత్తగా ముందుకెళ్లండి: ముందుగా అధికారిక వివరాలను నిర్ధారించుకుని చిన్న పరీక్షతో ప్రారంభించండి.",
            "सावधानी से आगे बढ़ें: पहले आधिकारिक जानकारी जाँचें और छोटे परीक्षण से शुरुआत करें।",
            "Proceed with caution: verify unverified sources and start with a reversible low-spend check.",
        )
    if verdict == "hold":
        return _loc(
            lang,
            "ఈ నిర్ణయాన్ని తాత్కాలికంగా నిలిపివేయండి మరియు ముందుగా పెండింగ్ తనిఖీలు పూర్తి చేయండి.",
            "इस निर्णय को अभी रोकें और पहले लंबित जाँच पूरी करें।",
            "Hold this decision until pending checks or scope changes are resolved.",
        )
    return _loc(
        lang,
        "నిర్ధారిత వివరాల ప్రకారం ఈ చిన్న దశతో సురక్షితంగా ప్రయత్నించవచ్చు.",
        "पुष्टि किए गए तथ्यों के आधार पर इस छोटे कदम से सुरक्षित रूप से शुरुआत की जा सकती है।",
        "Based on confirmed facts, this reversible step is ready to try.",
    )


def _localized_next_step(lang: ReceiptLanguage, verdict: DecisionVerdict, *, has_invalidated: bool) -> str:
    if has_invalidated:
        return _loc(
            lang,
            "కొత్త చెల్లుబాటు అయ్యే వ్రాతపూర్వక కోటేషన్ పొందండి; అప్పటి వరకు ఖర్చు లేని పరిశీలన మాత్రమే చేయండి.",
            "नया मान्य लिखित कोटेशन लें; तब तक बिना खर्च वाला छोटा परीक्षण करें।",
            "Request a fresh valid written quote; keep next actions no-spend until re-quoted.",
        )
    if verdict == "do_not_spend":
        return _loc(
            lang,
            "పరిమాణం తగ్గించండి, వాయిదా వేయండి, లేదా ఖర్చు లేని కస్టమర్ పరీక్షతో ప్రారంభించండి.",
            "मात्रा कम करें, थोड़ा रुकें, या बिना खर्च वाले ग्राहक परीक्षण से शुरू करें।",
            "Resize the lot, delay spend, or run a no-spend buyer confirmation test first.",
        )
    if verdict in ("needs_more_facts", "hold"):
        return _loc(
            lang,
            "పైన చూపిన లోపించిన వివరాలను ఒకసారి నిర్ధారించి మళ్లీ లెక్కించండి.",
            "ऊपर बताई गई बाकी जानकारी की पुष्टि करके फिर से जाँच करें।",
            "Confirm the missing items listed above and recompute the receipt.",
        )
    return _loc(
        lang,
        "చిన్న రివర్సిబుల్ ట్రయల్ చేసి అసలు నగదు వసూలును నమోదు చేయండి.",
        "एक छोटा सुरक्षित ट्रायल करें और असली नकद वसूली जाँचें।",
        "Run one small reversible trial and verify actual cash collected.",
    )


def build_deterministic_decision_receipt(
    request: DecisionReceiptBuildRequest,
    *,
    withdrawn_rule_codes: set[str] | None = None,
    scope_changed_fields: list[str] | None = None,
) -> DecisionReceiptBuildResponse:
    """Build a fail-closed DecisionReceiptV1 deterministically from confirmed inputs."""
    eval_date = request.as_of or date.today()
    withdrawn_rules = {c.strip() for c in (withdrawn_rule_codes or set()) if c.strip()}
    changed_scope = [f.strip() for f in (scope_changed_fields or []) if f.strip()]

    lang = request.language_code
    confirmed_facts: list[DecisionFactItem] = list(request.confirmed_facts)
    missing_facts: list[DecisionMissingFact] = []
    assumptions: list[str] = []
    calculations: list[DecisionCalculationLine] = []
    risks: list[str] = []
    citations: list[DecisionEvidenceCitation] = []
    quote_line_keys: dict[str, list[str]] = {}

    active_quote_ids: list[str] = []
    invalid_quote_ids: list[str] = []
    active_quote_total_paise = 0
    has_required_invalid_quote = False

    # 1. Written quotes: never sum expired/withdrawn quotes into trusted totals
    for q in request.written_quotes:
        is_expired = q.expires_on is not None and q.expires_on < eval_date
        is_invalid = q.status in ("expired", "withdrawn") or is_expired
        line_label = f"Quote: {q.label}"
        quote_line_keys[q.quote_id] = [line_label]
        if is_invalid:
            invalid_quote_ids.append(q.quote_id)
            reason_tag = "withdrawn" if q.status == "withdrawn" else "expired"
            calculations.append(
                DecisionCalculationLine(
                    label=line_label,
                    amount_paise=None,
                    display_value=f"unknown (quote {reason_tag})",
                    engine_source="blueprint_cash",
                )
            )
            if q.required:
                has_required_invalid_quote = True
                missing_facts.append(
                    DecisionMissingFact(
                        key=f"quote:{q.quote_id}",
                        question=f"Provide a valid replacement quote for '{q.label}'.",
                        why_it_matters=f"Previous quote was {reason_tag} and cannot support spend or gap math.",
                    )
                )
            risks.append(f"Quote '{q.label}' ({q.quote_id}) is {reason_tag}; excluded from totals.")
        else:
            active_quote_ids.append(q.quote_id)
            active_quote_total_paise += q.amount_paise
            calculations.append(
                DecisionCalculationLine(
                    label=line_label,
                    amount_paise=q.amount_paise,
                    display_value=_fmt_inr_from_paise(q.amount_paise),
                    engine_source="blueprint_cash",
                )
            )

    if active_quote_ids and not has_required_invalid_quote:
        calculations.append(
            DecisionCalculationLine(
                label="Active written quotes subtotal",
                amount_paise=active_quote_total_paise,
                display_value=_fmt_inr_from_paise(active_quote_total_paise),
                engine_source="blueprint_cash",
            )
        )
    elif has_required_invalid_quote:
        gap_label = "Quote-dependent total and cash gap"
        calculations.append(
            DecisionCalculationLine(
                label=gap_label,
                amount_paise=None,
                display_value="unknown (dependent quote invalidated)",
                engine_source="blueprint_cash",
            )
        )
        for qid in invalid_quote_ids:
            quote_line_keys.setdefault(qid, []).append(gap_label)

    # 2. Scope changes invalidate prior totals/quotes that assumed unchanged scope
    if changed_scope:
        risks.append(
            f"Scope fields changed ({', '.join(changed_scope)}); re-verify dependent quotes and rules."
        )
        missing_facts.append(
            DecisionMissingFact(
                key="scope_reverification",
                question=f"Re-confirm affected details after changing: {', '.join(changed_scope)}.",
                why_it_matters="Changed operating or selling scope may invalidate prior costs or rules.",
            )
        )

    # 3. Deterministic math via blueprint_cash & dated_cash
    scenario_result: ScenarioEstimateResponse | None = None
    verdict: DecisionVerdict = "go"
    shortfall_day: int | None = None
    shortfall_paise: int | None = None
    cash_gap_paise: int | None = None

    if request.scenario is not None:
        sc = request.scenario
        sc_missing: list[str] = []
        ceiling_obj = None
        ceiling_dto: CashCeilingResultDTO | None = None
        bill_dto: BillPreviewResultDTO | None = None
        sales_dto = None
        dated_dto: DatedCashScheduleResultDTO | None = None
        moq_dto: MoqPurchaseResultDTO | None = None

        if sc.cash_ceiling is not None:
            cc = sc.cash_ceiling
            ceiling_obj = cash_ceiling(
                pool=cc.pool,
                total_paise=cc.total_paise,
                reserve_paise=cc.reserve_paise,
                commitments_paise=cc.commitments_paise,
                already_deducted_paise=cc.already_deducted_paise,
                cap_paise=cc.cap_paise,
                commitments_complete=cc.commitments_complete,
            )
            sc_missing.extend(ceiling_obj.missing_facts)
            ceiling_dto = CashCeilingResultDTO(
                available_paise=ceiling_obj.available_paise,
                obligations_shortfall_paise=ceiling_obj.obligations_shortfall_paise,
                reserve_deducted_paise=ceiling_obj.reserve_deducted_paise,
                new_commitments_deducted_paise=ceiling_obj.new_commitments_deducted_paise,
                missing_facts=list(ceiling_obj.missing_facts),
                provisional=ceiling_obj.provisional,
            )
            calculations.append(
                DecisionCalculationLine(
                    label="Confirmed available business cash",
                    amount_paise=ceiling_obj.available_paise,
                    display_value=(
                        _fmt_inr_from_paise(ceiling_obj.available_paise)
                        if ceiling_obj.available_paise is not None
                        else "unknown"
                    ),
                    engine_source="blueprint_cash",
                )
            )
            for mf in ceiling_obj.missing_facts:
                missing_facts.append(
                    DecisionMissingFact(
                        key=mf,
                        question=f"Confirm '{mf}' to finalize spendable cash.",
                        why_it_matters="Cannot assume unconfirmed cash or commitments are zero.",
                    )
                )

        if sc.bill_preview is not None:
            if ceiling_obj is None:
                ceiling_obj = cash_ceiling(pool=None, total_paise=None)
                sc_missing.extend(ceiling_obj.missing_facts)
            bp = bill_preview(
                ceiling_obj,
                sc.bill_preview.bill_paise,
                kind=sc.bill_preview.kind,
                balance_is_before_paid_bill=sc.bill_preview.balance_is_before_paid_bill,
            )
            bill_dto = BillPreviewResultDTO(
                bill_paise=bp.bill_paise,
                available_before_bill_paise=bp.available_before_bill_paise,
                gap_paise=bp.gap_paise,
                status=bp.status,
                next_step=bp.next_step,
                provisional=bp.provisional,
            )
            if has_required_invalid_quote:
                calculations.append(
                    DecisionCalculationLine(
                        label="Bill cash gap",
                        amount_paise=None,
                        display_value="unknown (required quote invalidated)",
                        engine_source="blueprint_cash",
                    )
                )
            else:
                calculations.append(
                    DecisionCalculationLine(
                        label="Bill preview total",
                        amount_paise=bp.bill_paise,
                        display_value=_fmt_inr_from_paise(bp.bill_paise),
                        engine_source="blueprint_cash",
                    )
                )
                if bp.gap_paise is not None and bp.gap_paise > 0:
                    cash_gap_paise = bp.gap_paise
                    calculations.append(
                        DecisionCalculationLine(
                            label="Bill cash gap",
                            amount_paise=bp.gap_paise,
                            display_value=_fmt_inr_from_paise(bp.gap_paise),
                            engine_source="blueprint_cash",
                        )
                    )
                    verdict = "do_not_spend"
                    risks.append(f"Bill exceeds confirmed available cash by {_fmt_inr_from_paise(bp.gap_paise)}.")

        if sc.sales_summary is not None:
            ss = sc.sales_summary
            summary = sales_summary(
                units_sold=ss.units_sold,
                price_each_paise=ss.price_each_paise,
                cost_each_paise=ss.cost_each_paise,
                fixed_paise=ss.fixed_paise,
                unpaid_paise=ss.unpaid_paise,
                labour_accounted=ss.labour_accounted,
                delivery_accounted=ss.delivery_accounted,
            )
            sc_missing.extend(summary.missing_facts)
            from app.schemas.decision_receipt import SalesSummaryResultDTO

            sales_dto = SalesSummaryResultDTO(
                revenue_paise=summary.revenue_paise,
                unpaid_paise=summary.unpaid_paise,
                receipts_paise=summary.receipts_paise,
                variable_cost_paise=summary.variable_cost_paise,
                unit_contribution_paise=summary.unit_contribution_paise,
                contribution_paise=summary.contribution_paise,
                surplus_after_stated_costs_paise=summary.surplus_after_stated_costs_paise,
                break_even_units=summary.break_even_units,
                missing_facts=list(summary.missing_facts),
            )
            calculations.append(
                DecisionCalculationLine(
                    label="Scenario sales revenue",
                    amount_paise=summary.revenue_paise,
                    display_value=_fmt_inr_from_paise(summary.revenue_paise),
                    engine_source="blueprint_cash",
                )
            )
            if summary.receipts_paise is not None:
                calculations.append(
                    DecisionCalculationLine(
                        label="Scenario cash receipts",
                        amount_paise=summary.receipts_paise,
                        display_value=_fmt_inr_from_paise(summary.receipts_paise),
                        engine_source="blueprint_cash",
                    )
                )
            for mf in summary.missing_facts:
                assumptions.append(f"Sales scenario missing '{mf}' (not assumed zero).")

        if sc.dated_cash is not None:
            dc = sc.dated_cash
            sched = project_dated_cash_schedule(
                opening_cash_paise=dc.opening_cash_paise,
                events=[
                    DatedCashEvent(
                        day_index=ev.day_index,
                        label=ev.label,
                        kind=ev.kind,
                        amount_paise=ev.amount_paise,
                        sequence=ev.sequence,
                    )
                    for ev in dc.events
                ],
                outflows_before_inflows=dc.outflows_before_inflows,
            )
            dated_dto = DatedCashScheduleResultDTO(
                opening_cash_paise=sched.opening_cash_paise,
                ending_balance_paise=sched.ending_balance_paise,
                lowest_balance_paise=sched.lowest_balance_paise,
                lowest_balance_day=sched.lowest_balance_day,
                has_shortfall=sched.has_shortfall,
                first_shortfall_day=sched.first_shortfall_day,
                first_shortfall_event_label=sched.first_shortfall_event_label,
                first_shortfall_paise=sched.first_shortfall_paise,
                peak_shortfall_paise=sched.peak_shortfall_paise,
                minimum_extra_cash_needed_paise=sched.minimum_extra_cash_needed_paise,
                steps=[
                    DatedCashStepDTO(
                        day_index=s.day_index,
                        label=s.label,
                        kind=s.kind,
                        delta_paise=s.delta_paise,
                        balance_after_paise=s.balance_after_paise,
                        is_shortfall=s.is_shortfall,
                    )
                    for s in sched.steps
                ],
            )
            if sched.has_shortfall:
                shortfall_day = sched.first_shortfall_day
                shortfall_paise = sched.first_shortfall_paise
                verdict = "do_not_spend"
                calculations.append(
                    DecisionCalculationLine(
                        label=f"First cash shortfall (day {sched.first_shortfall_day})",
                        amount_paise=sched.first_shortfall_paise,
                        display_value=_fmt_inr_from_paise(sched.first_shortfall_paise),
                        engine_source="dated_cash",
                    )
                )
                calculations.append(
                    DecisionCalculationLine(
                        label="Peak cash shortfall",
                        amount_paise=sched.peak_shortfall_paise,
                        display_value=_fmt_inr_from_paise(sched.peak_shortfall_paise),
                        engine_source="dated_cash",
                    )
                )
                risks.append(
                    f"Dated cash deficit of {_fmt_inr_from_paise(sched.first_shortfall_paise)} "
                    f"on day {sched.first_shortfall_day} ({sched.first_shortfall_event_label}). "
                    "Later inflows cannot cover an earlier due date."
                )
            else:
                calculations.append(
                    DecisionCalculationLine(
                        label="Lowest projected cash balance",
                        amount_paise=sched.lowest_balance_paise,
                        display_value=_fmt_inr_from_paise(sched.lowest_balance_paise),
                        engine_source="dated_cash",
                    )
                )

        if sc.moq_purchase is not None:
            mq = sc.moq_purchase
            avail = mq.available_cash_paise
            if avail is None and ceiling_obj is not None:
                avail = ceiling_obj.available_paise
            plan = compute_moq_purchase_plan(
                required_quantity=mq.required_quantity,
                required_unit=mq.required_unit,
                coverage_per_pack=mq.coverage_per_pack,
                pack_unit=mq.pack_unit,
                price_per_pack_paise=mq.price_per_pack_paise,
                moq_packs=mq.moq_packs,
                pack_increment=mq.pack_increment,
                available_cash_paise=avail,
            )
            moq_dto = MoqPurchaseResultDTO(
                required_quantity_in_pack_unit=plan.required_quantity_in_pack_unit,
                pack_unit=plan.pack_unit,
                packs_needed_before_moq=plan.packs_needed_before_moq,
                packs_to_order=plan.packs_to_order,
                moq_binding=plan.moq_binding,
                excess_packs=plan.excess_packs,
                total_delivered_quantity=plan.total_delivered_quantity,
                price_per_pack_paise=plan.price_per_pack_paise,
                total_cost_paise=plan.total_cost_paise,
                available_cash_paise=plan.available_cash_paise,
                cash_gap_paise=plan.cash_gap_paise,
                within_budget=plan.within_budget,
            )
            if has_required_invalid_quote:
                calculations.append(
                    DecisionCalculationLine(
                        label="MOQ purchase total",
                        amount_paise=None,
                        display_value="unknown (required quote invalidated)",
                        engine_source="moq_converter",
                    )
                )
                calculations.append(
                    DecisionCalculationLine(
                        label="MOQ cash gap",
                        amount_paise=None,
                        display_value="unknown (required quote invalidated)",
                        engine_source="moq_converter",
                    )
                )
            else:
                calculations.append(
                    DecisionCalculationLine(
                        label=f"MOQ purchase ({plan.packs_to_order} packs, need {plan.packs_needed_before_moq})",
                        amount_paise=plan.total_cost_paise,
                        display_value=_fmt_inr_from_paise(plan.total_cost_paise),
                        engine_source="moq_converter",
                    )
                )
                if plan.moq_binding:
                    risks.append(
                        f"Supplier MOQ binds: ordering {plan.packs_to_order} packs ({plan.excess_packs} excess)."
                    )
                if plan.cash_gap_paise is not None and plan.cash_gap_paise > 0:
                    cash_gap_paise = max(cash_gap_paise or 0, plan.cash_gap_paise)
                    calculations.append(
                        DecisionCalculationLine(
                            label="MOQ cash gap",
                            amount_paise=plan.cash_gap_paise,
                            display_value=_fmt_inr_from_paise(plan.cash_gap_paise),
                            engine_source="moq_converter",
                        )
                    )
                    verdict = "do_not_spend"
                    risks.append(
                        f"MOQ order exceeds confirmed business cash by {_fmt_inr_from_paise(plan.cash_gap_paise)}."
                    )

        scenario_result = ScenarioEstimateResponse(
            saved=False,
            cash_ceiling=ceiling_dto,
            bill_preview=bill_dto,
            sales_summary=sales_dto,
            dated_cash=dated_dto,
            moq_purchase=moq_dto,
            missing_facts=list(dict.fromkeys(sc_missing)),
        )

    # 4. Fail-closed policy rule evaluation
    evaluated_rule_codes: list[str] = []
    corpus = load_policy_corpus()
    rules_by_code = {r.rule_code: r for r in corpus.rules}
    target_codes = list(dict.fromkeys(request.policy_rule_codes))
    if not target_codes and request.include_category_rules:
        target_codes = [r.rule_code for r in get_rules_for_category(corpus.rules, request.business_category)]

    for code in target_codes:
        rule = rules_by_code.get(code)
        if rule is None:
            continue
        evaluated_rule_codes.append(code)
        if code in withdrawn_rules:
            citations.append(
                DecisionEvidenceCitation(
                    rule_or_source_code=rule.rule_code,
                    title=rule.scheme_name,
                    source_url=str(rule.source_url),
                    effective_from=rule.effective_from,
                    provenance_verified=False,
                    status="stale_or_paused",
                )
            )
            missing_facts.append(
                DecisionMissingFact(
                    key=f"rule:{code}",
                    question=f"Verify current official guidance for {rule.scheme_name}.",
                    why_it_matters="This rule reference was withdrawn and cannot support applicability.",
                )
            )
            risks.append(f"Rule '{rule.rule_code}' was withdrawn; dependent eligibility invalidated.")
            continue

        ev = evaluate_policy_rule(
            rule,
            request.policy_facts,
            as_of=eval_date,
            business_category=request.business_category,
            require_verified_provenance=True,
        )
        cit_status: str
        if ev.outcome == "applicable" and ev.provenance_verified:
            cit_status = "verified"
        elif ev.outcome == "stale_or_paused":
            cit_status = "stale_or_paused"
        elif ev.outcome == "missing_facts":
            cit_status = "missing_facts"
        else:
            cit_status = "unverified_lead"
        citations.append(
            DecisionEvidenceCitation(
                rule_or_source_code=ev.rule_code,
                title=ev.scheme_name,
                source_url=ev.source_url,
                effective_from=ev.effective_from,
                provenance_verified=ev.provenance_verified,
                status=cit_status,  # type: ignore[arg-type]
            )
        )
        for mk in ev.missing_facts:
            missing_facts.append(
                DecisionMissingFact(
                    key=f"{ev.rule_code}:{mk}",
                    question=f"Confirm '{mk}' for {ev.scheme_name}.",
                    why_it_matters="Missing facts cannot be assumed applicable or exempt.",
                )
            )

    if has_required_invalid_quote and verdict == "go":
        verdict = "needs_more_facts"
    elif (withdrawn_rules or changed_scope) and verdict == "go":
        verdict = "hold"

    if not confirmed_facts and not request.scenario and not request.written_quotes:
        missing_facts.append(
            DecisionMissingFact(
                key="scenario_or_facts",
                question="Provide confirmed business facts or a trial scenario estimate.",
                why_it_matters="Cannot recommend spending without grounded inputs.",
            )
        )

    receipt = DecisionReceiptV1(
        verdict=verdict,
        summary=_localized_summary(
            lang,
            verdict,
            shortfall_day=shortfall_day,
            shortfall_paise=shortfall_paise,
            cash_gap_paise=cash_gap_paise,
            has_invalidated_quote=has_required_invalid_quote,
        ),
        confirmed_facts=confirmed_facts,
        missing_facts=missing_facts,
        assumptions_labeled_as_examples=assumptions,
        calculations=calculations,
        risks_and_constraints=risks,
        evidence_citations=citations,
        cheapest_safe_next_step=_localized_next_step(
            lang,
            verdict,
            has_invalidated=has_required_invalid_quote,
        ),
        approval_required=True,
        language_code=lang,
    )
    receipt = enforce_decision_receipt_invariants(receipt)

    pin = DecisionDependencyPin(
        case_revision=request.case_revision,
        active_quote_ids=active_quote_ids,
        withdrawn_or_expired_quote_ids=invalid_quote_ids,
        evaluated_rule_codes=evaluated_rule_codes,
        as_of=eval_date,
    )
    return DecisionReceiptBuildResponse(
        saved=False,
        receipt=receipt,
        dependency_pin=pin,
        quote_line_keys=quote_line_keys,
        scenario_result=scenario_result,
    )


def apply_withdrawal_invalidation(
    request: DecisionWithdrawalCheckRequest,
) -> DecisionWithdrawalCheckResponse:
    """Invalidate only quote/rule-dependent lines while preserving independent skills and buyer notes."""
    withdrawn_q = {q.strip() for q in request.withdrawn_quote_ids if q.strip()}
    withdrawn_r = {r.strip() for r in request.withdrawn_rule_codes if r.strip()}
    effective_as_of = request.as_of or request.build_request.as_of or date.today()

    updated_quotes = []
    invalidated_quote_ids: list[str] = []
    for q in request.build_request.written_quotes:
        if q.quote_id in withdrawn_q:
            updated_quotes.append(q.model_copy(update={"status": "withdrawn"}))
            invalidated_quote_ids.append(q.quote_id)
        else:
            is_expired = q.expires_on is not None and q.expires_on < effective_as_of
            updated_quotes.append(q)
            if q.status in ("expired", "withdrawn") or is_expired:
                invalidated_quote_ids.append(q.quote_id)

    modified_request = request.build_request.model_copy(
        update={
            "written_quotes": updated_quotes,
            "as_of": effective_as_of,
            "case_revision": request.build_request.case_revision + 1,
        }
    )

    built = build_deterministic_decision_receipt(
        modified_request,
        withdrawn_rule_codes=withdrawn_r,
        scope_changed_fields=request.scope_changed_fields,
    )

    invalidated_calc_labels: list[str] = []
    for qid in invalidated_quote_ids:
        invalidated_calc_labels.extend(built.quote_line_keys.get(qid, []))
    for line in built.receipt.calculations:
        if line.amount_paise is None and "invalidated" in line.display_value:
            invalidated_calc_labels.append(line.label)

    preserved_fact_keys = [f.key for f in built.receipt.confirmed_facts]
    invalidated_rule_codes = [
        c.rule_or_source_code
        for c in built.receipt.evidence_citations
        if c.rule_or_source_code in withdrawn_r
    ]

    return DecisionWithdrawalCheckResponse(
        saved=False,
        receipt=built.receipt,
        invalidated_quote_ids=list(dict.fromkeys(invalidated_quote_ids)),
        invalidated_rule_codes=list(dict.fromkeys(invalidated_rule_codes)),
        invalidated_calculation_labels=list(dict.fromkeys(invalidated_calc_labels)),
        preserved_fact_keys=preserved_fact_keys,
        dependency_pin=built.dependency_pin,
    )
