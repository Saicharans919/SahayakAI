import {
  ArrowLeft,
  Check,
  ChevronDown,
  ClipboardList,
  Eye,
  EyeOff,
  FlaskConical,
  Handshake,
  Home,
  IndianRupee,
  Mic,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useState } from "react";

import {
  apiClient,
  type BootstrapConfigResponse,
  type DomainPackConfig,
  type QaPersonaResetResponse,
} from "./api/client";
import { LanguageSheet } from "./components/LanguageSheet";
import { ListenPill } from "./components/ListenPill";
import { MoneySafetyModal } from "./components/MoneySafetyModal";
import { PracticeBanner } from "./components/PracticeBanner";
import { PrivacyLock } from "./components/PrivacyLock";
import { SimpleModeGrid, type FlowCardId } from "./components/SimpleModeGrid";
import { F01UnderstandShell, type FounderOnboardingState } from "./features/f01_understand";
import { F02StartShell } from "./features/f02_start";
import { F03MoneyShell } from "./features/f03_money";
import { F04OperateShell } from "./features/f04_operate";
import { F05SupportShell } from "./features/f05_support";
import { QaInspectorShell } from "./features/qa_inspector";
import {
  getTranslations,
  LANGUAGE_META,
  toBcp47Language,
  toShortLanguage,
  type Language,
} from "./i18n";
import { repeatLastSpoken, speakText } from "./i18n/audioHelper";
import { DEFAULT_SLICE_FLAGS, FALLBACK_DOMAIN_PACKS } from "./i18n/domainPacksFallback";
import { ensureLanguageFontLoaded } from "./i18n/fontLoader";
import { flushPendingOperations, getPendingOperationCount } from "./offline/syncWorker";

export type ThemeMode = "light" | "dark" | "high-contrast";

const TOKEN_STORAGE_KEY = "sahayak_auth_token";
const LANG_STORAGE_KEY = "sahayak_lang";

interface AppProps {
  initialSliceFlags?: Record<string, boolean>;
  initialPath?: string;
}

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function readStoredLang(): Language {
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return raw ? toShortLanguage(raw) : "te";
  } catch {
    return "te";
  }
}

export function App({ initialSliceFlags, initialPath }: AppProps = {}) {
  const [language, setLanguage] = useState<Language>(readStoredLang);
  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [silentMode, setSilentMode] = useState(false);
  const [practiceMode, setPracticeMode] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);
  const [locked, setLocked] = useState(false);
  const [activeFlow, setActiveFlow] = useState<FlowCardId | null>(null);
  const [moneyModalOpen, setMoneyModalOpen] = useState(false);
  const [lastAmount, setLastAmount] = useState("1500");
  const [caption, setCaption] = useState("");
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  // Today's Next Step interactive checklist
  const [completedTasks, setCompletedTasks] = useState<Record<string, boolean>>({});
  const [showAllTasks, setShowAllTasks] = useState(false);

  // Live Session, Bootstrap Config, Feature Flags & /qa Route
  const [authToken, setAuthToken] = useState<string | null>(readStoredToken);
  const [founderName, setFounderName] = useState("Lakshmi");
  const [bootstrap, setBootstrap] = useState<BootstrapConfigResponse | null>(null);
  const [sliceFlags, setSliceFlags] = useState<Record<string, boolean>>(
    initialSliceFlags ?? DEFAULT_SLICE_FLAGS,
  );
  const [domainPacks, setDomainPacks] = useState<DomainPackConfig[]>(FALLBACK_DOMAIN_PACKS);
  const [qaOpen, setQaOpen] = useState<boolean>(() => {
    const path = initialPath ?? (typeof window !== "undefined" ? window.location.pathname : "/");
    return path === "/qa";
  });

  const [onboarding, setOnboarding] = useState<FounderOnboardingState>({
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
  });

  const t = getTranslations(language);
  const activeLanguageMeta =
    LANGUAGE_META.find((item) => item.short === language) ?? LANGUAGE_META[0]!;
  const activePack =
    domainPacks.find((p) => p.business_category === onboarding.businessCategory) ??
    domainPacks[0] ??
    FALLBACK_DOMAIN_PACKS[0]!;
  const qaEnabled = bootstrap ? bootstrap.qa_enabled : true;

  // Bind <html lang="te|hi|kn|ta|ml|en"> and data-theme dynamically + lazy-load Anek variable font
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("lang", language);
    void ensureLanguageFontLoaded(language);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, language);
    } catch {
      // Ignore storage errors
    }
  }, [theme, language]);

  useEffect(() => {
    void getPendingOperationCount()
      .then((count) => setPendingSyncCount(count))
      .catch(() => setPendingSyncCount(0));

    void apiClient
      .getBootstrap()
      .then((cfg) => {
        setBootstrap(cfg);
        if (!initialSliceFlags) {
          setSliceFlags(cfg.slices);
        }
        if (cfg.domain_packs && cfg.domain_packs.length > 0) {
          setDomainPacks(cfg.domain_packs as unknown as DomainPackConfig[]);
        }
        if (!cfg.qa_enabled) {
          setQaOpen(false);
        }
      })
      .catch(() => {
        // Offline / jsdom fallback keeps DEFAULT_SLICE_FLAGS & FALLBACK_DOMAIN_PACKS
      });
  }, [initialSliceFlags]);

  // Hydrate founder session & persisted DB context on mount / page.reload()
  useEffect(() => {
    if (!authToken) return;
    void (async () => {
      try {
        const [me, profile, fw] = await Promise.all([
          apiClient.getMe(authToken),
          apiClient.getBusinessProfile(authToken),
          apiClient.getCapitalFirewall(authToken).catch(() => null),
        ]);
        setFounderName(me.display_name);
        setLanguage(toShortLanguage(me.preferred_language));
        const profileSkills = profile.skills ?? [];
        const profileEquipment = profile.equipment ?? [];
        setOnboarding((prev) => ({
          ...prev,
          businessCategory: profile.business_category,
          entryMode: profile.entry_mode,
          offeringName: profile.offering_name,
          unitLabel: profile.unit_label,
          dailyHours: Number(profile.daily_hours) || prev.dailyHours,
          skills: profileSkills.length > 0 ? profileSkills : prev.skills,
          equipment: profileEquipment.length > 0 ? profileEquipment : prev.equipment,
          totalSavingsInr: fw ? Number(fw.total_savings_inr) : prev.totalSavingsInr,
          householdReserveInr: fw ? Number(fw.household_reserve_inr) : prev.householdReserveInr,
          businessLimitInr: fw ? Number(fw.business_limit_inr) : prev.businessLimitInr,
          confirmed: profile.status === "confirmed",
        }));
      } catch {
        // Token invalid or backend offline
      }
    })();
  }, [authToken]);

  // Auto-flush IndexedDB queue when browser comes back online
  useEffect(() => {
    if (!authToken || sliceFlags.ENABLE_OFFLINE_SYNC === false) return;
    const handleOnline = () => {
      void flushPendingOperations(authToken)
        .then((res) => setPendingSyncCount(res.remainingCount))
        .catch(() => {});
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [authToken, sliceFlags.ENABLE_OFFLINE_SYNC]);

  function handleLanguageChange(nextLang: Language) {
    setLanguage(nextLang);
    if (authToken) {
      void apiClient
        .updatePreferences({ preferred_language: toBcp47Language(nextLang) }, authToken)
        .catch(() => {});
    }
  }

  function persistSession(token: string, displayName: string, prefLang: string) {
    setAuthToken(token);
    setFounderName(displayName);
    setLanguage(toShortLanguage(prefLang));
    try {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } catch {
      // Ignore storage errors
    }
  }

  function handleQaPersonaActivated(res: QaPersonaResetResponse) {
    persistSession(res.access_token, res.display_name, res.preferred_language);
    const pack = domainPacks.find((p) => p.business_category === res.business_category);
    setOnboarding((prev) => ({
      ...prev,
      businessCategory: res.business_category as DomainPackConfig["business_category"],
      entryMode: res.entry_mode as "start_new" | "already_running",
      unitLabel: pack?.unit_label ?? prev.unitLabel,
      offeringName: pack?.default_offering_name.en ?? prev.offeringName,
      confirmed: true,
    }));
  }

  function handleSelectCategory(category: DomainPackConfig["business_category"]) {
    const pack = domainPacks.find((p) => p.business_category === category);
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
            bootstrap={bootstrap}
            activeCategory={onboarding.businessCategory}
            activeLanguage={language}
            onPersonaActivated={handleQaPersonaActivated}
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

  const formatMoney = (val: number) => (hideAmounts ? "₹ ••••" : `₹${val.toLocaleString("en-IN")}`);
  const summaryVoiceText = `${t.businessBudgetLeft}: ₹${onboarding.businessLimitInr}. ${t.homeSavingsLabel}: ₹${onboarding.householdReserveInr} ${t.homeSavingsSafe}.`;

  const todayTasks = [
    { id: "task1", text: t.todaysStep1 },
    { id: "task2", text: t.todaysStep2 },
    { id: "task3", text: t.todaysStep3 },
    { id: "task4", text: t.todaysStep4 },
  ];
  const visibleTasks = showAllTasks ? todayTasks : todayTasks.slice(0, 3);
  const activeNavTab: "home" | "work" | "money" | "help" =
    activeFlow === null
      ? "home"
      : activeFlow === "f04"
        ? "work"
        : activeFlow === "f03"
          ? "money"
          : activeFlow === "connect" || activeFlow === "f05"
            ? "help"
            : "home";

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-backdrop text-ink">
      {/* Centered Mobile-First App Shell (max-w-[440px] on tablet/desktop) */}
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[440px] flex-col bg-canvas shadow-sm sm:border-x sm:border-borderSubtle">
        {/* Compact Top Header — Strictly 3 Controls */}
        <header className="sticky top-0 z-20 border-b border-borderSubtle bg-surfaceRaised px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            {/* Control 1: Wordmark / Founder Name */}
            <button
              type="button"
              onClick={() => setActiveFlow(null)}
              className="flex min-h-[44px] min-w-0 items-center gap-2.5 rounded-xl text-left"
            >
              <span
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primaryInk"
                aria-hidden="true"
              >
                <Sparkles className="h-5 w-5" strokeWidth={2.25} />
              </span>
              <span className="min-w-0">
                <span className="block break-words text-lg font-extrabold text-ink">
                  {authToken ? founderName : t.appTitle}
                </span>
                {authToken && (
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

            {/* Controls 2 & 3: Native-Script Language Pill + Privacy Mask Toggle */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                data-testid="lang-pill"
                onClick={() => setLanguageSheetOpen(true)}
                aria-haspopup="dialog"
                aria-label={t.chooseLanguage}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-borderSubtle bg-surfaceSubtle px-3.5 py-2 text-sm font-bold text-ink transition-colors hover:border-primary"
              >
                <span>{activeLanguageMeta.nativeLabel}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-inkMuted" aria-hidden="true" />
              </button>

              <button
                type="button"
                data-testid="header-privacy-toggle"
                onClick={() => setHideAmounts((prev) => !prev)}
                aria-pressed={hideAmounts}
                aria-label={hideAmounts ? t.privacyShowAmounts : t.privacyHideAmounts}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border transition-colors ${
                  hideAmounts
                    ? "border-primary bg-primarySoft text-primary"
                    : "border-borderSubtle bg-surfaceSubtle text-ink"
                }`}
              >
                {hideAmounts ? (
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
          {/* 1. Optional Warm Amber Practice Mode Banner */}
          <PracticeBanner active={practiceMode} t={t} onExit={() => setPracticeMode(false)} />

          {/* Spoken Caption Bar (when audio played) */}
          {caption && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised px-4 py-3 text-sm text-ink"
            >
              <span className="min-w-0 flex-1 break-words font-medium">{caption}</span>
              <button
                type="button"
                onClick={() => repeatLastSpoken(true)}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm font-semibold text-primary"
              >
                <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.slowReplay}</span>
              </button>
            </div>
          )}

          {/* HOME SCREEN */}
          {!locked && activeFlow === null && (
            <>
              {/* 2. One Clean Money Summary Card */}
              <section
                data-testid="home-money-summary"
                aria-label={t.businessBudgetLeft}
                className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-inkMuted">{t.businessBudgetLeft}</p>
                    <p
                      data-testid="home-business-budget"
                      data-amount="true"
                      className="mt-1 text-4xl font-extrabold tabular-nums text-ink"
                    >
                      {formatMoney(onboarding.businessLimitInr)}
                    </p>
                  </div>

                  <ListenPill
                    variant="icon"
                    text={summaryVoiceText}
                    ariaLabel={`${t.repeatAudio}: ${t.businessBudgetLeft}`}
                    language={language}
                    silentMode={silentMode}
                    slowMode={true}
                    onSpoken={setCaption}
                  />
                </div>

                {/* Protected Home Savings Shield Pill + One-tap Mask */}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                  <span
                    data-testid="home-savings-shield"
                    className="inline-flex items-center gap-1.5 rounded-full bg-primarySoft px-3.5 py-1.5 text-sm font-bold tabular-nums text-primary"
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                    <span>
                      {t.homeSavingsLabel}: {formatMoney(onboarding.householdReserveInr)}{" "}
                      {t.homeSavingsSafe}
                    </span>
                  </span>

                  <button
                    type="button"
                    data-testid="summary-mask-toggle"
                    onClick={() => setHideAmounts((prev) => !prev)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-borderSubtle bg-surfaceSubtle px-3 py-1.5 text-sm font-semibold text-ink"
                  >
                    {hideAmounts ? (
                      <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{hideAmounts ? t.privacyShowAmounts : "••••"}</span>
                  </button>
                </div>

                {/* Quick Record Amount CTA */}
                <div className="mt-4">
                  <button
                    type="button"
                    data-testid="open-money-safety"
                    onClick={() => setMoneyModalOpen(true)}
                    className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover"
                  >
                    <IndianRupee className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                    <span>{t.moneySafetyDemoBtn}</span>
                  </button>
                </div>
              </section>

              {/* 3. 2×3 Illustrated Action Grid */}
              <SimpleModeGrid
                t={t}
                language={language}
                silentMode={silentMode}
                entryMode={onboarding.entryMode}
                onSelectFlow={(flow) => setActiveFlow(flow)}
                onCaptionUpdate={setCaption}
              />

              {/* 4. Today's Next Step Card */}
              <section
                data-testid="todays-next-steps"
                className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-ink">{t.todaysStepsTitle}</h2>
                  <ListenPill
                    variant="icon"
                    text={`${t.todaysStepsTitle}. ${visibleTasks.map((item) => item.text).join(". ")}`}
                    ariaLabel={`${t.repeatAudio}: ${t.todaysStepsTitle}`}
                    language={language}
                    silentMode={silentMode}
                    slowMode={true}
                    onSpoken={setCaption}
                  />
                </div>

                <ul className="mt-3 space-y-2.5">
                  {visibleTasks.map((task) => {
                    const checked = Boolean(completedTasks[task.id]);
                    return (
                      <li key={task.id}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() =>
                            setCompletedTasks((prev) => ({
                              ...prev,
                              [task.id]: !prev[task.id],
                            }))
                          }
                          className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                            checked
                              ? "border-primary bg-primarySoft text-ink"
                              : "border-borderSubtle bg-surfaceSubtle text-ink"
                          }`}
                        >
                          <span
                            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 ${
                              checked
                                ? "border-primary bg-primary text-primaryInk"
                                : "border-borderSubtle bg-surfaceRaised"
                            }`}
                          >
                            {checked && <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />}
                          </span>
                          <span
                            className={`break-words text-base font-medium ${
                              checked ? "line-through opacity-75" : ""
                            }`}
                          >
                            {task.text}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <button
                  type="button"
                  onClick={() => setShowAllTasks((prev) => !prev)}
                  className="mt-3 inline-flex min-h-[44px] items-center rounded-xl px-2 py-1.5 text-sm font-semibold text-primary"
                >
                  {showAllTasks ? t.fewerSteps : t.moreSteps}
                </button>
              </section>
            </>
          )}

          {/* INNER FLOW VIEW */}
          {!locked && activeFlow !== null && (
            <div className="space-y-4">
              <button
                type="button"
                data-testid="back-home-btn"
                onClick={() => setActiveFlow(null)}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised px-4 py-2.5 text-base font-bold text-ink transition-colors hover:border-primary"
              >
                <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.backHome}</span>
              </button>

              {activeFlow === "f01" && (
                <F01UnderstandShell
                  t={t}
                  language={language}
                  silentMode={silentMode}
                  hideAmounts={hideAmounts}
                  authToken={authToken}
                  domainPacks={domainPacks}
                  activePack={activePack}
                  onboarding={onboarding}
                  onUpdateOnboarding={setOnboarding}
                  onSelectCategory={handleSelectCategory}
                  onStartPractice100={() => {
                    setPracticeMode(true);
                    setLastAmount("100");
                    setMoneyModalOpen(true);
                  }}
                  onOpenExpenseSafety={(amt) => {
                    setLastAmount(amt);
                    setMoneyModalOpen(true);
                  }}
                  onCaptionUpdate={setCaption}
                />
              )}
              {activeFlow === "f02" && (
                <F02StartShell
                  t={t}
                  language={language}
                  silentMode={silentMode}
                  authToken={authToken}
                  domainPack={activePack}
                  businessLimitInr={onboarding.businessLimitInr}
                  dailyHours={onboarding.dailyHours}
                  onCaptionUpdate={setCaption}
                />
              )}
              {activeFlow === "f03" && (
                <F03MoneyShell
                  t={t}
                  language={language}
                  silentMode={silentMode}
                  hideAmounts={hideAmounts}
                  authToken={authToken}
                  domainPack={activePack}
                  sliceFlags={sliceFlags}
                  businessLimitInr={onboarding.businessLimitInr}
                  dailyHours={onboarding.dailyHours}
                  onCaptionUpdate={setCaption}
                />
              )}
              {activeFlow === "f04" && (
                <F04OperateShell
                  t={t}
                  language={language}
                  silentMode={silentMode}
                  authToken={authToken}
                  founderName={founderName}
                  domainPack={activePack}
                  sliceFlags={sliceFlags}
                  onPendingSyncChange={setPendingSyncCount}
                  onOpenMoneySafety={(amt) => {
                    setLastAmount(amt);
                    setMoneyModalOpen(true);
                  }}
                  onCaptionUpdate={setCaption}
                />
              )}
              {(activeFlow === "f05" || activeFlow === "connect") && (
                <F05SupportShell
                  t={t}
                  language={language}
                  silentMode={silentMode}
                  authToken={authToken}
                  founderName={founderName}
                  domainPack={activePack}
                  sliceFlags={sliceFlags}
                  initialSection={activeFlow === "connect" ? "connect" : "support"}
                  businessLimitInr={onboarding.businessLimitInr}
                  onCaptionUpdate={setCaption}
                />
              )}
            </div>
          )}

          {/* Shared-Phone Privacy Controls */}
          <PrivacyLock
            t={t}
            hideAmounts={hideAmounts}
            locked={locked}
            onToggleHideAmounts={() => setHideAmounts((prev) => !prev)}
            onToggleLock={() => setLocked((prev) => !prev)}
            onLogoutPurged={() => {
              setAuthToken(null);
              setActiveFlow(null);
              setPendingSyncCount(0);
              setPracticeMode(false);
              setLocked(true);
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

            {/* Theme Selector (Light / Dark / Sunlight High-Contrast) */}
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Theme">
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
                  onClick={() => setTheme(mode)}
                  aria-pressed={theme === mode}
                  className={`min-h-[48px] rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                    theme === mode
                      ? "border-primary bg-primary text-primaryInk"
                      : "border-borderSubtle bg-surfaceSubtle text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Practice Mode, Voice Readout & Accessible Native Language Select */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="practice-toggle"
                onClick={() => setPracticeMode((prev) => !prev)}
                aria-pressed={practiceMode}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-accent bg-practiceBg px-3.5 py-2.5 text-sm font-bold text-practiceInk"
              >
                <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.practiceMode}</span>
              </button>

              <button
                type="button"
                data-testid="silent-toggle"
                onClick={() => setSilentMode((prev) => !prev)}
                aria-pressed={silentMode}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-semibold text-ink"
              >
                {silentMode ? (
                  <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                )}
                <span>{silentMode ? t.silentModeOn : t.silentModeOff}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={t.chooseLanguage}
                data-testid="lang-select"
                value={language}
                onChange={(e) => handleLanguageChange(e.target.value as Language)}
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
                onClick={() => handleLanguageChange(language === "te" ? "en" : "te")}
                className="min-h-[48px] shrink-0 rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink"
              >
                {language === "te" ? "English" : "తెలుగు"}
              </button>
            </div>
          </section>
        </main>

        {/* Bottom Navigation Bar — 4 Large Tabs + Prominent Thumb-Reach Speak Action */}
        <nav
          aria-label="Main navigation"
          data-testid="bottom-nav"
          className="fixed bottom-0 left-1/2 z-30 w-full max-w-[440px] -translate-x-1/2 border-t border-borderSubtle bg-surfaceRaised px-2 pb-2 pt-1.5"
        >
          <div className="grid grid-cols-5 items-end gap-1">
            <button
              type="button"
              data-testid="nav-home"
              aria-current={activeNavTab === "home" ? "page" : undefined}
              onClick={() => setActiveFlow(null)}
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
              onClick={() => setActiveFlow("f04")}
              className={`flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-sm font-bold transition-colors ${
                activeNavTab === "work" ? "bg-primarySoft text-primary" : "text-inkMuted"
              }`}
            >
              <ClipboardList className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
              <span className="leading-tight">{t.navWork}</span>
            </button>

            {/* Center Prominent Thumb-Reach Speak Button */}
            <div className="flex flex-col items-center justify-end">
              <button
                type="button"
                data-testid="nav-speak"
                aria-label={t.navSpeak}
                onClick={() => {
                  setActiveFlow("f04");
                  const promptText = `${t.flows.f04.compilerHeading}. ${t.flows.f04.recordMicBtn}`;
                  setCaption(promptText);
                  speakText(promptText, { language, silentMode, slowMode: true });
                }}
                className="flex min-h-[60px] w-full flex-col items-center justify-center gap-0.5 rounded-2xl bg-primary px-1 py-2 text-sm font-bold text-primaryInk shadow-sm transition-colors hover:bg-primaryHover"
              >
                <Mic className="h-6 w-6 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                <span className="leading-tight">{t.navSpeak}</span>
              </button>
            </div>

            <button
              type="button"
              data-testid="nav-money"
              aria-current={activeNavTab === "money" ? "page" : undefined}
              onClick={() => setActiveFlow("f03")}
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
              onClick={() => setActiveFlow("connect")}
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

      {/* Big-Button Native-Script Language Picker Bottom Sheet */}
      <LanguageSheet
        open={languageSheetOpen}
        onOpenChange={setLanguageSheetOpen}
        activeLanguage={language}
        t={t}
        onSelectLanguage={handleLanguageChange}
      />

      {/* UPI-Style Money Safety Confirmation Modal */}
      <MoneySafetyModal
        key={`${lastAmount}-${moneyModalOpen}`}
        open={moneyModalOpen}
        onOpenChange={setMoneyModalOpen}
        initialAmount={lastAmount}
        businessLimitInr={onboarding.businessLimitInr}
        householdReserveInr={onboarding.householdReserveInr}
        t={t}
        language={language}
        silentMode={silentMode}
        hideAmounts={hideAmounts}
        onConfirm={(val) => {
          setLastAmount(val);
          const prefix = practiceMode ? `${t.practiceMode}: ` : "";
          setCaption(`${prefix}${t.moneySafetyReadback}: ₹${val}`);
        }}
      />
    </div>
  );
}

export default App;
