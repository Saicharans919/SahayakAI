import { authoredText, exactNumber, type NumberDraft, type TextIssue } from "./model.ts";

export const quoteTextLimits = { item: 70, spec: 100, unit: 35, delivery: 70 } as const;
export const quoteFields = ["item", "spec", "unit", "quantity", "delivery"] as const;
export type QuoteField = typeof quoteFields[number];
type TextField = keyof typeof quoteTextLimits;
export type QuoteScope = Readonly<Record<TextField, string> & { quantity: NumberDraft }>;
export type ChargeMode = "unknown" | "included" | "additional";
type Charge = Readonly<{ mode: ChargeMode; amount: NumberDraft }>;
export type QuotedOfferTerms = Readonly<{
  issued: string; validThrough: string;
  basis: "" | "perUnit" | "wholeLot"; price: NumberDraft; tax: Charge; freight: Charge;
}>;
export type QuoteTerms = QuotedOfferTerms & Readonly<{ asOf: string }>;
export type QuoteSide = "a" | "b";
type QuotedOffer = Readonly<{ scope: QuoteScope; terms: QuotedOfferTerms }>;
type TermField = "asOf" | "issued" | "validThrough" | "basis" | "price" | "tax" | "freight" | "taxAmount" | "freightAmount";
type ScopeIssue = Readonly<{
  state: "check"; section: "request" | "offer"; field: QuoteField;
  reason: TextIssue | "invalidQuantity" | "mismatch";
}>;
type TermIssue = Readonly<{
  state: "check"; section: "terms"; field: TermField;
  reason: "dateNeeded" | "dateInvalid" | "dateOrder" | "dateFuture" | "expired" |
    "basisNeeded" | "amountNeeded" | "amountInvalid" | "chargeNeeded";
}>;
export type QuoteIssue = ScopeIssue | TermIssue;

type ScopeReview = ScopeIssue | Readonly<{ state: "match"; quantity: number }>;
function readScope(scope: QuoteScope, section: "request" | "offer") {
  const text = { item: "", spec: "", unit: "", delivery: "" };
  for (const field of ["item", "spec", "unit", "delivery"] as const) {
    const value = authoredText(scope[field], quoteTextLimits[field], true);
    if (!value.ok) return { state: "check", field, section, reason: value.issue } satisfies ScopeIssue;
    text[field] = value.value.trim();
  }
  const qty = exactNumber(scope.quantity, "quantity");
  if (qty.status !== "ok") {
    return { state: "check", section, field: "quantity", reason: qty.status === "missing" ? "missing" : "invalidQuantity" } satisfies ScopeIssue;
  }
  return { state: "ready", values: { ...text, quantity: qty.value } } as const;
}

export function reviewQuoteRequest(scope: QuoteScope): ScopeIssue | null {
  const checked = readScope(scope, "request");
  return checked.state === "check" ? checked : null;
}

export function matchQuoteScopes(request: QuoteScope, offer: QuoteScope): ScopeReview {
  const intended = readScope(request, "request");
  if (intended.state === "check") return intended;
  const written = readScope(offer, "offer");
  if (written.state === "check") return written;
  for (const field of quoteFields) {
    if (intended.values[field] !== written.values[field]) {
      return { state: "check", section: "offer", field, reason: "mismatch" };
    }
  }
  return { state: "match", quantity: intended.values.quantity };
}

// Exact Gregorian day syntax; no system clock, locale/date coercion or timezone.
function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= lengths[month - 1]!;
}

export function reviewWrittenQuote(request: QuoteScope, offer: QuoteScope, terms: QuoteTerms):
  QuoteIssue | Readonly<{ state: "ready"; goodsPaise: number; taxAddedPaise: number; freightAddedPaise: number; totalPaise: number }> {
  const scope = matchQuoteScopes(request, offer);
  if (scope.state !== "match") return scope;
  const fail = (field: TermField, reason: TermIssue["reason"]): TermIssue => ({ state: "check", section: "terms", field, reason });
  for (const field of ["asOf", "issued", "validThrough"] as const) {
    if (terms[field] === "") return fail(field, "dateNeeded");
    if (!validDate(terms[field])) return fail(field, "dateInvalid");
  }
  if (terms.validThrough < terms.issued) return fail("validThrough", "dateOrder");
  if (terms.asOf < terms.issued) return fail("issued", "dateFuture");
  if (terms.asOf > terms.validThrough) return fail("validThrough", "expired");
  if (terms.basis !== "perUnit" && terms.basis !== "wholeLot") return fail("basis", "basisNeeded");
  const price = exactNumber(terms.price, "rupees");
  if (price.status !== "ok") return fail("price", price.status === "missing" ? "amountNeeded" : "amountInvalid");
  function added(field: "tax" | "freight"): number | TermIssue {
    const charge = terms[field];
    if (charge.mode === "included") return 0;
    if (charge.mode !== "additional") return fail(field, "chargeNeeded");
    const amount = exactNumber(charge.amount, "rupees");
    return amount.status === "ok" ? amount.value
      : fail(field === "tax" ? "taxAmount" : "freightAmount", amount.status === "missing" ? "amountNeeded" : "amountInvalid");
  }
  const tax = added("tax");
  if (typeof tax !== "number") return tax;
  const freight = added("freight");
  if (typeof freight !== "number") return freight;
  const goodsPaise = terms.basis === "perUnit" ? scope.quantity * price.value : price.value;
  const totalPaise = goodsPaise + tax + freight;
  if (!Number.isSafeInteger(totalPaise)) return fail("price", "amountInvalid");
  return { state: "ready", goodsPaise, taxAddedPaise: tax, freightAddedPaise: freight, totalPaise };
}

export type QuotePairReview = Readonly<{ state: "check"; side: QuoteSide | "common"; issue: QuoteIssue }>
  | Readonly<{ state: "ready"; aTotalPaise: number; bTotalPaise: number; equal: boolean }>;

// One self-stated request and check date, not two unrelated “ready” amounts.
// A failure never passes partial totals, a gap, source evidence or a winner.
export function reviewWrittenQuotePair(request: QuoteScope, asOf: string, a: QuotedOffer, b: QuotedOffer): QuotePairReview {
  function route(side: QuoteSide, issue: QuoteIssue): QuotePairReview {
    return { state: "check", side: issue.section === "request" || issue.field === "asOf" ? "common" : side, issue };
  }
  const checkedA = reviewWrittenQuote(request, a.scope, { ...a.terms, asOf });
  if (checkedA.state === "check") return route("a", checkedA);
  const checkedB = reviewWrittenQuote(request, b.scope, { ...b.terms, asOf });
  if (checkedB.state === "check") return route("b", checkedB);
  return {
    state: "ready", aTotalPaise: checkedA.totalPaise, bTotalPaise: checkedB.totalPaise,
    equal: checkedA.totalPaise === checkedB.totalPaise,
  };
}
