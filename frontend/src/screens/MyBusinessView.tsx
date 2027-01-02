import type {OwnerPlannerPort,OwnerLiveCaseProjection} from "../features/cofounder_context/planner-owner-live-api";
import {
  ArrowLeft,
  BookOpen,
  Compass,
  IndianRupee,
  Pencil,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { lazy, Suspense, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { DomainPackConfig, VentureCreationProof, VentureExpenseRecoveryProof } from "../api/client";
import {profitBelongsToPlan,type CoFounderSavedState} from "../app/coFounderStore";
import type {ReceiptDestination} from "../app/signedReceiptNavigation";
import {ReceiptReviewOnly,profitScopeCopy} from "./ReceiptReviewOnly";
import { demoLatestTransfer } from "../demo/joinedDecision";
import { useSession, type CapitalFirewallViewState } from "../app/SessionProvider";
import type { FounderOnboardingState } from "../features/f01_understand";
import { F01UnderstandShell, F02StartShell, F03MoneyShell, F04OperateShell, F05SupportShell } from "../app/lazyScreens";
import { ScreenLoading } from "../components/ScreenLoading";
import { DecisionReadiness, ceilingLabel } from "../features/f01_understand/decision-readiness";
import type { Language, TranslationBundle } from "../i18n";
import {authTestTaskCopy,taskTab,type AuthTestTask} from "../app/authTestTasks";
import { AuthTestPlanContext } from "../app/AuthTestPlanContext";
import type { WorkspaceCase, WorkspaceOrder, WorkspaceTask } from "../features/venture_cases/VentureOperatingContinuation";
import { formatInr } from "../i18n/humanize";

export type MyBusinessTabId = "plan" | "ledger" | "profit" | "schemes";

// Dedicated internal build opt-in: no registry/bootstrap, location or storage override.
const LedgerCashClose = import.meta.env.VITE_ENABLE_LEDGER_CASH_CLOSE_PREVIEW === "true"
  ? lazy(() => import("../features/f04_operate/cash-close"))
  : null;

const WeeklyReviewPreview = import.meta.env.VITE_ENABLE_WEEKLY_SALES_REVIEW_PREVIEW === "true"
  ? lazy(() => import("../features/weekly_sales_review"))
  : null;

const VentureContext = import.meta.env.VITE_ENABLE_VENTURE_SELECTION_CONTEXT === "true"
  ? lazy(() => import("../features/venture_context/VentureContext"))
  : null;

const OwnerVentureCasesPanel = lazy(
  () => import("../features/venture_cases/OwnerVentureCasesPanel"),
);

// Deny-by-default build gate (RELEASE-01): real order ledger UI stays off in default bundles.
const OrderLedgerPanel = import.meta.env.VITE_ENABLE_ORDER_LEDGER_UI === "true"
  ? lazy(() => import("../features/order_ledger/OrderLedgerPanel"))
  : null;

function OwnerWeeklyReview({ locale, authToken }: { locale: "en" | "te" | "hi"; authToken: string }) {
  const session = useSession();
  if (WeeklyReviewPreview === null || session.phase !== "authenticated" || !session.founderId ||
      session.authToken !== authToken || session.practiceMode || session.hydrating || session.hideAmounts ||
      session.effectiveLanguage !== locale) {
    return null;
  }
  return <Suspense fallback={null}>
    <WeeklyReviewPreview key={session.generation} locale={locale} hideAmounts={session.hideAmounts} />
  </Suspense>;
}

interface MyBusinessViewProps {
  ownerPlannerPort?:OwnerPlannerPort;
  canonicalOwnerProfile?:boolean;
  legacyDurableCaseProfile?:boolean;
  legacyRecordEntry?:boolean;
  ownerPlannerSelectedId?:string;
  onOwnerPlannerSelected?:()=>void;
  onResumePlanner?:(resume:OwnerLiveCaseProjection)=>void;
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  authToken: string | null;
  practiceMode: boolean;
  cashCloseOwnerAllowed?: boolean;
  founderName: string;
  domainPacks: DomainPackConfig[];
  activePack: DomainPackConfig;
  sliceFlags: Record<string, boolean>;
  onboarding: FounderOnboardingState;
  capitalFirewall: CapitalFirewallViewState | null;
  effectiveBusinessLimit: number;
  savedState: CoFounderSavedState;
  receiptScope?:object|null;
  initialReceipt?:()=>ReceiptDestination|null;
  initialTab?: MyBusinessTabId | (() => MyBusinessTabId);
  focusedTask?:AuthTestTask;
  onInitialTabMounted?: () => void;
  ventureContextUnknown?: { current: boolean };
  ventureCreationUnknown?: { current: VentureCreationProof | null };
  ventureExpenseUnknown?: { current: VentureExpenseRecoveryProof | null };
  ventureContextRoute?: object;
  registerVentureContextPrivacy?: (retire: () => void) => () => void;
  onUpdateOnboarding: React.Dispatch<React.SetStateAction<FounderOnboardingState>>;
  onSelectCategory: (category: DomainPackConfig["business_category"]) => void;
  onStartPractice100: () => void;
  onOpenMoneySafety: () => void;
  onPendingSyncChange: (count: number) => void;
  onAskCoFounder: () => void;
  onCaptionUpdate: (caption: string) => void;
}

export function MyBusinessView({
  ownerPlannerPort,ownerPlannerSelectedId,onOwnerPlannerSelected,onResumePlanner,canonicalOwnerProfile=false,legacyDurableCaseProfile=false,legacyRecordEntry=false,
  t,
  language,
  silentMode,
  hideAmounts,
  authToken,
  practiceMode,
  cashCloseOwnerAllowed = false,
  founderName,
  domainPacks,
  activePack,
  sliceFlags,
  onboarding,
  capitalFirewall,
  effectiveBusinessLimit,
  savedState,
  initialTab = "plan",
  focusedTask,
  initialReceipt,
  receiptScope,
  onInitialTabMounted,
  ventureContextUnknown,
  ventureCreationUnknown,
  ventureExpenseUnknown,
  ventureContextRoute,
  registerVentureContextPrivacy,
  onUpdateOnboarding,
  onSelectCategory,
  onStartPractice100,
  onOpenMoneySafety,
  onPendingSyncChange,
  onAskCoFounder,
  onCaptionUpdate,
}: MyBusinessViewProps) {
  const mb = t.myBusiness;
  const [arrival]=useState(()=>({destination:initialReceipt?.()??null,scope:receiptScope}));
  const receipt=arrival.scope===receiptScope?arrival.destination:null;
  const session = useSession();
  const focused=focusedTask!==undefined;
  const w=authTestTaskCopy(language==="te"||language==="hi"?language:"en");
  const [testTask,setTestTask]=useState<AuthTestTask>(focusedTask??"plan");
  const [otherChecks,setOtherChecks]=useState(false);
  const [budgetOpen,setBudgetOpen]=useState(false);
  const [activeTab, setActiveTab] = useState<MyBusinessTabId>(()=>receipt?.tab??(typeof initialTab==="function"?initialTab():initialTab));
  const currentTab = useRef(activeTab);
  // Consume the route-only handoff only when this real view mounts. No
  // mutation occurs in the initial-tab resolver (including StrictMode).
  useLayoutEffect(() => { onInitialTabMounted?.(); }, [onInitialTabMounted]);
  const visitEpoch = useRef(0);
  const [visit, setVisit] = useState(0);
  const [tabVisit, setTabVisit] = useState(0);
  function retirePlanVisit() { setVisit(++visitEpoch.current); }
  function selectTab(tab: MyBusinessTabId) {
    if (tab !== currentTab.current) {
      retirePlanVisit();
      setTabVisit(previous => previous + 1);
    }
    currentTab.current = tab;
    if(focused){setTestTask(tab==="ledger"?"orders":tab);setOtherChecks(false);setOrderLedgerOpen(tab==="ledger");if(tab==="plan")setVentureCasesOpen(true);}
    setActiveTab(tab);
  }
  const [manualPlanOpen, setManualPlanOpen] = useState(false);
  const ordinaryOwnerScope=ownerPlannerPort?.isCurrent()? `${ownerPlannerPort.owner_id}:${ownerPlannerPort.session_generation}`:(legacyRecordEntry||legacyDurableCaseProfile)&&session.phase==="authenticated"&&session.founderId&&authToken&&!session.practiceMode&&!session.hideAmounts?`${session.founderId}:${session.generation}`:null;
  const openedOrdinaryOwner=useRef<string|null>(null);
  const [ventureCasesOpen, setVentureCasesOpen] = useState(()=>!!ordinaryOwnerScope||!!ownerPlannerSelectedId||focusedTask==="plan"||(import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" && !!demoLatestTransfer()));
  // The verified normal-owner workspace leads with saved businesses. Hydration may
  // make the first port available after this view mounted; open exactly once per
  // owner/generation, without overriding a subsequent manual close.
  useLayoutEffect(()=>{if(ordinaryOwnerScope&&openedOrdinaryOwner.current!==ordinaryOwnerScope){openedOrdinaryOwner.current=ordinaryOwnerScope;setVentureCasesOpen(true);}},[ordinaryOwnerScope]);
  const [orderLedgerOpen, setOrderLedgerOpen] = useState(()=>focusedTask==="orders"||focusedTask==="cash");
  useLayoutEffect(()=>{if(arrival.destination&&receiptScope!==arrival.scope){currentTab.current="plan";setActiveTab("plan");setManualPlanOpen(false);}},[arrival,receiptScope]);

  const tabs: Array<{ id: MyBusinessTabId; label: string; icon: typeof ShieldCheck }> = [
    { id: "plan", label: focused?w.labels.plan[0]:mb.tabPlan, icon: ShieldCheck },
    { id: "ledger", label: focused?w.labels.orders[0]:mb.tabLedger, icon: ReceiptText },
    { id: "profit", label: focused?w.labels.profit[0]:mb.tabProfit, icon: TrendingUp },
    { id: "schemes", label: focused?w.labels.schemes[0]:mb.tabSchemes, icon: Compass },
  ];

  // The old device worksheet is not the saved owner's venture. Keep it in local storage,
  // but never use it as the canonical business plan or budget in this profile.
  const legacyPlan=savedState.approvedPlan;
  const legacyPlanControls=!canonicalOwnerProfile&&(legacyDurableCaseProfile||Boolean(legacyPlan?.ventureId));
  const authoritativeCaseProfile=canonicalOwnerProfile||legacyPlanControls;
  const plan=authoritativeCaseProfile?null:legacyPlan;
  const visibleProfitChecks=[...savedState.profitChecks.filter(row=>profitBelongsToPlan(row,plan)).slice(0,3),...savedState.profitChecks.filter(row=>!profitBelongsToPlan(row,plan)).slice(0,3)];
  const handoff=useContext(AuthTestPlanContext);
  const selectedHandoff=handoff?.selected;
  const [operatingReturn,setOperatingReturn]=useState<null|WorkspaceCase&{businessCategory:string;workAreaLabel:string|null;target:WorkspaceTask;linkedOrder?:WorkspaceOrder;owner:string;generation:number;language:Language}>(null);
  const operatingScope=operatingReturn&&operatingReturn.owner===session.founderId&&
    operatingReturn.generation===session.generation&&operatingReturn.language===language&&
    !hideAmounts&&!session.hideAmounts&&!practiceMode&&!session.practiceMode&&!session.hydrating&&
    session.phase==="authenticated"&&session.authToken===authToken ? operatingReturn : null;
  useLayoutEffect(()=>{if(operatingReturn&&!operatingScope)setOperatingReturn(null)},[operatingReturn,operatingScope]);
  const linkedMaterialTarget=useMemo(()=>operatingScope?.target==="stock"&&operatingScope.linkedOrder?.materialLine?
    {...operatingScope.linkedOrder.materialLine,ventureId:operatingScope.id,caseRevision:operatingScope.revision}:undefined,[operatingScope]);
  const operatingWords=({
    en:{scope:"Opened from your saved plan. This task uses account-wide records. Opening a linked order starts on that order; changing the order does not reassign anything. Stock, cash, price and eligibility are not automatically assigned to this plan.",origin:"Opened from",revision:"Plan version at opening",linked:"Opened linked order",back:"Return to your saved business plan"},
    te:{scope:"సేవ్ చేసిన ప్లాన్ నుంచి తెరిచారు. ఈ పని ఖాతా మొత్తానికి సంబంధించినది. కలిపిన ఆర్డర్ తెరిస్తే అదే ఆర్డర్‌తో మొదలవుతుంది; వేరే ఆర్డర్ ఎంచుకుంటే ప్లాన్ సంబంధం మారదు. సరుకు, డబ్బు, ధర లేదా అర్హత ఈ ప్లాన్‌కు ఆటోమేటిక్‌గా కలపము.",origin:"తెరిచిన ప్లాన్",revision:"తెరిచినప్పుడు ప్లాన్ వెర్షన్",linked:"తెరిచిన ఆర్డర్",back:"సేవ్ చేసిన వ్యాపార ప్లాన్‌కు తిరిగి వెళ్లండి"},
    hi:{scope:"सेव किए प्लान से खोला गया। यह पूरे खाते का काम है। जोड़ा ऑर्डर खोलने पर उसी से शुरू होता है; दूसरा ऑर्डर चुनने से उसका संबंध नहीं बदलता। स्टॉक, नकद, कीमत या पात्रता इस प्लान से अपने आप नहीं जुड़ती।",origin:"जिस प्लान से खोला",revision:"खोलते समय प्लान संस्करण",linked:"खोला हुआ जुड़ा ऑर्डर",back:"सेव किए कारोबार प्लान पर लौटें"},
  })[language==="te"||language==="hi"?language:"en"];

  const initialHandoffCase=focused&&selectedHandoff&&selectedHandoff.owner===session.founderId&&selectedHandoff.generation===session.generation&&!session.hideAmounts?selectedHandoff.id:undefined;
  const eligible = session.phase === "authenticated" && Boolean(session.founderId) && Boolean(authToken) &&
    authToken === session.authToken && !practiceMode && !session.practiceMode && !session.hydrating &&
    session.effectiveLanguage === language;
  const caseWorkspaceAvailable = eligible && (language === "en" || language === "te" || language === "hi");
  const planWords = ({
    en: { show: "Your saved business plans", hide: "Hide saved business plans", heading: "Separate approved operating plan", empty: "No separate operating plan has been approved. Your saved business plans are separate.", note: "This operating plan is not automatically linked to a saved business plan.", edit: "Review a separate operating plan" },
    te: { show: "మీరు సేవ్ చేసిన వ్యాపార ప్లాన్లు", hide: "సేవ్ చేసిన వ్యాపార ప్లాన్లు దాచండి", heading: "విడిగా మీరు ఒప్పుకున్న నిర్వహణ ప్లాన్", empty: "నిర్వహణ కోసం ఇంకా విడిగా ఏ ప్లాన్‌నూ ఒప్పుకోలేదు. మీరు సేవ్ చేసిన వ్యాపార ప్లాన్లు వేరు.", note: "ఈ నిర్వహణ ప్లాన్ సేవ్ చేసిన వ్యాపార ప్లాన్‌కు ఆటోమేటిక్‌గా కలవదు.", edit: "విడిగా నిర్వహణ ప్లాన్ చూసుకోండి" },
    hi: { show: "आपके सेव किए कारोबार प्लान", hide: "सेव किए कारोबार प्लान छिपाएँ", heading: "अलग से मंज़ूर किया गया संचालन प्लान", empty: "कारोबार चलाने का कोई अलग प्लान अभी मंज़ूर नहीं हुआ है। आपके सेव किए कारोबार प्लान अलग हैं।", note: "यह संचालन प्लान किसी सेव किए कारोबार प्लान से अपने आप नहीं जुड़ता।", edit: "कारोबार चलाने का अलग प्लान देखें" },
  })[language === "te" || language === "hi" ? language : "en"];
  const fw = eligible && capitalFirewall === session.capitalFirewall && capitalFirewall?.hydrated === true
    ? capitalFirewall : null;
  const validAmount = (v: number | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
  const confirmed = fw !== null && validAmount(fw.businessLimitInr);
  const businessBudgetValue = confirmed ? fw.businessLimitInr : validAmount(plan?.businessLimitInr) ? plan.businessLimitInr : undefined;
  const reserveValue = confirmed && validAmount(fw.householdReserveInr) ? fw.householdReserveInr :
    !confirmed && validAmount(plan?.householdReserveInr) ? plan.householdReserveInr : undefined;
  const scope = useMemo(() => ({}), [session.founderId, session.generation, authToken, language, fw, fw?.businessLimitInr,
    activePack.business_category, activePack.economic_archetype, visit]);
  const plannedLabel = { te: "ప్రణాళికలో కేటాయించిన మొత్తం", hi: "योजना में तय रकम", en: "Planned allocation", kn: "ಯೋಜನೆಯ ಮೊತ್ತ", ta: "திட்ட ஒதுக்கீடு", ml: "പദ്ധതി വിഹിതം" }[language];
  const notSet = { te: "ఇంకా నిర్ణయించలేదు", hi: "अभी तय नहीं", en: "Not set yet", kn: "ಇನ್ನೂ ನಿಗದಿಯಾಗಿಲ್ಲ", ta: "இன்னும் முடிவாகவில்லை", ml: "ഇനിയും തീരുമാനിച്ചിട്ടില്ല" }[language];
  const selectedTitle = tabs.find((tab) => tab.id === activeTab)!.label;
  const hiddenPanel = <p className="daybook-private-note">{t.home.summaryVoiceMasked}</p>;
  const fmt = (val?: number) => hideAmounts || session.hideAmounts ? "••••" : val == null ? notSet : formatInr(val, { showDecimals: !Number.isInteger(val) });

  const ventureBlock=(eligible && authToken && !practiceMode && !hideAmounts && !session.hideAmounts &&
            (language === "en" || language === "te" || language === "hi") && (
              <div className="space-y-3">
                {!focused&&<button
                  type="button"
                  data-testid="biz-venture-cases-toggle"
                  aria-expanded={ventureCasesOpen}
                  onClick={() => setVentureCasesOpen((v) => !v)}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2.5 text-sm font-bold text-ink hover:border-primary"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    {focused?w.labels.plan[0]:ventureCasesOpen?planWords.hide:planWords.show}
                  </span>
                </button>}
                {(focused||ventureCasesOpen) && (
                  <Suspense fallback={<ScreenLoading language={language} />}>
                    <OwnerVentureCasesPanel
                      key={session.generation + ":" + (session.founderId ?? "") + ":" + language}
                      locale={language}
                      token={authToken}
                      ownerId={!session.practiceMode?session.founderId??undefined:undefined}
                      hideAmounts={hideAmounts || session.hideAmounts}
                      ownerPlannerPort={ownerPlannerPort}
                      onResumePlanner={onResumePlanner}
                      initialSelectedId={operatingScope?.id??ownerPlannerSelectedId??initialHandoffCase}
                      requireDeliberateSelection={legacyRecordEntry}
                      onInitialSelected={operatingScope?()=>setOperatingReturn(null):ownerPlannerSelectedId?onOwnerPlannerSelected:initialHandoffCase?handoff?.consumeSelected:undefined}
                      onOpenOperating={session.founderId? (plan,task,order)=>{
                        if(!eligible||!session.founderId||hideAmounts||session.hideAmounts)return;
                        setOperatingReturn({...plan,target:task,linkedOrder:order,owner:session.founderId,generation:session.generation,language});
                        selectTab(taskTab(task));setOrderLedgerOpen(task==="orders"||task==="cash");
                        if(focused){setTestTask(task);setOtherChecks(false);}
                      }:undefined}
                      onClose={focused?undefined:()=>setVentureCasesOpen(false)}
                    />
                  </Suspense>
                )}
              </div>
            ));
  return (
    <div data-testid="my-business-view" className={"daybook-business"+(focused?" focused-business":"")}>
      {focused?<header className="space-y-1"><button type="button" data-testid="auth-task-back" className="min-h-[48px] inline-flex gap-2 items-center text-primary font-semibold" onClick={onAskCoFounder}><ArrowLeft size={18} aria-hidden="true"/>{w.back}</button><h1 className="focused-task-title" id="focused-task-heading">{w.labels[testTask][0]}</h1></header>:<header className="daybook-mast">
        <span className="daybook-symbol" aria-hidden="true"><BookOpen /></span>
        <div><h1>{mb.title}</h1><p>{mb.subtitle}</p></div>
      </header>}
      <div className="daybook-business-layout">
      {/* 4 Clean Sub-Tabs (all >= 48px) */}
      {!focused&&<div
        role="tablist"
        aria-label={mb.title}
        className="daybook-tabs grid min-w-0 max-w-full grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {(receipt?.status==="unknown"?tabs.filter(tab=>tab.id===receipt.tab):tabs).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              id={`business-tab-${id}`}
              aria-controls={active ? `business-panel-${id}` : undefined}
              tabIndex={active ? 0 : -1}
              onKeyDown={(event) => {
                if(receipt?.status==="unknown")return;
                const index = tabs.findIndex((tab) => tab.id === id);
                const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
                  event.key === "ArrowRight" ? (index + 1) % tabs.length :
                  event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : -1;
                if (next < 0) return;
                event.preventDefault();
                selectTab(tabs[next].id);
                document.getElementById(`business-tab-${tabs[next].id}`)?.focus();
              }}
              data-testid={`biz-tab-${id}`}
              onClick={() => selectTab(id)}
              className={`flex min-h-[52px] min-w-[48px] flex-wrap items-center justify-center gap-1.5 rounded-2xl border px-3 py-2 text-center text-sm font-bold transition-colors ${
                active
                  ? "border-primary bg-primarySoft text-primary"
                  : "border-borderStrong bg-surfaceRaised text-ink hover:border-primary"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />
              <span className="min-w-0 max-w-full break-words leading-tight">{label}</span>
            </button>
          );
        })}
      </div>}

        {(!focused||activeTab==="plan"&&budgetOpen)&&<aside className="daybook-folio" data-testid="home-money-summary" aria-label={t.homeSavingsLabel}>
          <p className="daybook-eyebrow">{confirmed ? ceilingLabel[language] : plannedLabel}</p>
          <p data-testid="home-business-budget" data-amount="true" className="daybook-total">{fmt(businessBudgetValue)}</p>
          <div className="daybook-reserve" data-testid="home-savings-shield">
            <ShieldCheck aria-hidden="true" /><div><p>{t.homeSavingsLabel}</p><strong data-amount="true">{fmt(reserveValue)}</strong></div>
          </div>
          <button type="button" className="daybook-ask" onClick={onAskCoFounder}>
            <Sparkles aria-hidden="true" />{mb.askCoFounderBtn}
          </button>
        </aside>}
        <div className="daybook-content">
      <div role={focused?"region":"tabpanel"} id={`business-panel-${activeTab}`} aria-labelledby={focused?"focused-task-heading":`business-tab-${activeTab}`} className="daybook-panel">
      {!focused&&<h2 className="daybook-section-heading">{selectedTitle}</h2>}
      {activeTab!=="plan"&&operatingScope&&<div className="rounded-xl border border-borderStrong bg-surfaceRaised p-3 space-y-2" data-testid="venture-operating-scope">
        <p data-testid="venture-operating-origin"><strong>{operatingWords.origin}: {operatingScope.label}</strong> · {operatingWords.revision} {operatingScope.revision}</p>
        {operatingScope.linkedOrder&&activeTab==="ledger"&&(operatingScope.target==="orders"||operatingScope.target==="stock")&&<p>{operatingWords.linked}: {operatingScope.linkedOrder.label}</p>}
        <p role="note">{operatingWords.scope}</p>
        <button type="button" className="min-h-[48px] w-full rounded-xl border px-3 font-semibold text-primary" data-testid="venture-operating-return" onClick={()=>{setVentureCasesOpen(true);selectTab("plan")}}>{operatingWords.back}</button>
      </div>}
      {/* A slow tab must not retain a previous visit’s private draft on quick return. */}
      <Suspense key={tabVisit + ":" + language} fallback={<ScreenLoading language={language} />}>
      {receipt?.status==="unknown"?<ReceiptReviewOnly tab={receipt.tab} state={savedState} t={t} language={language} hidden={hideAmounts||session.hideAmounts}/>:<>
      {/* TAB 1: MY PLAN & SAFE CASH */}
      {activeTab === "plan" && (
        <div className="space-y-4">
          {ventureBlock}
          {authoritativeCaseProfile&&eligible&&!hideAmounts&&!session.hideAmounts&&<section data-testid="canonical-owner-planning-entry" className="daybook-paper space-y-3">
            {legacyPlan&&!legacyPlan.ventureId&&<details data-testid="canonical-legacy-worksheet-note" className="rounded-xl border border-borderSubtle p-3">
              <summary className="min-h-[48px] cursor-pointer font-semibold">{({en:"Older worksheet on this device (not linked)",te:"ఈ ఫోన్‌లోని పాత పని పత్రం (వ్యాపారానికి జత కాలేదు)",hi:"इस फ़ोन की पुरानी योजना (कारोबार से नहीं जुड़ी)"})[language==="te"||language==="hi"?language:"en"]}</summary>
              <p className="text-sm text-inkMuted">{({en:"Your older worksheet remains separate. It is not a saved business and no amounts, orders or approvals are copied. Open business planning and review the details you want to keep.",te:"పాత పని పత్రం వేరుగా ఉంటుంది. అది సేవ్ చేసిన వ్యాపారం కాదు. డబ్బు, ఆర్డర్లు లేదా అనుమతులు కొత్త ప్లాన్‌కు తరలించం. వ్యాపార ప్రణాళిక తెరిచి ఉంచాలనుకున్న వివరాలు మళ్లీ చూసుకోండి.",hi:"पुरानी योजना अलग ही रहेगी। यह सेव किया कारोबार नहीं है। रकम, ऑर्डर या मंज़ूरी अपने आप नहीं जुड़ते। कारोबार की योजना खोलकर ज़रूरी जानकारी फिर जाँचें।"})[language==="te"||language==="hi"?language:"en"]}</p>
            </details>}
            <p className="text-sm text-inkMuted">{({en:"To start a new business or review an idea, open business planning. Nothing becomes a saved business until you explicitly review and save it.",te:"కొత్త వ్యాపారం మొదలుపెట్టడానికి లేదా ఆలోచన చూసుకోవడానికి వ్యాపార ప్రణాళిక తెరవండి. మీరు వివరాలు చూసి సేవ్ చేస్తేనే అది సేవ్ చేసిన వ్యాపారం అవుతుంది.",hi:"नया कारोबार शुरू करने या विचार जाँचने के लिए कारोबार की योजना खोलें। आपकी समीक्षा और सेव किए बिना कोई नया कारोबार दर्ज नहीं होगा।"})[language==="te"||language==="hi"?language:"en"]}</p>
            <button type="button" data-testid="canonical-owner-open-planning" className="min-h-[48px] w-full rounded-xl bg-primary px-4 py-2 font-bold text-white" onClick={onAskCoFounder}>{({en:"Open business planning",te:"వ్యాపార ప్రణాళిక తెరవండి",hi:"कारोबार की योजना खोलें"})[language==="te"||language==="hi"?language:"en"]}</button>
          </section>}
          {focused&&<button type="button" className="min-h-[48px] w-full rounded-xl border px-3 font-semibold" onClick={()=>setBudgetOpen(v=>!v)}>{budgetOpen?({en:"Hide budget",te:"డబ్బు వివరాలు దాచండి",hi:"बजट छिपाएँ"})[language==="te"||language==="hi"?language:"en"]:({en:"Budget and household money",te:"వ్యాపారానికి, ఇంటి ఖర్చులకు ఉన్న డబ్బు",hi:"कारोबार और घर के लिए रखा पैसा"})[language==="te"||language==="hi"?language:"en"]}</button>}
          {!canonicalOwnerProfile&&(!focused||otherChecks)&&<>
          <section className="daybook-paper space-y-3" data-testid={legacyPlanControls?"legacy-account-plan-controls":"separate-operating-plan-section"}>
            {legacyPlanControls&&<p className="text-sm text-inkMuted">{({en:"Account-wide budget and manual checks are separate from the selected business record.",te:"ఖాతా మొత్తం బడ్జెట్, చేతితో చేసే తనిఖీలు ఎంచుకున్న వ్యాపార రికార్డు నుంచి వేరు.",hi:"पूरे खाते का बजट और हाथ से की जाने वाली जाँच चुने हुए कारोबार के रिकॉर्ड से अलग हैं।"})[language==="te"||language==="hi"?language:"en"]}</p>}
            {!legacyPlanControls&&(plan ? (
              <div
                data-testid="approved-business-plan-card"
                className="space-y-2 rounded-xl border border-primary bg-primarySoft/30 p-3.5"
              >
                <p className="text-xs font-bold text-primary">{caseWorkspaceAvailable ? planWords.heading : mb.approvedPlanHeading}</p>
                {caseWorkspaceAvailable && <p className="text-xs text-inkMuted">{planWords.note}</p>}
                <p className="text-lg font-extrabold text-ink">{hideAmounts ? mb.tabPlan : plan.offeringName}</p>
                <p className="text-sm font-semibold text-inkMuted" data-amount="true">
                  {t.cofounder.dailyProfitRange}:{" "}
                  {hideAmounts
                    ? "₹ ••••"
                    : `${fmt(plan.expectedDailyProfitMinInr)}–${fmt(plan.expectedDailyProfitMaxInr)}`}
                </p>
                {!hideAmounts && plan.firstThreeSteps.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
                    {plan.firstThreeSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-borderSubtle bg-canvas p-3.5">
                <p className="text-sm font-medium text-inkMuted">{caseWorkspaceAvailable ? planWords.empty : mb.noPlanYet}</p>

              </div>
            ))}

            <button
              type="button"
              data-testid="biz-manual-edit-plan"
              aria-expanded={manualPlanOpen}
              onClick={() => { retirePlanVisit(); setManualPlanOpen((v) => !v); }}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink hover:border-primary"
            >
              <Pencil className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{manualPlanOpen ? mb.hideManualBtn : caseWorkspaceAvailable ? planWords.edit : mb.editManuallyBtn}</span>
            </button>
          </section>

          {eligible && authToken && !manualPlanOpen && !hideAmounts && !session.hideAmounts &&
            (language === "en" || language === "te" || language === "hi") && (
              <DecisionReadiness locale={language} token={authToken} capKnown={confirmed} scope={scope}
                isCurrent={() => currentTab.current === "plan" && visitEpoch.current === visit}
                openPlan={() => { retirePlanVisit(); setManualPlanOpen(true); }}
                focusProfit={() => {if(focused)selectTab("profit");else document.getElementById("business-tab-profit")?.focus();}} />
            )}
          {VentureContext !== null && eligible && authToken && !manualPlanOpen &&
            !hideAmounts && !session.hideAmounts && ventureContextUnknown && ventureContextRoute && registerVentureContextPrivacy &&
            (language === "en" || language === "te" || language === "hi") && (
              <Suspense fallback={null}>
                <VentureContext key={session.generation + ":" + visit + ":" + language}
                  locale={language} token={authToken} unknownLatch={ventureContextUnknown} creationUnknownLatch={ventureCreationUnknown} expenseUnknownLatch={ventureExpenseUnknown}
                  routeScope={ventureContextRoute}
                  registerPrivacy={registerVentureContextPrivacy}
                  isCurrent={() => currentTab.current === "plan" && visitEpoch.current === visit} />
              </Suspense>
            )}
          {manualPlanOpen && hideAmounts && hiddenPanel}
          {manualPlanOpen && !hideAmounts && (
            <Suspense fallback={<ScreenLoading language={language} />}>
            <div className="space-y-4">
              <F01UnderstandShell
                t={t}
                language={language}
                silentMode={silentMode}
                hideAmounts={hideAmounts}
                authToken={practiceMode ? null : authToken}
                domainPacks={domainPacks}
                activePack={activePack}
                onboarding={onboarding}
                onUpdateOnboarding={onUpdateOnboarding}
                onSelectCategory={onSelectCategory}
                onStartPractice100={onStartPractice100}
                onCaptionUpdate={onCaptionUpdate}
              />
              <F02StartShell
                t={t}
                language={language}
                silentMode={silentMode}
                authToken={practiceMode ? null : authToken}
                domainPack={activePack}
                businessLimitInr={effectiveBusinessLimit}
                dailyHours={onboarding.dailyHours}
                onCaptionUpdate={onCaptionUpdate}
              />
            </div>
            </Suspense>
          )}
          </>}
          {focused&&<button type="button" className="min-h-[48px] w-full rounded-xl border px-3 font-semibold" onClick={()=>setOtherChecks(v=>!v)}>{w.more}</button>}
        </div>
      )}

      {/* TAB 2: DAILY LEDGER & CREDIT */}
      {activeTab === "ledger" && (
        <div className="space-y-4">


          {!focused&&<>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
            <h2 className="text-base font-extrabold text-ink">{mb.recentEntriesHeading}</h2>
            <button
              type="button"
              data-testid="open-money-safety"
              onClick={onOpenMoneySafety}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk hover:bg-primaryHover"
            >
              <IndianRupee className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.moneySafetyDemoBtn}</span>
            </button>
          </div>

          {savedState.entries.length > 0 && (
            <section className="space-y-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
              {savedState.entries.slice(0, 8).map((entry) => (
                <div
                  key={entry.id}
                  data-testid="approved-ledger-entry"
                  className="flex items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-canvas px-3.5 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-primary">{hideAmounts ? t.navMyBusiness : entry.localizedActionLabel}</span>
                    <p className="truncate font-semibold text-ink">{hideAmounts ? "" : entry.item || entry.note}</p>
                  </div>
                  <p data-amount="true" className="shrink-0 text-base font-extrabold tabular-nums text-ink">
                    {fmt(entry.amountInr)}
                  </p>
                </div>
              ))}
            </section>
          )}

          </>}
          {operatingScope?.target!=="stock"&&(!focused||testTask!=="stock")&&OrderLedgerPanel !== null && eligible && authToken && !practiceMode && !hideAmounts && !session.hideAmounts &&
            (language === "te" || language === "hi" || language === "en") && (
              <div className="space-y-3">
                {!focused&&<button
                  type="button"
                  data-testid="biz-order-ledger-toggle"
                  aria-expanded={orderLedgerOpen}
                  onClick={() => setOrderLedgerOpen((v) => !v)}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2.5 text-sm font-bold text-ink hover:border-primary"
                >
                  <ReceiptText className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    {focused?w.labels.orders[0]:language === "te"
                      ? orderLedgerOpen ? "ఆర్డర్ లెడ్జర్ దాచండి" : "ఆర్డర్ లెడ్జర్ & సరిపోలిక"
                      : language === "hi"
                        ? orderLedgerOpen ? "ऑर्डर लेज़र छिपाएं" : "ऑर्डर लेज़र व मिलान"
                        : orderLedgerOpen ? "Hide order ledger review" : "Order ledger & conservation review"}
                  </span>
                </button>}
                {(focused||orderLedgerOpen) && (
                  <Suspense fallback={<ScreenLoading language={language} />}>
                    <OrderLedgerPanel
                      initialOrderId={operatingScope?.target==="orders"?operatingScope.linkedOrder?.orderId:import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" ? "11111111-1111-4111-8111-000000000002" : undefined}
                      key={session.generation + ":" + (session.founderId ?? "") + ":" + language}
                      locale={language}
                      token={authToken}
                      recoveryScope={session.testOrderRecovery}
                      hideAmounts={hideAmounts || session.hideAmounts}
                      onClose={focused?undefined:()=>setOrderLedgerOpen(false)}
                    />
                  </Suspense>
                )}
              </div>
            )}

          {(!focused||otherChecks)&&LedgerCashClose !== null && cashCloseOwnerAllowed && authToken && !practiceMode && !hideAmounts &&
            (language === "te" || language === "hi" || language === "en") && (
            <Suspense fallback={null}>
              <LedgerCashClose locale={language} hideAmounts={hideAmounts} />
            </Suspense>
          )}

          {focused&&testTask==="stock"&&<p className="text-sm text-inkMuted" role="note">{({en:"Recorded test stock and materials only. Stock is not changed by this check.",te:"నమోదైన పరీక్ష సరుకు మాత్రమే. ఈ లెక్కతో స్టాక్ మారదు.",hi:"सिर्फ दर्ज परीक्षण स्टॉक और सामान। इस जाँच से स्टॉक नहीं बदलता।"})[language==="te"||language==="hi"?language:"en"]}</p>}
          {(!focused||testTask==="stock"||otherChecks)&&(hideAmounts ? hiddenPanel : (
          <F04OperateShell
            privateCustomerOfferSlot
            privateRepeatCustomerReviewSlot
            authTestRecords={focused}
            stockOnly={operatingScope?.target==="stock"||focused&&testTask==="stock"&&!otherChecks}
            initialLinkedMaterial={linkedMaterialTarget}
            t={t}
            language={language}
            silentMode={silentMode}
            hideAmounts={hideAmounts}
            authToken={practiceMode ? null : authToken}
            founderName={founderName}
            domainPack={activePack}
            sliceFlags={sliceFlags}
            onPendingSyncChange={onPendingSyncChange}
            onOpenEntryModal={onOpenMoneySafety}
            onCaptionUpdate={onCaptionUpdate}
          />
          ))}
          {focused&&<button type="button" className="min-h-[48px] w-full rounded-xl border px-3 font-semibold" aria-expanded={otherChecks} data-testid="auth-task-more-checks" onClick={()=>setOtherChecks(v=>!v)}>{w.more}</button>}
        </div>
      )}

      {/* TAB 3: PROFIT CHECK */}
      {activeTab === "profit" && (
        <div className="space-y-4">
          {savedState.profitChecks.length > 0 && (
            <section className="space-y-2 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
              <h2 className="text-base font-extrabold text-ink">{mb.latestProfitHeading}</h2>
              {visibleProfitChecks.map((chk) => (
                <div
                  key={chk.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary bg-primarySoft/35 px-3.5 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-extrabold text-ink">{hideAmounts ? mb.tabProfit : chk.scenarioName}</p>
                    {!hideAmounts&&<p className="text-inkMuted" data-testid="profit-record-scope">{profitScopeCopy[language][profitBelongsToPlan(chk,plan)?0:1]}</p>}
                    <p className="text-inkMuted" data-amount="true">
                      {hideAmounts
                        ? "₹ ••••"
                        : `${chk.unitsPerDay} × ${fmt(chk.sellingPriceInr)} (${language === "te" ? "ఖర్చు" : language === "hi" ? "लागत" : "cost"} ${fmt(chk.unitCostInr)})`}
                    </p>
                  </div>
                  <p data-amount="true" className="text-xl font-extrabold tabular-nums text-primary">
                    {fmt(chk.actualProfitInr)}
                  </p>
                </div>
              ))}
            </section>
          )}
          {WeeklyReviewPreview !== null && authToken && !practiceMode && !hideAmounts &&
            (language === "te" || language === "hi" || language === "en") && (
            <OwnerWeeklyReview locale={language} authToken={authToken} />
          )}
          {hideAmounts ? hiddenPanel : (
          <F03MoneyShell
            t={t}
            language={language}
            silentMode={silentMode}
            hideAmounts={hideAmounts}
            authToken={practiceMode ? null : authToken}
            domainPack={activePack}
            sliceFlags={sliceFlags}
            businessLimitInr={effectiveBusinessLimit}
            dailyHours={onboarding.dailyHours}
            onCaptionUpdate={onCaptionUpdate}
            onReviewPlan={() => {
              if (currentTab.current !== "profit" || hideAmounts || practiceMode || !authToken) return;
              setManualPlanOpen(true);
              selectTab("plan");
            }}
          />
          )}
        </div>
      )}

      {/* TAB 4: SCHEMES & LOCAL HELP */}
      {activeTab === "schemes" && (
        <div className="space-y-4">
          {/* Legacy saved checks have no current admitted scope; do not present them as eligibility here. */}
          {hideAmounts ? hiddenPanel : (
          <F05SupportShell
            t={t}
            language={language}
            silentMode={silentMode}
            hideAmounts={hideAmounts}
            authToken={practiceMode ? null : authToken}
            founderName={founderName}
            domainPack={activePack}
            sliceFlags={sliceFlags}
            initialSection="support"
            savedCaseScope={operatingScope?.target==="schemes"?{id:operatingScope.id,revision:operatingScope.revision,label:operatingScope.label,businessCategory:operatingScope.businessCategory,workAreaLabel:operatingScope.workAreaLabel,ownerId:operatingScope.owner,ownerGeneration:operatingScope.generation}:undefined}
            onboarding={onboarding}
            businessLimitInr={effectiveBusinessLimit}
            onCaptionUpdate={onCaptionUpdate}
          />
          )}
        </div>
      )}
      </>}
      </Suspense>
      </div></div></div>
    </div>
  );
}
