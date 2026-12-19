import {
  ArrowLeft,
  BriefcaseBusiness,
  ChevronDown,
  Eye,
  EyeOff,
  ReceiptText,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import type { CapitalFirewallStatusResponse, DomainPackConfig } from "./api/client";
import {
  loadCoFounderState,
  saveCoFounderState,
  mergeCoFounderTurnContext,
  type CoFounderSavedState,
} from "./app/coFounderStore";
import { SessionProvider, useSession, type ThemeMode } from "./app/SessionProvider";
import { TaskProvider, useTask } from "./app/TaskProvider";
import type { EntryKind } from "./app/taskReducer";
import { BrandMark } from "./components/BrandMark";
import { LanguageSheet } from "./components/LanguageSheet";
import { MoneySafetyModal } from "./components/MoneySafetyModal";
import { PracticeBanner } from "./components/PracticeBanner";
import { PinLockGate } from "./components/PrivacyLock";
import { SyncStatus } from "./components/SyncStatus";
import { F01UnderstandShell, type FounderOnboardingState } from "./features/f01_understand";
import { F02StartShell } from "./features/f02_start";
import { F03MoneyShell } from "./features/f03_money";
import { F04OperateShell } from "./features/f04_operate";
import { ReadBillView } from "./features/f05_bill/ReadBillView";
import { F05SupportShell } from "./features/f05_support";
import { QaInspectorShell } from "./features/qa_inspector";
import { getTranslations, LANGUAGE_META, type Language } from "./i18n";
import { FALLBACK_DOMAIN_PACKS } from "./i18n/domainPacksFallback";
import { flushPendingOperations, getPendingOperationCount } from "./offline/syncWorker";
import { AuthScreen } from "./screens/AuthScreen";
import { CoFounderWorkspace, type CoFounderTurnEntry } from "./screens/CoFounderWorkspace";
import { LanguageStart } from "./screens/LanguageStart";
import { MyBusinessView } from "./screens/MyBusinessView";
import { PreferencesScreen } from "./screens/PreferencesScreen";
import { audioController, useAudioState } from "./voice/audioController";
import { VoiceDock } from "./voice/VoiceDock";
import { VoiceFieldProvider } from "./voice/VoiceFieldContext";
import { VoiceProvider, useVoice } from "./voice/VoiceProvider";

export type { ThemeMode };

interface AppProps {
  initialSliceFlags?: Record<string, boolean>;
  initialPath?: string;
  initialLanguage?: Language | null;
}

const DEFAULT_ONBOARDING: FounderOnboardingState = {
  businessCategory: "food",
  entryMode: "start_new",
  offeringName: "Homestyle Tiffin Box",
  unitLabel: "meal",
  skills: ["tiffins"],
  dailyHours: 4,
  equipment: ["gas_stove", "tiffin_boxes"],
  totalSavingsInr: 10000,
  householdReserveInr: 6000,
  businessLimitInr: 4000,
  confirmed: false,
};

function AppShell({
  initialPath,
  onboarding,
  setOnboarding,
  moneyModalOpen,
  setMoneyModalOpen,
  lastAmount,
  setLastAmount,
  activePack,
}: {
  initialPath?: string;
  onboarding: FounderOnboardingState;
  setOnboarding: React.Dispatch<React.SetStateAction<FounderOnboardingState>>;
  moneyModalOpen: boolean;
  setMoneyModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  lastAmount: string;
  setLastAmount: React.Dispatch<React.SetStateAction<string>>;
  activePack: DomainPackConfig;
}) {
  const session = useSession();
  const task = useTask();
  const voice = useVoice();
  const audioState = useAudioState();

  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const storageOwner = session.practiceMode
    ? `@practice:${session.founderId || "guest"}`
    : session.founderId;
  const [scopedCoFounder, setScopedCoFounder] = useState<{
    owner: string | null;
    state: CoFounderSavedState;
  }>(() => ({ owner: storageOwner, state: loadCoFounderState(storageOwner) }));

  useEffect(() => {
    setScopedCoFounder((prev) =>
      prev.owner === storageOwner
        ? prev
        : { owner: storageOwner, state: loadCoFounderState(storageOwner) },
    );
  }, [storageOwner]);

  const coFounderState =
    scopedCoFounder.owner === storageOwner
      ? scopedCoFounder.state
      : loadCoFounderState(storageOwner);

  const setCoFounderState: React.Dispatch<React.SetStateAction<CoFounderSavedState>> =
    useCallback(
      (updater) => {
        setScopedCoFounder((prev) => {
          const base =
            prev.owner === storageOwner ? prev.state : loadCoFounderState(storageOwner);
          const next = typeof updater === "function" ? updater(base) : updater;
          saveCoFounderState(next, storageOwner);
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
    return path === "/qa";
  });

  const language = session.effectiveLanguage;
  const t = getTranslations(language);
  const locked = session.phase === "locked";
  const authenticated = Boolean(session.authToken);
  const activeLanguageMeta =
    LANGUAGE_META.find((item) => item.short === language) ?? LANGUAGE_META[0]!;
  const qaEnabled = session.bootstrap?.qa_enabled === true;

  useEffect(() => {
    if (locked) return;
    const ownerId = session.founderId ?? undefined;
    void getPendingOperationCount(ownerId)
      .then((count) => setPendingSyncCount(count))
      .catch(() => setPendingSyncCount(0));
  }, [session.founderId, locked]);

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
    const handleOnline = () => {
      void flushPendingOperations(token, ownerId)
        .then((res) => {
          setPendingSyncCount(res.remainingCount);
          if (res.syncedCount > 0) {
            void session.refreshCapitalFirewall();
          }
        })
        .catch(() => {});
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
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

  // Strictly isolated developer layout for /qa route
  if (qaOpen && qaEnabled) {
    return (
      <div className="min-h-dvh w-full bg-canvas text-ink">
        <div className="mx-auto w-full max-w-5xl px-4 py-6">
          <QaInspectorShell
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
          />
        </div>
      </div>
    );
  }

  // P0 Fix: When locked, render ONLY the full-screen PIN unlock gate (zero header/nav/modals leaked!)
  if (locked) {
    return (
      <PinLockGate
        t={t}
        language={language}
        authToken={session.authToken}
        hasPin={session.hasPin}
        onUnlock={() => session.unlockSession()}
        onLogoutPurged={async () => {
          await session.logoutAndPurge();
          setPendingSyncCount(0);
          task.resetHome();
        }}
      />
    );
  }

  const showBetaLanguages = session.sliceFlags.ENABLE_BETA_LANGUAGES === true;

  if (session.language === null && !qaOpen) {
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

  const activeView = task.state.view;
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

  const effectiveBusinessLimit = coFounderState.approvedPlan
    ? coFounderState.approvedPlan.businessLimitInr
    : session.capitalFirewall?.hydrated
      ? session.capitalFirewall.remainingLimitInr
      : onboarding.businessLimitInr;

  const isDevDemoAllowed = session.bootstrap
    ? session.bootstrap.app_env !== "production"
    : false;

  const desktopLinks = [
    {
      id: "home" as const,
      label: t.navCoFounder,
      icon: Sparkles,
      active: activeView === "home",
    },
    {
      id: "business" as const,
      label: t.navMyBusiness,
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
    <div className="min-h-dvh w-full overflow-x-hidden bg-backdrop text-ink">
      {/* Clean 56px Sticky Top Header — Monogram + Language + Hide Money + Settings */}
      <header className="sticky top-0 z-20 border-b border-borderSubtle bg-surfaceRaised">
        <div className="mx-auto flex h-14 w-full max-w-[1040px] items-center justify-between gap-2 px-4">
          <button
            type="button"
            onClick={() => task.resetHome()}
            className="flex min-h-[48px] min-w-0 items-center gap-2.5 rounded-xl text-left"
          >
            <BrandMark size="sm" />
            <span className="min-w-0 truncate text-lg font-extrabold text-ink">
              {authenticated && session.founderName ? session.founderName : t.appTitle}
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="lang-pill"
              onClick={() => setLanguageSheetOpen(true)}
              aria-haspopup="dialog"
              aria-label={t.chooseLanguage}
              className="inline-flex min-h-[48px] items-center gap-1 rounded-full border border-borderStrong bg-surfaceSubtle px-3 py-2 text-sm font-bold text-ink transition-colors hover:border-primary"
            >
              <span>{activeLanguageMeta.nativeLabel}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-inkMuted" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="header-privacy-toggle"
              onClick={session.toggleHideAmounts}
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
      <div className="mx-auto min-h-[calc(100dvh-56px)] w-full max-w-[1040px] bg-canvas lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6 lg:bg-transparent lg:px-4 lg:py-6">
        {/* Desktop Left Sidebar Navigation */}
        <aside
          data-testid="desktop-sidebar-nav"
          aria-label={t.a11y.mainNav}
          className="hidden lg:sticky lg:top-[80px] lg:flex lg:h-fit lg:flex-col lg:gap-2 lg:rounded-2xl lg:border lg:border-borderSubtle lg:bg-surfaceRaised lg:p-3"
        >
          {desktopLinks.map(({ id, label, icon: Icon, active }) => (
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
        <main className="mx-auto flex min-w-0 w-full max-w-[720px] flex-1 flex-col gap-4 px-4 pb-24 pt-4 lg:rounded-2xl lg:border lg:border-borderSubtle lg:bg-canvas lg:px-6 lg:pb-8 lg:pt-6">
          <PracticeBanner
            active={session.practiceMode}
            t={t}
            onExit={() => session.setPracticeMode(false)}
          />

          {/* Missing Indic OS Voice Caption Notice (never read Telugu/Hindi with an English voice!) */}
          {!moneyModalOpen && audioState.notice && (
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
          {!moneyModalOpen && task.state.caption && task.state.caption !== audioState.notice &&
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

          {/* DEFAULT HOME SCREEN = FLUID AI CO-FOUNDER WORKSPACE */}
          {(activeView === "home" || activeView === "business") && !moneyModalOpen && (
            <CoFounderWorkspace
              key={`${activeView}:${language}`}
              compactVoiceOnly={activeView === "business"}
              onAnswerReady={() => { if (activeView === "business") task.resetHome(); }}
              voiceAllowed={!session.consents.some((c) => c.purpose === "voice_transcription" && c.status !== "granted")}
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
              dailyHours={onboarding.dailyHours}
              capitalFirewall={session.capitalFirewall}
              fallbackBusinessLimitInr={onboarding.businessLimitInr}
              fallbackTotalSavingsInr={onboarding.totalSavingsInr}
              fallbackHouseholdReserveInr={onboarding.householdReserveInr}
              savedState={coFounderState}
              turns={coFounderTurns}
              onTurnsChange={setCoFounderTurns}
              onResolvedContext={(res) => setCoFounderState((prev) => mergeCoFounderTurnContext(prev, res))}
              onBusinessApproved={(plan) => {
                setCoFounderState((prev) => ({
                  ...prev,
                  approvedPlan: plan,
                  checkedSchemes:
                    plan.schemes.length > 0 ? plan.schemes : prev.checkedSchemes,
                }));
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
              onProfitApproved={(chk) => {
                setCoFounderState((prev) => ({
                  ...prev,
                  profitChecks: [chk, ...prev.profitChecks].slice(0, 12),
                }));
              }}
              onMoneyApproved={(entry) => {
                setCoFounderState((prev) => ({
                  ...prev,
                  entries: [entry, ...prev.entries.filter((prior) => prior.id !== entry.id)].slice(0, 25),
                }));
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
              onCaptionUpdate={(cap) => task.setCaption(cap)}
            />
          )}

          {/* MY BUSINESS (READ-FIRST OVERVIEW + OPTIONAL MANUAL EDITING) */}
          {activeView === "business" && (
            <MyBusinessView
              t={t}
              language={language}
              silentMode={session.silentMode}
              hideAmounts={session.hideAmounts}
              authToken={session.authToken}
              practiceMode={session.practiceMode}
              founderName={session.founderName || t.appTitle}
              domainPacks={session.domainPacks}
              activePack={activePack}
              sliceFlags={session.sliceFlags}
              onboarding={onboarding}
              capitalFirewall={session.capitalFirewall}
              effectiveBusinessLimit={effectiveBusinessLimit}
              savedState={coFounderState}
              onUpdateOnboarding={setOnboarding}
              onSelectCategory={handleSelectCategory}
              onStartPractice100={() => {
                session.setPracticeMode(true);
                setLastAmount("100");
                task.startDraft({
                  kind: "expense",
                  item: "",
                  amountInr: "100",
                  note: "",
                });
                setMoneyModalOpen(true);
              }}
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

          {/* AUTH SCREEN */}
          {activeView === "auth" && (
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
                  onStartPractice100={() => {
                    session.setPracticeMode(true);
                    setLastAmount("100");
                    task.startDraft({
                      kind: "expense",
                      item: "",
                      amountInr: "100",
                      note: "",
                    });
                    setMoneyModalOpen(true);
                  }}
                  onCaptionUpdate={(cap) => task.setCaption(cap)}
                />
              )}
              {activeView === "f02" && (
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
              {activeView === "f03" && (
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
              {activeView === "f04" && (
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

          {/* Owner-scoped Offline Queue & Last Verified Receipt */}
          {session.founderId && (
            <SyncStatus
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
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-borderStrong bg-surfaceRaised px-2 pb-2 pt-1.5 lg:hidden"
      >
        <div className="mx-auto grid max-w-[520px] grid-cols-3 items-stretch gap-1.5">
          <button
            type="button"
            data-testid="nav-cofounder"
            aria-current={activeNavTab === "home" ? "page" : undefined}
            onClick={() => task.resetHome()}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-sm font-bold transition-colors ${
              activeNavTab === "home" ? "bg-primarySoft text-primary" : "text-inkMuted"
            }`}
          >
            <Sparkles className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span className="truncate leading-tight">{t.navCoFounder}</span>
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
            <span className="truncate leading-tight">{t.navMyBusiness}</span>
          </button>

          <button
            type="button"
            data-testid="nav-bill"
            aria-current={activeNavTab === "bill" ? "page" : undefined}
            onClick={() => task.navigate("bill")}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-sm font-bold transition-colors ${
              activeNavTab === "bill" ? "bg-primarySoft text-primary" : "text-inkMuted"
            }`}
          >
            <ReceiptText className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span className="truncate leading-tight">{t.navReadBill}</span>
          </button>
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
        open={moneyModalOpen}
        onOpenChange={(open) => { if (!open && voice.state.open) voice.closeDock(); setMoneyModalOpen(open); }}
        initialAmount={lastAmount}
        voiceDockOpen={voice.state.open}
        t={t}
        onOpenAuth={() => task.navigate("auth")}
        onConfirm={(val) => {
          setLastAmount(val);
        }}
      />
    </div>
  );
}

function AppWithVoice({
  initialPath,
  onboarding,
  setOnboarding,
}: {
  initialPath?: string;
  onboarding: FounderOnboardingState;
  setOnboarding: React.Dispatch<React.SetStateAction<FounderOnboardingState>>;
}) {
  const session = useSession();
  const task = useTask();
  const [moneyModalOpen, setMoneyModalOpen] = useState(false);
  const [lastAmount, setLastAmount] = useState("1500");

  const activePack =
    session.domainPacks.find((p) => p.business_category === onboarding.businessCategory) ??
    session.domainPacks[0] ??
    FALLBACK_DOMAIN_PACKS[0]!;

  return (
    <VoiceProvider
      activeBusinessCategory={activePack.business_category}
      onOpenEntryModal={() => setMoneyModalOpen(true)}
      onStartPractice={() => {
        session.setPracticeMode(true);
        setLastAmount("100");
        task.startDraft({
          kind: "expense",
          item: "",
          amountInr: "100",
          note: "",
        });
        setMoneyModalOpen(true);
      }}
    >
      <AppShell
        initialPath={initialPath}
        onboarding={onboarding}
        setOnboarding={setOnboarding}
        moneyModalOpen={moneyModalOpen}
        setMoneyModalOpen={setMoneyModalOpen}
        lastAmount={lastAmount}
        setLastAmount={setLastAmount}
        activePack={activePack}
      />
    </VoiceProvider>
  );
}

export function App({ initialSliceFlags, initialPath, initialLanguage }: AppProps = {}) {
  const [onboarding, setOnboarding] = useState<FounderOnboardingState>(DEFAULT_ONBOARDING);

  const handleProfileHydrated = useCallback(
    (profile: {
      businessCategory: DomainPackConfig["business_category"];
      entryMode: "start_new" | "already_running";
      unitLabel: string;
      offeringName: string;
      dailyHours: number;
      skills: string[];
      equipment: string[];
      confirmed: boolean;
      firewall: CapitalFirewallStatusResponse | null;
    }) => {
      setOnboarding((prev) => ({
        ...prev,
        businessCategory: profile.businessCategory,
        entryMode: profile.entryMode,
        unitLabel: profile.unitLabel,
        offeringName: profile.offeringName,
        dailyHours: profile.dailyHours,
        skills: profile.skills,
        equipment: profile.equipment,
        confirmed: profile.confirmed,
        totalSavingsInr: profile.firewall
          ? Number(profile.firewall.total_savings_inr)
          : prev.totalSavingsInr,
        householdReserveInr: profile.firewall
          ? Number(profile.firewall.household_reserve_inr)
          : prev.householdReserveInr,
        businessLimitInr: profile.firewall
          ? Number(profile.firewall.business_limit_inr)
          : prev.businessLimitInr,
      }));
    },
    [],
  );

  return (
    <SessionProvider
      initialLanguage={initialLanguage}
      initialSliceFlags={initialSliceFlags}
      onProfileHydrated={handleProfileHydrated}
    >
      <TaskProvider>
        <VoiceFieldProvider>
          <AppWithVoice
            initialPath={initialPath}
            onboarding={onboarding}
            setOnboarding={setOnboarding}
          />
        </VoiceFieldProvider>
      </TaskProvider>
    </SessionProvider>
  );
}

