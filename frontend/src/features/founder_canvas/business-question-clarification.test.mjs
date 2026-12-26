import assert from "node:assert/strict";
import test from "node:test";
import { customerClarificationFor } from "./business-question-clarification.ts";
import { guideFounderQuestion } from "./business-question-model.ts";
import { founderQuestionIntake } from "./question-engine/intake.js";

const idea = "Rehearse paper labels for an imaginary repair service";
const group = "Fictional market visitors";
const guide = (question, buyer = "", context = idea) =>
  guideFounderQuestion({ question, idea: context, buyer }, founderQuestionIntake);

test("neutral customer issues clarify before a buyer or idea is picked and preserve exact wording", () => {
  for (const question of [
    "What should I do about my first customer?",
    "  Could you help me with a buyer?  ",
    "What about our first buyer?",
    "What should I do next about my first customer?",
    "Please help me with my first customer.",
    "What should I do about my very first customer?",
    "నా మొదటి కస్టమర్ విషయంలో ఏం చేయాలి?",
    "మొదటి కస్టమర్ విషయంలో సాయం కావాలి.",
    "మొదటి కొనేవాళ్ల గురించి ఏం చేయాలి?",
    "నా మొదటి కస్టమర్ గురించి ఇప్పుడు ఏం చేయాలి?",
    "మన మొదటి కస్టమర్ గురించి ఏం చేయాలి?",
    "मेरे पहले ग्राहक के बारे में क्या करूँ?",
    "मुझे ग्राहक के बारे में मदद चाहिए।",
    "पहले खरीदार के बारे में क्या करूँ?",
  ]) for (const [context, buyer] of [[idea, ""], [idea, group], ["", ""]]) {
    assert.deepEqual(customerClarificationFor(guide(question, buyer, context)), { question }, question);
  }
});

test("known acquisition, operating, price, mixed and unrelated guide results keep existing behavior", () => {
  for (const question of [
    "How can I find my first customer?",
    "How should I find my very first customer?",
    "మొదటి కస్టమర్ నాకు ఎలా దొరుకుతారు?",
    "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?",
    "पहला ग्राहक कैसे मिलेगा?",
    "How can I find my first customer for my lamp and bracket repairs?",
    "How can I test the idea without spending money?",
    "How should I handle my first order from taking the request to handover?",
    "What is the current local price of a maize basket?",
    "How can I find my first customer and get a loan?",
    "Will it rain tomorrow?",
  ]) assert.equal(customerClarificationFor(guide(question)), null, question);
});

test("not a general report, quote, cancellation, privacy, or safety grammar", () => {
  for (const question of [
    "Someone asked me: ‘What about my first buyer?’",
    "“Could you help me with a customer?”",
    "What about my first customer? I need a loan.",
    "What about my first customer? What is today's local price?",
    "What about my first customer? test@example.invalid",
    "My first customer has cancelled. How do I handle that?",
    "Need help with an existing customer.",
    "What should I do next about my very first customer who canceled the order?",
    "Please help me with my first customer's existing order.",
    "Someone asked me, “Please help me with my first customer.”",
    "Please help me with my first customer. What loan do I qualify for?",
    "మన మొదటి కస్టమర్ గురించి ఏం చేయాలి? sample@example.invalid",
    "మన మొదటి కస్టమర్ గురించి ఏం చేయాలి? మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?",
    "I don't need help with my first customer.",
    "If my buyer cancels, what about the order?",
    "मेरे पहले ग्राहक का ऑर्डर रद्द हो गया। अब क्या करूँ?",
    "నా మొదటి కస్టమర్ తన ఆర్డర్‌ను రద్దు చేశారు. ఇప్పుడు నేను ఏం చేయాలి?",
  ]) assert.equal(customerClarificationFor(guide(question)), null, question);
  const neutral = "What about my first customer?";
  for (const rejected of [
    null, { kind: "empty" }, { kind: "blocked", issue: "private" },
    { kind: "blocked", issue: "unsupported" },
    { kind: "cannotAnswerOffline", question: neutral, reason: "unrelated" },
    { kind: "cannotAnswerOffline", question: neutral, reason: "unavailable" },
    { kind: "cannotAnswerOffline", question: neutral, reason: "evidence" },
    { kind: "cannotAnswerOffline", question: neutral, reason: "mixed" },
    { kind: "localPriceUnavailable", question: neutral, next: "writtenQuoteTerms" },
  ]) assert.equal(customerClarificationFor(rejected), null);
});
