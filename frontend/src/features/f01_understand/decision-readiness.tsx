import { useLayoutEffect, useRef, useState } from "react";
import { ApiError, apiClient, type ReviewedBusinessProfileBasis } from "../../api/client";
import type { Language } from "../../i18n";

type Locale = "en" | "te" | "hi";
const words = {
  en: {
    check: "Check what to review before my first lot", loading: "Checking your reviewed business profile…",
    profile: "First, review and confirm your business profile in Plan.", budget: "Review your household business-spending ceiling in Plan.",
    both: "Review two things in Plan: your business profile and your household business-spending ceiling.",
    next: "Your profile and household ceiling are on record. In Profit, choose Recorded and enter your own upfront amount for the first lot.",
    limit: "This ceiling applies across your businesses before expenses. It is not cash on hand or an amount left for this business.",
    plan: "Open Plan to review", profit: "Find the Profit tab", retry: "Couldn’t check your profile. Try again when you’re ready.",
  },
  te: {
    check: "మొదటి సరుకు కోసం ఏం చూడాలో తెలుసుకోండి", loading: "మీరు నిర్ధారించిన వ్యాపార వివరాలు చూస్తున్నాం…",
    profile: "ముందు ప్లాన్‌లో మీ వ్యాపార వివరాలు చూసి నిర్ధారించండి.", budget: "ప్లాన్‌లో వ్యాపారాల కోసం ఇంటి డబ్బు నుంచి పెట్టుకున్న ఖర్చు పరిమితి చూడండి.",
    both: "ప్లాన్‌లో రెండు విషయాలు చూడండి: మీ వ్యాపార వివరాలు, వ్యాపారాల కోసం ఇంటి డబ్బు నుంచి పెట్టుకున్న ఖర్చు పరిమితి.",
    next: "మీ వ్యాపార వివరాలు, ఇంటి ఖర్చు పరిమితి నమోదయ్యాయి. లాభం పేజీలో నమోదు చేసిన వివరాలు ఎంచుకుని, మొదటి సరుకు కోసం ముందుగా ఎంత ఇవ్వాలో మీరే నమోదు చేయండి.",
    limit: "ఖర్చులకు ముందు మీ అన్ని వ్యాపారాలకూ కలిపి పెట్టుకున్న పరిమితి ఇది. ఇది చేతిలో ఉన్న డబ్బు కాదు; ఈ వ్యాపారానికి మిగిలిన మొత్తమూ కాదు.",
    plan: "ప్లాన్ తెరిచి చూడండి", profit: "లాభం ట్యాబ్ ఎక్కడుందో చూడండి", retry: "మీ వ్యాపార వివరాలు చూడలేకపోయాం. వీలున్నప్పుడు మళ్లీ ప్రయత్నించండి.",
  },
  hi: {
    check: "पहली खेप से पहले क्या देखना है?", loading: "आपने जिन कारोबारी जानकारियों की पुष्टि की है, उन्हें देख रहे हैं…",
    profile: "पहले प्लान में अपने कारोबार की जानकारी देखें और उसकी पुष्टि करें।", budget: "प्लान में देखें कि आपने कारोबार पर घर के पैसे खर्च करने की क्या सीमा रखी है।",
    both: "प्लान में दो बातें देखें: अपने कारोबार की जानकारी और कारोबार पर घर के पैसे खर्च करने की सीमा।",
    next: "आपके कारोबार की जानकारी और घर के पैसे खर्च करने की सीमा दर्ज है। मुनाफ़ा खोलें, दर्ज जानकारी चुनें और पहली खेप के लिए खुद वह रकम भरें जो पहले चुकानी होगी।",
    limit: "यह खर्च से पहले आपके सभी कारोबारों के लिए घर की कुल सीमा है। यह न हाथ में नकद है, न इस कारोबार के लिए बची रकम।",
    plan: "प्लान खोलकर देखें", profit: "मुनाफ़े वाले टैब पर जाएँ", retry: "जानकारी नहीं देख पाए। जब चाहें फिर कोशिश करें।",
  },
} as const;
export const ceilingLabel: Record<Language, string> = {
  en: "Household ceiling for business spending", te: "వ్యాపారాల కోసం ఇంటి డబ్బు ఖర్చు పరిమితి",
  hi: "कारोबार पर घर के पैसे खर्च करने की सीमा", kn: "ವ್ಯಾಪಾರಕ್ಕಾಗಿ ಮನೆಯ ಹಣದ ಖರ್ಚಿನ ಮಿತಿ",
  ml: "വ്യാപാരത്തിന് വീട്ടുപണത്തിൽ നിന്നുള്ള ചെലവുപരിധി", ta: "தொழிலுக்கான வீட்டுப் பணச் செலவு வரம்பு",
};
type Phase = "idle" | "loading" | "retry" | "profile" | "budget" | "both" | "next";
function validBasis(p: ReviewedBusinessProfileBasis) {
  return p && typeof p.profile_basis?.profile_id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p.profile_basis?.profile_id ?? "") &&
    Number.isSafeInteger(p.profile_basis.version) && p.profile_basis.version > 0 &&
    ["food","tailoring","retail_vending","care_repair","tuition","crafts","custom"].includes(p.business_category) &&
    ["make_to_order","buy_resell","service_time"].includes(p.economic_archetype) &&
    typeof p.unit_label === "string" && Boolean(p.unit_label.trim()) && Array.from(p.unit_label).length <= 40 &&
    !/[\u0000-\u001f\u007f]/u.test(p.unit_label);
}

// This visit receives an authenticated scope, never an owner-wide expense sum or a persisted plan cap.
export function DecisionReadiness({ locale, token, capKnown, scope, isCurrent, openPlan, focusProfit }: {
  locale: Locale; token: string; capKnown: boolean; scope: object; isCurrent: () => boolean;
  openPlan: () => void; focusProfit: () => void;
}) {
  const w = words[locale];
  const [view, setView] = useState<{ scope: object; phase: Phase } | null>(null);
  const slot = useRef<{ scope: object; phase: Phase } | null>(null);
  useLayoutEffect(() => {
    slot.current = { scope, phase: "idle" };
    return () => { slot.current = null; };
  }, [scope]);
  const phase = view?.scope === scope ? view.phase : "idle";
  function owns(expected: Phase) {
    return isCurrent() && slot.current?.scope === scope && slot.current.phase === expected;
  }
  function set(phase: Phase) { const next = { scope, phase }; slot.current = next; setView(next); }
  async function check() {
    if ((phase !== "idle" && phase !== "retry") || !owns(phase)) return;
    set("loading"); const request = slot.current;
    const current = () => request === slot.current && owns("loading");
    try {
      const basis = await apiClient.getReviewedProfileBasis(token);
      if (current()) set(validBasis(basis) ? capKnown ? "next" : "budget" : "retry");
    } catch (error) {
      if (!current()) return;
      const absent = error instanceof ApiError && (
        (error.status === 404 && error.code === "BUSINESS_PROFILE_NOT_SET") ||
        (error.status === 409 && error.code === "BUSINESS_PROFILE_REVIEW_REQUIRED"));
      set(absent ? capKnown ? "profile" : "both" : "retry");
    }
  }
  function choose() {
    if (!owns(phase) || !["next","profile","budget","both"].includes(phase)) return;
    if (phase === "next") { focusProfit(); return; }
    slot.current = null; openPlan();
  }
  const btn = "min-h-[48px] rounded-xl border border-primary px-4 py-2 font-bold text-primary";
  return <section className="daybook-paper space-y-2" data-testid="decision-readiness">
    {(phase === "idle" || phase === "retry") && <button type="button" className={btn} onClick={check} data-testid="readiness-check">{w.check}</button>}
    {phase !== "idle" && <p role="status" data-testid={"readiness-" + phase}>{w[phase]}</p>}
    {phase === "next" && <p>{w.limit}</p>}
    {["next","profile","budget","both"].includes(phase) &&
      <button type="button" className={btn} onClick={choose} data-testid="readiness-open">{phase === "next" ? w.profit : w.plan}</button>}
  </section>;
}
