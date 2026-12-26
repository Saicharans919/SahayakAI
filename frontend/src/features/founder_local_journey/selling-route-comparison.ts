import { exactNumber, numberLimits } from "../../i18n/localNumbers.ts";
import type { CanvasLocale } from "../founder_canvas/model.ts";
import type { FirstCycleAuthority, FirstCycleReview } from "./first-cycle-estimate.ts";
import type { CycleSalesReview } from "./first-cycle-sales.ts";
import type { CasePlace } from "./case-packet.ts";

export const comparisonRoutes = ["direct", "marketplace"] as const;
export const routeCheckChoices = ["unknown", "reportedWorks", "reportedUnavailable"] as const;
export type ComparisonRoute = typeof comparisonRoutes[number];
export type FounderRouteCheck = typeof routeCheckChoices[number];
export type ComparisonPlaces = Readonly<{ sell: CasePlace; deliver: CasePlace }>;
export type RouteTerms = Readonly<{
  pickup: FounderRouteCheck; delivery: FounderRouteCheck; feePerPaidUnit: string;
  fulfilmentPerPaidUnit: string; afterPaymentOnly: boolean;
}>;
export type RouteComparisonDraft = Readonly<{ separateFromCycle: boolean; terms: Readonly<Record<ComparisonRoute, RouteTerms>> }>;
const blankTerms: RouteTerms = Object.freeze({ pickup: "unknown", delivery: "unknown", feePerPaidUnit: "",
  fulfilmentPerPaidUnit: "", afterPaymentOnly: false });
export const blankRouteComparison: RouteComparisonDraft = Object.freeze({
  separateFromCycle: false, terms: Object.freeze({ direct: blankTerms, marketplace: blankTerms }),
});

export type SharedRouteIssue = "currentCycle" | "currentSales" | "zeroPaid" | "overlap" | "unconfirmedSeparation";
export type RouteIssue = "sellingArea" | "deliveryArea" | "pickupUnknown" | "pickupUnavailable" |
  "deliveryUnknown" | "deliveryUnavailable" | "fee" | "fulfilment" | "chargeTerms";
type RouteMoney = Readonly<{ status: "computed"; feePerPaidUnit: number; fulfilmentPerPaidUnit: number;
  afterFeesPaise: number; allPaidAfterFeesPaise: number; cycleGapPaise: number; allPaidGapPaise: number; coversEntered: boolean }>;
export type RouteOutcome = Readonly<{ status: "unknown"; issue: RouteIssue }> | RouteMoney;
export type RouteNext = "finishBoth" | "reviewDirect" | "reviewMarketplace" | "equal" | "neither";
type Assessment = Readonly<{ status: "assessed"; direct: RouteOutcome; marketplace: RouteOutcome; next: RouteNext }>;
export type RouteComparison = Readonly<{ status: "unknown"; issue: SharedRouteIssue }> | Assessment;

const issued = new WeakMap<Assessment, FirstCycleAuthority>();
const digits = /^[0-9.\u0966-\u096f\u0c66-\u0c6f]{0,10}$/u;
export const safeRouteMoney = (text: string) => digits.test(text);
const needs = (issue: RouteIssue): RouteOutcome => Object.freeze({ status: "unknown", issue });

function checkedCharge(text: string, locale: CanvasLocale): number | null {
  if (typeof text !== "string" || !safeRouteMoney(text)) return null;
  const n = exactNumber({ text, locale }, "rupees");
  return n.status === "ok" ? n.value : null;
}

// A route’s paid-sale deductions are modeled only against the confirmed
// first-cycle base. Never subtract or replace a combined buyer-side row.
export function assessSellingRoutes(places: ComparisonPlaces, current: FirstCycleAuthority | null, cycle: FirstCycleReview | null,
    sales: CycleSalesReview | null, draft: RouteComparisonDraft, locale: CanvasLocale): RouteComparison {
  if (!current || cycle?.status !== "complete") return { status: "unknown", issue: "currentCycle" };
  if (!sales || sales.status !== "projected") return { status: "unknown", issue: "currentSales" };
  if (sales.paidUnits === 0) return { status: "unknown", issue: "zeroPaid" };
  if (!Number.isSafeInteger(sales.quantity) || sales.quantity > numberLimits.maxQuantity || sales.quantity < 1 ||
      !Number.isSafeInteger(sales.paidUnits) || sales.paidUnits < 0 || sales.paidUnits > sales.quantity ||
      !Number.isSafeInteger(sales.unitPricePaise) || sales.unitPricePaise < 0 || sales.unitPricePaise > numberLimits.maxPaise)
    return { status: "unknown", issue: "currentSales" };
  const buyerRows = cycle.lines.filter(line => line.field === "buyerSide");
  if (buyerRows.length !== 1 || buyerRows[0]?.source !== "notApplicable" || buyerRows[0].paise !== null)
    return { status: "unknown", issue: "overlap" };
  if (draft.separateFromCycle !== true) return { status: "unknown", issue: "unconfirmedSeparation" };

  const route = (kind: ComparisonRoute): RouteOutcome => {
    const terms = draft.terms[kind];
    if (places.sell.state !== "founderStated") return needs("sellingArea");
    if (kind === "marketplace" && places.deliver.state !== "founderStated") return needs("deliveryArea");
    if (terms.pickup === "reportedUnavailable") return needs("pickupUnavailable");
    if (terms.pickup !== "reportedWorks") return needs("pickupUnknown");
    if (kind === "marketplace") {
      if (terms.delivery === "reportedUnavailable") return needs("deliveryUnavailable");
      if (terms.delivery !== "reportedWorks") return needs("deliveryUnknown");
    }
    if (terms.afterPaymentOnly !== true) return needs("chargeTerms");
    const feePerPaidUnit = checkedCharge(terms.feePerPaidUnit, locale);
    if (feePerPaidUnit === null) return needs("fee");
    const fulfilmentPerPaidUnit = checkedCharge(terms.fulfilmentPerPaidUnit, locale);
    if (fulfilmentPerPaidUnit === null) return needs("fulfilment");
    const perPaidAfterFees = sales.unitPricePaise - feePerPaidUnit - fulfilmentPerPaidUnit;
    const afterFeesPaise = perPaidAfterFees * sales.paidUnits;
    const allPaidAfterFeesPaise = perPaidAfterFees * sales.quantity;
    return Object.freeze({ status: "computed", feePerPaidUnit, fulfilmentPerPaidUnit, afterFeesPaise, allPaidAfterFeesPaise,
      cycleGapPaise: Math.max(0, cycle.totalPaise - afterFeesPaise), allPaidGapPaise: Math.max(0, cycle.totalPaise - allPaidAfterFeesPaise),
      coversEntered: afterFeesPaise >= cycle.totalPaise });
  };
  const direct = route("direct"), marketplace = route("marketplace");
  const next = direct.status !== "computed" || marketplace.status !== "computed" ? "finishBoth"
    : !direct.coversEntered && !marketplace.coversEntered ? "neither"
    : direct.afterFeesPaise === marketplace.afterFeesPaise ? "equal"
    : direct.afterFeesPaise > marketplace.afterFeesPaise ? "reviewDirect" : "reviewMarketplace";
  const result: Assessment = Object.freeze({ status: "assessed", direct, marketplace, next });
  issued.set(result, current);
  return result;
}

// An explicit choice only creates a new authoring review. Issuing a
// comparison does not alter the trial's price, cash, or spend gate.
export function canUseComparedRoute(result: RouteComparison, current: FirstCycleAuthority | null, value: ComparisonRoute): boolean {
  if (!current || result.status !== "assessed" || issued.get(result) !== current || !comparisonRoutes.includes(value)) return false;
  const outcome = result[value];
  return outcome.status === "computed" && outcome.coversEntered;
}
