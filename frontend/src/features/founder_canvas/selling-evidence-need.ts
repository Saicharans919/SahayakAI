import { authoredText } from "./model.ts";

export const sellingEvidenceNeedVersion = "private-selling-evidence-need-v1" as const;
export const sellingNeedKinds = ["wholesale", "buyerTerms"] as const;
export const reportFields = ["dayKind", "tradeDay", "asOfDay", "asOfStatus", "market", "commodity", "form", "grade", "unit", "statistic", "sameRow"] as const;
export const buyerFields = ["sellingArea", "offer", "unit", "payment", "deductions", "collection"] as const;
export const sellingLiteralLimits = { market: 75, commodity: 60, form: 45, grade: 38, unit: 28, sellingArea: 75, offer: 75 } as const;
export type SellingNeedKind = typeof sellingNeedKinds[number];
export type SellingLiteralField = keyof typeof sellingLiteralLimits;
export type SellingNeedField = typeof reportFields[number] | typeof buyerFields[number];
export type SellingDraft = Readonly<Record<SellingNeedField, string>>;
export const blankSellingDraft: SellingDraft = Object.freeze({
  dayKind: "", tradeDay: "", asOfDay: "", asOfStatus: "", market: "", commodity: "", form: "", grade: "", unit: "", statistic: "", sameRow: "",
  sellingArea: "", offer: "", payment: "", deductions: "", collection: "",
});

export const sellingNeedChoices = {
  dayKind: ["trading", "posted", "unsure"],
  asOfStatus: ["confirmed", "unsure"],
  statistic: ["min", "max", "modal"],
  sameRow: ["same", "different", "unsure"],
  payment: ["atHandover", "later", "unsure"],
  deductions: ["noneStated", "deductionsStated", "unsure"],
  collection: ["buyerPickup", "sellerDelivery", "unsure"],
} as const;

type PacketCommon = Readonly<{
  version: typeof sellingEvidenceNeedVersion;
  purpose: "privatePaperCheck";
  provenance: "founderRequestedScope";
  publicEvidence: "noneAdmitted";
}>;
export type SellingEvidenceNeed =
  | (PacketCommon & Readonly<{
      claim: "historicalWholesaleReport"; tradeDay: string; asOfDay: string; market: string; commodity: string;
      form: string; grade: string; unit: string; statistic: "min" | "max" | "modal";
    }>)
  | (PacketCommon & Readonly<{
      claim: "prospectiveBuyerTerms"; sellingArea: string; offer: string; unit: string;
      payment: "atHandover" | "later";
      deductions: "noneStated" | "deductionsStated";
      collection: "buyerPickup" | "sellerDelivery";
    }>);
type ChronologyIssue = "checkingDayUnavailable" | "asOfInFuture" | "tradeAfterAsOf";
type Ask = Readonly<{ state: "ask"; field: SellingNeedField | "scope"; issue: "missing" | "conflict" | "withheld";
  reason?: ChronologyIssue }>;
export type SellingNeedResult = Ask | Readonly<{ state: "noReviewedRecord"; need: SellingEvidenceNeed }>;

const packetCommon: PacketCommon = Object.freeze({ version: sellingEvidenceNeedVersion,
  purpose: "privatePaperCheck", provenance: "founderRequestedScope", publicEvidence: "noneAdmitted" });

const contactOrPrice = /(?:https?:\/\/|www\.|(?:[\p{L}\p{N}-]+\.)+(?:com|org|net|in|gov|app|test|co|io)(?![\p{L}\p{N}])|(?:\p{Nd}[ .()+-]*){9,}\p{Nd}|[₹$€£]|(?:\b(?:INR|rupees?|Rs\.?)|रुपये|रु\.|రూ\.|రూపాయలు)\s*[:=]?\s*\p{Nd}|\p{Nd}\s*(?:rupees?|रुपये|రూపాయలు))/iu;

export function sellingLiteralField(field: string): field is SellingLiteralField {
  return Object.hasOwn(sellingLiteralLimits, field);
}

// Check without altering or canonicalizing any accepted author literal.
export function checkSellingLiteral(field: SellingLiteralField, raw: string) {
  const entered = authoredText(raw, sellingLiteralLimits[field], false);
  if (!entered.ok || contactOrPrice.test(raw.normalize("NFKC"))) return { ok: false } as const;
  return { ok: true, value: entered.value } as const;
}

function civilDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value)) return false;
  const year = Number(value.slice(0, 4)), month = Number(value.slice(5, 7)), date = Number(value.slice(8));
  if (year < 1 || month < 1 || month > 12 || date < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return date <= (month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31);
}
function ask(field: Ask["field"], issue: Ask["issue"], reason?: ChronologyIssue): Ask {
  return { state: "ask", field, issue, ...(reason ? { reason } : {}) };
}
function readFields(raw: unknown, fields: readonly SellingNeedField[]): Readonly<Partial<SellingDraft>> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw) || Object.getPrototypeOf(raw) !== Object.prototype ||
      Reflect.ownKeys(raw).some(key => typeof key !== "string" || !fields.includes(key as SellingNeedField))) return null;
  const out: Partial<Record<SellingNeedField, string>> = {};
  for (const field of fields) {
    const prop = Object.getOwnPropertyDescriptor(raw, field);
    if (prop && (!Object.hasOwn(prop, "value") || typeof prop.value !== "string")) return null;
    out[field] = prop ? prop.value : "";
  }
  return out;
}

// An evidence need, never a search key or admitted record. Ambiguous or
// unsupported combinations yield one question, not a rate or recommendation.
export function reviewSellingEvidenceNeed(kind: unknown, authored: unknown,
    { checkingDay, withheld = new Set() }: Readonly<{
      checkingDay?: unknown; withheld?: ReadonlySet<SellingNeedField>;
    }> = {}): SellingNeedResult {
  if (kind !== "wholesale" && kind !== "buyerTerms") return ask("scope", "missing");
  const fields = kind === "wholesale" ? reportFields : buyerFields;
  const values = readFields(authored, fields);
  if (!values) return ask("scope", "conflict");
  for (const field of fields) {
    if (withheld.has(field)) return ask(field, "withheld");
    const value = values[field] ?? "";
    if (!value.trim() || value === "unsure" && !sellingLiteralField(field)) return ask(field, "missing");
    if (sellingLiteralField(field)) {
      if (!checkSellingLiteral(field, value).ok) return ask(field, "withheld");
      continue;
    }
    if (field === "tradeDay" || field === "asOfDay") {
      if (!civilDay(value)) return ask(field, "conflict");
      continue;
    }
    const choices: readonly string[] = sellingNeedChoices[field];
    if (!choices.includes(value) || field === "dayKind" && value !== "trading" || field === "sameRow" && value !== "same")
      return ask(field, "conflict");
    if (field === "asOfStatus") {
      // Both authored dates have passed the pure civil-day check in this
      // branch. The supplied device day only bounds them; it is not evidence.
      if (!civilDay(checkingDay)) return ask("asOfDay", "missing", "checkingDayUnavailable");
      if (values.asOfDay! > checkingDay) return ask("asOfDay", "conflict", "asOfInFuture");
      if (values.tradeDay! > values.asOfDay!) return ask("tradeDay", "conflict", "tradeAfterAsOf");
    }
  }
  const need: SellingEvidenceNeed = kind === "wholesale" ? {
    ...packetCommon, claim: "historicalWholesaleReport", tradeDay: values.tradeDay!, asOfDay: values.asOfDay!,
    market: values.market!, commodity: values.commodity!, form: values.form!, grade: values.grade!, unit: values.unit!,
    statistic: values.statistic as "min" | "max" | "modal",
  } : {
    ...packetCommon, claim: "prospectiveBuyerTerms", sellingArea: values.sellingArea!, offer: values.offer!, unit: values.unit!,
    payment: values.payment as "atHandover" | "later", deductions: values.deductions as "noneStated" | "deductionsStated",
    collection: values.collection as "buyerPickup" | "sellerDelivery",
  };
  return Object.freeze({ state: "noReviewedRecord", need: Object.freeze(need) });
}
