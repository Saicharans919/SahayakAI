"""Read-only, ordered Co-Founder tools. Only validated public events cross the SSE boundary."""

from __future__ import annotations

import asyncio
import re
from collections.abc import AsyncIterator, Awaitable, Callable
from decimal import Decimal
from uuid import UUID, uuid4

from app.core.language import normalize_bcp47_lang, normalize_short_lang
from app.schemas.domain import (
    CoFounderContextInput,
    CoFounderResearchResource,
    CoFounderStreamEvent,
    CoFounderStreamRequest,
    CoFounderTurnResponse,
    FounderCaseV1,
)
from app.services.cofounder.orchestrator import (
    _COST_PRICE_RE,
    _DOC_CUE_RE,
    _PLAYBOOK_CUE_RE,
    _REG_FEE_RE,
    _SCHEME_CUE_RE,
    _SELLING_PRICE_RE,
    _UNITS_RE,
    _new_venture,
    _office_request,
    run_cofounder_turn,
    spoken_category,
)
from app.services.cofounder.playbook_registry import registry
from app.services.cofounder.playbooks import match_playbook_key
from app.services.compiler.pipeline import is_cancel_utterance
from app.services.docs.action_packet_pdf import contains_private_id, safe_pincode
from app.services.knowledge import EvidenceQuery, EvidenceResult, retrieve_evidence
from app.services.knowledge.retrieval import EvidenceItem
from app.services.location.pincode_router import (
    CURATED_PINCODES,
    extract_pincode,
    get_confirmed_pincode_state,
    get_pincode_metadata,
)
from app.services.money_lexicon import exact_digit_rupees, has_invalid_digit_money_token

TURN_TIMEOUT_S = 40.0
_TOOL_INTENT = {
    "location": "locate_office",
    "economics": "plan_profit",
    "schemes": "check_schemes",
    "playbook": "business_playbook_guide",
    "document": "generate_document",
}
_PROFIT = re.compile(r"\b(?:profit|margin|economics|break.even)\b|లాభ|మిగులు|लाभ|मुनाफ|मुनाफ़|बचेग", re.I)
_EXTRA_UNITS = re.compile(
    r"(?<![\d.])(\d{1,6})\s*(?:plates?|portions?|cups?|కప్పులు|కప్పుల|కప్పు|कप|ప్లేట్లు|ప్లేటు|ప్లేట్ల|प्लेट|थालियाँ|प्लेटें)", re.I
)
_PIN_TOKEN = re.compile(r"(?<!\d)[1-9]\d{5}(?!\d)")
_MONEY = r"(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)"
_SELL_VERB = re.compile(
    r"(?:बेच(?:ता|ती|ना|ूँ|ूं|ें)|बिक्री|అమ్మక|అమ్ముతా|sell(?:ing)? price)\s*(?:दर|ధర|दाम|कीमत)?\s*[:=]?\s*[₹]?\s*"
    + _MONEY
    + r"(?![\d.,])",
    re.I,
)
_SELL_SUFFIX = re.compile(r"₹\s*" + _MONEY + r"\s*(?:में|को|की दर से|కు|కి|చొప్పున)\s*(?:बेच|बिक|అమ్మ)", re.I)
_COST_SUFFIX = re.compile(r"₹\s*" + _MONEY + r"\s*(?:लागत|खर्च|ఖర్చు|cost)", re.I)
_CANCEL = re.compile(r"मत\s*लिखो|రాయి\s*వద్దు|\bdon['’]?t\s+save\b", re.I)


def cancelled(message: str) -> bool:
    return bool(is_cancel_utterance(message) or _CANCEL.search(message))


def _l(lang: str, te: str, hi: str, en: str) -> str:
    return te if lang == "te" else hi if lang == "hi" else en


def _private(value) -> bool:
    # Never stringify a decimal, signature, or structured map and look for IDs in it.
    if isinstance(value, str):
        return contains_private_id(value)
    if isinstance(value, dict):
        return any(_private(v) for v in value.values())
    return isinstance(value, (tuple, list)) and any(_private(v) for v in value)


def _has_private_input(payload) -> bool:
    return _private(payload.model_dump(mode="python", exclude_unset=True))


def _role_tokens(text: str, patterns: tuple[re.Pattern, ...]) -> dict[tuple[int, int], str] | None:
    """Collect complete role-bound numeric tokens; deduplicate overlapping patterns."""
    hits: dict[tuple[int, int], str] = {}
    for pattern in patterns:
        for hit in pattern.finditer(text):
            start, end = hit.span(1)
            # Some legacy patterns could otherwise match only the suffix of
            # a grouped/decimal quantity or prefix of an invalid amount.
            if (start > 0 and (text[start - 1].isdigit() or text[start - 1] in ".,")) or (
                end < len(text) and (text[end].isdigit() or text[end] in ".,")
            ):
                return None
            hits[(start, end)] = hit[1]
    return hits


def _profit_values(text: str):
    """Require complete, separate, unambiguous role-bound price, cost and units.

    This tuple is trusted server evidence by the orchestrator; validate the
    original token script/grouping before converting, never a parsed suffix.
    """
    if has_invalid_digit_money_token(text):
        return None
    text = _PIN_TOKEN.sub(" ", text)
    units = _role_tokens(text, (_UNITS_RE, _EXTRA_UNITS))
    price_forward = _role_tokens(text, (_SELLING_PRICE_RE, _SELL_VERB))
    cost_forward = _role_tokens(text, (_COST_PRICE_RE,))
    price_suffix = _role_tokens(text, (_SELL_SUFFIX,))
    cost_suffix = _role_tokens(text, (_COST_SUFFIX,))
    if any(x is None for x in (units, price_forward, cost_forward, price_suffix, cost_suffix)):
        return None
    assert units is not None and price_forward is not None and cost_forward is not None
    assert price_suffix is not None and cost_suffix is not None
    # "price ₹10 cost ₹5" matches both the explicit price and an accidental
    # "₹10 cost" suffix. A forward role owns its token; a true separate
    # suffix amount for the same role is still ambiguous and fails closed.
    price = price_forward | {span: token for span, token in price_suffix.items() if span not in cost_forward}
    cost = cost_forward | {span: token for span, token in cost_suffix.items() if span not in price_forward}
    if len(units) != 1 or len(price) != 1 or len(cost) != 1:
        return None
    if len(set(units) | set(price) | set(cost)) != 3:
        return None
    p, c, quantity = (exact_digit_rupees(next(iter(price.values()))),
                      exact_digit_rupees(next(iter(cost.values()))),
                      exact_digit_rupees(next(iter(units.values()))))
    if p is None or c is None or quantity is None or quantity != quantity.to_integral_value():
        return None
    n = int(quantity)
    if not (0 < p <= 100000000 and 0 <= c <= 100000000 and 0 < n <= 100000):
        return None
    return p, c, n


def _context_for_stream(payload, ctx):
    """Treat the legacy guest 'food' placeholder as unknown unless there is evidence."""
    active = payload.active_business
    reported = (active.business_category if active else None) or (
        payload.founder_context.business_category if payload.founder_context else None
    )
    key = active.business_key if active else None
    # _new_venture already gave current, explicit speech priority over a stale business.
    category = spoken_category(payload.message) or reported or (
        ctx.business_category if ctx.business_category != "food" or ctx.offering_name else None
    )
    if not category and key and (row := registry().get(key)):
        category = row.scenario.business_category
    category = category or "custom"
    return ctx.model_copy(update={"business_category": category})


def _plan(text: str, economics, history=()) -> list[str]:
    requested = {
        "location": _office_request(text, history),
        "economics": bool(economics or _PROFIT.search(text)),
        "schemes": bool(_SCHEME_CUE_RE.search(text) or _REG_FEE_RE.search(text)),
        "playbook": bool(_PLAYBOOK_CUE_RE.search(text) and not _REG_FEE_RE.search(text)),
        "document": bool(_DOC_CUE_RE.search(text)),
    }
    return [key for key in _TOOL_INTENT if requested[key]]


def _case(payload, ctx, results) -> FounderCaseV1:
    active, primary = payload.active_business, results[0]
    pin = (
        extract_pincode(payload.message)
        or safe_pincode(active.pincode if active else None)
        or safe_pincode(ctx.pincode)
    )
    area_hint = (active.area_type if active else None) or ctx.area_type
    state_hint = (active.state if active else None) or (
        ctx.state if "state" in ctx.model_fields_set else None
    )
    state_from_directory = get_confirmed_pincode_state(pin)
    state = state_from_directory or state_hint
    source, area = "unknown", None
    if pin and pin in CURATED_PINCODES:
        curated_area = get_pincode_metadata(pin)[1]
        if curated_area in ("metro", "rural_aspirational"):
            source, area = "curated_pin", curated_area
        else:
            source = "postal_directory" if state_from_directory else "unknown"
    elif area_hint or (not state_from_directory and state_hint):
        source, area = "user_reported", area_hint
    elif state_from_directory:
        source = "postal_directory"  # the postal state is evidenced, settlement type is not
    cat = (active.business_category if active else None) or ctx.business_category
    title = (active.title if active else None) or ctx.offering_name
    known = registry()
    key = active.business_key if active and active.business_key in known else None
    if not key:
        matched = match_playbook_key(title=title, category=cat, message=payload.message)
        key = matched if matched in known else None
    # No authoritative persisted milestone history is returned by the current read.
    # A proposed idea, ledger preview or client hint does not prove a completed stage.
    completed = []
    return FounderCaseV1(
        business_key=key,
        workflow_stage=primary.workflow_stage,
        completed_stages=completed,
        pincode=pin,
        state=state,
        area_type=area,
        area_source=source,
    )


def _research_resources(turns, lang, *, hidden):
    """National general guidance only, not verified locality or eligibility.

    The legacy message/case/context carries no founder-confirmed WORK role,
    current reviewed activity or catalogue/profile lease. A PIN lookup, client
    hint, remembered category or keyword cannot supply that missing authority.
    The separate reviewed catalogue desk endpoint owns scoped evidence.
    """
    if hidden or any(t.intent == "cancel" or t.provider == "privacy_guard" for t in turns):
        return []
    intents = {t.intent for t in turns}
    topics = []
    if "check_schemes" in intents or "generate_document" in intents:
        topics.extend(["registration", "finance_preparation"])
    elif "business_playbook_guide" in intents or "explore_business" in intents:
        topics.append("business_support")

    items = {}
    for topic in topics:
        # "unknown" admits only sector-all records in the existing selector.
        # In particular no inherited/inferred food-specific topic or district.
        query = EvidenceQuery(
            topic=topic,
            sector="unknown",
            language=lang,
            state=None,
            district=None,
            allow_english_fallback=False,
            limit=2,
        )
        try:
            result = retrieve_evidence(query)
            if type(result) is not EvidenceResult:
                return []
            if result.status == "found":
                # Even a surprising result must not cross the public SSE
                # boundary with a local jurisdiction or untranslated fallback.
                if not result.items or len(result.items) > query.limit or any(
                    type(item) is not EvidenceItem
                    or item.jurisdiction != "IN"
                    or item.locale != lang
                    or item.locale_fallback is not False
                    for item in result.items
                ):
                    return []
                for item in result.items:
                    # Validate the exact public wire shape before admission.
                    # Rejected resources cannot invalidate the unrelated turn.
                    resource = CoFounderResearchResource.model_validate(item.model_dump(mode="json"))
                    items.setdefault(resource.record_id, resource.model_dump(mode="json"))
            elif result.status not in {"no_match", "needs_review", "language_unavailable", "unavailable"} or result.items:
                return []
        except Exception:
            # Evidence unavailability is a hold, not a fabricated reference
            # or a reason to lose the unrelated safe turn.
            return []
        if len(items) >= 3:
            break
    return list(items.values())[:3]

def _guard(turn_id: str, lang: str, intent: str):
    if intent == "cancel":
        text = _l(
            lang,
            "రద్దు చేశాను. ఏదీ సేవ్ కాలేదు.",
            "रद्द कर दिया। कुछ भी सेव नहीं हुआ।",
            "Cancelled. Nothing was saved.",
        )
    else:
        text = _l(
            lang,
            "వ్యక్తిగత గుర్తింపు సంఖ్యలు లేకుండా మళ్లీ చెప్పండి.",
            "निजी पहचान संख्या हटाकर दोबारा बताइए।",
            "Please remove personal ID numbers and try again.",
        )
    return CoFounderTurnResponse(
        turn_id=turn_id,
        transcript="",
        language_code=normalize_bcp47_lang(lang),
        intent=intent,
        assistant_reply=text,
        spoken_reply=text,
        provider="safety_guard",
    )


_CORRECT_AMOUNT = re.compile(
    r"(?:₹|rs\.?\s*|रु\.?\s*|రూ\.?\s*)?[\d,]+(?:\.\d{1,2})?\s*"
    r"(?:కాదు|नहीं|नही)[,，ः:\s]*(?:₹|rs\.?\s*|रु\.?\s*|రూ\.?\s*)?(\d+(?:,\d{2,3})*(?:\.\d{1,2})?)"
    r"|\bnot\s+(?:₹|rs\.?\s*)?[\d,]+(?:\.\d{1,2})?[,;:\s]+(?:but\s+|it['’]s\s+|it\s+is\s+)?(?:₹|rs\.?\s*)?(\d+(?:,\d{2,3})*(?:\.\d{1,2})?)",re.I
)


def _correction(payload, turn_id, lang):
    m = _CORRECT_AMOUNT.search(payload.message)
    if not m or not re.search(r"₹|rupees?|rs\.|రూపాయ|ఖర్చు|रुप[एये]|खर्च|amount|expense|spent", payload.message, re.I):
        return None
    amount = Decimal((m[1] or m[2]).replace(",",""))
    if amount < 0 or amount > 100000000:
        return None
    if payload.hide_amounts:
        text = _l(lang, "సవరణ విన్నాను. మొత్తం దాచి ఉంది; ఏదీ సేవ్ కాలేదు.",
                  "सुधार सुना। रकम छिपी है और कुछ भी सेव नहीं हुआ।",
                  "I heard your correction. The amount is hidden and nothing was saved.")
    else:
        text = _l(lang, f"సరే, మీరు సరిచెప్పిన మొత్తం ₹{amount}. ఏదీ సేవ్ కాలేదు. ఈ మొత్తంతో ఏం నమోదు చేయాలో చెప్పండి.",
                  f"ठीक है, सही रकम ₹{amount} है। अभी कुछ सेव नहीं हुआ। बताइए, इस रकम से क्या दर्ज करना है?",
                  f"I heard the corrected amount as ₹{amount}. Nothing was saved. What should I record with that amount?")
    return CoFounderTurnResponse(turn_id=turn_id,transcript="",language_code=normalize_bcp47_lang(lang),
        intent="clarify",assistant_reply=text,spoken_reply=text,provider="verified_local")


def _next_action(turn, lang):
    """Keep a short, actionable handoff in the current language, without marking a milestone complete."""
    if turn.intent == "explore_business" and turn.proposal and turn.proposal.business_options:
        return _l(
            lang,
            "ముందు కొనాలనుకునే ఒక్కరిని అడిగి చూడండి. ఇప్పుడే ఖర్చు చేయొద్దు.",
            "पहले एक संभावित ग्राहक से पूछकर देखिए। अभी खर्च मत कीजिए।",
            "Ask one possible customer what they would buy before you spend.",
        )
    if turn.intent == "plan_profit" and turn.proposal and turn.proposal.profit_plan:
        plan = turn.proposal.profit_plan
        if not plan.fixed_daily_overhead_inr:
            return _l(
                lang,
                "ఇది ఇతర ఖర్చులకు ముందు అంచనా. అద్దె లేదా రవాణా ఖర్చు ఉందో చూడండి.",
                "यह दूसरे खर्चों से पहले का अनुमान है। अपना किराया या आने-जाने का खर्च जाँचिए।",
                "This estimate is before other overhead. Check whether rent or transport needs to be included.",
            )
    if turn.intent == "check_schemes":
        return _l(
            lang,
            "ఒక పథకాన్ని ఎంచుకుని, ఇంకా ఏ వివరాలు కావాలో చూడండి.",
            "एक योजना चुनें और देखें कि कौन सी जानकारी अभी चाहिए।",
            "Pick one option and check what information is still missing.",
        )
    return None


def _masked(primary, lang):
    text = _l(
        lang,
        "గోప్యత కోసం డబ్బు వివరాలు దాచాం. ఏదీ సేవ్ కాలేదు.",
        "रकम की जानकारी छिपी है। कुछ भी सेव नहीं हुआ।",
        "Money details are hidden. Nothing was saved.",
    )
    return primary.model_copy(
        update={
            "transcript": "",
            "assistant_reply": text,
            "spoken_reply": text,
            "next_suggestions": [],
            "proposal": None,
        }
    )


def _visible_private(turn):
    # Apply-binding hashes are opaque non-display data; don't rewrite signatures.
    def inspect(value):
        if isinstance(value, dict):
            return any(
                inspect(v)
                for k, v in value.items()
                if k not in {"preview_hash", "expires_at", "proposal_id", "turn_id"}
            )
        if isinstance(value, list):
            return any(inspect(v) for v in value)
        return isinstance(value, str) and contains_private_id(value)

    return inspect(turn.model_dump(mode="python"))


async def interruptible_frames(events, receive):
    """ASGI 2.4+: stop an outstanding upstream await if the client leaves while idle."""

    async def disconnected():
        while (await receive())["type"] != "http.disconnect":
            pass

    watcher = asyncio.create_task(disconnected())
    pending = None
    try:
        while True:
            pending = asyncio.create_task(anext(events))
            done, _ = await asyncio.wait((watcher, pending), return_when=asyncio.FIRST_COMPLETED)
            if watcher in done:
                return
            try:
                data = pending.result()
            except StopAsyncIteration:
                return
            pending = None
            yield data
    finally:
        tasks = [watcher] + ([pending] if pending is not None else [])
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await events.aclose()


async def stream_frames(
    payload: CoFounderStreamRequest,
    *,
    lang: str,
    llm_model: str,
    founder_id: UUID | None,
    hydrate: Callable[..., Awaitable[tuple[CoFounderContextInput, Decimal]]],
    local_only: bool = False,
) -> AsyncIterator[str]:
    """Async generator is the owner of ongoing work; transport cancellation propagates."""
    lang = normalize_short_lang(lang, default="te")
    turn_id = "turn_" + uuid4().hex
    seq = 0

    def frame(kind, body):
        nonlocal seq
        seq += 1
        event = CoFounderStreamEvent.model_validate(
            {"version": 1, "turn_id": turn_id, "seq": seq, "type": kind, "payload": body}
        )
        return f"id: {turn_id}:{seq}\nevent: {kind}\ndata: {event.model_dump_json()}\n\n"

    if cancelled(payload.message) or _has_private_input(payload):
        final = _guard(turn_id, lang, "cancel" if cancelled(payload.message) else "clarify")
        yield frame("final_turn", {"turn": final})
        return
    if revised := _correction(payload, turn_id, lang):
        yield frame("final_turn", {"turn":revised})
        return
    yield frame("stage_update", {"stage": "received"})
    yield frame("stage_update", {"stage": "routing"})
    # Use a monotonic deadline, not an asyncio.timeout context spanning generator yields.
    deadline = asyncio.get_running_loop().time() + TURN_TIMEOUT_S

    def remaining():
        return max(0.001, deadline - asyncio.get_running_loop().time())

    try:
        if local_only:
            # The audience gate permits only local deterministic guidance: do
            # not hydrate account records or admit a caller as a founder here.
            founder_id = None
            ctx, spent = payload.founder_context or CoFounderContextInput(), Decimal(0)
        else:
            ctx, spent = await asyncio.wait_for(
                hydrate(founder_id, payload.founder_context, lang), remaining()
            )
        if _private(ctx.model_dump(mode="python", exclude_unset=True)):
            yield frame("final_turn", {"turn": _guard(turn_id, lang, "clarify")})
            return
        active, ctx = _new_venture(payload.active_business, ctx, payload.message)
        payload = payload.model_copy(update={"active_business": active})
        ctx = _context_for_stream(payload, ctx)
        economics = _profit_values(payload.message)
        tools = _plan(payload.message, economics, payload.history)
        results = []
        for i, tool in enumerate(tools or [None]):
            if tool:
                yield frame("tool_start", {"tool": tool})
            result = await asyncio.wait_for(
                run_cofounder_turn(
                    message=payload.message,
                    language_code=lang,
                    llm_model=llm_model,
                    founder_id=founder_id,
                    founder_context=ctx,
                    spent_so_far_inr=spent,
                    history=payload.history[-6:],
                    active_business=payload.active_business,
                    _tool_intent=_TOOL_INTENT.get(tool),
                    _local_only=local_only or i > 0 or payload.hide_amounts,
                    _verified_profit=economics,
                ),
                remaining(),
            )
            if _visible_private(result):
                yield frame("final_turn", {"turn": _guard(turn_id, lang, "clarify")})
                return
            results.append(result)
            if tool:
                actual = result.proposal
                ok = bool(actual and actual.intent == _TOOL_INTENT[tool])
                if tool == "location":
                    ok = bool(ok and actual.office_locator)
                yield frame("tool_result", {"tool": tool, "status": "ok" if ok else "skipped"})
        yield frame("stage_update", {"stage": "verifying"})
        # Pick the most actionable explicit request, still execute evidence collection first.
        priority = {
            "generate_document": 0,
            "plan_profit": 1,
            "business_playbook_guide": 2,
            "check_schemes": 3,
            "locate_office": 4,
        }
        results.sort(key=lambda r: priority.get(r.intent, 5))
        primary = results[0].model_copy(update={"turn_id": turn_id})
        case = _case(payload, ctx, results)
        proposals = [r.proposal for r in results[1:] if r.proposal is not None]
        if payload.hide_amounts:
            # Unstructured self-reported state text can itself contain an amount.
            safe_state = get_confirmed_pincode_state(case.pincode)
            case = case.model_copy(update={"state": safe_state})
            primary = primary.model_copy(update={"resolved_state": safe_state})
            primary, proposals = _masked(primary, lang), []
        elif next_action := _next_action(primary, lang):
            text = f"{primary.assistant_reply} {next_action}"
            primary = primary.model_copy(
                update={
                    "assistant_reply": text,
                    "spoken_reply": f"{primary.spoken_reply} {next_action}",
                }
            )
        # The case remains an unverified UI/navigation hint, not a research scope.
        resources = _research_resources(results, lang, hidden=payload.hide_amounts)
        yield frame("stage_update", {"stage": "ready"})
        if primary.assistant_reply:
            yield frame("assistant_delta", {"text": primary.assistant_reply})
        yield frame(
            "final_turn",
            {
                "turn": primary,
                "proposals": proposals,
                "founder_case": case,
                "research_resources": resources,
            },
        )
    except asyncio.CancelledError:
        raise
    except TimeoutError:
        yield frame("final_turn", {"error": {"code": "timed_out", "retryable": True}})
    except Exception:
        # Never leak provider errors, raw input or partial data to the transport.
        yield frame("final_turn", {"error": {"code": "turn_failed", "retryable": True}})
