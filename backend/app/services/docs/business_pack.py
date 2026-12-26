"""Single-source domain-aware Founder Business Pack generator & Draft DPR PDF builder (F05)."""

import base64
from pathlib import Path
from typing import Any

from fpdf import FPDF
from fpdf.errors import FPDFException
from pydantic import BaseModel, Field

from app.prompts.loader import render_prompt
from app.services.docs.packet_layout import _font_for
from app.services.domain_registry import get_domain_pack

DRAFT_WATERMARK = "Draft for Independent Review"


class BusinessPackSection(BaseModel):
    heading: str
    body_en: str
    body_te: str
    body_hi: str = ""


class BusinessPackManifest(BaseModel):
    founder_name: str
    business_category: str = "food"
    watermark: str = DRAFT_WATERMARK
    telugu_spoken_pitch: str
    hindi_spoken_pitch: str = ""
    english_pitch_summary: str
    sections: list[BusinessPackSection] = Field(default_factory=list)
    includes_shared_phone_warning: bool = True
    shared_phone_warning_te: str = (
        "షేర్డ్ ఫోన్ హెచ్చరిక: ఈ PDF ని డౌన్‌లోడ్ చేసిన తర్వాత ఇతరులతో ఫోన్ పంచుకునే ముందు "
        "ఫైల్‌ను సురక్షితంగా తొలగించండి."
    )
    shared_phone_warning_hi: str = (
        "साझा फ़ोन चेतावनी: यह PDF डाउनलोड करने के बाद किसी और को फ़ोन देने से पहले "
        "फ़ाइल को सुरक्षित रूप से हटा दें।"
    )
    shared_phone_warning_en: str = (
        "Shared-phone warning: Remove downloaded PDF copies before handing a shared phone "
        "to another person."
    )


class _DraftBusinessPackPDF(FPDF):
    def header(self) -> None:
        self.set_font("Helvetica", "B", 11)
        self.set_text_color(180, 83, 9)
        self.cell(
            0,
            8,
            f"SAHAYAKAI BUSINESS PACK  |  {DRAFT_WATERMARK.upper()}",
            border="B",
            new_x="LMARGIN",
            new_y="NEXT",
            align="C",
        )
        self.ln(3)

    def footer(self) -> None:
        self.set_y(-15)
        self.set_font("Helvetica", "I", 9)
        self.set_text_color(100, 100, 100)
        self.cell(
            0,
            10,
            f"{DRAFT_WATERMARK}  |  Page {self.page_no()}  |  No loan/profit guaranteed",
            align="C",
        )


def _ascii_safe(text: str) -> str:
    return (
        text.replace("₹", "Rs. ")
        .replace("—", "-")
        .replace("–", "-")
        .encode("latin-1", errors="ignore")
        .decode("latin-1")
    )


def _detect_indic_script(text: str) -> str | None:
    """Detect whether text contains Telugu or Devanagari characters."""
    for ch in text:
        code = ord(ch)
        if 0x0C00 <= code <= 0x0C7F:
            return "te"
        if 0x0900 <= code <= 0x097F:
            return "hi"
    return None


def _load_indic_font(pdf: FPDF, lang: str | None) -> tuple[str, Path] | None:
    """Register a verified embeddable Indic font if installed on this host."""
    if lang not in ("te", "hi"):
        return None
    font_path = _font_for(lang)
    if font_path is None:
        return None
    family = f"SahayakIndic_{lang}"
    try:
        if family.lower() not in pdf.fonts:
            pdf.add_font(family, fname=font_path)
        return family, font_path
    except (ImportError, OSError, ValueError, RuntimeError, FPDFException):
        return None


def render_draft_business_pack_pdf(manifest: BusinessPackManifest) -> bytes:
    """Render an auditable single-source Draft DPR PDF stamped 'Draft for Independent Review'."""
    pdf = _DraftBusinessPackPDF()
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_page()

    name_lang = _detect_indic_script(manifest.founder_name)
    name_font = _load_indic_font(pdf, name_lang)
    if name_font is not None:
        family, _ = name_font
        pdf.set_font("Helvetica", "B", 16)
        pdf.set_text_color(15, 118, 110)
        pdf.cell(0, 8, "Founder Business Pack:", new_x="LMARGIN", new_y="NEXT")
        try:
            pdf.set_text_shaping(True)
            pdf.set_font(family, "", 14)
            pdf.multi_cell(0, 8, manifest.founder_name.strip() or "Founder")
        except (FPDFException, ValueError, RuntimeError):
            pdf.set_text_shaping(False)
            pdf.set_font("Helvetica", "B", 14)
            fallback_name = _ascii_safe(manifest.founder_name).strip() or "Founder"
            pdf.cell(0, 8, fallback_name, new_x="LMARGIN", new_y="NEXT")
        finally:
            pdf.set_text_shaping(False)
    else:
        ascii_name = _ascii_safe(manifest.founder_name).strip() or "Founder"
        pdf.set_font("Helvetica", "B", 16)
        pdf.set_text_color(15, 118, 110)
        pdf.cell(
            0,
            10,
            f"Founder Business Pack: {ascii_name}",
            new_x="LMARGIN",
            new_y="NEXT",
        )

    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(185, 28, 28)
    pdf.cell(
        0,
        8,
        f"STATUS STAMP: {manifest.watermark}  |  CATEGORY: {manifest.business_category.upper()}",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.ln(2)

    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(24, 32, 38)
    pdf.cell(0, 8, "1. Spoken Pitch Summary", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 10)
    pdf.multi_cell(0, 6, _ascii_safe(manifest.english_pitch_summary))
    pdf.ln(2)

    # Render native-script pitch only when a verified shaping font is installed locally
    for pitch_lang, heading_en, pitch_text in (
        ("te", "Native Spoken Pitch (Telugu)", manifest.telugu_spoken_pitch),
        ("hi", "Native Spoken Pitch (Hindi)", manifest.hindi_spoken_pitch),
    ):
        cleaned_pitch = (pitch_text or "").strip()
        if not cleaned_pitch or _detect_indic_script(cleaned_pitch) != pitch_lang:
            continue
        loaded_pitch_font = _load_indic_font(pdf, pitch_lang)
        if loaded_pitch_font is None:
            continue
        family, _ = loaded_pitch_font
        pdf.set_font("Helvetica", "B", 10)
        pdf.set_text_color(15, 118, 110)
        pdf.cell(0, 6, heading_en, new_x="LMARGIN", new_y="NEXT")
        try:
            pdf.set_text_shaping(True)
            pdf.set_font(family, "", 10)
            pdf.set_text_color(24, 32, 38)
            pdf.multi_cell(0, 6, cleaned_pitch)
            pdf.ln(1)
        except (FPDFException, ValueError, RuntimeError):
            pass
        finally:
            pdf.set_text_shaping(False)

    pdf.ln(1)

    for idx, section in enumerate(manifest.sections, start=2):
        pdf.set_font("Helvetica", "B", 12)
        pdf.set_text_color(24, 32, 38)
        pdf.cell(0, 8, _ascii_safe(f"{idx}. {section.heading}"), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "", 10)
        pdf.multi_cell(0, 6, _ascii_safe(section.body_en))
        pdf.ln(2)

    pdf.ln(4)
    pdf.set_font("Helvetica", "I", 9)
    pdf.set_text_color(120, 53, 15)
    pdf.multi_cell(0, 5, _ascii_safe(manifest.shared_phone_warning_en))

    return bytes(pdf.output())


def build_single_source_business_pack(
    *,
    founder_name: str,
    confirmed_facts: dict[str, Any],
    competitor_count: int,
    pilot_count: int,
    latest_scenario_outputs: dict[str, Any] | None,
    business_category: str = "food",
    offering_name: str | None = None,
    render_pdf: bool = True,
) -> tuple[BusinessPackManifest, str]:
    """Assemble Business Pack strictly from confirmed founder records + optional Draft DPR PDF."""
    pack = get_domain_pack(business_category)
    resolved_offering = offering_name or pack.localized_offering("en")
    resolved_offering_hi = offering_name or pack.localized_offering("hi")

    fw = confirmed_facts.get("capital_firewall") or {}
    savings = str(fw.get("total_savings_inr", "Not confirmed yet"))
    reserve = str(fw.get("household_reserve_inr", "Not confirmed yet"))
    biz_limit = str(fw.get("business_limit_inr", "Not confirmed yet"))

    # Historical acknowledgement/tier data is retained in the founder's
    # records, but it cannot establish current compliance or permission to
    # take paid orders. Do not read it into the current-facing pack.
    if pack.requires_fssai:
        compliance_summary_en = "FSSAI registration or licence and current activity requirements need verification; paid sales are not cleared"
        compliance_summary_te = "FSSAI నమోదు లేదా లైసెన్స్, ప్రస్తుత వ్యాపార నిబంధనలు (ఇంకా నిర్ధారణ కాలేదు; అమ్మకాలకు అనుమతి నిర్ధారించలేదు)"
        compliance_summary_hi = "FSSAI पंजीकरण या लाइसेंस और काम की मौजूदा शर्तें (पुष्टि बाकी है; बिक्री की अनुमति की पुष्टि नहीं हुई)"
    else:
        compliance_summary_en = "Current activity requirements need verification; paid sales are not cleared"
        compliance_summary_te = "ప్రస్తుత వ్యాపార నిబంధనలు (ఇంకా నిర్ధారణ కాలేదు; అమ్మకాలకు అనుమతి నిర్ధారించలేదు)"
        compliance_summary_hi = "काम की मौजूदा शर्तें (पुष्टि बाकी है; बिक्री की अनुमति की पुष्टि नहीं हुई)"

    gst_tier_en = "Current applicability and requirements need verification"
    gst_tier_te = "ప్రస్తుతం వర్తించే నిబంధనలు ఇంకా నిర్ధారణ కాలేదు"
    gst_tier_hi = "मौजूदा लागू शर्तों की पुष्टि बाकी है"

    profit_str = (
        str(latest_scenario_outputs.get("actual_profit_inr", "Not simulated yet"))
        if latest_scenario_outputs
        else "Not simulated yet"
    )
    shock_str = (
        str(latest_scenario_outputs.get("shocked_plus_20_profit_inr", "Not simulated yet"))
        if latest_scenario_outputs
        else "Not simulated yet"
    )

    _, pitch_te = render_prompt(
        "business_pack",
        "pitch_te",
        founder_name=founder_name,
        domain_name_te=pack.localized_name("te"),
        offering_name=resolved_offering,
        reserve=reserve,
        biz_limit=biz_limit,
        compliance_summary_te=compliance_summary_te,
        pilot_count=pilot_count,
    )
    _, pitch_hi = render_prompt(
        "business_pack",
        "pitch_hi",
        founder_name=founder_name,
        domain_name_hi=pack.localized_name("hi"),
        offering_name_hi=resolved_offering_hi,
        reserve=reserve,
        biz_limit=biz_limit,
        compliance_summary_hi=compliance_summary_hi,
        pilot_count=pilot_count,
    )
    _, pitch_en = render_prompt(
        "business_pack",
        "pitch_en",
        founder_name=founder_name,
        domain_name_en=pack.localized_name("en"),
        offering_name=resolved_offering,
        reserve=reserve,
        savings=savings,
        biz_limit=biz_limit,
        compliance_summary_en=compliance_summary_en,
        competitor_count=competitor_count,
        pilot_count=pilot_count,
    )
    _, comp_sec_en = render_prompt(
        "business_pack",
        "compliance_section_en",
        compliance_summary_en=compliance_summary_en,
        gst_tier=gst_tier_en,
    )
    _, comp_sec_te = render_prompt(
        "business_pack",
        "compliance_section_te",
        compliance_summary_te=compliance_summary_te,
        gst_tier=gst_tier_te,
    )
    _, comp_sec_hi = render_prompt(
        "business_pack",
        "compliance_section_hi",
        compliance_summary_hi=compliance_summary_hi,
        gst_tier=gst_tier_hi,
    )

    sections = [
        BusinessPackSection(
            heading="Household Capital Firewall (Confirmed Facts)",
            body_en=(
                f"Total Savings: Rs. {savings} | Protected Household Reserve: Rs. {reserve} | "
                f"Safe Business Limit: Rs. {biz_limit}."
            ),
            body_te=(
                f"మొత్తం పొదుపు: ₹{savings} | ఇంటి రక్షణ: ₹{reserve} | "
                f"వ్యాపార పరిమితి: ₹{biz_limit}."
            ),
            body_hi=(
                f"कुल बचत: ₹{savings} | सुरक्षित घरेलू बचत: ₹{reserve} | "
                f"व्यापार सीमा: ₹{biz_limit}।"
            ),
        ),
        BusinessPackSection(
            heading="Pre-Activity Compliance & Scheme Triage",
            body_en=comp_sec_en,
            body_te=comp_sec_te,
            body_hi=comp_sec_hi,
        ),
        BusinessPackSection(
            heading="Deterministic Unit Economics & Validation Proof",
            body_en=(
                f"Archetype: {pack.economic_archetype} ({pack.unit_label}) | "
                f"Local Competitor Observations: {competitor_count} | "
                f"7-Day Pilots: {pilot_count} | "
                f"Latest Daily Net Profit (Decimal): Rs. {profit_str} | "
                f"Profit under +20% Input Cost Shock: Rs. {shock_str}."
            ),
            body_te=(
                f"వ్యాపార నమూనా: {pack.economic_archetype} ({pack.localized_unit('te')}) | "
                f"స్థానిక పోటీ విశ్లేషణలు: {competitor_count} | 7-రోజుల పైలట్లు: {pilot_count} | "
                f"తాజా రోజువారీ లాభం: ₹{profit_str} | +20% ఖర్చు పెరుగుదల తర్వాత లాభం: ₹{shock_str}."
            ),
            body_hi=(
                f"व्यापार मॉडल: {pack.localized_unit('hi')} | "
                f"स्थानीय बाज़ार जानकारी: {competitor_count} | 7-दिन के ट्रायल: {pilot_count} | "
                f"ताज़ा रोज़ाना मुनाफ़ा: ₹{profit_str} | +20% लागत बढ़ने पर मुनाफ़ा: ₹{shock_str}।"
            ),
        ),
    ]

    manifest = BusinessPackManifest(
        founder_name=founder_name,
        business_category=pack.business_category,
        watermark=DRAFT_WATERMARK,
        telugu_spoken_pitch=pitch_te,
        hindi_spoken_pitch=pitch_hi,
        english_pitch_summary=pitch_en,
        sections=sections,
    )
    if not render_pdf:
        return manifest, ""
    pdf_bytes = render_draft_business_pack_pdf(manifest)
    return manifest, base64.b64encode(pdf_bytes).decode("ascii")
