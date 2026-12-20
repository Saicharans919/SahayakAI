import type { IntakeClues, QuestionGuide } from "./business-question-model";
import { founderQuestionIntake } from "./question-engine/intake.js";

// QuestionGuide deliberately reports generic evidence abstention. Re-read
// only the canonical local question clue, and only for that accepted result.
// A policy singleton makes the neutral helper available; it never identifies
// a permit request. That topic must come from the founder's explicit choice.
export function hasPolicyVerificationReceipt(
  guide: QuestionGuide | null, question: string, intake: IntakeClues = founderQuestionIntake,
): boolean {
  if (guide?.kind !== "cannotAnswerOffline" || guide.reason !== "evidence" ||
      !question.trim() || guide.question !== question) return false;
  try {
    const raw = intake({ question });
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return false;
    const result = raw as Record<string, unknown>;
    const matched = result.matchedIntents;
    return result.offline === true && result.routingMode === "deterministic_clues" &&
      result.factSource === "user_provided_unverified" && result.status === "evidence_needed" &&
      result.intent === "policy_evidence" && result.nextStep === "current_evidence_unavailable_offline" &&
      Array.isArray(matched) && matched.length === 1 && matched[0] === "policy_evidence";
  } catch {
    return false;
  }
}
