import { authoredText } from "./model.ts";
import { guardMixedAcquisition } from "./business-question-acquisition-guard.ts";
import { isNonRequestFounderReply } from "./business-question-reply-veto.ts";
import { isDirectRomanAcquisitionQuestion } from "./business-question-roman-acquisition.ts";
import { isDirectFirstOrderQuestion } from "./question-engine/intake.js";

export const founderQuestionLimit = 300;
export type IntakeClues = (input: Readonly<{ question: string; idea?: string; buyer?: string }>) => unknown;
export type FounderQuestionInput = Readonly<{ idea: string; buyer: string; question: string }>;
type BlockReason = "private" | "unsupported" | "format";
type OfflineReason = "unavailable" | "unrecognized" | "unrelated" | "mixed" | "evidence" | "otherDecision";
export type QuestionGuide =
  | Readonly<{ kind: "empty" }>
  | Readonly<{ kind: "blocked"; issue: BlockReason }>
  | Readonly<{ kind: "addIdea"; question: string }>
  | Readonly<{ kind: "practice"; question: string; next: "firstCustomer" | "assumptionEstimate" | "operatingPlan"; buyerMissing: boolean }>
  | Readonly<{ kind: "localPriceUnavailable"; question: string; next: "writtenQuoteTerms" }>
  | Readonly<{ kind: "cannotAnswerOffline"; question: string; reason: OfflineReason }>;

type ClueShape = { status: string; intent: string; nextStep: string; matchedIntents: string[] };
function runIntake(engine: IntakeClues, input: Parameters<IntakeClues>[0]): ClueShape | null {
  try {
    const raw = engine(input);
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
    const value = raw as Record<string, unknown>;
    if (value.offline !== true || value.routingMode !== "deterministic_clues" ||
      value.factSource !== "user_provided_unverified" || typeof value.nextStep !== "string" ||
      typeof value.status !== "string" || typeof value.intent !== "string" ||
      !Array.isArray(value.matchedIntents) || !value.matchedIntents.every(entry => typeof entry === "string")) return null;
    return { status: value.status, intent: value.intent, nextStep: value.nextStep, matchedIntents: value.matchedIntents };
  } catch {
    return null;
  }
}

// Narrow exception for a reported cancellation of an existing first order.
// A question about acquiring a buyer or any other follow-up keeps legacy routing.
const cancelledFirstOrder = [
  {
    statement: /^(?:my|our) first (?:(?:customer|buyer) (?:has )?(?:cancel(?:led|ed)(?: (?:(?:my|our|their|the|that) )?(?:first )?order)?|called off (?:my|our|their|the|that) (?:first )?order)|(?:(?:customer|buyer)'s order|order) (?:was|has been|got) cancel(?:led|ed))$/iu,
    followUp: /^(?:how (?:should|do|can) (?:i|we) (?:handle|deal with) (?:it|this|that|the cancellation)(?: now)?|what (?:should|do|can) (?:i|we) do(?: now| next)?|what now)$/iu,
  },
  {
    statement: /^(?:(?:(?:मेरा|हमारा) )?पहला (?:ग्राहक|खरीदार)|(?:(?:मेरे|हमारे) )?पहले (?:ग्राहक|खरीदार) ने) (?:(?:अपना|मेरा|हमारा|वह|वो) )?ऑर्डर (?:रद्द|कैंसिल) (?:कर चुका है|कर दिया(?: है)?)$/u,
    followUp: /^अब (?:(?:मैं|हम) )?(?:आगे )?क्या (?:करूँ|करूं|करें|करना चाहिए)$/u,
  },
  {
    statement: /^(?:(?:నా|మా|మన) )?(?:మొదటి|తొలి) కస్టమర్ (?:(?:తన|వాళ్ల) )?ఆర్డర్(?:\u200c?(?:ను|ని))? (?:రద్దు|క్యాన్సిల్) (?:చేశారు|చేశాడు|చేసింది)$/u,
    followUp: /^(?:నేను ఇప్పుడు|ఇప్పుడు(?: నేను)?) (?:ఏం|ఏమి) (?:చేయాలి|చెయ్యాలి)$/u,
  },
];

function reportsCancelledFirstOrder(question: string): boolean {
  const text = question.trim().normalize("NFC").replace(/\u2019/gu, "'").replace(/\s+/gu, " ");
  const parts = /^([^.!?।？！]+)(?:[.।!！](?: ([^.!?।？！]+)[?？]?)?)?$/u.exec(text);
  return parts !== null && cancelledFirstOrder.some(({ statement, followUp }) =>
    statement.test(parts[1]) && (!parts[2] || followUp.test(parts[2])));
}

// This adapter consumes existing Wave15 outcomes and the canonical clue's
// stricter opt-in proof for a direct first-order question.
// The host binds the result to the submitted scope, revokes it on edit and
// requires a second explicit click for any existing practice step.
export function guideFounderQuestion(input: FounderQuestionInput, engine: IntakeClues | null): QuestionGuide {
  const checked = authoredText(input.question, founderQuestionLimit, false, true);
  if (!checked.ok) return { kind: "blocked", issue: checked.issue === "missing" ? "format" : checked.issue };
  const question = checked.value;
  if (!question) return { kind: "empty" };

  const idea = authoredText(input.idea, 160, false, true);
  const buyer = authoredText(input.buyer, 80);
  const issue = !idea.ok ? idea.issue : !buyer.ok ? buyer.issue : null;
  if (issue) return { kind: "blocked", issue: issue === "missing" ? "format" : issue };
  if (!idea.ok || !buyer.ok) return { kind: "blocked", issue: "format" };

  const cannot = (reason: OfflineReason): QuestionGuide => ({ kind: "cannotAnswerOffline", question, reason });
  if (!engine) return cannot("unavailable");
  const clue = runIntake(engine, { question, idea: idea.value, buyer: buyer.value });
  if (!clue) return cannot("unavailable");
  if (clue.intent === "safety" || clue.intent === "privacy" || clue.intent === "input_format") {
    return { kind: "blocked", issue: clue.intent === "safety" ? "unsupported" : clue.intent === "privacy" ? "private" : "format" };
  }

  const only = clue.matchedIntents.length === 1 && clue.matchedIntents[0] === clue.intent;
  if (clue.intent === "multiple_intents" || clue.matchedIntents.length > 1) return cannot("mixed");
  if (only && isNonRequestFounderReply(question, clue.intent)) return cannot("otherDecision");
  if (clue.status === "evidence_needed") {
    return clue.intent === "rate_evidence" && only && clue.nextStep === "current_evidence_unavailable_offline"
      ? { kind: "localPriceUnavailable", question, next: "writtenQuoteTerms" }
      : cannot("evidence");
  }
  if (clue.intent === "scope") return cannot("unrelated");
  if (clue.intent === "open_question" && clue.status === "clarify" && clue.matchedIntents.length === 0) {
    // The old engine's explicit unrelated result only fires when no idea is
    // supplied. Keep that check ahead of the narrow typed practice suggestion.
    const unscoped = idea.value ? runIntake(engine, { question }) : clue;
    if (unscoped?.status === "clarify" && unscoped.intent === "scope") return cannot("unrelated");
    if (clue.nextStep === "clarify_the_decision_without_guessing" &&
        unscoped?.status === "clarify" && unscoped.intent === "open_question" &&
        unscoped.nextStep === clue.nextStep && unscoped.matchedIntents.length === 0 &&
        isDirectRomanAcquisitionQuestion(question)) {
      if (!idea.value) return { kind: "addIdea", question };
      return guardMixedAcquisition({ kind: "practice", question, next: "firstCustomer", buyerMissing: !buyer.value });
    }
    return cannot("unrecognized");
  }
  if (!only) return cannot("otherDecision");
  if (clue.intent === "operating_plan") {
    if (!isDirectFirstOrderQuestion(question)) return cannot("otherDecision");
    if (!idea.value && clue.status === "clarify" && clue.nextStep === "add_short_business_context") {
      return { kind: "addIdea", question };
    }
    if (idea.value && clue.status === "ready" && clue.nextStep === "write_one_order_from_request_to_delivery") {
      return { kind: "practice", question, next: "operatingPlan", buyerMissing: false };
    }
    return cannot("otherDecision");
  }
  if (clue.intent === "first_customer" && reportsCancelledFirstOrder(question)) return cannot("unrecognized");
  const buyerQuestion = clue.intent === "first_customer" || clue.intent === "demand_test";
  const costQuestion = clue.intent === "cost_plan" || clue.intent === "pricing_plan";
  if (!(buyerQuestion || costQuestion)) return cannot("otherDecision");
  if (!idea.value && clue.status === "clarify" && clue.nextStep === "add_short_business_context") {
    return { kind: "addIdea", question };
  }
  const buyerMissing = buyerQuestion && !buyer.value && clue.status === "clarify" && clue.nextStep === "identify_a_likely_buyer_group";
  if (clue.status !== "ready" && !buyerMissing) return cannot("otherDecision");
  const expectedReady =
    clue.intent === "first_customer" ? "try_one_customer_conversation" :
    clue.intent === "demand_test" ? "ask_about_current_choice_without_spending" :
    clue.intent === "cost_plan" ? "list_setup_and_recurring_inputs_without_prices" :
    "list_cost_units_before_a_price_test";
  if (clue.status === "ready" && clue.nextStep !== expectedReady) return cannot("otherDecision");

  const admitted: QuestionGuide = { kind: "practice", question, next: buyerQuestion ? "firstCustomer" : "assumptionEstimate", buyerMissing };
  return clue.intent === "first_customer" ? guardMixedAcquisition(admitted) : admitted;
}
