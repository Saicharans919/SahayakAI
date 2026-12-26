"""Local three-step role practice: never files, messages, or contacts a real office."""

from __future__ import annotations

from uuid import uuid4

from app.core.language import normalize_short_lang
from app.schemas.domain import CoFounderRehearsalRequest, CoFounderRehearsalResponse
from app.services.cofounder.streaming import _has_private_input, _l, cancelled
from app.services.docs.action_packet_pdf import safe_pincode
from app.services.location.pincode_router import CURATED_PINCODES, get_pincode_metadata

# Plain, short prompts that work without reading a document or knowing an official title.
_ROLES = {
    "bank": [
        (
            "మీ పని గురించి, బ్యాంకు నుంచి కావాల్సిన సహాయం గురించి చెప్పండి.",
            "अपना काम बताइए और कहिए कि बैंक से क्या मदद चाहिए।",
            "Tell the bank what you do and what help you need.",
        ),
        (
            "దరఖాస్తుకు ఏ కాగితాలు కావాలో అడగండి.",
            "पूछिए कि आवेदन के लिए कौन से कागज़ चाहिए।",
            "Ask which papers you should bring for an application.",
        ),
        (
            "మళ్లీ ఎప్పుడు రావాలి? ఎలా తెలుసుకోవాలి? అని అడగండి.",
            "पूछिए, अगला कदम क्या है और जवाब कब मिलेगा?",
            "Ask what happens next and when to check back.",
        ),
    ],
    "block_nrlm": [
        (
            "మీ పని గురించి చెప్పి, స్థానిక సంఘం సహాయం ఉందా అని అడగండి.",
            "अपना काम बताकर पूछिए कि स्थानीय समूह से कोई मदद मिल सकती है क्या।",
            "Describe your work and ask whether a local group can help.",
        ),
        (
            "ఎవరిని కలవాలి? వెంట ఏ కాగితాలు తెచ్చుకోవాలి? అని అడగండి.",
            "पूछिए, किससे मिलना है और कौन से कागज़ लाने हैं?",
            "Ask who you should meet and what papers to bring.",
        ),
        (
            "సమావేశం ఎక్కడ, ఎప్పుడు ఉంటుందో అడగండి.",
            "समूह की बैठक कहाँ और कब है, यह पूछिए।",
            "Ask where and when the next group meeting takes place.",
        ),
    ],
    "csc": [
        (
            "మీకు ఏ సేవ కావాలో కేంద్రంలో చెప్పండి.",
            "केंद्र पर बताइए कि आपको कौन सी सेवा चाहिए।",
            "Tell the person at the centre which service you need.",
        ),
        (
            "అధికారిక రుసుము ఉందా? రసీదు ఇస్తారా? అని అడగండి.",
            "पूछिए, क्या कोई सरकारी शुल्क है और रसीद मिलेगी?",
            "Ask whether there is an official fee and whether you will get a receipt.",
        ),
        (
            "పని పూర్తయిందో మీరే ఎలా చూడాలో అడగండి.",
            "पूछिए कि आप खुद काम की स्थिति कैसे देख सकते हैं।",
            "Ask how you can check the status yourself.",
        ),
    ],
}
_COACH = [
    ("ఒక్క వాక్యంతో మొదలు పెట్టండి.", "एक छोटे वाक्य से शुरू कीजिए।", "Start with one short sentence."),
    (
        "గుర్తింపు సంఖ్య చెప్పకుండా పత్రం పేరు మాత్రమే అడగండి.",
        "पहचान का नंबर न बोलें। सिर्फ़ कागज़ का नाम पूछें।",
        "Ask for the name of the document without saying an ID number.",
    ),
    (
        "విన్నది మీ మాటల్లో మళ్లీ చెప్పి నిర్ధారించుకోండి.",
        "जो समझा, उसे अपने शब्दों में बोलकर पक्का कर लीजिए।",
        "Repeat the next step in your own words to check you understood.",
    ),
]
_VENTURES = {
    "home_tiffin": (
        "మీ టిఫిన్ పని గురించి చెప్పండి.",
        "अपने टिफिन के काम की बात कीजिए।",
        "Mention your tiffin business.",
    ),
    "home_tuition": (
        "మీరు ఇంట్లో పాఠాలు చెబుతారని చెప్పండి.",
        "अपने घर पर पढ़ाने के काम की बात कीजिए।",
        "Mention the classes you teach at home.",
    ),
    "mushroom_farming": (
        "మీ పుట్టగొడుగుల సాగు గురించి చెప్పండి.",
        "अपनी मशरूम की खेती की बात कीजिए।",
        "Mention your mushroom growing work.",
    ),
}
_SCAM = (
    "ఫోన్‌కు వచ్చిన రహస్య కోడ్ చెప్పకండి. పని ఖాయం అంటున్న వారికి డబ్బు ఇవ్వకండి.",
    "फ़ोन पर आया गुप्त कोड किसी को न दें। पक्की मंज़ूरी का वादा करने वाले को पैसे न दें।",
    "Never share a one-time code or pay anyone who promises approval.",
)


def rehearse(payload: CoFounderRehearsalRequest, language: str) -> CoFounderRehearsalResponse:
    lang = normalize_short_lang(language, default="te")

    def say(words: tuple[str, str, str]) -> str:
        return _l(lang, *words)

    stop = cancelled(payload.utterance or "")
    privacy = _has_private_input(payload)
    done = stop or privacy or payload.step == 3
    tip = say(_COACH[payload.step - 1])
    if stop or privacy:
        prompt = (
            _l(lang, "సాధన ఆపేశాం.", "अभ्यास रोक दिया।", "Practice stopped.")
            if stop
            else _l(
                lang,
                "గుర్తింపు సంఖ్య లేకుండా మళ్లీ సాధన చేయండి.",
                "पहचान का नंबर हटाकर फिर अभ्यास करें।",
                "Restart practice without personal ID numbers.",
            )
        )
        tip = _l(lang, "ఏదీ పంపలేదు.", "कुछ भी भेजा नहीं गया।", "Nothing was submitted.")
    else:
        prompt = say(_ROLES[payload.role][payload.step - 1])
        active, ctx = payload.active_business, payload.founder_context
        key = active.business_key if active else None
        if (
            not key
            and (
                (active.business_category if active else None)
                or (ctx.business_category if ctx else None)
            )
            == "tuition"
        ):
            key = "home_tuition"
        if key in _VENTURES and payload.step == 1:
            tip = say(_VENTURES[key]) + " " + tip
        pin = safe_pincode(active.pincode if active else None) or safe_pincode(
            ctx.pincode if ctx else None
        )
        if payload.step == 2 and pin in CURATED_PINCODES:
            rural = get_pincode_metadata(pin)[1] == "rural_aspirational"
            tip += " " + (
                _l(
                    lang,
                    "మీ ఊరికి ఈ కేంద్రం సేవలిస్తుందో అడగండి.",
                    "पूछिए कि केंद्र आपके गाँव को सेवा देता है या नहीं।",
                    "Ask whether this office serves your village.",
                )
                if rural
                else _l(
                    lang,
                    "మీ ప్రాంతానికి ఈ కేంద్రం సేవలిస్తుందో అడగండి.",
                    "पूछिए कि केंद्र आपके इलाके को सेवा देता है या नहीं।",
                    "Ask whether this office serves your neighbourhood.",
                )
            )
    return CoFounderRehearsalResponse(
        turn_id="practice_" + uuid4().hex,
        role=payload.role,
        step=payload.step,
        prompt=prompt,
        coaching_tip=tip,
        anti_scam_tip=say(_SCAM),
        complete=done,
        next_step=None if done else payload.step + 1,
    )
