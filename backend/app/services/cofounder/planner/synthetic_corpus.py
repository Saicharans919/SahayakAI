"""Server-owned allowlist of permitted synthetic developer-only planner inputs.

Replaces caller-controlled header flags: when `FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA=false`,
live outbound model requests are allowed ONLY in development/test and ONLY for exact
entries in this server-owned allowlist.
"""

from __future__ import annotations

import re
import unicodedata


def normalize_synthetic_text(text: str) -> str:
    """Normalize NFC and collapse whitespace for exact allowlist comparison."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text or "")).strip()


_RAW_PERMITTED_SYNTHETIC_DEV_INPUTS: tuple[str, ...] = (
    # Tailor (Telugu + Romanized)
    "naku blouse stitching and alterations vachu, kurnool lo home nundi start cheyali. 3 hours time undi.",
    "Correction: naa daggara friend machine borrow cheskunna ani anukunna, kani ippudu aa machine return ichanu. Naa daggara machine ledu. Capital Rs 2500 business kosam maatrame undi, loan vaddu.",
    "Nearby families adigaru kani confirmed orders levu. Local prices teliyadu.",
    # Kirana (Hindi + Hinglish)
    "mujhe chhota kirana shop kholna hai, rented space abhi confirm nahi hai. Opening cash Rs 2000 hai.",
    "Day 1 ko Rs 1800 stock dena hai, Day 2 ko Rs 700 bill dena hai, aur Day 4 ko Rs 900 mil sakta hai. Loan nahi chahiye.",
    "Main din mein 6 ghante de sakta hoon, wholesale price abhi confirm nahi hai.",
    # Dairy (English, existing operating business)
    "I already run a small dairy resale route in Warangal with Rs 600 opening cash and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 collection is expected on day 4.",
    "I deliver to nearby households for 4 hours daily. Spoilage rate and exact ward jurisdiction are unknown. I do not want a loan.",
    # Zero-capital founder (Hindi + Hinglish)
    "mere paas bilkul Rs 0 capital hai aur koi business idea nahi hai. Mujhe home cleaning aur elderly errand help aata hai, din mein 3 ghante time hai.",
    "No loan please. Local demand and pricing unknown hain.",
    # Standard EN / TE / HI option-request nudges
    "ఇప్పటి వివరాలతో నాకు రెండు స్పష్టమైన వ్యాపార మోడల్స్ చూపించండి. మిగిలినవి తెలియదుగా ఉంచండి.",
    "अभी तक की जानकारी के आधार पर दो अलग कारोबार मॉडल बताइए। बाकी जानकारी को अज्ञात रखें।",
    "Based on what I shared so far, please show me two distinct plausible business models and mark missing items as unknown.",
)

PERMITTED_SYNTHETIC_DEV_INPUTS: frozenset[str] = frozenset(
    normalize_synthetic_text(item) for item in _RAW_PERMITTED_SYNTHETIC_DEV_INPUTS
)


def is_permitted_synthetic_input(text: str) -> bool:
    """Return True strictly when text matches a server-allowlisted synthetic dev input."""
    return normalize_synthetic_text(text) in PERMITTED_SYNTHETIC_DEV_INPUTS
