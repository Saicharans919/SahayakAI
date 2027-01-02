// Legacy scheme matches carry no reviewer, admission, as-of date or rights.
// A name, old outcome or government URL cannot authenticate their prose.
import type { CoFounderProposal, CoFounderTurnResponse } from "../../api/client";
import type { Language } from "../../i18n";
import {redactFounderText} from "./founder-text-redaction";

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


// A mixed response can contain useful business planning alongside an unreviewed
// scheme row. Only admit an intact, independently framed business-check sentence.
// This is NOT a policy validator: scheme/office replies and raw policy outcomes
// still remain entirely held, even when an old source URL is present.
const NON_POLICY_INTENTS=new Set(["explore_business","business_playbook_guide","clarify"]);
const POLICY_OR_AUTHORITY= /\b(?:scheme|schemes|government|official|authority|authorities|eligible|eligibility|qualif\w*|entitl\w*|grant|grants|subsid\w*|benefit\w*|loan\w*|borrow\w*|bank\w*|lender\w*|credit|funding|register\w*|registration\w*|licen[cs]\w*|permit\w*|approval\w*|approv\w*|exempt\w*|tax\w*|gst|fssai|udyam|mudra|pmegp|svanidhi|requirement\w*|mandatory|legal|law|rule\w*|compli\w*|certificate\w*|document\w*|office\w*|application\w*|apply|fee\w*|guarante\w*|definitely|entirely|confirmed|verified)\b|(?:పథక|ప్రభుత్వ|అధికార|అర్హ|రుణ|అప్పు|లోన్|బ్యాంకు|సబ్సిడీ|లబ్ధి|లైసెన్స్|అనుమతి|నమోదు|మంజూరు|పన్ను|జీఎస్టీ|చట్ట|నిబంధన|మినహాయింపు|దరఖాస్తు|ఫీజు|గ్యారంటీ|ఖాయం|ఆమోద|ధ్రువీకరణ)|(?:योजना|सरकार|सरकारी|अधिकारी|पात्र|योग्य|ऋण|कर्ज़?|लोन|बैंक|सब्सिडी|लाभार्थी|लाइसेंस|अनुमति|पंजीकरण|रजिस्ट्र|मंज़?ूर|टैक्स|जीएसटी|कानून|नियम|छूट|आवेदन|शुल्क|गारंटी|पक्की|पक्का|प्रमाण)/iu;
// Romanized speech and borrowed words can carry the same authority claims.
// Retained narrative is deliberately nonnumeric: checked structured figures
// remain available in their dedicated proposal cards, never as prose promises.
const ROMAN_POLICY= /\b(?:yojan\w*|sarkar\w*|sarkari|arhat\w*|arhul\w*|patra\w*|patrat\w*|karz\w*|karj\w*|runa\w*|runam|appu\w*|udhar\w*|vaddi|sahukar\w*|anumati\w*|namodu\w*|panjikaran\w*|darakhast\w*|darakhastu\w*|manjur\w*|manjoor\w*|chhoot\w*|subsidy|nidhi\w*|rahat\w*|pension\w*|faayda\w*|laabh\w*|labh\w*)\b/iu;
const OUTCOME_CLAIM= /\b(?:earn\w*|profit\w*|income\w*|revenue\w*|guarante\w*|certain\w*|definite\w*|sure\w*|risk[- ]?free|success\w*|will\s+(?:sell|buy|attract|get|make|receive)|could\s+(?:attract|earn)|high\s+demand|steady\s+demand|ready\s+customers|money\s+back|return\s+on\s+investment)\b|(?:లాభం|లాభాల|ఆదాయం|సంపాద|అమ్ముడవు|డిమాండ్\s+ఎక్కువ|ఖచ్చిత|నిశ్చయ|తప్పకుండా)|(?:कमाई|मुनाफ|आमदनी|आय\s+होगी|लाभ\s+होगा|बिक\s+जाएगा|पक्क[ाी]|ज़रूर|जरूर|माँग\s+बहुत|मांग\s+बहुत)|\b(?:kamai|munafa|aamdani|pakk\w*|zaroor|jaroor|sampadan\w*|labham)\b/iu;
const NUMBER_OR_MONEY=/[\p{N}₹$€£%]/u;
const NEGATED_SPEND= /\b(?:without\s+spending|before\s+spending|before\s+you\s+spend|do\s+not\s+spend|don['’]t\s+spend|no\s+spending)\b|(?:ఖర్చు\s+చేయకుండా|ఖర్చు\s+పెట్టకుండా|ఖర్చు\s+చేసే\s+ముందు)|(?:बिना\s+खर्च(?:\s+किए)?|खर्च\s+करने\s+से\s+पहले|खर्च\s+मत\s+करें)/giu;
const BUSINESS_TOPIC= /\b(?:business|customer\w*|buyer\w*|sell\w*|sales?|stock|ingredient\w*|product\w*|service\w*|pric\w*|cost\w*|market\w*|demand|supplier\w*|menu|tea|stall|kitchen|sample\w*|offer\w*|savings|cash|household|idea\w*|tool\w*|work|time|cook\w*|packag\w*|food|location|equipment)\b|(?:వ్యాపార|కొనేవా|కస్టమ|వినియోగదార|అమ్మక|ధర|ఖర్చు|డిమాండ్|మార్కెట్|చాయ్|టీ|దుకాణ|వంట|పొదుపు|డబ్బు|పని|సరుకు|సమయం|పరికర|స్థల)|(?:कारोबार|व्यापार|ग्राहक|खरीददार|बिक्री|बेच|सामान|दाम|कीमत|खर्च|लागत|माँग|मांग|बाज़ार|बाजार|चाय|दुकान|रसोई|बचत|पैस|काम|समय|औज़ार|जगह)/iu;
const BUSINESS_CHECK= /\b(?:ask|check|compare|test|consider|review|explore|estimate|plan|options?|find\s+out|start\s+small|before|first\s+talk|could|might|try)\b|(?:చూడ|తెలుసు|అడగ|అడిగ|పరిశీల|పోల్చ|పరీక్ష|ఆలోచ|ప్లాన్|ముందు|మార్గ)|(?:पूछ|जाँच|जांच|देख|तुलना|परख|सोच|योजना\s+बना|प्लान|पहले|विकल्प|समझ)/iu;
const UNTRUSTED_FRAGMENT= /(?:https?:|www\.|[\p{Cc}\p{Cf}]|[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+|[<>{}])/iu;
const SPEND_DIRECTIVE= /\b(?:buy|purchase|pay|spend|invest|order|commit|take\s+out)\b|(?:కొనండి|కొనేయండి|చెల్లించండి|ఖర్చు\s*పెట్టండి|పెట్టుబడి\s*పెట్టండి)|(?:ख़?रीदें|ख़?रीद\s+लीजिए|भुगतान\s+करें|खर्च\s+करें|निवेश\s+करें)/iu;
export function retainedBusinessNarrative(turn:CoFounderTurnResponse,extra?:CoFounderProposal[]):string|null{
 if(!turnHasLegacyPolicy(turn,extra)||!NON_POLICY_INTENTS.has(turn.intent)||turn.proposal&&turn.proposal.intent!==turn.intent)return null;
 const raw=turn.assistant_reply;
 if(typeof raw!=="string"||raw.trim()!==raw||!raw||Array.from(raw).length>1000)return null;
 // Line separators are used only to delimit sentences, not admitted as controls.
 const valid=raw.split(/(?<=[.!?।])\s+|\r?\n+/u).map(s=>s.trim()).filter(s=>{
  return s.length>0&&/[.!?।]$/u.test(s)&&redactFounderText(s)===s&&!UNTRUSTED_FRAGMENT.test(s)&&!POLICY_OR_AUTHORITY.test(s)&&!ROMAN_POLICY.test(s)&&!OUTCOME_CLAIM.test(s)&&!NUMBER_OR_MONEY.test(s)&&!SPEND_DIRECTIVE.test(s.replace(NEGATED_SPEND,""))&&BUSINESS_TOPIC.test(s)&&BUSINESS_CHECK.test(s);
 });
 return valid.length?valid.join(" "):null;
}
