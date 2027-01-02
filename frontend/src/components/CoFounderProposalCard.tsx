import {
  Camera,
  Check,
  CheckCircle2,
  Pencil,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { apiClient } from "../api/client";
import {ProfitInputReview} from "../features/cofounder_context/ProfitInputReview";
import {convertIndicDigits,hasAmbiguousDigitScript} from "../features/entries/draft";
import type {ConfirmedProfitInputs} from "../features/cofounder_context/profit-inputs";

import type {
  CoFounderActiveBusinessInput,
  CoFounderDocumentPacketProposal,
  CoFounderDocumentPdfRequest,
  CoFounderBusinessOption,
  CoFounderMoneyDraftProposal,
  CoFounderProfitProposal,
  CoFounderProposal,
  CoFounderSchemeMatch,
} from "../api/client";
import type { Language, TranslationBundle } from "../i18n";
import { policyPresentation, retainedPolicyCopy, retainedPolicyTopic } from "../features/cofounder_context/retainedPolicyView";
import {referenceOnly} from "../features/cofounder_context/followUpQuestions";
import betaCards from "../i18n/beta-cards.json";
import betaGST from "../i18n/beta-gst.json";
import betaFSSAI from "../i18n/beta-fssai.json";
import { getDaybookCopy } from "../i18n/daybookCopy";
import { formatInr, humanizeActionType } from "../i18n/humanize";
import { pickLocalized } from "../i18n/localize";

const CATCHMENT_NOTICE_COPY = {
  heading: {
    en: "Confirm exact municipal ward and revenue district before relying on a PIN",
    te: "పిన్ కోడ్‌పై ఆధారపడే ముందు ఖచ్చితమైన మునిసిపల్ వార్డు మరియు రెవెన్యూ జిల్లాను నిర్ధారించండి",
    hi: "पिन कोड पर निर्भर होने से पहले सटीक नगर वार्ड और राजस्व जिले की पुष्टि करें",
  },
  fallbackNote: {
    en: "A PIN code is only a postal lead. Municipal limits, revenue district boundaries, and work vs. delivery areas must be confirmed separately.",
    te: "పిన్ కోడ్ కేవలం పోస్టల్ సూచన మాత్రమే. మునిసిపల్ పరిధులు, రెవెన్యూ జిల్లా మరియు పని/డెలివరీ ప్రాంతాలను విడివిడిగా నిర్ధారించండి.",
    hi: "पिन कोड केवल डाक संकेत है। नगर सीमा, राजस्व जिला और काम/डिलीवरी क्षेत्र को अलग-अलग पुष्टि करें।",
  },
} as const;

export interface EditedBusinessApproval {
  option: CoFounderBusinessOption;
  offeringName: string;
  totalSavingsInr: string;
  householdReserveInr: string;
}

export interface EditedProfitApproval extends ConfirmedProfitInputs {
  plan: CoFounderProfitProposal;
}

export interface EditedMoneyApproval {
  draft: CoFounderMoneyDraftProposal;
  item: string;
  amountInr: string;
  actionType: CoFounderMoneyDraftProposal["action_type"];
  edited: boolean;
}

export interface VerifiedProfitView {
  dailyProfitInr: number;
  originalDetailsMatch: boolean;
}
interface CoFounderProposalCardProps {
  proposal: CoFounderProposal;
  t: TranslationBundle;
  language: Language;
  hideAmounts: boolean;
  /** Workspace already displays the held-policy notice once for the full turn. */
  policyWarningAlreadyShown?: boolean;
  status: "pending" | "saving" | "approved" | "cancelled" | "unknown";
  savedMessage?: string;
  verifiedProfit?: VerifiedProfitView;
  authToken?: string;
  requestBusiness?: CoFounderActiveBusinessInput;
  durableBusinessSetup?: boolean;
  onApproveBusiness: (data: EditedBusinessApproval) => Promise<void>;
  onApproveProfit: (data: EditedProfitApproval) => Promise<void>;
  onApproveMoney: (data: EditedMoneyApproval) => Promise<void>;
  onVerifyMoney?: () => void;
  onPreviewQuantity?: (n:number)=>void;
  onCancel: () => void;
  onOpenBillScanner: () => void;
  onOpenMyBusiness: () => void;
  onQuickReply: (text: string) => void;
  onSuggestedTopic?: (topic:"office"|"document")=>void;
}

const ACTION_BUTTON = "inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-center text-sm font-bold text-primary disabled:opacity-60";
const PIN_CHOICES = ["500020", "506001", "520001", "523316", "518001", "504293", "271831", "823001"] as const;
const FSSAI_VERIFICATION_COPY = {
  ...betaFSSAI,
  en: { badge: "Needs verification", summary: "The registration or licence type and current fee are not verified for this activity. This is not permission to sell.", next: "Check the official FoSCoS portal before paying." },
  te: { badge: "నిర్ధారణ అవసరం", summary: "ఈ పనికి ఏ నమోదు లేదా లైసెన్స్ అవసరమో, ప్రస్తుత ఫీజు ఎంతో నిర్ధారించలేదు. ఇది అమ్మకాలకు అనుమతి కాదు.", next: "డబ్బు చెల్లించే ముందు అధికారిక FoSCoS పోర్టల్‌లో తెలుసుకోండి." },
  hi: { badge: "पुष्टि बाकी", summary: "इस काम के लिए सही पंजीकरण या लाइसेंस और मौजूदा शुल्क की पुष्टि नहीं हुई है। यह बिक्री की अनुमति नहीं है।", next: "पैसे देने से पहले आधिकारिक FoSCoS पोर्टल पर जाँच करें।" },
} as const;
const GST_VERIFICATION_COPY = {
  ...betaGST,
  en: { badge: "Needs verification", categoryBadge: "Reported category only", summary: "Current GST treatment for this business is not verified.", categorySummary: "This check was not applied to the reported activity category. Current GST treatment is not verified.", next: "Check the actual work state, goods or services supplied, and where and how you sell with a tax adviser.", heading: "Schemes and checks" },
  te: { badge: "నిర్ధారణ అవసరం", categoryBadge: "చెప్పిన పని వర్గానికి మాత్రమే", summary: "ఈ వ్యాపారానికి ప్రస్తుతం GST ఎలా వర్తిస్తుందో నిర్ధారించలేదు.", categorySummary: "మీరు చెప్పిన పని వర్గానికి ఈ పరిశీలన చేయలేదు. ప్రస్తుతం GST ఎలా వర్తిస్తుందో నిర్ధారించలేదు.", next: "పని చేసే రాష్ట్రం, ఇచ్చే వస్తువులు లేదా సేవలు, ఎక్కడ ఎలా అమ్ముతారో పన్ను సలహాదారుతో పరిశీలించండి.", heading: "పథకాలు, పరిశీలనలు" },
  hi: { badge: "पुष्टि बाकी", categoryBadge: "केवल बताई गई काम की श्रेणी", summary: "इस कारोबार पर अभी GST कैसे लागू होता है, इसकी पुष्टि नहीं हुई है।", categorySummary: "बताई गई काम की श्रेणी पर यह जाँच नहीं की गई। अभी GST कैसे लागू होता है, इसकी पुष्टि नहीं हुई है।", next: "काम करने का राज्य, दी जाने वाली वस्तुएँ या सेवाएँ और कहाँ व कैसे बेचते हैं, कर सलाहकार से जाँचें।", heading: "योजनाएँ और जाँच" },
} as const;
const CARD_COPY = {
  ...betaCards,
  en: {tiers:"Pricing options", profit:"Estimated monthly profit", customers:"How to find customers", copy:"Copy WhatsApp pitch", copied:"Pitch copied", copyFail:"Could not copy. Select and copy the pitch below.", pdf:"Prepare my PDF", office:"Find a local office", metro:"Metro", rural:"Rural / aspirational district", docs:"Documents to carry", script:"What to say at the counter", map:"Open in Google Maps ↗", portal:"Official portal ↗", pins:"Choose another PIN", privacy:"Privacy", scam:"Avoid scams", download:"Download ready-to-print PDF", downloading:"Preparing PDF…", downloadError:"The PDF could not be downloaded. Try again.", downloadStarted:"PDF download started.", show:"Show amounts first to copy or download.", notes:"Things to check", verify:"Check the office address and opening hours before travelling.", fallback:"Approximate location; confirm locally.", profitRecheck:"Inputs changed. Verify the daily profit before using it.", invalidNumber:"Enter valid amounts to continue.", invalidReserve:"Enter valid amounts. Keep the home reserve at or below your savings."},
  te: {tiers:"ధరల ఎంపికలు", profit:"నెలకు అంచనా లాభం", customers:"కొత్త కస్టమర్లను ఎలా తెచ్చుకోవాలి", copy:"వాట్సాప్ సందేశం కాపీ చేయండి", copied:"సందేశం కాపీ అయింది", copyFail:"కాపీ కాలేదు. కింద ఉన్న సందేశాన్ని ఎంచుకుని కాపీ చేయండి.", pdf:"నా పత్రం తయారు చేయండి", office:"దగ్గర్లో ఆఫీసు వెతకండి", metro:"నగరం", rural:"గ్రామీణ ప్రాంతం / ఆకాంక్షల జిల్లా", docs:"తీసుకెళ్లాల్సిన పత్రాలు", script:"కౌంటర్లో ఇలా అడగండి", map:"గూగుల్ మ్యాప్స్‌లో చూడండి ↗", portal:"అధికారిక వెబ్‌సైట్ ↗", pins:"మరో పిన్ కోడ్ ఎంచుకోండి", privacy:"గోప్యత", scam:"మోసాల పట్ల జాగ్రత్త", download:"ముద్రించడానికి పత్రం డౌన్‌లోడ్ చేయండి", downloading:"పత్రం సిద్ధమవుతోంది…", downloadError:"పత్రం డౌన్‌లోడ్ కాలేదు. మళ్లీ ప్రయత్నించండి.", downloadStarted:"పత్రం డౌన్‌లోడ్ మొదలైంది.", show:"కాపీ లేదా డౌన్‌లోడ్ కోసం ముందుగా మొత్తాలు చూపించండి.", notes:"చూసుకోవాల్సినవి", verify:"వెళ్లే ముందు చిరునామా, పనివేళలు నిర్ధారించుకోండి.", fallback:"ఇది సుమారు ప్రదేశం. స్థానికంగా నిర్ధారించండి.", profitRecheck:"మీరు మొత్తాలు మార్చారు. ఉపయోగించే ముందు రోజువారీ లాభాన్ని మరోసారి లెక్కించండి.", invalidNumber:"కొనసాగడానికి సరైన మొత్తాలు నమోదు చేయండి.", invalidReserve:"సరైన మొత్తాలు నమోదు చేయండి. ఇంటి కోసం పక్కన పెట్టే మొత్తం మీ పొదుపు కంటే ఎక్కువ ఉండకూడదు."},
  hi: {tiers:"दाम के विकल्प", profit:"महीने का अनुमानित मुनाफ़ा", customers:"नए ग्राहक कैसे ढूँढें", copy:"वॉट्सऐप संदेश कॉपी करें", copied:"संदेश कॉपी हो गया", copyFail:"कॉपी नहीं हुआ। नीचे का संदेश चुनकर कॉपी करें।", pdf:"मेरा दस्तावेज़ तैयार करें", office:"पास का दफ़्तर खोजें", metro:"शहर", rural:"ग्रामीण क्षेत्र / आकांक्षी ज़िला", docs:"साथ ले जाने वाले कागज़", script:"काउंटर पर क्या कहें", map:"गूगल मैप्स में खोलें ↗", portal:"सरकारी वेबसाइट ↗", pins:"दूसरा पिन कोड चुनें", privacy:"निजता", scam:"धोखाधड़ी से बचें", download:"छापने के लिए दस्तावेज़ डाउनलोड करें", downloading:"दस्तावेज़ बन रहा है…", downloadError:"दस्तावेज़ डाउनलोड नहीं हुआ। फिर कोशिश करें।", downloadStarted:"दस्तावेज़ डाउनलोड शुरू हुआ।", show:"कॉपी या डाउनलोड करने से पहले रकम दिखाएँ।", notes:"ध्यान देने योग्य बातें", verify:"जाने से पहले पता और समय जाँच लें।", fallback:"यह अनुमानित जगह है। स्थानीय रूप से पुष्टि करें।", profitRecheck:"रकम बदली है। इस्तेमाल से पहले रोज़ का मुनाफ़ा फिर से जाँचें।", invalidNumber:"आगे बढ़ने के लिए सही रकम भरें।", invalidReserve:"सही रकम भरें। घर के लिए अलग रखी रकम आपकी बचत से ज़्यादा नहीं हो सकती।"},
} as const;
function approvedLink(raw: string | null | undefined, kind: "portal" | "map"): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return undefined;
    if (kind === "portal") return u.hostname === "gov.in" || u.hostname.endsWith(".gov.in") ? u.href : undefined;
    return ["www.google.com","google.com","maps.google.com","www.google.co.in","maps.google.co.in"].includes(u.hostname)
      && /^\/maps(?:\/|$)/.test(u.pathname) ? u.href : undefined;
  } catch { return undefined; }
}
function decimalSignificantDigits(value: string): string {
  const [left, right = ""] = value.trim().split(".");
  return (left.replace(/^0+/, "") || "0") + "." + right.replace(/0+$/, "");
}
function parseApprovalAmount(value: string): {canonical:string;paise:bigint} | null {
  // Never strip arbitrary punctuation, mix scripts, round paise, or coerce
  // empty input to zero. A locally entered valid 0 is explicit.
  const text=value.trim();
  if(!text||hasAmbiguousDigitScript(text))return null;
  const raw=convertIndicDigits(text);
  if(!/^(?:[0-9]+|[1-9][0-9]{0,2}(?:,[0-9]{3})+|[1-9][0-9]?(?:,[0-9]{2})+,[0-9]{3})(?:\.[0-9]{1,2})?$/.test(raw))return null;
  const canonical=raw.replace(/,/g,"");
  const [whole,fraction=""]=canonical.split(".");
  const paise=BigInt(whole!)*100n+BigInt(fraction.padEnd(2,"0"));
  return paise<=BigInt(Number.MAX_SAFE_INTEGER)?{canonical,paise}:null;
}
function cleanPdfText(value: string, limit: number): string {
  return value.normalize("NFKC").replace(/(?<![\p{L}\p{N}])[A-Z]{5}\p{Nd}{4}[A-Z](?![\p{L}\p{N}])/giu, " ").replace(/(?<!\p{Nd})\p{Nd}{4}[ -]?\p{Nd}{4}[ -]?\p{Nd}{4}(?!\p{Nd})/gu, " ").trim().slice(0, limit);
}
function pdfBody(p: CoFounderDocumentPacketProposal, language: Language, active?: CoFounderActiveBusinessInput): CoFounderDocumentPdfRequest {
  if (active?.title?.trim().toLowerCase() !== p.business_title.trim().toLowerCase()) active = undefined;
  return {
    doc_type: p.doc_type, language_code: language, business_title: cleanPdfText(p.business_title, 160),
    business_category: p.business_category, business_key: active?.business_key ?? undefined,
    pincode: p.pincode && /^[1-9]\d{5}$/.test(p.pincode) ? p.pincode : undefined,
    state: cleanPdfText(p.state, 80) || undefined, area_type: p.area_type,
    startup_budget_inr: p.startup_budget_inr, safe_reserve_inr: p.safe_reserve_inr,
    total_savings_inr: active?.total_savings_inr ?? undefined,
    selling_price_per_unit_inr: p.selling_price_inr, unit_cost_inr: p.unit_cost_inr, units_per_day: p.units_per_day,
    unit_label: active?.pricing_snapshot?.unit_label ? cleanPdfText(active.pricing_snapshot.unit_label, 40) : undefined,
    counter_script: cleanPdfText(p.counter_script || "", 500) || undefined,
  };
}

export function CoFounderProposalCard({
  proposal,
  t,
  language,
  hideAmounts,
  policyWarningAlreadyShown = false,
  status,
  savedMessage,
  verifiedProfit,
  authToken,
  requestBusiness,
  durableBusinessSetup=false,
  onApproveBusiness,
  onApproveProfit,
  onApproveMoney,
  onVerifyMoney,
  onPreviewQuantity,
  onCancel,
  onOpenBillScanner,
  onOpenMyBusiness,
  onQuickReply,onSuggestedTopic,
}: CoFounderProposalCardProps) {
  const cf = t.cofounder;
  const copy = CARD_COPY[language];
  const [actionNotice, setActionNotice] = useState("");
  const [downloading, setDownloading] = useState(false);
  const downloadingRef = useRef(false);
  const approvalRef = useRef(false);
  const pdfRequest = useRef<AbortController | null>(null);
  const masked = useRef(hideAmounts);
  masked.current = hideAmounts;
  useEffect(() => {
    if (hideAmounts) pdfRequest.current?.abort();
    return () => { pdfRequest.current?.abort(); };
  }, [hideAmounts, authToken]);
  const guide = proposal.playbook_guide;
  const locator = proposal.office_locator;
  // area_type is an old required API fallback, not actual confirmation.
  // A candidate result can include a reported rural/urban hint, still not proof.
  // Older payloads omit the two authority fields. Narrow them on the wire;
  // never promote a fallback, a mismatched value or a truthy/falsey substitute.
  const confirmedArea = locator?.source === "curated_verified"
    && "candidate_only" in locator && locator.candidate_only === false
    && "area_classification" in locator
    && (locator.area_classification === "metro" || locator.area_classification === "rural_aspirational")
    && locator.area_classification === locator.area_type
    ? locator.area_classification : null;
  const areaUnconfirmed = pickLocalized(language, {
    en: "Work area not verified",
    te: "పని చేసే ప్రాంతం నిర్ధారించలేదు",
    hi: "काम की जगह की पुष्टि नहीं हुई है",
  });
  const packet = proposal.document_packet;
  const genericMasked = t.home.summaryVoiceMasked;
  // With money hidden, don't leak amounts through unstructured copy, ARIA
  // labels, the clipboard, printed files or a download filename.
  const detail = (value: string) => hideAmounts ? genericMasked : value;
  const showList = (items: string[]) => <ul className="list-disc space-y-1 pl-5">{items.map((v,i) => <li key={i}>{detail(v)}</li>)}</ul>;
  const portal = (url?: string | null, label?: string) => {
    const href = approvedLink(url, "portal");
    return href ? <a className={ACTION_BUTTON} href={href} target="_blank" rel="noopener noreferrer">{label || copy.portal}</a> : null;
  };
  async function copyPitch() {
    if (hideAmounts || !guide?.marketing_script) return;
    try { await navigator.clipboard.writeText(guide.marketing_script); setActionNotice(copy.copied); }
    catch { setActionNotice(copy.copyFail); }
  }
  async function download() {
    if (!packet || hideAmounts || downloadingRef.current) return;
    downloadingRef.current = true; setDownloading(true); setActionNotice("");
    const controller = new AbortController(); pdfRequest.current = controller;
    let url: string | undefined;
    try {
      const body = {...pdfBody(packet, language, requestBusiness),hide_amounts:masked.current};
      const blob = await apiClient.coFounderDocumentPdf(body, authToken, controller.signal);
      if (controller.signal.aborted || masked.current) return;
      url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "sahayak_" + body.doc_type + "_" + (body.pincode || "no_pin") + ".pdf";
      document.body.appendChild(anchor);
      try { anchor.click(); } finally { anchor.remove(); }
      setActionNotice(copy.downloadStarted);
    } catch { if (!controller.signal.aborted) setActionNotice(copy.downloadError); }
    finally {
      if (url) { const cleanup = url; setTimeout(() => URL.revokeObjectURL(cleanup), 1000); }
      if (pdfRequest.current === controller) pdfRequest.current = null;
      downloadingRef.current = false; setDownloading(false);
    }
  }
  const businessOptions = proposal.business_options ?? [];
  const moneyDrafts = proposal.money_drafts ?? [];
  const schemes = proposal.schemes ?? [];
  const clarifyOptions = Array.isArray(proposal.clarify_options)?proposal.clarify_options.slice(0,8).filter(opt=>!!opt&&referenceOnly(opt.label)!==null&&referenceOnly(opt.reply_text)!==null):[];

  const editEpoch=useRef(0);
  const renderedEpoch=editEpoch.current;
  const [selectedOptIdx, setSelectedOptIdx] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  useEffect(() => { if (hideAmounts) setEditOpen(false); }, [hideAmounts]);

  const activeOpt = businessOptions[selectedOptIdx] ?? businessOptions[0] ?? null;
  // Workspace supplies exactly one wire row per independent approval surface.
  const firstDraft = moneyDrafts.length === 1 ? moneyDrafts[0] : null;

  // Optional edit buffers (only shown when founder taps Edit Details)
  const [editBizName, setEditBizName] = useState(activeOpt?.title ?? "");
  // An option's illustrative budget is not the founder's actual savings.
  // Require an explicit founder-entered pair before any business setup write.
  const [editSavings, setEditSavings] = useState("");
  const [editReserve, setEditReserve] = useState("");

  const [editItem, setEditItem] = useState(firstDraft?.item ?? "");
  const [editAmount, setEditAmount] = useState(
    String(firstDraft?.amount_inr ?? ""),
  );
  const [editKind, setEditKind] = useState<CoFounderMoneyDraftProposal["action_type"]>(
    firstDraft?.action_type ?? "expense",
  );

  const fmt = (val: string | number | null | undefined) => {
    const n = Number(val ?? 0);
    return formatInr(Number.isFinite(n) ? n : 0, {
      hideAmounts,
      showDecimals: true,
    });
  };

  function handleSelectOption(idx: number) {
    editEpoch.current++;
    setSelectedOptIdx(idx);
    const opt = businessOptions[idx];
    if (opt) {
      setEditBizName(opt.title);
    }
  }

  const savings = parseApprovalAmount(editSavings);
  const reserve = parseApprovalAmount(editReserve);
  const amount = parseApprovalAmount(editAmount);
  const validBusinessName=!durableBusinessSetup||Boolean((editBizName.trim()||activeOpt?.title||"").trim())&&Array.from((editBizName.trim()||activeOpt?.title||"").trim()).length<=80;
  const validBusiness = savings !== null && reserve !== null && reserve.paise <= savings.paise && validBusinessName;
  const validEntry = amount !== null && amount.paise > 0n;
  // A calculated projection from suggested inputs is not the founder's reviewed profit.
  const needsProfitRecheck = Boolean(proposal.intent === "plan_profit" && !verifiedProfit);
  const showOriginalProfitDetails = !needsProfitRecheck && (verifiedProfit?.originalDetailsMatch ?? true);
  const invalidApproval = proposal.intent === "explore_business" ? !validBusiness
    : proposal.intent === "record_money" ? !validEntry
    : false;

  async function handleApproveClick() {
    if (approvalRef.current || renderedEpoch!==editEpoch.current || status !== "pending" || masked.current || !proposal.can_approve || invalidApproval) return;
    approvalRef.current = true;
    try { await approveCurrent(); } finally { approvalRef.current = false; }
  }
  async function approveCurrent() {
    if (proposal.intent === "explore_business" && activeOpt && validBusiness && savings && reserve) {
      await onApproveBusiness({
        option: activeOpt,
        offeringName: editBizName.trim() || activeOpt.title,
        totalSavingsInr: savings.canonical,
        householdReserveInr: reserve.canonical,
      });
      return;
    }
    if (proposal.intent === "record_money" && firstDraft && validEntry && amount) {
      const nextItem = editItem.trim() || firstDraft.item;
      const edited = decimalSignificantDigits(amount.canonical) !== decimalSignificantDigits(String(firstDraft.amount_inr)) ||
        editKind !== firstDraft.action_type ||
        nextItem !== firstDraft.item;
      await onApproveMoney({
        draft: firstDraft,
        item: nextItem,
        amountInr: amount.canonical,
        actionType: editKind,
        edited,
      });
    }
  }

  // Do not leave arbitrary, amount-bearing free text in the DOM/clipboard or accessibility tree.
  if(status==="unknown")return <section data-testid="proposal-save-unknown" role="status" className="cf-private-card"><ShieldCheck size={19} aria-hidden="true"/>
    <p>{getDaybookCopy(language).unknownSave}</p>{onVerifyMoney && !hideAmounts && <button type="button" onClick={onVerifyMoney} className={ACTION_BUTTON}>{getDaybookCopy(language).checkSave}</button>}<button type="button" onClick={onOpenMyBusiness} className={ACTION_BUTTON}>{cf.viewInBusiness}</button></section>;
  if (hideAmounts && status!=="cancelled") return <section data-testid={`proposal-card-${proposal.intent}`} className="cf-private-card"><ShieldCheck size={19} aria-hidden="true"/>
    <p>{genericMasked}</p><span data-amount="true">{formatInr(0,{hideAmounts:true})}</span></section>;
  if (status === "cancelled") {
    return (
      <div
        data-testid="proposal-cancelled-card"
        className="rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-3 text-sm font-semibold text-inkMuted"
      >
        {cf.cancelledToast}
      </div>
    );
  }

  if (proposal.intent==="record_money" && status==="approved") return <section data-testid="proposal-card-record_money" className="cf-private-card">
    <span data-testid="proposal-saved-badge" role="status">{savedMessage || cf.savedToBusiness}</span>
    <button type="button" data-testid="proposal-view-business-btn" onClick={onOpenMyBusiness} className={ACTION_BUTTON}>{cf.viewInBusiness}</button></section>;
  const renderSchemeBadge = (s: CoFounderSchemeMatch) => {
    const gst = GST_VERIFICATION_COPY[language];
    const food = FSSAI_VERIFICATION_COPY[language];
    const categoryOnly = s.outcome === "not_applicable" && s.matched_tier === null;
    const display = s.rule_code === "GST_TRIAGE_CGST"
      ? { badge: categoryOnly ? gst.categoryBadge : gst.badge, summary: categoryOnly ? gst.categorySummary : gst.summary, next: gst.next }
      : s.rule_code === "FSSAI_REG_2026"
        ? { badge: categoryOnly ? gst.categoryBadge : food.badge, summary: categoryOnly ? neutral.category : food.summary, next: categoryOnly ? neutral.next : food.next }
        : { badge: gst.badge, summary: neutral.summary, next: neutral.next };
    return <div key={s.rule_code} className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-bold text-ink">{retainedPolicyTopic(s.rule_code, language)}</span>
        <span className="rounded-full px-2.5 py-0.5 text-xs font-bold bg-surfaceRaised text-inkMuted border border-borderStrong">{display.badge}</span>
      </div>
      {(!policyWarningAlreadyShown||display.summary!==neutral.summary)&&<p className="mt-1 text-inkMuted">{display.summary}</p>}
      {(!policyWarningAlreadyShown||display.next!==neutral.next)&&<p className="mt-1 font-semibold text-primary">{display.next}</p>}
    </div>;
  };
  const neutral = retainedPolicyCopy(language);
  const policyKind = policyPresentation(proposal);
  const canApprove = proposal.can_approve && ["explore_business", "record_money", "plan_profit"].includes(proposal.intent);

  return (
    <section
      data-testid={`proposal-card-${proposal.intent}`}
      className="min-w-0 max-w-full space-y-3 [overflow-wrap:anywhere] rounded-2xl border-2 border-borderStrong bg-surfaceRaised p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-bold text-primary">
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{proposal.intent==="plan_profit"?t.cards.f03.title:policyKind?neutral[policyKind]:detail(proposal.title)}</span>
          </div>
          <p className="mt-0.5 text-sm text-inkMuted">{proposal.intent==="plan_profit"?"":policyKind?(policyWarningAlreadyShown?"":neutral.summary):showOriginalProfitDetails?detail(proposal.summary):""}</p>
        </div>
      </div>

      {proposal.intent === "business_playbook_guide" && guide && (
        <div className="space-y-3 rounded-xl bg-canvas p-3">
          <h3 className="font-bold">{detail(guide.business_title)}</h3>
          {guide.fee_tiers.length > 0 && <div><h4 className="font-bold">{copy.tiers}</h4>
            {guide.fee_tiers.map((tier,i) => <div key={i} className="my-1 rounded-xl border border-borderSubtle p-3">
              <strong>{detail(tier.tier_name)}</strong> <span data-amount="true">{hideAmounts ? fmt(0) : tier.price_range_inr || fmt(tier.suggested_price_inr)}</span>
              {tier.notes && <p>{detail(tier.notes)}</p>}
            </div>)}</div>}
          {guide.verified_profit_plan && <p className="font-bold text-primary">{copy.profit}: <span data-amount="true">{fmt(guide.estimated_monthly_profit_inr)}</span></p>}
          {guide.customer_acquisition_steps.length > 0 && <div><h4 className="font-bold">{copy.customers}</h4>{showList(guide.customer_acquisition_steps)}</div>}
          {guide.compliance_notes.length > 0 && <div><h4 className="font-bold">{copy.notes}</h4><p>{policyWarningAlreadyShown?GST_VERIFICATION_COPY[language].badge:neutral.next}</p></div>}
          {guide.marketing_script && <div className="space-y-1"><p className="select-text">{detail(guide.marketing_script)}</p>
            <button type="button" disabled={hideAmounts} onClick={() => void copyPitch()} className={ACTION_BUTTON}>{copy.copy}</button></div>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ACTION_BUTTON} onClick={() => onSuggestedTopic?onSuggestedTopic("document"):onQuickReply(neutral.doc)}>{copy.pdf}</button>
            <button type="button" className={ACTION_BUTTON} onClick={() => onSuggestedTopic?onSuggestedTopic("office"):onQuickReply(language === "te" ? "నా దగ్గర కార్యాలయం ఎక్కడ ఉంది?" : language === "hi" ? "मेरे पास का कार्यालय कहाँ है?" : "Find the nearest office")}>{copy.office}</button>
          </div>
        </div>
      )}
      {proposal.intent === "locate_office" && locator && (
        <div className="space-y-3 rounded-xl bg-canvas p-3">
          <h3 className="font-bold">{[locator.locality, locator.district, locator.state, locator.pincode].filter(Boolean).join(", ")}</h3>
          <span data-testid="locator-area-badge" className={`inline-flex rounded-full px-3 py-1 font-semibold ${confirmedArea ? "bg-primarySoft text-primary" : "border border-borderStrong bg-surfaceRaised text-inkMuted"}`}>
            {confirmedArea ? (confirmedArea === "rural_aspirational" ? copy.rural : copy.metro) : areaUnconfirmed}
          </span>
          {locator.catchment_disambiguation_required && (
            <div
              role="note"
              data-testid="catchment-disambiguation-notice"
              className="space-y-1 rounded-xl border border-accent bg-practiceBg p-3 text-sm text-practiceInk"
            >
              <p className="font-bold">
                {detail(pickLocalized(language, CATCHMENT_NOTICE_COPY.heading))}
              </p>
              <p>
                {detail(
                  locator.catchment_boundary_note?.trim()
                    ? locator.catchment_boundary_note
                    : pickLocalized(language, CATCHMENT_NOTICE_COPY.fallbackNote),
                )}
              </p>
            </div>
          )}
          <p>{detail(locator.area_guidance)}</p>
          {locator.gst_threshold_note && <p>{GST_VERIFICATION_COPY[language].summary}</p>}
          <p className="text-sm text-inkMuted">{locator.source === "postal_prefix_fallback" ? copy.fallback : copy.verify}</p>
          {locator.offices.map((office,i) => {
            const href = approvedLink(office.google_maps_url, "map");
            return <div key={i} className="space-y-1 rounded-xl border border-borderStrong bg-surfaceRaised p-3">
              <strong>{office.name}</strong><p>{office.role_label}</p><p>{office.address}</p>
              {office.phone && <p className="text-sm font-semibold">{office.phone}</p>}
              {office.purpose_match && <p>{detail(office.purpose_match)}</p>}
              <div className="flex flex-wrap gap-2">{href && <a href={href} target="_blank" rel="noopener noreferrer" className={ACTION_BUTTON}>{copy.map}</a>}{portal(office.portal_url)}</div>
            </div>;
          })}
          {locator.documents_to_carry.length > 0 && <div><h4 className="font-bold">{copy.docs}</h4>{showList(locator.documents_to_carry)}</div>}
          {!!locator.counter_script && <div><h4 className="font-bold">{copy.script}</h4><p>{detail(locator.counter_script)}</p></div>}
          <div className="flex flex-wrap gap-2">{locator.official_portals.map((p,i) => <span key={i}>{portal(p.url,p.label)}</span>)}</div>
          <h4 className="font-bold">{copy.pins}</h4><div className="flex flex-wrap gap-2">{PIN_CHOICES.map(pin =>
            <button type="button" className={ACTION_BUTTON} key={pin} onClick={() => onQuickReply(pin)}>{pin}</button>)}</div>
        </div>
      )}
      {proposal.intent === "generate_document" && packet && (
        <div className="space-y-3 rounded-xl bg-canvas p-3">
          <h3 className="font-bold">{detail(packet.title)}</h3>{packet.subtitle && <p>{detail(packet.subtitle)}</p>}
          <p>{detail(packet.business_title)}</p>
          {packet.monthly_profit_inr != null && <p>{copy.profit}: <span data-amount="true">{fmt(packet.monthly_profit_inr)}</span></p>}
          {packet.nearest_office_summary && <p>{detail(packet.nearest_office_summary)}</p>}
          {packet.checklist_items.length > 0 && <div><h4 className="font-bold">{copy.docs}</h4>{showList(packet.checklist_items)}</div>}
          {!!packet.counter_script && <div><h4 className="font-bold">{copy.script}</h4><p>{detail(packet.counter_script)}</p></div>}
          {packet.privacy_notice && <p><strong>{copy.privacy}: </strong>{detail(packet.privacy_notice)}</p>}
          {packet.scam_warning && <p><strong>{copy.scam}: </strong>{detail(packet.scam_warning)}</p>}
          {portal(packet.official_portal_url,packet.official_portal_label)}
          <button type="button" data-testid="cofounder-download-pdf" className="flex min-h-[56px] min-w-[56px] w-full items-center justify-center rounded-xl bg-primary px-4 py-3 font-bold text-primaryInk disabled:opacity-60"
            disabled={hideAmounts || downloading} onClick={() => void download()}>{downloading ? copy.downloading : copy.download}</button>
        </div>
      )}
      {hideAmounts && (packet || guide) && <p className="text-sm text-inkMuted">{copy.show}</p>}
      {actionNotice && <p role="status" className="text-sm font-semibold text-ink">{actionNotice}</p>}

      {/* 1. EXPLORE BUSINESS OPTIONS */}
      {proposal.intent === "explore_business" && businessOptions.length > 0 && (
        <div className="space-y-2.5">
          {businessOptions.map((opt, idx) => {
            const selected = idx === selectedOptIdx;
            return (
              <div
                key={opt.option_id}
                data-testid={`proposal-option-${idx}`}
                className={`rounded-2xl border-2 p-3.5 transition-colors ${
                  selected ? "border-primary bg-primarySoft/35" : "border-borderSubtle bg-canvas"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectOption(idx)}
                  aria-pressed={selected}
                  className="flex min-h-[48px] w-full items-start justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <p className="text-base font-extrabold text-ink">{opt.title}</p>
                    <p className="mt-0.5 text-sm text-inkMuted">{opt.why_it_fits}</p>
                  </div>
                  <span
                    className={`mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
                      selected
                        ? "border-primary bg-primary text-primaryInk"
                        : "border-borderStrong bg-surfaceRaised"
                    }`}
                  >
                    {selected && <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />}
                  </span>
                </button>

                <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                  <div className="rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2">
                    <p className="text-xs font-semibold text-inkMuted">{cf.startupCost}</p>
                    <p className="font-extrabold tabular-nums text-ink" data-amount="true">
                      {fmt(opt.startup_cost_inr)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2">
                    <p className="text-xs font-semibold text-inkMuted">{cf.dailyProfitRange}</p>
                    <p className="font-extrabold tabular-nums text-primary" data-amount="true">
                      {hideAmounts
                        ? "₹ ••••"
                        : `${fmt(opt.expected_daily_profit_min_inr)}–${fmt(opt.expected_daily_profit_max_inr)}`}
                    </p>
                  </div>
                  <div className="col-span-2 rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2 sm:col-span-1">
                    <p className="flex items-center gap-1 text-xs font-semibold text-inkMuted">
                      <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <span>{cf.safeSplitLabel}</span>
                    </p>
                    <p className="font-bold tabular-nums text-ink" data-amount="true">
                      {hideAmounts
                        ? "₹ •••• / ₹ ••••"
                        : `${fmt(opt.recommended_home_reserve_inr)} / ${fmt(opt.recommended_business_budget_inr)}`}
                    </p>
                  </div>
                </div>

                {selected && (
                  <div className="mt-3 space-y-2.5 border-t border-borderSubtle pt-3">
                    <div>
                      <p className="text-xs font-bold text-inkMuted">{cf.firstStepsTitle}</p>
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
                        {(opt.first_three_steps ?? []).map((step, sIdx) => (
                          <li key={sIdx}>{step}</li>
                        ))}
                      </ul>
                    </div>

                    {(opt.schemes ?? []).length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-bold text-inkMuted">{GST_VERIFICATION_COPY[language].heading}</p>
                        {(opt.schemes ?? []).map(renderSchemeBadge)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 2. VERIFIED PROFIT PLAN */}
      {proposal.intent === "plan_profit" && proposal.profit_plan && !needsProfitRecheck && (
        <div className="grid grid-cols-2 gap-2.5 text-sm">
          <div className="rounded-xl border border-primary bg-primarySoft/40 p-3">
            <p className="text-xs font-semibold text-inkMuted">{cf.profitLabel}</p>
            <p
              data-testid="proposal-profit-value"
              data-amount="true"
              className="mt-0.5 text-2xl font-extrabold tabular-nums text-primary"
            >
              {fmt(verifiedProfit?.dailyProfitInr ?? proposal.profit_plan.actual_profit_inr)}
            </p>
          </div>
          {onPreviewQuantity && showOriginalProfitDetails && <div className="cf-stepper"><span>{getDaybookCopy(language).priceTest}</span><div>
            <button type="button" className="cf-icon" disabled={proposal.profit_plan.units_per_day<=1} aria-label={getDaybookCopy(language).quantity+" −"} onClick={()=>onPreviewQuantity(proposal.profit_plan!.units_per_day-1)}>−</button>
            <strong>{proposal.profit_plan.units_per_day}</strong><button type="button" className="cf-icon" disabled={proposal.profit_plan.units_per_day>=100000} aria-label={getDaybookCopy(language).quantity+" +"} onClick={()=>onPreviewQuantity(proposal.profit_plan!.units_per_day+1)}>+</button></div></div>}
          {showOriginalProfitDetails && <>
          {proposal.profit_plan.hourly_earnings_inr != null && <div className="rounded-xl border border-borderSubtle bg-canvas p-3">
            <p className="text-xs font-semibold text-inkMuted">{cf.hourlyPayLabel}</p>
            <p data-amount="true" className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">
              {fmt(proposal.profit_plan.hourly_earnings_inr)}
            </p>
          </div>}
          <div className="rounded-xl border border-borderSubtle bg-canvas p-3">
            <p className="text-xs font-semibold text-inkMuted">{cf.shockLabel}</p>
            <p data-amount="true" className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">
              {fmt(proposal.profit_plan.shocked_plus_20_profit_inr)}
            </p>
          </div>
          </>}
        </div>
      )}

      {/* 3. RECORD MONEY DRAFT */}
      {proposal.intent === "record_money" && firstDraft && (
        <div className="rounded-xl border border-borderSubtle bg-canvas p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex rounded-full bg-primarySoft px-2.5 py-0.5 text-xs font-bold text-primary">
                {firstDraft.localized_action_label}
              </span>
              <p className="mt-1 text-base font-extrabold text-ink">
                {detail(firstDraft.item || firstDraft.note)}
              </p>
            </div>
            <p
              data-testid="proposal-money-amount"
              data-amount="true"
              className="text-3xl font-extrabold tabular-nums text-ink"
            >
              {fmt(firstDraft.amount_inr)}
            </p>
          </div>
          {firstDraft.capital_reserve_warning && firstDraft.warning_text && (
            <p className="mt-2 rounded-xl border border-danger bg-dangerSoft px-3 py-2 text-sm font-semibold text-dangerInk">
              {detail(firstDraft.warning_text)}
            </p>
          )}
        </div>
      )}

      {/* 4. SCHEMES LIST */}
      {proposal.intent === "check_schemes" && schemes.length > 0 && (
        <div className="space-y-2">{schemes.map(renderSchemeBadge)}</div>
      )}

      {/* 5. SCAN BILL ACTION */}
      {proposal.intent === "scan_bill" && (
        <button
          type="button"
          data-testid="proposal-open-bill-btn"
          onClick={onOpenBillScanner}
          className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover"
        >
          <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{cf.openBillScannerBtn}</span>
        </button>
      )}

      {/* 6. CLARIFY QUICK CHIPS */}
      {proposal.intent === "clarify" && clarifyOptions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {clarifyOptions.map((opt, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onQuickReply(opt.reply_text)}
              className="inline-flex min-h-[48px] items-center rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-left text-sm font-bold text-ink transition-colors hover:border-primary"
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* OPTIONAL COLLAPSED EDIT DETAILS */}
      {canApprove && status !== "approved" && !hideAmounts && (editOpen || proposal.intent === "explore_business") && (
        <div
          data-testid="proposal-edit-panel"
          className="space-y-3 rounded-xl border border-borderStrong bg-canvas p-3.5"
        >
          {proposal.intent === "explore_business" && activeOpt && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <p className="sm:col-span-3 text-sm font-semibold text-inkMuted">
                {({en:"Enter your actual savings and the amount to keep for home. These are not the example amounts above.",te:"మీ దగ్గర నిజంగా ఎంత డబ్బు ఉందో, ఇంటికి ఎంత పక్కన పెట్టాలో రాయండి. పైన చూపిన లెక్కలు ఉదాహరణ మాత్రమే.",hi:"अपनी असली बचत और घर के लिए अलग रखने वाली रकम भरें। ऊपर की रकम सिर्फ़ उदाहरण है।"} as const)[language==="te"||language==="hi"?language:"en"]}
              </p>
              <label className="space-y-1 text-sm font-bold text-ink sm:col-span-3">
                <span>{cf.editBusinessName}</span>
                <input
                  type="text"
                  data-testid="proposal-edit-biz-name"
                  value={editBizName}
                  maxLength={durableBusinessSetup?80:120}
                  onChange={(e) => {editEpoch.current++;setEditBizName(e.target.value);}}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold text-ink"
                />
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editSavings}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  data-testid="proposal-edit-savings"
                  value={editSavings}
                  onChange={(e) => {editEpoch.current++;setEditSavings(e.target.value);}}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold tabular-nums text-ink"
                />
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editReserve}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  data-testid="proposal-edit-reserve"
                  value={editReserve}
                  onChange={(e) => {editEpoch.current++;setEditReserve(e.target.value);}}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold tabular-nums text-ink"
                />
              </label>
            </div>
          )}

          {proposal.intent === "record_money" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editKind}</span>
                <select
                  data-testid="proposal-edit-kind"
                  value={editKind}
                  onChange={(e) => {editEpoch.current++;setEditKind(e.target.value as CoFounderMoneyDraftProposal["action_type"]);}}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold text-ink"
                >
                  {(["expense", "sale", "advance", "udhaar_sale", "owner_draw"] as const).map(
                    (kind) => (
                      <option key={kind} value={kind}>
                        {humanizeActionType(kind, language)}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editItem}</span>
                <input
                  type="text"
                  data-testid="proposal-edit-item"
                  value={editItem}
                  onChange={(e) => {editEpoch.current++;setEditItem(e.target.value);}}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold text-ink"
                />
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editAmount}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  data-testid="proposal-edit-amount"
                  value={editAmount}
                  onChange={(e) => {editEpoch.current++;setEditAmount(e.target.value);}}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold tabular-nums text-ink"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {canApprove && status === "pending" && !hideAmounts && proposal.intent==="explore_business" && validBusiness && savings && reserve && (
        <p data-testid="proposal-actual-budget" className="rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold">
          {language==="te"?"మీ వ్యాపారానికి మిగిలే డబ్బు":language==="hi"?"कारोबार के लिए बची रकम":"Money remaining for your business"}: {fmt(Number(savings.paise-reserve.paise)/100)}
          {activeOpt&&parseApprovalAmount(String(activeOpt.startup_cost_inr))&&parseApprovalAmount(String(activeOpt.startup_cost_inr))!.paise>savings.paise-reserve.paise
            ? <span className="block font-normal">{language==="te"?"అంచనా ప్రారంభ ఖర్చు ఈ మొత్తానికి మించి ఉంది. ఇప్పుడే ఖర్చు చేయవద్దు.":language==="hi"?"अनुमानित शुरुआती खर्च इस रकम से ज़्यादा है। अभी खर्च न करें।":"Estimated startup cost exceeds this amount. Do not spend yet."}</span>:null}
        </p>
      )}

      {canApprove && status === "pending" && !hideAmounts && invalidApproval && (
        <p role="alert" data-testid="proposal-invalid-amount" className="text-sm font-semibold text-dangerInk">{proposal.intent === "explore_business" ? (!validBusinessName?({en:"Enter a business name of 1–80 characters.",te:"వ్యాపారం పేరు 1–80 అక్షరాల్లో రాయండి.",hi:"कारोबार का नाम 1–80 अक्षरों में लिखें।"})[language==="hi"||language==="te"?language:"en"]:copy.invalidReserve) : copy.invalidNumber}</p>
      )}

      {/* APPROVAL ACTION BAR */}
      {proposal.intent==="plan_profit" && proposal.profit_plan && canApprove && status==="pending" && <ProfitInputReview
        key={JSON.stringify([proposal.proposal_id,proposal.profit_plan,authToken,language,requestBusiness?.title])} plan={proposal.profit_plan} language={language} t={t}
        approve={values=>onApproveProfit({plan:proposal.profit_plan!,...values})} cancel={onCancel}/>}
      {canApprove && proposal.intent!=="plan_profit" && status !== "approved" && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            data-testid="proposal-approve-btn"
            disabled={status === "saving" || hideAmounts || invalidApproval}
            onClick={() => void handleApproveClick()}
            className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover disabled:opacity-60"
          >
            <Check className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            <span>{proposal.intent==="explore_business"&&durableBusinessSetup?({en:"Save as new business",te:"కొత్త వ్యాపారంగా సేవ్ చేయండి",hi:"नए कारोबार के रूप में सेव करें"})[language==="hi"||language==="te"?language:"en"]:cf.approveAndSave}</span>
          </button>
          {proposal.intent !== "explore_business" && <button
            type="button"
            data-testid="proposal-edit-toggle"
            aria-expanded={editOpen && !hideAmounts}
            disabled={hideAmounts || status === "saving"}
            onClick={() => { if (!masked.current) setEditOpen((v) => !v); }}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink hover:border-primary"
          >
            <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{editOpen ? cf.hideDetails : cf.editDetails}</span>
          </button>}
          <button
            type="button"
            data-testid="proposal-cancel-btn"
            disabled={status === "saving"}
            onClick={onCancel}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink hover:border-danger"
          >
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{cf.cancelBtn}</span>
          </button>
        </div>
      )}

      {/* APPROVED STATE */}
      {status === "approved" && (policyKind === undefined || policyKind === "ideas") && (
        <div
          data-testid="proposal-saved-badge"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary bg-primarySoft px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-2 text-sm font-bold text-primary">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="break-words">{hideAmounts || policyKind ? cf.savedToBusiness : savedMessage || cf.savedToBusiness}</span>
          </div>
          <button
            type="button"
            data-testid="proposal-view-business-btn"
            onClick={onOpenMyBusiness}
            className="inline-flex min-h-[48px] shrink-0 items-center rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk hover:bg-primaryHover"
          >
            {cf.viewInBusiness}
          </button>
        </div>
      )}
    </section>
  );
}
