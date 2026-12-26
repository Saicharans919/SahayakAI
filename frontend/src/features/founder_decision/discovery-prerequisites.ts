// The signed-in and private founder journeys use one rule for both routes.
// A founder statement is a planning constraint, never market evidence or permission.
export type TrialKind = "oneExample" | "guidedStep";
export type TrialConstraint = "time" | "tools" | "person";
export type Readiness = "yes" | "no" | "unsure";
export type Availability = Readonly<Record<TrialConstraint, Readiness | null>>;
export type TrialRequirement = Readonly<{field: TrialConstraint; answer: Readiness | null}>;
const needs = {
  oneExample: {required: ["time", "tools"], notRequired: "person"},
  guidedStep: {required: ["time", "person"], notRequired: "tools"},
} as const;

export function discoveryRequirements(kind: TrialKind, answers: Availability) {
  const need = needs[kind];
  const requirements: TrialRequirement[] = need.required.map(field => ({field, answer: answers[field]}));
  return {requirements, notRequired: need.notRequired,
    limiting: requirements.find(item => item.answer !== "yes")?.field ?? null};
}
