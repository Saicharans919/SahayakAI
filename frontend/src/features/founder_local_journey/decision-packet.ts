import { customerCheckVersion, customerFindings, projectCustomerResult, type CustomerResult } from "./buyer-basis.ts";
import { checkCaseDay, founderCaseVersion, type FounderCasePacket } from "./case-packet.ts";
import type { DecisionBasis, PracticeOutcomeGrade } from "./decision-basis.ts";
import { firstCycleMatches, type FirstCycleAuthority, type FirstCycleGrade } from "./first-cycle-estimate.ts";

export const decisionPacketVersion = "local-founder-decision-packet-v1" as const;

type Presence = "founderStated" | "notApplicable" | "unknown";
type BindingGrade = "time" | "cash" | "both" | "neither" | "unknown";
type CostGrade = "assumption" | "noSpend" | "unknown";
type HandoverGrade = "notSelected" | "pending" | "short";
type CycleGrade = "notSelected" | "reviewRequired" | FirstCycleGrade;
type CycleSource = Readonly<{
  authority: FirstCycleAuthority;
  basis: Parameters<typeof firstCycleMatches>[1];
}>;

// Private adapter inputs from the Local Journey owner, not a wire schema.
// The issuer consumes existing reviewed owners, rather than activating a
// calculated/observed claim supplied by a caller of resolve().
export type DecisionPacketSource = Readonly<{
  casePacket: FounderCasePacket;
  reviewIdentity: object;
  caseRevision: number;
  displayRevision: number;
  estimateRevision: number;
  salesSelected: boolean;
  customerRevision: number;
  handoverRevision: number;
  timingRevision: number;
  outcomeRevision: number;
  intent: FounderCasePacket["intent"];
  capacityKnown: boolean;
  resourceHold: boolean;
  legacyBinding: BindingGrade;
  legacyCost: CostGrade;
  legacyFundsKnown: boolean;
  cycle: "notSelected" | "reviewRequired" | CycleSource;
  handover: HandoverGrade;
  customer: CustomerResult | null;
  outcome: Readonly<{ identity: object; status: PracticeOutcomeGrade; needsDatedReview: boolean }> | null;
}>;

// Flat, frozen, and data-minimized. No text/labels, location coordinates,
// exact date/quantity/money, source IDs, action or provider fields.
export type LocalDecisionPacket = Readonly<{
  version: typeof decisionPacketVersion;
  purpose: "privatePracticeOnly";
  intent: FounderCasePacket["intent"];
  publicEvidence: "noneAdmitted";
  phase: "review" | "receipt";
  caseRevision: number;
  displayRevision: number;
  estimateRevision: number;
  salesBasis: "notSelected" | "hypotheticalPaidUnits";
  customerRevision: number;
  handoverRevision: number;
  timingRevision: number;
  outcomeRevision: number;
  channel: "founderStated" | "unsure" | "unknown";
  day: "founderStated" | "unknown";
  work: Presence;
  sell: Presence;
  source: Presence;
  deliver: Presence;
  quantity: "founderReviewed" | "unknown";
  terms: "founderAssumption" | "noSpendRehearsal" | "unknown";
  capacity: "reviewed" | "unknown";
  resourceHold: boolean;
  legacyBinding: BindingGrade;
  legacyCost: CostGrade;
  legacyFunds: "founderStated" | "unknown";
  firstCycle: CycleGrade;
  firstHandover: HandoverGrade;
  customerBasis: CustomerResult["basis"] | "notReviewed";
  customerNext: CustomerResult["next"] | null;
  practiceOutcome: PracticeOutcomeGrade | null;
  datedCash: "reviewRequired" | "noHold" | "notApplicable";
}>;

const cycleGrades = ["incomplete", "salesUnknown", "fullCannotCover", "paidUnitsShort", "noSpend", "checkResource",
  "reduceForTime", "checkTime", "overCap", "overCash", "overBoth", "needLimits", "laterCashNeeded", "fitsThisCycle"] as const satisfies readonly FirstCycleGrade[];
const outcomeGrades = ["cancelled", "missed", "unknownHandover", "unsettled", "paidInPractice"] as const satisfies readonly PracticeOutcomeGrade[];
const bindings = ["time", "cash", "both", "neither", "unknown"] as const;
const costs = ["assumption", "noSpend", "unknown"] as const;
const placePresence = ["founderStated", "notApplicable", "unknown"] as const;
const termsGrades = ["founderAssumption", "noSpendRehearsal", "unknown"] as const;
const handoverGrades = ["notSelected", "pending", "short"] as const;
const isIdentity = (v: unknown): v is object => v !== null && typeof v === "object";
const isRevision = (v: number) => Number.isSafeInteger(v) && v >= 0;

function checkedCycle(source: DecisionPacketSource): CycleGrade {
  const cycle = source.cycle;
  if (cycle === "notSelected" || cycle === "reviewRequired") return cycle;
  if (!isIdentity(cycle)) return "reviewRequired";
  const { authority, basis } = cycle;
  // Validate the actual issued first-cycle owner, with the previous draft
  // revision (accepting it advances the reducer's estimate revision by one).
  return isIdentity(authority) && isIdentity(basis) && basis.reviewIdentity === source.reviewIdentity &&
    basis.caseRevision === source.caseRevision && basis.displayRevision === source.displayRevision &&
    basis.intent === source.intent && cycleGrades.includes(authority.grade) &&
    firstCycleMatches(authority, basis, source.estimateRevision - 1, source.salesSelected) ? authority.grade : "reviewRequired";
}

function checkedPacket(source: DecisionPacketSource): LocalDecisionPacket | null {
  const { casePacket: c, outcome, customer } = source;
  if (!isIdentity(c) || !isIdentity(c.places) || !isIdentity(c.asOf) || !isIdentity(c.requested) ||
      c.version !== founderCaseVersion || c.purpose !== "privatePracticeOnly" || c.confirmation !== "founderReviewedHere" ||
      c.evidence !== "noneAdmitted" || c.caseRevision !== source.caseRevision || c.intent !== source.intent ||
      !["critique", "discover", "operate"].includes(source.intent) || source.caseRevision < 1 || !isIdentity(source.reviewIdentity) ||
      ![source.caseRevision, source.displayRevision, source.estimateRevision, source.customerRevision, source.handoverRevision,
        source.timingRevision, source.outcomeRevision].every(isRevision) ||
      typeof source.salesSelected !== "boolean" || typeof source.capacityKnown !== "boolean" ||
      typeof source.resourceHold !== "boolean" || typeof source.legacyFundsKnown !== "boolean" ||
      !bindings.includes(source.legacyBinding) || !costs.includes(source.legacyCost) || !handoverGrades.includes(source.handover) ||
      !termsGrades.includes(c.terms?.state) || source.cycle === "notSelected" && source.salesSelected) return null;
  const { work, sell, source: origin, deliver } = c.places;
  if (![work, sell, origin, deliver].every(p => placePresence.includes(p?.state))) return null;
  const day = c.asOf.state;
  if (day !== "unknown" && (day !== "founderStated" || checkCaseDay(c.asOf.localDay) === "invalid" || !c.asOf.localDay)) return null;
  const channel = c.sellingChannel;
  if (channel && channel.state !== "unsure" &&
      (channel.state !== "founderStated" || (channel.channel !== "direct" && channel.channel !== "marketplace"))) return null;
  const lot = c.requested;
  if (lot.state !== "unknown" && (lot.state !== "founderStated" || !Number.isSafeInteger(lot.count) ||
      lot.count < 1 || lot.count > 500 || !lot.unit)) return null;
  if (outcome && (!isIdentity(outcome.identity) || !outcomeGrades.includes(outcome.status) ||
      typeof outcome.needsDatedReview !== "boolean")) return null;
  // A fabricated customer combination is not a third kind of evidence.
  if (customer) {
    if (outcome || customer.version !== customerCheckVersion || customer.evidence !== "noneAdmitted" ||
        !customerFindings.includes(customer.finding)) return null;
    const expected = projectCustomerResult(customer.finding, lot.state === "founderStated" && lot.count > 1);
    if (expected.basis !== customer.basis || expected.next !== customer.next) return null;
  }
  return Object.freeze({
    version: decisionPacketVersion, purpose: "privatePracticeOnly", intent: source.intent, publicEvidence: "noneAdmitted",
    phase: outcome ? "receipt" : "review",
    caseRevision: source.caseRevision, displayRevision: source.displayRevision, estimateRevision: source.estimateRevision,
    salesBasis: source.salesSelected ? "hypotheticalPaidUnits" : "notSelected",
    customerRevision: source.customerRevision, handoverRevision: source.handoverRevision,
    timingRevision: source.timingRevision, outcomeRevision: source.outcomeRevision,
    channel: channel?.state ?? "unknown", day, work: work.state, sell: sell.state, source: origin.state, deliver: deliver.state,
    quantity: lot.state === "founderStated" ? "founderReviewed" : "unknown",
    terms: c.terms.state, capacity: source.capacityKnown ? "reviewed" : "unknown", resourceHold: source.resourceHold,
    legacyBinding: source.legacyBinding, legacyCost: source.legacyCost,
    legacyFunds: source.legacyFundsKnown ? "founderStated" : "unknown",
    firstCycle: checkedCycle(source), firstHandover: source.handover,
    customerBasis: customer?.basis ?? "notReviewed", customerNext: customer?.next ?? null,
    practiceOutcome: outcome?.status ?? null,
    datedCash: outcome ? outcome.needsDatedReview ? "reviewRequired" : "noHold" : "notApplicable",
  });
}

type PacketResolution = Readonly<{ status: "current"; basis: DecisionBasis }> |
  Readonly<{ status: "abstain"; next: "reviewCurrent" }>;
const abstain = Object.freeze({ status: "abstain", next: "reviewCurrent" } as const);

const packetCaseIdentities = new WeakMap<FounderCasePacket, object>();
function witnessOf(s: DecisionPacketSource) {
  let reviewedCase = packetCaseIdentities.get(s.casePacket);
  if (!reviewedCase) {
    reviewedCase = Object.freeze({});
    packetCaseIdentities.set(s.casePacket, reviewedCase);
  }
  return { review: s.reviewIdentity, reviewedCase, cycle: isIdentity(s.cycle) ? s.cycle.authority : s.cycle,
    customer: s.customer, receipt: s.outcome?.identity ?? null };
}

// One local issuer bound to the reducer's private read function. A standalone
// or copied object cannot enter this resolver; commissioning another reader
// does not grant it access to this reader's issued packets.
export function createDecisionPacketHandoff<Owner>(readCurrent: (owner: Owner) => DecisionPacketSource | null,
    project: (packet: LocalDecisionPacket) => DecisionBasis) {
  const issued = new WeakMap<LocalDecisionPacket, ReturnType<typeof witnessOf>>();
  return {
    issue(owner: Owner): LocalDecisionPacket | null {
      const source = readCurrent(owner);
      const packet = source && checkedPacket(source);
      if (packet && source) issued.set(packet, witnessOf(source));
      return packet;
    },
    resolve(owner: Owner, value: unknown): PacketResolution {
      if (!isIdentity(value)) return abstain;
      // Identity is checked before reading any caller-provided property.
      const packet = value as LocalDecisionPacket;
      const witness = issued.get(packet);
      if (!witness) return abstain;
      const isCurrent = () => {
        const source = readCurrent(owner);
        const current = source && checkedPacket(source);
        if (!current || !source) return false;
        const now = witnessOf(source);
        return witness.review === now.review && witness.reviewedCase === now.reviewedCase &&
          witness.cycle === now.cycle && witness.customer === now.customer && witness.receipt === now.receipt &&
          (Object.keys(current) as (keyof LocalDecisionPacket)[]).every(key => current[key] === packet[key]);
      };
      if (!isCurrent()) return abstain;
      const basis = project(packet);
      return isCurrent() ? { status: "current", basis } : abstain;
    },
  };
}
