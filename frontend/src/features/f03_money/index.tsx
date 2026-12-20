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
import { formatInr } from "../../i18n/humanize";
import { interpolate, pickLocalized } from "../../i18n/localize";
import { useRegisterVoiceFields, VoiceFieldBadge } from "../../voice/VoiceFieldContext";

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

type EditableMoneyField = "price_per_unit" | "cost_per_unit" | "units_today";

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

  // Voice-to-field revision tracking so in-flight voice updates never clobber manual edits
  const fieldRevsRef = useRef<Record<EditableMoneyField, number>>({
    price_per_unit: 0,
    cost_per_unit: 0,
    units_today: 0,
  });
  const [voiceFilled, setVoiceFilled] = useState<
    Partial<Record<EditableMoneyField, { previousValue: number }>>
  >({});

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
    setVoiceFilled({});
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
        priceOverride?: number;
        costOverride?: number;
        unitsOverride?: number;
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

      const pVal = overrides?.priceOverride ?? priceInr;
      const cVal = overrides?.costOverride ?? unitCostInr;
      const uVal = overrides?.unitsOverride ?? dailyUnits;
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
            selling_price_per_meal_inr: String(pVal),
            ingredient_cost_per_meal_inr: String(cVal),
            daily_meals: uVal,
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
        // CRITICAL invariant: never fabricate client JS math when authenticated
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
      language,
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

  // Register directly editable My Money fields in VoiceFieldContext
  useRegisterVoiceFields("f03_money", {
    screenId: "f03_money",
    priority: 10,
    fields: [
      {
        name: "price_per_unit",
        label: interpolate(t.flows.f03.priceLabel, { unit: unitLabel }),
        type: "number",
      },
      {
        name: "cost_per_unit",
        label: interpolate(t.flows.f03.costLabel, { unit: unitLabel }),
        type: "number",
      },
      {
        name: "units_today",
        label: interpolate(t.flows.f03.unitsLabel, { unit: unitLabel }),
        type: "number",
      },
    ],
    getFieldRevisions: () => ({ ...fieldRevsRef.current }),
    applyVoiceUpdates: (updates, baseRevs) => {
      const applied: string[] = [];
      const skipped: string[] = [];
      const applyNum = (
        field: EditableMoneyField,
        raw: unknown,
        currentVal: number,
        setter: (v: number) => void,
      ) => {
        if (raw === undefined || raw === null) return;
        const parsed = Number(String(raw).replace(/[₹,\s]/g, ""));
        if (!Number.isFinite(parsed) || parsed < 0) return;
        if (fieldRevsRef.current[field] > (baseRevs[field] ?? 0)) {
          skipped.push(field);
          return;
        }
        setter(parsed);
        setVoiceFilled((prev) => ({ ...prev, [field]: { previousValue: currentVal } }));
        applied.push(field);
      };
      applyNum("price_per_unit", updates.price_per_unit, priceInr, setPriceInr);
      applyNum("cost_per_unit", updates.cost_per_unit, unitCostInr, setUnitCostInr);
      applyNum("units_today", updates.units_today, dailyUnits, setDailyUnits);
      return { applied, skipped };
    },
  });

  function handleManualChange(field: EditableMoneyField, value: number, setter: (v: number) => void) {
    fieldRevsRef.current[field] += 1;
    setVoiceFilled((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setter(value);
  }

  function handleUndoVoiceField(field: EditableMoneyField, setter: (v: number) => void) {
    const prevVal = voiceFilled[field]?.previousValue;
    if (prevVal === undefined) return;
    fieldRevsRef.current[field] += 1;
    setter(prevVal);
    setVoiceFilled((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  // Initial load when authenticated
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

  // Debounce direct input edits cleanly without blanking verified KPIs
  useEffect(() => {
    if (!authToken) return;
    const timer = setTimeout(() => {
      void runServerWhatIf();
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceInr, unitCostInr, dailyUnits]);

  const guestHoursUnavailable = !authToken && (!Number.isFinite(hours) || hours < 0);
  const guestService = !authToken && domainPack.economic_archetype === "service_time";
  const guestServiceHoursUnavailable = guestService && guestHoursUnavailable;
  const restoreUnknownHours = guestService && (!Number.isFinite(dailyHours) || dailyHours < 0);
  const scenarioRestoreHours = restoreUnknownHours ? dailyHours : dailyHours || 4;
  const serviceHoursNotice = pickLocalized(language, {
    te: "పని గంటలు ఇంకా తెలియవు. అమ్మకాలు, లాభం, చేతిలో డబ్బు ఎంత ఉంటాయో ఇప్పుడే లెక్క వేయలేం.",
    hi: "काम के घंटे अभी पता नहीं हैं। बिक्री, मुनाफ़ा और हाथ में नकद का अंदाज़ा अभी नहीं लगा सकते।",
    en: "Work hours are unknown. Service sales, profit and cash can’t be estimated yet.",
  });

  // Guest-only preview calculator (NEVER used when authToken is present)
  const guestEstimate = useMemo(() => {
    if (authToken) return null;
    const effectiveUnitCost = shock20 ? Math.round(unitCostInr * 1.2) : unitCostInr;
    const committed = postShopCommitted && cancelledUnits > 0;
    if (guestServiceHoursUnavailable) {
      return { kind: "unavailable" as const, committedCost: committed ? dailyUnits * effectiveUnitCost : null };
    }
    const requestedFulfilled = Math.max(0, dailyUnits - cancelledUnits);
    const fulfilledUnits =
      // Zero is known capacity; an unavailable duration is not a zero-hour choice.
      domainPack.economic_archetype === "service_time" && Number.isFinite(hours) && hours >= 0
        ? Math.min(requestedFulfilled, Math.floor(hours / 0.5))
        : requestedFulfilled;
    const revenue = fulfilledUnits * priceInr;
    const billedUnits = committed ? dailyUnits : fulfilledUnits;
    const totalCost = billedUnits * effectiveUnitCost;
    const actualProfit = revenue - totalCost;
    const cashOnHand = revenue + customerAdvanceInr - totalCost - ownerDrawInr + supplierCreditInr;
    const zeroHourGuard = hours <= 0;
    const hourlyPay = guestHoursUnavailable || zeroHourGuard ? null : Number((actualProfit / hours).toFixed(2));
    const wcNeeded = Math.max(0, totalCost - supplierCreditInr);
    const turnover =
      domainPack.economic_archetype === "buy_resell" && wcNeeded > 0
        ? Number((revenue / wcNeeded).toFixed(2))
        : null;
    const capitalRatio =
      businessLimitInr > 0 ? Math.min(100, Math.round((wcNeeded / businessLimitInr) * 100)) : 100;

    return {
      kind: "calculated" as const,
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
    guestHoursUnavailable,
    guestServiceHoursUnavailable,
    hours,
    ownerDrawInr,
    postShopCommitted,
    priceInr,
    shock20,
    supplierCreditInr,
    unitCostInr,
  ]);

  const guestCalc = guestEstimate?.kind === "calculated" ? guestEstimate : null;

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
  const showServerError = isAuth && Boolean(whatIfError) && !liveResult;
  const showServerLoading = isAuth && loadingWhatIf && !liveResult && !whatIfError;

  const profitNumeric = isAuth
    ? Number(liveResult?.actual_profit_inr ?? 0)
    : (guestCalc?.actualProfit ?? 0);

  const profitDisplay = isAuth
    ? formatInr(liveResult?.actual_profit_inr, { hideAmounts })
    : guestServiceHoursUnavailable ? "—" : formatInr(guestCalc?.actualProfit ?? 0, { hideAmounts });

  const cashDisplay = isAuth
    ? formatInr(liveResult?.cash_on_hand_inr, { hideAmounts })
    : guestServiceHoursUnavailable ? "—" : formatInr(guestCalc?.cashOnHand ?? 0, { hideAmounts });

  const zeroGuardTriggered = isAuth
    ? Boolean(liveResult?.zero_hour_guard_triggered)
    : Boolean(guestCalc?.zeroHourGuard);

  const hourlyDisplay = guestHoursUnavailable ? "—" : zeroGuardTriggered
    ? t.flows.f03.zeroHours
    : isAuth
      ? liveResult?.hourly_earnings_inr === null || liveResult?.hourly_earnings_inr === undefined
        ? t.flows.f03.zeroHours
        : `${formatInr(liveResult.hourly_earnings_inr, { hideAmounts })}${t.flows.f03.perHourSuffix}`
      : guestCalc?.hourlyPay === null || guestCalc?.hourlyPay === undefined
        ? t.flows.f03.zeroHours
        : `${formatInr(guestCalc.hourlyPay, { hideAmounts })}${t.flows.f03.perHourSuffix}`;

  const breakdownLine = guestServiceHoursUnavailable ? serviceHoursNotice : hideAmounts
    ? t.home.summaryVoiceMasked
    : isAuth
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
    : guestEstimate?.kind === "unavailable" ? guestEstimate.committedCost : (guestCalc?.totalCost ?? 0);
  const capitalRatioPct = wcCostNum === null ? null
    : businessLimitInr > 0 ? Math.min(100, Math.round((wcCostNum / businessLimitInr) * 100)) : 100;

  const turnoverDisplay = isAuth
    ? liveResult?.working_capital_turnover ?? null
    : guestCalc?.turnover !== null && guestCalc?.turnover !== undefined
      ? String(guestCalc.turnover)
      : null;

  const spokenSummary = hideAmounts
    ? t.home.summaryVoiceMasked
    : isAuth && liveResult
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
        : guestServiceHoursUnavailable ? serviceHoursNotice : t.cards.f03.desc;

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
      {/* Uncrushed 360px Header Row: Title | Listen */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <Calculator className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold text-ink">{t.cards.f03.title}</h1>
            <p className="text-sm text-inkMuted">{t.cards.f03.desc}</p>
          </div>
        </div>
        <ListenPill
          variant="icon"
          text={spokenSummary}
          ariaLabel={`${t.repeatAudio}: ${t.cards.f03.title}`}
          language={language}
          silentMode={silentMode}
          hideAmounts={hideAmounts}
          onSpoken={onCaptionUpdate}
        />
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

      {showServerLoading && (
        <div
          role="status"
          data-testid="f03-loading"
          className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4 text-sm font-bold text-inkMuted"
        >
          {t.flows.f03.loadingCalc}
        </div>
      )}

      {(showServerError || (isAuth && whatIfError && liveResult)) && (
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
            className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
          >
            {t.flows.f03.retryBtn}
          </button>
        </div>
      )}

      {/* Verified KPIs — NEVER blanked during updates */}
      {!showServerLoading && !showServerError && (
        <section className="space-y-3">
          <div className="rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-primary">{t.flows.f03.profitLabel}</div>
              {loadingWhatIf && (
                <span className="rounded-full bg-surfaceSubtle px-2.5 py-0.5 text-sm font-semibold text-inkMuted">
                  {t.flows.f03.updatingBadge}
                </span>
              )}
            </div>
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
            {isAuth && liveResult && !hideAmounts && (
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
              {!hideAmounts && (
                <p className="mt-1 text-sm tabular-nums text-inkMuted">
                  {interpolate(t.flows.f03.cashBreakdown, {
                    advance: customerAdvanceInr,
                    draw: ownerDrawInr,
                  })}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
              <div className="text-sm font-semibold text-inkMuted">
                {guestHoursUnavailable ? t.flows.f03.hourlyPayLabel : interpolate(t.flows.f03.hourlyWithHours, {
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
                {formatInr(liveResult.shocked_plus_20_profit_inr, { hideAmounts })}
              </span>
            </div>
          )}
        </section>
      )}

      {/* Editable Price / Cost / Units (Type or Voice) */}
      <section className="space-y-3 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">{t.flows.f03.inputsHeading}</h2>
          {authToken && (
            <button
              type="button"
              data-testid="f03-save-scenario-btn"
              disabled={loadingWhatIf}
              onClick={() => void runServerWhatIf(undefined, true)}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk disabled:opacity-50"
            >
              <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.flows.f03.saveBtn}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label htmlFor="f03-price-input" className="text-sm font-bold text-ink">
                {interpolate(t.flows.f03.priceLabel, { unit: unitLabel })}
              </label>
              {voiceFilled.price_per_unit && (
                <VoiceFieldBadge
                  fieldName="price_per_unit"
                  label={t.voice.voiceFilledBadge}
                  undoLabel={t.voice.undoFieldBtn}
                  onUndo={() => handleUndoVoiceField("price_per_unit", setPriceInr)}
                />
              )}
            </div>
            <input
              id="f03-price-input"
              type="number"
              min="0"
              data-testid="f03-price-input"
              value={priceInr}
              onChange={(e) =>
                handleManualChange("price_per_unit", Math.max(0, Number(e.target.value) || 0), setPriceInr)
              }
              className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2 text-base font-bold tabular-nums text-ink ${
                voiceFilled.price_per_unit
                  ? "border-2 border-primary bg-primarySoft"
                  : "border-borderStrong bg-surfaceSubtle"
              }`}
            />
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label htmlFor="f03-cost-input" className="text-sm font-bold text-ink">
                {interpolate(t.flows.f03.costLabel, { unit: unitLabel })}
              </label>
              {voiceFilled.cost_per_unit && (
                <VoiceFieldBadge
                  fieldName="cost_per_unit"
                  label={t.voice.voiceFilledBadge}
                  undoLabel={t.voice.undoFieldBtn}
                  onUndo={() => handleUndoVoiceField("cost_per_unit", setUnitCostInr)}
                />
              )}
            </div>
            <input
              id="f03-cost-input"
              type="number"
              min="0"
              data-testid="f03-cost-input"
              value={unitCostInr}
              onChange={(e) =>
                handleManualChange("cost_per_unit", Math.max(0, Number(e.target.value) || 0), setUnitCostInr)
              }
              className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2 text-base font-bold tabular-nums text-ink ${
                voiceFilled.cost_per_unit
                  ? "border-2 border-primary bg-primarySoft"
                  : "border-borderStrong bg-surfaceSubtle"
              }`}
            />
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label htmlFor="f03-units-input" className="text-sm font-bold text-ink">
                {interpolate(t.flows.f03.unitsLabel, { unit: unitLabel })}
              </label>
              {voiceFilled.units_today && (
                <VoiceFieldBadge
                  fieldName="units_today"
                  label={t.voice.voiceFilledBadge}
                  undoLabel={t.voice.undoFieldBtn}
                  onUndo={() => handleUndoVoiceField("units_today", setDailyUnits)}
                />
              )}
            </div>
            <input
              id="f03-units-input"
              type="number"
              min="0"
              data-testid="f03-units-input"
              value={dailyUnits}
              onChange={(e) =>
                handleManualChange("units_today", Math.max(0, Math.round(Number(e.target.value) || 0)), setDailyUnits)
              }
              className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2 text-base font-bold tabular-nums text-ink ${
                voiceFilled.units_today
                  ? "border-2 border-primary bg-primarySoft"
                  : "border-borderStrong bg-surfaceSubtle"
              }`}
            />
          </div>
        </div>

        {/* Quick Risk Presets (never blank KPIs on tap!) */}
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            data-testid="toggle-cost-shock-20"
            aria-pressed={shock20}
            onClick={() => {
              const next = !shock20;
              setShock20(next);
              if (authToken) {
                void runServerWhatIf({ shockPct: next ? "20" : "0" });
              }
            }}
            className={`inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              shock20
                ? "border-accent bg-practiceBg text-practiceInk"
                : "border-borderStrong bg-surfaceSubtle text-ink"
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
                void runServerWhatIf({ cancelled: 4, postShop: false, shockPct: "0" });
              }
            }}
            className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              cancelledUnits === 4 && !postShopCommitted
                ? "border-primary bg-primary text-primaryInk"
                : "border-borderStrong bg-surfaceSubtle text-ink"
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
                void runServerWhatIf({ cancelled: 4, postShop: true, shockPct: "0" });
              }
            }}
            className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              cancelledUnits === 4 && postShopCommitted
                ? "border-danger bg-dangerSoft text-dangerInk"
                : "border-borderStrong bg-surfaceSubtle text-ink"
            }`}
          >
            {t.flows.f03.cancelPostShopBtn}
          </button>

          <button
            type="button"
            data-testid="btn-zero-hours"
            onClick={() => {
              const nextHrs = hours === 0 ? scenarioRestoreHours : 0;
              setHours(nextHrs);
              if (authToken) {
                void runServerWhatIf({ hoursOverride: nextHrs });
              }
            }}
            className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2.5 text-sm font-bold text-ink"
          >
            {hours === 0
              ? restoreUnknownHours
                ? pickLocalized(language, {
                    te: "పని గంటలు తెలియని స్థితికి తిరిగి వెళ్లండి",
                    hi: "फिर से मानें कि काम के घंटे पता नहीं हैं",
                    en: "Back to unknown hours",
                  })
                : interpolate(t.flows.f03.backToHoursBtn, { hours: scenarioRestoreHours })
              : t.flows.f03.tryZeroHoursBtn}
          </button>

          <button
            type="button"
            onClick={() => {
              setCancelledUnits(0);
              setPostShopCommitted(false);
              setShock20(false);
              setHours(scenarioRestoreHours);
              setCustomerAdvanceInr(200);
              setOwnerDrawInr(150);
              setSupplierCreditInr(0);
              if (authToken) {
                void runServerWhatIf({
                  cancelled: 0,
                  postShop: false,
                  shockPct: "0",
                  hoursOverride: scenarioRestoreHours,
                  supplierCreditOverride: 0,
                });
              }
            }}
            className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2.5 text-sm font-bold text-ink"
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
              className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 font-bold tabular-nums text-ink"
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
              {wcCostNum === null ? "—" : formatInr(wcCostNum, { hideAmounts })} / {formatInr(businessLimitInr, { hideAmounts })}
              {capitalRatioPct !== null && ` (${capitalRatioPct}%)`}
            </span>
          </div>
          {capitalRatioPct !== null && (
            <div className="h-3.5 w-full overflow-hidden rounded-full bg-surfaceSubtle">
              <div
                className={`h-full rounded-full transition-all ${
                  capitalRatioPct > 90 ? "bg-danger" : "bg-primary"
                }`}
                style={{ width: `${capitalRatioPct}%` }}
              />
            </div>
          )}
          {!guestServiceHoursUnavailable && postShopCommitted && cancelledUnits > 0 && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-danger bg-dangerSoft px-3.5 py-2.5 text-sm font-bold text-dangerInk"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.flows.f03.lossAfterBuyAlert}</span>
            </div>
          )}
        </section>
      )}

      {/* Optional Teach-Back */}
      {teachBackEnabled && (
        <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <h2 className="text-base font-bold text-ink">{t.flows.f03.teachBackHeading}</h2>
          </div>
          <p className="text-sm font-medium text-ink">{teachBackPromptText}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="tb-answer-liability"
              onClick={() => void handleTeachBack("answer", "liability")}
              className="min-h-[48px] flex-1 rounded-xl border border-primary bg-primarySoft px-3.5 py-2 text-sm font-bold text-primary"
            >
              {t.flows.f03.tbLiabilityBtn}
            </button>
            <button
              type="button"
              data-testid="tb-answer-wrong-profit"
              onClick={() => void handleTeachBack("answer", "profit")}
              className="min-h-[48px] flex-1 rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-sm font-bold text-ink"
            >
              {t.flows.f03.tbProfitBtn}
            </button>
            <button
              type="button"
              onClick={() => void handleTeachBack("explain_simpler")}
              className="inline-flex min-h-[48px] items-center gap-1 rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-sm font-bold text-ink"
            >
              <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.flows.f03.tbSimplerBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleTeachBack("skip")}
              className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceRaised px-3.5 py-2 text-sm font-semibold text-inkMuted"
            >
              {t.flows.f03.tbSkipBtn}
            </button>
          </div>

          {teachBackState !== "idle" && (
            <div
              role="status"
              data-testid="teach-back-feedback"
              className="rounded-xl border border-primary bg-primarySoft px-3.5 py-2.5 text-sm font-semibold text-ink"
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

      {/* Saved Scenarios History */}
      {authToken && scenarios.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
          <h2 className="text-sm font-bold text-inkMuted">{t.flows.f03.savedScenariosHeading}</h2>
          <ul className="space-y-2">
            {scenarios.slice(0, 3).map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm"
              >
                <span className="font-bold text-ink">{s.scenario_name}</span>
                <span className="font-extrabold tabular-nums text-primary">
                  {formatInr(
                    String(
                      (s.outputs_json as Record<string, unknown> | undefined)?.actual_profit_inr ??
                        "",
                    ),
                    { hideAmounts },
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
