import {
  BookOpen,
  Compass,
  IndianRupee,
  Pencil,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";

import type { DomainPackConfig } from "../api/client";
import type { CoFounderSavedState } from "../app/coFounderStore";
import { useSession, type CapitalFirewallViewState } from "../app/SessionProvider";
import { F01UnderstandShell, type FounderOnboardingState } from "../features/f01_understand";
import { F02StartShell } from "../features/f02_start";
import { F03MoneyShell } from "../features/f03_money";
import { F04OperateShell } from "../features/f04_operate";
import { F05SupportShell } from "../features/f05_support";
import type { Language, TranslationBundle } from "../i18n";
import { formatInr, humanizePolicyOutcome } from "../i18n/humanize";

export type MyBusinessTabId = "plan" | "ledger" | "profit" | "schemes";

// Dedicated internal build opt-in: no registry/bootstrap, location or storage override.
const LedgerCashClose = import.meta.env.VITE_ENABLE_LEDGER_CASH_CLOSE_PREVIEW === "true"
  ? lazy(() => import("../features/f04_operate/cash-close"))
  : null;

const WeeklyReviewPreview = import.meta.env.VITE_ENABLE_WEEKLY_SALES_REVIEW_PREVIEW === "true"
  ? lazy(() => import("../features/weekly_sales_review"))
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
  initialTab?: MyBusinessTabId;
  onUpdateOnboarding: React.Dispatch<React.SetStateAction<FounderOnboardingState>>;
  onSelectCategory: (category: DomainPackConfig["business_category"]) => void;
  onStartPractice100: () => void;
  onOpenMoneySafety: () => void;
  onPendingSyncChange: (count: number) => void;
  onAskCoFounder: () => void;
  onCaptionUpdate: (caption: string) => void;
}

export function MyBusinessView({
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
  onUpdateOnboarding,
  onSelectCategory,
  onStartPractice100,
  onOpenMoneySafety,
  onPendingSyncChange,
  onAskCoFounder,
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
  // A saved plan is an allocation, never evidence of today's remaining balance.
  const confirmed = capitalFirewall?.hydrated === true;
  const businessBudgetValue = confirmed ? capitalFirewall.remainingLimitInr : plan?.businessLimitInr;
  const reserveValue = confirmed ? capitalFirewall.householdReserveInr : plan?.householdReserveInr;
  const plannedLabel = { te: "ప్రణాళికలో కేటాయించిన మొత్తం", hi: "योजना में तय रकम", en: "Planned allocation", kn: "ಯೋಜನೆಯ ಮೊತ್ತ", ta: "திட்ட ஒதுக்கீடு", ml: "പദ്ധതി വിഹിതം" }[language];
  const notSet = { te: "ఇంకా నిర్ణయించలేదు", hi: "अभी तय नहीं", en: "Not set yet", kn: "ಇನ್ನೂ ನಿಗದಿಯಾಗಿಲ್ಲ", ta: "இன்னும் முடிவாகவில்லை", ml: "ഇനിയും തീരുമാനിച്ചിട്ടില്ല" }[language];
  const selectedTitle = tabs.find((tab) => tab.id === activeTab)!.label;
  const hiddenPanel = <p className="daybook-private-note">{t.home.summaryVoiceMasked}</p>;
  const fmt = (val?: number) => hideAmounts ? "••••" : val == null ? notSet : formatInr(val, { showDecimals: !Number.isInteger(val) });

  return (
    <div data-testid="my-business-view" className="daybook-business">
      <header className="daybook-mast">
        <span className="daybook-symbol" aria-hidden="true"><BookOpen /></span>
        <div><h1>{mb.title}</h1><p>{mb.subtitle}</p></div>
      </header>
      <div className="daybook-business-layout">
        <aside className="daybook-folio" data-testid="home-money-summary" aria-label={t.homeSavingsLabel}>
          <p className="daybook-eyebrow">{confirmed ? t.businessBudgetLeft : plannedLabel}</p>
          <p data-testid="home-business-budget" data-amount="true" className="daybook-total">{fmt(businessBudgetValue)}</p>
          <div className="daybook-reserve" data-testid="home-savings-shield">
            <ShieldCheck aria-hidden="true" /><div><p>{t.homeSavingsLabel}</p><strong data-amount="true">{fmt(reserveValue)}</strong></div>
          </div>
          <button type="button" className="daybook-ask" onClick={onAskCoFounder}>
            <Sparkles aria-hidden="true" />{mb.askCoFounderBtn}
          </button>
        </aside>
        <div className="daybook-content">
      {/* 4 Clean Sub-Tabs (all >= 48px) */}
      <div
        role="tablist"
        aria-label={mb.title}
        className="daybook-tabs grid min-w-0 max-w-full grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {tabs.map(({ id, label, icon: Icon }) => {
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
                const index = tabs.findIndex((tab) => tab.id === id);
                const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
                  event.key === "ArrowRight" ? (index + 1) % tabs.length :
                  event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : -1;
                if (next < 0) return;
                event.preventDefault();
                setActiveTab(tabs[next].id);
                document.getElementById(`business-tab-${tabs[next].id}`)?.focus();
              }}
              data-testid={`biz-tab-${id}`}
              onClick={() => setActiveTab(id)}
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
      </div>

      <div role="tabpanel" id={`business-panel-${activeTab}`} aria-labelledby={`business-tab-${activeTab}`} className="daybook-panel">
      <h2 className="daybook-section-heading">{selectedTitle}</h2>
      {/* TAB 1: MY PLAN & SAFE CASH */}
      {activeTab === "plan" && (
        <div className="space-y-4">
          <section className="daybook-paper space-y-3">
            {plan ? (
              <div
                data-testid="approved-business-plan-card"
                className="space-y-2 rounded-xl border border-primary bg-primarySoft/30 p-3.5"
              >
                <p className="text-xs font-bold text-primary">{mb.approvedPlanHeading}</p>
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
                <p className="text-sm font-medium text-inkMuted">{mb.noPlanYet}</p>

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

          {manualPlanOpen && hideAmounts && hiddenPanel}
          {manualPlanOpen && !hideAmounts && (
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

          {LedgerCashClose !== null && cashCloseOwnerAllowed && authToken && !practiceMode && !hideAmounts &&
            (language === "te" || language === "hi" || language === "en") && (
            <Suspense fallback={null}>
              <LedgerCashClose locale={language} hideAmounts={hideAmounts} />
            </Suspense>
          )}

          {hideAmounts ? hiddenPanel : (
          <F04OperateShell
            privateCustomerOfferSlot
            privateRepeatCustomerReviewSlot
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
          )}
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
                    <p className="font-extrabold text-ink">{hideAmounts ? mb.tabProfit : chk.scenarioName}</p>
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
          />
          )}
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
                    <span className="font-bold text-ink">{hideAmounts ? mb.tabSchemes : s.scheme_name}</span>
                    <span className="rounded-full bg-primarySoft px-2.5 py-0.5 text-xs font-bold text-primary">
                      {humanizePolicyOutcome(s.outcome, language)}
                    </span>
                  </div>
                  <p className="mt-1 text-inkMuted">{hideAmounts ? t.home.summaryVoiceMasked : s.summary}</p>
                </div>
              ))}
            </section>
          )}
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
            onboarding={onboarding}
            businessLimitInr={effectiveBusinessLimit}
            onCaptionUpdate={onCaptionUpdate}
          />
          )}
        </div>
      )}
      </div></div></div>
    </div>
  );
}
