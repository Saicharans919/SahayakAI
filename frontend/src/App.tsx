import {
  ArrowLeft,
  ChevronDown,
  ClipboardList,
  Compass,
  Eye,
  EyeOff,
  Home,
  IndianRupee,
  Mic,
  MoreHorizontal,
  ReceiptText,
  Settings,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import type { CapitalFirewallStatusResponse, DomainPackConfig } from "./api/client";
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
import { HomeScreen } from "./screens/HomeScreen";
import { LanguageStart } from "./screens/LanguageStart";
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
  const activeNavTab: "home" | "work" | "money" | "more" =
    activeView === "home"
      ? "home"
      : activeView === "f04"
        ? "work"
        : activeView === "f03"
          ? "money"
          : "more";

  const effectiveBusinessLimit = session.capitalFirewall?.hydrated
    ? session.capitalFirewall.remainingLimitInr
    : onboarding.businessLimitInr;

  const isDevDemoAllowed = session.bootstrap
    ? session.bootstrap.app_env !== "production"
    : false;

  const desktopLinks = [
    { id: "home" as const, label: t.navHome, icon: Home, active: activeView === "home" },
    { id: "f04" as const, label: t.navWork, icon: ClipboardList, active: activeView === "f04" },
    { id: "f03" as const, label: t.navMoney, icon: IndianRupee, active: activeView === "f03" },
    { id: "bill" as const, label: t.navBill, icon: ReceiptText, active: activeView === "bill" },
    {
      id: "f05" as const,
      label: t.navSchemes,
      icon: Compass,
      active: activeView === "f05" || activeView === "connect",
    },
    {
      id: "preferences" as const,
      label: t.navMore,
      icon: Settings,
      active: activeView === "preferences",
    },
  ];

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-backdrop text-ink">
      {/* Clean 56px Sticky Top Header — Strictly Monogram + Language + Hide Money */}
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

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-testid="lang-pill"
              onClick={() => setLanguageSheetOpen(true)}
              aria-haspopup="dialog"
              aria-label={t.chooseLanguage}
              className="inline-flex min-h-[48px] items-center gap-1 rounded-full border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-sm font-bold text-ink transition-colors hover:border-primary"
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
          </div>
        </div>
      </header>

      {/* Responsive 2-Region Civic Workspace (>=1024px: 240px Sidebar + 680px Content Rail) */}
      <div className="mx-auto min-h-[calc(100dvh-56px)] w-full max-w-[1040px] bg-canvas lg:grid lg:grid-cols-[240px_1fr] lg:gap-6 lg:bg-transparent lg:px-4 lg:py-6">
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

          <button
            type="button"
            data-testid="desktop-nav-speak"
            onClick={() => voice.openDock()}
            className="mt-2 inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-voiceAccent px-4 py-3 text-base font-bold text-voiceAccentInk transition-colors hover:bg-voiceAccentHover"
          >
            <Mic className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            <span>{t.navSpeak}</span>
          </button>
        </aside>

        {/* Centered Single-Task Content Rail */}
        <main className="mx-auto flex w-full max-w-[680px] flex-1 flex-col gap-4 px-4 pb-28 pt-4 lg:rounded-2xl lg:border lg:border-borderSubtle lg:bg-canvas lg:px-6 lg:pb-8 lg:pt-6">
          <PracticeBanner
            active={session.practiceMode}
            t={t}
            onExit={() => session.setPracticeMode(false)}
          />

          {/* Spoken Caption Bar with Replay, Slow Replay & Stop Audio (Barge-In) */}
          {task.state.caption && (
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

          {/* HOME SCREEN */}
          {activeView === "home" && (
            <HomeScreen
              t={t}
              language={language}
              silentMode={session.silentMode}
              hideAmounts={session.hideAmounts}
              authenticated={authenticated}
              hydrating={session.hydrating}
              entryMode={onboarding.entryMode}
              capitalFirewall={session.capitalFirewall}
              fallbackBusinessLimitInr={onboarding.businessLimitInr}
              fallbackHouseholdReserveInr={onboarding.householdReserveInr}
              onOpenMoneySafety={() => {
                task.startDraft({
                  kind: "expense",
                  item: "",
                  amountInr: lastAmount,
                  note: "",
                });
                setMoneyModalOpen(true);
              }}
              onOpenAuth={() => task.navigate("auth")}
              onSelectFlow={(flow) => task.navigate(flow)}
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
          {activeView !== "home" && activeView !== "auth" && activeView !== "preferences" && (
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

      {/* Mobile Sticky Bottom Navigation Bar (4 destinations + 1 Terracotta SPEAK CTA) */}
      <nav
        aria-label={t.a11y.mainNav}
        data-testid="bottom-nav"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-borderStrong bg-surfaceRaised px-2 pb-2 pt-1.5 lg:hidden"
      >
        <div className="mx-auto grid max-w-[520px] grid-cols-5 items-end gap-1">
          <button
            type="button"
            data-testid="nav-home"
            aria-current={activeNavTab === "home" ? "page" : undefined}
            onClick={() => task.resetHome()}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-sm font-bold transition-colors ${
              activeNavTab === "home" ? "bg-primarySoft text-primary" : "text-inkMuted"
            }`}
          >
            <Home className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span className="leading-tight">{t.navHome}</span>
          </button>

          <button
            type="button"
            data-testid="nav-work"
            aria-current={activeNavTab === "work" ? "page" : undefined}
            onClick={() => task.navigate("f04")}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-sm font-bold transition-colors ${
              activeNavTab === "work" ? "bg-primarySoft text-primary" : "text-inkMuted"
            }`}
          >
            <ClipboardList className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span className="leading-tight">{t.navWork}</span>
          </button>

          <div className="flex flex-col items-center justify-end">
            <button
              type="button"
              data-testid="nav-speak"
              aria-label={t.navSpeak}
              onClick={() => voice.openDock()}
              className="flex min-h-[60px] w-full flex-col items-center justify-center gap-0.5 rounded-2xl bg-voiceAccent px-1 py-1.5 text-sm font-bold text-voiceAccentInk shadow-sm transition-colors hover:bg-voiceAccentHover"
            >
              <Mic className="h-6 w-6 shrink-0" strokeWidth={2.5} aria-hidden="true" />
              <span className="leading-tight">{t.navSpeak}</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="nav-money"
            aria-current={activeNavTab === "money" ? "page" : undefined}
            onClick={() => task.navigate("f03")}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-sm font-bold transition-colors ${
              activeNavTab === "money" ? "bg-primarySoft text-primary" : "text-inkMuted"
            }`}
          >
            <IndianRupee className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span className="leading-tight">{t.navMoney}</span>
          </button>

          <button
            type="button"
            data-testid="nav-more"
            aria-current={activeNavTab === "more" ? "page" : undefined}
            onClick={() => task.navigate("preferences")}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-sm font-bold transition-colors ${
              activeNavTab === "more" ? "bg-primarySoft text-primary" : "text-inkMuted"
            }`}
          >
            <MoreHorizontal className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span className="leading-tight">{t.navMore}</span>
          </button>
        </div>
      </nav>

      {/* Single Shared Voice Dock */}
      <VoiceDock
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
      />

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
        onOpenChange={setMoneyModalOpen}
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
