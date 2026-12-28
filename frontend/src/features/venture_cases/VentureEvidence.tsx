import type { DecisionReceiptBuildResponse } from "../../api/client";
import { civilDate } from "./receiptReview";

type Review = DecisionReceiptBuildResponse["receipt"];
type Citation = NonNullable<Review["evidence_citations"]>[number];

const labels = {
  en: {
    title: "Evidence and policy checks",
    verified: "Verified source",
    lead: "Not verified. Check with the official office or website before spending.",
    stale: "Outdated or paused. Check for a current version.",
    missing: "Details missing. Check which conditions apply to your business.",
    empty: "No sources came back for this check. Confirm local requirements before spending.",
    future: "This version was not yet in effect on the review date.",
    effective: "Effective from",
    limit: "A source check alone cannot establish eligibility or permission to trade.",
  },
  te: {
    title: "ఆధారాలు, నిబంధనల తనిఖీ",
    verified: "నిర్ధారించిన ఆధారం",
    lead: "ఇంకా నిర్ధారించలేదు. డబ్బు ఖర్చు చేసే ముందు అధికారిక కార్యాలయం లేదా వెబ్‌సైట్‌లో అడగండి.",
    stale: "గడువు ముగిసింది లేదా నిలిపివేశారు. తాజా వివరాలు చూడండి.",
    missing: "కొన్ని వివరాలు కావాలి. మీ వ్యాపారానికి వర్తించే షరతులు చూడండి.",
    empty: "ఈ తనిఖీకి ఆధారాలు లభించలేదు. ఖర్చు చేసే ముందు స్థానిక నిబంధనలు తెలుసుకోండి.",
    future: "సమీక్ష తేదీ నాటికి ఈ నిబంధన అమలులోకి రాలేదు.",
    effective: "అమలు ప్రారంభం",
    limit: "ఆధారం ఉన్నంత మాత్రాన అర్హత లేదా వ్యాపార అనుమతి నిర్ధారణ కాదు.",
  },
  hi: {
    title: "स्रोत और नियमों की जाँच",
    verified: "सत्यापित स्रोत",
    lead: "पुष्टि नहीं हुई है। खर्च से पहले सरकारी दफ़्तर या वेबसाइट पर जाँचें।",
    stale: "पुरानी या रोकी गई जानकारी। नया संस्करण जाँचें।",
    missing: "कुछ जानकारी बाकी है। जाँचें कि आपके कारोबार पर कौन सी शर्तें लागू होती हैं।",
    empty: "इस जाँच के लिए कोई स्रोत नहीं मिला। खर्च से पहले स्थानीय नियमों की पुष्टि करें।",
    future: "समीक्षा की तारीख तक यह संस्करण लागू नहीं हुआ था।",
    effective: "लागू होने की तारीख",
    limit: "सिर्फ़ स्रोत की जाँच से पात्रता या कारोबार की अनुमति तय नहीं होती।",
  },
};

function sourceHost(source: string) {
  try {
    const url = new URL(source);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port) return url.hostname;
  } catch { /* A missing citation address cannot establish a verified source. */ }
  return null;
}

function assessment(item: Citation, asOf: string, host: string | null) {
  if (item.status === "stale_or_paused") return "stale";
  if (item.status === "missing_facts") return "missing";
  if (item.effective_from != null) {
    if (!civilDate(item.effective_from)) return "lead";
    if (item.effective_from > asOf) return "future";
  }
  return item.status === "verified" && item.provenance_verified === true && host ? "verified" : "lead";
}

export function VentureEvidence({ result, requested }: {
  result: DecisionReceiptBuildResponse;
  requested: boolean;
}) {
  const { receipt, dependency_pin: pin } = result;
  const text = labels[receipt.language_code];
  const sources = receipt.evidence_citations ?? [];
  if (!sources.length && !requested) return null;
  return (
    <section aria-label={text.title} className="space-y-2 [overflow-wrap:anywhere]">
      <h6 className="font-bold text-ink">{text.title}</h6>
      {sources.length ? (
        <>
          <ul className="space-y-2">
            {sources.map((item, i) => {
              const host = sourceHost(item.source_url);
              const state = assessment(item, pin.as_of, host);
              return (
                <li key={i} className="space-y-1 rounded-lg border border-borderSubtle p-3">
                  <p className="font-bold text-ink">{item.title}</p>
                  <p className="text-sm text-ink">{text[state]}</p>
                  {host && <p className="text-xs text-inkMuted"><bdi>{host}</bdi></p>}
                  {civilDate(item.effective_from) && (
                    <p className="text-xs text-inkMuted">
                      {text.effective} <time dateTime={item.effective_from}>{item.effective_from}</time>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-inkMuted">{text.limit}</p>
        </>
      ) : <p className="text-inkMuted">{text.empty}</p>}
    </section>
  );
}
