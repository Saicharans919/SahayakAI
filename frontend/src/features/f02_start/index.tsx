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

import { apiClient, type DomainPackConfig } from "../../api/client";
import { ListenPill } from "../../components/ListenPill";
import type { Language, TranslationBundle } from "../../i18n";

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
  const isTe = language === "te";
  const isFood = domainPack.business_category === "food";
  const unitLabel = domainPack.unit_labels[language] ?? domainPack.unit_label;
  const domainTitle = domainPack.display_names[language] ?? domainPack.display_names.en ?? "";
  const defaultPrice = Number(domainPack.default_economics.selling_price_per_unit_inr || 100);

  const [salesChannel, setSalesChannel] = useState<
    "direct_neighbourhood" | "delivery_aggregator" | ""
  >("direct_neighbourhood");
  const [dailyCapacity, setDailyCapacity] = useState<number>(
    domainPack.default_economics.daily_units || 15,
  );
  const [complianceAcknowledged, setComplianceAcknowledged] = useState(false);

  const [competitors, setCompetitors] = useState<CompetitorEntry[]>([
    {
      id: "obs-1",
      label: isFood ? "Local Tiffin Centre" : `Nearby ${domainTitle}`,
      item: domainPack.default_offering_name.en ?? "Standard Offer",
      priceInr: defaultPrice,
      radiusKm: 2,
      reachable: 60,
      dailyCap: 15,
    },
  ]);

  const [pilotId, setPilotId] = useState<string | null>(null);
  const [pilotActive, setPilotActive] = useState(false);
  const [complianceBlockAlert, setComplianceBlockAlert] = useState(false);
  const [copiedMenu, setCopiedMenu] = useState(false);
  const [evidence, setEvidence] = useState<EvidenceEntry[]>([]);
  const [duplicateNotice, setDuplicateNotice] = useState(false);

  useEffect(() => {
    if (!authToken) return;
    void apiClient
      .listCompetitors(authToken)
      .then((rows) => {
        if (rows.length > 0) {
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
        }
      })
      .catch(() => {});
    void apiClient
      .listPilotExperiments(authToken)
      .then((exps) => {
        if (exps.length > 0 && exps[0]) {
          setPilotId(exps[0].id);
          setPilotActive(true);
        }
      })
      .catch(() => {});
  }, [authToken]);

  const missingFacts = salesChannel === "";
  const gstAggregatorApplied = salesChannel === "delivery_aggregator";

  const demandRange = useMemo(() => {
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

  const boundedOptions = useMemo(() => {
    const base = demandRange.medianPrice || defaultPrice;
    if (isFood) {
      return [
        {
          code: "MORNING_TIFFINS",
          title: isTe ? "ఉదయం ఇంటి టిఫిన్లు" : "Morning Home Tiffins",
          startupInr: Math.min(1800, businessLimitInr),
          hours: Math.min(3, dailyHours),
          priceInr: Math.max(50, Math.round(base * 0.75)),
        },
        {
          code: "HOMESTYLE_LUNCH_BOX",
          title: isTe ? "మధ్యాహ్నం ఇంటి భోజనం" : "Home Lunch Boxes",
          startupInr: Math.min(3200, businessLimitInr),
          hours: Math.min(4, dailyHours),
          priceInr: Math.max(80, base),
        },
        {
          code: "EVENING_CURRIES_SNACKS",
          title: isTe ? "సాయంత్రం కర్రీలు & చపాతీ" : "Evening Curries & Chapati",
          startupInr: Math.min(1500, businessLimitInr),
          hours: Math.min(2.5, dailyHours),
          priceInr: Math.max(60, Math.round(base * 0.85)),
        },
      ];
    }
    const offering =
      domainPack.default_offering_name[language] ?? domainPack.default_offering_name.en ?? "Offer";
    return [
      {
        code: `${domainPack.business_category.toUpperCase()}_STARTER`,
        title: `${offering} — Small Pack`,
        startupInr: Math.min(1800, businessLimitInr),
        hours: Math.min(3, dailyHours),
        priceInr: Math.round(base * 0.85),
      },
      {
        code: `${domainPack.business_category.toUpperCase()}_CORE`,
        title: `${offering} — Regular`,
        startupInr: Math.min(3000, businessLimitInr),
        hours: Math.min(4, dailyHours),
        priceInr: base,
      },
      {
        code: `${domainPack.business_category.toUpperCase()}_CUSTOM`,
        title: `${offering} — Special`,
        startupInr: Math.min(3500, businessLimitInr),
        hours: Math.min(5, dailyHours),
        priceInr: Math.round(base * 1.2),
      },
    ];
  }, [
    businessLimitInr,
    dailyHours,
    defaultPrice,
    demandRange.medianPrice,
    domainPack.business_category,
    domainPack.default_offering_name,
    isFood,
    isTe,
    language,
  ]);

  const evidenceScore = useMemo(() => {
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

  const whatsappCardText = isFood
    ? `నమస్కారం! మా ఇంట్లో తాజాగా వండిన ఇంటి భోజన టిఫిన్ బాక్స్ కేవలం ₹${demandRange.medianPrice || 100} కే అందుబాటులో ఉంది. రేపటి ఆర్డర్ కోసం ఈ రాత్రి 8 లోపు WhatsApp చేయండి.`
    : `${domainTitle}: ${domainPack.default_offering_name[language] ?? domainPack.default_offering_name.en} ₹${demandRange.medianPrice || defaultPrice}/${unitLabel}. Message on WhatsApp to book.`;

  async function handleAcknowledgeCompliance() {
    setComplianceAcknowledged(true);
    setComplianceBlockAlert(false);
    if (authToken) {
      try {
        await apiClient.runComplianceCheck(
          {
            business_category: domainPack.business_category,
            annual_turnover_inr: "360000",
            kind_of_business: domainPack.business_category,
            daily_meal_capacity: dailyCapacity,
            sales_channel: salesChannel || "direct_neighbourhood",
            trade_category:
              domainPack.business_category === "tailoring" ? "darzi" : domainPack.business_category,
            applicant_age_years: 30,
            is_urban_street_vendor: domainPack.business_category === "retail_vending",
            has_vending_certificate_or_lor: false,
            has_physical_commercial_shop: false,
            employee_count: 0,
            interstate_supply: false,
            acknowledge_compliance: true,
          },
          authToken,
        );
      } catch {
        // Offline/jsdom fallback
      }
    }
  }

  async function handleAddCompetitor() {
    const newObs: CompetitorEntry = {
      id: `obs-${competitors.length + 1}`,
      label: `Nearby Shop #${competitors.length + 1}`,
      item: domainPack.default_offering_name.en ?? "Standard Offer",
      priceInr: competitors.length % 2 === 0 ? defaultPrice + 10 : Math.max(50, defaultPrice - 10),
      radiusKm: 2,
      reachable: 50,
      dailyCap: 12,
    };
    setCompetitors((prev) => [...prev, newObs]);
    if (authToken) {
      try {
        await apiClient.createCompetitor(
          {
            competitor_label: newObs.label,
            item_name: newObs.item,
            observed_price_inr: String(newObs.priceInr),
            service_radius_km: "2.00",
            reachable_customers: 50,
            daily_capacity_bound: 12,
          },
          authToken,
        );
      } catch {
        // Ignore offline errors
      }
    }
  }

  async function handleLaunchPilot() {
    if (!complianceAcknowledged) {
      setComplianceBlockAlert(true);
      return;
    }
    setComplianceBlockAlert(false);
    setPilotActive(true);
    if (authToken && !pilotId) {
      try {
        const created = await apiClient.createPilotExperiment(
          {
            business_category: domainPack.business_category,
            option_title: boundedOptions[0]?.title ?? domainTitle,
            duration_days: 7,
            spend_cap_inr: String(Math.min(1000, businessLimitInr || 1000)),
            item_price_inr: String(demandRange.medianPrice || defaultPrice),
            accepts_paid_orders: true,
            menu_items_te: [domainPack.default_offering_name.te ?? "ప్రత్యేక ఆఫర్"],
          },
          authToken,
        );
        setPilotId(created.id);
      } catch {
        // Offline/jsdom fallback
      }
    }
  }

  function addEvidenceSafely(entry: EvidenceEntry) {
    setDuplicateNotice(false);
    setEvidence((prev) => {
      if (prev.some((e) => e.uid === entry.uid)) {
        setDuplicateNotice(true);
        return prev;
      }
      return [...prev, entry];
    });
    if (authToken && pilotId) {
      void apiClient
        .recordPilotEvidence(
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
        )
        .catch(() => {});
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
                ? isTe
                  ? "అమ్మకాల ముందు FSSAI & GST నిబంధనలు"
                  : "Food Safety (FSSAI) & GST Check"
                : `${domainTitle} — ${t.flows.f02.complianceHeading}`}
            </h3>
            <p className="mt-1 text-sm text-inkMuted">
              {isFood
                ? isTe
                  ? "ఆహారం అమ్మే ముందు ₹100/సంవత్సరం FSSAI నమోదు తప్పనిసరి."
                  : "Basic FSSAI Registration (₹100/yr) is needed before paid food sales."
                : `${domainPack.compliance_rule_ids.slice(0, 3).join(", ")}`}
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
            {isTe ? "నేరుగా ఇంటి వద్ద" : "Direct to Neighbours"}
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
            {isTe ? "డెలివరీ యాప్ (Sec 9(5))" : "Delivery App (Sec 9(5))"}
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
            {isTe ? "ఇంకా నిర్ణయించలేదు" : "Not Decided Yet"}
          </button>
        </div>

        <div className="space-y-2.5">
          {isFood ? (
            <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
              <div className="font-bold text-ink">
                FSSAI ·{" "}
                <span data-testid="fssai-outcome" className="text-primary">
                  {missingFacts ? "missing_facts" : "applicable"}
                </span>
              </div>
              <p className="mt-1 text-inkMuted">
                {missingFacts
                  ? isTe
                    ? "ఎలా అమ్ముతారో పైన ఎంచుకోండి."
                    : "Choose how you will sell above."
                  : isTe
                    ? `ప్రాథమిక నమోదు (₹100/సం) · రోజుకు ${dailyCapacity} భోజనాలు · foscos.fssai.gov.in`
                    : `Basic Registration (₹100/yr) · ${dailyCapacity} meals/day · foscos.fssai.gov.in`}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
              <div className="font-bold text-ink">
                {domainPack.compliance_rule_ids[0]} ·{" "}
                <span data-testid="domain-primary-rule-outcome" className="text-primary">
                  {missingFacts ? "missing_facts" : "applicable"}
                </span>
              </div>
              <p className="mt-1 text-inkMuted">
                {missingFacts
                  ? "Choose how you will sell above."
                  : `${domainTitle} (${dailyCapacity} ${unitLabel}/day).`}
              </p>
            </div>
          )}

          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
            <div className="font-bold text-ink">
              GST ·{" "}
              <span data-testid="gst-outcome" className="text-primary">
                {missingFacts
                  ? "missing_facts"
                  : gstAggregatorApplied
                    ? "Sec 9(5) 5% App GST"
                    : domainPack.business_category === "retail_vending" ||
                        domainPack.business_category === "crafts"
                      ? "Below ₹40L Limit"
                      : "Below ₹20L Limit"}
              </span>
            </div>
            <p className="mt-1 text-inkMuted">
              {gstAggregatorApplied
                ? isTe
                  ? "యాప్ 5% GST కడుతుంది, కానీ ఆ అమ్మకాలు మొత్తం పరిమితిలో లెక్కించబడతాయి."
                  : "Delivery apps pay 5% GST, and those sales still count toward your yearly total."
                : isTe
                  ? "చిన్న వ్యాపారానికి సాధారణ మార్గదర్శకం — పెద్దదైతే CSC/CA ని అడగండి."
                  : "Basic check for small businesses — ask a local CSC/CA as you grow."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={missingFacts}
            data-testid="acknowledge-compliance-btn"
            onClick={() => void handleAcknowledgeCompliance()}
            className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primaryInk disabled:opacity-50"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {complianceAcknowledged ? t.flows.f02.acknowledgedBtn : t.flows.f02.acknowledgeBtn}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setDailyCapacity((c) => (c >= 30 ? 10 : c + 5))}
            className="min-h-[52px] rounded-2xl border border-borderSubtle bg-surfaceSubtle px-4 py-3 text-sm font-semibold tabular-nums text-ink"
          >
            {isTe ? `${dailyCapacity}/రోజు` : `${dailyCapacity}/day`}
          </button>
        </div>
      </section>

      {/* 3 Safe Starter Options */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <Scale className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">
            {isTe
              ? `మీ ₹${businessLimitInr} & ${dailyHours} గం లో 3 ఎంపికలు`
              : `3 Safe Ideas (Within ₹${businessLimitInr} & ${dailyHours}h/day)`}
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
                  {isTe ? "ప్రారంభ ఖర్చు" : "Start"}: <strong className="text-ink">₹{opt.startupInr}</strong>
                </span>
                <span>
                  {isTe ? "సమయం" : "Time"}: <strong className="text-ink">{opt.hours}h/day</strong>
                </span>
                <span>
                  {isTe ? "ధర" : "Price"}:{" "}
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
            className="min-h-[44px] rounded-xl border border-primary bg-primarySoft px-3.5 py-2 text-sm font-bold text-primary"
          >
            {t.flows.f02.addCompetitorBtn}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          <div className="flex items-center justify-between rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
            <span className="text-inkMuted">{isTe ? "దగ్గరి ధర పరిధి" : "Nearby Price Range"}</span>
            <span className="text-base font-bold tabular-nums text-ink">
              ₹{demandRange.minPrice} – ₹{demandRange.maxPrice}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
            <span className="text-inkMuted">{isTe ? "రోజువారీ పరిమితి" : "Daily Limit"}</span>
            <span className="text-base font-bold tabular-nums text-ink">
              {demandRange.cap} {unitLabel}/day
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-borderSubtle bg-primarySoft p-3.5 text-sm">
            <span className="font-semibold text-primary">
              {isTe ? "వారానికి అంచనా ఆర్డర్లు" : "Expected Weekly Orders"}
            </span>
            <span className="text-base font-extrabold tabular-nums text-primary">
              {demandRange.weeklyLow} – {demandRange.weeklyHigh}/wk
            </span>
          </div>
        </div>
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
            {pilotActive
              ? isTe
                ? "7-రోజుల పరీక్ష సిద్ధం ✓"
                : "7-Day Trial Active ✓"
              : t.flows.f02.launchPilotBtn}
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
              {isFood
                ? isTe
                  ? "అమ్మకాలు మొదలుపెట్టే ముందు పైన ఉన్న FSSAI & GST నిబంధనలను నిర్ధారించండి."
                  : "Check and confirm the FSSAI & GST rules above before starting paid sales."
                : "Confirm the rules above before starting your 7-day trial."}
            </span>
          </div>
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
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
              >
                <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                <span>{copiedMenu ? "Copied ✓" : isTe ? "WhatsApp కాపీ" : "Copy WhatsApp Text"}</span>
              </button>
              <ListenPill
                text={whatsappCardText}
                label={t.repeatAudio}
                ariaLabel={`${t.repeatAudio}: ${t.flows.f02.pilotHeading}`}
                language={language}
                silentMode={silentMode}
                slowMode={true}
                onSpoken={onCaptionUpdate}
              />
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>{isTe ? "ప్రింట్" : "Print"}</span>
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
              evidenceScore.tier === "validated"
                ? "bg-primary text-primaryInk"
                : evidenceScore.tier === "emerging"
                  ? "bg-practiceBg text-practiceInk"
                  : "border border-danger bg-dangerSoft text-dangerInk"
            }`}
          >
            {evidenceScore.tier}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="sim-30-family-replies"
            onClick={() => {
              const batch: EvidenceEntry[] = Array.from({ length: 30 }, (_, i) => ({
                uid: `fam-reply-${i + 1}`,
                relationship: i % 2 === 0 ? "family" : "friend",
                amountReceived: 0,
                paid: false,
                fulfilled: false,
                refunded: false,
              }));
              setEvidence(batch);
              setDuplicateNotice(false);
            }}
            className="min-h-[48px] rounded-xl border border-accent bg-practiceBg px-3.5 py-2.5 text-sm font-bold text-practiceInk"
          >
            {isTe ? "30 కుటుంబ సమాధానాలు (0 చెల్లింపులు)" : "30 Family Replies (0 Paid)"}
          </button>

          <button
            type="button"
            data-testid="add-paid-neighbour-order"
            onClick={() =>
              addEvidenceSafely({
                uid: `paid-order-${evidence.length + 1}`,
                relationship: "neighbour",
                amountReceived: demandRange.medianPrice || defaultPrice,
                paid: true,
                fulfilled: true,
                refunded: false,
              })
            }
            className="min-h-[48px] rounded-xl bg-primary px-3.5 py-2.5 text-sm font-bold text-primaryInk"
          >
            {isTe ? "+1 చెల్లించిన బయటి ఆర్డర్" : "+1 Paid Neighbour Order"}
          </button>

          <button
            type="button"
            data-testid="add-refunded-order"
            onClick={() =>
              addEvidenceSafely({
                uid: `refund-order-${evidence.length + 1}`,
                relationship: "stranger",
                amountReceived: defaultPrice,
                paid: true,
                fulfilled: true,
                refunded: true,
              })
            }
            className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-bold text-ink"
          >
            {isTe ? "+1 రీఫండ్ ఆర్డర్" : "+1 Refunded Order"}
          </button>

          <button
            type="button"
            data-testid="add-duplicate-order"
            onClick={() =>
              addEvidenceSafely({
                uid: evidence[0]?.uid ?? "dup-fixed-1",
                relationship: "neighbour",
                amountReceived: defaultPrice,
                paid: true,
                fulfilled: true,
                refunded: false,
              })
            }
            className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-bold text-ink"
          >
            {isTe ? "మళ్లీ అదే ఆర్డర్ పరీక్ష" : "Check Duplicate Order"}
          </button>
        </div>

        {duplicateNotice && (
          <p
            role="status"
            data-testid="duplicate-excluded-notice"
            className="text-sm font-bold text-accent"
          >
            {isTe
              ? "ఈ ఆర్డర్ ఇప్పటికే లెక్కించబడింది — రెండోసారి కలపలేదు."
              : "This order was already counted — skipped duplicate."}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm">
            <div className="text-inkMuted">{isTe ? "కుటుంబం / స్నేహితులు" : "Family / Friends"}</div>
            <div data-testid="ev-casual-count" className="mt-1 text-lg font-extrabold tabular-nums text-ink">
              {evidenceScore.casual} ({evidenceScore.family} fam)
            </div>
          </div>
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm">
            <div className="text-inkMuted">{isTe ? "చెల్లించిన ఆర్డర్లు" : "Paid Orders"}</div>
            <div data-testid="ev-paid-count" className="mt-1 text-lg font-extrabold tabular-nums text-primary">
              {evidenceScore.fulfilledPaid} ({evidenceScore.nonFamilyPaid} ext)
            </div>
          </div>
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm">
            <div className="text-inkMuted">{isTe ? "రీఫండ్స్" : "Refunded"}</div>
            <div data-testid="ev-refund-count" className="mt-1 text-lg font-extrabold tabular-nums text-ink">
              {evidenceScore.refunded}
            </div>
          </div>
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm">
            <div className="text-inkMuted">{isTe ? "వచ్చిన డబ్బు" : "Paid Total"}</div>
            <div data-testid="ev-revenue" className="mt-1 text-lg font-extrabold tabular-nums text-primary">
              ₹{evidenceScore.revenue}
            </div>
          </div>
        </div>

        {evidenceScore.familyBiasWarning && (
          <div
            role="status"
            data-testid="family-bias-warning"
            className="rounded-xl border border-accent bg-practiceBg p-3.5 text-sm font-bold text-practiceInk"
          >
            {isTe
              ? "కుటుంబం/స్నేహితుల సమాధానాలు ఎక్కువగా ఉన్నాయి — బయటి కస్టమర్లు డబ్బు చెల్లించే వరకు ఎక్కువ ఖర్చు పెట్టకండి."
              : "Most replies are from family or friends — wait for paid outside orders before spending more."}
          </div>
        )}
      </section>
    </div>
  );
}
