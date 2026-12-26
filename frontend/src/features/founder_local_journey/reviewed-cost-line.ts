import { reviewQuoteRequest, reviewWrittenQuote, type QuoteScope, type QuoteTerms } from "../founder_canvas/written-quote-model.ts";
import { authoredText, type NumberDraft } from "../founder_canvas/model.ts";
import { checkCaseDay, safeCaseText, type Intent } from "./case-packet.ts";

export const purchaseFields = ["item", "spec", "unit", "quantity", "delivery"] as const;
export type PurchaseField = typeof purchaseFields[number];
export type PurchaseDraft = Readonly<Record<PurchaseField, string>>;
export const emptyPurchase: PurchaseDraft = Object.freeze({ item: "", spec: "", unit: "", quantity: "", delivery: "" });
export const purchaseLimits: Readonly<Record<PurchaseField, number>> = { item: 70, spec: 100, unit: 35, quantity: 4, delivery: 70 };
export type TrialCostBasis = Readonly<{
  caseRevision: number; displayRevision: number; intent: Intent; asOf: string | null;
  reviewIdentity?: object; // local-only identity; never sent to a quote reader
  plannedQuantity: number | null; capacity: number | null; resourceHold: boolean;
  cash: Readonly<{ reportedPaise: number | null; assumedTotalPaise: number | null; noSpend: boolean }>;
}>;
export type ConfirmedPurchase = Readonly<{
  version: "founder-purchase-line-v1"; role: "purchaseDelivery"; caseRevision: number; displayRevision: number;
  intent: Intent; asOf: string; scope: QuoteScope;
}>;
type QuotedTerms = Omit<QuoteTerms, "asOf">;
type ReadyCharge = QuotedTerms["tax"] & Readonly<{ mode: "included" | "additional" }>;
type ReadyTerms = QuotedTerms & Readonly<{ basis: "perUnit" | "wholeLot"; tax: ReadyCharge; freight: ReadyCharge }>;

export type StewardedQuoteSnapshot = Readonly<{
  state: "reviewed"; permission: "approvedForReuse"; request: ConfirmedPurchase;
  sourceRef: string; releaseRef: string; recordRevision: number; asOf: string; reviewedOn: string; reviewBy: string;
  role: "purchaseDelivery"; quoteScope: QuoteScope; terms: QuotedTerms;
}>;
declare const stewardedRead: unique symbol;
// Trust comes from a separately authorized local steward, not this type or a
// claim inside a quote. The product supplies no issuer or reader.
export type IndependentlyStewardedQuoteReader = ((request: ConfirmedPurchase) => unknown) &
  { readonly [stewardedRead]: never };

type Missing = Readonly<{ status: "unknown"; reason: "noDate" | "scope" | "noSource" | "notComparable" }>;
export type ReviewedCostLine = Readonly<{
  status: "comparable"; sourceRef: string; releaseRef: string; recordRevision: number; issued: string; validThrough: string;
  sourceReviewedOn: string; sourceReviewBy: string;
  priceBasis: "perUnit" | "wholeLot"; taxMode: "included" | "additional"; freightMode: "included" | "additional";
  goodsPaise: number; taxPaise: number; freightPaise: number; landedPaise: number;
}>;
export type PurchaseCostCheck = Missing | ReviewedCostLine;
const unknown = (reason: Missing["reason"]): Missing => Object.freeze({ status: "unknown", reason });
const confirmedPurchases = new WeakMap<ConfirmedPurchase, object | undefined>();

export function checkPurchaseText(field: PurchaseField, value: string): string | null {
  if (field === "quantity") return /^[0-9\u0966-\u096f\u0c66-\u0c6f]{0,4}$/u.test(value) ? value : null;
  const guarded = safeCaseText(field === "delivery" ? "deliver" : "offer", value);
  const checked = authoredText(value, purchaseLimits[field]);
  return guarded.ok && checked.ok ? checked.value : null;
}

const validDay = (value: unknown): value is string =>
  typeof value === "string" && value !== "" && checkCaseDay(value) !== "invalid";
export function confirmPurchase(basis: TrialCostBasis, draft: PurchaseDraft, locale: NumberDraft["locale"]):
    ConfirmedPurchase | Missing {
  if (!validDay(basis.asOf)) return unknown("noDate");
  if (!Number.isSafeInteger(basis.caseRevision) || basis.caseRevision < 1 ||
      !Number.isSafeInteger(basis.displayRevision) || basis.displayRevision < 0 ||
      !["critique", "discover", "operate"].includes(basis.intent)) return unknown("scope");
  for (const field of purchaseFields) {
    if (checkPurchaseText(field, draft[field]) === null) return unknown("scope");
  }
  const scope = Object.freeze({
    item: draft.item, spec: draft.spec, unit: draft.unit, delivery: draft.delivery,
    quantity: Object.freeze({ text: draft.quantity, locale }),
  });
  if (reviewQuoteRequest(scope)) return unknown("scope");
  const request = Object.freeze({ version: "founder-purchase-line-v1", role: "purchaseDelivery", caseRevision: basis.caseRevision,
    displayRevision: basis.displayRevision, intent: basis.intent, asOf: basis.asOf, scope } as const);
  confirmedPurchases.set(request, basis.reviewIdentity);
  return request;
}

// The local review object never travels with a procurement request.
export function isCurrentConfirmedPurchase(basis: Pick<TrialCostBasis, "caseRevision" | "displayRevision" | "intent" | "asOf" | "reviewIdentity">,
    request: ConfirmedPurchase): boolean {
  return !!basis.reviewIdentity && confirmedPurchases.get(request) === basis.reviewIdentity &&
    request.caseRevision === basis.caseRevision && request.displayRevision === basis.displayRevision &&
    request.intent === basis.intent && request.asOf === basis.asOf && request.role === "purchaseDelivery";
}

function data<K extends string>(value: unknown, keys: readonly K[]): value is Record<K, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && Reflect.ownKeys(value).length === keys.length &&
    keys.every(key => {
      const property = Object.getOwnPropertyDescriptor(value, key);
      return property?.enumerable === true && Object.hasOwn(property, "value");
    });
}
const safeRef = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(value) && value.length <= 48;
function numberDraft(value: unknown): value is NumberDraft {
  return data(value, ["text", "locale"]) && typeof value.text === "string" && value.text.length <= 10 &&
    (value.locale === "en" || value.locale === "te" || value.locale === "hi");
}
function quoteScope(value: unknown): value is QuoteScope {
  return data(value, purchaseFields) && purchaseTextFields.every(field =>
    typeof value[field] === "string" && checkPurchaseText(field, value[field]) !== null) && numberDraft(value.quantity);
}
const purchaseTextFields = ["item", "spec", "unit", "delivery"] as const;
function charge(value: unknown): value is ReadyCharge {
  return data(value, ["mode", "amount"]) && (value.mode === "included" || value.mode === "additional") &&
    numberDraft(value.amount) && (value.mode !== "included" || value.amount.text === "");
}
function terms(value: unknown): value is ReadyTerms {
  return data(value, ["issued", "validThrough", "basis", "price", "tax", "freight"]) &&
    validDay(value.issued) && validDay(value.validThrough) && (value.basis === "perUnit" || value.basis === "wholeLot") &&
    numberDraft(value.price) && charge(value.tax) && charge(value.freight);
}

export function checkReviewedPurchase(request: ConfirmedPurchase, read?: IndependentlyStewardedQuoteReader): PurchaseCostCheck {
  if (!confirmedPurchases.has(request)) return unknown("scope");
  if (!read) return unknown("noSource");
  try {
    const source = read(request);
    if (!data(source, ["state", "permission", "request", "sourceRef", "releaseRef", "recordRevision", "asOf", "reviewedOn", "reviewBy",
      "role", "quoteScope", "terms"]) || source.state !== "reviewed" || source.permission !== "approvedForReuse" ||
      source.request !== request || source.role !== request.role || source.asOf !== request.asOf ||
      !validDay(source.reviewedOn) || !validDay(source.reviewBy) || source.reviewedOn > request.asOf || source.reviewBy < request.asOf ||
      !safeRef(source.sourceRef) || !safeRef(source.releaseRef) || typeof source.recordRevision !== "number" ||
      !Number.isSafeInteger(source.recordRevision) || source.recordRevision < 1 ||
      !quoteScope(source.quoteScope) || !terms(source.terms) || source.terms.issued > source.reviewedOn) return unknown("notComparable");
    const cost = reviewWrittenQuote(request.scope, source.quoteScope, { ...source.terms, asOf: request.asOf });
    if (cost.state !== "ready") return unknown("notComparable");
    return Object.freeze({ status: "comparable", sourceRef: source.sourceRef, releaseRef: source.releaseRef,
      recordRevision: source.recordRevision, issued: source.terms.issued, validThrough: source.terms.validThrough,
      sourceReviewedOn: source.reviewedOn, sourceReviewBy: source.reviewBy,
      priceBasis: source.terms.basis, taxMode: source.terms.tax.mode, freightMode: source.terms.freight.mode,
      goodsPaise: cost.goodsPaise, taxPaise: cost.taxAddedPaise, freightPaise: cost.freightAddedPaise, landedPaise: cost.totalPaise });
  } catch {
    return unknown("notComparable");
  }
}

export function sameCheckedLine(prior: ReviewedCostLine, current: PurchaseCostCheck): current is ReviewedCostLine {
  return current.status === "comparable" && prior.sourceRef === current.sourceRef && prior.releaseRef === current.releaseRef &&
    prior.recordRevision === current.recordRevision && prior.issued === current.issued && prior.validThrough === current.validThrough &&
    prior.sourceReviewedOn === current.sourceReviewedOn && prior.sourceReviewBy === current.sourceReviewBy &&
    prior.priceBasis === current.priceBasis && prior.taxMode === current.taxMode && prior.freightMode === current.freightMode &&
    prior.goodsPaise === current.goodsPaise && prior.taxPaise === current.taxPaise && prior.freightPaise === current.freightPaise &&
    prior.landedPaise === current.landedPaise;
}

export type TrialCostNext = "noSpend" | "checkResource" | "smallerBatch" | "needTime" | "needPurchaseScope"
  | "needQuote" | "needCash" | "lineExceedsCash" | "assumptionExceedsCash" | "checkRemainingCosts";
export function recommendTrialCost(basis: TrialCostBasis, acceptedLine: ReviewedCostLine | null): TrialCostNext {
  const { capacity, plannedQuantity, resourceHold, cash } = basis;
  if (cash.noSpend) return "noSpend";
  if (resourceHold) return "checkResource";
  if (capacity !== null && plannedQuantity !== null && plannedQuantity > capacity) return "smallerBatch";
  if (acceptedLine && cash.reportedPaise !== null && acceptedLine.landedPaise > cash.reportedPaise) return "lineExceedsCash";
  if (cash.reportedPaise !== null && cash.assumedTotalPaise !== null && cash.assumedTotalPaise > cash.reportedPaise)
    return "assumptionExceedsCash";
  if (capacity === null || plannedQuantity === null) return "needTime";
  if (!basis.asOf) return "needPurchaseScope";
  if (!acceptedLine) return "needQuote";
  if (cash.reportedPaise === null) return "needCash";
  // One accepted line, even when it fits, never supplies the missing cost
  // lines or turns founder assumptions into a quote-backed whole-batch total.
  return "checkRemainingCosts";
}
