import {
  AlertOctagon,
  CheckCircle2,
  ClipboardCopy,
  Printer,
  Scale,
  ShieldAlert,
  Store,
  TrendingUp,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import {
  apiClient,
  type BottomUpDemandRangeResponse,
  type ComplianceCheckResponse,
  type DomainPackConfig,
  type OpportunityOptionsResponse,
  type PilotEvidenceScoreResponse,
} from "../../api/client";
import { ListenPill } from "../../components/ListenPill";
import type { Language, TranslationBundle } from "../../i18n";
import { humanizeEvidenceTier, humanizePolicyOutcome, humanizeRuleName } from "../../i18n/humanize";
import { interpolate, pickLocalized } from "../../i18n/localize";

interface CompetitorEntry {
  id: string;
  label: string;
  item: string;
  priceInr: number;
  radiusKm: number;
  reachable: number;
  dailyCap: number;
}

interface EvidenceEntry {
  uid: string;
  relationship: "family" | "friend" | "neighbour" | "stranger";
  amountReceived: number;
  paid: boolean;
  fulfilled: boolean;
  refunded: boolean;
}

interface F02StartProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  authToken: string | null;
  domainPack: DomainPackConfig;
  businessLimitInr: number;
  dailyHours: number;
  onCaptionUpdate: (caption: string) => void;
}

export function F02StartShell({
  t,
  language,
  silentMode,
  authToken,
  domainPack,
  businessLimitInr,
  dailyHours,
  onCaptionUpdate,
}: F02StartProps) {
  const isFood = domainPack.business_category === "food";
  const unitLabel = domainPack.unit_labels[language] ?? domainPack.unit_label;
  const domainTitle = domainPack.display_names[language] ?? domainPack.display_names.en ?? "";
  const defaultOffering =
    domainPack.default_offering_name[language] ?? domainPack.default_offering_name.en ?? "";
  const defaultPrice = Number(domainPack.default_economics.selling_price_per_unit_inr || 100);

  const [salesChannel, setSalesChannel] = useState<
    "direct_neighbourhood" | "delivery_aggregator" | ""
  >("direct_neighbourhood");
  const [dailyCapacity, setDailyCapacity] = useState<number>(
    domainPack.default_economics.daily_units || 15,
  );
  const [annualTurnoverInput, setAnnualTurnoverInput] = useState("");
  const [applicantAgeInput, setApplicantAgeInput] = useState("");
  const [tradeCategoryInput, setTradeCategoryInput] = useState("");
  const [complianceAcknowledged, setComplianceAcknowledged] = useState(false);
  const [complianceResponse, setComplianceResponse] = useState<ComplianceCheckResponse | null>(
    null,
  );
  const [complianceChecking, setComplianceChecking] = useState(false);
  const [complianceError, setComplianceError] = useState<string | null>(null);

  const [competitors, setCompetitors] = useState<CompetitorEntry[]>(() =>
    authToken
      ? []
      : [
          {
            id: "obs-1",
            label: isFood
              ? t.flows.f02.localFoodShopDefault
              : interpolate(t.flows.f02.localDomainShopDefault, { domain: domainTitle }),
            item: domainPack.default_offering_name.en ?? defaultOffering,
            priceInr: defaultPrice,
            radiusKm: 2,
            reachable: 60,
            dailyCap: 15,
          },
        ],
  );
  const [compNameInput, setCompNameInput] = useState("");
  const [compPriceInput, setCompPriceInput] = useState("");
  const [serverDemandRange, setServerDemandRange] = useState<BottomUpDemandRangeResponse | null>(
    null,
  );
  const [serverOptions, setServerOptions] = useState<OpportunityOptionsResponse | null>(null);

  const [pilotId, setPilotId] = useState<string | null>(null);
  const [pilotActive, setPilotActive] = useState(false);
  const [pilotError, setPilotError] = useState<string | null>(null);
  const [complianceBlockAlert, setComplianceBlockAlert] = useState(false);
  const [copiedMenu, setCopiedMenu] = useState(false);
  const [evidence, setEvidence] = useState<EvidenceEntry[]>([]);
  const [serverEvidenceScore, setServerEvidenceScore] =
    useState<PilotEvidenceScoreResponse | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState(false);
  const [evidenceNotice, setEvidenceNotice] = useState<string | null>(null);

  // Reset stale compliance check whenever domain, channel, or capacity changes
  useEffect(() => {
    setComplianceAcknowledged(false);
    setComplianceResponse(null);
    setComplianceError(null);
  }, [domainPack.business_category, salesChannel, dailyCapacity]);

  // Load real server data when authenticated (zero fabricated defaults)
  useEffect(() => {
    if (!authToken) {
      setServerDemandRange(null);
      setServerOptions(null);
      setServerEvidenceScore(null);
      return;
    }

    let active = true;
    setCompetitors([]);

    void apiClient
      .listCompetitors(authToken)
      .then((rows) => {
        if (!active) return;
        setCompetitors(
          rows.map((r) => ({
            id: r.id,
            label: r.competitor_label,
            item: r.item_name,
            priceInr: Number(r.observed_price_inr),
            radiusKm: Number(r.service_radius_km),
            reachable: r.reachable_customers,
            dailyCap: r.daily_capacity_bound,
          })),
        );
      })
      .catch(() => {
        if (active) setCompetitors([]);
      });

    void apiClient
      .getDemandRange(authToken)
      .then((range) => {
        if (active) setServerDemandRange(range);
      })
      .catch(() => {
        if (active) setServerDemandRange(null);
      });

    void apiClient
      .getOpportunityOptions(
        {
          business_category: domainPack.business_category,
          daily_hours_available: String(Math.max(1, dailyHours)),
          business_limit_inr: String(Math.max(0, businessLimitInr)),
        },
        authToken,
      )
      .then((opts) => {
        if (active) setServerOptions(opts);
      })
      .catch(() => {
        if (active) setServerOptions(null);
      });

    void apiClient
      .listPilotExperiments(authToken)
      .then((exps) => {
        if (!active) return;
        if (exps.length > 0 && exps[0]) {
          const id = exps[0].id;
          setPilotId(id);
          setPilotActive(true);
          void apiClient
            .getPilotScore(id, authToken)
            .then((score) => {
              if (active) setServerEvidenceScore(score);
            })
            .catch(() => {});
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [authToken, domainPack.business_category, dailyHours, businessLimitInr]);

  const missingFacts = salesChannel === "";
  const gstAggregatorApplied = salesChannel === "delivery_aggregator";

  const guestDemandRange = useMemo(() => {
    if (competitors.length === 0) {
      return { minPrice: 0, medianPrice: 0, maxPrice: 0, cap: 0, weeklyLow: 0, weeklyHigh: 0 };
    }
    const prices = competitors.map((c) => c.priceInr).sort((a, b) => a - b);
    const mid = Math.floor(prices.length / 2);
    const medianPrice =
      prices.length % 2 === 1 ? prices[mid]! : Math.round((prices[mid - 1]! + prices[mid]!) / 2);
    const cap = Math.min(...competitors.map((c) => c.dailyCap));
    const avgReach = Math.floor(
      competitors.reduce((sum, c) => sum + c.reachable, 0) / competitors.length,
    );
    const lowDaily = Math.max(
      1,
      Math.min(Math.floor(cap / 2) || 1, Math.max(1, Math.floor(avgReach / 10))),
    );
    const highDaily = Math.max(
      lowDaily,
      Math.min(Math.max(1, Math.floor((cap * 85) / 100)), Math.max(1, Math.floor(avgReach / 4))),
    );
    return {
      minPrice: prices[0]!,
      medianPrice,
      maxPrice: prices[prices.length - 1]!,
      cap,
      weeklyLow: lowDaily * 6,
      weeklyHigh: highDaily * 6,
    };
  }, [competitors]);

  const demandDisplay = authToken
    ? serverDemandRange && serverDemandRange.observation_count > 0
      ? {
          hasData: true,
          minPrice: Number(serverDemandRange.min_observed_price_inr ?? 0),
          medianPrice: Number(serverDemandRange.median_observed_price_inr ?? 0),
          maxPrice: Number(serverDemandRange.max_observed_price_inr ?? 0),
          cap: serverDemandRange.daily_capacity_cap,
          weeklyLow: serverDemandRange.conservative_weekly_orders,
          weeklyHigh: serverDemandRange.realistic_weekly_orders,
        }
      : { hasData: false, minPrice: 0, medianPrice: 0, maxPrice: 0, cap: 0, weeklyLow: 0, weeklyHigh: 0 }
    : { hasData: competitors.length > 0, ...guestDemandRange };

  const boundedOptions = useMemo(() => {
    if (authToken && serverOptions && serverOptions.options.length > 0) {
      return serverOptions.options.map((opt) => ({
        code: opt.option_code,
        title: pickLocalized(language, {
          te: opt.title_te,
          hi: opt.title_hi,
          en: opt.title_en,
        }),
        startupInr: Number(opt.estimated_startup_inr),
        hours: Number(opt.daily_hours_required),
        priceInr: Number(opt.suggested_price_inr),
      }));
    }
    if (authToken) {
      return [];
    }
    const base = guestDemandRange.medianPrice || defaultPrice;
    if (isFood) {
      return [
        {
          code: "MORNING_TIFFINS",
          title: t.flows.f02.foodOpt1,
          startupInr: Math.min(1800, businessLimitInr),
          hours: Math.min(3, dailyHours),
          priceInr: Math.max(50, Math.round(base * 0.75)),
        },
        {
          code: "HOMESTYLE_LUNCH_BOX",
          title: t.flows.f02.foodOpt2,
          startupInr: Math.min(3200, businessLimitInr),
          hours: Math.min(4, dailyHours),
          priceInr: Math.max(80, base),
        },
        {
          code: "EVENING_CURRIES_SNACKS",
          title: t.flows.f02.foodOpt3,
          startupInr: Math.min(1500, businessLimitInr),
          hours: Math.min(2.5, dailyHours),
          priceInr: Math.max(60, Math.round(base * 0.85)),
        },
      ];
    }
    return [
      {
        code: `${domainPack.business_category.toUpperCase()}_STARTER`,
        title: interpolate(t.flows.f02.optSmallPack, { offering: defaultOffering }),
        startupInr: Math.min(1800, businessLimitInr),
        hours: Math.min(3, dailyHours),
        priceInr: Math.round(base * 0.85),
      },
      {
        code: `${domainPack.business_category.toUpperCase()}_CORE`,
        title: interpolate(t.flows.f02.optRegular, { offering: defaultOffering }),
        startupInr: Math.min(3000, businessLimitInr),
        hours: Math.min(4, dailyHours),
        priceInr: base,
      },
      {
        code: `${domainPack.business_category.toUpperCase()}_CUSTOM`,
        title: interpolate(t.flows.f02.optSpecial, { offering: defaultOffering }),
        startupInr: Math.min(3500, businessLimitInr),
        hours: Math.min(5, dailyHours),
        priceInr: Math.round(base * 1.2),
      },
    ];
  }, [
    authToken,
    businessLimitInr,
    dailyHours,
    defaultOffering,
    defaultPrice,
    domainPack.business_category,
    guestDemandRange.medianPrice,
    isFood,
    language,
    serverOptions,
    t.flows.f02.foodOpt1,
    t.flows.f02.foodOpt2,
    t.flows.f02.foodOpt3,
    t.flows.f02.optRegular,
    t.flows.f02.optSmallPack,
    t.flows.f02.optSpecial,
  ]);

  const guestEvidenceScore = useMemo(() => {
    const unique = new Map<string, EvidenceEntry>();
    for (const item of evidence) {
      if (!unique.has(item.uid)) {
        unique.set(item.uid, item);
      }
    }
    let casual = 0;
    let family = 0;
    let refunded = 0;
    let fulfilledPaid = 0;
    let nonFamilyPaid = 0;
    let revenue = 0;

    for (const row of unique.values()) {
      const isFam = row.relationship === "family" || row.relationship === "friend";
      if (isFam) family += 1;
      if (row.refunded) {
        refunded += 1;
        continue;
      }
      if (row.paid && row.fulfilled && row.amountReceived > 0) {
        fulfilledPaid += 1;
        revenue += row.amountReceived;
        if (!isFam) nonFamilyPaid += 1;
      } else {
        casual += 1;
      }
    }

    const familyBiasWarning = family > 0 && (nonFamilyPaid === 0 || family >= nonFamilyPaid);
    const tier: "weak" | "emerging" | "validated" =
      nonFamilyPaid >= 5
        ? "validated"
        : nonFamilyPaid >= 1 || fulfilledPaid >= 3
          ? "emerging"
          : "weak";

    return {
      totalUnique: unique.size,
      casual,
      family,
      refunded,
      fulfilledPaid,
      nonFamilyPaid,
      revenue,
      familyBiasWarning,
      tier,
    };
  }, [evidence]);

  const evidenceDisplay =
    authToken && serverEvidenceScore
      ? {
          totalUnique: serverEvidenceScore.total_unique_responses,
          casual: serverEvidenceScore.casual_or_unpaid_replies,
          family: serverEvidenceScore.family_or_friend_replies,
          refunded: serverEvidenceScore.refunded_or_cancelled_excluded,
          fulfilledPaid: serverEvidenceScore.fulfilled_paid_orders,
          nonFamilyPaid: serverEvidenceScore.non_family_fulfilled_paid_orders,
          revenue: Number(serverEvidenceScore.validated_revenue_inr),
          familyBiasWarning: serverEvidenceScore.family_bias_warning,
          tier: serverEvidenceScore.evidence_tier,
        }
      : authToken
        ? {
            totalUnique: 0,
            casual: 0,
            family: 0,
            refunded: 0,
            fulfilledPaid: 0,
            nonFamilyPaid: 0,
            revenue: 0,
            familyBiasWarning: false,
            tier: "weak" as const,
          }
        : guestEvidenceScore;

  const displayPriceForCard = demandDisplay.medianPrice || defaultPrice;
  const whatsappCardText = isFood
    ? interpolate(t.flows.f02.whatsappFoodCard, { price: displayPriceForCard })
    : interpolate(t.flows.f02.whatsappDomainCard, {
        domain: domainTitle,
        offering: defaultOffering,
        price: displayPriceForCard,
        unit: unitLabel,
      });

  async function handleAcknowledgeCompliance() {
    if (missingFacts) return;
    setComplianceError(null);
    setComplianceBlockAlert(false);

    if (!authToken) {
      setComplianceAcknowledged(true);
      return;
    }

    setComplianceChecking(true);
    try {
      const parsedTurnover = annualTurnoverInput.trim();
      const parsedAge = Number(applicantAgeInput);
      const res = await apiClient.runComplianceCheck(
        {
          business_category: domainPack.business_category,
          ...(parsedTurnover ? { annual_turnover_inr: parsedTurnover } : {}),
          kind_of_business: domainPack.business_category,
          daily_meal_capacity: dailyCapacity,
          sales_channel: salesChannel,
          ...(tradeCategoryInput.trim() ? { trade_category: tradeCategoryInput.trim() } : {}),
          ...(Number.isFinite(parsedAge) && parsedAge >= 14
            ? { applicant_age_years: parsedAge }
            : {}),
          is_urban_street_vendor: domainPack.business_category === "retail_vending",
          has_vending_certificate_or_lor: false,
          has_physical_commercial_shop: false,
          employee_count: 0,
          interstate_supply: false,
          acknowledge_compliance: true,
        },
        authToken,
      );
      setComplianceResponse(res);
      const allowed = Boolean(res.acknowledged && res.can_proceed_to_paid_sales);
      setComplianceAcknowledged(allowed);
      if (!allowed) {
        setComplianceBlockAlert(true);
        setComplianceError(
          pickLocalized(language, {
            te: res.alert_te,
            hi: res.alert_hi,
            en: res.alert_en,
          }),
        );
      }
    } catch {
      setComplianceAcknowledged(false);
      setComplianceResponse(null);
      setComplianceBlockAlert(true);
      setComplianceError(t.flows.f02.complianceError);
    } finally {
      setComplianceChecking(false);
    }
  }

  async function handleAddCompetitor() {
    const parsedPrice = Number(compPriceInput);
    const label =
      compNameInput.trim() ||
      interpolate(t.flows.f02.nearbyShopDefault, { num: competitors.length + 1 });
    const price =
      Number.isFinite(parsedPrice) && parsedPrice > 0
        ? parsedPrice
        : competitors.length % 2 === 0
          ? defaultPrice + 10
          : Math.max(50, defaultPrice - 10);

    if (!authToken) {
      setCompetitors((prev) => [
        ...prev,
        {
          id: `obs-${prev.length + 1}`,
          label,
          item: domainPack.default_offering_name.en ?? defaultOffering,
          priceInr: price,
          radiusKm: 2,
          reachable: 50,
          dailyCap: 12,
        },
      ]);
      setCompNameInput("");
      setCompPriceInput("");
      return;
    }

    try {
      await apiClient.createCompetitor(
        {
          competitor_label: label,
          item_name: domainPack.default_offering_name.en ?? defaultOffering,
          observed_price_inr: String(price),
          service_radius_km: "2.00",
          reachable_customers: 50,
          daily_capacity_bound: 12,
        },
        authToken,
      );
      setCompNameInput("");
      setCompPriceInput("");
      const [rows, range] = await Promise.all([
        apiClient.listCompetitors(authToken),
        apiClient.getDemandRange(authToken),
      ]);
      setCompetitors(
        rows.map((r) => ({
          id: r.id,
          label: r.competitor_label,
          item: r.item_name,
          priceInr: Number(r.observed_price_inr),
          radiusKm: Number(r.service_radius_km),
          reachable: r.reachable_customers,
          dailyCap: r.daily_capacity_bound,
        })),
      );
      setServerDemandRange(range);
    } catch {
      // Leave state unchanged on error
    }
  }

  async function handleLaunchPilot() {
    const serverApproved =
      !authToken ||
      Boolean(complianceResponse?.acknowledged && complianceResponse?.can_proceed_to_paid_sales);

    if (!complianceAcknowledged || !serverApproved) {
      setComplianceBlockAlert(true);
      return;
    }
    setComplianceBlockAlert(false);
    setPilotError(null);

    if (!authToken) {
      setPilotActive(true);
      return;
    }

    if (pilotId) {
      setPilotActive(true);
      return;
    }

    try {
      const created = await apiClient.createPilotExperiment(
        {
          business_category: domainPack.business_category,
          option_title: boundedOptions[0]?.title ?? domainTitle,
          duration_days: 7,
          spend_cap_inr: String(Math.min(1000, businessLimitInr || 1000)),
          item_price_inr: String(demandDisplay.medianPrice || defaultPrice),
          accepts_paid_orders: true,
          menu_items_te: [defaultOffering || domainTitle],
        },
        authToken,
      );
      setPilotId(created.id);
      setPilotActive(true);
      const score = await apiClient.getPilotScore(created.id, authToken);
      setServerEvidenceScore(score);
    } catch {
      setPilotError(t.flows.f02.pilotStartError);
    }
  }

  async function addEvidenceSafely(entry: EvidenceEntry) {
    setDuplicateNotice(false);
    setEvidenceNotice(null);

    if (!authToken) {
      setEvidence((prev) => {
        if (prev.some((e) => e.uid === entry.uid)) {
          setDuplicateNotice(true);
          return prev;
        }
        return [...prev, entry];
      });
      return;
    }

    if (!pilotId) {
      setEvidenceNotice(t.flows.f02.evidenceNeedPilot);
      return;
    }

    try {
      const rec = await apiClient.recordPilotEvidence(
        {
          pilot_id: pilotId,
          response_uid: entry.uid,
          relationship_tag: entry.relationship,
          offered_price_inr: String(defaultPrice),
          amount_received_inr: String(entry.amountReceived),
          payment_status: entry.paid ? "paid" : "unpaid",
          fulfilment_status: entry.fulfilled ? "fulfilled" : "pending",
          refund_status: entry.refunded ? "refunded" : "none",
          evidence_source: "self_reported",
        },
        authToken,
      );
      if (rec.is_duplicate) {
        setDuplicateNotice(true);
      }
      const score = await apiClient.getPilotScore(pilotId, authToken);
      setServerEvidenceScore(score);
    } catch {
      setEvidenceNotice(t.flows.f02.pilotStartError);
    }
  }

  return (
    <div className="space-y-4" data-testid="f02-flow">
      <div className="flex items-start justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink">
            {t.cards.f02.title} — {domainTitle}
          </h2>
          <p className="text-sm text-inkMuted">{t.cards.f02.desc}</p>
        </div>
        <ListenPill
          variant="icon"
          text={`${t.cards.f02.title}. ${t.cards.f02.desc}`}
          ariaLabel={`${t.repeatAudio}: ${t.cards.f02.title}`}
          language={language}
          silentMode={silentMode}
          slowMode={true}
          onSpoken={onCaptionUpdate}
        />
      </div>

      {/* Rules Before Selling */}
      <section
        data-testid="f02-compliance-card"
        className="space-y-3 rounded-2xl border-2 border-accent bg-surfaceRaised p-4"
      >
        <div className="flex items-start gap-2.5">
          <span
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--tint-marigold-bg)", color: "var(--tint-marigold-fg)" }}
          >
            <ShieldAlert className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-ink">
              {isFood
                ? t.flows.f02.foodRulesTitle
                : `${domainTitle} — ${t.flows.f02.complianceHeading}`}
            </h3>
            <p className="mt-1 text-sm text-inkMuted">
              {isFood
                ? t.flows.f02.foodRulesDesc
                : domainPack.compliance_rule_ids
                    .slice(0, 3)
                    .map((code) => humanizeRuleName(code, code, language))
                    .join(" · ")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="channel-direct"
            aria-pressed={salesChannel === "direct_neighbourhood"}
            onClick={() => setSalesChannel("direct_neighbourhood")}
            className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              salesChannel === "direct_neighbourhood"
                ? "border-primary bg-primary text-primaryInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {t.flows.f02.channelDirect}
          </button>
          <button
            type="button"
            data-testid="channel-aggregator"
            aria-pressed={salesChannel === "delivery_aggregator"}
            onClick={() => setSalesChannel("delivery_aggregator")}
            className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              salesChannel === "delivery_aggregator"
                ? "border-primary bg-primary text-primaryInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {t.flows.f02.channelAggregator}
          </button>
          <button
            type="button"
            data-testid="channel-missing"
            aria-pressed={salesChannel === ""}
            onClick={() => {
              setSalesChannel("");
              setComplianceAcknowledged(false);
            }}
            className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-semibold text-inkMuted"
          >
            {t.flows.f02.channelMissing}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-bold text-ink">
            <span>
              {pickLocalized(language, {
                te: "అంచనా వార్షిక ఆదాయం (₹)",
                hi: "अनुमानित सालाना कमाई (₹)",
                en: "Estimated yearly sales (₹)",
              })}
            </span>
            <input
              type="number"
              min={0}
              value={annualTurnoverInput}
              onChange={(e) => {
                setAnnualTurnoverInput(e.target.value);
                setComplianceAcknowledged(false);
              }}
              placeholder={pickLocalized(language, {
                te: "ఉదా: 360000",
                hi: "उदा: 360000",
                en: "e.g. 360000",
              })}
              data-testid="f02-turnover-input"
              className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm text-ink tabular-nums"
            />
          </label>
          {(domainPack.business_category === "tailoring" ||
            domainPack.business_category === "care_repair" ||
            domainPack.business_category === "crafts") && (
            <>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>
                  {pickLocalized(language, {
                    te: "దరఖాస్తుదారు వయసు",
                    hi: "आवेदक की उम्र",
                    en: "Applicant age (years)",
                  })}
                </span>
                <input
                  type="number"
                  min={14}
                  max={100}
                  value={applicantAgeInput}
                  onChange={(e) => {
                    setApplicantAgeInput(e.target.value);
                    setComplianceAcknowledged(false);
                  }}
                  placeholder={pickLocalized(language, {
                    te: "ఉదా: 30",
                    hi: "उदा: 30",
                    en: "e.g. 30",
                  })}
                  data-testid="f02-age-input"
                  className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm text-ink tabular-nums"
                />
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>
                  {pickLocalized(language, {
                    te: "సాంప్రదాయ వృత్తి",
                    hi: "काम / व्यवसाय",
                    en: "Trade (e.g. darzi, potter)",
                  })}
                </span>
                <input
                  type="text"
                  value={tradeCategoryInput}
                  onChange={(e) => {
                    setTradeCategoryInput(e.target.value);
                    setComplianceAcknowledged(false);
                  }}
                  placeholder={pickLocalized(language, {
                    te: "ఉదా: darzi",
                    hi: "उदा: darzi",
                    en: "e.g. darzi",
                  })}
                  data-testid="f02-trade-input"
                  className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm text-ink"
                />
              </label>
            </>
          )}
        </div>

        <div className="space-y-2.5">
          {isFood ? (
            <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
              <div className="font-bold text-ink">
                FSSAI ·{" "}
                <span data-testid="fssai-outcome" className="text-primary">
                  {humanizePolicyOutcome(
                    complianceResponse?.fssai?.outcome ??
                      (missingFacts ? "missing_facts" : "applicable"),
                    language,
                  )}
                </span>
              </div>
              <p className="mt-1 text-inkMuted">
                {missingFacts
                  ? t.flows.f02.chooseChannelHint
                  : interpolate(t.flows.f02.fssaiDetail, { capacity: dailyCapacity })}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
              <div className="font-bold text-ink">
                {humanizeRuleName(domainPack.compliance_rule_ids[0], domainTitle, language)} ·{" "}
                <span data-testid="domain-primary-rule-outcome" className="text-primary">
                  {humanizePolicyOutcome(
                    complianceResponse?.domain_evaluations?.[0]?.outcome ??
                      (missingFacts ? "missing_facts" : "applicable"),
                    language,
                  )}
                </span>
              </div>
              <p className="mt-1 text-inkMuted">
                {missingFacts
                  ? t.flows.f02.chooseChannelHint
                  : interpolate(t.flows.f02.domainRuleDetail, {
                      domain: domainTitle,
                      capacity: dailyCapacity,
                      unit: unitLabel,
                    })}
              </p>
            </div>
          )}

          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
            <div className="font-bold text-ink">
              GST ·{" "}
              <span data-testid="gst-outcome" className="text-primary">
                {complianceResponse?.gst?.matched_tier
                  ? humanizePolicyOutcome(complianceResponse.gst.matched_tier, language)
                  : missingFacts
                    ? humanizePolicyOutcome("missing_facts", language)
                    : gstAggregatorApplied
                      ? t.flows.f02.gstAggregatorTier
                      : domainPack.business_category === "retail_vending" ||
                          domainPack.business_category === "crafts"
                        ? t.flows.f02.gstBelow40L
                        : t.flows.f02.gstBelow20L}
              </span>
            </div>
            <p className="mt-1 text-inkMuted">
              {gstAggregatorApplied ? t.flows.f02.gstAggregatorDesc : t.flows.f02.gstDirectDesc}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={missingFacts || complianceChecking}
            data-testid="acknowledge-compliance-btn"
            onClick={() => void handleAcknowledgeCompliance()}
            className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primaryInk disabled:opacity-50"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {complianceChecking
                ? t.flows.f02.complianceChecking
                : complianceAcknowledged
                  ? t.flows.f02.acknowledgedBtn
                  : t.flows.f02.acknowledgeBtn}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setDailyCapacity((c) => (c >= 30 ? 10 : c + 5))}
            className="min-h-[52px] rounded-2xl border border-borderSubtle bg-surfaceSubtle px-4 py-3 text-sm font-semibold tabular-nums text-ink"
          >
            {interpolate(t.flows.f02.capacityPerDay, { capacity: dailyCapacity })}
          </button>
        </div>

        {complianceError && (
          <p role="alert" data-testid="f02-compliance-error" className="text-sm font-bold text-danger">
            {complianceError}
          </p>
        )}
      </section>

      {/* 3 Safe Starter Options */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <Scale className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">
            {interpolate(t.flows.f02.optionsHeading, {
              limit: businessLimitInr,
              hours: dailyHours,
            })}
          </h3>
        </div>
        <div className="space-y-2.5">
          {boundedOptions.map((opt) => (
            <div
              key={opt.code}
              className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5"
            >
              <div className="text-base font-bold text-ink">{opt.title}</div>
              <div className="mt-2 flex flex-wrap gap-3 text-sm tabular-nums text-inkMuted">
                <span>
                  {t.flows.f02.startCostLabel}:{" "}
                  <strong className="text-ink">₹{opt.startupInr}</strong>
                </span>
                <span>
                  {t.flows.f02.timeLabel}:{" "}
                  <strong className="text-ink">
                    {opt.hours} {t.flows.f01.hourUnit}
                  </strong>
                </span>
                <span>
                  {t.flows.f02.priceLabel}:{" "}
                  <strong className="text-primary">
                    ₹{opt.priceInr}/{unitLabel}
                  </strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Nearby Prices */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <Store className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h3 className="text-base font-bold text-ink">{t.flows.f02.competitorsHeading}</h3>
          </div>
          <button
            type="button"
            data-testid="add-competitor-btn"
            onClick={() => void handleAddCompetitor()}
            className="min-h-[48px] rounded-xl border border-primary bg-primarySoft px-4 py-2 text-sm font-bold text-primary"
          >
            {t.flows.f02.addCompetitorBtn}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-bold text-ink">
            <span>{t.flows.f02.compNamePlaceholder}</span>
            <input
              type="text"
              value={compNameInput}
              onChange={(e) => setCompNameInput(e.target.value)}
              placeholder={t.flows.f02.compNamePlaceholder}
              data-testid="comp-name-input"
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base text-ink"
            />
          </label>
          <label className="space-y-1 text-sm font-bold text-ink">
            <span>{t.flows.f02.compPricePlaceholder}</span>
            <input
              type="number"
              min="1"
              value={compPriceInput}
              onChange={(e) => setCompPriceInput(e.target.value)}
              placeholder="0"
              data-testid="comp-price-input"
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base tabular-nums text-ink"
            />
          </label>
        </div>

        {!demandDisplay.hasData ? (
          <p
            data-testid="comp-empty-state"
            className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm text-inkMuted"
          >
            {t.flows.f02.compEmptyState}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5">
            <div className="flex items-center justify-between rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
              <span className="text-inkMuted">{t.flows.f02.nearbyPriceRange}</span>
              <span className="text-base font-bold tabular-nums text-ink">
                ₹{demandDisplay.minPrice} – ₹{demandDisplay.maxPrice}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
              <span className="text-inkMuted">{t.flows.f02.dailyLimitLabel}</span>
              <span className="text-base font-bold tabular-nums text-ink">
                {interpolate(t.flows.f02.unitPerDay, { count: demandDisplay.cap, unit: unitLabel })}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-borderSubtle bg-primarySoft p-3.5 text-sm">
              <span className="font-semibold text-primary">{t.flows.f02.weeklyOrdersLabel}</span>
              <span className="text-base font-extrabold tabular-nums text-primary">
                {interpolate(t.flows.f02.weeklyRange, {
                  low: demandDisplay.weeklyLow,
                  high: demandDisplay.weeklyHigh,
                })}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 7-Day Small Trial */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink">{t.flows.f02.pilotHeading}</h3>
          <button
            type="button"
            data-testid="launch-pilot-btn"
            onClick={() => void handleLaunchPilot()}
            className="min-h-[48px] rounded-2xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk hover:bg-primaryHover"
          >
            {pilotActive ? t.flows.f02.pilotActiveBtn : t.flows.f02.launchPilotBtn}
          </button>
        </div>

        {complianceBlockAlert && (
          <div
            role="alert"
            data-testid="a05-compliance-block-alert"
            className="flex items-start gap-2.5 rounded-xl border-2 border-danger bg-dangerSoft p-3.5 text-sm font-bold text-dangerInk"
          >
            <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {isFood ? t.flows.f02.complianceBlockFood : t.flows.f02.complianceBlockDomain}
            </span>
          </div>
        )}

        {pilotError && (
          <p role="alert" className="text-sm font-bold text-danger">
            {pilotError}
          </p>
        )}

        {pilotActive && (
          <div className="space-y-3 rounded-xl border border-primary bg-surfaceSubtle p-3.5 text-sm">
            <p className="font-semibold text-ink">{whatsappCardText}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  if (navigator.clipboard) {
                    void navigator.clipboard.writeText(whatsappCardText);
                  }
                  setCopiedMenu(true);
                }}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-borderStrong bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
              >
                <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                <span>{copiedMenu ? t.flows.f02.copiedBtn : t.flows.f02.copyWhatsappBtn}</span>
              </button>
              <ListenPill
                text={whatsappCardText}
                label={t.repeatAudio}
                ariaLabel={`${t.repeatAudio}: ${t.flows.f02.pilotHeading}`}
                language={language}
                silentMode={silentMode}
                onSpoken={onCaptionUpdate}
              />
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-borderStrong bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>{t.flows.f02.printBtn}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Real Paid Orders */}
      <section
        data-testid="evidence-quality-meter"
        className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <TrendingUp className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h3 className="text-base font-bold text-ink">{t.flows.f02.evidenceHeading}</h3>
          </div>
          <span
            data-testid="evidence-tier-badge"
            className={`rounded-full px-3.5 py-1 text-sm font-bold ${
              evidenceDisplay.tier === "validated"
                ? "bg-primary text-primaryInk"
                : evidenceDisplay.tier === "emerging"
                  ? "bg-practiceBg text-practiceInk"
                  : "border border-danger bg-dangerSoft text-dangerInk"
            }`}
          >
            {humanizeEvidenceTier(evidenceDisplay.tier, language)}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="add-paid-neighbour-order"
            onClick={() =>
              void addEvidenceSafely({
                uid: `paid-order-${Date.now()}-${evidence.length + 1}`,
                relationship: "neighbour",
                amountReceived: demandDisplay.medianPrice || defaultPrice,
                paid: true,
                fulfilled: true,
                refunded: false,
              })
            }
            className="min-h-[48px] rounded-xl bg-primary px-3.5 py-2.5 text-sm font-bold text-primaryInk"
          >
            {t.flows.f02.evidencePaidBtn}
          </button>
        </div>

        {evidenceNotice && (
          <p role="status" className="text-sm font-semibold text-accent">
            {evidenceNotice}
          </p>
        )}

        {duplicateNotice && (
          <p
            role="status"
            data-testid="duplicate-excluded-notice"
            className="text-sm font-bold text-accent"
          >
            {t.flows.f02.duplicateNotice}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm">
            <div className="text-inkMuted">{t.flows.f02.evFamilyLabel}</div>
            <div data-testid="ev-casual-count" className="mt-1 text-lg font-extrabold tabular-nums text-ink">
              {interpolate(t.flows.f02.evidenceFamCount, {
                casual: evidenceDisplay.casual,
                family: evidenceDisplay.family,
              })}
            </div>
          </div>
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm">
            <div className="text-inkMuted">{t.flows.f02.evPaidLabel}</div>
            <div data-testid="ev-paid-count" className="mt-1 text-lg font-extrabold tabular-nums text-primary">
              {interpolate(t.flows.f02.evidencePaidCount, {
                paid: evidenceDisplay.fulfilledPaid,
                ext: evidenceDisplay.nonFamilyPaid,
              })}
            </div>
          </div>
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm">
            <div className="text-inkMuted">{t.flows.f02.evRefundLabel}</div>
            <div data-testid="ev-refund-count" className="mt-1 text-lg font-extrabold tabular-nums text-ink">
              {evidenceDisplay.refunded}
            </div>
          </div>
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm">
            <div className="text-inkMuted">{t.flows.f02.evRevenueLabel}</div>
            <div data-testid="ev-revenue" className="mt-1 text-lg font-extrabold tabular-nums text-primary">
              ₹{evidenceDisplay.revenue}
            </div>
          </div>
        </div>

        {evidenceDisplay.familyBiasWarning && (
          <div
            role="status"
            data-testid="family-bias-warning"
            className="rounded-xl border border-accent bg-practiceBg p-3.5 text-sm font-bold text-practiceInk"
          >
            {t.flows.f02.evFamilyBiasWarning}
          </div>
        )}
      </section>
    </div>
  );
}
