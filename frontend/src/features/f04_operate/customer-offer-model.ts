import { exactNumber, isNumberLocale, type NumberDraft } from "../../i18n/localNumbers.ts";
import { safeOfflineText } from "../../offline/privacy.ts";

export const offerFields = Object.freeze(["item", "quantity", "unit", "unitPrice", "validThrough"] as const);
export type OfferField = (typeof offerFields)[number];
type LabelField = "item" | "unit";
export const offerLabelLimits = Object.freeze({ item: 80, unit: 24 });
export type OfferDraft = Readonly<{
  item: string;
  quantity: NumberDraft;
  unit: string;
  unitPrice: NumberDraft;
  validThrough: string;
}>;

type OfferIssue = Readonly<{ status: "missing" | "invalid"; field: OfferField }>;
export type OfferReview =
  | OfferIssue
  | Readonly<{
      status: "complete";
      item: string;
      quantity: number;
      unit: string;
      unitPricePaise: number;
      totalPaise: number;
      validThrough: string;
    }>;

const hiddenOrMultiline = /[\p{C}\p{Zl}\p{Zp}]/u;
const contact = /@|\bwww\.|\b(?:https?|ftp|mailto|tel|sms|whatsapp)\s*:|\b(?:contact|phone|mobile|e-?mail|address)\s*[:=]/iu;
const contactDigits = /\p{Nd}(?:[\s().+\/-]*\p{Nd}){8}/u;
const credential = /\b(?:api[ _-]?key|passcode|private[ _-]?key|session[ _-]?token)\b/iu;

// Match explicit labels at the start of a field or after a comma/semicolon,
// not words in ordinary items like "Name tag".
const labeledPerson = [
  /^\s*(?:(?:customer|buyer|client)(?:\s+(?:name|address|id))?|(?:full\s+)?name|id)\s*[:=]/iu,
  /^\s*(?:పేరు|చిరునామా|ఐడీ|ఐడి|గుర్తింపు సంఖ్య|కస్టమర్(?:\s+(?:పేరు|చిరునామా|ఐడీ|ఐడి))?|కొనేవారి పేరు)\s*[:=]/u,
  /^\s*(?:नाम|पता|आईडी|पहचान संख्या|ग्राहक(?:\s+(?:का\s+(?:नाम|पता)|की\s+आईडी))?|खरीदार का नाम)\s*[:=]/u,
];

/** Field check for a short item/unit, not a classifier for all personal information. */
export function checkOfferLabel(field: LabelField, value: unknown): "valid" | "missing" | "invalid" {
  if ((field !== "item" && field !== "unit") || typeof value !== "string") return "invalid";
  const limit = offerLabelLimits[field];
  if (value.length > limit || hiddenOrMultiline.test(value)) return "invalid";
  if (!value.trim()) return "missing";
  const probe = value.normalize("NFKC");
  const hasPersonLabel = probe.split(/[;,]/u).some(segment => labeledPerson.some(label => label.test(segment)));
  if (hasPersonLabel || contact.test(probe) || contactDigits.test(probe) ||
    credential.test(probe) || !safeOfflineText(value, limit)) {
    return "invalid";
  }
  return "valid";
}

const invalidProperty = Symbol("invalid property");
// Inputs are the local edit box's own data, not inherited values or accessors.
function ownData(source: unknown, key: string): unknown {
  if (typeof source !== "object" || source === null) return invalidProperty;
  try {
    if (Array.isArray(source)) return invalidProperty;
    const slot = Object.getOwnPropertyDescriptor(source, key);
    if (!slot) return undefined;
    return Object.hasOwn(slot, "value") ? slot.value : invalidProperty;
  } catch {
    return invalidProperty;
  }
}

function checkedNumber(raw: unknown, field: "quantity" | "unitPrice"): number | OfferIssue {
  if (raw === undefined) return issue(field, "missing");
  const text = ownData(raw, "text");
  const locale = ownData(raw, "locale");
  if (typeof text !== "string" || !isNumberLocale(locale)) return issue(field, "invalid");
  const amount = exactNumber({ text, locale }, field === "quantity" ? "quantity" : "rupees");
  return amount.status === "ok" ? amount.value : issue(field, amount.status);
}

function exactDate(value: unknown): value is string {
  if (typeof value !== "string" || value.length !== 10 || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year === 0 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const limit = month === 2 ? (leap ? 29 : 28) : ([4, 6, 9, 11].includes(month) ? 30 : 31);
  return day <= limit;
}

function issue(field: OfferField, status: OfferIssue["status"]): OfferIssue {
  return Object.freeze({ status, field });
}

function checkedLabel(raw: unknown, field: LabelField): string | OfferIssue {
  if (raw === undefined) return issue(field, "missing");
  if (typeof raw !== "string") return issue(field, "invalid");
  const status = checkOfferLabel(field, raw);
  return status === "valid" ? raw : issue(field, status);
}

/**
 * Review the current explicitly authored snapshot. A complete draft says
 * nothing about an order, payment, tax, or whether a date has passed.
 */
export function reviewCustomerOffer(draft: OfferDraft): OfferReview {
  const item = checkedLabel(ownData(draft, "item"), "item");
  if (typeof item !== "string") return item;
  const quantity = checkedNumber(ownData(draft, "quantity"), "quantity");
  if (typeof quantity !== "number") return quantity;
  const unit = checkedLabel(ownData(draft, "unit"), "unit");
  if (typeof unit !== "string") return unit;
  const unitPricePaise = checkedNumber(ownData(draft, "unitPrice"), "unitPrice");
  if (typeof unitPricePaise !== "number") return unitPricePaise;
  const validThrough = ownData(draft, "validThrough");
  if (validThrough === "" || validThrough === undefined) return issue("validThrough", "missing");
  if (!exactDate(validThrough)) return issue("validThrough", "invalid");
  const total = BigInt(quantity) * BigInt(unitPricePaise);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return issue("unitPrice", "invalid");
  return Object.freeze({
    status: "complete",
    item,
    quantity,
    unit,
    unitPricePaise,
    totalPaise: Number(total),
    validThrough,
  });
}
