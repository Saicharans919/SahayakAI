import type { QuestionGuide } from "./business-question-model";
import { asksAboutCustomerInRomanizedText } from "./business-question-written-script.ts";

const aboutCustomer = [
  /^(?:(?:(?:i )?need |(?:can|could) you |please )?help(?: me)? (?:with|about)|what (?:about|(?:should|can|do) (?:i|we) do(?: next)? about)) (?:(?:a|the|my|our) )?(?:(?:very )?first )?(?:customer|buyer)[.?!]?$/iu,
  /^(?:(?:నా|మా|మన) )?(?:(?:మొదటి|తొలి) )?(?:కస్టమర్|కొనేవాళ్ల|కొనేవారి)\u200c? (?:విషయంలో|గురించి) (?:ఇప్పుడు )?(?:(?:ఏం|ఏమి) (?:చేయాలి|చెయ్యాలి)|(?:సాయం|సహాయం) కావాలి)[.?!]?$/u,
  /^(?:(?:मुझे|मेरे|हमारे) )?(?:पहले )?(?:ग्राहक|खरीदार) के बारे में (?:क्या (?:करूँ|करूं|करें|करना चाहिए)|मदद चाहिए)[.?!।]?$/u,
];

// Only standalone help/about wording without a stated goal. Do not widen this
// to acquisition, existing-order reports, quotes, multiple clauses or evidence.
export function customerClarificationFor(guide: QuestionGuide | null): { question: string } | null {
  if (!guide || !(
    (guide.kind === "practice" && guide.next === "firstCustomer") ||
    guide.kind === "addIdea" ||
    (guide.kind === "cannotAnswerOffline" && guide.reason === "unrecognized")
  )) return null;
  const probe = guide.question.trim().normalize("NFC").replace(/ +/g, " ");
  return aboutCustomer.some(rule => rule.test(probe)) || asksAboutCustomerInRomanizedText(probe)
    ? { question: guide.question } : null;
}
