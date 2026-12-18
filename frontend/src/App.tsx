import {
  ArrowLeft,
  ChevronDown,
  ClipboardList,
  Eye,
  EyeOff,
  FlaskConical,
  Handshake,
  Home,
  IndianRupee,
  Mic,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import type { CapitalFirewallStatusResponse, DomainPackConfig } from "./api/client";
import { SessionProvider, useSession, type ThemeMode } from "./app/SessionProvider";
import { TaskProvider, useTask } from "./app/TaskProvider";
import type { EntryKind } from "./app/taskReducer";
import { LanguageSheet } from "./components/LanguageSheet";
import { MoneySafetyModal } from "./components/MoneySafetyModal";
import { PracticeBanner } from "./components/PracticeBanner";
import { PrivacyLock } from "./components/PrivacyLock";
import { SyncStatus } from "./components/SyncStatus";
import { F01UnderstandShell, type FounderOnboardingState } from "./features/f01_understand";
import { F02StartShell } from "./features/f02_start";
import { F03MoneyShell } from "./features/f03_money";
import { F04OperateShell } from "./features/f04_operate";
import { F05SupportShell } from "./features/f05_support";
import { QaInspectorShell } from "./features/qa_inspector";
import { getTranslations, LANGUAGE_META, type Language } from "./i18n";
import { repeatLastSpoken } from "./i18n/audioHelper";
import { FALLBACK_DOMAIN_PACKS } from "./i18n/domainPacksFallback";
import { flushPendingOperations, getPendingOperationCount } from "./offline/syncWorker";
import { AuthScreen } from "./screens/AuthScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { LanguageStart } from "./screens/LanguageStart";
import { PreferencesScreen } from "./screens/PreferencesScreen";
import { VoiceDock } from "./voice/VoiceDock";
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

  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [completedTasks, setCompletedTasks] = useState<Record<string, boolean>>({});
  const [showAllTasks, setShowAllTasks] = useState(false);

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
  const TIER1_CYCLE: Language[] = ["te", "hi", "en"];
  const nextCycleLang: Language =
    TIER1_CYCLE[(TIER1_CYCLE.indexOf(language) + 1) % TIER1_CYCLE.length] ?? "te";
  const nextCycleMeta =
    LANGUAGE_META.find((item) => item.short === nextCycleLang) ?? LANGUAGE_META[0]!;
  const qaEnabled = session.bootstrap?.qa_enabled === true;

  useEffect(() => {
    const ownerId = session.founderId ?? undefined;
    void getPendingOperationCount(ownerId)
      .then((count) => setPendingSyncCount(count))
      .catch(() => setPendingSyncCount(0));
  }, [session.founderId]);

  // Auto-flush owner-scoped IndexedDB queue when browser comes back online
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
    session,
    session.authToken,
    session.founderId,
    session.phase,
    session.practiceMode,
    session.sliceFlags.ENABLE_OFFLINE_SYNC,
  ]);

  function handleSelectCategory(category: DomainPackConfig["business_category"]) {
    const pack = session.domainPacks.find((p) => p.business_category === category);
    if (!pack) return;
    setOnboarding((prev) => ({
      ...prev,
      businessCategory: pack.business_category,
      unitLabel: pack.unit_label,
      offeringName: pack.default_offering_name.en ?? prev.offeringName,
      skills: pack.skill_chips[0]?.id ? [pack.skill_chips[0].id] : [],
      equipment: pack.equipment_chips[0]?.id ? [pack.equipment_chips[0].id] : [],
    }));
  }

  // Strictly isolated developer layout for /qa route — zero QA chrome in founder UI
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
                offeringName: pack?.default_offering_name.en ?? prev.offeringName,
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

  // First visit: show LanguageStart prominently when user has NOT explicitly chosen a language yet
  if (session.language === null && !qaOpen) {
    return (
      <LanguageStart
        silentMode={session.silentMode}
        onSelectLanguage={(lang) => {
          session.selectLanguage(lang, false);
        }}
      />
    );
  }

  const activeView = task.state.view;
  const activeNavTab: "home" | "work" | "money" | "help" =
    activeView === "home"
      ? "home"
      : activeView === "f04"
        ? "work"
        : activeView === "f03"
          ? "money"
          : activeView === "connect" || activeView === "f05"
            ? "help"
            : "home";

  const effectiveBusinessLimit = session.capitalFirewall?.hydrated
    ? session.capitalFirewall.remainingLimitInr
    : onboarding.businessLimitInr;

  const isDevDemoAllowed = session.bootstrap
    ? session.bootstrap.app_env !== "production"
    : true;

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-backdrop text-ink">
      {/* Centered Mobile-First App Shell (max-w-[440px] on tablet/desktop) */}
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[440px] flex-col bg-canvas shadow-sm sm:border-x sm:border-borderSubtle">
        {/* Compact Top Header — Strictly 3 Controls */}
        <header className="sticky top-0 z-20 border-b border-borderSubtle bg-surfaceRaised px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => task.resetHome()}
              className="flex min-h-[48px] min-w-0 items-center gap-2.5 rounded-xl text-left"
            >
              <span
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primaryInk"
                aria-hidden="true"
              >
                <Sparkles className="h-5 w-5" strokeWidth={2.25} />
              </span>
              <span className="min-w-0">
                <span className="block break-words text-lg font-extrabold text-ink">
                  {authenticated && session.founderName ? session.founderName : t.appTitle}
                </span>
                {authenticated && (
                  <span
                    data-testid="active-session-badge"
                    className="block break-words text-sm font-medium text-inkMuted"
                  >
                    {activePack.display_names[language] ?? activePack.display_names.en} (
                    {activePack.business_category})
                  </span>
                )}
              </span>
            </button>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                data-testid="lang-pill"
                onClick={() => setLanguageSheetOpen(true)}
                aria-haspopup="dialog"
                aria-label={t.chooseLanguage}
                className="inline-flex min-h-[48px] items-center gap-1 rounded-full border border-borderSubtle bg-surfaceSubtle px-3.5 py-2 text-sm font-bold text-ink transition-colors hover:border-primary"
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
                    : "border-borderSubtle bg-surfaceSubtle text-ink"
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

        {/* Scrollable Content Area */}
        <main className="flex flex-1 flex-col gap-4 px-4 pb-28 pt-4">
          <PracticeBanner
            active={session.practiceMode}
            t={t}
            onExit={() => session.setPracticeMode(false)}
          />

          {/* Spoken Caption Bar (suppressed while locked or masked amounts) */}
          {!locked && task.state.caption && (
            <div
              role="status"
              data-testid="spoken-caption-bar"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised px-4 py-3 text-sm text-ink"
            >
              <span className="min-w-0 flex-1 break-words font-medium">
                {session.hideAmounts ? t.home.summaryVoiceMasked : task.state.caption}
              </span>
              {!session.hideAmounts && (
                <button
                  type="button"
                  data-testid="caption-slow-replay"
                  onClick={() => repeatLastSpoken(true)}
                  className="inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm font-semibold text-primary"
                >
                  <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t.slowReplay}</span>
                </button>
              )}
            </div>
          )}

          {/* HOME SCREEN */}
          {!locked && activeView === "home" && (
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
              completedTasks={completedTasks}
              showAllTasks={showAllTasks}
              onToggleHideAmounts={session.toggleHideAmounts}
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
              onOpenPreferences={() => task.navigate("preferences")}
              onSelectFlow={(flow) => task.navigate(flow)}
              onToggleTask={(taskId) =>
                setCompletedTasks((prev) => ({ ...prev, [taskId]: !prev[taskId] }))
              }
              onToggleShowAllTasks={() => setShowAllTasks((prev) => !prev)}
              onCaptionUpdate={(cap) => task.setCaption(cap)}
            />
          )}

          {/* AUTH SCREEN */}
          {!locked && activeView === "auth" && (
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

          {/* PREFERENCES SCREEN */}
          {!locked && activeView === "preferences" && (
            <PreferencesScreen
              t={t}
              language={language}
              authToken={session.authToken}
              hasPin={session.hasPin}
              inactivityTimeoutSec={session.inactivityTimeoutSec}
              practiceMode={session.practiceMode}
              consents={session.consents}
              onTogglePracticeMode={session.togglePracticeMode}
              onPinUpdated={() => session.setHasPin(true)}
              onTimeoutUpdated={(sec) => session.setInactivityTimeoutSec(sec)}
              onRefreshConsents={session.refreshConsents}
              onOpenAuth={() => task.navigate("auth")}
              onBack={() => task.resetHome()}
            />
          )}

          {/* INNER FLOWS (F01-F05 & Connect) */}
          {!locked &&
            activeView !== "home" &&
            activeView !== "auth" &&
            activeView !== "preferences" && (
              <div className="space-y-4">
                <button
                  type="button"
                  data-testid="back-home-btn"
                  onClick={() => task.resetHome()}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised px-4 py-2.5 text-base font-bold text-ink transition-colors hover:border-primary"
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
                    onOpenExpenseSafety={(amt) => {
                      setLastAmount(amt);
                      task.startDraft({
                        kind: "expense",
                        item: "",
                        amountInr: amt,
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
                    authToken={session.practiceMode ? null : session.authToken}
                    founderName={session.founderName || t.appTitle}
                    domainPack={activePack}
                    sliceFlags={session.sliceFlags}
                    onPendingSyncChange={setPendingSyncCount}
                    onOpenMoneySafety={(amt) => {
                      setLastAmount(amt);
                      task.startDraft({
                        kind: "expense",
                        item: "",
                        amountInr: amt,
                        note: "",
                      });
                      setMoneyModalOpen(true);
                    }}
                    onCaptionUpdate={(cap) => task.setCaption(cap)}
                  />
                )}
                {(activeView === "f05" || activeView === "connect") && (
                  <F05SupportShell
                    t={t}
                    language={language}
                    silentMode={session.silentMode}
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

          {/* Owner-scoped Offline Queue, Unknown Reconciliation & Last Verified Receipt */}
          {!locked && session.founderId && (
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

          {/* Shared-Phone Privacy Controls */}
          <PrivacyLock
            t={t}
            language={language}
            hideAmounts={session.hideAmounts}
            locked={locked}
            authToken={session.authToken}
            hasPin={session.hasPin}
            onToggleHideAmounts={session.toggleHideAmounts}
            onToggleLock={() => {
              if (locked) {
                session.unlockSession();
              } else {
                session.lockNow();
              }
            }}
            onLogoutPurged={async () => {
              await session.logoutAndPurge();
              setPendingSyncCount(0);
              task.resetHome();
            }}
          />

          {/* Compact Display, Voice & Practice Controls */}
          <section
            aria-label={t.displaySettingsTitle}
            className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-inkMuted">{t.displaySettingsTitle}</h2>
              {pendingSyncCount > 0 && (
                <span
                  data-testid="pending-sync-badge"
                  className="rounded-full bg-practiceBg px-3 py-1 text-sm font-semibold tabular-nums text-practiceInk"
                >
                  {t.pendingSync}: {pendingSyncCount}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2" role="group" aria-label={t.a11y.themeGroup}>
              {(
                [
                  ["light", t.themeLight],
                  ["dark", t.themeDark],
                  ["high-contrast", t.themeHighContrast],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`theme-${mode}`}
                  onClick={() => session.setTheme(mode)}
                  aria-pressed={session.theme === mode}
                  className={`min-h-[48px] rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                    session.theme === mode
                      ? "border-primary bg-primary text-primaryInk"
                      : "border-borderSubtle bg-surfaceSubtle text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="practice-toggle"
                onClick={session.togglePracticeMode}
                aria-pressed={session.practiceMode}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-accent bg-practiceBg px-3.5 py-2.5 text-sm font-bold text-practiceInk"
              >
                <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.practiceMode}</span>
              </button>

              <button
                type="button"
                data-testid="silent-toggle"
                onClick={session.toggleSilentMode}
                aria-pressed={session.silentMode}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-semibold text-ink"
              >
                {session.silentMode ? (
                  <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                )}
                <span>{session.silentMode ? t.silentModeOn : t.silentModeOff}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={t.chooseLanguage}
                data-testid="lang-select"
                value={language}
                onChange={(e) => session.selectLanguage(e.target.value as Language)}
                className="min-h-[48px] flex-1 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-semibold text-ink"
              >
                {LANGUAGE_META.map((item) => (
                  <option key={item.short} value={item.short}>
                    {item.nativeLabel} — {item.englishLabel}
                  </option>
                ))}
              </select>

              <button
                type="button"
                data-testid="lang-toggle"
                onClick={() => session.selectLanguage(nextCycleLang)}
                className="min-h-[48px] shrink-0 rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink"
              >
                {nextCycleMeta.nativeLabel}
              </button>
            </div>
          </section>
        </main>

        {/* Bottom Navigation Bar */}
        <nav
          aria-label={t.a11y.mainNav}
          data-testid="bottom-nav"
          className="fixed bottom-0 left-1/2 z-30 w-full max-w-[440px] -translate-x-1/2 border-t border-borderSubtle bg-surfaceRaised px-2 pb-2 pt-1.5"
        >
          <div className="grid grid-cols-5 items-end gap-1">
            <button
              type="button"
              data-testid="nav-home"
              aria-current={activeNavTab === "home" ? "page" : undefined}
              onClick={() => task.resetHome()}
              className={`flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-sm font-bold transition-colors ${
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
              className={`flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-sm font-bold transition-colors ${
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
                onClick={() => {
                  if (!locked) {
                    voice.openDock();
                  }
                }}
                className="flex min-h-[64px] w-full flex-col items-center justify-center gap-0.5 rounded-2xl bg-primary px-1 py-2 text-sm font-bold text-primaryInk shadow-sm transition-colors hover:bg-primaryHover"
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
              className={`flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-sm font-bold transition-colors ${
                activeNavTab === "money" ? "bg-primarySoft text-primary" : "text-inkMuted"
              }`}
            >
              <IndianRupee className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
              <span className="leading-tight">{t.navMoney}</span>
            </button>

            <button
              type="button"
              data-testid="nav-help"
              aria-current={activeNavTab === "help" ? "page" : undefined}
              onClick={() => task.navigate("connect")}
              className={`flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-sm font-bold transition-colors ${
                activeNavTab === "help" ? "bg-primarySoft text-primary" : "text-inkMuted"
              }`}
            >
              <Handshake className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
              <span className="leading-tight">{t.navHelp}</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Single Shared Voice Dock (live Gemini ASR/TTS) */}
      <VoiceDock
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
        onSelectLanguage={(lang) => session.selectLanguage(lang)}
      />

      {/* Unified Money Safety Confirmation Modal (shared EntryEditor) */}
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
        skills: profile.skills.length > 0 ? profile.skills : prev.skills,
        equipment: profile.equipment.length > 0 ? profile.equipment : prev.equipment,
        totalSavingsInr: profile.firewall
          ? Number(profile.firewall.total_savings_inr)
          : prev.totalSavingsInr,
        householdReserveInr: profile.firewall
          ? Number(profile.firewall.household_reserve_inr)
          : prev.householdReserveInr,
        businessLimitInr: profile.firewall
          ? Number(profile.firewall.business_limit_inr)
          : prev.businessLimitInr,
        confirmed: profile.confirmed,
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
        <AppWithVoice
          initialPath={initialPath}
          onboarding={onboarding}
          setOnboarding={setOnboarding}
        />
      </TaskProvider>
    </SessionProvider>
  );
}

export default App;
