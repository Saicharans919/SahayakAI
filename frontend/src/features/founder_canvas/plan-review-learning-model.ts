export const learningOutcomes = Object.freeze(["oneChange", "notEnough"] as const);
export type LearningOutcome = typeof learningOutcomes[number];

export function learningNext(input: unknown): "changeSketch" | "chooseOneSignal" | null {
  if (input === "oneChange") return "changeSketch";
  if (input === "notEnough") return "chooseOneSignal";
  return null;
}
