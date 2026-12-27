import type {CurrentEstimate} from "./originalEstimateConstraints";
import { FirstLotCashCheck } from "./first-lot-cash-check";
import type { CurrentOriginalCash } from "./ReviewLotDecisionFacts";
import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { apiClient, ApiError, type DecisionContextPreview, type DecisionContextRequest } from "../../api/client";
import { exactNumber, formatPaise } from "../../i18n/localNumbers";
import beta from "../../i18n/beta-first-ceiling.json";
import {pickDisplayText} from "../../i18n/displayText";
import type { Language } from "../../i18n";

type Advice=typeof import("./ReviewedLotRecommendation")["default"];
let reviewedAdvice:import("react").LazyExoticComponent<Advice>|null=null;
const getReviewedAdvice=()=>import.meta.env.VITE_ENABLE_REVIEWED_LOT_DECISION_V2==="true"
  ? reviewedAdvice ??= lazy(()=>import("./ReviewedLotRecommendation")) : null;
const copy = {
  changed:{en:"Your household spending-limit comparison changed. The earlier recommendation no longer applies. Review this amount against the current limit again before choosing a next step.",te:"మీ ఇంటి వ్యాపార ఖర్చు పరిమితితో పోలిక మారింది. పాత సూచన ఇప్పుడు వర్తించదు. తర్వాతి అడుగు ఎంచుకునే ముందు ఈ మొత్తాన్ని ప్రస్తుత పరిమితితో మళ్లీ చూడండి.",hi:"घर की व्यापार खर्च सीमा से तुलना बदल गई है। पिछला सुझाव अब लागू नहीं है। अगला कदम चुनने से पहले इस रकम को अभी की सीमा से फिर जाँचें।"},
  recheck:{en:"Review this amount again",te:"ఈ మొత్తాన్ని మళ్లీ చూసుకోండి",hi:"इस रकम की फिर समीक्षा करें"},
  last:{en:"Last reviewed limit comparison",te:"చివరిసారి చూసిన పరిమితి పోలిక",hi:"पिछली बार जाँची गई सीमा की तुलना"},
  estimateRef: { en: "Reviewed estimate of working capital (not a quote, amount due, or cash available)", te: "వ్యాపారం నడపడానికి అవసరమైన డబ్బు గురించి పరిశీలించిన అంచనా (ధర కోట్, చెల్లించాల్సిన మొత్తం లేదా చేతిలో నగదు కాదు)", hi: "कारोबार चलाने के लिए ज़रूरी पैसे का जाँचा हुआ अनुमान (कोटेशन, देय राशि या उपलब्ध नकद नहीं)" },
  useEstimate: { en: "Check this estimate as hypothetical", te: "ఈ అంచనాను ఊహాత్మకంగా పరిశీలించండి", hi: "इस अनुमान की काल्पनिक राशि के रूप में जाँच करें" },
  hypothetical: { en: "Hypothetical ceiling comparison only. This is not an actual supplier quote, payment amount, or cash available.", te: "ఊహాత్మక పరిమితి పోలిక మాత్రమే. ఇది అసలు సరఫరాదారు ధర, చెల్లింపు మొత్తం లేదా చేతిలో నగదు కాదు.", hi: "केवल काल्पनिक खर्च सीमा की तुलना। यह असली आपूर्तिकर्ता का भाव, भुगतान राशि या उपलब्ध नकद नहीं है।" },
  hypotheticalAmount: { en: "Hypothetical amount to compare (₹)", te: "పోల్చాల్సిన ఊహాత్మక మొత్తం (₹)", hi: "तुलना के लिए काल्पनिक राशि (₹)" },
  hypotheticalReview: { en: "Review this hypothetical amount", te: "ఈ ఊహాత్మక మొత్తాన్ని పరిశీలించండి", hi: "इस काल्पनिक राशि की समीक्षा करें" },
  hypotheticalReviewed: { en: "Hypothetical amount", te: "ఊహాత్మక మొత్తం", hi: "काल्पनिक राशि" },
  actualOpen: { en: "Enter actual upfront amount", te: "అసలు ముందస్తు చెల్లింపు మొత్తాన్ని నమోదు చేయండి", hi: "असली अग्रिम भुगतान राशि दर्ज करें" },
  actualAttest: { en: "I entered the actual upfront amount for this batch from a current quote or payment, not the estimate.", te: "ఈ బ్యాచ్‌కు ప్రస్తుత కోట్ లేదా చెల్లింపు ఆధారంగా అసలు ముందస్తు మొత్తాన్ని నమోదు చేశాను, అంచనా కాదు.", hi: "मैंने इस बैच के लिए मौजूदा भाव या भुगतान से असली अग्रिम राशि दर्ज की है, अनुमान नहीं।" },
  actualSeparate: { en: "For a real payment, enter the actual upfront amount separately.", te: "అసలు చెల్లింపు కోసం నిజమైన ముందస్తు మొత్తాన్ని వేరుగా నమోదు చేయండి.", hi: "असली भुगतान के लिए वास्तविक अग्रिम राशि अलग से दर्ज करें।" },
  open: { en: "Check an upfront cost for your first batch", te: "మొదటి బ్యాచ్‌కి ముందుగా చెల్లించే మొత్తాన్ని చూసుకోండి", hi: "पहले बैच की शुरुआती रकम जाँचें" },
  amount: { en: "How much would you pay up front for this batch? (₹)", te: "ఈ బ్యాచ్‌కి ముందుగా ఎంత చెల్లిస్తారు? (₹)", hi: "इस बैच के लिए पहले कितने रुपये देंगे? (₹)" },
  invalid: { en: "Enter a nonnegative amount up to ₹999,999.99, with at most two decimal places.", te: "సున్నా నుంచి ₹999,999.99 వరకు ఇవ్వండి. పైసలకు రెండు అంకెల వరకు ఇవ్వొచ్చు.", hi: "शून्य से ₹999,999.99 तक की रकम लिखें। दशमलव के बाद दो से ज़्यादा अंक न लिखें।" },
  review: { en: "Review my amount", te: "నా మొత్తాన్ని చూసుకుంటాను", hi: "मेरी रकम देखें" },
  notice: { en: "Check this amount against your household’s business spending limit before expenses or allocations. This does not check the cash available to this business.", te: "ఇది ఖర్చులు, కేటాయింపులు తీసివేయక ముందు మీ ఇంటి వ్యాపార ఖర్చు పరిమితితో పోలిక మాత్రమే. ఈ వ్యాపారానికి చేతిలో ఉన్న డబ్బు లెక్క కాదు.", hi: "यह खर्च या बँटवारे से पहले आपके घर की कारोबारी खर्च सीमा से तुलना है। इससे इस कारोबार के लिए उपलब्ध नकद का पता नहीं चलता।" },
  run: { en: "Check against my limit", te: "నా పరిమితితో పోల్చు", hi: "मेरी सीमा से मिलाएँ" },
  reviewed: { en: "Amount you entered", te: "మీరు ఇచ్చిన మొత్తం", hi: "आपकी दर्ज की हुई रकम" },
  over: { en: "Above your household’s business spending limit by", te: "మీ ఇంటి వ్యాపార ఖర్చు పరిమితి కంటే ఎక్కువ", hi: "आपके घर की कारोबारी खर्च सीमा से इतनी रकम अधिक है:" },
  under: { en: "This amount is not above your household’s business spending limit. That does not mean you can afford it.", te: "ఇది మీ ఇంటి వ్యాపార ఖర్చు పరిమితిని దాటలేదు. అంత డబ్బు మీ దగ్గర ఉందని కాదు.", hi: "यह रकम आपके घर की कारोबारी खर्च सीमा से ऊपर नहीं है। इसका मतलब यह नहीं कि आप इसे खर्च कर सकते हैं।" },
  smaller: { en: "Next, check a smaller batch or a no-spend trial.", te: "తర్వాత చిన్న బ్యాచ్ లేదా ఖర్చు లేని ప్రయత్నం చూసుకోండి.", hi: "अब छोटा बैच या बिना खर्च का परीक्षण देखें।" },
  funds: { en: "Next, check what money you have actually set aside for this business.", te: "తర్వాత ఈ వ్యాపారం కోసం నిజంగా ఎంత డబ్బు పక్కన పెట్టారో చూసుకోండి.", hi: "अब देखें कि आपने इस कारोबार के लिए सच में कितनी रकम अलग रखी है।" },
  limits: { en: "Money left for this business, available cash and customer demand have not been established. No spending is approved.", te: "ఈ వ్యాపారానికి మిగిలిన మొత్తం, చేతిలో డబ్బు, కొనేవారి గిరాకీ ఇంకా తెలియవు. ఇది ఖర్చు చేయడానికి అనుమతి కాదు.", hi: "इस कारोबार के लिए बची रकम, उपलब्ध नकद और ग्राहक माँग का पता नहीं चला है। यह खर्च की मंज़ूरी नहीं है।" },
  held: { en: "This check needs a current reviewed plan and spending limit.", te: "దీనికి ప్రస్తుత ప్రణాళిక, ఖర్చు పరిమితి సరిచూసి ఉండాలి.", hi: "इस जाँच के लिए मौजूदा योजना और खर्च सीमा की समीक्षा ज़रूरी है।" },
  plan: { en: "Review my plan", te: "నా ప్రణాళిక చూసుకుంటాను", hi: "मेरी योजना देखें" },
  error: { en: "Could not check this amount. No spending decision was made.", te: "ఈ మొత్తాన్ని పోల్చలేకపోయాం. ఖర్చుపై ఏ నిర్ణయమూ తీసుకోలేదు.", hi: "इस रकम की जाँच नहीं हो सकी। खर्च का कोई फ़ैसला नहीं लिया गया।" },
  close: { en: "Close this check", te: "ఈ తనిఖీ మూసివేయి", hi: "यह जाँच बंद करें" },
};
type Basis = DecisionContextRequest["expected_profile_basis"];
type Phase = "closed" | "draft" | "review" | "pending" | "result" | "changed" | "held" | "held-closed" | "error";
type EstimateReference = Readonly<{ paise: number; source: object; isCurrent: () => boolean;reviewedUnitEstimate?:CurrentEstimate }>;
type View = { phase: Phase; raw: string; mode: "actual" | "hypothetical"; actualRequired: boolean;
  actualAttested: boolean; source?: object; result?: DecisionContextPreview };
const closed = (actualRequired = false, phase: "closed" | "held-closed" = "closed"): View =>
  ({phase, raw:"", mode:"actual", actualRequired, actualAttested:false});
const fields = ["profile_basis","proposed_first_lot_upfront_paise","comparison_basis","ceiling_relation",
  "excess_above_ceiling_paise","venture_headroom","available_cash","verified_market_evidence","next_check","action_authorized"];
function exactFields(v: unknown, keys: string[]) {
  return !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === keys.length &&
    keys.every(k => Object.hasOwn(v, k));
}
function matches(r: DecisionContextPreview, basis: Basis, paise: number) {
  if (!exactFields(r, fields) || !exactFields(r.profile_basis, ["profile_id","version"]) ||
      r.profile_basis.profile_id !== basis.profile_id || r.profile_basis.version !== basis.version ||
      r.proposed_first_lot_upfront_paise !== paise || r.action_authorized !== false ||
      r.comparison_basis !== "owner_business_spending_ceiling_before_expenses_or_allocation" ||
      r.venture_headroom !== "unknown_no_venture_attribution" || r.available_cash !== "unknown" ||
      r.verified_market_evidence !== "none_admitted") return false;
  const excess = r.excess_above_ceiling_paise;
  return r.ceiling_relation === "above_owner_ceiling"
    ? typeof excess === "number" && Number.isSafeInteger(excess) && excess > 0 && excess <= paise &&
        r.next_check === "check_a_smaller_or_no_spend_first_lot"
    : r.ceiling_relation === "not_above_owner_ceiling_only" && excess === null &&
        r.next_check === "check_funds_set_aside_for_this_venture";
}

export function FirstLotCeilingCheck({ basis, language, token, isCurrent, onPlan, estimate }: {
  basis: Basis; language: Language; token: string; isCurrent: () => boolean; onPlan?: () => void;
  estimate?: EstimateReference;
}) {
  const [view, setView] = useState<View>(closed);
  const [cashReview,setCashReview]=useState<CurrentOriginalCash|null>(null),[newer,setNewer]=useState<View|null>(null);
  const decisionEnabled=import.meta.env.VITE_ENABLE_REVIEWED_LOT_DECISION_V2==="true" && (language==="en"||language==="te"||language==="hi");
  const LotAdvice=decisionEnabled?getReviewedAdvice():null;
  const live = useRef(view), mounted = useRef(false), pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; pending.current?.abort(); };
  }, []);
  // A saved/replaced estimate cannot keep a hypothetical amount or result
  // visible. Its retirement never turns the amount into an actual payment.
  useLayoutEffect(() => {
    const previous = live.current;
    if (previous.mode === "hypothetical" && previous.source !== estimate?.source) {
      pending.current?.abort(); pending.current = null;
      const next = closed(true, previous.phase === "held" ? "held-closed" : "closed");
      live.current = next; setView(next);
    }
  }, [estimate?.source]);
  const t = (k: keyof typeof copy) => pickDisplayText(language,k,copy[k],beta);
  const valid = (v: View) => mounted.current && isCurrent() && live.current === v &&
    (v.mode === "actual" || (!!estimate && v.source === estimate.source && estimate.isCurrent()));
  const move = (from: View, to: View) => {
    if (!valid(from)) return false;
    live.current = to; setView(to); setCashReview(null);setNewer(null); return true;
  };
  const clearPending = () => { pending.current?.abort(); pending.current = null; };
  const close = () => {
    if (move(view, closed(view.actualRequired, view.phase === "held" ? "held-closed" : "closed"))) clearPending();
  };
  const parse = exactNumber({text:view.raw,locale:language}, "rupees");
  const hypothetical = view.mode === "hypothetical";
  const ready = parse.status === "ok" && (hypothetical || !view.actualRequired || view.actualAttested);
  async function check() {
    if (view.phase !== "review" || parse.status !== "ok" || !ready) return;
    const run: View = {...view,phase:"pending",result:undefined};
    if (!move(view, run)) return;
    const ctrl = new AbortController(); pending.current = ctrl;
    try {
      const r = await apiClient.previewDecisionContext({expected_profile_basis: basis,
        proposed_first_lot_upfront_paise:parse.value},token,ctrl.signal);
      if (ctrl.signal.aborted || !valid(run)) return;
      if (!matches(r,basis,parse.value)) throw Error("Unusable ceiling reply");
      move(run,{...run,phase:"result",result:r});
    } catch (error) {
      if (!ctrl.signal.aborted) move(run,{...run,phase:error instanceof ApiError && error.status === 409 &&
        error.code === "DECISION_CONTEXT_REVIEW_REQUIRED" ? "held" : "error"});
    } finally { if (pending.current === ctrl) pending.current = null; }
  }
  const button = "min-h-[48px] rounded-xl border px-3 font-semibold";
  if (view.phase === "closed" || view.phase === "held-closed") return <div className="space-y-2">
    <button type="button" className={button} data-testid="f03-lot-open"
      onClick={() => move(view,{...closed(view.actualRequired),phase:view.phase === "held-closed" ? "held" : "draft"})}>
      {t(view.actualRequired && view.phase !== "held-closed" ? "actualOpen" : "open")}</button>
    {view.phase === "closed" && estimate && <div data-testid="f03-lot-estimate-reference" className="space-y-2 rounded-xl border p-3">
      <p>{t("estimateRef")}: <span data-amount="true">{formatPaise(estimate.paise,language)}</span></p>
      <button type="button" className={button} data-testid="f03-lot-use-estimate" onClick={() => {
        if (!estimate.isCurrent()) return;
        move(view,{phase:"draft",mode:"hypothetical",raw:formatPaise(estimate.paise,language).slice(1),
          actualRequired:true,actualAttested:false,source:estimate.source});
      }}>{t("useEstimate")}</button>
    </div>}
  </div>;
  if (hypothetical && (!estimate || estimate.source !== view.source)) return null;
  return <section data-testid="f03-lot-check" className="space-y-3 rounded-2xl border p-4 tabular-nums">
    <h3 className="font-bold">{t("open")}</h3>
    <p>{t("notice")}</p>
    {hypothetical && <p role="status" data-testid="f03-lot-hypothetical">{t("hypothetical")}</p>}
    {view.phase !== "held" && <label className="block">{t(hypothetical ? "hypotheticalAmount" : "amount")} <input data-testid="f03-lot-input" className={button} type="text"
      inputMode="decimal" maxLength={32} value={view.raw} onChange={e => {
        if (move(view,{...view,phase:"draft",raw:e.currentTarget.value,result:undefined,actualAttested:false})) clearPending();
      }} /></label>}
    {!hypothetical && view.actualRequired && view.phase !== "held" && <label className="block min-h-[48px]">
      <input type="checkbox" data-testid="f03-lot-actual-attest" checked={view.actualAttested}
        onChange={e => {
          if (move(view,{...view,phase:"draft",result:undefined,actualAttested:e.currentTarget.checked})) clearPending();
        }} /> {t("actualAttest")}
    </label>}
    {view.phase === "draft" && parse.status === "invalid" && <p role="status">{t("invalid")}</p>}
    {view.phase === "draft" && <button type="button" className={button} data-testid="f03-lot-review"
      disabled={!ready} onClick={() => { if (ready) move(view,{...view,phase:"review"}); }}>{t(hypothetical ? "hypotheticalReview" : "review")}</button>}
    {view.phase === "review" && parse.status === "ok" && <div><p>{t(hypothetical ? "hypotheticalReviewed" : "reviewed")}: {formatPaise(parse.value,language)}</p>
      <button type="button" className={button} data-testid="f03-lot-run" onClick={check}>{t("run")}</button></div>}
    {view.phase === "pending" && <span role="status" aria-busy="true">{t("run")}.</span>}
    {view.phase === "result" && view.result && newer!==view && <div role="status" data-testid="f03-lot-result">
      {decisionEnabled&&<p>{t("last")}</p>}
      {view.result.ceiling_relation === "above_owner_ceiling"
        ? <p>{t("over")} {formatPaise(view.result.excess_above_ceiling_paise!,language)}. {t("smaller")}</p>
        : <p>{t("under")} {t(hypothetical ? "actualSeparate" : "funds")}</p>}
      <p>{t("limits")}</p></div>}
    {view.phase === "result" && view.result && !hypothetical && <FirstLotCashCheck
      upfront={view.result.proposed_first_lot_upfront_paise} language={language} isCurrent={() => valid(view)} onReviewed={decisionEnabled?setCashReview:undefined} />}
    {LotAdvice && view.phase==="result" && view.result && <Suspense fallback={null}><LotAdvice
      lang={language as "en"|"te"|"hi"} base={{mode:view.mode,upfrontPaise:view.result.proposed_first_lot_upfront_paise}}
      lease={view} current={()=>valid(view)} cashReview={cashReview} estimate={estimate?.reviewedUnitEstimate} v1={view.result} basis={basis} token={token}
      onVisible={show=>{if(valid(view))setNewer(show?view:null);}} onReplaced={()=>{move(view,{...view,phase:"changed",result:undefined});}} onStale={()=>move(view,{...view,phase:"held",result:undefined})}/></Suspense>}
    {view.phase==="changed"&&<div data-testid="f03-lot-changed" role="status"><p>{t("changed")}</p>
      <button type="button" className={button} data-testid="f03-lot-recheck" onClick={()=>{if(ready)move(view,{...view,phase:"review",result:undefined});}}>{t("recheck")}</button></div>}
    {view.phase === "error" && <p role="status" data-testid="f03-lot-error">{t("error")}</p>}
    {view.phase === "held" && <div role="status" data-testid="f03-lot-held"><p>{t("held")}</p>
      {onPlan && <button type="button" className={button} data-testid="f03-lot-plan" onClick={() => {
        if (move(view,closed(view.actualRequired,"held-closed"))) onPlan();
      }}>{t("plan")}</button>}</div>}
    {hypothetical && view.phase !== "held" && <button type="button" className={button} data-testid="f03-lot-switch-actual" onClick={() => {
      if (move(view,{...closed(true),phase:"draft"})) clearPending();
    }}>{t("actualOpen")}</button>}
    <button type="button" className={button} data-testid="f03-lot-close" onClick={close}>{t("close")}</button>
  </section>;
}
