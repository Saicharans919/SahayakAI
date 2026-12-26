import assert from "node:assert/strict";
import test from "node:test";

import { guardMixedAcquisition } from "./business-question-acquisition-guard.ts";
import { guideFounderQuestion } from "./business-question-model.ts";
import { founderQuestionIntake } from "./question-engine/intake.js";

const buyers = ["", "Practice visitors"];
const guide = (question, buyer = "", idea = "Sewing repairs at a weekend stall") =>
  guideFounderQuestion({ question, buyer, idea }, founderQuestionIntake);

const explicit = {
  cancelled: [
    "Naa first customer order cancel chesadu. Ippudu em cheyali?",
    "Mere first customer ne order cancel kar diya. Ab kya karun?",
    "Maa first buyer tana order cancel chesaru! Ippudu em cheyyali?",
    "Hamare first buyer ne apna order cancel kar diya hai। Ab kya karein?",
    "నా first customer తన order క్యాన్సిల్ చేశారు. ఇప్పుడు ఏం చేయాలి?",
    "मेरे first buyer ने अपना order cancel कर दिया। अब क्या करूँ?",
  ],
  denied: [
    "First customer కోసం కాదు. నా ఆర్డర్ రద్దు అయింది.",
    "First customer की बात नहीं है; मेरा ऑर्डर रद्द हो गया।",
    "First customer nahi chahiye; jo order tha cancel ho gaya.",
    "First customer nahi chahiye",
    "First customer نہیں चाहिए…",
    "First customer vaddu",
    "First buyer kosam kaadhu. Naa order cancel ayindi.",
    "First customer gurinchi kadhu; naa order cancel ayindi.",
    "First customer kosam kaadu; order gurinchi adugutunna.",
    "  FIRST BUYER nahin chahiye.  ",
  ],
  reported: [
    "Vallu ‘first customer’ ani annaru; nenu dani gurinchi adagaledu.",
    "Unhone ‘first customer’ kaha; maine uske baare mein nahi poocha.",
    "Kisi ne kaha: “First customer kaise milega?”",
    "Vallu “First customer ela dorukutaaru?” ani adigaru.",
    "Vallu 'first customer' ani adigaru.",
    "Unhone ‘First customer kaise milega?’ poocha.",
    "“First customer kaise milega?”",
  ],
};
for (const [type, examples] of Object.entries(explicit)) {
  test("the pure guard and live adapter veto admitted firstCustomer for explicit " + type, () => {
    for (const question of examples) for (const buyer of buyers) {
      const admitted = { kind: "practice", next: "firstCustomer", question, buyerMissing: !buyer };
      const expected = { kind: "cannotAnswerOffline", reason: "otherDecision", question };
      const after = guardMixedAcquisition(admitted);
      assert.deepEqual(after, expected, question);
      assert.strictEqual(guardMixedAcquisition(after), after, question);
      assert.deepEqual(guide(question, buyer), expected, question);
    }
  });
}

test("direct acquisition, quoted terms, local noun conjunctions and a fresh follow-up stay available", () => {
  for (const question of [
    "How can I find my first customer?",
    "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?",
    "पहला ग्राहक कैसे मिलेगा?",
    "First customer ela dorukutaaru?",
    "First buyer kaise milega?",
    "First customer kaise milega without discounts?",
    "How should I find my first customer for my lamp and bracket repairs?",
    "Please help me find a ‘first customer’ for my tea stall.",
    "Your app says ‘first customer’; how can I find one?",
    "Nahi, first customer kaise milega?",
    "Kadhu, first customer ela dorukutaaru?",
    "First customer ke liye idea nahi hai, kaise milega?",
    "First customer nahi chahiye tha, but now how can I find my first customer?",
    "Naa first customer order cancel chesadu. How do I find another first customer?",
    "How can I test the idea without spending money?",
  ]) for (const buyer of buyers) {
    const before = guide(question, buyer);
    assert.equal(before.kind, "practice", question);
    assert.equal(before.next, "firstCustomer", question);
    assert.strictEqual(guardMixedAcquisition(before), before, question);
  }
});

test("cancellation questions, conditionals, a negated occurrence and buyer absence are not validated reports", () => {
  for (const question of [
    "Mere first customer ne order cancel kar diya?",
    "Agar mere first customer ne order cancel kar diya, ab kya karun?",
    "Naa first customer order cancel cheyaledu. Ippudu em cheyali?",
    "First customer లేదు",
    "First customer nahi chahiye?",
    "First customer gurinchi kadhu.",
    "Kadhu; naa order cancel ayindi.",
    "Sorry, first customer kosam kaadu; order gurinchi adugutunna.",
    "First customer kosam kaadu; order gurinchi adugutunna?",
    "First customer gurinchi kadhu; where can I find my first customer?",
    "First customer kosam kaadu; order gurinchi adugutunna. How can I find my first customer?",
    "If first customer gurinchi kadhu; naa order cancel ayindi.",
    "She wrote ‘First customer gurinchi kadhu; naa order cancel ayindi.’",
    "“First customer kaise milega?” Please answer this for my own shop.",
    "Vallu ‘first customer’ ani annaru; first customer ela dorukutaaru?",
  ]) {
    const before = guide(question);
    assert.strictEqual(guardMixedAcquisition(before), before, question);
  }
});

test("short ambiguity cannot gain authority; the guard only preserves or vetoes a suggestion", () => {
  for (const question of ["tlusu", "telusu", "kadu", "kadhu", "avunu", "nahi"]) {
    const before = guide(question);
    assert.equal(before.kind, "cannotAnswerOffline", question);
    assert.strictEqual(guardMixedAcquisition(before), before, question);
  }
  for (const question of ["Naa modati customer ela dorukutaaru?", "Mera pehla grahak kaise milega?"]) {
    const unadmitted = { kind: "cannotAnswerOffline", reason: "unrecognized", question };
    assert.strictEqual(guardMixedAcquisition(unadmitted), unadmitted, question);
    const suggestion = guide(question);
    assert.deepEqual(suggestion, { kind: "practice", question, next: "firstCustomer", buyerMissing: true });
    assert.strictEqual(guardMixedAcquisition(suggestion), suggestion, question);
  }
});

test("private, mixed, rates, funding, permit evidence, missing context and other practice are untouched", () => {
  const untouched = [
    ["First customer kaise milega? Sample email test@example.invalid", "blocked", "private"],
    ["First customer nahi chahiye, how do I apply for a loan?", "cannotAnswerOffline", "mixed"],
    ["First customer కోసం కాదు. What is the current local price?", "cannotAnswerOffline", "mixed"],
    ["What is the current local price for maize?", "localPriceUnavailable", "writtenQuoteTerms"],
    ["How do I apply for a loan?", "cannotAnswerOffline", "evidence"],
    ["Do I need a business permit?", "cannotAnswerOffline", "evidence"],
    ["How should I handle my first order from taking the request to handover?", "practice", "operatingPlan"],
  ];
  for (const [question, kind, detail] of untouched) {
    const before = guide(question);
    assert.equal(before.kind, kind, question);
    assert.equal(before.issue ?? before.reason ?? before.next, detail, question);
    assert.strictEqual(guardMixedAcquisition(before), before, question);
  }
  const before = guide(explicit.cancelled[0], "", "");
  assert.deepEqual(before, { kind: "addIdea", question: explicit.cancelled[0] });
  assert.strictEqual(guardMixedAcquisition(before), before);
});
