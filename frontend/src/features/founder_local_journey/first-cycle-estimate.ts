import { matchQuoteScopes } from "../founder_canvas/written-quote-model.ts";
import { exactNumber, numberLimits } from "../../i18n/localNumbers.ts";
import type { CanvasLocale } from "../founder_canvas/model.ts";
import { checkCaseDay } from "./case-packet.ts";
import { founderQuoteIsCurrent, type FounderQuotePreview } from "./founder-written-quote.ts";
import { reviewCycleSales, type CycleSalesDraft } from "./first-cycle-sales.ts";
import { checkPurchaseText, checkReviewedPurchase, confirmPurchase, sameCheckedLine, type ConfirmedPurchase,
  type IndependentlyStewardedQuoteReader, type PurchaseDraft, type ReviewedCostLine, type TrialCostBasis } from "./reviewed-cost-line.ts";

export const cycleFields = ["namedPurchase", "otherInputs", "paidWork", "buyerSide", "otherUpfront"] as const;
export type CycleField = typeof cycleFields[number];
export const manualChoices = ["unknown", "notApplicable", "deferred", "wholeCycle", "perOutput"] as const;
export type CycleChoice = typeof manualChoices[number];
export const allowedCycleCharges = {
  namedPurchase: [], otherInputs: ["additionalGoods"], paidWork: ["paidHelp", "workspaceUse"],
  buyerSide: ["buyerDelivery", "sellingFee"], otherUpfront: ["utilities", "permitFee"],
} as const satisfies Readonly<Record<CycleField, readonly string[]>>;
export type CycleChargeRole = typeof allowedCycleCharges[CycleField][number];
export type CycleCharge = Readonly<{ role: Exclude<CycleChargeRole, "additionalGoods"> }> |
  Readonly<{ role: "additionalGoods"; item: string; spec: string }>;
export type AcceptedPurchase = Readonly<{ request: ConfirmedPurchase; line: ReviewedCostLine }>;
type QuoteBinding = Readonly<{ basis: AcceptedPurchase }>;
type Unpriced = Readonly<{ kind: "unknown" | "notApplicable" | "deferred" }>;
type Manual = Readonly<{ kind: "wholeCycle" | "perOutput"; amount: string; charge?: CycleCharge }>;
type Quoted = Readonly<{ kind: "quote"; selection: QuoteBinding }>;
type FounderQuoted = Readonly<{ kind: "founderQuote"; selection: FounderQuoteBinding }>;
type FounderQuoteBinding = Readonly<{ preview: FounderQuotePreview }>;
export type CycleRow = Unpriced | Manual | Quoted | FounderQuoted;
export const isQuotedCycleRow = (row: CycleRow): row is Quoted | FounderQuoted => row.kind === "quote" || row.kind === "founderQuote";
export type CycleDraft = Readonly<{
  rows: Readonly<Record<CycleField, CycleRow>>; cap: string; availableCash: string; complete: boolean;
}>;

const unknownRow = Object.freeze({ kind: "unknown" } as const);
export function emptyCycle(): CycleDraft {
  return { rows: { namedPurchase: unknownRow, otherInputs: unknownRow, paidWork: unknownRow, buyerSide: unknownRow, otherUpfront: unknownRow },
    cap: "", availableCash: "", complete: false };
}

export function manualRow(field: CycleField, kind: CycleChoice): CycleRow {
  if (kind === "perOutput" && field === "namedPurchase") return unknownRow;
  return kind === "wholeCycle" || kind === "perOutput" ? { kind, amount: "" } : { kind };
}

const issuedBindings = new WeakSet<QuoteBinding>();
const issuedFounderBindings = new WeakSet<FounderQuoteBinding>();
const stamped = (basis: TrialCostBasis, request: ConfirmedPurchase) =>
  request.caseRevision === basis.caseRevision && request.displayRevision === basis.displayRevision &&
  request.intent === basis.intent && request.asOf === basis.asOf && request.role === "purchaseDelivery";

export function replaceNamedCycleCost(basis: TrialCostBasis, proposed: AcceptedPurchase, read?: IndependentlyStewardedQuoteReader): Quoted | null {
  if (!stamped(basis, proposed.request)) return null;
  const current = checkReviewedPurchase(proposed.request, read);
  if (!sameCheckedLine(proposed.line, current)) return null;
  const selection = Object.freeze({ basis: Object.freeze({ request: proposed.request, line: current }) });
  issuedBindings.add(selection);
  return { kind: "quote", selection };
}

export function replaceNamedFounderQuote(basis: TrialCostBasis, preview: FounderQuotePreview): FounderQuoted | null {
  if (!founderQuoteIsCurrent(basis, preview)) return null;
  const selection = Object.freeze({ preview });
  issuedFounderBindings.add(selection);
  return { kind: "founderQuote", selection };
}

export function quoteRowIsCurrent(row: CycleRow, accepted: AcceptedPurchase | null, founder: FounderQuotePreview | null = null): boolean {
  if (row.kind === "founderQuote") return issuedFounderBindings.has(row.selection) && row.selection.preview === founder;
  if (row.kind !== "quote") return true;
  return issuedBindings.has(row.selection) && accepted !== null && row.selection.basis.request === accepted.request &&
    sameCheckedLine(row.selection.basis.line, accepted.line);
}

type CycleLine = Readonly<{ field: CycleField; paise: number | null;
  source: "founderAssumption" | "oneReviewedQuote" | "founderEnteredQuote" | "notApplicable"; chargeRole?: CycleChargeRole }>;
export type CycleIssue = "scope" | "coverage" | "unknownRow" | "deferredRow" | "invalidRow" |
  "wrongBasis" | "purchaseScope" | "quoteChanged" | "invalidCap" | "invalidCash" | "chargeScope";
type LimitCheck = "unknown" | "within" | "above";
export type FirstCycleReview = Readonly<{ status: "incomplete"; issue: CycleIssue; row?: CycleField }> |
  Readonly<{
    status: "complete"; lines: readonly CycleLine[]; totalPaise: number; capPaise: number | null; availableCashPaise: number | null;
    cap: LimitCheck; cash: LimitCheck; capOveragePaise: number | null; cashGapPaise: number | null;
    next: "noSpend" | "checkResource" | "reduceForTime" | "checkTime" | "overCap" | "overCash" | "overBoth" | "needLimits" | "fitsThisCycle";
  }>;

// Journey may consume an issued coarse result, never an arbitrary fit string
// or the itemized cost rows. Source freshness remains separate from the reducer.
export type FirstCycleGrade = "incomplete" | "salesUnknown" | "fullCannotCover" | "paidUnitsShort" |
  Extract<FirstCycleReview, { status: "complete" }>["next"];
export type FirstCycleAuthority = Readonly<{ grade: FirstCycleGrade }>;
type AuthorityScope = Pick<TrialCostBasis, "caseRevision" | "displayRevision" | "intent" | "asOf" | "plannedQuantity" | "capacity" | "resourceHold" | "reviewIdentity">;
const authorities = new WeakMap<FirstCycleAuthority, { scope: AuthorityScope; estimateRevision: number; salesSelected: boolean;
  quote: AcceptedPurchase | null; founderQuote: FounderQuotePreview | null }>();

export function reviewFirstCycleDecision(basis: TrialCostBasis, estimateRevision: number, draft: CycleDraft, purchase: PurchaseDraft, locale: CanvasLocale,
    accepted: AcceptedPurchase | null, read?: IndependentlyStewardedQuoteReader, founder: FounderQuotePreview | null = null,
    salesDraft?: CycleSalesDraft) {
  const result = reviewFirstCycle(basis, draft, purchase, locale, accepted, read, founder);
  const { caseRevision, displayRevision, intent, asOf, plannedQuantity, capacity, resourceHold, reviewIdentity } = basis;
  const sales = salesDraft === undefined ? null
    : reviewCycleSales(result.status === "complete" ? result.totalPaise : null, plannedQuantity, salesDraft, locale);
  const affordability = result.status === "complete" ? result.next : "incomplete";
  // Projected receipts cannot offset the cash needed before payment. Sales
  // can downgrade a fit, never upgrade a weaker affordability decision.
  const grade = affordability !== "fitsThisCycle" || !sales ? affordability : sales.status === "unknown" ? "salesUnknown"
    : sales.grade === "coversProjected" ? affordability : sales.grade;
  const authority: FirstCycleAuthority = Object.freeze({ grade });
  const named = authority.grade === "fitsThisCycle" ? draft.rows.namedPurchase : null;
  authorities.set(authority, {
    estimateRevision, salesSelected: salesDraft !== undefined,
    scope: { caseRevision, displayRevision, intent, asOf, plannedQuantity, capacity, resourceHold, reviewIdentity },
    quote: named?.kind === "quote" ? named.selection.basis : null,
    founderQuote: named?.kind === "founderQuote" ? named.selection.preview : null,
  });
  return { result, authority, sales };
}

export function firstCycleMatches(authority: FirstCycleAuthority, basis: AuthorityScope, estimateRevision: number,
    salesSelected = false): boolean {
  const issued = authorities.get(authority);
  if (!issued) return false;
  const { scope } = issued;
  return !!scope.reviewIdentity && scope.reviewIdentity === basis.reviewIdentity && issued.estimateRevision === estimateRevision &&
    issued.salesSelected === salesSelected &&
    scope.caseRevision === basis.caseRevision && scope.displayRevision === basis.displayRevision &&
    scope.intent === basis.intent && scope.asOf === basis.asOf && scope.plannedQuantity === basis.plannedQuantity &&
    scope.capacity === basis.capacity && scope.resourceHold === basis.resourceHold;
}

export function firstCycleSourceIsCurrent(authority: FirstCycleAuthority, read?: IndependentlyStewardedQuoteReader): boolean {
  const issued = authorities.get(authority);
  return !!issued && (!issued.quote || sameCheckedLine(issued.quote.line, checkReviewedPurchase(issued.quote.request, read))) &&
    (!issued.founderQuote || founderQuoteIsCurrent(issued.scope, issued.founderQuote));
}

function keys(value: unknown, expected: readonly string[]): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && Reflect.ownKeys(value).length === expected.length &&
    expected.every(key => {
      const desc = Object.getOwnPropertyDescriptor(value, key);
      return desc?.enumerable === true && Object.hasOwn(desc, "value");
    });
}
// A selected quote owns its named lot's goods, tax and supplier delivery.
// Manual categories must be explicitly disjoint, not merely a different price
// or a blanket declaration. This does not verify a founder's other expenses.
const names = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
function checkedCharge(field: CycleField, charge: CycleCharge | undefined, namedItem: string): CycleChargeRole | null {
  const role = charge && Object.getOwnPropertyDescriptor(charge, "role")?.value;
  if (!(allowedCycleCharges[field] as readonly string[]).includes(role)) return null;
  if (role !== "additionalGoods") return keys(charge, ["role"]) ? role : null;
  if (!keys(charge, ["role", "item", "spec"]) || charge?.role !== "additionalGoods" ||
      typeof charge.item !== "string" || typeof charge.spec !== "string") return null;
  const item = checkPurchaseText("item", charge.item), spec = checkPurchaseText("spec", charge.spec);
  if (!item || !spec || names(item) === names(namedItem)) return null;
  return role;
}
const required = (issue: CycleIssue, row?: CycleField): FirstCycleReview => row ? { status: "incomplete", issue, row } : { status: "incomplete", issue };
export const safeCycleAmount = (text: string) => /^[0-9.\u0966-\u096f\u0c66-\u0c6f]{0,10}$/u.test(text);

export function reviewFirstCycle(basis: TrialCostBasis, draft: CycleDraft, purchase: PurchaseDraft, locale: CanvasLocale,
    accepted: AcceptedPurchase | null, read?: IndependentlyStewardedQuoteReader, founder: FounderQuotePreview | null = null): FirstCycleReview {
  const output = basis.plannedQuantity;
  if (!basis.asOf || checkCaseDay(basis.asOf) === "invalid" || output === null || !Number.isSafeInteger(output) ||
      output < 1 || output > numberLimits.maxQuantity) return required("scope");
  if (!keys(draft, ["rows", "cap", "availableCash", "complete"]) || !keys(draft.rows, cycleFields)) return required("invalidRow");
  const checkedMoney = (text: string) => typeof text === "string" && safeCycleAmount(text)
    ? exactNumber({ text, locale }, "rupees") : null;
  const cap = checkedMoney(draft.cap), cash = checkedMoney(draft.availableCash);
  if (!cap || cap.status === "invalid") return required("invalidCap");
  if (!cash || cash.status === "invalid") return required("invalidCash");

  const lines: CycleLine[] = [];
  let quotedItem: string | null = null;
  for (const field of cycleFields) {
    const row = draft.rows[field];
    if (!row || typeof row !== "object" || !Object.hasOwn(row, "kind")) return required("invalidRow", field);
    const kind = Object.getOwnPropertyDescriptor(row, "kind")?.value;
    if (kind === "unknown" || kind === "deferred" || kind === "notApplicable") {
      if (!keys(row, ["kind"])) return required("wrongBasis", field);
      if (kind !== "notApplicable") return required(kind === "deferred" ? "deferredRow" : "unknownRow", field);
      lines.push({ field, paise: null, source: "notApplicable" });
      continue;
    }
    if (kind === "quote" || kind === "founderQuote") {
      if (field !== "namedPurchase" || !keys(row, ["kind", "selection"]) || !isQuotedCycleRow(row))
        return required("wrongBasis", field);
      if (!quoteRowIsCurrent(row, accepted, founder)) return required("quoteChanged", field);
      const request = row.kind === "quote" ? row.selection.basis.request : row.selection.preview.request;
      if (!stamped(basis, request)) return required("quoteChanged", field);
      const exactPurchase = confirmPurchase(basis, purchase, locale);
      if ("status" in exactPurchase || matchQuoteScopes(exactPurchase.scope, request.scope).state !== "match")
        return required("quoteChanged", field);
      quotedItem = request.scope.item;
      if (row.kind === "founderQuote") {
        const preview = row.selection.preview;
        if (!founderQuoteIsCurrent(basis, preview)) return required("quoteChanged", field);
        lines.push({ field, paise: preview.line.landedPaise, source: "founderEnteredQuote" });
      } else {
        const current = checkReviewedPurchase(request, read);
        if (!sameCheckedLine(row.selection.basis.line, current)) return required("quoteChanged", field);
        lines.push({ field, paise: current.landedPaise, source: "oneReviewedQuote" });
      }
      continue;
    }
    const scoped = field !== "namedPurchase" && Object.hasOwn(row, "charge");
    if (kind !== "wholeCycle" && kind !== "perOutput" || !keys(row, scoped ? ["kind", "amount", "charge"] : ["kind", "amount"]) ||
        row.kind !== "wholeCycle" && row.kind !== "perOutput" || kind === "perOutput" && field === "namedPurchase")
      return required("wrongBasis", field);
    const chargeRole = quotedItem === null ? null : checkedCharge(field, row.charge, quotedItem);
    if (quotedItem !== null && chargeRole === null) return required("chargeScope", field);
    if (field === "namedPurchase" && "status" in confirmPurchase(basis, purchase, locale)) return required("purchaseScope", field);
    const amount = checkedMoney(row.amount);
    if (amount?.status !== "ok") return required("invalidRow", field);
    const paise = kind === "perOutput" ? amount.value * output : amount.value;
    if (!Number.isSafeInteger(paise)) return required("invalidRow", field);
    lines.push({ field, paise, source: "founderAssumption", ...(chargeRole ? { chargeRole } : {}) });
  }
  if (draft.complete !== true) return required("coverage");

  // All required rows, including inapplicable rows, now have an explicit
  // disposition. This does not turn an inapplicable cost into a known zero.
  const totalPaise = lines.reduce((sum, line) => sum + (line.paise ?? 0), 0);
  if (!Number.isSafeInteger(totalPaise)) return required("invalidRow");
  const compare = (paise: number | null): LimitCheck => paise === null ? "unknown" : totalPaise > paise ? "above" : "within";
  const capCheck = compare(cap.value), cashCheck = compare(cash.value);
  const next = basis.cash.noSpend ? "noSpend" : basis.resourceHold ? "checkResource"
    : basis.capacity !== null && output > basis.capacity ? "reduceForTime"
    : capCheck === "above" && cashCheck === "above" ? "overBoth" : capCheck === "above" ? "overCap"
    : cashCheck === "above" ? "overCash" : basis.capacity === null ? "checkTime"
    : capCheck === "unknown" || cashCheck === "unknown" ? "needLimits" : "fitsThisCycle";
  return { status: "complete", lines, totalPaise, capPaise: cap.value, availableCashPaise: cash.value, cap: capCheck, cash: cashCheck,
    capOveragePaise: cap.value === null ? null : Math.max(0, totalPaise - cap.value),
    cashGapPaise: cash.value === null ? null : Math.max(0, totalPaise - cash.value), next };
}
