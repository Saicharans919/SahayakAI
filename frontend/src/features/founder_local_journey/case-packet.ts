import { authoredText } from "../founder_canvas/model.ts";

export const founderCaseVersion = "founder-local-case-v1" as const;
export const placeRoles = ["work", "sell", "source", "deliver"] as const;
export type PlaceRole = typeof placeRoles[number];
export const caseTextLimits = { skill: 110, offer: 160, unit: 28, work: 75, sell: 75, source: 75, deliver: 75 } as const;
export type CaseTextField = keyof typeof caseTextLimits;
export type Intent = "critique" | "discover" | "operate";
export type ScenarioMode = "unknown" | "estimate" | "noSpend";
export const sellingChannels = ["direct", "marketplace", "unsure"] as const;
export type SellingChannel = typeof sellingChannels[number];
export type ReviewedSellingChannel =
  | Readonly<{ state: "founderStated"; channel: "direct" | "marketplace" }>
  | Readonly<{ state: "unsure" }>;
export function isSellingChannel(value: unknown): value is SellingChannel {
  return value === "direct" || value === "marketplace" || value === "unsure";
}
export type CostTerms = "partial" | "complete" | "noOther";

type Unknown = Readonly<{ state: "unknown" }>;
export type CasePlace = Unknown | Readonly<{ state: "notApplicable" }> |
  Readonly<{ state: "founderStated"; label: string }>;
type CaseQuantity = Readonly<{ state: "unknown"; unit: string | null }> | Readonly<{ state: "founderStated"; count: number; unit: string }>;
type CaseDate = Unknown | Readonly<{ state: "founderStated"; localDay: string }>;
type ScenarioTerms = Unknown | Readonly<{ state: "noSpendRehearsal" }> |
  Readonly<{ state: "founderAssumption"; costTerms: CostTerms }>;

export type FounderCasePacket = Readonly<{
  version: typeof founderCaseVersion;
  caseRevision: number;
  purpose: "privatePracticeOnly";
  confirmation: "founderReviewedHere";
  intent: Intent;
  offer: string;
  places: Readonly<Record<PlaceRole, CasePlace>>;
  requested: CaseQuantity;
  asOf: CaseDate;
  terms: ScenarioTerms;
  sellingChannel?: ReviewedSellingChannel;
  evidence: "noneAdmitted";
}>;

type PacketInput = Readonly<{
  caseRevision: number; intent: Intent; offer: string;
  places: Readonly<Record<PlaceRole, CasePlace>>;
  sellingChannel?: SellingChannel | null;
  quantity: number | null; unit: string;
  asOf: string; cashChoice: ScenarioMode; costTerms: CostTerms;
}>;
type PacketCheck = { ok: true; packet: FounderCasePacket } |
  { ok: false; reason: "badBasis" | "badOffer" | "badWording" | "badDate" };

const privateOrLink = /(?:^|[\n;|,]\s*)(?:customer(?: name)?|address|phone|pan|aadhaar|otp|id|email|पता|ग्राहक का नाम|फ़ोन|కస్టమర్ పేరు|చిరునామా|ఫోన్)\s*[:=]|https?:\/\/|www\./iu;

export function safeCaseText(field: CaseTextField, raw: string) {
  if (typeof raw !== "string" || privateOrLink.test(raw.normalize("NFKC"))) return { ok: false } as const;
  const check = authoredText(raw, caseTextLimits[field], false, field === "skill" || field === "offer");
  return check.ok ? check : { ok: false } as const;
}

export function isPlaceRole(field: CaseTextField): field is PlaceRole {
  return field === "work" || field === "sell" || field === "source" || field === "deliver";
}

// Civil day exactly as entered, only for scoping the founder's scenario. No
// clock/time-zone assumptions, public source validity or 'today' inference.
export function checkCaseDay(raw: string): CaseDate | "invalid" {
  if (raw === "") return { state: "unknown" };
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(raw)) return "invalid";
  const year = Number(raw.slice(0, 4)), month = Number(raw.slice(5, 7)), day = Number(raw.slice(8, 10));
  if (year === 0 || month < 1 || month > 12 || day < 1) return "invalid";
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const limit = month === 2 ? (leap ? 29 : 28) : ([4, 6, 9, 11].includes(month) ? 30 : 31);
  return day > limit ? "invalid" : { state: "founderStated", localDay: raw };
}

// The reducer calls this only on a current, explicit local Review. It is not a
// provider adapter or an authorization token. Output is an allowlist and
// copies only the accepted text for these distinct roles; no business cash,
// private discovery notes, personal markers, location resolution or claim IDs.
export function buildFounderCase(input: PacketInput): PacketCheck {
  if (!Number.isSafeInteger(input.caseRevision) || input.caseRevision < 1 ||
      (input.intent !== "critique" && input.intent !== "discover" && input.intent !== "operate"))
    return { ok: false, reason: "badBasis" };
  const offer = safeCaseText("offer", input.offer);
  if (!offer.ok || !offer.value) return { ok: false, reason: "badOffer" };
  const unit = safeCaseText("unit", input.unit);
  if (!unit.ok) return { ok: false, reason: "badWording" };
  const date = checkCaseDay(input.asOf);
  if (date === "invalid") return { ok: false, reason: "badDate" };
  const copyPlace = (role: PlaceRole): CasePlace | null => {
    const place = input.places[role];
    if (place?.state === "unknown" || place?.state === "notApplicable") return { state: place.state };
    if (place?.state !== "founderStated") return null;
    const safe = safeCaseText(role, place.label);
    return safe.ok && safe.value ? { state: "founderStated", label: safe.value } : null;
  };
  const work = copyPlace("work"), sell = copyPlace("sell"), source = copyPlace("source"), deliver = copyPlace("deliver");
  if (!work || !sell || !source || !deliver) return { ok: false, reason: "badWording" };
  if (input.quantity !== null && (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 500))
    return { ok: false, reason: "badBasis" };
  let terms: ScenarioTerms = { state: "unknown" };
  if (input.cashChoice === "estimate") {
    if (input.costTerms !== "partial" && input.costTerms !== "complete" && input.costTerms !== "noOther")
      return { ok: false, reason: "badBasis" };
    terms = { state: "founderAssumption", costTerms: input.costTerms };
  } else if (input.cashChoice === "noSpend") terms = { state: "noSpendRehearsal" };
  else if (input.cashChoice !== "unknown") return { ok: false, reason: "badBasis" };
  // Optional founder scope only. Absence (including a deliberately skipped
  // choice) preserves the original packet shape; no access or coverage proof.
  const channelField = Object.getOwnPropertyDescriptor(input, "sellingChannel");
  if (channelField && !Object.hasOwn(channelField, "value")) return { ok: false, reason: "badBasis" };
  const channel: unknown = channelField?.value;
  if (channel != null && !isSellingChannel(channel)) return { ok: false, reason: "badBasis" };
  const sellingChannel: ReviewedSellingChannel | null = channel === "unsure" ? { state: "unsure" }
    : channel ? { state: "founderStated", channel } : null;
  const requested: CaseQuantity = input.quantity === null || !unit.value
    ? { state: "unknown", unit: unit.value || null } : { state: "founderStated", count: input.quantity, unit: unit.value };
  return { ok: true, packet: { version: founderCaseVersion, caseRevision: input.caseRevision, purpose: "privatePracticeOnly",
    confirmation: "founderReviewedHere", intent: input.intent, offer: offer.value,
    places: { work, sell, source, deliver }, requested, asOf: date, terms,
    ...(sellingChannel ? { sellingChannel } : {}), evidence: "noneAdmitted" } };
}
