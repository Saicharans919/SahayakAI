import {
  Compass,
  IndianRupee,
  Mic,
  Pencil,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";

import type { DomainPackConfig } from "../api/client";
import type { CoFounderSavedState } from "../app/coFounderStore";
import type { CapitalFirewallViewState } from "../app/SessionProvider";
import { F01UnderstandShell, type FounderOnboardingState } from "../features/f01_understand";
import { F02StartShell } from "../features/f02_start";
import { F03MoneyShell } from "../features/f03_money";
import { F04OperateShell } from "../features/f04_operate";
import { F05SupportShell } from "../features/f05_support";
import type { Language, TranslationBundle } from "../i18n";
import { formatInr, humanizePolicyOutcome } from "../i18n/humanize";

export type MyBusinessTabId = "plan" | "ledger" | "profit" | "schemes";

interface MyBusinessViewProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  authToken: string | null;
  practiceMode: boolean;
  founderName: string;
  domainPacks: DomainPackConfig[];
  activePack: DomainPackConfig;
  sliceFlags: Record<string, boolean>;
  onboarding: FounderOnboardingState;
  capitalFirewall: CapitalFirewallViewState | null;
  effectiveBusinessLimit: number;
  savedState: CoFounderSavedState;
  initialTab?: MyBusinessTabId;
  onUpdateOnboarding: React.Dispatch<React.SetStateAction<FounderOnboardingState>>;
  onSelectCategory: (category: DomainPackConfig["business_category"]) => void;
  onStartPractice100: () => void;
  onOpenMoneySafety: () => void;
  onPendingSyncChange: (count: number) => void;
  onAskCoFounder: () => void;
  onOpenVoiceDock: () => void;
  onCaptionUpdate: (caption: string) => void;
}

export function MyBusinessView({
  t,
  language,
  silentMode,
  hideAmounts,
  authToken,
  practiceMode,
  founderName,
  domainPacks,
  activePack,
  sliceFlags,
  onboarding,
  capitalFirewall,
  effectiveBusinessLimit,
  savedState,
  initialTab = "plan",
  onUpdateOnboarding,
  onSelectCategory,
  onStartPractice100,
  onOpenMoneySafety,
  onPendingSyncChange,
  onAskCoFounder,
  onOpenVoiceDock,
  onCaptionUpdate,
}: MyBusinessViewProps) {
  const mb = t.myBusiness;
  const [activeTab, setActiveTab] = useState<MyBusinessTabId>(initialTab);
  const [manualPlanOpen, setManualPlanOpen] = useState(false);

  const tabs: Array<{ id: MyBusinessTabId; label: string; icon: typeof ShieldCheck }> = [
    { id: "plan", label: mb.tabPlan, icon: ShieldCheck },
    { id: "ledger", label: mb.tabLedger, icon: ReceiptText },
    { id: "profit", label: mb.tabProfit, icon: TrendingUp },
    { id: "schemes", label: mb.tabSchemes, icon: Compass },
  ];

  const plan = savedState.approvedPlan;
  const businessBudgetValue = plan
    ? plan.businessLimitInr
    : capitalFirewall?.hydrated
      ? capitalFirewall.remainingLimitInr
      : effectiveBusinessLimit;
  const reserveValue = plan
    ? plan.householdReserveInr
    : capitalFirewall?.hydrated
      ? capitalFirewall.householdReserveInr
      : onboarding.householdReserveInr;

  const fmt = (val: number) => formatInr(val, { hideAmounts, showDecimals: false });

  return (
    <div data-testid="my-business-view" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-extrabold text-ink">{mb.title}</h1>
          <p className="text-sm text-inkMuted">{mb.subtitle}</p>
        </div>
        <button
          type="button"
          data-testid="nav-speak"
          onClick={onOpenVoiceDock}
          aria-label={t.navSpeak}
          className="inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-2xl bg-voiceAccent px-4 py-2 text-sm font-bold text-voiceAccentInk transition-colors hover:bg-voiceAccentHover"
        >
          <Mic className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
          <span>{t.navSpeak}</span>
        </button>
      </div>

      {/* 4 Clean Sub-Tabs (all >= 48px) */}
      <div
        role="tablist"
        aria-label={mb.title}
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`biz-tab-${id}`}
              onClick={() => setActiveTab(id)}
              className={`flex min-h-[52px] items-center justify-center gap-1.5 rounded-2xl border px-3 py-2 text-center text-sm font-bold transition-colors ${
                active
                  ? "border-primary bg-primarySoft text-primary"
                  : "border-borderStrong bg-surfaceRaised text-ink hover:border-primary"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />
              <span className="leading-tight">{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MY PLAN & SAFE CASH */}
      {activeTab === "plan" && (
        <div className="space-y-4">
          <section
            data-testid="home-money-summary"
            className="space-y-3 rounded-2xl border border-borderStrong bg-surfaceRaised p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-inkMuted">{t.businessBudgetLeft}</p>
                <p
                  data-testid="home-business-budget"
                  data-amount="true"
                  className="mt-0.5 text-4xl font-extrabold tabular-nums text-ink"
                >
                  {fmt(businessBudgetValue)}
                </p>
              </div>
              <span
                data-testid="home-savings-shield"
                className="inline-flex items-center gap-1.5 rounded-full bg-primarySoft px-3.5 py-1.5 text-sm font-bold tabular-nums text-primary"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {t.homeSavingsLabel}: {fmt(reserveValue)} {t.homeSavingsSafe}
                </span>
              </span>
            </div>

            {plan ? (
              <div
                data-testid="approved-business-plan-card"
                className="space-y-2 rounded-xl border border-primary bg-primarySoft/30 p-3.5"
              >
                <p className="text-xs font-bold text-primary">{mb.approvedPlanHeading}</p>
                <p className="text-lg font-extrabold text-ink">{plan.offeringName}</p>
                <p className="text-sm font-semibold text-inkMuted" data-amount="true">
                  {t.cofounder.dailyProfitRange}:{" "}
                  {hideAmounts
                    ? "₹ ••••"
                    : `${fmt(plan.expectedDailyProfitMinInr)}–${fmt(plan.expectedDailyProfitMaxInr)}`}
                </p>
                {plan.firstThreeSteps.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
                    {plan.firstThreeSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-borderSubtle bg-canvas p-3.5">
                <p className="text-sm font-medium text-inkMuted">{mb.noPlanYet}</p>
                <button
                  type="button"
                  onClick={onAskCoFounder}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk hover:bg-primaryHover"
                >
                  <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{mb.askCoFounderBtn}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              data-testid="biz-manual-edit-plan"
              aria-expanded={manualPlanOpen}
              onClick={() => setManualPlanOpen((v) => !v)}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink hover:border-primary"
            >
              <Pencil className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{manualPlanOpen ? mb.hideManualBtn : mb.editManuallyBtn}</span>
            </button>
          </section>

          {manualPlanOpen && (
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
          )}
        </div>
      )}

      {/* TAB 2: DAILY LEDGER & CREDIT */}
      {activeTab === "ledger" && (
        <div className="space-y-4">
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
                    <span className="font-bold text-primary">{entry.localizedActionLabel}</span>
                    <p className="truncate font-semibold text-ink">{entry.item || entry.note}</p>
                  </div>
                  <p data-amount="true" className="shrink-0 text-base font-extrabold tabular-nums text-ink">
                    {fmt(entry.amountInr)}
                  </p>
                </div>
              ))}
            </section>
          )}

          <F04OperateShell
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
        </div>
      )}

      {/* TAB 3: PROFIT CHECK */}
      {activeTab === "profit" && (
        <div className="space-y-4">
          {savedState.profitChecks.length > 0 && (
            <section className="space-y-2 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
              <h2 className="text-base font-extrabold text-ink">{mb.latestProfitHeading}</h2>
              {savedState.profitChecks.slice(0, 3).map((chk) => (
                <div
                  key={chk.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary bg-primarySoft/35 px-3.5 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-extrabold text-ink">{chk.scenarioName}</p>
                    <p className="text-inkMuted" data-amount="true">
                      {hideAmounts
                        ? "₹ ••••"
                        : `${chk.unitsPerDay} × ${fmt(chk.sellingPriceInr)} (cost ${fmt(chk.unitCostInr)})`}
                    </p>
                  </div>
                  <p data-amount="true" className="text-xl font-extrabold tabular-nums text-primary">
                    {fmt(chk.actualProfitInr)}
                  </p>
                </div>
              ))}
            </section>
          )}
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
          />
        </div>
      )}

      {/* TAB 4: SCHEMES & LOCAL HELP */}
      {activeTab === "schemes" && (
        <div className="space-y-4">
          {savedState.checkedSchemes.length > 0 && (
            <section className="space-y-2 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
              <h2 className="text-base font-extrabold text-ink">{mb.latestSchemesHeading}</h2>
              {savedState.checkedSchemes.slice(0, 5).map((s) => (
                <div
                  key={s.rule_code}
                  className="rounded-xl border border-borderSubtle bg-canvas px-3.5 py-2.5 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-ink">{s.scheme_name}</span>
                    <span className="rounded-full bg-primarySoft px-2.5 py-0.5 text-xs font-bold text-primary">
                      {humanizePolicyOutcome(s.outcome, language)}
                    </span>
                  </div>
                  <p className="mt-1 text-inkMuted">{s.summary}</p>
                </div>
              ))}
            </section>
          )}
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
            onboarding={onboarding}
            businessLimitInr={effectiveBusinessLimit}
            onCaptionUpdate={onCaptionUpdate}
          />
        </div>
      )}
    </div>
  );
}
