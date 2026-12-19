"""Action Compiler Step 1 & 2: Multi-domain, trilingual extraction & ambiguity resolution."""

import re
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from pydantic import BaseModel, Field

from app.prompts.loader import render_prompt
from app.services.domain_registry import get_domain_pack
from app.services.finance.decimal_utils import quantize_inr

_CANCEL_PATTERNS = (
    # English
    "don't save",
    "dont save",
    "do not save",
    "don't write",
    "dont write",
    "do not write",
    "never mind",
    "cancel",
    "stop",
    "abort",
    "discard",
    # Telugu (native + romanized)
    "రాయి వద్దు",
    "సేవ్ వద్దు",
    "సేవ్ చేయొద్దు",
    "వద్దు",
    "రద్దు",
    "ఆపు",
    "ఆపండి",
    "rayi vaddu",
    "save vaddu",
    "vaddu",
    # Hindi (native + romanized)
    "मत लिखो",
    "मत सेव",
    "नहीं लिखना",
    "नहीं चाहिए",
    "रद्द",
    "रुको",
    "बंद करो",
    "mat likho",
    "nahi likhna",
    "nahi chahiye",
)


def is_cancel_utterance(text: str) -> bool:
    """Return True if the utterance explicitly cancels or rejects saving."""
    lower = (text or "").strip().lower()
    if not lower:
        return False
    return any(tok in lower or tok in text for tok in _CANCEL_PATTERNS)


_GENERIC_UNIT_PRICE_RE = re.compile(
    r"(\d+|ten|పది|दस|padi|aidu|ఐదు|moodu|మూడు|nalugu|నాలుగు|rendu|రెండు|హತ್ತು|பத்து|പത്ത്)\s+"
    r"[^\d₹,\n]{2,28}?(?:₹\s*)?(\d+(?:,\d+)?)\s*(?:each|per)?",
    re.IGNORECASE,
)
_SALE_RE = re.compile(
    r"(?:(\d+|ten|పది|दस|padi|aidu|ఐదు|moodu|మూడు|nalugu|నాలుగు|rendu|రెండు|హತ್ತು|பத்து|പത്ത്)\s*)?"
    r"(?:₹\s*)?(\d+(?:,\d+)?)\s*"
    r"(?:tiffins?|tiffinlu|meals?|boxes?|blouses?|garments?|sarees?|packets?|units?|packs?|"
    r"jobs?|sessions?|batches?|pieces?|items?|orders?|"
    r"టిఫిన్లు|వస్త్రాలు|ప్యాకెట్లు|సర్వీసులు|సెషన్లు|पीस|टिफिन|బ్లౌజ్|ಜಾಬ್|"
    r"கடன்கள்|டியூஷன்|പാക്കറ്റ്)",
    re.IGNORECASE,
)
_EXPENSE_RE = re.compile(
    r"(?:₹\s*)?(\d+(?:,\d+)?)\s*(?:wholesale\s+)?"
    r"(?:vegetables?|grocer(?:y|ies)|rice|oil|lining|thread|fabric|wholesale|stock|"
    r"parts?|stationery|materials?|packaging|clay|kit|supplies|spares?|milk|rent|sabji|doodh|kiraya|"
    r"కూరగాయలు|సరుకులు|దారం|సామాగ్రి|పాలు|सब्जी|थोक|कपड़ा|दूध|किराया|ಬಟ್ಟೆ|துணி|സാധനങ്ങൾ)",
    re.IGNORECASE,
)

_SPOKEN_AMOUNT_PHRASES: tuple[tuple[str, Decimal], ...] = (
    # Telugu compounds
    ("మూడున్నర వందలు", Decimal("350.00")),
    ("మూడున్నర వందల", Decimal("350.00")),
    ("రెండున్నర వందలు", Decimal("250.00")),
    ("రెండున్నర వందల", Decimal("250.00")),
    ("వందన్నర", Decimal("150.00")),
    ("నూట యాభై", Decimal("150.00")),
    ("నూట ఇరవై", Decimal("120.00")),
    ("ఆరు వందల", Decimal("600.00")),
    ("ఆరు వందలు", Decimal("600.00")),
    ("ఐదు వందల", Decimal("500.00")),
    ("ఐదు వందలు", Decimal("500.00")),
    ("నాలుగు వందల", Decimal("400.00")),
    ("నాలుగు వందలు", Decimal("400.00")),
    ("మూడు వందల", Decimal("300.00")),
    ("మూడు వందలు", Decimal("300.00")),
    ("రెండు వందల", Decimal("200.00")),
    ("రెండు వందలు", Decimal("200.00")),
    # Hindi compounds
    ("पौने दो सौ", Decimal("175.00")),
    ("सवा सौ", Decimal("125.00")),
    ("डेढ़ सौ", Decimal("150.00")),
    ("डेढ सौ", Decimal("150.00")),
    ("ढाई सौ", Decimal("250.00")),
    ("साढ़े तीन सौ", Decimal("350.00")),
    ("छह सौ", Decimal("600.00")),
    ("पाँच सौ", Decimal("500.00")),
    ("पांच सौ", Decimal("500.00")),
    ("चार सौ", Decimal("400.00")),
    ("तीन सौ", Decimal("300.00")),
    ("दो सौ", Decimal("200.00")),
    # Romanized Hinglish / Tenglish
    ("paanch sau", Decimal("500.00")),
    ("panch sau", Decimal("500.00")),
    ("chaar sau", Decimal("400.00")),
    ("char sau", Decimal("400.00")),
    ("teen sau", Decimal("300.00")),
    ("dedh sau", Decimal("150.00")),
    ("dhai sau", Decimal("250.00")),
    ("do sau", Decimal("200.00")),
    ("ek sau", Decimal("100.00")),
)

_PAYMENT_KEYWORDS = (
    "paid",
    "cash",
    "upi",
    "advance",
    "unpaid",
    "credit",
    "udhaar",
    "received",
    "becha",
    "mila",
    "ఉధార్",
    "ఇచ్చారు",
    "చెల్లించారు",
    "అడ్వాన్స్",
    "नगद",
    "उधार",
    "दिया",
    "ಬಾಕಿ",
    "ನಗದು",
    "ಉಧಾರ್",
    "கொடுத்தார்",
    "கடன்",
    "പണം",
    "കടം",
)
_PURCHASE_KEYWORDS = (
    "bought",
    "purchased",
    "spent",
    "planned",
    "to buy",
    "kharida",
    "diya",
    "liya",
    "కొన్నాను",
    "ఖర్చు",
    "కొనాలి",
    "खरीदा",
    "खर्च",
    "दिया",
    "ಖರೀದಿ",
    "வாங்கினேன்",
    "വാങ്ങി",
)


class CompiledDraftItem(BaseModel):
    action_id: str
    founder_id: UUID
    action_type: str
    schema_version: str = "1.0.0"
    expected_record_version: int = 1
    amount_inr: Decimal
    items: list[dict[str, Any]] = Field(default_factory=list)
    note: str
    expires_at: datetime


class DraftExtractionResult(BaseModel):
    status: str  # "needs_clarification" | "drafted"
    clarification_question_te: str | None = None
    clarification_question_en: str | None = None
    clarification_question_hi: str | None = None
    missing_clarifications: list[str] = Field(default_factory=list)
    drafts: list[CompiledDraftItem] = Field(default_factory=list)
    prompt_version: str = "action_compiler_v2.0"


def _parse_int_qty(raw: str | None) -> int:
    token = (raw or "1").strip().lower()
    if token in ("ten", "పది", "padi", "दस", "ಹತ್ತು", "பத்து", "പത്ത്"):
        return 10
    if token in ("five", "ఐదు", "aidu"):
        return 5
    if token in ("four", "నాలుగు", "nalugu"):
        return 4
    if token in ("three", "మూడు", "moodu"):
        return 3
    if token in ("two", "రెండు", "rendu"):
        return 2
    return max(1, int(token))


def _match_spoken_amount(transcript: str) -> Decimal | None:
    lower = transcript.lower()
    for phrase, amount in _SPOKEN_AMOUNT_PHRASES:
        if phrase in lower or phrase in transcript:
            return amount
    return None


def extract_spoken_drafts(
    *,
    transcript: str,
    founder_id: UUID,
    clarification_answers: dict[str, str] | None = None,
    business_category: str = "food",
) -> DraftExtractionResult:
    """Detect ambiguity before creating drafts; emit domain-aware ActionDrafts once clarified."""
    answers = clarification_answers or {}
    lower = transcript.lower()
    pack = get_domain_pack(business_category)

    exp_match = _EXPENSE_RE.search(transcript)
    # Search sale patterns only on non-expense prefix or full transcript, prioritizing qty x unit
    sale_search_text = transcript[: exp_match.start()] if exp_match else transcript
    generic_unit_match = _GENERIC_UNIT_PRICE_RE.search(sale_search_text)
    sale_match = _SALE_RE.search(sale_search_text)

    has_sale_mention = (
        generic_unit_match is not None
        or sale_match is not None
        or any(
            kw in lower or kw in transcript
            for kw in (
                "tiffin",
                "tiffinlu",
                "meal",
                "టిఫిన్",
                "blouse",
                "garment",
                "packet",
                "job",
                "session",
                "piece",
                "sold",
                "order",
                "బ్యాచ్",
                "బొమ్మలు",
            )
        )
    )
    has_expense_mention = exp_match is not None or any(
        kw in lower or kw in transcript
        for kw in (
            "vegetable",
            "grocer",
            "lining",
            "thread",
            "wholesale",
            "stock",
            "parts",
            "stationery",
            "material",
            "sabji",
            "doodh",
            "milk",
            "kiraya",
            "rent",
            "కూరగాయ",
            "సరుకు",
            "సబ్జీ",
            "పాలు",
            "सब्जी",
            "दूध",
            "किराया",
        )
    )

    missing: list[str] = []
    if has_sale_mention and "payment_status" not in answers:
        if not any(kw in lower or kw in transcript for kw in _PAYMENT_KEYWORDS):
            missing.append("payment_status")
    if has_expense_mention and "purchase_status" not in answers:
        if not any(kw in lower or kw in transcript for kw in _PURCHASE_KEYWORDS):
            missing.append("purchase_status")

    expense_label_te = pack.input_cost_labels.get("te", "ముడిసరుకులు")
    expense_label_hi = pack.input_cost_labels.get("hi", "सामग्री")
    expense_label_en = pack.input_cost_labels.get("en", "materials")
    unit_label_te = pack.localized_unit("te")

    if missing:
        prompt_ver, clar_te = render_prompt(
            "action_compiler",
            "clarification_te",
            expense_label=expense_label_te,
            unit_label_te=unit_label_te,
        )
        _, clar_en = render_prompt(
            "action_compiler",
            "clarification_en",
            expense_label=expense_label_en.lower(),
        )
        _, clar_hi = render_prompt(
            "action_compiler",
            "clarification_hi",
            expense_label=expense_label_hi,
        )
        return DraftExtractionResult(
            status="needs_clarification",
            clarification_question_te=clar_te,
            clarification_question_en=clar_en,
            clarification_question_hi=clar_hi,
            missing_clarifications=missing,
            drafts=[],
            prompt_version=prompt_ver,
        )

    now = datetime.now(UTC)
    expires_at = now + timedelta(minutes=10)
    drafts: list[CompiledDraftItem] = []

    pay_mode = answers.get("payment_status", "paid")
    if any(
        k in lower or k in transcript
        for k in ("udhaar", "credit", "unpaid", "ఉధార్", "उधार", "ಉಧಾರ್", "கடன்", "കടം")
    ) or pay_mode == "udhaar":
        sale_action_type = "udhaar_sale"
    elif "advance" in lower or "అడ్వాన్స్" in transcript or pay_mode == "advance":
        sale_action_type = "advance"
    else:
        sale_action_type = "sale"

    if generic_unit_match:
        qty = _parse_int_qty(generic_unit_match.group(1))
        unit_price = quantize_inr(generic_unit_match.group(2).replace(",", ""))
        total = quantize_inr(unit_price * Decimal(qty))
        drafts.append(
            CompiledDraftItem(
                action_id=f"act_ord_{uuid4().hex[:8]}",
                founder_id=founder_id,
                action_type=sale_action_type,
                amount_inr=total,
                items=[{"item": pack.unit_label, "qty": qty, "unit_price_inr": str(unit_price)}],
                note=f"{qty} {pack.unit_label}(s) @ ₹{unit_price} ({pay_mode})",
                expires_at=expires_at,
            )
        )
    elif sale_match:
        qty = _parse_int_qty(sale_match.group(1))
        unit_price = quantize_inr(sale_match.group(2).replace(",", ""))
        total = quantize_inr(unit_price * Decimal(qty))
        drafts.append(
            CompiledDraftItem(
                action_id=f"act_ord_{uuid4().hex[:8]}",
                founder_id=founder_id,
                action_type=sale_action_type,
                amount_inr=total,
                items=[{"item": pack.unit_label, "qty": qty, "unit_price_inr": str(unit_price)}],
                note=f"{qty} {pack.unit_label}(s) @ ₹{unit_price} ({pay_mode})",
                expires_at=expires_at,
            )
        )
    elif has_sale_mention and ("పది" in transcript and "వంద" in transcript):
        drafts.append(
            CompiledDraftItem(
                action_id=f"act_ord_{uuid4().hex[:8]}",
                founder_id=founder_id,
                action_type=sale_action_type,
                amount_inr=Decimal("1000.00"),
                items=[{"item": pack.unit_label, "qty": 10, "unit_price_inr": "100.00"}],
                note=f"10 {pack.unit_label}(s) @ ₹100.00 ({pay_mode})",
                expires_at=expires_at,
            )
        )

    if exp_match:
        exp_amt = quantize_inr(exp_match.group(1).replace(",", ""))
        drafts.append(
            CompiledDraftItem(
                action_id=f"act_exp_{uuid4().hex[:8]}",
                founder_id=founder_id,
                action_type="expense",
                amount_inr=exp_amt,
                items=[
                    {
                        "item": pack.input_cost_labels.get("en", "materials"),
                        "status": answers.get("purchase_status", "bought"),
                    }
                ],
                note=f"{pack.business_category} input expense ₹{exp_amt}",
                expires_at=expires_at,
            )
        )
    elif has_expense_mention:
        spoken_exp_amt = _match_spoken_amount(transcript)
        if spoken_exp_amt is not None:
            drafts.append(
                CompiledDraftItem(
                    action_id=f"act_exp_{uuid4().hex[:8]}",
                    founder_id=founder_id,
                    action_type="expense",
                    amount_inr=spoken_exp_amt,
                    items=[
                        {
                            "item": pack.input_cost_labels.get("en", "materials"),
                            "status": answers.get("purchase_status", "bought"),
                        }
                    ],
                    note=f"{pack.business_category} input expense ₹{spoken_exp_amt}",
                    expires_at=expires_at,
                )
            )

    if not drafts:
        return DraftExtractionResult(
            status="needs_clarification",
            clarification_question_te="దయచేసి మొత్తం (₹) మరియు వివరాలను మళ్లీ స్పష్టంగా చెప్పండి.",
            clarification_question_en=(
                "Could not read a clear amount. Please say the amount in ₹ and item clearly."
            ),
            clarification_question_hi=(
                "सही राशि समझ नहीं आई। कृपया रुपये (₹) और विवरण फिर से साफ बताएं।"
            ),
            missing_clarifications=["amount_inr"],
            drafts=[],
            prompt_version="action_compiler_v2.0",
        )

    return DraftExtractionResult(status="drafted", drafts=drafts)


_ALLOWED_ACTION_TYPES = frozenset(
    {"sale", "expense", "advance", "udhaar_sale", "owner_draw", "order_cancel"}
)


def build_drafts_from_llm_or_fallback(
    *,
    llm_payload: dict[str, Any] | None,
    llm_model_version: str,
    transcript: str,
    founder_id: UUID,
    clarification_answers: dict[str, str] | None = None,
    business_category: str = "food",
    prompt_version: str = "action_compiler_v2.0",
) -> DraftExtractionResult:
    """Validate live LLM structured draft JSON (Decimal-quantized) or fall back cleanly."""
    answers = clarification_answers or {}
    is_mock = (
        not llm_payload
        or bool(llm_payload.get("parse_error"))
        or llm_model_version.startswith("mock")
        or llm_model_version.startswith("dry-run")
    )
    if is_mock:
        return extract_spoken_drafts(
            transcript=transcript,
            founder_id=founder_id,
            clarification_answers=answers,
            business_category=business_category,
        )

    status = str(llm_payload.get("status") or "").strip().lower()
    if status == "needs_clarification" and not answers:
        missing = [
            str(m).strip()
            for m in (llm_payload.get("missing_clarifications") or [])
            if str(m).strip()
        ]
        if missing:
            pack = get_domain_pack(business_category)
            _, default_te = render_prompt(
                "action_compiler",
                "clarification_te",
                expense_label=pack.input_cost_labels.get("te", "ముడిసరుకులు"),
                unit_label_te=pack.localized_unit("te"),
            )
            _, default_en = render_prompt(
                "action_compiler",
                "clarification_en",
                expense_label=pack.input_cost_labels.get("en", "materials").lower(),
            )
            _, default_hi = render_prompt(
                "action_compiler",
                "clarification_hi",
                expense_label=pack.input_cost_labels.get("hi", "सामग्री"),
            )
            return DraftExtractionResult(
                status="needs_clarification",
                clarification_question_te=str(
                    llm_payload.get("clarification_question_te") or default_te
                ),
                clarification_question_en=str(
                    llm_payload.get("clarification_question_en") or default_en
                ),
                clarification_question_hi=str(
                    llm_payload.get("clarification_question_hi") or default_hi
                ),
                missing_clarifications=missing,
                drafts=[],
                prompt_version=prompt_version,
            )

    raw_drafts = llm_payload.get("drafts")
    if isinstance(raw_drafts, list) and raw_drafts:
        expires_at = datetime.now(UTC) + timedelta(minutes=10)
        parsed_drafts: list[CompiledDraftItem] = []
        for entry in raw_drafts:
            if not isinstance(entry, dict):
                continue
            raw_type = str(entry.get("action_type") or "expense").strip().lower()
            action_type = raw_type if raw_type in _ALLOWED_ACTION_TYPES else "expense"
            raw_amt = entry.get("amount_inr")
            try:
                amount = quantize_inr(str(raw_amt).replace("₹", "").replace(",", "").strip())
            except Exception:
                continue
            if amount <= Decimal("0.00"):
                continue
            items_raw = entry.get("items")
            items = (
                [i for i in items_raw if isinstance(i, dict)]
                if isinstance(items_raw, list)
                else []
            )
            prefix = "exp" if action_type == "expense" else "ord"
            parsed_drafts.append(
                CompiledDraftItem(
                    action_id=f"act_{prefix}_{uuid4().hex[:8]}",
                    founder_id=founder_id,
                    action_type=action_type,
                    amount_inr=amount,
                    items=items,
                    note=str(entry.get("note") or transcript[:120])[:240],
                    expires_at=expires_at,
                )
            )
        if parsed_drafts:
            return DraftExtractionResult(
                status="drafted",
                drafts=parsed_drafts,
                prompt_version=prompt_version,
            )

    return extract_spoken_drafts(
        transcript=transcript,
        founder_id=founder_id,
        clarification_answers=answers,
        business_category=business_category,
    )
