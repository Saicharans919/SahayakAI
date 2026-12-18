import {
  AlertTriangle,
  BookOpenCheck,
  Calculator,
  Gauge,
  HelpCircle,
  Save,
  TrendingDown,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { apiClient, type DomainPackConfig, type WhatIfResponse } from "../../api/client";
import { ListenPill } from "../../components/ListenPill";
import type { Language, TranslationBundle } from "../../i18n";

interface F03MoneyProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  authToken: string | null;
  domainPack: DomainPackConfig;
  sliceFlags: Record<string, boolean>;
  businessLimitInr: number;
  dailyHours: number;
  onCaptionUpdate: (caption: string) => void;
}

export function F03MoneyShell({
  t,
  language,
  silentMode,
  hideAmounts,
  authToken,
  domainPack,
  sliceFlags,
  businessLimitInr,
  dailyHours,
  onCaptionUpdate,
}: F03MoneyProps) {
  const isTe = language === "te";
  const unitLabel = domainPack.unit_labels[language] ?? domainPack.unit_label;
  const teachBackEnabled = sliceFlags.ENABLE_TEACH_BACK !== false;

  const [priceInr, setPriceInr] = useState(
    Number(domainPack.default_economics.selling_price_per_unit_inr || 100),
  );
  const [unitCostInr, setUnitCostInr] = useState(
    Number(domainPack.default_economics.direct_cost_per_unit_inr || 70),
  );
  const [dailyUnits, setDailyUnits] = useState(domainPack.default_economics.daily_units || 10);
  const [hours, setHours] = useState(dailyHours);
  const [shock20, setShock20] = useState(false);
  const [cancelledUnits, setCancelledUnits] = useState(0);
  const [postShopCommitted, setPostShopCommitted] = useState(false);
  const [customerAdvanceInr, setCustomerAdvanceInr] = useState(200);
  const [ownerDrawInr, setOwnerDrawInr] = useState(150);
  const [supplierCreditInr, setSupplierCreditInr] = useState(0);
  const [liveResult, setLiveResult] = useState<WhatIfResponse | null>(null);
  const [savedNotice, setSavedNotice] = useState("");
  const [teachBackState, setTeachBackState] = useState<
    "idle" | "correct" | "wrong" | "skipped" | "simpler"
  >("idle");
  const [teachBackFeedbackLive, setTeachBackFeedbackLive] = useState<string | null>(null);

  useEffect(() => {
    setPriceInr(Number(domainPack.default_economics.selling_price_per_unit_inr || 100));
    setUnitCostInr(Number(domainPack.default_economics.direct_cost_per_unit_inr || 70));
    setDailyUnits(domainPack.default_economics.daily_units || 10);
    setLiveResult(null);
  }, [domainPack]);

  const calc = useMemo(() => {
    const effectiveUnitCost = shock20 ? Math.round(unitCostInr * 1.2) : unitCostInr;
    const requestedFulfilled = Math.max(0, dailyUnits - cancelledUnits);
    const fulfilledUnits =
      domainPack.economic_archetype === "service_time" && hours > 0
        ? Math.min(requestedFulfilled, Math.floor(hours / 0.5))
        : requestedFulfilled;
    const revenue = fulfilledUnits * priceInr;
    const billedUnits = postShopCommitted && cancelledUnits > 0 ? dailyUnits : fulfilledUnits;
    const totalCost = billedUnits * effectiveUnitCost;
    const actualProfit = revenue - totalCost;
    const cashOnHand = revenue + customerAdvanceInr - totalCost - ownerDrawInr + supplierCreditInr;
    const zeroHourGuard = hours <= 0;
    const hourlyPay = zeroHourGuard ? null : Number((actualProfit / hours).toFixed(2));
    const wcNeeded = Math.max(0, totalCost - supplierCreditInr);
    const turnover =
      domainPack.economic_archetype === "buy_resell" && wcNeeded > 0
        ? Number((revenue / wcNeeded).toFixed(2))
        : null;
    const capitalRatio =
      businessLimitInr > 0 ? Math.min(100, Math.round((wcNeeded / businessLimitInr) * 100)) : 100;

    return {
      effectiveUnitCost,
      fulfilledUnits,
      revenue,
      totalCost,
      actualProfit,
      cashOnHand,
      zeroHourGuard,
      hourlyPay,
      turnover,
      capitalRatio,
    };
  }, [
    businessLimitInr,
    cancelledUnits,
    customerAdvanceInr,
    dailyUnits,
    domainPack.economic_archetype,
    hours,
    ownerDrawInr,
    postShopCommitted,
    priceInr,
    shock20,
    supplierCreditInr,
    unitCostInr,
  ]);

  const displayProfit = liveResult ? Number(liveResult.actual_profit_inr) : calc.actualProfit;
  const displayCash = liveResult ? Number(liveResult.cash_on_hand_inr) : calc.cashOnHand;
  const displayHourly = liveResult
    ? liveResult.hourly_earnings_inr === null
      ? null
      : Number(liveResult.hourly_earnings_inr)
    : calc.hourlyPay;
  const displayZeroGuard = liveResult ? liveResult.zero_hour_guard_triggered : calc.zeroHourGuard;

  const fmt = (val: number) =>
    hideAmounts ? "₹ ••••" : `${val < 0 ? "-" : ""}₹${Math.abs(val).toLocaleString("en-IN")}`;

  async function syncWhatIfToBackend(overrides?: {
    shockPct?: string;
    cancelled?: number;
    postShop?: boolean;
    hoursOverride?: number;
  }) {
    if (!authToken) return;
    const shockVal = overrides?.shockPct ?? (shock20 ? "20" : "0");
    const cancelledVal = overrides?.cancelled ?? cancelledUnits;
    const postShopVal = overrides?.postShop ?? postShopCommitted;
    const hrsVal = overrides?.hoursOverride ?? hours;
    try {
      const resp = await apiClient.runWhatIf(
        {
          scenario_name: `${domainPack.business_category} Check`,
          scenario_type: "what_if",
          business_category: domainPack.business_category,
          economic_archetype: domainPack.economic_archetype,
          unit_label: domainPack.unit_label,
          selling_price_per_meal_inr: String(priceInr),
          ingredient_cost_per_meal_inr: String(unitCostInr),
          daily_meals: dailyUnits,
          founder_hours_per_day: String(hrsVal),
          hours_per_unit: domainPack.economic_archetype === "service_time" ? "1.00" : "0.50",
          wastage_percent: String(domainPack.default_economics.wastage_percent ?? "5"),
          fixed_daily_overhead_inr: String(
            domainPack.default_economics.fixed_daily_overhead_inr ?? "0",
          ),
          ingredient_cost_shock_percent: shockVal,
          cancelled_orders: cancelledVal,
          ingredients_already_purchased: postShopVal,
          customer_advances_inr: String(customerAdvanceInr),
          credit_sales_unpaid_inr: "0",
          supplier_credit_payable_inr: String(supplierCreditInr),
          owner_draw_inr: String(ownerDrawInr),
          proposed_monthly_emi_inr: "0",
          recoverable_ingredient_value_inr: "0",
        },
        authToken,
      );
      setLiveResult(resp);
      setSavedNotice(isTe ? "మీ లెక్క సేవ్ అయింది ✓" : "Calculation saved ✓");
    } catch {
      // Keep local fallback
    }
  }

  async function handleTeachBack(
    action: "answer" | "skip" | "explain_simpler",
    selectedOption?: string,
  ) {
    if (action === "skip") setTeachBackState("skipped");
    else if (action === "explain_simpler") setTeachBackState("simpler");
    else setTeachBackState(selectedOption === "liability" ? "correct" : "wrong");

    if (authToken) {
      try {
        const res = await apiClient.submitTeachBack(
          {
            scenario_id: liveResult?.scenario_id,
            business_category: domainPack.business_category,
            action,
            selected_option: selectedOption,
          },
          authToken,
        );
        setTeachBackFeedbackLive(isTe ? res.explanation_te : res.explanation_en);
      } catch {
        setTeachBackFeedbackLive(null);
      }
    }
  }

  const summaryLocal =
    liveResult?.explanation_te ??
    `${calc.fulfilledUnits} ${unitLabel} ఆదాయం ₹${calc.revenue}, ఖర్చు ₹${calc.totalCost}, నికర ${
      calc.actualProfit >= 0 ? "లాభం" : "నష్టం"
    } ₹${Math.abs(calc.actualProfit)}. చేతిలో నగదు ₹${calc.cashOnHand}.`;

  return (
    <div className="space-y-4" data-testid="f03-flow">
      {/* Header Card */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <Calculator className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink">{t.cards.f03.title}</h2>
            <p className="text-sm text-inkMuted">{t.cards.f03.desc}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {authToken && (
            <button
              type="button"
              data-testid="f03-save-scenario-btn"
              onClick={() => void syncWhatIfToBackend()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk"
            >
              <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isTe ? "లెక్క సేవ్ చేయి" : "Save"}</span>
            </button>
          )}
          <ListenPill
            text={summaryLocal}
            label={t.repeatAudio}
            ariaLabel={`${t.repeatAudio}: ${t.cards.f03.title}`}
            language={language}
            silentMode={silentMode}
            slowMode={true}
            onSpoken={onCaptionUpdate}
          />
        </div>
      </div>

      {savedNotice && (
        <div role="status" className="text-sm font-bold text-primary">
          {savedNotice}
        </div>
      )}

      {/* Key Numbers: Real Profit, Cash in Hand, Hourly Pay */}
      <section className="space-y-3">
        <div className="rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
          <div className="text-sm font-bold text-primary">{t.flows.f03.profitLabel}</div>
          <div
            data-testid="f03-actual-profit"
            data-amount="true"
            className={`mt-1 text-3xl font-extrabold tabular-nums ${
              displayProfit < 0 ? "text-danger" : "text-primary"
            }`}
          >
            {fmt(displayProfit)}
          </div>
          <p className="mt-1 text-sm tabular-nums text-inkMuted">
            {isTe
              ? `ఆదాయం ₹${calc.revenue} − ఖర్చు ₹${calc.totalCost} (₹${calc.effectiveUnitCost}/${unitLabel})`
              : `Sales ₹${calc.revenue} − Cost ₹${calc.totalCost} (₹${calc.effectiveUnitCost}/${unitLabel})`}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
            <div className="text-sm font-semibold text-inkMuted">{t.flows.f03.cashLabel}</div>
            <div
              data-testid="f03-cash-on-hand"
              data-amount="true"
              className="mt-1 text-2xl font-extrabold tabular-nums text-ink"
            >
              {fmt(displayCash)}
            </div>
            <p className="mt-1 text-sm tabular-nums text-inkMuted">
              {isTe
                ? `అడ్వాన్స్ ₹${customerAdvanceInr} − ఇంటి ఖర్చు ₹${ownerDrawInr}`
                : `Advance ₹${customerAdvanceInr} − Home ₹${ownerDrawInr}`}
            </p>
          </div>

          <div className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
            <div className="text-sm font-semibold text-inkMuted">
              {t.flows.f03.hourlyPayLabel} ({hours}h)
            </div>
            <div
              data-testid="f03-hourly-pay"
              data-amount="true"
              className="mt-1 text-2xl font-extrabold tabular-nums text-ink"
            >
              {displayZeroGuard || displayHourly === null
                ? isTe
                  ? "0 గం"
                  : "0 hr"
                : `${fmt(displayHourly)}/hr`}
            </div>
            <p className="mt-1 text-sm text-inkMuted">
              {isTe ? "మీ శ్రమ విలువ" : "Pay per work hour"}
            </p>
          </div>
        </div>
      </section>

      {/* Quick Cost & Order Checks */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <h3 className="text-base font-bold text-ink">{t.flows.f03.inputsHeading}</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="toggle-cost-shock-20"
            aria-pressed={shock20}
            onClick={() => {
              const next = !shock20;
              setShock20(next);
              setLiveResult(null);
              void syncWhatIfToBackend({ shockPct: next ? "20" : "0" });
            }}
            className={`inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              shock20
                ? "border-accent bg-practiceBg text-practiceInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            <TrendingDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.flows.f03.shockBtn}</span>
          </button>

          <button
            type="button"
            data-testid="btn-cancel-4-preshop"
            onClick={() => {
              setCancelledUnits(4);
              setPostShopCommitted(false);
              setShock20(false);
              setLiveResult(null);
              void syncWhatIfToBackend({ cancelled: 4, postShop: false, shockPct: "0" });
            }}
            className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              cancelledUnits === 4 && !postShopCommitted
                ? "border-primary bg-primary text-primaryInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {isTe ? "4 రద్దు (కొనే ముందు)" : "4 Cancelled Before Buying"}
          </button>

          <button
            type="button"
            data-testid="btn-cancel-4-postshop"
            onClick={() => {
              setCancelledUnits(4);
              setPostShopCommitted(true);
              setShock20(false);
              setLiveResult(null);
              void syncWhatIfToBackend({ cancelled: 4, postShop: true, shockPct: "0" });
            }}
            className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              cancelledUnits === 4 && postShopCommitted
                ? "border-danger bg-dangerSoft text-dangerInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {isTe ? "4 రద్దు (కొన్న తర్వాత)" : "4 Cancelled After Buying"}
          </button>

          <button
            type="button"
            data-testid="btn-zero-hours"
            onClick={() => {
              const nextHrs = hours === 0 ? dailyHours || 4 : 0;
              setHours(nextHrs);
              setLiveResult(null);
              void syncWhatIfToBackend({ hoursOverride: nextHrs });
            }}
            className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-bold text-ink"
          >
            {hours === 0
              ? isTe
                ? `మళ్లీ ${dailyHours || 4} గం`
                : `Back to ${dailyHours || 4}h`
              : isTe
                ? "0 గంటలు చూడు"
                : "Try 0 Hours"}
          </button>

          <button
            type="button"
            onClick={() => {
              setCancelledUnits(0);
              setPostShopCommitted(false);
              setShock20(false);
              setHours(dailyHours || 4);
              setCustomerAdvanceInr(200);
              setOwnerDrawInr(150);
              setSupplierCreditInr(0);
              setLiveResult(null);
            }}
            className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-semibold text-inkMuted"
          >
            {isTe ? "రీసెట్" : "Reset"}
          </button>
        </div>

        {domainPack.economic_archetype === "buy_resell" && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold text-inkMuted">
              {isTe ? "సప్లయర్ క్రెడిట్:" : "Supplier Credit:"}
            </span>
            <button
              type="button"
              onClick={() => setSupplierCreditInr((v) => (v === 0 ? 500 : 0))}
              className="min-h-[44px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2 font-bold tabular-nums text-ink"
            >
              {supplierCreditInr > 0 ? "₹500 Credit On ✓" : "+₹500 Credit"}
            </button>
            {calc.turnover !== null && (
              <span className="font-bold tabular-nums text-primary">{calc.turnover}x turnover</span>
            )}
          </div>
        )}
      </section>

      {/* Budget Used Bar */}
      <section className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
          <span className="flex items-center gap-2 text-ink">
            <Gauge className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>{isTe ? "వ్యాపార బడ్జెట్ వినియోగం" : "Business Budget Used"}</span>
          </span>
          <span className="tabular-nums text-primary">
            {fmt(calc.totalCost)} / {fmt(businessLimitInr)} ({calc.capitalRatio}%)
          </span>
        </div>
        <div className="h-3.5 w-full overflow-hidden rounded-full bg-surfaceSubtle">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${calc.capitalRatio}%` }}
          />
        </div>
        {displayProfit < 0 && (
          <p className="flex items-start gap-2 text-sm font-bold text-danger">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {isTe
                ? "సరుకులు కొన్న తర్వాత ఆర్డర్లు రద్దయ్యాయి కాబట్టి నష్టం వచ్చింది."
                : "Orders were cancelled after buying stock, causing a loss."}
            </span>
          </p>
        )}
      </section>

      {/* Quick Optional Check */}
      {teachBackEnabled && (
        <section
          data-testid="teach-back-card"
          className="space-y-3 rounded-2xl border border-accent bg-surfaceRaised p-4"
        >
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: "var(--tint-marigold-bg)", color: "var(--tint-marigold-fg)" }}
            >
              <BookOpenCheck className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h3 className="text-base font-bold text-ink">{t.flows.f03.teachBackHeading}</h3>
          </div>
          <p className="text-base font-medium text-ink">
            {isTe
              ? `కస్టమర్ ముందుగా ఇచ్చిన ₹200 అడ్వాన్స్ మీ లాభమా, లేక ${unitLabel} ఇచ్చే వరకు మీ బాధ్యతా?`
              : `Is a customer's ₹200 advance already your profit, or money you still owe until you deliver the ${unitLabel}?`}
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="tb-answer-liability"
              onClick={() => void handleTeachBack("answer", "liability")}
              className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk"
            >
              {isTe ? "ఇచ్చే వరకు నా బాధ్యత" : "Still owed until delivered"}
            </button>
            <button
              type="button"
              data-testid="tb-answer-wrong-profit"
              onClick={() => void handleTeachBack("answer", "profit")}
              className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink"
            >
              {isTe ? "ఇప్పటికే నా లాభం" : "Already my profit"}
            </button>
            <button
              type="button"
              data-testid="tb-explain-simpler"
              onClick={() => void handleTeachBack("explain_simpler")}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-2.5 text-sm font-semibold text-ink"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>{isTe ? "సులభంగా చెప్పు" : "Explain Simply"}</span>
            </button>
            <button
              type="button"
              data-testid="tb-skip"
              onClick={() => void handleTeachBack("skip")}
              className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-2.5 text-sm font-semibold text-inkMuted"
            >
              {isTe ? "దాటవేయి" : "Skip"}
            </button>
          </div>

          {teachBackState !== "idle" && (
            <div
              role="status"
              data-testid="teach-back-feedback"
              className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm font-semibold text-ink"
            >
              {teachBackFeedbackLive ??
                (teachBackState === "correct"
                  ? isTe
                    ? "సరిగ్గా చెప్పారు! సేవ/వస్తువు ఇచ్చిన తర్వాతే అడ్వాన్స్ ఆదాయం అవుతుంది."
                    : "Right! An advance becomes income only after delivery."
                  : teachBackState === "skipped"
                    ? isTe
                      ? "సరే, మీరు కొనసాగవచ్చు."
                      : "Skipped — continue anytime."
                    : isTe
                      ? "కస్టమర్ రద్దు చేస్తే ఆ ₹200 తిరిగి ఇవ్వాలి — అందుకే అందించే వరకు అది మన బాధ్యత."
                      : "If the customer cancels, you must return that ₹200 — so it is not profit yet.")}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
