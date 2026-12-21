import type { BuyerBasis } from "./buyer-basis.ts";

export const skillObservationVersion = "local-skill-observation-v1" as const;
export type SkillObservationStamp = Readonly<{ caseRevision: number; displayRevision: number; choiceRevision: number }>;
type ReviewedSkillBasis = "unknown" | "hypothesis" | "reportedWorkaround" | "reportedQuestion" | "reportedFeedback";
export type SkillObservationBasis = ReviewedSkillBasis | "noNamedSkill";
export type SkillObservation = Readonly<{
  version: typeof skillObservationVersion; stamp: SkillObservationStamp;
  basis: SkillObservationBasis; paused: boolean;
}>;

/** Equality pins the choice to the current in-memory review, not a grant. */
export function sameSkillObservation(a: SkillObservationStamp | undefined, b: SkillObservationStamp): boolean {
  return !!a && a.caseRevision === b.caseRevision && a.displayRevision === b.displayRevision && a.choiceRevision === b.choiceRevision;
}

// Accepts only the founder's already-reviewed basis tag. It does not receive
// or interpret their words, infer a sector, or construct an offer.
export function projectSkillObservation(stamp: SkillObservationStamp, basis: BuyerBasis | null): SkillObservation {
  let selected: ReviewedSkillBasis = "unknown";
  if (basis?.state === "founderHypothesis") selected = "hypothesis";
  else if (basis?.state === "founderObserved") {
    if (basis.signal === "existingWorkaround") selected = "reportedWorkaround";
    else if (basis.signal === "repeatedQuestion") selected = "reportedQuestion";
    else if (basis.signal === "directFeedback") selected = "reportedFeedback";
  }
  return { version: skillObservationVersion, stamp: { ...stamp }, basis: selected, paused: false };
}

// An explicit path with no named skill does not use or infer a buyer basis.
export function projectNoNamedSkillObservation(stamp: SkillObservationStamp): SkillObservation {
  return { version: skillObservationVersion, stamp: { ...stamp }, basis: "noNamedSkill", paused: false };
}
