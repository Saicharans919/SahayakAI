import { reviewWrittenQuote, reviewWrittenQuotePair, type ChargeMode, type QuoteSide, type QuoteTerms } from "../founder_canvas/written-quote-model.ts";
import type { CanvasLocale } from "../founder_canvas/model.ts";
import { isCurrentConfirmedPurchase, type ConfirmedPurchase, type TrialCostBasis } from "./reviewed-cost-line.ts";

export type FounderQuoteDraft = Readonly<{
  issued: string; validThrough: string; basis: QuoteTerms["basis"]; price: string;
  tax: ChargeMode; taxAmount: string; freight: ChargeMode; freightAmount: string;
  exactMatch: boolean; whollyDue: boolean;
}>;
export const blankFounderQuote: FounderQuoteDraft = Object.freeze({
  issued: "", validThrough: "", basis: "", price: "", tax: "unknown", taxAmount: "",
  freight: "unknown", freightAmount: "", exactMatch: false, whollyDue: false,
});
const fields = ["issued", "validThrough", "basis", "price", "tax", "taxAmount", "freight", "freightAmount", "exactMatch", "whollyDue"] as const;
const civilDate = /^[0-9-]{0,10}$/u;
export const quoteMoney = (value: string) => /^[0-9.\u0966-\u096f\u0c66-\u0c6f]{0,10}$/u.test(value);
export type FounderQuoteIssue = "scope" | "exactMatch" | "whollyDue" | "date" | "price" | "tax" | "freight" | "invalid";
export type FounderQuoteLine = Readonly<{
  provenance: "founderEnteredQuote"; issued: string; validThrough: string;
  goodsPaise: number; taxPaise: number; freightPaise: number; landedPaise: number;
}>;
export type FounderQuotePreview = Readonly<{ request: ConfirmedPurchase; line: FounderQuoteLine }>;
export type FounderQuoteCheck = Readonly<{ status: "check"; issue: FounderQuoteIssue }> |
  Readonly<{ status: "ready"; preview: FounderQuotePreview }>;
type BoundScope = Pick<TrialCostBasis, "caseRevision" | "displayRevision" | "intent" | "asOf" | "reviewIdentity">;
const issuedQuotes = new WeakMap<FounderQuotePreview, QuoteTerms>();
const fail = (issue: FounderQuoteIssue): FounderQuoteCheck => ({ status: "check", issue });

function validOwnDraft(value: unknown): value is Record<typeof fields[number], unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && Reflect.ownKeys(value).length === fields.length &&
    fields.every(field => {
      const own = Object.getOwnPropertyDescriptor(value, field);
      return own?.enumerable === true && Object.hasOwn(own, "value");
    });
}
const text = (value: unknown, valid: (value: string) => boolean): value is string => typeof value === "string" && valid(value);

export function reviewFounderWrittenQuote(basis: BoundScope, request: ConfirmedPurchase, input: unknown, locale: CanvasLocale): FounderQuoteCheck {
  if (!isCurrentConfirmedPurchase(basis, request)) return fail("scope");
  if (!validOwnDraft(input) || !["en", "te", "hi"].includes(locale)) return fail("invalid");
  if (input.exactMatch !== true) return fail("exactMatch");
  if (input.whollyDue !== true) return fail("whollyDue");
  if (!text(input.issued, value => civilDate.test(value)) || !text(input.validThrough, value => civilDate.test(value))) return fail("date");
  if (input.basis !== "perUnit" && input.basis !== "wholeLot" || !text(input.price, quoteMoney)) return fail("price");
  function checkedCharge(mode: unknown, amount: unknown): QuoteTerms["tax"] | null {
    // Included means no *added* charge, not that no tax/freight exists.
    if ((mode !== "included" && mode !== "additional") || !text(amount, quoteMoney) || mode === "included" && amount !== "") return null;
    return Object.freeze({ mode, amount: Object.freeze({ text: amount, locale }) });
  }
  const tax = checkedCharge(input.tax, input.taxAmount);
  const freight = checkedCharge(input.freight, input.freightAmount);
  if (!tax) return fail("tax");
  if (!freight) return fail("freight");
  const terms: QuoteTerms = Object.freeze({
    asOf: request.asOf, issued: input.issued, validThrough: input.validThrough, basis: input.basis,
    price: Object.freeze({ text: input.price, locale }), tax, freight,
  });
  // Exact scope equality is the founder's affirmative read-back, not
  // validation against an independent document or a provider.
  const result = reviewWrittenQuote(request.scope, request.scope, terms);
  if (result.state !== "ready") {
    if (result.section !== "terms") return fail("scope");
    if (result.field === "tax" || result.field === "taxAmount") return fail("tax");
    if (result.field === "freight" || result.field === "freightAmount") return fail("freight");
    return fail(result.field === "price" || result.field === "basis" ? "price" : "date");
  }
  const line: FounderQuoteLine = Object.freeze({ provenance: "founderEnteredQuote", issued: terms.issued, validThrough: terms.validThrough,
    goodsPaise: result.goodsPaise, taxPaise: result.taxAddedPaise, freightPaise: result.freightAddedPaise, landedPaise: result.totalPaise });
  const preview = Object.freeze({ request, line });
  issuedQuotes.set(preview, terms);
  return { status: "ready", preview };
}

export function founderQuoteIsCurrent(basis: BoundScope, preview: FounderQuotePreview): boolean {
  const terms = issuedQuotes.get(preview);
  if (!terms || !isCurrentConfirmedPurchase(basis, preview.request)) return false;
  const result = reviewWrittenQuote(preview.request.scope, preview.request.scope, terms);
  return result.state === "ready" && result.goodsPaise === preview.line.goodsPaise && result.taxAddedPaise === preview.line.taxPaise &&
    result.freightAddedPaise === preview.line.freightPaise && result.totalPaise === preview.line.landedPaise;
}

export type FounderQuotePair = Readonly<{ aTotalPaise: number; bTotalPaise: number; differencePaise: number; equal: boolean }>;
const compared = new WeakMap<FounderQuotePair, Readonly<{ a: FounderQuotePreview; b: FounderQuotePreview }>>();

function checkCurrentPair(basis: BoundScope, a: FounderQuotePreview, b: FounderQuotePreview): FounderQuotePair | null {
  if (a === b || !founderQuoteIsCurrent(basis, a) || !founderQuoteIsCurrent(basis, b)) return null;
  const first = a.request.scope, second = b.request.scope;
  // Both authored previews explicitly attest to the literal request read back
  // in this review. Do not convert different units, areas, or quantity text.
  if (first.item !== second.item || first.spec !== second.spec || first.unit !== second.unit ||
      first.quantity.text !== second.quantity.text || first.quantity.locale !== second.quantity.locale ||
      first.delivery !== second.delivery) return null;
  const termsA = issuedQuotes.get(a), termsB = issuedQuotes.get(b);
  if (!termsA || !termsB) return null;
  const result = reviewWrittenQuotePair(first, a.request.asOf, { scope: first, terms: termsA }, { scope: second, terms: termsB });
  if (result.state !== "ready" || result.aTotalPaise !== a.line.landedPaise || result.bTotalPaise !== b.line.landedPaise) return null;
  return Object.freeze({ aTotalPaise: result.aTotalPaise, bTotalPaise: result.bTotalPaise, equal: result.equal,
    differencePaise: Math.abs(result.aTotalPaise - result.bTotalPaise) });
}

export function compareFounderWrittenQuotes(basis: BoundScope, a: FounderQuotePreview, b: FounderQuotePreview): FounderQuotePair | null {
  const result = checkCurrentPair(basis, a, b);
  if (result) compared.set(result, Object.freeze({ a, b }));
  return result;
}

// Explicit selection returns one of the original current quotes. Comparison
// never issues a replacement line, priority, source or purchase authority.
export function chooseFounderWrittenQuote(basis: BoundScope, pair: FounderQuotePair, side: QuoteSide): FounderQuotePreview | null {
  const selected = compared.get(pair);
  if (!selected || (side !== "a" && side !== "b") || !checkCurrentPair(basis, selected.a, selected.b)) return null;
  return selected[side];
}
