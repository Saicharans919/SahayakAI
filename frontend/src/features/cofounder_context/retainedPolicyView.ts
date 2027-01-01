// Legacy scheme matches carry no reviewer, admission, as-of date or rights.
// A name, old outcome or government URL cannot authenticate their prose.
import type { CoFounderProposal, CoFounderTurnResponse } from "../../api/client";
import type { Language } from "../../i18n";

const COPY = {
  en: { checks:"Schemes and checks", unknown:"Programme information", ideas:"Business ideas", office:"Office referrals", guide:"Business guide", summary:"We haven’t confirmed which rules or schemes apply to your work.", next:"Check with the official source for your activity and work location.", category:"This check was not applied to the reported activity category. It does not establish an exemption.", doc:"Prepare a document checklist for my work." },
  te: { checks:"పథకాలు, పరిశీలనలు", unknown:"పథకం గురించి", ideas:"వ్యాపార ఆలోచనలు", office:"కార్యాలయ వివరాలు", guide:"వ్యాపారానికి సూచనలు", summary:"మీ పనికి ఏ నిబంధనలు లేదా పథకాలు వర్తిస్తాయో ఇంకా నిర్ధారించలేదు.", next:"మీ పని, పని చేసే ప్రదేశం చెప్పి అధికారిక కార్యాలయంలో తెలుసుకోండి.", category:"మీరు చెప్పిన పని రకానికి ఈ పరిశీలన చేయలేదు. అంతమాత్రాన మినహాయింపు ఉన్నట్లు కాదు.", doc:"నా పనికి సంబంధించిన పత్రాల జాబితా తయారు చేయండి." },
  hi: { checks:"योजनाएँ और जाँच", unknown:"योजना की जानकारी", ideas:"कारोबार के सुझाव", office:"दफ़्तर की जानकारी", guide:"कारोबार के लिए मार्गदर्शन", summary:"आपके काम पर कौन-से नियम या योजनाएँ लागू होती हैं, इसकी पुष्टि नहीं हुई है।", next:"अपना काम और काम की जगह बताकर आधिकारिक स्रोत से जाँचें।", category:"आपने जिस तरह का काम बताया, उसके लिए यह जाँच नहीं की गई। इसका मतलब यह नहीं कि छूट मिली है।", doc:"मेरे काम के लिए कागज़ों की सूची बनाएँ।" },
} as const;

export function retainedPolicyCopy(locale: Language) {
  return COPY[locale === "te" || locale === "hi" ? locale : "en"];
}

const TOPICS = new Map<string, string>([
  ["FSSAI_REG_2026", "FSSAI"], ["GST_TRIAGE_CGST", "GST"], ["UDYAM_MICRO_2025", "Udyam"],
  ["PM_VISHWAKARMA_2023", "PM Vishwakarma"], ["PM_SVANIDHI_2020", "PM SVANidhi"],
  ["SHOP_ESTABLISHMENT_TRIAGE", "Shops & Establishments"], ["PMMY_MUDRA", "PMMY"],
  ["PMEGP_KVIC_STATUS", "PMEGP"], ["DPDP_ACT_RULES_2025", "DPDP"],
  ["DAY_NRLM_SHG_CREDIT", "DAY-NRLM"], ["RSETI_FREE_TRAINING", "RSETI"],
]);
export const retainedPolicyTopic = (code: string, language: Language) =>
  TOPICS.get(code) ?? retainedPolicyCopy(language).unknown;

export function policyPresentation(p?: CoFounderProposal | null): "checks" | "ideas" | "guide" | "office" | undefined {
  // The legacy locator's proposal.summary is a copy of its old GST threshold note.
  if (p?.intent === "locate_office" && p.office_locator?.gst_threshold_note) return "office";
  if (p?.intent === "check_schemes") return "checks";
  if (p?.intent === "explore_business" && p.business_options?.some(o => o.schemes?.length)) return "ideas";
  if (p?.intent === "business_playbook_guide" && p.playbook_guide?.compliance_notes?.length) return "guide";
}

export function turnHasLegacyPolicy(turn: CoFounderTurnResponse, extra?: CoFounderProposal[]) {
  return turn.intent === "check_schemes" || !!policyPresentation(turn.proposal) || !!extra?.some(policyPresentation);
}
