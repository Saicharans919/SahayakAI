import type { Language } from "./index";

type LangKey = "te" | "hi" | "en";

function pickKey(lang: Language): LangKey {
  if (lang === "te" || lang === "hi") return lang;
  return "en";
}

/**
 * Formats any rupee value using standard Indian numbering (e.g. ₹1,50,000).
 * Never emits shorthand like ₹1.5k or ₹40L.
 */
export function formatInr(
  value: number | string | null | undefined,
  options?: { hideAmounts?: boolean; signed?: boolean; showDecimals?: boolean },
): string {
  if (options?.hideAmounts) return "₹ ••••";
  if (value === null || value === undefined || value === "") return "—";
  const cleaned = typeof value === "string" ? value.replace(/[₹,\s]/g, "") : String(value);
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return `₹${value}`;
  const abs = Math.abs(num);
  const hasFraction = !Number.isInteger(abs) && options?.showDecimals !== false;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(abs);
  if (num < 0) return `-₹${formatted}`;
  if (options?.signed && num > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

const POLICY_OUTCOMES: Record<string, Record<LangKey, string>> = {
  applicable: {
    te: "మీకు వర్తిస్తుంది",
    hi: "आपके लिए लागू",
    en: "Applies to you",
  },
  not_applicable: {
    te: "ప్రస్తుతం అవసరం లేదు",
    hi: "अभी ज़रूरी नहीं",
    en: "Not needed right now",
  },
  missing_facts: {
    te: "మరిన్ని వివరాలు కావాలి",
    hi: "और जानकारी चाहिए",
    en: "More details needed",
  },
  stale_or_paused: {
    te: "తాత్కాలికంగా నిలిపివేయబడింది",
    hi: "अभी बंद है",
    en: "Paused right now",
  },
  exempt: {
    te: "మినహాయింపు ఉంది",
    hi: "छूट प्राप्त",
    en: "Exempt",
  },
  below_threshold: {
    te: "పరిమితి లోపే ఉంది",
    hi: "सीमा से कम",
    en: "Below limit",
  },
  above_threshold: {
    te: "పరిమితి దాటింది",
    hi: "सीमा से ऊपर",
    en: "Above limit",
  },
  aggregator_rule: {
    te: "డెలివరీ యాప్ నియమం",
    hi: "डिलीवरी ऐप नियम",
    en: "Delivery app tax rule",
  },
  requires_registration: {
    te: "నమోదు అవసరం",
    hi: "पंजीकरण ज़रूरी",
    en: "Registration needed",
  },
};

export function humanizePolicyOutcome(outcome: string | null | undefined, lang: Language): string {
  if (!outcome) return "";
  const norm = outcome.trim().toLowerCase();
  const entry = POLICY_OUTCOMES[norm];
  if (entry) return entry[pickKey(lang)];
  if (norm.includes("9(5)") || norm.includes("aggregator")) {
    return POLICY_OUTCOMES.aggregator_rule![pickKey(lang)];
  }
  if (norm.includes("below") || norm.includes("20l") || norm.includes("40l")) {
    return POLICY_OUTCOMES.below_threshold![pickKey(lang)];
  }
  if (norm.includes("missing")) {
    return POLICY_OUTCOMES.missing_facts![pickKey(lang)];
  }
  if (norm.includes("pause") || norm.includes("stale")) {
    return POLICY_OUTCOMES.stale_or_paused![pickKey(lang)];
  }
  if (norm.includes("not_applicable") || norm.includes("not applicable")) {
    return POLICY_OUTCOMES.not_applicable![pickKey(lang)];
  }
  if (norm.includes("applicable") || norm.includes("eligible")) {
    return POLICY_OUTCOMES.applicable![pickKey(lang)];
  }
  return outcome.replace(/_/g, " ");
}

const ACTION_TYPES: Record<string, Record<LangKey, string>> = {
  sale: { te: "అమ్మకం", hi: "बिक्री", en: "Sale" },
  expense: { te: "ఖర్చు", hi: "खर्च", en: "Expense" },
  udhaar_sale: { te: "బాకీ / ఉధార్", hi: "उधार", en: "Credit / Udhaar" },
  advance: { te: "అడ్వాన్స్", hi: "अग्रिम / एडवांस", en: "Advance" },
  owner_draw: { te: "ఇంటి ఖర్చు", hi: "घर खर्च", en: "Home Draw" },
  order_cancel: { te: "ఆర్డర్ రద్దు", hi: "ऑर्डर रद्द", en: "Cancelled Order" },
};

export function humanizeActionType(kind: string | null | undefined, lang: Language): string {
  if (!kind) return "";
  return ACTION_TYPES[kind.trim().toLowerCase()]?.[pickKey(lang)] ?? kind.replace(/_/g, " ");
}

const ORDER_STATUSES: Record<string, Record<LangKey, string>> = {
  draft: { te: "డ్రాఫ్ట్", hi: "ड्राफ्ट", en: "Draft" },
  confirmed: { te: "నిర్ధారించిన ఆర్డర్", hi: "पक्का ऑर्डर", en: "Confirmed" },
  delivered: { te: "అందించబడింది", hi: "डिलीवर हुआ", en: "Delivered" },
  completed: { te: "పూర్తయింది", hi: "पूरा हुआ", en: "Completed" },
  cancelled: { te: "రద్దు చేయబడింది", hi: "रद्द हुआ", en: "Cancelled" },
  pending: { te: "పెండింగ్", hi: "बाकी", en: "Pending" },
};

export function humanizeOrderStatus(status: string | null | undefined, lang: Language): string {
  if (!status) return "";
  return ORDER_STATUSES[status.trim().toLowerCase()]?.[pickKey(lang)] ?? status.replace(/_/g, " ");
}

const SUPPORT_CATEGORIES: Record<string, Record<LangKey, string>> = {
  bank_bc: { te: "బ్యాంకు సహాయకుడు", hi: "बैंक मित्र", en: "Bank Helpdesk" },
  bank: { te: "బ్యాంకు", hi: "बैंक", en: "Bank" },
  csc: { te: "మీ-సేవ / CSC కేంద్రం", hi: "जन सेवा / CSC केंद्र", en: "Citizen Service Centre" },
  dic: { te: "జిల్లా పరిశ్రమల కేంద్రం", hi: "ज़िला उद्योग केंद्र", en: "District Business Office" },
  mentor: { te: "వ్యాపార సలహాదారు", hi: "व्यापार सलाहकार", en: "Local Mentor" },
  shg: { te: "స్వయం సహాయక సంఘం", hi: "स्वयं सहायता समूह", en: "Women's Self-Help Group" },
  kvib: { te: "ఖాదీ బోర్డు", hi: "खादी बोर्ड", en: "Khadi Board" },
  rseti: { te: "ఉచిత శిక్షణ కేంద్రం", hi: "मुफ़्त प्रशिक्षण केंद्र", en: "Training Centre" },
};

export function humanizeSupportCategory(cat: string | null | undefined, lang: Language): string {
  if (!cat) return "";
  return SUPPORT_CATEGORIES[cat.trim().toLowerCase()]?.[pickKey(lang)] ?? cat.replace(/_/g, " ");
}

const SUPPORT_CHANNELS: Record<string, Record<LangKey, string>> = {
  in_person: { te: "నేరుగా కలవండి", hi: "सीधे मिलें", en: "In person" },
  phone: { te: "ఫోన్ కాల్", hi: "फ़ोन कॉल", en: "Phone" },
  whatsapp: { te: "వాట్సాప్", hi: "व्हाट्सऐप", en: "WhatsApp" },
  portal: { te: "ఆన్‌లైన్ పోర్టల్", hi: "ऑनलाइन पोर्टल", en: "Online portal" },
  bank_bc: { te: "బ్యాంకు సహాయకుడు", hi: "बैंक मित्र", en: "Bank helpdesk" },
  helpline: { te: "సహాయ నంబర్", hi: "हेल्पलाइन", en: "Helpline" },
};

export function humanizeSupportChannel(channel: string | null | undefined, lang: Language): string {
  if (!channel) return "";
  const norm = channel.trim().toLowerCase();
  return SUPPORT_CHANNELS[norm]?.[pickKey(lang)] ?? channel.replace(/_/g, " ");
}

const DOC_TYPES: Record<string, Record<LangKey, string>> = {
  supplier_bill: { te: "సరుకు బిల్లు", hi: "सप्लायर बिल", en: "Supplier Bill" },
  application_form: { te: "దరఖాస్తు ఫారం", hi: "आवेदन फ़ॉर्म", en: "Application Form" },
  bank_rejection_letter: {
    te: "బ్యాంకు తిరస్కరణ లేఖ",
    hi: "बैंक अस्वीकृति पत्र",
    en: "Bank Rejection Letter",
  },
};

export function humanizeDocType(docType: string | null | undefined, lang: Language): string {
  if (!docType) return "";
  return DOC_TYPES[docType.trim().toLowerCase()]?.[pickKey(lang)] ?? docType.replace(/_/g, " ");
}

const DOC_STATUSES: Record<string, Record<LangKey, string>> = {
  confirmed: { te: "నిర్ధారించబడింది", hi: "पुष्टि हो गई", en: "Confirmed" },
  rejected: { te: "తిరస్కరించబడింది", hi: "हटाया गया", en: "Discarded" },
  unconfirmed: { te: "పరిశీలించాలి", hi: "जाँच बाकी", en: "Needs review" },
};

export function humanizeDocStatus(status: string | null | undefined, lang: Language): string {
  if (!status) return "";
  return DOC_STATUSES[status.trim().toLowerCase()]?.[pickKey(lang)] ?? status.replace(/_/g, " ");
}

const REFERRAL_STEPS_MAP: Record<string, Record<LangKey, string>> = {
  prepared: { te: "సిద్ధమైంది", hi: "तैयार", en: "Prepared" },
  consent_confirmed: { te: "అనుమతి ఇచ్చారు", hi: "अनुमति मिली", en: "Permission given" },
  shared: { te: "పంపబడింది", hi: "भेजा गया", en: "Shared" },
  scheduled: { te: "తేదీ నిర్ణయమైంది", hi: "समय तय", en: "Visit planned" },
  visited: { te: "కలిశారు", hi: "मिले", en: "Visited" },
  outcome_logged: { te: "ఫలితం నమోదు", hi: "नतीजा लिखा", en: "Result noted" },
  closed: { te: "పూర్తయింది", hi: "पूरा हुआ", en: "Done" },
};

export function humanizeReferralStep(step: string | null | undefined, lang: Language): string {
  if (!step) return "";
  return REFERRAL_STEPS_MAP[step.trim().toLowerCase()]?.[pickKey(lang)] ?? step.replace(/_/g, " ");
}

const EVIDENCE_TIERS: Record<string, Record<LangKey, string>> = {
  weak: { te: "తక్కువ ఆధారాలు", hi: "कम सबूत", en: "Early check" },
  emerging: { te: "ఆశాజనకంగా ఉంది", hi: "अच्छे संकेत", en: "Growing interest" },
  validated: { te: "మంచి డిమాండ్", hi: "पक्की मांग", en: "Strong demand" },
};

export function humanizeEvidenceTier(tier: string | null | undefined, lang: Language): string {
  if (!tier) return "";
  return EVIDENCE_TIERS[tier.trim().toLowerCase()]?.[pickKey(lang)] ?? tier.replace(/_/g, " ");
}

const RULE_NAMES: Record<string, Record<LangKey, string>> = {
  FSSAI_REG_2026: {
    te: "ఆహార భద్రతా నమోదు (FSSAI)",
    hi: "खाद्य सुरक्षा पंजीकरण (FSSAI)",
    en: "Basic Food Registration (FSSAI)",
  },
  PM_VISHWAKARMA_2023: {
    te: "పీఎం విశ్వకర్మ హస్తకళల సహాయం",
    hi: "पीएम विश्वकर्मा कारीगर सहायता",
    en: "PM Vishwakarma Artisan Support",
  },
  PM_SVANIDHI_2020: {
    te: "పీఎం స్వనిధి వీధి వ్యాపారుల రుణం",
    hi: "पीएम स्वनिधि रेहड़ी-पटरी ऋण",
    en: "PM SVANidhi Street Vendor Loan",
  },
  SHOP_ESTABLISHMENT_TRIAGE: {
    te: "రాష్ట్ర దుకాణ నమోదు",
    hi: "राज्य दुकान पंजीकरण",
    en: "State Shop Registration",
  },
  UDYAM_MICRO_2025: {
    te: "ఉద్యమ్ చిన్న వ్యాపార నమోదు",
    hi: "उद्यम छोटा व्यापार पंजीकरण",
    en: "Udyam Micro Business Registration",
  },
  PMMY_MUDRA: {
    te: "ముద్ర చిన్న వ్యాపార రుణం",
    hi: "मुद्रा छोटा व्यापार ऋण",
    en: "MUDRA Business Loan",
  },
  PMEGP_KVIC_STATUS: {
    te: "పీఎంఈజీపీ రుణ పథకం",
    hi: "पीएमईजीपी ऋण योजना",
    en: "PMEGP Loan Scheme",
  },
  GST_TRIAGE_CGST: {
    te: "జీఎస్‌టీ పన్ను తనిఖీ",
    hi: "जीएसटी कर जाँच",
    en: "GST Threshold Check",
  },
  DPDP_ACT_RULES_2025: {
    te: "వ్యక్తిగత డేటా భద్రత నియమం",
    hi: "निजी डेटा सुरक्षा नियम",
    en: "Personal Data Safety Rule",
  },
};

export function humanizeRuleName(
  code: string | null | undefined,
  fallback: string | null | undefined,
  lang: Language,
): string {
  if (code) {
    const mapped = RULE_NAMES[code.trim().toUpperCase()];
    if (mapped) return mapped[pickKey(lang)];
  }
  if (fallback && !/^[A-Z0-9_]+$/.test(fallback.trim())) {
    return fallback;
  }
  return (fallback ?? code ?? "").replace(/_/g, " ");
}
