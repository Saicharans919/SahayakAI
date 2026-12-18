import { Check, Eye, EyeOff, IndianRupee, LogIn, ShieldCheck, Volume2 } from "lucide-react";

import type { CapitalFirewallViewState } from "../app/SessionProvider";
import { ListenPill } from "../components/ListenPill";
import { SimpleModeGrid, type FlowCardId } from "../components/SimpleModeGrid";
import type { Language, TranslationBundle } from "../i18n";
import { interpolate } from "../i18n/localize";

interface HomeScreenProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  authenticated: boolean;
  hydrating: boolean;
  entryMode: "start_new" | "already_running";
  capitalFirewall: CapitalFirewallViewState | null;
  fallbackBusinessLimitInr: number;
  fallbackHouseholdReserveInr: number;
  completedTasks: Record<string, boolean>;
  showAllTasks: boolean;
  onToggleHideAmounts: () => void;
  onOpenMoneySafety: () => void;
  onOpenAuth: () => void;
  onOpenPreferences: () => void;
  onSelectFlow: (flow: FlowCardId) => void;
  onToggleTask: (taskId: string) => void;
  onToggleShowAllTasks: () => void;
  onCaptionUpdate: (caption: string) => void;
}

export function HomeScreen({
  t,
  language,
  silentMode,
  hideAmounts,
  authenticated,
  hydrating,
  entryMode,
  capitalFirewall,
  fallbackBusinessLimitInr,
  fallbackHouseholdReserveInr,
  completedTasks,
  showAllTasks,
  onToggleHideAmounts,
  onOpenMoneySafety,
  onOpenAuth,
  onOpenPreferences,
  onSelectFlow,
  onToggleTask,
  onToggleShowAllTasks,
  onCaptionUpdate,
}: HomeScreenProps) {
  // When authenticated and hydrated, show live server remaining_limit_inr (B2 reversal-aware).
  // While hydrating, avoid flashing stale/seed numbers.
  const businessValue = capitalFirewall?.hydrated
    ? capitalFirewall.remainingLimitInr
    : fallbackBusinessLimitInr;
  const reserveValue = capitalFirewall?.hydrated
    ? capitalFirewall.householdReserveInr
    : fallbackHouseholdReserveInr;

  const formatMoney = (val: number) => {
    if (hideAmounts) return "₹ ••••";
    if (authenticated && hydrating && !capitalFirewall?.hydrated) return "₹ —";
    return `₹${val.toLocaleString("en-IN")}`;
  };

  const budgetAriaLabel = hideAmounts
    ? t.home.maskedAriaBudget
    : `${t.businessBudgetLeft}: ₹${businessValue}`;
  const savingsAriaLabel = hideAmounts
    ? t.home.maskedAriaSavings
    : `${t.homeSavingsLabel}: ₹${reserveValue} ${t.homeSavingsSafe}`;

  const summaryVoiceText = hideAmounts
    ? t.home.summaryVoiceMasked
    : interpolate(t.home.summaryVoiceTemplate, {
        budgetLabel: t.businessBudgetLeft,
        budget: businessValue,
        savingsLabel: t.homeSavingsLabel,
        savings: reserveValue,
        safe: t.homeSavingsSafe,
      });

  const todayTasks = [
    { id: "task1", text: t.todaysStep1 },
    { id: "task2", text: t.todaysStep2 },
    { id: "task3", text: t.todaysStep3 },
    { id: "task4", text: t.todaysStep4 },
  ];
  const visibleTasks = showAllTasks ? todayTasks : todayTasks.slice(0, 3);

  return (
    <>
      {/* 1. Clean Money Summary Card */}
      <section
        data-testid="home-money-summary"
        aria-label={budgetAriaLabel}
        className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-inkMuted">{t.businessBudgetLeft}</p>
            <p
              data-testid="home-business-budget"
              data-amount="true"
              aria-label={budgetAriaLabel}
              className="mt-1 text-4xl font-extrabold tabular-nums text-ink"
            >
              {formatMoney(businessValue)}
            </p>
          </div>

          <ListenPill
            variant="icon"
            text={summaryVoiceText}
            ariaLabel={hideAmounts ? t.home.maskedAriaBudget : `${t.repeatAudio}: ${t.businessBudgetLeft}`}
            language={language}
            silentMode={silentMode}
            slowMode={true}
            onSpoken={onCaptionUpdate}
          />
        </div>

        {/* Protected Home Savings Shield Pill + One-tap Mask */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <span
            data-testid="home-savings-shield"
            aria-label={savingsAriaLabel}
            className="inline-flex items-center gap-1.5 rounded-full bg-primarySoft px-3.5 py-1.5 text-sm font-bold tabular-nums text-primary"
          >
            <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />
            <span>
              {t.homeSavingsLabel}: {formatMoney(reserveValue)} {t.homeSavingsSafe}
            </span>
          </span>

          <button
            type="button"
            data-testid="summary-mask-toggle"
            onClick={onToggleHideAmounts}
            aria-label={hideAmounts ? t.privacyShowAmounts : t.privacyHideAmounts}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-borderSubtle bg-surfaceSubtle px-3 py-1.5 text-sm font-semibold text-ink"
          >
            {hideAmounts ? (
              <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{hideAmounts ? t.privacyShowAmounts : "••••"}</span>
          </button>
        </div>

        {/* Quick Record Amount CTA + Auth/Privacy shortcuts */}
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            data-testid="open-money-safety"
            onClick={onOpenMoneySafety}
            className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover"
          >
            <IndianRupee className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            <span>{t.moneySafetyDemoBtn}</span>
          </button>

          <div className="flex gap-2">
            {!authenticated && (
              <button
                type="button"
                data-testid="home-signin-btn"
                onClick={onOpenAuth}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm font-bold text-ink hover:border-primary"
              >
                <LogIn className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{t.home.signInCta}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="home-preferences-btn"
              onClick={onOpenPreferences}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm font-bold text-ink hover:border-primary"
            >
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{t.home.preferencesBtn}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. 2×3 Illustrated Action Grid */}
      <SimpleModeGrid
        t={t}
        language={language}
        silentMode={silentMode}
        entryMode={entryMode}
        onSelectFlow={onSelectFlow}
        onCaptionUpdate={onCaptionUpdate}
      />

      {/* 3. Today's Next Step Card */}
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
            onSpoken={onCaptionUpdate}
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
                  onClick={() => onToggleTask(task.id)}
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
          onClick={onToggleShowAllTasks}
          className="mt-3 inline-flex min-h-[48px] items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm font-semibold text-primary"
        >
          <Volume2 className="sr-only" aria-hidden="true" />
          <span>{showAllTasks ? t.fewerSteps : t.moreSteps}</span>
        </button>
      </section>
    </>
  );
}
