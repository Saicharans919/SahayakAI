import {
  AlertTriangle,
  BookOpenCheck,
  Calculator,
  Gauge,
  HelpCircle,
  Save,
  TrendingDown,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  apiClient,
  type DomainPackConfig,
  type FinancialScenarioSummary,
  type WhatIfResponse,
} from "../../api/client";
import { ListenPill } from "../../components/ListenPill";
import { toBcp47Language, type Language, type TranslationBundle } from "../../i18n";
import { interpolate, pickLocalized } from "../../i18n/localize";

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

function formatDecimalString(raw: string | null | undefined, hideAmounts: boolean): string {
  if (hideAmounts) return "₹ ••••";
  if (raw === null || raw === undefined || raw === "") return "—";
  const num = Number(raw);
  if (!Number.isFinite(num)) return `₹${raw}`;
  const rounded = raw.replace(/\.00$/, "");
  const sign = num < 0 ? "-" : "";
  const absStr = rounded.replace(/^-/, "");
  return `${sign}₹${absStr}`;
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
  const [loadingWhatIf, setLoadingWhatIf] = useState(false);
  const [whatIfError, setWhatIfError] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<FinancialScenarioSummary[]>([]);
  const [savedNotice, setSavedNotice] = useState("");
  const [teachBackState, setTeachBackState] = useState<
    "idle" | "correct" | "wrong" | "skipped" | "simpler"
  >("idle");
  const [teachBackFeedbackLive, setTeachBackFeedbackLive] = useState<string | null>(null);
  const whatIfAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setPriceInr(Number(domainPack.default_economics.selling_price_per_unit_inr || 100));
    setUnitCostInr(Number(domainPack.default_economics.direct_cost_per_unit_inr || 70));
    setDailyUnits(domainPack.default_economics.daily_units || 10);
    setLiveResult(null);
    setWhatIfError(null);
  }, [domainPack]);

  const loadScenarios = useCallback(async () => {
    if (!authToken) {
      setScenarios([]);
      return;
    }
    try {
      const list = await apiClient.listFinancialScenarios(authToken);
      setScenarios(list);
    } catch {
      // Non-blocking history list
    }
  }, [authToken]);

  const runServerWhatIf = useCallback(
    async (
      overrides?: {
        shockPct?: string;
        cancelled?: number;
        postShop?: boolean;
        hoursOverride?: number;
        supplierCreditOverride?: number;
      },
      showSaved = false,
    ) => {
      if (!authToken) return;
      whatIfAbortRef.current?.abort();
      const ctrl = new AbortController();
      whatIfAbortRef.current = ctrl;

      setLoadingWhatIf(true);
      setWhatIfError(null);
      if (!showSaved) setSavedNotice("");

      const shockVal = overrides?.shockPct ?? (shock20 ? "20" : "0");
      const cancelledVal = overrides?.cancelled ?? cancelledUnits;
      const postShopVal = overrides?.postShop ?? postShopCommitted;
      const hrsVal = overrides?.hoursOverride ?? hours;
      const creditVal = overrides?.supplierCreditOverride ?? supplierCreditInr;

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
            supplier_credit_payable_inr: String(creditVal),
            owner_draw_inr: String(ownerDrawInr),
            proposed_monthly_emi_inr: "0",
            recoverable_ingredient_value_inr: "0",
            language_code: toBcp47Language(language) as "te-IN",
          },
          authToken,
          ctrl.signal,
        );
        if (ctrl.signal.aborted) return;
        setLiveResult(resp);
        setWhatIfError(null);
        if (showSaved) {
          setSavedNotice(t.flows.f03.savedNotice);
          void loadScenarios();
        }
      } catch {
        if (ctrl.signal.aborted) return;
        // CRITICAL M9 invariant: NEVER fall back to client JS math when authenticated!
        setLiveResult(null);
        setWhatIfError(t.flows.f03.calcError);
      } finally {
        if (!ctrl.signal.aborted) {
          setLoadingWhatIf(false);
        }
      }
    },
    [
      authToken,
      cancelledUnits,
      customerAdvanceInr,
      dailyUnits,
      domainPack,
      hours,
      loadScenarios,
      ownerDrawInr,
      postShopCommitted,
      priceInr,
      shock20,
      supplierCreditInr,
      t.flows.f03.calcError,
      t.flows.f03.savedNotice,
      unitCostInr,
    ],
  );

  // Auto-fetch live server Decimal calculation & saved scenarios when authenticated
  useEffect(() => {
    if (!authToken) {
      setLiveResult(null);
      setLoadingWhatIf(false);
      setWhatIfError(null);
      return;
    }
    void runServerWhatIf();
    void loadScenarios();
    return () => {
      whatIfAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, domainPack.business_category]);

  // Guest-only preview calculator (NEVER used when authToken is present)
  const guestCalc = useMemo(() => {
    if (authToken) return null;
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
    authToken,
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

  const fmtGuest = (val: number) =>
    hideAmounts ? "₹ ••••" : `${val < 0 ? "-" : ""}₹${Math.abs(val).toLocaleString("en-IN")}`;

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
        setTeachBackFeedbackLive(
          pickLocalized(language, {
            te: res.explanation_te,
            hi: res.explanation_hi,
            en: res.explanation_en,
          }),
        );
      } catch {
        setTeachBackFeedbackLive(null);
      }
    }
  }

  const isAuth = Boolean(authToken);
  const showServerError = isAuth && Boolean(whatIfError);
  const showServerLoading = isAuth && loadingWhatIf && !liveResult && !whatIfError;

  const profitNumeric = isAuth
    ? Number(liveResult?.actual_profit_inr ?? 0)
    : (guestCalc?.actualProfit ?? 0);

  const profitDisplay = isAuth
    ? formatDecimalString(liveResult?.actual_profit_inr, hideAmounts)
    : fmtGuest(guestCalc?.actualProfit ?? 0);

  const cashDisplay = isAuth
    ? formatDecimalString(liveResult?.cash_on_hand_inr, hideAmounts)
    : fmtGuest(guestCalc?.cashOnHand ?? 0);

  const zeroGuardTriggered = isAuth
    ? Boolean(liveResult?.zero_hour_guard_triggered)
    : Boolean(guestCalc?.zeroHourGuard);

  const hourlyDisplay = zeroGuardTriggered
    ? t.flows.f03.zeroHours
    : isAuth
      ? liveResult?.hourly_earnings_inr === null || liveResult?.hourly_earnings_inr === undefined
        ? t.flows.f03.zeroHours
        : `${formatDecimalString(liveResult.hourly_earnings_inr, hideAmounts)}${t.flows.f03.perHourSuffix}`
      : guestCalc?.hourlyPay === null || guestCalc?.hourlyPay === undefined
        ? t.flows.f03.zeroHours
        : `${fmtGuest(guestCalc.hourlyPay)}${t.flows.f03.perHourSuffix}`;

  const breakdownLine = isAuth
    ? liveResult
      ? interpolate(t.flows.f03.salesCostBreakdown, {
          revenue: liveResult.revenue_inr.replace(/\.00$/, ""),
          cost: liveResult.total_operating_cost_inr.replace(/\.00$/, ""),
          unitCost: liveResult.effective_unit_ingredient_cost_inr.replace(/\.00$/, ""),
          unit: unitLabel,
        })
      : ""
    : interpolate(t.flows.f03.salesCostBreakdown, {
        revenue: guestCalc?.revenue ?? 0,
        cost: guestCalc?.totalCost ?? 0,
        unitCost: guestCalc?.effectiveUnitCost ?? 0,
        unit: unitLabel,
      });

  const wcCostNum = isAuth
    ? Number(liveResult?.working_capital_needed_inr ?? 0)
    : (guestCalc?.totalCost ?? 0);
  const capitalRatioPct =
    businessLimitInr > 0 ? Math.min(100, Math.round((wcCostNum / businessLimitInr) * 100)) : 100;

  const turnoverDisplay = isAuth
    ? liveResult?.working_capital_turnover ?? null
    : guestCalc?.turnover !== null && guestCalc?.turnover !== undefined
      ? String(guestCalc.turnover)
      : null;

  const spokenSummary =
    isAuth && liveResult
      ? pickLocalized(language, {
          te: liveResult.explanation_te,
          hi: liveResult.explanation_hi,
          en: liveResult.explanation_en,
        })
      : guestCalc
        ? interpolate(t.flows.f03.localSummary, {
            units: guestCalc.fulfilledUnits,
            unit: unitLabel,
            revenue: guestCalc.revenue,
            cost: guestCalc.totalCost,
            profitWord:
              guestCalc.actualProfit >= 0 ? t.flows.f03.profitWord : t.flows.f03.lossWord,
            profit: Math.abs(guestCalc.actualProfit),
            cash: guestCalc.cashOnHand,
          })
        : t.cards.f03.desc;

  const teachBackPromptText =
    isAuth && liveResult && liveResult.teach_back_prompt_en
      ? pickLocalized(language, {
          te: liveResult.teach_back_prompt_te,
          hi: liveResult.teach_back_prompt_hi,
          en: liveResult.teach_back_prompt_en,
        })
      : interpolate(t.flows.f03.teachBackQuestion, { unit: unitLabel });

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
              disabled={loadingWhatIf}
              onClick={() => void runServerWhatIf(undefined, true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk disabled:opacity-50"
            >
              <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.flows.f03.saveBtn}</span>
            </button>
          )}
          <ListenPill
            text={spokenSummary}
            label={t.repeatAudio}
            ariaLabel={`${t.repeatAudio}: ${t.cards.f03.title}`}
            language={language}
            silentMode={silentMode}
            slowMode={true}
            onSpoken={onCaptionUpdate}
          />
        </div>
      </div>

      {!authToken && (
        <div
          role="status"
          data-testid="f03-guest-note"
          className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-medium text-inkMuted"
        >
          {t.flows.f03.guestPreviewNote}
        </div>
      )}

      {savedNotice && (
        <div role="status" className="text-sm font-bold text-primary">
          {savedNotice}
        </div>
      )}

      {/* Server Loading / Error States (zero JS float fallback when authenticated) */}
      {showServerLoading && (
        <div
          role="status"
          data-testid="f03-loading"
          className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4 text-sm font-bold text-inkMuted"
        >
          {t.flows.f03.loadingCalc}
        </div>
      )}

      {showServerError && (
        <div
          role="alert"
          data-testid="f03-error"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-danger bg-dangerSoft p-4 text-sm font-bold text-dangerInk"
        >
          <span>{whatIfError}</span>
          <button
            type="button"
            data-testid="f03-retry-btn"
            onClick={() => void runServerWhatIf()}
            className="min-h-[44px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
          >
            {t.flows.f03.retryBtn}
          </button>
        </div>
      )}

      {/* Key Numbers: Real Profit, Cash in Hand, Hourly Pay */}
      {!showServerLoading && !showServerError && (
        <section className="space-y-3">
          <div className="rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
            <div className="text-sm font-bold text-primary">{t.flows.f03.profitLabel}</div>
            <div
              data-testid="f03-actual-profit"
              data-amount="true"
              className={`mt-1 text-3xl font-extrabold tabular-nums ${
                profitNumeric < 0 ? "text-danger" : "text-primary"
              }`}
            >
              {profitDisplay}
            </div>
            {breakdownLine && (
              <p className="mt-1 text-sm tabular-nums text-inkMuted">{breakdownLine}</p>
            )}
            {isAuth && liveResult && (
              <p data-testid="f03-server-explanation" className="mt-2 text-sm font-medium text-ink">
                {spokenSummary}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
              <div className="text-sm font-semibold text-inkMuted">{t.flows.f03.cashLabel}</div>
              <div
                data-testid="f03-cash-on-hand"
                data-amount="true"
                className="mt-1 text-2xl font-extrabold tabular-nums text-ink"
              >
                {cashDisplay}
              </div>
              <p className="mt-1 text-sm tabular-nums text-inkMuted">
                {interpolate(t.flows.f03.cashBreakdown, {
                  advance: customerAdvanceInr,
                  draw: ownerDrawInr,
                })}
              </p>
            </div>

            <div className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
              <div className="text-sm font-semibold text-inkMuted">
                {interpolate(t.flows.f03.hourlyWithHours, {
                  label: t.flows.f03.hourlyPayLabel,
                  hours,
                })}
              </div>
              <div
                data-testid="f03-hourly-pay"
                data-amount="true"
                className="mt-1 text-2xl font-extrabold tabular-nums text-ink"
              >
                {hourlyDisplay}
              </div>
              <p className="mt-1 text-sm text-inkMuted">{t.flows.f03.labourValueDesc}</p>
            </div>
          </div>

          {isAuth && liveResult && (
            <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-semibold tabular-nums text-ink">
              {t.flows.f03.shockPreviewLabel}:{" "}
              <span data-testid="f03-shock-profit" className="text-primary">
                {formatDecimalString(liveResult.shocked_plus_20_profit_inr, hideAmounts)}
              </span>
            </div>
          )}
        </section>
      )}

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
              if (authToken) {
                setLiveResult(null);
                void runServerWhatIf({ shockPct: next ? "20" : "0" });
              }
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
              if (authToken) {
                setLiveResult(null);
                void runServerWhatIf({ cancelled: 4, postShop: false, shockPct: "0" });
              }
            }}
            className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              cancelledUnits === 4 && !postShopCommitted
                ? "border-primary bg-primary text-primaryInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {t.flows.f03.cancelPreShopBtn}
          </button>

          <button
            type="button"
            data-testid="btn-cancel-4-postshop"
            onClick={() => {
              setCancelledUnits(4);
              setPostShopCommitted(true);
              setShock20(false);
              if (authToken) {
                setLiveResult(null);
                void runServerWhatIf({ cancelled: 4, postShop: true, shockPct: "0" });
              }
            }}
            className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              cancelledUnits === 4 && postShopCommitted
                ? "border-danger bg-dangerSoft text-dangerInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {t.flows.f03.cancelPostShopBtn}
          </button>

          <button
            type="button"
            data-testid="btn-zero-hours"
            onClick={() => {
              const nextHrs = hours === 0 ? dailyHours || 4 : 0;
              setHours(nextHrs);
              if (authToken) {
                setLiveResult(null);
                void runServerWhatIf({ hoursOverride: nextHrs });
              }
            }}
            className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-bold text-ink"
          >
            {hours === 0
              ? interpolate(t.flows.f03.backToHoursBtn, { hours: dailyHours || 4 })
              : t.flows.f03.tryZeroHoursBtn}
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
              if (authToken) {
                setLiveResult(null);
                void runServerWhatIf({
                  cancelled: 0,
                  postShop: false,
                  shockPct: "0",
                  hoursOverride: dailyHours || 4,
                  supplierCreditOverride: 0,
                });
              }
            }}
            className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-semibold text-inkMuted"
          >
            {t.flows.f03.resetBtn}
          </button>
        </div>

        {domainPack.economic_archetype === "buy_resell" && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold text-inkMuted">{t.flows.f03.supplierCreditLabel}</span>
            <button
              type="button"
              onClick={() => {
                const nextCredit = supplierCreditInr === 0 ? 500 : 0;
                setSupplierCreditInr(nextCredit);
                if (authToken) {
                  void runServerWhatIf({ supplierCreditOverride: nextCredit });
                }
              }}
              className="min-h-[44px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2 font-bold tabular-nums text-ink"
            >
              {supplierCreditInr > 0
                ? t.flows.f03.supplierCreditOn
                : t.flows.f03.supplierCreditAdd}
            </button>
            {turnoverDisplay !== null && (
              <span className="font-bold tabular-nums text-primary">
                {interpolate(t.flows.f03.turnoverLabel, { value: turnoverDisplay })}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Budget Used Bar */}
      {!showServerLoading && !showServerError && (
        <section className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
            <span className="flex items-center gap-2 text-ink">
              <Gauge className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>{t.flows.f03.budgetUsedLabel}</span>
            </span>
            <span className="tabular-nums text-primary">
              {hideAmounts ? "₹ ••••" : `₹${wcCostNum.toLocaleString("en-IN")}`} /{" "}
              {hideAmounts ? "₹ ••••" : `₹${businessLimitInr.toLocaleString("en-IN")}`} (
              {capitalRatioPct}%)
            </span>
          </div>
          <div className="h-3.5 w-full overflow-hidden rounded-full bg-surfaceSubtle">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${capitalRatioPct}%` }}
            />
          </div>
          {profitNumeric < 0 && (
            <p className="flex items-start gap-2 text-sm font-bold text-danger">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.flows.f03.lossAfterBuyAlert}</span>
            </p>
          )}
        </section>
      )}

      {/* Saved Scenarios from GET /v1/finance/scenarios */}
      {authToken && (
        <section
          data-testid="f03-saved-scenarios"
          className="space-y-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4 text-sm"
        >
          <h3 className="text-base font-bold text-ink">{t.flows.f03.savedScenariosHeading}</h3>
          {scenarios.length === 0 ? (
            <p className="text-inkMuted">{t.flows.f03.noSavedScenarios}</p>
          ) : (
            <ul className="space-y-2">
              {scenarios.slice(0, 5).map((sc) => (
                <li
                  key={sc.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2"
                >
                  <span className="font-semibold text-ink">{sc.scenario_name}</span>
                  <span className="font-bold tabular-nums text-primary">
                    {formatDecimalString(
                      String(
                        (sc.outputs_json as Record<string, unknown> | undefined)
                          ?.actual_profit_inr ?? "",
                      ),
                      hideAmounts,
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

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
          <p className="text-base font-medium text-ink">{teachBackPromptText}</p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="tb-answer-liability"
              onClick={() => void handleTeachBack("answer", "liability")}
              className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk"
            >
              {t.flows.f03.tbLiabilityBtn}
            </button>
            <button
              type="button"
              data-testid="tb-answer-wrong-profit"
              onClick={() => void handleTeachBack("answer", "profit")}
              className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink"
            >
              {t.flows.f03.tbProfitBtn}
            </button>
            <button
              type="button"
              data-testid="tb-explain-simpler"
              onClick={() => void handleTeachBack("explain_simpler")}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-2.5 text-sm font-semibold text-ink"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>{t.flows.f03.tbSimplerBtn}</span>
            </button>
            <button
              type="button"
              data-testid="tb-skip"
              onClick={() => void handleTeachBack("skip")}
              className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-2.5 text-sm font-semibold text-inkMuted"
            >
              {t.flows.f03.tbSkipBtn}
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
                  ? t.flows.f03.tbCorrectFeedback
                  : teachBackState === "skipped"
                    ? t.flows.f03.tbSkippedFeedback
                    : t.flows.f03.tbWrongFeedback)}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
