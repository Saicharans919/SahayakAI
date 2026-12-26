import { discoveryRequirements } from "../founder_decision/discovery-prerequisites.ts";
import { safeCaseText } from "./case-packet.ts";

export const discoveryTrialKinds = ["oneExample", "guidedStep"] as const;
export type DiscoveryTrialKind = typeof discoveryTrialKinds[number];
export const discoveryTrialAnswers = ["time", "tools", "person", "spend"] as const;
export type DiscoveryTrialAnswer = typeof discoveryTrialAnswers[number];
export type DiscoveryLocale = "en" | "te" | "hi";
export type Readiness = "yes" | "no" | "unsure";
export type Spend = "noSpend" | "reviewCosts";
export type DiscoveryTrialDraft = Readonly<{
  subject: string;
  subjectRejected: boolean;
  time: Readiness | null;
  tools: Readiness | null;
  person: Readiness | null;
  spend: Spend | null;
  selected: DiscoveryTrialKind | null;
}>;
export const emptyDiscoveryTrial: DiscoveryTrialDraft = Object.freeze({
  subject: "", subjectRejected: false, time: null, tools: null, person: null, spend: null, selected: null,
});
export type DiscoveryTrialAction =
  | { type: "openDiscoveryTrial" | "closeDiscoveryTrial" }
  | { type: "editDiscoverySubject"; value: string }
  | { type: "editDiscoveryAnswer"; field: Exclude<DiscoveryTrialAnswer, "spend">; value: Readiness }
  | { type: "editDiscoveryAnswer"; field: "spend"; value: Spend }
  | { type: "chooseDiscoveryTrial"; kind: DiscoveryTrialKind }
  | { type: "confirmDiscoveryTrial"; locale: DiscoveryLocale };
export type TrialConstraint = Exclude<DiscoveryTrialAnswer, "spend">;
export type TrialRequirement = Readonly<{ field: TrialConstraint; answer: Readiness | null }>;
export type TrialHypothesis = Readonly<{
  kind: DiscoveryTrialKind;
  scope: "paper" | "usingWhatYouHave";
  limiting: TrialConstraint | null;
  requirements: readonly TrialRequirement[];
  notRequired: "person" | "tools";
  cash: "noSpend" | "unknown";
}>;

// Deterministic comparison of only the founder's stated constraints. Making
// an example tests production; a conversation can test clarity without tools.
export function trialHypothesis(kind: DiscoveryTrialKind, draft: DiscoveryTrialDraft): TrialHypothesis {
  const { limiting, requirements, notRequired } = discoveryRequirements(kind, draft);
  // The trial itself promises no purchase. Keep the existing separate,
  // conservative opt-in to review possible costs in a subsequent offer draft.
  return { kind, limiting, requirements, notRequired,
    scope: limiting ? "paper" : "usingWhatYouHave",
    cash: limiting || draft.person !== "yes" || draft.spend !== "reviewCosts" ? "noSpend" : "unknown" };
}

const seeds = {
  en: {
    oneExample: { paper: "Sketch one example for", usingWhatYouHave: "Prepare one example for", unit: "example" },
    guidedStep: { paper: "Draft a question about", usingWhatYouHave: "Plan one explanation and question about", unit: "guided step" },
  },
  te: {
    oneExample: { paper: "ఒక ఉదాహరణను కాగితంపై గీయండి", usingWhatYouHave: "ఒక ఉదాహరణను సిద్ధం చేయండి", unit: "ఉదాహరణ" },
    guidedStep: { paper: "ఒక ప్రశ్న రాసుకోండి", usingWhatYouHave: "ఒక వివరణ, ఒక ప్రశ్న సిద్ధం చేయండి", unit: "ఒక అడుగు" },
  },
  hi: {
    oneExample: { paper: "कागज़ पर एक नमूना बनाएँ", usingWhatYouHave: "एक नमूना तैयार करें", unit: "नमूना" },
    guidedStep: { paper: "एक सवाल लिखें", usingWhatYouHave: "एक बात समझाने और एक सवाल की तैयारी करें", unit: "एक कदम" },
  },
} as const;

export function discoveryTrialSeed(kind: DiscoveryTrialKind, draft: DiscoveryTrialDraft, literal: string, locale: DiscoveryLocale) {
  if (!Object.hasOwn(seeds, locale) || !discoveryTrialKinds.includes(kind)) return null;
  const subject = safeCaseText("skill", literal);
  if (!subject.ok || !subject.value || draft.subjectRejected) return null;
  const hypothesis = trialHypothesis(kind, draft);
  const words = seeds[locale][kind], offer = safeCaseText("offer", words[hypothesis.scope] + ": " + subject.value);
  const unit = safeCaseText("unit", words.unit);
  return offer.ok && offer.value && unit.ok && unit.value
    ? Object.freeze({ offer: offer.value, unit: unit.value, cash: hypothesis.cash }) : null;
}
