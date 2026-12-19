import { ArrowRight, IndianRupee, LogIn, ShieldCheck } from "lucide-react";

import type { CapitalFirewallViewState } from "../app/SessionProvider";
import { ListenPill } from "../components/ListenPill";
import { SimpleModeGrid, type FlowCardId } from "../components/SimpleModeGrid";
import type { Language, TranslationBundle } from "../i18n";
import { formatInr } from "../i18n/humanize";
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
  onOpenMoneySafety: () => void;
  onOpenAuth: () => void;
  onSelectFlow: (flow: FlowCardId | "bill") => void;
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
  onOpenMoneySafety,
  onOpenAuth,
  onSelectFlow,
  onCaptionUpdate,
}: HomeScreenProps) {
  const businessValue = capitalFirewall?.hydrated
    ? capitalFirewall.remainingLimitInr
    : fallbackBusinessLimitInr;
  const reserveValue = capitalFirewall?.hydrated
    ? capitalFirewall.householdReserveInr
    : fallbackHouseholdReserveInr;

  const formatMoney = (val: number) => {
    if (hideAmounts) return "₹ ••••";
    if (authenticated && hydrating && !capitalFirewall?.hydrated) return "₹ —";
    return formatInr(val, { showDecimals: false });
  };

  const budgetAriaLabel = hideAmounts
    ? t.home.maskedAriaBudget
    : `${t.businessBudgetLeft}: ${formatInr(businessValue, { showDecimals: false })}`;
  const savingsAriaLabel = hideAmounts
    ? t.home.maskedAriaSavings
    : `${t.homeSavingsLabel}: ${formatInr(reserveValue, { showDecimals: false })} ${t.homeSavingsSafe}`;

  const summaryVoiceText = hideAmounts
    ? t.home.summaryVoiceMasked
    : interpolate(t.home.summaryVoiceTemplate, {
        budgetLabel: t.businessBudgetLeft,
        budget: businessValue,
        savingsLabel: t.homeSavingsLabel,
        savings: reserveValue,
        safe: t.homeSavingsSafe,
      });

  return (
    <div className="space-y-4">
      {/* 1. Today's Safe Budget Card (calm, single Listen button, zero duplicate Hide toggle) */}
      <section
        data-testid="home-money-summary"
        aria-label={budgetAriaLabel}
        className="rounded-2xl border border-borderStrong bg-surfaceRaised p-5"
      >
        <div className="flex items-start justify-between gap-3">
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
            hideAmounts={hideAmounts}
            onSpoken={onCaptionUpdate}
          />
        </div>

        <div className="mt-3">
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
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            data-testid="open-money-safety"
            onClick={onOpenMoneySafety}
            className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover"
          >
            <IndianRupee className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            <span>{t.moneySafetyDemoBtn}</span>
          </button>

          {!authenticated && (
            <button
              type="button"
              data-testid="home-signin-btn"
              onClick={onOpenAuth}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink hover:border-primary"
            >
              <LogIn className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{t.home.signInCta}</span>
            </button>
          )}
        </div>
      </section>

      {/* 2. Calm 2x2 Primary Task Grid + 3 Compact Shortcuts */}
      <SimpleModeGrid
        t={t}
        language={language}
        silentMode={silentMode}
        entryMode={entryMode}
        onSelectFlow={onSelectFlow}
        onCaptionUpdate={onCaptionUpdate}
      />

      {/* 3. Single Concise Today's Next Step Card */}
      <section data-testid="todays-next-steps">
        <button
          type="button"
          onClick={() => onSelectFlow("f04")}
          className="flex min-h-[64px] w-full items-center justify-between gap-3 rounded-2xl border border-borderSubtle bg-surfaceRaised px-4 py-3.5 text-left transition-colors hover:border-primary"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-primary">{t.todaysStepsTitle}</p>
            <p className="text-base font-bold text-ink">{t.todaysStep2}</p>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}
