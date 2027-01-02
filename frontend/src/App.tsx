import {
  ArrowLeft,
  BriefcaseBusiness,
  ChevronDown,
  Eye,
  EyeOff,
  ReceiptText,
  Settings,
  ListChecks,
  Volume2,
  VolumeX,
} from "lucide-react";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { COOKIE_SESSION_SENTINEL, setClientAudienceMode, type CapitalFirewallStatusResponse, type DomainPackConfig, type VentureCreationProof, type VentureExpenseRecoveryProof } from "./api/client";
import {
  EMPTY_COFOUNDER_STATE, currentPlanSummary, loadCoFounderState,
  saveCoFounderState,
  mergeCoFounderTurnContext, approveVenture, approvePricing, approveLedgerRow,
  type CoFounderSavedState,
} from "./app/coFounderStore";
import { SessionProvider, useSession, type ThemeMode } from "./app/SessionProvider";
import { TaskProvider, useTask } from "./app/TaskProvider";
import {AuthTestTaskContext,authTestTaskCopy,taskTab,type AuthTestTask} from "./app/authTestTasks";
import { AuthTestOwnerDashboard } from "./app/AuthTestOwnerDashboard";
import { AuthTestPlanContext, type SelectedHandoffCase } from "./app/AuthTestPlanContext";
import {createLocalPlannerPort} from "./features/cofounder_context/planner-local-api";
import {createOwnerPlannerLivePort,ownerPlannerProfileEnabled,type OwnerLiveCaseProjection} from "./features/cofounder_context/planner-owner-live-api";
import type { AuthTestPlanEnvelope } from "./features/founder_local_journey/auth-test-plan-handoff";
const PrivateLivePlanner=(import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE==="true"||import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION==="true")?lazy(()=>import("./features/cofounder_context/PlannerPrivateLiveEntry")):null;
const AuthTestPlanReview=import.meta.env.VITE_RENDER_AUTH_TEST==="true"?lazy(()=>import("./features/venture_cases/AuthTestPlanReview")):null;
import {useSignedReceiptNavigation} from "./app/signedReceiptNavigation";
import type { EntryKind } from "./app/taskReducer";
import {
  AuthScreen, CoFounderWorkspace, F01UnderstandShell, F02StartShell, F03MoneyShell,
  F04OperateShell, F05SupportShell, MyBusinessView, PreferencesScreen, ReadBillView,
} from "./app/lazyScreens";
import { ScreenLoading } from "./components/ScreenLoading";
import { BrandMark } from "./components/BrandMark";
import { LanguageSheet } from "./components/LanguageSheet";
import { MoneySafetyModal } from "./components/MoneySafetyModal";
import { PracticeBanner } from "./components/PracticeBanner";
import { PinLockGate } from "./components/PrivacyLock";
import { SyncStatus } from "./components/SyncStatus";
import type { FounderOnboardingState } from "./features/f01_understand";
const qaInspectorBuildEnabled = import.meta.env.VITE_ENABLE_QA_INSPECTOR === "true";
const QaInspectorShell = qaInspectorBuildEnabled
  ? lazy(() => import("./features/qa_inspector").then(({ QaInspectorShell: shell }) => ({ default: shell })))
  : null;
import { getTranslations, LANGUAGE_META, type Language } from "./i18n";
import { FALLBACK_DOMAIN_PACKS } from "./i18n/domainPacksFallback";
import { flushPendingOperations, getPendingOperationCount, setOfflineSyncOwner } from "./offline/syncWorker";
import type { CoFounderTurnEntry } from "./screens/CoFounderWorkspace";
import { LanguageStart } from "./screens/LanguageStart";
import "./styles/founder-shell-v2.css";
import { audioController, useAudioState } from "./voice/audioController";
import { VoiceDock } from "./voice/VoiceDock";
import { VoiceFieldProvider } from "./voice/VoiceFieldContext";
import { VoiceProvider, useVoice } from "./voice/VoiceProvider";

export type { ThemeMode };

// Internal build opt-in, independent of remote bootstrap and account state.
// Keep the import in the constant branch so a normal PWA cannot precache it.
const localFounderEnabled = import.meta.env.VITE_ENABLE_FOUNDER_CANVAS === "true"
  && import.meta.env.VITE_ENABLE_FOUNDER_LOCAL_JOURNEY === "true";
const FounderLocalJourney = localFounderEnabled ? lazy(() => import("./features/founder_local_journey")) : null;
const PrivateFounderEntry = localFounderEnabled ? lazy(() => import("./features/PrivateFounderEntry")) : null;
const FounderCanvas = import.meta.env.VITE_ENABLE_FOUNDER_CANVAS === "true"
  && import.meta.env.VITE_ENABLE_FOUNDER_LOCAL_JOURNEY !== "true"
  ? lazy(() => import("./features/founder_canvas"))
  : null;
const localFounderHash = "#/founder-canvas";
const privateFounderHash = "#/founder-canvas/private";
const localFounderOriginPath = () => typeof window !== "undefined" &&
  window.location.pathname === "/" && window.location.search === "";

type LocalFounderLane = "direct" | "private";
function localFounderLane(): LocalFounderLane | null {
  if (!localFounderOriginPath()) return null;
  if (window.location.hash === localFounderHash) return "direct";
  if (window.location.hash === privateFounderHash) return "private";
  return null;
}

type CanvasLanguage = "te" | "hi" | "en";
const isCanvasLanguage = (value: unknown): value is CanvasLanguage => value === "te" || value === "hi" || value === "en";
const LocalFounderHomeEntry = createContext<((locale: CanvasLanguage) => void) | null>(null);
// Navigation only, never a practice payload. No account, locale, amount,
// receipt, or authority crosses the deliberately separate local journey.
const LocalFounderRecordsNavigation = createContext<React.MutableRefObject<"ledger" | null> | null>(null);
// Only the explicit outer saved-business choice grants this navigation intent.
// A URL hash, cached plan, or existing owner alone never auto-fetches records.
const ExplicitLegacyRecordsEntry=createContext(false);
const recordsHash = "#/business";

interface AppProps {
  initialSliceFlags?: Record<string, boolean>;
  initialPath?: string;
  initialLanguage?: Language | null;
}

const DEFAULT_ONBOARDING: FounderOnboardingState = {
  // Neutral, unconfirmed UI placeholders. No founder profile or cash is
  // inferred, and the legacy account surface is not the guest entry.
  businessCategory: "custom",
  entryMode: "start_new",
  offeringName: "",
  unitLabel: "",
  skills: [],
  dailyHours: 0,
  equipment: [],
  totalSavingsInr: 0,
  householdReserveInr: 0,
  businessLimitInr: 0,
  confirmed: false,
};

function AppShell({
  initialPath,
  onboarding,
  setOnboarding,
  moneyModalOpen,
  setMoneyModalOpen,
  canvasLocale,
  canvasActive,
  lastAmount,
  setLastAmount,
  activePack,
  startPracticeExpense,
  ventureContextUnknown,
  ventureCreationUnknown,
  ventureExpenseUnknown,
}: {
  initialPath?: string;
  onboarding: FounderOnboardingState;
  setOnboarding: React.Dispatch<React.SetStateAction<FounderOnboardingState>>;
  moneyModalOpen: boolean;
  setMoneyModalOpen: (open: boolean) => void;
  canvasLocale: CanvasLanguage | null;
  canvasActive: boolean;
  lastAmount: string;
  setLastAmount: React.Dispatch<React.SetStateAction<string>>;
  activePack: DomainPackConfig;
  startPracticeExpense: () => void;
  ventureContextUnknown: { current: boolean };
  ventureCreationUnknown: { current: VentureCreationProof | null };
  ventureExpenseUnknown: { current: VentureExpenseRecoveryProof | null };
}) {
  const session = useSession();
  const task = useTask();
  const voice = useVoice();
  const authTest=import.meta.env.VITE_RENDER_AUTH_TEST==="true";
  const explicitLegacyRecordsIntent=useContext(ExplicitLegacyRecordsEntry);
  const [legacyRecordsIntent,setLegacyRecordsIntent]=useState(explicitLegacyRecordsIntent);
  const incomingTask=useContext(AuthTestTaskContext);
  const [focusedTask,setFocusedTask]=useState<AuthTestTask>(incomingTask??"plan");
  const consumedTask=useRef(false);
  const [lastOwnerTask,setLastOwnerTask]=useState<AuthTestTask|null>(null);
  function openTestTask(next:AuthTestTask){setFocusedTask(next);setLastOwnerTask(next);task.navigate("business");}
  // Start an ordinary signed-in test visit in the actual business plan. It
  // reads the current owner's saved cases in the existing plan panel (including
  // an empty result), not a guessed task or stale cached identity. An explicit
  // incoming task and the separately enabled developer planner still win.
  const defaultOwnerPlan=authTest&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API!=="true";
  useLayoutEffect(()=>{
    if(!authTest||consumedTask.current||session.phase!=="authenticated"||!session.founderId||
      !session.authToken||session.hydrating||session.practiceMode)return;
    // Explicit deep links are already the owner's chosen destination.
    if(!incomingTask&&defaultOwnerPlan&&task.state.view!=="home"){
      consumedTask.current=true;return;
    }
    const first=incomingTask??(defaultOwnerPlan?"plan":null);
    if(first){consumedTask.current=true;openTestTask(first);}
  },[authTest,incomingTask,defaultOwnerPlan,session.phase,session.founderId,session.authToken,session.hydrating,session.practiceMode,task.state.view]);
  const audioState = useAudioState();

  const alive = useRef(false);
  useLayoutEffect(() => {
    alive.current = true;
    return () => { alive.current = false; audioController.stop(true); };
  }, []);
  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [queueSeenForBill, setQueueSeenForBill] = useState<object | null>(null);
  const billQueueScope = useMemo(() => ({}), [session.founderId, session.generation, session.authToken,
    session.practiceMode, session.phase]);
  const [billDraftTicket, setBillDraftTicket] = useState<{ id: string; scope: object } | null>(null);
  const storageOwner = session.phase === "authenticated" && !session.practiceMode
    ? session.founderId : null;
  const loadScoped = (owner: string | null) => owner
    ? loadCoFounderState(owner) : EMPTY_COFOUNDER_STATE;
  const [scopedCoFounder, setScopedCoFounder] = useState<{
    owner: string | null;
    state: CoFounderSavedState;
  }>(() => ({ owner: storageOwner, state: loadScoped(storageOwner) }));

  useEffect(() => {
    setScopedCoFounder((prev) =>
      prev.owner === storageOwner
        ? prev
        : { owner: storageOwner, state: loadScoped(storageOwner) },
    );
  }, [storageOwner]);

  const coFounderState =
    scopedCoFounder.owner === storageOwner
      ? scopedCoFounder.state
      : loadScoped(storageOwner);

  const setCoFounderState: React.Dispatch<React.SetStateAction<CoFounderSavedState>> =
    useCallback(
      (updater) => {
        if (!alive.current) return;
        setScopedCoFounder((prev) => {
          if (!alive.current) return prev;
          const base =
            prev.owner === storageOwner ? prev.state : loadScoped(storageOwner);
          const next = typeof updater === "function" ? updater(base) : updater;
          if (storageOwner) saveCoFounderState(next, storageOwner);
          return { owner: storageOwner, state: next };
        });
      },
      [storageOwner],
    );
  const [coFounderTurns, setCoFounderTurns] = useState<CoFounderTurnEntry[]>([]);

  useEffect(() => {
    if (!moneyModalOpen && voice.state.open) voice.closeDock();
  }, [moneyModalOpen, voice.state.open, voice.closeDock]);

  const [qaOpen, setQaOpen] = useState<boolean>(() => {
    const path = initialPath ?? (typeof window !== "undefined" ? window.location.pathname : "/");
    return qaInspectorBuildEnabled && path === "/qa";
  });

  const language = session.effectiveLanguage;
  const canonicalOwnerEntryBuild=ownerPlannerProfileEnabled();
  const canvasAllowed = canvasLocale !== null&&!canonicalOwnerEntryBuild;
  const showLocalFounderEntry = !canonicalOwnerEntryBuild && FounderLocalJourney !== null && localFounderOriginPath() && isCanvasLanguage(language);
  const canvasEntry = useRef<HTMLButtonElement>(null);
  const openLocalFromHome = useContext(LocalFounderHomeEntry);
  const guestHomeLanguage = useRef<CanvasLanguage | null>(null);
  const eligibleHomeLanguage = showLocalFounderEntry && task.state.view === "home" && !moneyModalOpen &&
    session.phase === "guest" && !session.authToken && !session.founderId && isCanvasLanguage(language) ? language : null;
  useLayoutEffect(() => {
    guestHomeLanguage.current = eligibleHomeLanguage;
    return () => { guestHomeLanguage.current = null; };
  }, [eligibleHomeLanguage]);
  const returnCanvasFocus = useRef(false);
  const canvasGoalPrivacy = useRef(new Set<Readonly<{ retire: () => void }>>());
  const registerCustomerGoalPrivacy = useCallback((retire: () => void) => {
    const current = { retire };
    canvasGoalPrivacy.current.add(current);
    return () => { canvasGoalPrivacy.current.delete(current); };
  }, []);
  const resetHome = task.resetHome;
  const view = task.state.view;
  const receiptOwner = useMemo(()=>session.phase==="authenticated"&&session.authToken&&session.founderId&&!session.hideAmounts&&!session.practiceMode&&!session.hydrating?{}:null,
    [session.phase,session.authToken,session.founderId,session.hideAmounts,session.practiceMode,session.hydrating,session.generation,language,coFounderState.approvedPlan?.approvedAt,coFounderState.approvedPlan?.offeringName]);
  const currentPlan=receiptOwner?currentPlanSummary(coFounderState):null;
  const currentPlanScope=useMemo(()=>currentPlan?{}:null,[receiptOwner,currentPlan?.approval,currentPlan?.title,currentPlan?.unit,coFounderState.milestoneEvidence?.S1_IDEA_SETUP]);
  const signedReceipt=useSignedReceiptNavigation({view,route:task.state.backStack,owner:receiptOwner,currentPlanScope,turns:coFounderTurns,
    navigate:()=>task.navigate("business"),registerPrivacy:registerCustomerGoalPrivacy});
  const consumeSignedReceipt=signedReceipt.consume;
  const recordNavigation = useContext(LocalFounderRecordsNavigation);
  const openRecordsTab = recordNavigation?.current === "ledger" && view === "business" &&
    localFounderOriginPath() && window.location.hash === recordsHash && !session.practiceMode &&
    !session.hideAmounts && (
      (session.phase === "guest" && !session.authToken && !session.founderId) ||
      (session.phase === "authenticated" && Boolean(session.authToken && session.founderId))
    );
  const consumeRecordsTab = useCallback(() => {
    consumeSignedReceipt();
    if (recordNavigation) recordNavigation.current = null;
  }, [recordNavigation,consumeSignedReceipt]);
  useLayoutEffect(() => {
    // A language chooser or lazy page may precede My Business's commit.
    // Retire a seed on exit or privacy changes, not merely on shell mount.
    if (recordNavigation && recordNavigation.current &&
        (view !== "business" || session.practiceMode || session.hideAmounts)) {
      recordNavigation.current = null;
    }
  }, [recordNavigation, view, session.practiceMode, session.hideAmounts]);
  useLayoutEffect(() => {
    if (view === "founder-canvas" && !canvasAllowed) resetHome();
    if (view === "home" && returnCanvasFocus.current) {
      returnCanvasFocus.current = false;
      canvasEntry.current?.focus();
    }
    if (canvasActive) audioController.stop(true);
  }, [view, canvasAllowed, canvasActive, resetHome]);
  const t = getTranslations(language);
  const locked = session.phase === "locked";
  const authenticated = Boolean(session.authToken);
  const activeLanguageMeta =
    LANGUAGE_META.find((item) => item.short === language) ?? LANGUAGE_META[0]!;
  const qaEnabled = qaInspectorBuildEnabled && session.bootstrap?.qa_enabled === true;

  useEffect(() => {
    if (locked) return;
    if (!session.founderId || session.practiceMode) { setPendingSyncCount(0); return; }
    let active = true;
    void getPendingOperationCount(session.founderId)
      .then((count) => { if (active) { setPendingSyncCount(count); setQueueSeenForBill(count === 0 ? billQueueScope : null); } })
      .catch(() => { if (active) { setPendingSyncCount(0); setQueueSeenForBill(null); } });
    return () => { active = false; };
  }, [session.founderId, session.practiceMode, locked, billQueueScope]);
  useLayoutEffect(() => {
    if (!billDraftTicket) return;
    setBillDraftTicket(null);
    if (alive.current && billDraftTicket.scope === billQueueScope && queueSeenForBill === billQueueScope &&
        pendingSyncCount === 0 && view === "bill" && !session.hideAmounts && !session.hydrating &&
        !session.practiceMode && session.phase === "authenticated" && !task.state.receipt && !task.state.draftQueue.length &&
        task.state.draft?.draftId === billDraftTicket.id && document.visibilityState === "visible") setMoneyModalOpen(true);
  }, [billDraftTicket, billQueueScope, queueSeenForBill, pendingSyncCount, view, session, task.state, setMoneyModalOpen]);

  useLayoutEffect(() => {
    const owner = session.phase === "authenticated" && session.authToken && !session.practiceMode ? session.founderId : null;
    setOfflineSyncOwner(owner);
    return () => setOfflineSyncOwner(null);
  }, [session.phase, session.authToken, session.practiceMode, session.founderId]);

  useEffect(() => {
    if (
      !session.authToken ||
      !session.founderId ||
      session.phase !== "authenticated" ||
      session.practiceMode ||
      session.sliceFlags.ENABLE_OFFLINE_SYNC === false
    ) {
      return;
    }
    const token = session.authToken;
    const ownerId = session.founderId;
    const abort = new AbortController();
    const handleOnline = () => {
      if (abort.signal.aborted) return;
      void flushPendingOperations(token, ownerId, Date.now(), abort.signal)
        .then((res) => {
          if (abort.signal.aborted || !alive.current) return;
          setPendingSyncCount(res.remainingCount);
          if (res.syncedCount > 0) {
            void session.refreshCapitalFirewall();
          }
        })
        .catch(() => {});
    };
    window.addEventListener("online", handleOnline);
    return () => { abort.abort(); window.removeEventListener("online", handleOnline); };
  }, [
    session.authToken,
    session.founderId,
    session.phase,
    session.practiceMode,
    session.refreshCapitalFirewall,
    session.sliceFlags.ENABLE_OFFLINE_SYNC,
  ]);

  function handleSelectCategory(category: DomainPackConfig["business_category"]) {
    const pack = session.domainPacks.find((p) => p.business_category === category);
    if (!pack) return;
    setOnboarding((prev) => ({
      ...prev,
      businessCategory: pack.business_category,
      unitLabel: pack.unit_label,
      offeringName: pack.default_offering_name[language] ?? pack.default_offering_name.en ?? prev.offeringName,
      skills: pack.skill_chips[0]?.id ? [pack.skill_chips[0].id] : [],
      equipment: pack.equipment_chips[0]?.id ? [pack.equipment_chips[0].id] : [],
    }));
  }

  const activeView = view === "founder-canvas" && !canvasAllowed ? "home" : view;
  // Explicit developer build only: the normal and deployed test task menus stay unchanged.
  const plannerHandoff=useContext(AuthTestPlanContext);
  const plannerScope=useMemo(()=>import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API==="true"&&authTest&&session.language!==null&&activeView==="home"&&!moneyModalOpen&&session.phase==="authenticated"&&!session.hydrating&&!session.practiceMode&&session.authToken===COOKIE_SESSION_SENTINEL&&session.founderId&&isCanvasLanguage(language)?{}:null,
    [authTest,activeView,moneyModalOpen,session.language,session.phase,session.hydrating,session.practiceMode,session.authToken,session.founderId,session.generation,language]);
  const plannerAuthority=useRef<object|null>(null);
  const [plannerReadyScope,setPlannerReadyScope]=useState<object|null>(null);
  useLayoutEffect(()=>{plannerAuthority.current=plannerScope;setPlannerReadyScope(plannerScope);return()=>{plannerAuthority.current=null}},[plannerScope]);
  const plannerPort=useMemo(()=>import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API==="true"&&plannerScope&&plannerReadyScope===plannerScope&&session.founderId&&session.authToken&&isCanvasLanguage(language)?createLocalPlannerPort({ownerId:session.founderId,sessionGeneration:session.generation,authToken:session.authToken,locale:language,isCurrent:()=>plannerAuthority.current===plannerScope,onOwnerMismatch:()=>{void session.retireMismatchedOwner?.()}}):null,
    [plannerScope,plannerReadyScope,session.founderId,session.authToken,session.generation,language,session.retireMismatchedOwner]);

  // The ordinary owner planner is an independently compiled, same-owner cookie lane.
  // Preserve the selected case through only supported language changes; retire on
  // account, lock, privacy, modal, route-family, or generation changes.
  const ownerPlannerProfile=ownerPlannerProfileEnabled();
  const ownerPlannerEligible=ownerPlannerProfile&&!authTest&&!qaOpen&&session.phase==="authenticated"&&!session.hydrating&&!session.practiceMode&&
    !session.hideAmounts&&!moneyModalOpen&&!locked&&session.authToken===COOKIE_SESSION_SENTINEL&&!!session.founderId&&
    isCanvasLanguage(language)&&(activeView==="home"||activeView==="business");
  const ownerPlannerScope=useMemo(()=>ownerPlannerEligible?{}:null,[ownerPlannerEligible,session.founderId,session.generation,session.authToken]);
  const ownerPlannerAuthority=useRef<object|null>(null);
  const [ownerPlannerReadyScope,setOwnerPlannerReadyScope]=useState<object|null>(null);
  const ownerPlannerLocale=useRef<"en"|"hi"|"te">(isCanvasLanguage(language)?language:"en");
  useLayoutEffect(()=>{if(isCanvasLanguage(language))ownerPlannerLocale.current=language;},[language]);
  const [ownerResume,setOwnerResume]=useState<{scope:object;view:OwnerLiveCaseProjection}|null>(null);
  const [ownerSelected,setOwnerSelected]=useState<{scope:object;id:string}|null>(null);
  useLayoutEffect(()=>{
    ownerPlannerAuthority.current=ownerPlannerScope;setOwnerPlannerReadyScope(ownerPlannerScope);
    setOwnerResume(null);setOwnerSelected(null);
    return()=>{ownerPlannerAuthority.current=null};
  },[ownerPlannerScope]);
  const ownerPlannerPort=useMemo(()=>ownerPlannerScope&&ownerPlannerReadyScope===ownerPlannerScope&&session.founderId&&session.authToken?
    createOwnerPlannerLivePort({ownerId:session.founderId,sessionGeneration:session.generation,authToken:session.authToken,locale:()=>ownerPlannerLocale.current,
      isCurrent:()=>ownerPlannerAuthority.current===ownerPlannerScope&&document.visibilityState!=="hidden",
      onOwnerMismatch:()=>{void session.retireMismatchedOwner?.()}}):null,
    [ownerPlannerScope,ownerPlannerReadyScope,session.founderId,session.authToken,session.generation,session.retireMismatchedOwner]);
  useLayoutEffect(()=>()=>ownerPlannerPort?.retire(),[ownerPlannerPort]);
  // Seed once on explicit route re-entry or resume. Locale renders must not reset an
  // active conversation, and a prior resume snapshot is never substituted for the
  // port’s latest canonical, in-memory projection.
  const consumedOwnerResume=useRef<object|null>(null);
  const ownerSeed=useMemo(()=>{
    const view=ownerPlannerPort&&activeView==="home"?ownerPlannerPort.currentCase():null;
    const source: "resume"|"continuity" = view&&ownerResume?.view===view&&consumedOwnerResume.current!==ownerResume?"resume":"continuity";
    return {view,source};
  },[ownerPlannerPort,activeView,ownerResume]);
  useLayoutEffect(()=>{if(ownerSeed.source==="resume")consumedOwnerResume.current=ownerResume;},[ownerSeed,ownerResume]);
  const ownerInitialCase=ownerSeed.view;
  const ownerSelectedId=ownerPlannerPort&&ownerSelected?.scope===ownerPlannerScope?ownerSelected.id:undefined;
  const ordinaryLegacyOwner=!ownerPlannerProfile&&!authTest&&import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true"&&session.phase==="authenticated"&&!!session.founderId&&!!session.authToken&&!session.practiceMode&&!session.hydrating&&!session.hideAmounts&&!moneyModalOpen&&!locked;
  const [legacySelected,setLegacySelected]=useState<{owner:string;generation:number;id:string}|null>(null);
  useLayoutEffect(()=>{if(activeView!=="business"){setLegacyRecordsIntent(false);setLegacySelected(null);}},[activeView]);
  const legacySelectedId=ordinaryLegacyOwner&&activeView==="business"&&legacySelected&&legacySelected.owner===session.founderId&&legacySelected.generation===session.generation?legacySelected.id:undefined;
  const onOpenLegacyLinkedBusiness=(id:string)=>{
    if(!ordinaryLegacyOwner||!session.founderId||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))return;
    setLegacySelected({owner:session.founderId,generation:session.generation,id});task.navigate("business");
  };
  const legacyRecordEntry=ordinaryLegacyOwner&&activeView==="business"&&legacyRecordsIntent;
  const onOwnerResume=(resume:OwnerLiveCaseProjection)=>{
    if(!ownerPlannerScope||ownerPlannerAuthority.current!==ownerPlannerScope||!ownerPlannerPort?.isCurrent()||!resume.savedVentureId||ownerPlannerPort.currentCase()!==resume)return;
    setOwnerResume({scope:ownerPlannerScope,view:resume});setOwnerSelected(null);task.resetHome();
  };
  const onOwnerSaved=(id:string)=>{
    if(!ownerPlannerScope||ownerPlannerAuthority.current!==ownerPlannerScope||!ownerPlannerPort?.isCurrent()||ownerPlannerPort.currentCase()?.savedVentureId!==id)return;
    setOwnerSelected({scope:ownerPlannerScope,id});setOwnerResume(null);task.navigate("business");
  };

  // Strictly isolated developer layout for /qa route
  if (!locked && qaOpen && qaEnabled && QaInspectorShell) {
    return (
      <div className="min-h-dvh w-full bg-canvas text-ink">
        <div className="mx-auto w-full max-w-5xl px-4 py-6">
          <Suspense fallback={<ScreenLoading language={language} />}><QaInspectorShell
            bootstrap={session.bootstrap}
            activeCategory={onboarding.businessCategory}
            activeLanguage={language}
            onPersonaActivated={(res) => {
              session.setSessionFromQaReset(res);
              const pack = session.domainPacks.find(
                (p) => p.business_category === res.business_category,
              );
              setOnboarding((prev) => ({
                ...prev,
                businessCategory: res.business_category as DomainPackConfig["business_category"],
                entryMode: res.entry_mode as "start_new" | "already_running",
                unitLabel: pack?.unit_label ?? prev.unitLabel,
                offeringName:
                  pack?.default_offering_name[language] ??
                  pack?.default_offering_name.en ??
                  prev.offeringName,
                confirmed: true,
              }));
            }}
            onClose={() => {
              setQaOpen(false);
              if (typeof window !== "undefined" && window.history?.pushState) {
                window.history.pushState({}, "", "/");
              }
            }}
          /></Suspense>
        </div>
      </div>
    );
  }

  const showBetaLanguages = session.sliceFlags.ENABLE_BETA_LANGUAGES === true;

  if (session.language === null && !(qaOpen && qaEnabled)) {
    return (
      <LanguageStart
        silentMode={session.silentMode}
        showBetaLanguages={showBetaLanguages}
        onSelectLanguage={(lang) => {
          session.selectLanguage(lang, true);
        }}
      />
    );
  }

  const activeNavTab: "home" | "business" | "bill" =
    activeView === "bill"
      ? "bill"
      : activeView === "business" ||
          activeView === "f01" ||
          activeView === "f02" ||
          activeView === "f03" ||
          activeView === "f04" ||
          activeView === "f05" ||
          activeView === "connect"
        ? "business"
        : "home";

  const effectiveBusinessLimit = !session.practiceMode && session.capitalFirewall?.hydrated
    ? session.capitalFirewall.remainingLimitInr
    : coFounderState.approvedPlan?.businessLimitInr ?? onboarding.businessLimitInr;

  const isDevDemoAllowed = qaEnabled;

  const desktopLinks = [
    {
      id: "home" as const,
      label: authTest?authTestTaskCopy(isCanvasLanguage(language)?language:"en").home:t.navCoFounder,
      icon: ListChecks,
      active: activeView === "home",
    },
    {
      id: "business" as const,
      label: authTest?authTestTaskCopy(isCanvasLanguage(language)?language:"en").business:t.navMyBusiness,
      icon: BriefcaseBusiness,
      active: activeNavTab === "business",
    },
    {
      id: "bill" as const,
      label: t.navReadBill,
      icon: ReceiptText,
      active: activeView === "bill",
    },
    {
      id: "preferences" as const,
      label: t.navSettings,
      icon: Settings,
      active: activeView === "preferences",
    },
  ];

  return (
    <div data-founder-view={activeView} className="founder-app min-h-dvh w-full overflow-x-hidden bg-backdrop text-ink">
      {/* Clean 56px Sticky Top Header — Monogram + Language + Hide Money + Settings */}
      <header className="daybook-topbar sticky top-0 z-20 border-b border-borderSubtle bg-surfaceRaised">
        <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between gap-2 px-4">
          <button
            type="button"
            onClick={() => task.resetHome()}
            className="flex min-h-[48px] min-w-0 items-center gap-2.5 rounded-xl text-left"
          >
            <BrandMark size="sm" />
            <span className={authTest&&authenticated?"min-w-0 whitespace-nowrap text-sm font-extrabold text-ink":"min-w-0 truncate text-lg font-extrabold text-ink"}>
              {authTest&&authenticated&&session.founderId==="a1000000-0000-4000-8000-000000000001"?"Test A":authTest&&authenticated&&session.founderId==="a1000000-0000-4000-8000-000000000002"?"Test B":authenticated && session.founderName ? session.founderName : t.appTitle}
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="lang-pill"
              onClick={() => setLanguageSheetOpen(true)}
              aria-haspopup="dialog"
              aria-label={`${activeLanguageMeta.nativeLabel} — ${t.chooseLanguage}`}
              className="inline-flex min-h-[48px] items-center gap-1 rounded-full border border-borderStrong bg-surfaceSubtle px-3 py-2 text-sm font-bold text-ink transition-colors hover:border-primary"
            >
              <span>{activeLanguageMeta.nativeLabel}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-inkMuted" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="header-privacy-toggle"
              onClick={() => { for(const entry of [...canvasGoalPrivacy.current])entry.retire(); session.toggleHideAmounts(); }}
              aria-pressed={session.hideAmounts}
              aria-label={session.hideAmounts ? t.privacyShowAmounts : t.privacyHideAmounts}
              className={`inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full border transition-colors ${
                session.hideAmounts
                  ? "border-primary bg-primarySoft text-primary"
                  : "border-borderStrong bg-surfaceSubtle text-ink"
              }`}
            >
              {session.hideAmounts ? (
                <EyeOff className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Eye className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              data-testid="header-settings-btn"
              onClick={() => task.navigate("preferences")}
              aria-label={t.navSettings}
              aria-current={activeView === "preferences" ? "page" : undefined}
              className={`inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full border transition-colors ${
                activeView === "preferences"
                  ? "border-primary bg-primarySoft text-primary"
                  : "border-borderStrong bg-surfaceSubtle text-ink hover:border-primary"
              }`}
            >
              <Settings className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Responsive 2-Region Civic Workspace (>=1024px: 240px Sidebar + 720px Content Rail) */}
      <div className="daybook-frame mx-auto min-h-[calc(100dvh-56px)] w-full max-w-[1440px] bg-canvas lg:grid lg:grid-cols-[168px_minmax(0,1fr)] lg:gap-5 lg:bg-transparent lg:px-4 lg:py-6 xl:grid-cols-[208px_minmax(0,1fr)]">
        {/* Desktop Left Sidebar Navigation */}
        <aside
          data-testid="desktop-sidebar-nav"
          aria-label={t.a11y.mainNav}
          className="daybook-rail hidden lg:sticky lg:top-[80px] lg:flex lg:h-fit lg:flex-col lg:gap-2 lg:rounded-2xl lg:border lg:border-borderSubtle lg:bg-surfaceRaised lg:p-3"
        >
          {desktopLinks.filter(link=>!authTest||link.id!=="bill").map(({ id, label, icon: Icon, active }) => (
            <button
              key={id}
              type="button"
              data-testid={`desktop-nav-${id}`}
              aria-current={active ? "page" : undefined}
              onClick={() => (id === "home" ? task.resetHome() : task.navigate(id))}
              className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-base font-bold transition-colors ${
                active
                  ? "bg-primarySoft text-primary"
                  : "text-ink hover:bg-surfaceSubtle"
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </aside>

        {/* Centered Co-Founder Content Rail */}
        <main className={`mx-auto flex min-w-0 w-full flex-1 flex-col gap-4 px-4 pb-36 pt-4 lg:rounded-2xl lg:border lg:border-borderSubtle lg:bg-canvas lg:px-5 lg:pb-8 lg:pt-6 ${["home", "business", "preferences"].includes(activeView) ? "max-w-none" : "max-w-[840px]"}`}>
          <PracticeBanner
            active={session.practiceMode}
            t={t}
            onExit={() => session.setPracticeMode(false)}
          />

          {/* Missing Indic OS Voice Caption Notice (never read Telugu/Hindi with an English voice!) */}
          {!canvasActive && !moneyModalOpen && audioState.notice && (
            <div
              role="status"
              aria-live="polite"
              data-testid="tts-fallback-notice"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary bg-primarySoft px-4 py-3 text-sm font-semibold text-ink"
            >
              <span className="min-w-0 flex-1 break-words">{audioState.notice}</span>
              <button
                type="button"
                onClick={() => audioController.clearNotice()}
                className="inline-flex min-h-[48px] shrink-0 items-center rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-1.5 text-sm font-bold text-ink"
              >
                {t.closeLabel}
              </button>
            </div>
          )}

          {/* Spoken Caption Bar with Replay, Slow Replay & Stop Audio (Barge-In) */}
          {!canvasActive && !moneyModalOpen && task.state.caption && task.state.caption !== audioState.notice &&
            !(activeView === "home" && coFounderTurns.length && [coFounderTurns[coFounderTurns.length - 1]?.turn.assistant_reply, coFounderTurns[coFounderTurns.length - 1]?.turn.spoken_reply, t.home.summaryVoiceMasked].includes(task.state.caption)) && (
            <div
              role="status"
              aria-live="polite"
              data-testid="spoken-caption-bar"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderStrong bg-surfaceRaised px-4 py-3 text-sm text-ink"
            >
              <span className="min-w-0 flex-1 break-words font-medium">
                {session.hideAmounts ? t.home.summaryVoiceMasked : task.state.caption}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {audioState.isPlaying && (
                  <button
                    type="button"
                    data-testid="stop-audio-btn"
                    onClick={() => audioController.stop()}
                    className="inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl border border-danger bg-dangerSoft px-3 py-2 text-sm font-bold text-dangerInk"
                  >
                    <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.stopAudioBtn}</span>
                  </button>
                )}
                {!session.hideAmounts && (
                  <button
                    type="button"
                    data-testid="caption-slow-replay"
                    onClick={() => audioController.repeatLastSpoken(true)}
                    className="inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-sm font-bold text-primary"
                  >
                    <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.slowReplay}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {(canvasAllowed || showLocalFounderEntry) && activeView === "home" && !moneyModalOpen && (
            <button ref={canvasEntry} type="button" data-testid="open-founder-canvas"
              onClick={showLocalFounderEntry ? () => {
                if (!canvasEntry.current?.isConnected || !localFounderOriginPath()) return;
                const selected = guestHomeLanguage.current;
                if (selected && openLocalFromHome) openLocalFromHome(selected);
                else window.location.hash = localFounderHash;
              } : () => task.navigate("founder-canvas")}
              className="min-h-[48px] self-start rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold text-ink">
              {language === "te" ? "చిన్నగా బిజినెస్ ప్లాన్ చేసి చూద్దాం"
                : language === "hi" ? "छोटा कारोबार सोचकर देखें" : "Try a small business plan"}
            </button>
          )}
          {canvasActive && FounderCanvas !== null && canvasLocale !== null && (
            <Suspense fallback={<ScreenLoading language={canvasLocale} />}>
              <FounderCanvas locale={canvasLocale} hideAmounts={session.hideAmounts}
                registerCustomerGoalPrivacy={registerCustomerGoalPrivacy}
                onExit={() => { returnCanvasFocus.current = true; resetHome(); }} />
            </Suspense>
          )}

          <Suspense key={activeView === "business" || ownerPlannerProfile&&activeView==="home" ? activeView : activeView + ":" + language} fallback={<ScreenLoading language={language} />}>
          {/* MY BUSINESS (READ-FIRST OVERVIEW + OPTIONAL MANUAL EDITING) */}
          {activeView === "business" && (
            <MyBusinessView
              ownerPlannerPort={ownerPlannerPort??undefined}
              canonicalOwnerProfile={ownerPlannerProfile}
              ownerPlannerSelectedId={ownerSelectedId??legacySelectedId}
              legacyDurableCaseProfile={Boolean(legacySelectedId)||legacyRecordEntry}
              legacyRecordEntry={legacyRecordEntry}
              onOwnerPlannerSelected={()=>setOwnerSelected(null)}
              onResumePlanner={ownerPlannerPort?onOwnerResume:undefined}
              receiptScope={receiptOwner}
              initialReceipt={signedReceipt.peek}
              focusedTask={authTest?focusedTask:undefined}
              initialTab={() => signedReceipt.arrivesInLedger() ? "ledger" : authTest?taskTab(focusedTask):openRecordsTab && recordNavigation?.current === "ledger" &&
                localFounderOriginPath() && window.location.hash === recordsHash ? "ledger" : "plan"}
              onInitialTabMounted={consumeRecordsTab}
              ventureContextUnknown={ventureContextUnknown}
              ventureCreationUnknown={ventureCreationUnknown}
              ventureExpenseUnknown={ventureExpenseUnknown}
              ventureContextRoute={task.state.backStack}
              registerVentureContextPrivacy={registerCustomerGoalPrivacy}
              t={t}
              language={language}
              silentMode={session.silentMode}
              hideAmounts={session.hideAmounts}
              authToken={session.authToken}
              practiceMode={session.practiceMode}
              cashCloseOwnerAllowed={session.phase === "authenticated" &&
                Boolean(session.authToken && session.founderId) && !session.practiceMode && !session.hydrating}
              founderName={session.founderName || t.appTitle}
              domainPacks={session.domainPacks}
              activePack={activePack}
              sliceFlags={session.sliceFlags}
              onboarding={onboarding}
              capitalFirewall={session.practiceMode ? null : session.capitalFirewall}
              effectiveBusinessLimit={effectiveBusinessLimit}
              savedState={coFounderState}
              onUpdateOnboarding={setOnboarding}
              onSelectCategory={handleSelectCategory}
              onStartPractice100={startPracticeExpense}
              onOpenMoneySafety={() => {
                task.startDraft({
                  kind: "expense",
                  item: "",
                  amountInr: lastAmount,
                  note: "",
                });
                setMoneyModalOpen(true);
              }}
              onPendingSyncChange={setPendingSyncCount}
              onAskCoFounder={() => task.resetHome()}
              onCaptionUpdate={(cap) => task.setCaption(cap)}
            />
          )}

          {/* DEFAULT HOME SCREEN = FLUID AI CO-FOUNDER WORKSPACE */}
          {authTest&&!plannerPort&&activeView==="home"&&!moneyModalOpen&&session.phase==="authenticated"&&session.founderId&&authenticated&&!session.practiceMode&&
            (session.hydrating||(!consumedTask.current&&(defaultOwnerPlan||incomingTask))?<ScreenLoading language={language}/>:<AuthTestOwnerDashboard
              locale={isCanvasLanguage(language)?language:"en"} lastTask={lastOwnerTask}
              privacyHidden={session.hideAmounts} onChoose={openTestTask} registerPrivacy={registerCustomerGoalPrivacy}/>)}
          {(!authTest&&(activeView === "home" || !ownerPlannerProfile&&activeView === "business")||!!plannerPort&&activeView==="home") && !moneyModalOpen && (
            <CoFounderWorkspace
              key={ownerPlannerProfile?activeView:`${activeView}:${language}`}
              ownerPlannerLiveProfile={ownerPlannerProfile}
              ownerPlannerPort={ownerPlannerPort??undefined}
              ownerPlannerInitialCase={ownerInitialCase}
              ownerPlannerInitialSource={ownerSeed.source}
              onOpenOwnerPlannerSaved={ownerPlannerPort?onOwnerSaved:undefined}
              onOpenLinkedBusiness={ordinaryLegacyOwner?onOpenLegacyLinkedBusiness:undefined}
              plannerLocalApi={plannerPort??undefined}
              onOpenPlannerSaved={plannerPort&&plannerHandoff?(id)=>{if(plannerAuthority.current===plannerScope&&plannerPort.isCurrent()&&session.founderId){plannerHandoff.complete({owner:session.founderId,generation:session.generation,id});openTestTask("plan")}}:undefined}
              compactVoiceOnly={activeView === "business"}
              registerLocalContextPrivacy={registerCustomerGoalPrivacy}
              onAnswerReady={() => { if (activeView === "business") task.resetHome(); }}
              voiceAllowed={import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true" && import.meta.env.VITE_RENDER_AUTH_TEST!=="true" && (!authenticated || session.consents.some((c) => c.purpose === "voice_transcription" && c.status === "granted")) && !session.consents.some((c) => c.purpose === "voice_transcription" && c.status !== "granted")}
              t={t}
              language={language}
              silentMode={session.silentMode}
              slowVoice={session.slowVoice}
              hideAmounts={session.hideAmounts}
              authToken={session.authToken}
              practiceMode={session.practiceMode}
              authenticated={authenticated}
              businessCategory={onboarding.businessCategory}
              offeringName={onboarding.offeringName}
              entryMode={onboarding.entryMode}
              dailyHours={onboarding.reportedDailyHours??null}
              capitalFirewall={session.practiceMode ? null : session.capitalFirewall}
              fallbackBusinessLimitInr={onboarding.businessLimitInr}
              fallbackTotalSavingsInr={onboarding.totalSavingsInr}
              fallbackHouseholdReserveInr={onboarding.householdReserveInr}
              savedState={coFounderState}
              turns={coFounderTurns}
              onTurnsChange={setCoFounderTurns}
              onResolvedContext={(res) => setCoFounderState((prev) => mergeCoFounderTurnContext(prev, res))}
              onBusinessApproved={(plan, source) => {
                setCoFounderState((prev) => approveVenture(prev, plan, source, session.practiceMode));
                setOnboarding((prev) => ({
                  ...prev,
                  businessCategory: plan.businessCategory,
                  offeringName: plan.offeringName,
                  unitLabel: plan.unitLabel,
                  totalSavingsInr: plan.totalSavingsInr,
                  householdReserveInr: plan.householdReserveInr,
                  businessLimitInr: plan.businessLimitInr,
                  confirmed: true,
                }));
                if (authenticated && !session.practiceMode) {
                  void session.refreshAccount();
                }
              }}
              onProfitApproved={(chk, source, venture) => {
                setCoFounderState((prev) => approvePricing(prev, chk, source, venture, session.practiceMode));
              }}
              onMoneyApproved={(entry, venture) => {
                setCoFounderState((prev) => approveLedgerRow(prev, entry, venture, session.practiceMode));
                if (entry.persistedRemotely && authenticated) {
                  void session.refreshCapitalFirewall();
                }
              }}
              onSchemesChecked={(schemes) => {
                setCoFounderState((prev) => ({ ...prev, checkedSchemes: schemes }));
              }}
              onOpenAuth={() => task.navigate("auth")}
              onOpenBillScanner={() => task.navigate("bill")}
              onOpenMyBusiness={() => task.navigate("business")}
              onOpenReceipt={signedReceipt.open}
              onOpenOwnerRecords={signedReceipt.openCurrentRecords}
              returningOwnerReady={!!currentPlanScope}
              onCaptionUpdate={(cap) => task.setCaption(cap)}
            />
          )}

          {/* AUTH SCREEN */}
          {activeView === "auth" && import.meta.env.VITE_RENDER_READ_ONLY_STAGING !== "true" && (
            <AuthScreen
              t={t}
              language={language}
              showDemoBar={isDevDemoAllowed}
              onAuthenticated={(res) => {
                session.setSessionFromAuth(res);
                task.resetHome();
              }}
              onBack={() => task.resetHome()}
            />
          )}

          {/* MORE / SETTINGS SCREEN (consolidated Display, Voice Speed, Practice, Privacy, PIN) */}
          {activeView === "preferences" && (
            <PreferencesScreen
              t={t}
              language={language}
              authToken={session.authToken}
              hasPin={session.hasPin}
              hideAmounts={session.hideAmounts}
              locked={locked}
              theme={session.theme}
              silentMode={session.silentMode}
              slowVoice={session.slowVoice}
              inactivityTimeoutSec={session.inactivityTimeoutSec}
              practiceMode={session.practiceMode}
              pendingSyncCount={pendingSyncCount}
              consents={session.consents}
              onSetTheme={session.setTheme}
              onToggleSilentMode={session.toggleSilentMode}
              onSetSlowVoice={session.setSlowVoice}
              onToggleHideAmounts={session.toggleHideAmounts}
              onToggleLock={() => session.lockNow()}
              onLogoutPurged={async () => {
                if (!session.practiceMode && session.founderId &&
                    await getPendingOperationCount(session.founderId).catch(() => 0) > 0) {
                  if (!alive.current) return;
                  const warning = language === "te" ? "ఈ ఫోన్‌లో ఇంకా పంపని నమోదులు ఉన్నాయి. బయటకు వెళ్తే అవి తొలగిపోతాయి. ముందుగా సింక్ చేయడానికి రద్దు నొక్కండి. అయినా బయటకు వెళ్తారా?" : language === "hi" ? "इस फ़ोन पर कुछ एंट्री अभी भेजी नहीं गई हैं। बाहर निकलने पर वे मिट जाएँगी। पहले सिंक करने के लिए रद्द करें। फिर भी बाहर निकलें?" : "Some entries on this phone have not synced. Signing out will erase them. Cancel to sync first. Sign out anyway?";
                  if (!window.confirm(warning)) return;
                }
                if (!alive.current) return;
                await session.logoutAndPurge();
                setPendingSyncCount(0);
                task.resetHome();
              }}
              onTogglePracticeMode={session.togglePracticeMode}
              onPinUpdated={() => session.setHasPin(true)}
              onTimeoutUpdated={(sec) => session.setInactivityTimeoutSec(sec)}
              onRefreshConsents={session.refreshConsents}
              onOpenAuth={() => task.navigate("auth")}
              onBack={() => task.resetHome()}
            />
          )}

          {/* INNER FLOWS */}
          {activeView !== "home" &&
            activeView !== "business" &&
            activeView !== "auth" &&
            activeView !== "preferences" && (
            <div className="space-y-4">
              <button
                type="button"
                data-testid="back-home-btn"
                onClick={() => task.resetHome()}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border border-borderStrong bg-surfaceRaised px-4 py-2.5 text-base font-bold text-ink transition-colors hover:border-primary"
              >
                <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.backHome}</span>
              </button>

              {activeView === "f01" && (
                <F01UnderstandShell
                  t={t}
                  language={language}
                  silentMode={session.silentMode}
                  hideAmounts={session.hideAmounts}
                  authToken={session.practiceMode ? null : session.authToken}
                  domainPacks={session.domainPacks}
                  activePack={activePack}
                  onboarding={onboarding}
                  onUpdateOnboarding={setOnboarding}
                  onSelectCategory={handleSelectCategory}
                  onStartPractice100={startPracticeExpense}
                  onCaptionUpdate={(cap) => task.setCaption(cap)}
                />
              )}
              {activeView === "f02" && session.hideAmounts && <p className="daybook-private-note">{t.home.summaryVoiceMasked}</p>}
              {activeView === "f02" && !session.hideAmounts && (
                <F02StartShell
                  t={t}
                  language={language}
                  silentMode={session.silentMode}
                  authToken={session.practiceMode ? null : session.authToken}
                  domainPack={activePack}
                  businessLimitInr={effectiveBusinessLimit}
                  dailyHours={onboarding.dailyHours}
                  onCaptionUpdate={(cap) => task.setCaption(cap)}
                />
              )}
              {activeView === "f03" && session.hideAmounts && <p className="daybook-private-note">{t.home.summaryVoiceMasked}</p>}
              {activeView === "f03" && !session.hideAmounts && (
                <F03MoneyShell
                  t={t}
                  language={language}
                  silentMode={session.silentMode}
                  hideAmounts={session.hideAmounts}
                  authToken={session.practiceMode ? null : session.authToken}
                  domainPack={activePack}
                  sliceFlags={session.sliceFlags}
                  businessLimitInr={effectiveBusinessLimit}
                  dailyHours={onboarding.dailyHours}
                  onCaptionUpdate={(cap) => task.setCaption(cap)}
                />
              )}
              {activeView === "f04" && session.hideAmounts && <p className="daybook-private-note">{t.home.summaryVoiceMasked}</p>}
              {activeView === "f04" && !session.hideAmounts && (
                <F04OperateShell
                  t={t}
                  language={language}
                  silentMode={session.silentMode}
                  hideAmounts={session.hideAmounts}
                  authToken={session.practiceMode ? null : session.authToken}
                  founderName={session.founderName || t.appTitle}
                  domainPack={activePack}
                  sliceFlags={session.sliceFlags}
                  onPendingSyncChange={setPendingSyncCount}
                  onOpenEntryModal={() => setMoneyModalOpen(true)}
                  onCaptionUpdate={(cap) => task.setCaption(cap)}
                />
              )}
              {activeView === "bill" && (
                <ReadBillView
                  onPreparePaidExpense={!moneyModalOpen && !voice.state.open && !session.hideAmounts &&
                    !session.hydrating && session.phase === "authenticated" && !session.practiceMode &&
                    queueSeenForBill === billQueueScope && pendingSyncCount === 0 && task.beginBillExpenseIfEmpty ? (paidPaise) => {
                      if (!alive.current || document.visibilityState !== "visible") return;
                      const id = task.beginBillExpenseIfEmpty?.(paidPaise);
                      if (id) setBillDraftTicket({ id, scope: billQueueScope });
                    } : undefined}
                  t={t}
                  language={language}
                  silentMode={session.silentMode}
                  hideAmounts={session.hideAmounts}
                  authToken={session.practiceMode ? null : session.authToken}
                  domainPack={activePack}
                  onCaptionUpdate={(cap) => task.setCaption(cap)}
                />
              )}
              {(activeView === "f05" || activeView === "connect") && (
                <F05SupportShell
                  t={t}
                  language={language}
                  silentMode={session.silentMode}
                  hideAmounts={session.hideAmounts}
                  authToken={session.practiceMode ? null : session.authToken}
                  founderName={session.founderName || t.appTitle}
                  domainPack={activePack}
                  sliceFlags={session.sliceFlags}
                  initialSection={activeView === "connect" ? "connect" : "support"}
                  onboarding={onboarding}
                  businessLimitInr={effectiveBusinessLimit}
                  onCaptionUpdate={(cap) => task.setCaption(cap)}
                />
              )}
            </div>
          )}

          </Suspense>

          {/* Owner-scoped Offline Queue & Last Verified Receipt */}
          {!canvasActive && session.founderId && (
            <SyncStatus
              registerOfflineProofPrivacy={registerCustomerGoalPrivacy}
              t={t}
              language={language}
              ownerId={session.founderId}
              authToken={session.authToken}
              hideAmounts={session.hideAmounts}
              onPendingCountChange={setPendingSyncCount}
              onFirewallRefresh={() => void session.refreshCapitalFirewall()}
              onReopenOperation={(op: {
                actionType: EntryKind;
                item: string;
                amountInr: string;
                note: string;
              }) => {
                setLastAmount(op.amountInr || "0");
                task.startDraft({
                  kind: op.actionType,
                  item: op.item,
                  amountInr: op.amountInr,
                  note: op.note,
                });
                setMoneyModalOpen(true);
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Sticky Bottom Navigation Bar — 3 Clean Destinations (Settings lives in Header) */}
      <nav
        aria-label={t.a11y.mainNav}
        data-testid="bottom-nav"
        className={`daybook-dock border-t border-borderStrong bg-surfaceRaised px-2 pb-2 pt-1.5 lg:hidden ${canvasActive ? "static" : "fixed bottom-0 left-0 right-0 z-30"}`}
      >
        <div className={"mx-auto grid max-w-[520px] items-stretch gap-1.5 "+(authTest?"grid-cols-2":"grid-cols-3")}>
          <button
            type="button"
            data-testid="nav-cofounder"
            aria-current={activeNavTab === "home" ? "page" : undefined}
            onClick={() => task.resetHome()}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-sm font-bold transition-colors ${
              activeNavTab === "home" ? "bg-primarySoft text-primary" : "text-inkMuted"
            }`}
          >
            <ListChecks className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span className="max-w-full whitespace-normal text-center leading-tight [overflow-wrap:anywhere]">{authTest?authTestTaskCopy(isCanvasLanguage(language)?language:"en").home:t.navCoFounder}</span>
          </button>

          <button
            type="button"
            data-testid="nav-business"
            aria-current={activeNavTab === "business" ? "page" : undefined}
            onClick={() => task.navigate("business")}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-sm font-bold transition-colors ${
              activeNavTab === "business" ? "bg-primarySoft text-primary" : "text-inkMuted"
            }`}
          >
            <BriefcaseBusiness className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span className="max-w-full whitespace-normal text-center leading-tight [overflow-wrap:anywhere]">{authTest?authTestTaskCopy(isCanvasLanguage(language)?language:"en").business:t.navMyBusiness}</span>
          </button>

          {!authTest&&<button
            type="button"
            data-testid="nav-bill"
            aria-current={activeNavTab === "bill" ? "page" : undefined}
            onClick={() => task.navigate("bill")}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-sm font-bold transition-colors ${
              activeNavTab === "bill" ? "bg-primarySoft text-primary" : "text-inkMuted"
            }`}
          >
            <ReceiptText className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span className="max-w-full whitespace-normal text-center leading-tight [overflow-wrap:anywhere]">{t.navReadBill}</span>
          </button>}
        </div>
      </nav>

      {/* The compiler dock is an Entry Sheet tool, never a business assistant. */}
      {moneyModalOpen && <VoiceDock
        modalOpen={moneyModalOpen}
        onUseKeypad={() => {
          if (!task.state.draft) {
            task.startDraft({
              kind: "expense",
              item: "",
              amountInr: lastAmount,
              note: "",
            });
          }
          setMoneyModalOpen(true);
        }}
      />}

      {/* Big-Button Native-Script Language Picker Bottom Sheet */}
      <LanguageSheet
        open={languageSheetOpen}
        onOpenChange={setLanguageSheetOpen}
        activeLanguage={language}
        t={t}
        showBetaLanguages={showBetaLanguages}
        onSelectLanguage={(lang) => session.selectLanguage(lang)}
      />

      {/* Single Unified Money Safety Confirmation Modal */}
      <MoneySafetyModal
        registerOfflineProofPrivacy={registerCustomerGoalPrivacy}
        open={moneyModalOpen}
        onOpenChange={(open) => { if (!open && voice.state.open) voice.closeDock(); setMoneyModalOpen(open); }}
        initialAmount={lastAmount}
        voiceDockOpen={voice.state.open}
        onOpenVoice={!session.hideAmounts && !task.state.receipt ? voice.openDock : undefined}
        voiceConsentAllowed={(!authenticated || session.consents.some((c) => c.purpose === "voice_transcription" && c.status === "granted")) && !session.consents.some((c) => c.purpose === "voice_transcription" && c.status !== "granted")}
        t={t}
        onOpenAuth={() => task.navigate("auth")}
        onConfirm={(val) => {
          setLastAmount(val);
        }}
      />
    </div>
  );
}

type Hydrated = { owner: string; generation: number; data: FounderOnboardingState };

function AppWithVoice({ initialPath, hydrated, practiceRequest, ventureContextUnknown, ventureCreationUnknown, ventureExpenseUnknown }: {
  initialPath?: string;
  hydrated: FounderOnboardingState | null;
  practiceRequest: React.MutableRefObject<string | null>;
  ventureContextUnknown: { current: boolean };
  ventureCreationUnknown: { current: VentureCreationProof | null };
  ventureExpenseUnknown: { current: VentureExpenseRecoveryProof | null };
}) {
  const [onboarding, setOnboarding] = useState<FounderOnboardingState>(() => hydrated ?? DEFAULT_ONBOARDING);
  useEffect(() => { if (hydrated) setOnboarding(hydrated); }, [hydrated]);
  const session = useSession();
  const task = useTask();
  const [moneyModalOpen, updateMoneyModalOpen] = useState(false);
  const language = session.effectiveLanguage;
  const canvasLocale = FounderCanvas !== null && (language === "te" || language === "hi" || language === "en")
    ? language
    : null;
  const canvasActive = canvasLocale !== null && task.state.view === "founder-canvas";
  const canvasActiveRef = useRef(canvasActive);
  const entrySheetOpen = moneyModalOpen && !canvasActive;
  useLayoutEffect(() => {
    canvasActiveRef.current = canvasActive;
    if (canvasActive) updateMoneyModalOpen(false);
  }, [canvasActive]);
  const setMoneyModalOpen = useCallback((open: boolean) => {
    if (!open || !canvasActiveRef.current) updateMoneyModalOpen(open);
  }, []);
  const [lastAmount, setLastAmount] = useState("");
  const practiceOwner = JSON.stringify([session.generation, session.founderId]);
  const openPracticeDraft = useCallback(() => {
    if (canvasActiveRef.current) return;
    setLastAmount("100");
    task.startDraft({ kind: "expense", item: "", amountInr: "100", note: "" });
    setMoneyModalOpen(true);
  }, [setMoneyModalOpen, task.startDraft]);
  const startPracticeExpense = () => {
    if (canvasActiveRef.current) return;
    if (session.practiceMode) { openPracticeDraft(); return; }
    practiceRequest.current = practiceOwner;
    session.setPracticeMode(true);
  };
  useEffect(() => {
    if (session.phase !== "locked" && session.practiceMode && practiceRequest.current === practiceOwner) {
      practiceRequest.current = null;
      openPracticeDraft();
    }
  }, [session.phase, session.practiceMode, practiceOwner, practiceRequest, openPracticeDraft]);

  const activePack =
    session.domainPacks.find((p) => p.business_category === onboarding.businessCategory) ??
    session.domainPacks[0] ??
    FALLBACK_DOMAIN_PACKS[0]!;

  return (
    <VoiceProvider
      activeBusinessCategory={activePack.business_category}
      onOpenEntryModal={() => setMoneyModalOpen(true)}
      onStartPractice={startPracticeExpense}
      entrySheetOpen={entrySheetOpen}
    >
      <AppShell
        initialPath={initialPath}
        onboarding={onboarding}
        setOnboarding={setOnboarding}
        moneyModalOpen={entrySheetOpen}
        setMoneyModalOpen={setMoneyModalOpen}
        canvasLocale={canvasLocale}
        canvasActive={canvasActive}
        lastAmount={lastAmount}
        setLastAmount={setLastAmount}
        activePack={activePack}
        startPracticeExpense={startPracticeExpense}
        ventureContextUnknown={ventureContextUnknown}
        ventureCreationUnknown={ventureCreationUnknown}
        ventureExpenseUnknown={ventureExpenseUnknown}
      />
    </VoiceProvider>
  );
}

function OwnerSignIn({ onExit, initialAuthMode }: { onExit: () => void; initialAuthMode?:"login"|"register" }) {
  const session = useSession();
  const active = useRef(false);
  useLayoutEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const language = session.effectiveLanguage;
  return <main className="mx-auto max-w-lg min-w-0 p-4" lang={language}>
    <AuthScreen t={getTranslations(language)} language={language} showDemoBar={false} initialMode={initialAuthMode}
      onAuthenticated={res => { if (active.current) session.setSessionFromAuth(res); }}
      onBack={() => { active.current = false; onExit(); }} />
  </main>;
}
function OwnerBoundary({ initialPath, hydrated, clearHydrated, onOwnerExit, initialAuthMode }: {
  initialPath?: string; hydrated: Hydrated | null; clearHydrated: () => void; onOwnerExit?: () => void; initialAuthMode?:"login"|"register";
}) {
  const session = useSession();
  const practiceRequest = useRef<string | null>(null);
  // The TaskProvider is deliberately remounted for practice. That is not a
  // new authenticated session and must never clear an uncertain command.
  const ventureOwnerSession = useRef({ owner: session.founderId, generation: session.generation, latch: { current: false }, creation: { current: null as VentureCreationProof | null }, expense: { current: null as VentureExpenseRecoveryProof | null } });
  if (ventureOwnerSession.current.owner !== session.founderId ||
      ventureOwnerSession.current.generation !== session.generation) {
    ventureOwnerSession.current = { owner: session.founderId, generation: session.generation, latch: { current: false }, creation: { current: null }, expense: { current: null } };
  }
  const handoff = useContext(AuthTestPlanContext);
  const pending = handoff?.pending??null;
  const handoffLease = useRef<{id:string;owner:string;generation:number}|null>(null);
  const handoffCurrent=useRef(false);
  const testIdentity=session.founderId==="a1000000-0000-4000-8000-000000000001"||session.founderId==="a1000000-0000-4000-8000-000000000002";
  const handoffScope=!!(pending&&AuthTestPlanReview&&testIdentity&&session.phase==="authenticated"&&session.authToken===COOKIE_SESSION_SENTINEL&&session.founderId&&!session.practiceMode&&!session.hideAmounts&&session.effectiveLanguage===pending.locale);
  if(handoffScope&&pending&&session.founderId&&!handoffLease.current)handoffLease.current={id:pending.id,owner:session.founderId,generation:session.generation};
  const handoffBound=handoffScope&&handoffLease.current?.id===pending?.id&&handoffLease.current?.owner===session.founderId&&handoffLease.current?.generation===session.generation;
  handoffCurrent.current=!!handoffBound&&!session.hydrating;
  useLayoutEffect(()=>{
    // Once any owner has taken this draft, another identity, lock, hidden
    // mode, logout or language/generation change retires it, never rebinds.
    if(pending&&((handoffLease.current&&!handoffBound)||(session.phase==="authenticated"&&session.founderId&&!handoffScope)))handoff?.retire();
    const selected=handoff?.selected;
    if(selected&&(selected.owner!==session.founderId||selected.generation!==session.generation||session.phase!=="authenticated"||session.hideAmounts||session.practiceMode))handoff?.consumeSelected();
  },[pending,handoffBound,handoff,session.phase,session.founderId,handoffScope,session.generation,session.hideAmounts,session.practiceMode]);
  const recordNavigation = useContext(LocalFounderRecordsNavigation);
  const recordAccountBoundary = useRef({ generation: session.generation, token: session.authToken });
  const recordAccountCurrent = recordAccountBoundary.current.generation === session.generation &&
    recordAccountBoundary.current.token === session.authToken;
  const locked = session.phase === "locked";
  const owned = useRef(false);
  if (session.authToken || session.founderId || locked) owned.current = true;
  const ownerEnded = !!onOwnerExit && owned.current && session.phase === "guest" && !session.authToken;
  useEffect(() => { if (ownerEnded) onOwnerExit?.(); }, [ownerEnded, onOwnerExit]);
  useLayoutEffect(() => {
    if (recordNavigation && (locked || session.practiceMode || !recordAccountCurrent)) recordNavigation.current = null;
    if (locked) practiceRequest.current = null;
    if (hydrated && (locked || hydrated.owner !== session.founderId || hydrated.generation !== session.generation)) clearHydrated();
  }, [locked, hydrated, session.founderId, session.generation, clearHydrated, recordNavigation, session.practiceMode, recordAccountCurrent]);
  // No task, recorder, diagnostics, private cached plan or draft hydration before unlock.
  if (locked) return <PinLockGate
    t={getTranslations(session.effectiveLanguage)} language={session.effectiveLanguage}
    authToken={session.authToken} hasPin={session.hasPin}
    onUnlock={session.unlockSession} onLogoutPurged={session.logoutAndPurge} />;
  // A stored bearer is not an identified owner. Do not load guest records into an authenticated session.
  if (session.authToken && !session.founderId) {
    const lang = session.effectiveLanguage;
    const copy = lang === "te" ? ["మీ ఖాతాను తనిఖీ చేస్తున్నాం.", "ఖాతాను తెరవలేకపోయాం. ఇంటర్నెట్ చూసి మళ్లీ ప్రయత్నించండి.", "మళ్లీ ప్రయత్నించండి", "బయటకు వెళ్లండి"] : lang === "hi" ? ["आपका खाता जाँच रहे हैं।", "खाता नहीं खुला। इंटरनेट जाँचकर फिर कोशिश करें।", "फिर कोशिश करें", "बाहर निकलें"] : ["Checking your account.", "Your account could not be opened. Check your connection and try again.", "Try again", "Sign out"];
    return <main className="mx-auto max-w-md space-y-4 px-4 py-10" lang={lang}>
      <p role="status">{session.hydrating ? copy[0] : copy[1]}</p>
      {!session.hydrating && <button className="min-h-[48px] min-w-[48px] rounded-xl border px-4" onClick={() => void session.refreshAccount()}>{copy[2]}</button>}
      <button className="min-h-[48px] min-w-[48px] rounded-xl px-4" onClick={() => void session.logoutAndPurge()}>{copy[3]}</button>
    </main>;
  }
  if (onOwnerExit && !session.authToken) {
    if (ownerEnded) return null;
    return <OwnerSignIn onExit={onOwnerExit} initialAuthMode={initialAuthMode} />;
  }
  if(PrivateLivePlanner){
    return <Suspense fallback={<ScreenLoading language={session.effectiveLanguage}/>}><PrivateLivePlanner onExit={onOwnerExit}/></Suspense>;
  }
  if(pending&&handoffBound&&AuthTestPlanReview&&session.founderId&&session.authToken&&handoff){
    if(session.hydrating)return <ScreenLoading language={session.effectiveLanguage}/>;
    return <Suspense fallback={<ScreenLoading language={session.effectiveLanguage}/>}><AuthTestPlanReview
      key={pending.id+":"+session.generation} envelope={pending} owner={session.founderId} generation={session.generation}
      token={session.authToken} isCurrent={()=>handoffCurrent.current}
      onRetire={handoff.retire} onComplete={record=>{if(handoffCurrent.current&&record.owner===session.founderId&&record.generation===session.generation)handoff.complete(record)}}
      onLogout={()=>{handoff.retire();void session.logoutAndPurge()}}
      onMismatch={()=>{handoffCurrent.current=false;handoff.retire();
        // Deliberately do not call server logout on the replacement cookie.
        void session.retireMismatchedOwner?.();onOwnerExit?.();
      }} /></Suspense>;
  }
  const scope = JSON.stringify([session.founderId, session.generation, session.practiceMode]);
  const profile = !locked && !session.practiceMode && hydrated?.owner === session.founderId &&
    hydrated?.generation === session.generation ? hydrated.data : null;
  return (
    <LocalFounderRecordsNavigation.Provider value={recordAccountCurrent && !session.practiceMode ? recordNavigation : null}>
      <TaskProvider key={scope}>
        <VoiceFieldProvider>
          <AppWithVoice initialPath={initialPath} hydrated={profile} practiceRequest={practiceRequest}
            ventureContextUnknown={ventureOwnerSession.current.latch} ventureCreationUnknown={ventureOwnerSession.current.creation} ventureExpenseUnknown={ventureOwnerSession.current.expense} />
        </VoiceFieldProvider>
      </TaskProvider>
    </LocalFounderRecordsNavigation.Provider>
  );
}

export function App(props: AppProps = {}) {
  return FounderLocalJourney === null ? <AccountApp {...props} /> : <LocalFounderSwitch {...props} />;
}

// Explicit local-only entry. Nothing from SessionProvider, AccountApp, the
// legacy Canvas, or VoiceProvider mounts until this standalone practice exits.
function LocalFounderSwitch(props: AppProps) {
  type Visit = Readonly<{ key: number; lane: LocalFounderLane; homeLocale?: CanvasLanguage }>;
  const nextVisit = useRef(0);
  const recordNavigation = useRef<"ledger" | null>(null);
  const [visit, setVisit] = useState<Visit | null>(() => {
    const lane = localFounderLane();
    return lane ? { key: 0, lane } : null;
  });
  const activeVisit = useRef(visit);
  const publishVisit = useCallback((next: Visit | null) => {
    // Navigation and Exit retire callbacks before React commits a new render.
    activeVisit.current = next;
    setVisit(next);
  }, []);
  useLayoutEffect(() => {
    const detect = (event: Event) => {
      // History movement cannot reuse the deliberate handoff seed.
      recordNavigation.current = null;
      const lane = localFounderLane();
      if (!lane) {
        if (activeVisit.current) publishVisit(null);
      } else if (event.type === "popstate" || activeVisit.current?.lane !== lane) {
        // Distinct history entries can share the same canonical hash.
        // A no-op hash notification alone does not create a new visit.
        publishVisit({ key: ++nextVisit.current, lane });
      }
    };
    window.addEventListener("hashchange", detect);
    window.addEventListener("popstate", detect);
    return () => {
      window.removeEventListener("hashchange", detect);
      window.removeEventListener("popstate", detect);
    };
  }, [publishVisit]);

  const openFromHome = useCallback((locale: CanvasLanguage) => {
    if (!isCanvasLanguage(locale) || !localFounderOriginPath() || localFounderLane() || activeVisit.current) return;
    // Install this visit atomically with the deliberate Home navigation. A
    // history entry contains no locale. Back/forward or an edited hash enters
    // through detect above and cannot reuse this Home-only seed.
    recordNavigation.current = null;
    window.history.pushState(null, "", localFounderHash);
    publishVisit({ key: ++nextVisit.current, lane: "direct", homeLocale: locale });
  }, [publishVisit]);

  // This explicit URL is the only branch with a private chooser/return. The
  // old Home button and old direct practice URL keep their existing exits.
  const privateVisitIsCurrent = useCallback(() => !!visit && activeVisit.current === visit && localFounderLane() === "private", [visit]);
  if (visit?.lane === "private" && PrivateFounderEntry !== null && FounderLocalJourney !== null) {
    return <Suspense fallback={<ScreenLoading language={isCanvasLanguage(props.initialLanguage) ? props.initialLanguage : "te"} />}><PrivateFounderEntry key={visit.key} Journey={FounderLocalJourney}
      isCurrent={privateVisitIsCurrent} /></Suspense>;
  }
  if (visit?.lane === "direct" && FounderLocalJourney !== null) {
    const selected = visit.homeLocale ?? props.initialLanguage;
    const initialLocale = isCanvasLanguage(selected) ? selected : undefined;
    return <Suspense fallback={<ScreenLoading language={initialLocale} />}><FounderLocalJourney key={visit.key} initialLocale={initialLocale}
      onExit={() => {
        if (activeVisit.current !== visit || localFounderLane() !== "direct") return;
        recordNavigation.current = null;
        publishVisit(null);
        window.location.hash = "";
      }}
      onOpenRecords={() => {
        if (activeVisit.current !== visit || localFounderLane() !== "direct") return;
        // Publish the exact canonical route before AccountApp/TaskProvider
        // mounts. Do not put the seed (or any practice data) in history.
        window.history.replaceState(null, "", recordsHash);
        recordNavigation.current = "ledger";
        publishVisit(null);
      }} /></Suspense>;
  }
  return <LocalFounderHomeEntry.Provider value={openFromHome}>
    <LocalFounderRecordsNavigation.Provider value={recordNavigation}><AccountApp {...props} /></LocalFounderRecordsNavigation.Provider>
  </LocalFounderHomeEntry.Provider>;
}

function AccountApp({ initialSliceFlags, initialPath, initialLanguage, onOwnerExit, initialAuthMode }: AppProps & { onOwnerExit?: () => void; initialAuthMode?:"login"|"register" }) {
  const [hydrated, setHydrated] = useState<Hydrated | null>(null);
  const clearHydrated = useCallback(() => setHydrated(null), []);

  const handleProfileHydrated = useCallback(
    (profile: {
      businessCategory: DomainPackConfig["business_category"];
      entryMode: "start_new" | "already_running";
      unitLabel: string;
      offeringName: string;
      dailyHours: number|null;
      skills: string[];
      equipment: string[];
      confirmed: boolean;
      firewall: CapitalFirewallStatusResponse | null;
    }, owner: string, generation: number) => {
      setHydrated({ owner, generation, data: {
        ...DEFAULT_ONBOARDING,
        businessCategory: profile.businessCategory,
        entryMode: profile.entryMode,
        unitLabel: profile.unitLabel,
        offeringName: profile.offeringName,
        // Keep the explicit evidence separately from the legacy worksheet’s numeric input.
        reportedDailyHours: profile.dailyHours, dailyHours: profile.dailyHours??0,
        skills: profile.skills,
        equipment: profile.equipment,
        confirmed: profile.confirmed,
        totalSavingsInr: profile.firewall
          ? Number(profile.firewall.total_savings_inr)
          : 0,
        householdReserveInr: profile.firewall
          ? Number(profile.firewall.household_reserve_inr)
          : 0,
        businessLimitInr: profile.firewall
          ? Number(profile.firewall.business_limit_inr)
          : 0,
      } });
    },
    [],
  );

  return (
    <SessionProvider
      initialLanguage={initialLanguage}
      requireFreshAuth={Boolean(onOwnerExit)}
      initialSliceFlags={initialSliceFlags}
      onProfileHydrated={handleProfileHydrated}
    >
      <OwnerBoundary initialPath={initialPath} hydrated={hydrated} clearHydrated={clearHydrated} onOwnerExit={onOwnerExit} initialAuthMode={initialAuthMode} />
    </SessionProvider>
  );
}

// The production bridge is the only caller of this explicit owner entry.
export function AdultOwnerEntry({ locale, onExit, initialTask, planHandoff, onPlanHandoffRetired, initialAuthMode }: { locale: CanvasLanguage; onExit: () => void; initialTask?:AuthTestTask; planHandoff?:AuthTestPlanEnvelope|null;onPlanHandoffRetired?:()=>void;initialAuthMode?:"login"|"register" }) {
  const [selected,setSelected]=useState<SelectedHandoffCase|null>(null);
  useLayoutEffect(() => {
    setClientAudienceMode("adult");
    return () => setClientAudienceMode(null);
  }, []);
  const handoffValue=import.meta.env.VITE_RENDER_AUTH_TEST==="true"?{
    pending:planHandoff??null,selected,
    retire:()=>{setSelected(null);onPlanHandoffRetired?.()},
    complete:(record:SelectedHandoffCase)=>{setSelected(record);onPlanHandoffRetired?.()},
    consumeSelected:()=>setSelected(null)
  }:null;
  return <AuthTestPlanContext.Provider value={handoffValue}><AuthTestTaskContext.Provider value={initialTask??null}><ExplicitLegacyRecordsEntry.Provider value={initialAuthMode==="login"}><AccountApp initialLanguage={locale} onOwnerExit={onExit} initialAuthMode={initialAuthMode} /></ExplicitLegacyRecordsEntry.Provider></AuthTestTaskContext.Provider></AuthTestPlanContext.Provider>;
}
