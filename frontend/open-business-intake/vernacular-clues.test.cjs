"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const filename = path.join(__dirname, "vernacular-clues.js");
const source = fs.readFileSync(filename, "utf8");
const mod = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(mod);
const { inspect } = mod.exports;

// Only a trusted intake-owned predicate should be passed in production.
// This fixture is the legacy evidence row's tested vocabulary, not an
// independently authored financing classifier or a route merge.
const funding = /\b(?:loans?|borrow(?:ing)?|subsid(?:y|ies)|government grants?|funding (?:options|eligibility)|get funding|credit eligibility|lenders?)\b|(?:कर्ज़?|ऋण|लोन|सब्सिडी|రుణం|లోన్|అప్పు|సబ్సిడీ)/iu;
const legacy = (text) => funding.test(text);
const flags = (firstCustomer = false, rateEvidence = false, suppressFunding = false) =>
  ({ firstCustomer, rateEvidence, suppressFunding });

test("addresses the audit's first-sale and everyday first-buyer cases without an industry list", () => {
  for (const text of [
    "మొదటి అమ్మకం ఎలా చేయాలి?", "पहली बिक्री कैसे करूँ?", "How can I make my first sale?",
    "మొదట కొనే వాళ్లు ఎక్కడ దొరుకుతారు?", "पहले खरीदार कहाँ मिलेंगे?",
    "Where do I find people who would pay for a repair?",
    "మొదటి కస్టమర్‌ను ఎలా వెతకాలి?", "पहला ग्राहक कैसे ढूँढूँ?", "How can I find my first customer?",
    // Held out wording: a typo or synonym isn't generally interpreted.
    "తొలి అమ్మకం ఎలా మొదలుపెట్టాలి?", "पहला खरीदार कहाँ खोजूँ?", "Where can we look for potential buyers?",
    "How should I land a first paid job?",
  ]) assert.deepEqual(inspect(text, legacy), flags(true), text);
});

test("everyday real-rate questions add an evidence clue only and never infer an area or number", () => {
  for (const text of [
    "ఈ రోజు ఇక్కడ పెట్టెలు ఎంతకు దొరుకుతున్నాయి?",
    "आज यहाँ डिब्बे कितने के मिल रहे हैं?",
    "How much are these boxes going for around here?",
    "ఇక్కడ గ్లాసులు ఎంతకి దొరుకుతున్నాయి?",
    "अभी आस-पास डिब्बे किस भाव पर मिल रहे हैं?",
    "What are replacement hinges selling for nearby right now?",
    "What’s a box going for here?",
    "How much do stands cost today in our town?",
    "How much are small packs going for today?",
  ]) {
    const found = inspect(text, legacy);
    assert.deepEqual(found, flags(false, true), text);
    assert.deepEqual(Object.keys(found), ["firstCustomer", "rateEvidence", "suppressFunding"]);
    assert.doesNotMatch(JSON.stringify(found), /price|location|amount|locality/iu);
  }
});

test("a current supplier/delivery-area rate remains an evidence co-intent in a pricing plan", () => {
  const mixed = [
    "ఎంతకు అమ్మాలి, ఈ రోజు పెట్టెలు ఎన్ని రూపాయలకు దొరుకుతున్నాయి?",
    "कीमत तय कैसे करूँ, और आज यहाँ डिब्बे कितने के मिल रहे हैं?",
    "What should I charge, and how much are boxes going for around here?",
  ];
  for (const question of mixed) {
    const clue = inspect(question, legacy);
    assert.deepEqual(clue, flags(false, true), question);
    // The future adapter ORs the evidence row instead of replacing planning.
    const originalPlans = ["pricing_plan"];
    const intents = [...(clue.rateEvidence ? ["rate_evidence"] : []), ...originalPlans];
    assert.deepEqual(intents, ["rate_evidence", "pricing_plan"]);
  }
  assert.deepEqual(inspect("Where do I find people who would pay for a repair? How much are the parts going for nearby?"),
    flags(true, true));
});

test("advice, plans and unrelated/ambiguous text abstain instead of becoming a current rate or buyer", () => {
  for (const question of [
    "What should I charge for delivering boxes here?", "How much will I need to start this?",
    "How much are we planning to charge in our market?", "How much are boxes going for?",
    "If boxes are selling for around here, what would I do?",
    "Don't tell me how much boxes are going for around here.",
    "The note reads “How much are boxes going for around here?”",
    "How should I handle a request from booking to handover?",
    "What should I do if a buyer cancels the job?",
    "What should I look at if the paper looks like a different colour in the evening?",
    "ఈ పని మొదలుపెట్టడానికి ఎంత ఖర్చు అవుతుంది?", "పెట్టెల్ని ఎంతకు అమ్మాలి?",
    "మొదటి అమ్మకం రద్దు అయితే ఏం చేయాలి?", "ఈ పని కోసం ఆఫీసు ఏది?",
    "कितने रुपये रखूँ?", "यहाँ काम शुरू करने में कितना खर्च आएगा?",
    "पहली बिक्री रद्द हो जाए तो क्या करूँ?", "एक ग्राहक ने पिछले साल क्या दिया था?",
    "अगर यहाँ डिब्बे कितने के मिल रहे हैं जानना हो तो सोचिए",
    "Stop and clear what I entered.",
  ]) assert.deepEqual(inspect(question, legacy), flags(), question);
});

test("only checked whole borrowing opt-outs drop the legacy funding cue in supported neighbouring clauses", () => {
  for (const question of [
    "అప్పు వద్దు. మొదటి కస్టమర్‌ను ఎలా వెతకాలి?",
    "लोन नहीं चाहिए। पहला ग्राहक कैसे ढूँढूँ?",
    "I don't want a loan. How can I find my first customer?",
    "We don’t need a loan; where can we meet people who might pay for a tune-up?",
    "రుణం అవసరం లేదు, తొలి అమ్మకం ఎలా చేయాలి?",
    "हमें कर्ज़ नहीं लेना है, पहले खरीदार कहाँ मिलेंगे?",
  ]) {
    assert.equal(legacy(question), true, question);
    assert.deepEqual(inspect(question, legacy), flags(true, false, true), question);
    assert.deepEqual(inspect(question), flags(true), question);
  }
  assert.deepEqual(inspect("No borrowing.", legacy), flags(false, false, true));
  assert.deepEqual(inspect("I don't plan to borrow. How much are hinges going for nearby?", legacy), flags(false, true, true));
  assert.deepEqual(inspect("I don't want a loan. How can I find my first customer?", () => {
    throw new Error("legacy unavailable");
  }), flags(true));
});

test("affirmative, quoted, conditional, revised and opaque financial references keep legacy funding", () => {
  for (const question of [
    "Do I need a loan? How can I find my first customer?",
    "I don't want a loan? How can I find my first customer?",
    "I don't want a loan yet. How can I find my first customer?",
    "I don't want a loan. But can I get funding?",
    "I don't want a loan. What about a government grant?",
    "I don't want a loan. Can I get one?",
    "I don't want a loan. How can I find my first customer and get one?",
    "I don't want a loan. How can I find my first customer and apply to one of these schemes?",
    "I don't want a loan. What should I do now?",
    "They say “No borrowing.” How can I find my first customer?",
    "Loan or not, how do we land our first paid order?",
    "I don't want a loan. What is the interest rate for another loan?",
    "I don't need a loan. What is the current regulation and subsidy?",
    "मुझे लोन नहीं चाहिए? पहला ग्राहक कैसे ढूँढूँ?",
    "मुझे लोन नहीं चाहिए। लेकिन क्या सरकारी सब्सिडी मिलेगी?",
    "कर्ज़ नहीं चाहिए। पहला ग्राहक कैसे ढूँढूँ, अगर वो मिल सके?",
    "అప్పు వద్దు. కానీ దుకాణం కోసం రుణం ఎలా తీసుకోవాలి?",
    "అప్పు వద్దు. అది తీసుకోవచ్చా?",
    "అప్పు వద్దు. మరి సబ్సిడీ ఎలా పొందాలి?",
  ]) {
    assert.equal(legacy(question), true, question);
    assert.equal(inspect(question, legacy).suppressFunding, false, question);
  }
});

test("the module offers no policy, regulated, privacy, safety or text rewrite control", () => {
  const question = "I don't need a loan. How can I find my first customer? Does this need a permit?";
  const clue = inspect(question, legacy);
  assert.equal(clue.suppressFunding, false); // Independent unmatched clause is not safe to relabel.
  assert.equal(clue.firstCustomer, true);
  const applyAfterGates = (priorStatus, intents, match) => {
    if (priorStatus !== "accepted") return intents;
    return [...new Set([
      ...intents.filter((value) => value !== "funding_evidence" || !match.suppressFunding),
      ...(match.rateEvidence ? ["rate_evidence"] : []), ...(match.firstCustomer ? ["first_customer"] : []),
    ])];
  };
  const suppressed = inspect("No loan. How can I find my first customer?", legacy);
  assert.deepEqual(applyAfterGates("accepted", ["policy_evidence", "regulated_evidence", "funding_evidence"], suppressed),
    ["policy_evidence", "regulated_evidence", "first_customer"]);
  for (const gate of ["privacy", "safety", "input_format"]) {
    assert.deepEqual(applyAfterGates(gate, [gate], suppressed), [gate]);
  }
});

test("bounded primitive input, frozen flags and classic browser entry require no live capability", () => {
  for (const value of [null, {}, [], 123, " ".repeat(601), "How can I make my first sale?\u0000", ""]) {
    assert.deepEqual(inspect(value, () => { throw new Error("never call"); }), flags());
  }
  assert.ok(Object.isFrozen(mod.exports) && Object.isFrozen(inspect("I don’t need a loan.", legacy)));
  assert.deepEqual(Object.keys(mod.exports), ["inspect"]);
  const forbidden = () => { throw new Error("unexpected live capability"); };
  const sandbox = {};
  for (const key of ["document", "navigator", "localStorage", "sessionStorage", "XMLHttpRequest", "fetch"]) {
    Object.defineProperty(sandbox, key, { get: forbidden });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename });
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessVernacularClues"]);
  assert.equal(JSON.stringify(sandbox.OpenBusinessVernacularClues.inspect("आज यहाँ डिब्बे कितने के मिल रहे हैं?")),
    JSON.stringify(flags(false, true)));
});
