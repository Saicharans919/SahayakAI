"""Bounded one-page paper layout. Only controlled labels use the optional Indic face."""
from __future__ import annotations

import sys
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from fpdf import FPDF

# Each native label has an English equivalent in the same row on paper.
LABELS = {
    "loan": ("Loan project note", "రుణం కోసం వ్యాపార వివరాలు", "ऋण के लिए कारोबार का विवरण"),
    "registration": ("Registration checklist", "నమోదుకు సిద్ధం కావడానికి", "पंजीकरण की तैयारी"),
    "draft": ("For discussion only. Not an application or approval.", "ఇది చర్చ కోసం మాత్రమే. రుణం మంజూరు కాలేదు.", "सिर्फ़ बातचीत के लिए। यह आवेदन या मंज़ूरी नहीं है।"),
    "firewall": ("Capital firewall", "ఇంటి డబ్బు, వ్యాపార డబ్బు", "घर और कारोबार का पैसा"),
    "reserve": ("Keep for household needs", "ఇంటి కోసం పక్కన ఉంచేది", "घर के लिए अलग रखें"),
    "budget": ("Business spending cap", "వ్యాపార ఖర్చు పరిమితి", "कारोबार की खर्च सीमा"),
    "economics": ("Unit economics", "ఒక్కో యూనిట్ లెక్క", "एक इकाई का हिसाब"),
    "price": ("Selling price per unit", "ఒక్కో యూనిట్ అమ్మకం ధర", "एक इकाई की बिक्री कीमत"),
    "cost": ("Cost per unit", "ఒక్కో యూనిట్ ఖర్చు", "एक इकाई की लागत"),
    "volume": ("Expected units per day", "రోజుకు అమ్మే యూనిట్లు", "रोज़ की अनुमानित बिक्री"),
    "profit": ("Projected daily / monthly profit", "అంచనా లాభం: రోజు / నెల", "अनुमानित लाभ: दिन / महीना"),
    "emi": ("Illustrative monthly EMI cap", "నెల వాయిదా అంచనా మాత్రమే", "मासिक किस्त का अनुमान"),
    "overspend": ("Over budget: keep home savings separate.", "ఖర్చు పరిమితి దాటింది. ఇంటి డబ్బు వాడవద్దు.", "खर्च सीमा से ज़्यादा है। घर का पैसा न लगाएँ।"),
    "assumptions": ("Projections use planning assumptions, not guaranteed earnings.", "ఇవి అంచనాలు మాత్రమే. లాభానికి హామీ లేదు.", "ये अनुमान हैं। कमाई की गारंटी नहीं है।"),
    "missing": ("Not confirmed", "నిర్ధారణ లేదు", "पुष्टि नहीं हुई"),
    "referral": ("Where to ask", "ఎవరిని అడగాలి?", "कहाँ पूछें?"),
    "visit": ("Check the address and opening hours before travel.", "వెళ్లే ముందు చిరునామా, సమయం అడగండి.", "जाने से पहले पता और समय पूछें।"),
    "safety": ("Protect yourself", "మోసాల నుంచి జాగ్రత్త", "धोखाधड़ी से बचें"),
    "noid": ("Never share an OTP or PIN or pay for promised approval.", "ఓటీపీ, పిన్ చెప్పవద్దు. హామీ పేరుతో డబ్బు ఇవ్వవద్దు.", "ओटीपी या पिन न बताएँ। मंज़ूरी के वादे पर पैसे न दें।"),
    "bring": ("What to bring", "ఏం తీసుకెళ్లాలి?", "क्या साथ लाएँ?"),
    "docs": ("Bring your business summary and ask which originals are needed.", "వ్యాపార వివరాలు తీసుకెళ్లి అసలు పత్రాలు ఏవో అడగండి.", "कारोबार का विवरण लें और पूछें कि कौन से मूल कागज़ चाहिए।"),
    "free": ("Udyam registration is free. Use the official portal.", "ఉద్యమ్ నమోదు ఉచితం. అధికారిక సైట్ వాడండి.", "उद्यम पंजीकरण मुफ़्त है। सरकारी पोर्टल ही इस्तेमाल करें।"),
    "food": ("Food business only: check the applicable tier with FoSCoS.", "ఆహార వ్యాపారానికి వర్తించే నమోదు రకాన్ని ఫోస్కోస్‌లో చూడండి.", "खाद्य कारोबार के लिए लागू श्रेणी फ़ॉस्कॉस पर जाँचें।"),
}

_INK = (29, 48, 45)
_TEAL = (13, 83, 74)
_PAPER = (242, 246, 241)
_WARN = (250, 239, 221)


def _candidate_faces(lang: str):
    # No lookup in CWD, user input, remote resources or arbitrary font directories.
    name = "NotoSansTelugu" if lang == "te" else "NotoSansDevanagari"
    for directory in (Path(__file__).resolve().parents[2] / "assets/fonts",
                      Path(__file__).resolve().parents[3] / "assets/fonts",
                      Path("/usr/share/fonts/truetype/noto"), Path("/usr/share/fonts/opentype/noto")):
        for suffix in ("-Regular.ttf", "-Regular.otf", "[wdth,wght].ttf"):
            yield directory / (name + suffix)
    if sys.platform == "win32":
        yield Path("C:/Windows/Fonts/Nirmala.ttc")


@lru_cache(maxsize=2)
def _font_for(lang: str) -> Path | None:
    """Require exact glyph coverage, shaping data and PDF embedding permission."""
    if lang not in ("te", "hi"):
        return None
    try:
        import uharfbuzz  # noqa: F401
        from fontTools.ttLib import TTFont, TTLibError
    except ImportError:
        return None
    idx = 1 if lang == "te" else 2
    chars = {ord(c) for row in LABELS.values() for c in row[idx] if ord(c) > 127}
    for path in _candidate_faces(lang):
        try:
            if not path.is_file():
                continue
            with TTFont(str(path), fontNumber=0, lazy=True) as face:
                # Restricted license, no subsetting or bitmap-only: do not embed.
                if not face["OS/2"].fsType & 0x0302 and "GSUB" in face and chars.issubset(face.getBestCmap() or {}):
                    return path
        except (OSError, KeyError, TTLibError, ValueError):
            continue
    return None


class Sheet:
    def __init__(self, doc: FPDF, lang: str):
        from fpdf.errors import FPDFException
        self.doc = doc
        self.lang = lang
        self.native = False
        face = _font_for(lang)
        if face:
            try:
                doc.add_font("Local", fname=face)
                doc.set_text_shaping(True)
                self.native = True
            except (ImportError, OSError, ValueError, RuntimeError, FPDFException):
                self.native = False
        doc.set_auto_page_break(False)
        doc.set_margins(14, 14, 14)
        doc.add_page()

    def text(self, x: float, y: float, w: float, text: str, size: float = 10, *,
             native: bool = False, bold: bool = False, color=_INK, align="L"):
        d = self.doc
        is_native = self.native and native
        d.set_text_shaping(is_native)
        d.set_font("Local" if is_native else "Helvetica", style="B" if bold and not is_native else "", size=size)
        # Scale only bounded, controlled strings, never ellipsize a monetary amount.
        while size > 7 and d.get_string_width(text) > w - 2:
            size -= 0.5
            d.set_font_size(size)
        if d.get_string_width(text) > w - 2:
            raise ValueError("Text does not fit the printable field.")
        d.set_xy(x, y)
        d.set_text_color(*color)
        d.cell(w, 7, text=text, align=align)

    def band(self, y: float, key: str, *, warning: bool = False):
        self.doc.set_fill_color(*(_WARN if warning else _PAPER))
        self.doc.rect(14, y, 182, 9, style="F")
        self.text(16, y + 1, 84, LABELS[key][0], 11, bold=True, color=_TEAL)
        if self.native:
            self.text(100, y + 1, 93, self.local(key), 11, native=True, color=_TEAL, align="R")

    def local(self, key: str) -> str:
        return LABELS[key][1 if self.lang == "te" else 2]

    def pair(self, y: float, key: str, *, compact: bool = False):
        self.text(15, y, 179, LABELS[key][0], 9.5)
        if self.native and not compact:
            self.text(15, y + 5.5, 179, self.local(key), 10.5, native=True)

    def metric(self, y: float, key: str, value: str | None):
        self.text(15, y, 65, LABELS[key][0], 9)
        if self.native:
            self.text(80, y, 62, self.local(key), 9.5, native=True)
        self.text(142, y, 52, value if value is not None else (self.local("missing") if self.native else "Not confirmed"),
                  9, native=self.native and value is None, bold=value is not None, align="R")
        self.doc.set_draw_color(220, 227, 221)
        self.doc.line(15, y + 7.5, 195, y + 7.5)
