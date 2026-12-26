import { checkCaseDay, founderCaseVersion, safeCaseText, type FounderCasePacket } from "./case-packet.ts";

export const ideaFrictions = ["wait", "access", "rework"] as const;
export type IdeaFriction = typeof ideaFrictions[number];
export const observationOptions = ["seen", "notSeen", "unsure"] as const;
export const observationScopeOptions = ["same", "different", "unsure"] as const;
export const proposalOptions = ["yes", "no", "unsure"] as const;
type Value<T extends readonly string[]> = T[number];

export type IdeaDifferenceScope = Readonly<{
  caseRevision: number; displayRevision: number; reviewIdentity: object;
  offer: string; sellArea: string; channel: "direct" | "marketplace"; day: string;
}>;
export type IdeaDifferenceContext = Readonly<{ scope: IdeaDifferenceScope }> |
  Readonly<{ missing: "review" | "sellingArea" | "channel" | "day" }>;

// Only the explicitly reviewed selling role applies. Work, sourcing,
// delivery, default location and the current clock are not alternatives.
export function ideaDifferenceContext(packet: FounderCasePacket | null, caseRevision: number, displayRevision: number,
    reviewIdentity?: object): IdeaDifferenceContext {
  if (!packet || typeof reviewIdentity !== "object" || reviewIdentity === null ||
      !Number.isSafeInteger(caseRevision) || caseRevision < 1 || !Number.isSafeInteger(displayRevision) || displayRevision < 0 ||
      packet.caseRevision !== caseRevision || packet.intent !== "critique" || packet.version !== founderCaseVersion ||
      packet.purpose !== "privatePracticeOnly" || packet.confirmation !== "founderReviewedHere" || packet.evidence !== "noneAdmitted")
    return { missing: "review" };
  const offer = safeCaseText("offer", packet.offer);
  if (!offer.ok || !offer.value || offer.value !== packet.offer) return { missing: "review" };
  const sell = packet.places.sell;
  if (sell.state !== "founderStated") return { missing: "sellingArea" };
  const area = safeCaseText("sell", sell.label);
  if (!area.ok || !area.value || area.value !== sell.label) return { missing: "sellingArea" };
  const channel = packet.sellingChannel;
  if (channel?.state !== "founderStated" || (channel.channel !== "direct" && channel.channel !== "marketplace"))
    return { missing: "channel" };
  if (packet.asOf.state !== "founderStated") return { missing: "day" };
  const day = checkCaseDay(packet.asOf.localDay);
  if (day === "invalid" || day.state !== "founderStated") return { missing: "day" };
  return { scope: Object.freeze({ caseRevision, displayRevision, reviewIdentity, offer: offer.value,
    sellArea: area.value, channel: channel.channel, day: day.localDay }) };
}

export function sameIdeaDifferenceScope(a: IdeaDifferenceScope, b: IdeaDifferenceScope): boolean {
  return a.reviewIdentity === b.reviewIdentity && a.caseRevision === b.caseRevision && a.displayRevision === b.displayRevision &&
    a.offer === b.offer && a.sellArea === b.sellArea && a.channel === b.channel && a.day === b.day;
}

export type IdeaDifferenceDraft = Readonly<{
  scope: IdeaDifferenceScope; friction: IdeaFriction | null;
  observation: Value<typeof observationOptions> | null;
  observedScope: Value<typeof observationScopeOptions> | null;
  proposal: Value<typeof proposalOptions> | null;
}>;
export const initialIdeaDifference = (scope: IdeaDifferenceScope): IdeaDifferenceDraft =>
  ({ scope, friction: null, observation: null, observedScope: null, proposal: null });

export type IdeaDifferenceResult =
  | Readonly<{ kind: "observe"; reason: "stale" | "chooseFriction" | "notSeen" | "notKnown" | "differentScope" | "scopeUnknown" }>
  | Readonly<{ kind: "revise"; reason: "notAddressed" | "proposalUnknown" }>
  | Readonly<{ kind: "paperCheck"; friction: IdeaFriction }>;

// A conditional next question, not evidence provenance or a spending,
// demand, commercial readiness or fulfilment decision. Output has no text,
// locations, reviewed scope identifiers, money or buyer assertions.
export function reviewIdeaDifference(current: IdeaDifferenceScope, draft: IdeaDifferenceDraft): IdeaDifferenceResult {
  if (!sameIdeaDifferenceScope(current, draft.scope)) return { kind: "observe", reason: "stale" };
  if (!draft.friction || !ideaFrictions.includes(draft.friction)) return { kind: "observe", reason: "chooseFriction" };
  if (draft.observation === "notSeen") return { kind: "observe", reason: "notSeen" };
  if (draft.observation !== "seen") return { kind: "observe", reason: "notKnown" };
  if (draft.observedScope === "different") return { kind: "observe", reason: "differentScope" };
  if (draft.observedScope !== "same") return { kind: "observe", reason: "scopeUnknown" };
  if (draft.proposal === "no") return { kind: "revise", reason: "notAddressed" };
  if (draft.proposal !== "yes") return { kind: "revise", reason: "proposalUnknown" };
  return { kind: "paperCheck", friction: draft.friction };
}
