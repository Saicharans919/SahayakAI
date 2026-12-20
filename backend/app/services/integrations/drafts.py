"""Founder-reviewed local preparation only; no network, storage, or model access."""

from decimal import Decimal
import re
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, StrictBool

T = TypeVar("T")
Lang = Literal["en", "te", "hi"]
Operation = Literal["voice_recognize", "voice_synthesize", "ondc_catalog_draft",
                    "upi_receipt_parse", "jansamarth_prep", "udyam_prep"]
BusinessKey = Literal["home_tiffin", "mushroom_farming", "home_tuition"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class IntegrationAdapterResult(StrictModel, Generic[T]):
    mode: Literal["sandbox", "live"] = "sandbox"
    operation: Operation
    status: Literal["not_configured", "draft", "prepared", "completed", "unavailable"]
    warnings: list[str] = Field(default_factory=list)
    payload: T | None = None


class CatalogDraftRequest(StrictModel):
    business_key: BusinessKey
    approved: StrictBool
    price_inr: str | None = Field(default=None, max_length=14,
                                  pattern=r"^(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,2})?$")
    hide_amounts: StrictBool = False
    language_code: Lang = "en"


class CatalogDraftPayload(StrictModel):
    track: Literal["retail", "education_local"]
    business_key: BusinessKey
    name: str
    spec_version: str | None = None
    domain: str | None = None
    draft: dict
    missing: list[str]
    validated: Literal[False] = False
    published: Literal[False] = False


class CatalogDraftResult(IntegrationAdapterResult[CatalogDraftPayload]):
    operation: Literal["ondc_catalog_draft"] = "ondc_catalog_draft"


class ReceiptPreviewRequest(StrictModel):
    pasted_text: str = Field(min_length=1, max_length=1800, repr=False)
    consent: StrictBool
    hide_amounts: StrictBool = False
    language_code: Lang = "en"


class ReceiptDraft(StrictModel):
    direction: Literal["credit", "debit", "refund"]
    amount_inr: str
    currency: Literal["INR"] = "INR"
    requires_confirmation: Literal[True] = True
    verified: Literal[False] = False


class ReceiptPreviewResult(IntegrationAdapterResult[ReceiptDraft]):
    operation: Literal["upi_receipt_parse"] = "upi_receipt_parse"


class PortalPrepRequest(StrictModel):
    portal: Literal["jansamarth", "udyam"]
    language_code: Lang = "en"


class PortalPrep(StrictModel):
    url: str
    checklist: list[str]
    submitted: Literal[False] = False


class PortalPrepResult(IntegrationAdapterResult[PortalPrep]):
    operation: Literal["jansamarth_prep", "udyam_prep"]


def _t(lang: Lang, en: str, te: str, hi: str) -> str:
    return {"en": en, "te": te, "hi": hi}[lang]


def _hidden(lang: Lang) -> str:
    return _t(lang, "Amounts are hidden. This action is off.",
              "మొత్తాలు దాచబడ్డాయి. ఈ పని ఇప్పుడు చేయలేరు.",
              "रकम छिपी है। अभी यह काम बंद है।")


def prepare_catalog(req: CatalogDraftRequest) -> CatalogDraftResult:
    lang = req.language_code
    if req.hide_amounts or not req.approved:
        reason = _hidden(lang) if req.hide_amounts else _t(
            lang, "Confirm the offering before making a draft.", "ముందు మీ సరుకు లేదా సేవను నిర్ధారించండి.",
            "पहले अपने सामान या सेवा की पुष्टि करें।")
        return CatalogDraftResult(status="unavailable", warnings=[reason])
    names = {
        "home_tiffin": ("Home-cooked tiffin", "ఇంటి టిఫిన్", "घर का टिफिन"),
        "mushroom_farming": ("Cultivated mushrooms", "పండించిన పుట్టగొడుగులు", "उगाए हुए मशरूम"),
        "home_tuition": ("Home tuition", "ఇంటి ట్యూషన్", "घर पर ट्यूशन"),
    }
    name = _t(lang, *names[req.business_key])
    price = format(Decimal(req.price_inr), ".2f") if req.price_inr is not None else None
    education = req.business_key == "home_tuition"
    domain = None if education else ("ONDC:RET11" if req.business_key == "home_tiffin" else "ONDC:RET10")
    # A partial working document, NOT a network on_search message. No invented IDs,
    # seller address/license, claimed stock, fulfillment, course duration or terms.
    item = {"descriptor": {"name": name}}
    if price is not None:
        item["price"] = {"currency": "INR", "value": price}
    if education:
        draft = {"course": item}
        missing = ["audience", "duration", "teaching_mode", "applicable_education_schema"]
    else:
        draft = {"context": {"domain": domain, "core_version": "1.2.0"},
                 "message": {"catalog": {"bpp/providers": [{"items": [item]}]}}}
        missing = ["operator_onboarding", "seller_and_item_identifiers", "verified_category",
                   "permitted_service_area", "quantity_and_unit", "fulfillment_terms",
                   "applicable_food_declarations", "official_schema_validation"]
    if price is None:
        missing.insert(0, "confirmed_price")
    warning = _t(lang, "Local draft only. Not validated or published.",
                 "ఇది మీ ముసాయిదా మాత్రమే. తనిఖీ లేదా ప్రచురణ కాలేదు.",
                 "यह सिर्फ़ मसौदा है। इसकी जाँच या प्रकाशन नहीं हुआ है।")
    return CatalogDraftResult(status="draft", warnings=[warning], payload=CatalogDraftPayload(
        track="education_local" if education else "retail", business_key=req.business_key, name=name,
        domain=domain, spec_version=None if education else "1.2.0", draft=draft, missing=missing))


# Match a whole currency token. Refuse malformed groupings, signs, exponents
# and unmarked numbers; a transaction reference, balance or OTP is never an amount.
_CURRENCY = r"(?:₹|(?<![A-Za-z])(?:INR|Rs\.?)(?![A-Za-z]))"
_PREFIX = re.compile(_CURRENCY + r"\s*([^\s;:!?/]+)", re.I)
_MONEY = re.compile(r"(?:0|[1-9][0-9]{0,7}|[1-9][0-9]{0,2}(?:,[0-9]{3})+|[1-9][0-9]?(?:,[0-9]{2})*,[0-9]{3})(?:\.[0-9]{1,2})?$")
_DIRECTION = {
    "credit": re.compile(r"\b(?:credited|received)\b|जमा हुए|जमा हुआ|జమ అయింది", re.I),
    "debit": re.compile(r"\b(?:debited|paid|sent)\b|कटे|भुगतान हुआ|చెల్లించబడింది", re.I),
    "refund": re.compile(r"\b(?:refunded|reversed)\b|वापस आए|తిరిగి వచ్చాయి", re.I),
}
_UNCERTAIN = re.compile(
    r"\b(?:pending|processing|failed|declined|unsuccessful|request(?:ed)?|OTP|PIN|password|collect|"
    r"balance|limit|mandate|scheduled|not|will|due)\b|लंबित|असफल|अनुरोध|విఫలం|పెండింగ్", re.I)


def parse_receipt(req: ReceiptPreviewRequest) -> ReceiptPreviewResult:
    lang = req.language_code
    if req.hide_amounts or not req.consent:
        return ReceiptPreviewResult(status="unavailable", warnings=[_hidden(lang) if req.hide_amounts else _t(
            lang, "Permission is needed to preview pasted text.", "మీరు అనుమతిస్తేనే ఈ వచనం చూస్తాం.",
            "आपकी अनुमति मिलने पर ही इस संदेश का मसौदा बनेगा।")])
    raw = req.pasted_text
    tokens = _PREFIX.findall(raw)
    directions = [k for k, p in _DIRECTION.items() if p.search(raw)]
    # A customary 'Rs. 20.00.' trailing sentence stop is allowed; a second dot is not.
    token = tokens[0].removesuffix(".") if len(tokens) == 1 else ""
    ok = (len(directions) == 1 and len(re.findall(_CURRENCY, raw, re.I)) == 1
          and _MONEY.fullmatch(token) is not None and not _UNCERTAIN.search(raw))
    amount = Decimal(token.replace(",", "")) if ok else Decimal("0")
    if not ok or not (0 < amount <= Decimal("99999999.99")):
        return ReceiptPreviewResult(status="unavailable", warnings=[_t(
            lang, "Cannot tell the transaction amount and direction. Enter them yourself.",
            "ఎంత, వచ్చిందా వెళ్లిందా స్పష్టంగా లేదు. మీరే నమోదు చేయండి.",
            "रकम और पैसे आए या गए, यह साफ़ नहीं है। खुद दर्ज करें।")])
    return ReceiptPreviewResult(status="draft", warnings=[_t(lang,
        "Check your bank history. Nothing has been verified or saved.",
        "మీ బ్యాంకు చరిత్రలో చూసుకోండి. ఏదీ నిర్ధారించలేదు, సేవ్ చేయలేదు.",
        "अपने बैंक में जाँचें। अभी कुछ सत्यापित या सेव नहीं हुआ है।")],
        payload=ReceiptDraft(direction=directions[0], amount_inr=format(amount, ".2f")))


# JanSamarth destination: Press Information Bureau, release PRID=2247026.
def prepare_portal(req: PortalPrepRequest) -> PortalPrepResult:
    lang = req.language_code
    udyam = req.portal == "udyam"
    info = (_t(lang, "Keep your business type and activity details ready.",
               "మీ వ్యాపారం రకం, చేసే పని వివరాలు సిద్ధం చేసుకోండి.",
               "व्यवसाय का प्रकार और काम की जानकारी तैयार रखें।") if udyam else
            _t(lang, "Keep your business plan and the reason for borrowing ready.",
               "వ్యాపార ప్రణాళిక, అప్పు ఎందుకో సిద్ధం చేసుకోండి.",
               "अपनी व्यवसाय योजना और ऋण की ज़रूरत की वजह तैयार रखें।"))
    return PortalPrepResult(operation="udyam_prep" if udyam else "jansamarth_prep", status="prepared",
        warnings=[_t(lang, "Nothing has been submitted.", "ఏమీ సమర్పించలేదు।", "कुछ जमा नहीं हुआ है।")],
        payload=PortalPrep(url=("https://udyamregistration.gov.in/" if udyam
                           else "https://www.jansamarth.in/"),
            checklist=[info, _t(lang, "Use the official site. Do not share personal IDs or OTPs here.",
                 "అధికారిక సైట్‌నే వాడండి. ఇక్కడ గుర్తింపు నంబర్లు లేదా OTP చెప్పవద్దు.",
                 "आधिकारिक साइट ही खोलें। यहाँ पहचान संख्या या OTP न दें।")]))
