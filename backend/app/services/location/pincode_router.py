"""PIN-based enquiry routing, not geocoding or a decision on scheme eligibility.

Curated 'rural_aspirational' is the product's referral track, not a determination
that every address in a postal district is rural. Office cards without a verified
street address are explicitly marked as searches. Never invent a contact number.
"""
from __future__ import annotations

import re
from collections import OrderedDict
from typing import Any, Literal
from urllib.parse import quote_plus

import httpx

from app.core.language import normalize_short_lang
from app.schemas.domain import (
    CoFounderLocalOffice,
    CoFounderOfficeLocatorProposal,
    CoFounderPortalLink,
)

AreaType = Literal["metro", "rural_aspirational", "unknown"]
OfficeType = Literal["dic", "lead_bank", "csc_meeseva", "municipal", "rseti", "bank_mitra", "block_office"]
PRIMARY_PINCODES = ("500020", "110001", "400001", "504293", "271831", "823001")
_PINCODE_RE = re.compile(r"(?<!\d)([1-9][0-9]{5})(?!\d)")
_CURRENCY_BEFORE_RE = re.compile(r"(?:₹|rs\.?|inr|రూ\.?|रु\.?)\s*$", re.IGNORECASE)
_CACHE_MAX = 256
_POSTAL_CACHE: OrderedDict[str, dict[str, str]] = OrderedDict()

_POSTAL_PREFIX_STATE: dict[str, tuple[str, str]] = {
    "11": ("Delhi", "New Delhi"),
    "12": ("Haryana", "Gurugram / Faridabad"),
    "13": ("Haryana", "Ambala / Karnal"),
    "14": ("Punjab", "Ludhiana / Amritsar"),
    "15": ("Punjab", "Bathinda / Ferozepur"),
    "16": ("Chandigarh", "Chandigarh"),
    "17": ("Himachal Pradesh", "Shimla"),
    "18": ("Jammu & Kashmir", "Jammu"),
    "19": ("Jammu & Kashmir", "Srinagar"),
    "20": ("Uttar Pradesh", "Noida / Ghaziabad"),
    "21": ("Uttar Pradesh", "Prayagraj"),
    "22": ("Uttar Pradesh", "Lucknow"),
    "23": ("Uttar Pradesh", "Varanasi"),
    "24": ("Uttar Pradesh", "Meerut / Dehradun"),
    "25": ("Uttar Pradesh", "Meerut"),
    "26": ("Uttarakhand", "Dehradun / Nainital"),
    "27": ("Uttar Pradesh", "Gorakhpur"),
    "28": ("Uttar Pradesh", "Agra / Jhansi"),
    "30": ("Rajasthan", "Jaipur"),
    "31": ("Rajasthan", "Udaipur"),
    "32": ("Rajasthan", "Kota"),
    "33": ("Rajasthan", "Bikaner"),
    "34": ("Rajasthan", "Jodhpur"),
    "36": ("Gujarat", "Rajkot"),
    "37": ("Gujarat", "Bhuj"),
    "38": ("Gujarat", "Ahmedabad / Gandhinagar"),
    "39": ("Gujarat", "Surat / Vadodara"),
    "40": ("Maharashtra", "Mumbai"),
    "41": ("Maharashtra", "Pune"),
    "42": ("Maharashtra", "Nashik"),
    "43": ("Maharashtra", "Aurangabad"),
    "44": ("Maharashtra", "Nagpur"),
    "45": ("Madhya Pradesh", "Indore"),
    "46": ("Madhya Pradesh", "Bhopal"),
    "47": ("Madhya Pradesh", "Gwalior"),
    "48": ("Madhya Pradesh", "Jabalpur"),
    "49": ("Chhattisgarh", "Raipur"),
    "50": ("Telangana", "Hyderabad Region"),
    "51": ("Andhra Pradesh", "Tirupati / Anantapur"),
    "52": ("Andhra Pradesh", "Vijayawada / Guntur"),
    "53": ("Andhra Pradesh", "Visakhapatnam"),
    "56": ("Karnataka", "Bengaluru"),
    "57": ("Karnataka", "Mysuru / Mangaluru"),
    "58": ("Karnataka", "Hubballi / Belagavi"),
    "59": ("Karnataka", "Belagavi"),
    "60": ("Tamil Nadu", "Chennai"),
    "61": ("Tamil Nadu", "Thanjavur / Tiruchirappalli"),
    "62": ("Tamil Nadu", "Madurai"),
    "63": ("Tamil Nadu", "Vellore / Salem"),
    "64": ("Tamil Nadu", "Coimbatore"),
    "67": ("Kerala", "Kozhikode"),
    "68": ("Kerala", "Ernakulam / Kochi"),
    "69": ("Kerala", "Thiruvananthapuram"),
    "70": ("West Bengal", "Kolkata"),
    "71": ("West Bengal", "Howrah / Bardhaman"),
    "72": ("West Bengal", "Kharagpur / Paschim Medinipur"),
    "73": ("West Bengal", "Siliguri"),
    "74": ("West Bengal", "North 24 Parganas"),
    "75": ("Odisha", "Bhubaneswar"),
    "76": ("Odisha", "Cuttack / Sambalpur"),
    "77": ("Odisha", "Rourkela"),
    "78": ("Assam", "Guwahati"),
    "79": ("North-East Region", "Shillong / Imphal / Agartala"),
    "80": ("Bihar", "Patna"),
    "81": ("Bihar", "Bhagalpur"),
    "82": ("Bihar", "Gaya"),
    "83": ("Jharkhand", "Ranchi"),
    "84": ("Bihar", "Muzaffarpur"),
    "85": ("Bihar", "Purnia"),
}


def _maps_url(query: str) -> str:
    return f"https://www.google.com/maps/search/?api=1&query={quote_plus(query)}"


def _pick(lang: str, te: str, hi: str, en: str) -> str:
    return te if lang == "te" else (hi if lang == "hi" else en)



_RURAL: AreaType = "rural_aspirational"
_METRO: AreaType = "metro"
_UNKNOWN: AreaType = "unknown"

# PINs identify a postal service area only. Queried maps are not verified pins.
# Values use the existing public CURATED_PINCODES shape; location.state is
# intentionally canonical English for comparisons in the policy evaluator.
_CURATED_AREAS: dict[str, tuple[str, str, str, AreaType]] = {
    "500020": ("Musheerabad / RTC X Roads", "Hyderabad", "Telangana", _METRO),
    "500037": ("Balanagar", "Medchal-Malkajgiri", "Telangana", _METRO),
    "500081": ("Madhapur / HITEC City", "Rangareddy", "Telangana", _METRO),
    "500060": ("Dilsukhnagar / LB Nagar", "Rangareddy", "Telangana", _METRO),
    "110001": ("Connaught Place / New Delhi GPO", "New Delhi", "Delhi", _METRO),
    "400001": ("Fort / Mumbai GPO", "Mumbai City", "Maharashtra", _METRO),
    "504293": ("Asifabad", "Kumuram Bheem Asifabad", "Telangana", _RURAL),
    "271831": ("Bhinga", "Shravasti", "Uttar Pradesh", _RURAL),
    "823001": ("Gaya Head Post Office area", "Gaya", "Bihar", _RURAL),
}
_ROLE = {
    "dic": ("జిల్లా పరిశ్రమల కార్యాలయం", "ज़िला उद्योग कार्यालय", "District industries office"),
    "lead_bank": ("జిల్లా లీడ్ బ్యాంకు", "ज़िला अग्रणी बैंक", "Lead district bank"),
    "csc_meeseva": ("ప్రజా సేవా కేంద్రం", "जन सेवा केंद्र", "Common Service Centre"),
    "municipal": ("పురపాలక కార్యాలయం", "नगर निकाय कार्यालय", "Municipal office"),
    "rseti": ("గ్రామీణ స్వయం ఉపాధి శిక్షణ కేంద్రం", "ग्रामीण स्वरोज़गार प्रशिक्षण केंद्र", "Rural Self Employment Training Institute"),
    "bank_mitra": ("బ్యాంకు మిత్ర", "बैंक मित्र", "Bank Mitra"),
    "block_office": ("మండల అభివృద్ధి కార్యాలయం", "ब्लॉक विकास कार्यालय", "Block development / livelihoods mission office"),
}
_PURPOSE = {
    "dic": ("వ్యాపార నమోదు, జిల్లా పరిశ్రమల సహాయం గురించి అడగండి.", "व्यवसाय पंजीकरण और ज़िला उद्योग सुविधाओं के बारे में पूछें।", "Ask about registration and district business support."),
    "lead_bank": ("మీ దరఖాస్తును చూసే స్థానిక బ్యాంకు శాఖ వివరాలు అడగండి.", "आवेदन देखने वाली स्थानीय बैंक शाखा का पता पूछें।", "Identify the branch that can review your application."),
    "csc_meeseva": ("అధికారిక దరఖాస్తు విధానం తెలుసుకోండి. గుర్తింపు వివరాలు ఇక్కడ నమోదు చేయవద్దు.", "सरकारी आवेदन की प्रक्रिया पूछें। यहाँ पहचान संख्या न भरें।", "Ask about the official application process; do not enter ID numbers here."),
    "municipal": ("స్థానిక అనుమతులు, వీధి వ్యాపార ధ్రువీకరణ గురించి అడగండి.", "स्थानीय अनुमति और वेंडिंग प्रमाणपत्र की जानकारी लें।", "Check local permits and vending certification."),
    "rseti": ("కోర్సు ఉందా, ఫీజు ఎంత, వసతి ఉందా, ఎవరు చేరవచ్చు అని అడగండి.", "पूछें कि कोई कोर्स खुला है या नहीं, खर्च कितना है, रहने की सुविधा है या नहीं और कौन जुड़ सकता है।", "Ask whether a course is open, what it costs, whether lodging is available and who can apply."),
    "bank_mitra": ("సంబంధిత బ్యాంకు శాఖను గుర్తించడంలో సహాయం అడగండి.", "संबंधित बैंक शाखा ढूँढ़ने में मदद लें।", "Ask for the relevant bank branch; this is not a sanctioning desk."),
    "block_office": ("మహిళా సంఘం, సంఘం ద్వారా బ్యాంకు రుణం గురించి అడగండి.", "महिला समूह और समूह के ज़रिए बैंक ऋण की प्रक्रिया पूछें।", "Ask the livelihoods mission about a women's SHG and bank linkage."),
}

_REGION_PORTAL = {
    "Telangana": "https://www.telangana.gov.in/",
    "Andhra Pradesh": "https://www.ap.gov.in/",
    "Delhi": "https://industries.delhi.gov.in/industries/contact-us",
    "Maharashtra": "https://mumbaicity.gov.in/",
    "Uttar Pradesh": "https://uttarpradesh.s3waas.gov.in/",
    "Bihar": "https://bihar.s3waas.gov.in/",
}
_UDYAM = "https://udyamregistration.gov.in/"
_SHG = "https://ncs.gov.in/deenDayalAntyodayScheme"
_RSETI = "https://ncs.gov.in/ruralSelfEmploymentScheme"
_GST = "https://gstcouncil.gov.in/node/4096"

# Known addresses are optional; the default is an honest directory/search card,
# never a made-up branch. Sources are attached to the corresponding cards.
_CONTACTS = {
    ("500020", "dic"): ("DIC Hyderabad", "Beside Lepakshi, Musheerabad, Hyderabad", "https://ipass.telangana.gov.in/Industries/keyContacts1.aspx"),
    ("110001", "dic"): ("Office of the Commissioner of Industries", "419 FIE, Udyog Sadan, Patparganj, Delhi 110092", "https://industries.delhi.gov.in/industries/contact-us"),
    ("504293", "municipal"): ("Asifabad Municipality", "Hudco Colony, Asifabad, Telangana 504293", "https://asifabadmunicipality.telangana.gov.in/asifabad/contact"),
    ("823001", "rseti"): ("Punjab National Bank RSETI, Gaya", "", "https://ncs.gov.in/ruralSelfEmploymentScheme"),
    # Official public directory entry points only: no exact address or phone
    # and no claim that a PIN establishes city/mandal office coverage.
    ("518001", "dic"): ("", "", "https://kurnool.ap.gov.in/industries/"),
    ("518001", "municipal"): ("", "", "https://kurnool.cdma.ap.gov.in/ulbprofile/kurnool/services/"),
}
# Public DIC office addresses, copied verbatim from the original repo snapshot.
# Confirm opening hours and address with the district office before travelling.
_REPO_DIC_ADDRESSES = {
    "500020": "RTC Cross Roads, Musheerabad Main Rd, Zamistanpur, Hyderabad – 500020",
    "500037": "Beside SISI Complex, Narsapur X Road, Balanagar, Hyderabad – 500037",
    "500081": "Room S-31, Integrated District Office Complex, Kongara Kalan, Rangareddy",
    "500060": "Room S-31, Integrated District Office Complex, Kongara Kalan, Rangareddy",
}
# Public SLBC district lead-office landlines, not branch or personal numbers.
# Source: https://telanganaslbc.com/details-of-lead-bank.aspx
_SLBC_DISTRICT_LANDLINES = {
    "500020": "040-29564228",
    "500037": "040-23159799",
    "500081": "040-29550492",
    "500060": "040-29550492",
}

_RURAL_ROLES = ("block_office", "rseti", "lead_bank", "csc_meeseva", "dic", "municipal")
_METRO_ROLES = ("dic", "lead_bank", "csc_meeseva", "municipal")

def _contact(pin: str, role: str, district: str, state: str) -> dict[str, str]:
    region = _REGION_PORTAL.get(state, "https://www.india.gov.in/")
    portal = {"rseti": _RSETI, "block_office": _SHG}.get(role, region)
    name, address, portal = _CONTACTS.get((pin, role), ("", "", portal))
    if role == "dic":
        address = _REPO_DIC_ADDRESSES.get(pin, address)
    phone = _SLBC_DISTRICT_LANDLINES.get(pin, "") if role == "lead_bank" else ""
    query = address if address else f"{name or _ROLE[role][2]} {district} {state}"
    if not address and role == "csc_meeseva":
        query += " " + pin
    return {"office_type": role, "name": name, "address": address, "phone": phone, "maps_query": query, "portal_url": portal}

CURATED_PINCODES: dict[str, dict[str, Any]] = {
    pin: {"locality": locality, "district": district, "state": state, "area_type": area,
          "offices": [_contact(pin, role, district, state)
                      for role in (_RURAL_ROLES if area == _RURAL else _METRO_ROLES)]}
    for pin, (locality, district, state, area) in _CURATED_AREAS.items()
}

def _role_label(office_type: str, lang: str) -> str:
    return _pick(lang, *_ROLE[office_type])


def _purpose_note(office_type: str, lang: str) -> str:
    return _pick(lang, *_PURPOSE[office_type])

def extract_pincode(text: str) -> str | None:
    """Extract a valid 6-digit Indian PIN code while ignoring rupee amounts like ₹500000."""
    if not text:
        return None
    for match in _PINCODE_RE.finditer(text):
        prefix = text[max(0, match.start() - 12) : match.start()]
        if _CURRENCY_BEFORE_RE.search(prefix):
            continue
        candidate = match.group(1)
        if candidate[0] in "123456789":
            return candidate
    return None


def _cache_get(pincode: str) -> dict[str, str] | None:
    hit = _POSTAL_CACHE.get(pincode)
    if hit is not None:
        _POSTAL_CACHE.move_to_end(pincode)
    return hit


def _cache_put(pincode: str, data: dict[str, str]) -> None:
    _POSTAL_CACHE[pincode] = data
    _POSTAL_CACHE.move_to_end(pincode)
    while len(_POSTAL_CACHE) > _CACHE_MAX:
        _POSTAL_CACHE.popitem(last=False)


async def _lookup_india_post(pincode: str) -> dict[str, str] | None:
    cached = _cache_get(pincode)
    if cached is not None:
        return cached
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(f"https://api.postalpincode.in/pincode/{pincode}")
            resp.raise_for_status()
            payload = resp.json()
            if (
                isinstance(payload, list)
                and payload
                and isinstance(payload[0], dict)
                and payload[0].get("Status") == "Success"
            ):
                offices = payload[0].get("PostOffice") or []
                if offices and isinstance(offices[0], dict):
                    po = offices[0]
                    info = {
                        "locality": str(po.get("Name") or pincode).strip(),
                        "district": str(po.get("District") or "").strip(),
                        "state": str(po.get("State") or "").strip(),
                    }
                    if info["state"]:
                        _cache_put(pincode, info)
                        return info
    except (httpx.HTTPError, ValueError, TypeError, KeyError, IndexError):
        return None
    return None



def _valid_pin(pincode: str | None) -> str | None:
    pin = (pincode or "").strip()
    return pin if re.fullmatch(r"[1-9][0-9]{5}", pin) else None


def get_confirmed_pincode_state(pincode: str | None) -> str | None:
    """Return a curated or previously looked-up postal state; never infer from a prefix."""
    pin = _valid_pin(pincode)
    if pin is None:
        return None
    cur = _CURATED_AREAS.get(pin)
    if cur:
        return cur[2]
    cached = _cache_get(pin)
    return (cached.get("state") or None) if cached else None


def get_pincode_metadata(pincode: str | None) -> tuple[str, AreaType]:
    """Synchronous triage: curated record, prior lookup, then approximate prefix.

    An empty state means unknown. Uncurated PINs honestly return 'unknown'
    (Blueprint v3 LOC-01/02) instead of assuming 'metro'.
    """
    pin = _valid_pin(pincode)
    if not pin:
        return "", _UNKNOWN
    cur = _CURATED_AREAS.get(pin)
    if cur:
        return cur[2], cur[3]
    cached = _cache_get(pin)
    if cached and cached.get("state"):
        return cached["state"], _UNKNOWN
    return _POSTAL_PREFIX_STATE.get(pin[:2], ("", ""))[0], _UNKNOWN


def _area_guidance(area: AreaType, lang: str, *, curated: bool, user_hint: bool = False) -> str:
    if user_hint:
        if area == _RURAL:
            return _pick(lang, "మీరు చెప్పిన గ్రామీణ ప్రాంతం ఆధారంగా ఈ సంప్రదింపు వివరాలు ఇస్తున్నాం. వెళ్లే ముందు మీ వ్యాపారం ఉన్న చోటుకు ఈ కార్యాలయం సేవలు అందిస్తుందో అడగండి.", "आपने गाँव का इलाका बताया है, इसलिए ये ग्रामीण सेवाओं के संपर्क हैं। जाने से पहले अपनी काम की जगह के लिए कार्यालय का सेवा क्षेत्र जाँचें।", "These rural-service referrals use the area you supplied. Confirm the office covers your business address before travelling.")
        return _pick(lang, "మీరు చెప్పిన పట్టణ ప్రాంతం ఆధారంగా ఈ కార్యాలయాల వివరాలు ఇస్తున్నాం. వెళ్లే ముందు సంబంధిత వార్డు, చిరునామా నిర్ధారించండి.", "आपने शहरी इलाका बताया है, इसलिए ये शहरी सेवाओं के संपर्क हैं। जाने से पहले संबंधित वार्ड और कार्यालय का पता जाँचें।", "These urban-service referrals use the area you supplied. Confirm the ward and the office address before travelling.")
    if not curated:
        return _pick(lang, "పిన్ కోడ్‌తో గ్రామమా పట్టణమా నిర్ధారించలేకపోయాం. కార్యాలయానికి వెళ్లే ముందు వ్యాపార స్థలం, సేవా పరిధిని నిర్ధారించండి.", "पिन कोड से गाँव या शहर तय नहीं हुआ। जाने से पहले काम की जगह और सेवा क्षेत्र की पुष्टि करें।", "Urban or rural status is unconfirmed. Verify the operating area and office jurisdiction before travelling.")
    if area == _RURAL:
        return _pick(lang, "జిల్లాలోని గ్రామీణ సేవల వివరాలు ఇస్తున్నాం. మీ వ్యాపారం ఉన్న చోటుకు ఇవి వర్తిస్తాయో మండల కార్యాలయంలో అడగండి. పిన్ కోడ్ ఒక్కటే అర్హతకు రుజువు కాదు.", "ये ज़िले की ग्रामीण सेवाओं के संपर्क हैं। अपने काम की जगह के लिए ब्लॉक कार्यालय से पुष्टि करें। पिन कोड पात्रता का प्रमाण नहीं है।", "These are rural-service referrals for the district, not proof your address is rural. Confirm the service area with the block office.")
    return _pick(lang, "పట్టణ సేవల కోసం ఈ కార్యాలయాల్లో విచారించండి. వెళ్లే ముందు చిరునామా, సంబంధిత వార్డు తెలుసుకోండి.", "शहरी सेवाओं के लिए इन कार्यालयों से पूछें। जाने से पहले पता और संबंधित वार्ड जाँचें।", "Start with these urban-service desks. Confirm the ward and the office address before travel.")


def _resolve_catchment_boundary(pin: str, lang: str) -> tuple[bool, str, str | None]:
    """Return non-substituting boundary disambiguation guidance for the 5 Blueprint-v3 catchments."""
    if pin.startswith("500"):
        return (
            True,
            _pick(
                lang,
                "500xxx పిన్ కోడ్ పరిధిలో హైదరాబాద్ రెవెన్యూ జిల్లా, జీహెచ్ఎంసీ పురపాలక ప్రాంతాలు, రంగారెడ్డి, మేడ్చల్-మల్కాజిగిరి సరిహద్దులు ఉంటాయి. కార్యాలయానికి వెళ్లే ముందు మీ ఖచ్చితమైన రెవెన్యూ జిల్లా, మున్సిపల్ సర్కిల్‌ను నిర్ధారించుకోండి.",
                "500xxx पिन कोड क्षेत्र में हैदराबाद राजस्व ज़िला, GHMC नगर क्षेत्र, रंगारेड्डी और मेडचल-मलकाजगिरी की सीमाएँ आती हैं। कार्यालय जाने से पहले अपना सही राजस्व ज़िला और नगर सर्कल अवश्य जाँच लें।",
                "PINs in the 500xxx range span Hyderabad revenue district, GHMC municipal zones, Rangareddy, and Medchal-Malkajgiri boundaries. Confirm your exact revenue district and municipal circle before visiting a desk.",
            ),
            "HYDERABAD_METRO_DISTRICT_BOUNDARY",
        )
    if pin.startswith("506"):
        return (
            True,
            _pick(
                lang,
                "506xxx పిన్ కోడ్ పరిధిలో వరంగల్ మరియు హనుమకొండ రెవెన్యూ జిల్లాల సరిహద్దులు ఉంటాయి. జిల్లా కార్యాలయానికి వెళ్లే ముందు మీ వ్యాపార చిరునామా వరంగల్ జిల్లాలో ఉందా లేదా హనుమకొండ జిల్లాలో ఉందా నిర్ధారించుకోండి.",
                "506xxx पिन कोड क्षेत्र में वारंगल और हनुमकोंडा राजस्व ज़िलों की सीमाएँ आती हैं। ज़िला कार्यालय जाने से पहले पुष्टि करें कि आपके काम का पता वारंगल में है या हनुमकोंडा में।",
                "PINs in the 506xxx range span the Warangal and Hanumakonda revenue district boundary. Confirm whether your operating address falls under Warangal or Hanumakonda before visiting a district desk.",
            ),
            "WARANGAL_HANUMAKONDA_BOUNDARY",
        )
    if pin.startswith(("520", "521")):
        return (
            True,
            _pick(
                lang,
                "520xxx–521xxx పిన్ కోడ్ పరిధిలో విజయవాడ నగరపాలక సంస్థ (VMC) వార్డులు మరియు ఎన్టీఆర్ రెవెన్యూ జిల్లా మండలాలు ఉంటాయి. వెళ్లే ముందు మీ వ్యాపార స్థలం VMC వార్డు పరిధిలో ఉందా లేదా మండల పరిధిలో ఉందా నిర్ధారించుకోండి.",
                "520xxx–521xxx पिन कोड क्षेत्र में विजयवाड़ा नगर निगम (VMC) के वार्ड और एनटीआर राजस्व ज़िले के मंडल आते हैं। जाने से पहले पुष्टि करें कि काम का पता VMC वार्ड में है या मंडल में।",
                "PINs in the 520xxx–521xxx range cross Vijayawada Municipal Corporation (VMC) wards and NTR revenue district mandals. Confirm whether your operating address is under a VMC ward or a mandal desk before travelling.",
            ),
            "VIJAYAWADA_VMC_NTR_BOUNDARY",
        )
    if pin.startswith("5233"):
        return (
            True,
            _pick(
                lang,
                "మార్కాపురం ప్రస్తుత మార్కాపురం జిల్లా పరిధిగా మాత్రమే పరిగణించబడుతుంది; పాత ప్రకాశం జిల్లా రికార్డులను ఆటోమేటిక్‌గా వర్తింపజేయము. వెళ్లే ముందు ప్రస్తుత మార్కాపురం జిల్లా లేదా మండల కార్యాలయాన్ని నిర్ధారించుకోండి.",
                "मरकापुरम को वर्तमान मरकापुरम ज़िले की सीमा में रखा गया है और पुराने प्रकाशम ज़िले के रिकॉर्ड अपने आप लागू नहीं किए जाते। जाने से पहले वर्तमान मरकापुरम ज़िला या मंडल कार्यालय की पुष्टि करें।",
                "Markapuram is routed under the current Markapuram district boundary and does not inherit historical Prakasam district records. Confirm the current Markapuram district or mandal desk before travelling.",
            ),
            "MARKAPURAM_NO_PRAKASAM_INHERITANCE",
        )
    if pin.startswith("518"):
        return (
            True,
            _pick(
                lang,
                "518xxx పిన్ కోడ్ పరిధిలో కర్నూలు నగర వార్డులు మరియు చుట్టుపక్కల పట్టణ లేదా గ్రామీణ మండలాలు ఉంటాయి. వెళ్లే ముందు మీ వ్యాపార చిరునామా కర్నూలు నగర వార్డులో ఉందా లేదా మండల కార్యాలయ పరిధిలో ఉందా నిర్ధారించుకోండి.",
                "518xxx पिन कोड क्षेत्र में कुरनूल शहर के नगर वार्ड और आसपास के शहरी या ग्रामीण मंडल आते हैं। जाने से पहले पुष्टि करें कि आपके काम का पता कुरनूल शहर के वार्ड में है या मंडल कार्यालय में।",
                "PINs in the 518xxx range span Kurnool city municipal wards and surrounding urban or rural mandals. Confirm whether your operating address falls under Kurnool city ward or a mandal office before visiting.",
            ),
            "KURNOOL_CITY_MANDAL_BOUNDARY",
        )
    return False, "", None


def _build_gst_note(lang: str) -> str:
    # This is a postal referral, not evidence of the operating state or a tax rule.
    return _pick(
        lang,
        "పిన్ కోడ్ ఒక్కటే చూసి జీఎస్‌టీ నమోదు అవసరమో చెప్పలేం. మీరు వ్యాపారం చేసే రాష్ట్రం, "
        "మీరు అమ్మే సరుకులు లేదా సేవలు, ఏడాది అమ్మకాల వివరాలతో అధికారిక జీఎస్‌టీ సైట్‌లో ఇప్పటి నిబంధనలు చూడండి.",
        "सिर्फ़ पिन कोड से यह तय नहीं होता कि जीएसटी पंजीकरण चाहिए। कारोबार किस राज्य में है, "
        "आप क्या बेचते हैं और साल भर की बिक्री कितनी है, इन बातों को ध्यान में रखकर आधिकारिक जीएसटी साइट पर मौजूदा जानकारी देखें।",
        "A PIN alone cannot tell you whether GST registration is needed. Check the current "
        "registration guidance on the official GST site for the state where you do business, "
        "what you supply and your annual turnover.",
    )


def _build_portals(business_category: str, lang: str, area: AreaType = _UNKNOWN) -> list[CoFounderPortalLink]:
    entries = [(("ఉద్యమ్ నమోదు", "उद्यम पंजीकरण", "Udyam registration information"), _UDYAM),
               (("పన్ను నమోదు సమాచారం", "कर पंजीकरण की जानकारी", "GST Council registration guidance"), _GST)]
    if business_category == "food":
        entries.insert(0, (("ఆహార వ్యాపార నమోదు", "खाद्य व्यवसाय पंजीकरण", "Food business registration"), "https://foscos.fssai.gov.in/"))
    if area == _RURAL:
        entries.extend([(("సంఘం ద్వారా రుణం", "समूह के ज़रिए ऋण", "Self-help group bank linkage"), _SHG),
                        (("గ్రామీణ స్వయం ఉపాధి శిక్షణ", "ग्रामीण स्वरोज़गार प्रशिक्षण", "Rural self-employment training"), _RSETI)])
    elif area == _METRO and business_category in {"food", "retail_vending"}:
        entries.append((("వీధి వ్యాపారుల పథకం", "रेहड़ी-पटरी विक्रेता योजना", "Street vendor scheme"), "https://pmsvanidhi.mohua.gov.in/"))
    return [CoFounderPortalLink(label=_pick(lang, *labels), url=url) for labels, url in entries]


def _build_documents_to_carry(business_category: str, goal: str, lang: str) -> list[str]:
    common = [
        ("అవసరమైతే గుర్తింపు పత్రం అసలు ప్రతిని మీరే తీసుకెళ్లండి. ఇక్కడ నంబరు ఇవ్వద్దు.", "ज़रूरत हो तो पहचान का मूल दस्तावेज़ साथ ले जाएँ। यहाँ संख्या न दें।", "ID, if required: [Carry ORIGINAL in person to Bank / CSC]. Do not enter a number here."),
        ("వ్యాపార వివరాలు, చిరునామా, తయారు చేసిన పత్రం ఉంటే దాని ప్రతిని తీసుకెళ్లండి.", "व्यवसाय की जानकारी, पता और तैयार किया हुआ दस्तावेज़ साथ लें।", "Carry your business summary, locality and any prepared action packet."),
    ]
    if _loan_goal(goal):
        common.append(("ఉంటే అమ్మకాలు, ఖర్చుల పుస్తకాన్ని తీసుకెళ్లండి. ఇంకా ఏ పత్రాలు కావాలో బ్యాంకులో అడగండి.", "यदि उपलब्ध हो तो बिक्री और खर्च का हिसाब ले जाएँ। बाकी दस्तावेज़ बैंक से पूछें।", "Bring a sales/expenses record if available. Ask the bank for its current document list."))
    if business_category == "food":
        common.append(("వంట స్థలం, ఆహార పదార్థాల జాబితాతో ఆహార నమోదు వివరాలు అడగండి.", "रसोई का पता और खाद्य पदार्थों की सूची लेकर खाद्य पंजीकरण के बारे में पूछें।", "For food only: bring the kitchen locality and menu to discuss food registration."))
    return [_pick(lang, *row) for row in common]


def _loan_goal(goal: str) -> bool:
    return any(x in goal.lower() for x in ("loan", "credit", "mudra", "svanidhi", "emi", "రుణ", "లోన్", "లొన్", "ముద్ర", "ऋण", "लोन", "कर्ज", "मुद्रा"))


def _training_goal(goal: str) -> bool:
    return any(x in goal.lower() for x in ("rseti", "training", "course", "शिक्षण", "प्रशिक्षण", "శిక్షణ"))


def _build_counter_script(*, business_title: str, district: str, pincode: str, goal: str, business_category: str, lang: str, area: AreaType = _METRO) -> str:
    # Never echo arbitrary user text into a printed script.
    if _training_goal(goal):
        row = ("నాకు స్వయం ఉపాధి శిక్షణ కావాలి. ఏ కోర్సులు, వసతి అందుబాటులో ఉన్నాయి? ఎవరు చేరవచ్చు?", "मुझे स्वरोज़गार का प्रशिक्षण चाहिए। कौन से पाठ्यक्रम और रहने की सुविधा हैं? कौन दाखिला ले सकता है?", "Which self-employment courses and residential places are open, and who can apply?")
    elif area == _RURAL and _loan_goal(goal):
        row = ("మా ప్రాంతంలో మహిళా సంఘం ద్వారా రుణం ఎలా అడగాలి? ముద్ర రుణం గురించి ఏ శాఖలో అడగాలి?", "यहाँ महिला समूह के ज़रिए ऋण की प्रक्रिया क्या है? मुद्रा ऋण के लिए किस शाखा से पूछूँ?", "How can I enquire about SHG bank linkage here? Which branch handles Mudra enquiries?")
    elif _loan_goal(goal):
        row = ("నా వ్యాపార పత్రాన్ని చూసి దరఖాస్తుకు సరైన శాఖ, పత్రాలు చెప్పగలరా?", "मेरी व्यवसाय योजना देखकर सही बैंक शाखा और ज़रूरी दस्तावेज़ बता सकते हैं?", "Could you review my business summary and tell me the right branch and documents to bring?")
    elif business_category == "food":
        row = ("నా ఆహార వ్యాపారానికి ఏ నమోదు కావాలో, అధికారిక రుసుము ఎంత ఉంటుందో చెప్పగలరా?", "मेरे खाने के व्यवसाय के लिए कौन सा पंजीकरण चाहिए और सरकारी शुल्क कितना है?", "Which food registration or licence applies to my operation, and what is the official fee?")
    elif area == _RURAL:
        row = ("మా వ్యాపారానికి స్థానిక సంఘం లేదా శిక్షణ కేంద్రం ఎక్కడ ఉంది? ముందు ఎవరిని కలవాలి?", "मेरे काम के लिए स्थानीय समूह या प्रशिक्षण केंद्र कहाँ है? पहले किससे मिलूँ?", "Which local self-help group or training centre should I contact first?")
    else:
        row = ("నా వ్యాపారానికి ఉద్యమ్ నమోదు, స్థానిక అనుమతుల గురించి చెప్పగలరా?", "मेरे व्यवसाय के लिए उद्यम पंजीकरण और स्थानीय अनुमति की जानकारी दे सकते हैं?", "Could you explain Udyam registration and any relevant local permits?")
    return _pick(lang, *row)


def _sort_offices_for_goal(offices: list[CoFounderLocalOffice], goal: str, area: AreaType = _METRO) -> list[CoFounderLocalOffice]:
    if _training_goal(goal) and area == _RURAL:
        order = ("rseti", "block_office", "lead_bank")
    elif _loan_goal(goal):
        order = ("lead_bank", "block_office", "bank_mitra", "dic", "csc_meeseva")
    elif any(k in goal.lower() for k in ("register", "registration", "udyam", "licence", "license", "నమోదు", "पंजीकरण")):
        order = ("csc_meeseva", "dic", "municipal")
    else:
        order = _RURAL_ROLES if area == _RURAL else _METRO_ROLES
    priorities = {key: rank for rank, key in enumerate(order)}
    return sorted(offices, key=lambda office: priorities.get(office.office_type, len(order)))


async def resolve_pincode_offices(
    *, pincode: str, business_category: str = "custom",
    business_title: str = "Micro Business", goal: str = "", language_code: str = "te",
    area_type_hint: AreaType | None = None,
) -> CoFounderOfficeLocatorProposal:
    """Build referral cards; use explicit area only where the PIN has no curated route.

    Neither the hint nor a map search proves scheme eligibility or office coverage.
    """
    lang = normalize_short_lang(language_code, default="te")
    pin = _valid_pin(pincode)
    if pin is None:
        raise ValueError("A six-digit Indian postal PIN is required")
    cur = CURATED_PINCODES.get(pin)
    use_hint = cur is None and area_type_hint in (_METRO, _RURAL)
    source: Literal["curated_verified", "india_post_api", "postal_prefix_fallback"]
    if cur is not None:
        source = "curated_verified"
        locality, district, state, area = _CURATED_AREAS[pin]
        contacts = cur["offices"]
    else:
        info = await _lookup_india_post(pin)
        if info:
            source = "india_post_api"
            locality, district, state = info["locality"], info["district"], info["state"]
        else:
            source = "postal_prefix_fallback"
            state, district = _POSTAL_PREFIX_STATE.get(pin[:2], ("", ""))
            locality = pin
        area = area_type_hint if area_type_hint in (_METRO, _RURAL) else _UNKNOWN
        # On failure, keep the state hint, but don't route someone to an arbitrary
        # district headquarters picked solely from a two-digit postal prefix.
        if source == "postal_prefix_fallback":
            district = ""
        roles = _RURAL_ROLES if area == _RURAL else _METRO_ROLES
        if pin == "518001":
            # A district-government postal reference is not the founder's
            # operating locality. Retain unclassified candidate status.
            if source == "postal_prefix_fallback":
                locality = "Kurnool"
            if area == _UNKNOWN:
                roles = ("dic", "csc_meeseva", "municipal")
        contacts = [_contact(pin, role, district or ("Kurnool" if pin == "518001" else pin), state) for role in roles]
    offices = []
    for item in contacts:
        role = item["office_type"]
        label = _role_label(role, lang)
        addr = item["address"] or _pick(
            lang, "ఖచ్చితమైన చిరునామా నిర్ధారించలేదు. మ్యాప్‌లో వెతికి, అధికారిక కార్యాలయంతో నిర్ధారించండి.",
            "सटीक पता सत्यापित नहीं है। नक्शे पर खोजें और सरकारी कार्यालय से पुष्टि करें।",
            "Exact street address not verified. Use the map search and confirm with the office.",
        )
        offices.append(CoFounderLocalOffice(
            office_type=role, role_label=label,
            name=item["name"] or f"{label} ({pin})", address=addr,
            phone=item["phone"], google_maps_url=_maps_url(item["maps_query"]),
            portal_url=item["portal_url"], purpose_match=_purpose_note(role, lang),
        ))
    wire_area: Literal["metro", "rural_aspirational"] = (
        "rural_aspirational" if area == _RURAL else "metro"
    )
    disambig_req, disambig_note, warning_code = _resolve_catchment_boundary(pin, lang)
    guidance = _area_guidance(area, lang, curated=cur is not None, user_hint=use_hint)
    if pin == "518001" and area == _UNKNOWN:
        guidance = _pick(
            lang,
            "మీ దుకాణం కర్నూలు నగరంలో ఉందా, బయట మండలంలో ఉందా? పిన్ కోడ్‌తో ఇది తెలియదు. నగరంలో ఉంటే పురపాలక సేవల లింక్ చూడండి. లేకపోతే జిల్లా పరిశ్రమల కార్యాలయంలో సరైన కార్యాలయం గురించి అడగండి.",
            "आपकी दुकान कर्नूल नगर में है या बाहर किसी मंडल में? पिन से तय नहीं होता। नगर में है तो नगर सेवा लिंक देखें, नहीं तो ज़िला उद्योग कार्यालय से सही दफ़्तर पूछें।",
            "Is your stall inside Kurnool city or in an outside mandal? The PIN does not establish this. Use municipal services only if inside the city; otherwise ask the district industries office which desk covers your site.",
        )
    return CoFounderOfficeLocatorProposal(
        pincode=pin, locality=locality, district=district, state=state,
        area_type=wire_area, area_classification=area, candidate_only=(cur is None),
        area_guidance=guidance,
        catchment_disambiguation_required=disambig_req,
        catchment_boundary_note=disambig_note,
        jurisdiction_warning_code=warning_code,
        source=source, gst_threshold_note=_build_gst_note(lang),
        offices=_sort_offices_for_goal(offices, goal, area),
        documents_to_carry=_build_documents_to_carry(business_category, goal, lang),
        counter_script=_build_counter_script(business_title=business_title, district=district,
            pincode=pin, goal=goal, business_category=business_category, lang=lang, area=area),
        official_portals=_build_portals(business_category, lang, area),
    )
