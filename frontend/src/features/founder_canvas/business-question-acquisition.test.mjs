import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import ts from "typescript";

import { guideFounderQuestion } from "./business-question-model.ts";
import { authoredText } from "./model.ts";
import { founderQuestionIntake, isDirectFirstOrderQuestion } from "./question-engine/intake.js";

const revision = "44078babeda89e324b65659e60dfcab30a1085dc";
const scope = "frontend/src/features/founder_canvas/";
const repo = realpathSync(fileURLToPath(new URL("../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const blankConfig = path.join(git, "copy-review-no-global-config");
if (realpathSync(git) !== git || realpathSync(objects) !== objects ||
    existsSync(path.join(git, "commondir")) || existsSync(path.join(objects, "info", "alternates")) ||
    existsSync(blankConfig)) throw new Error("Expected the local project Git store");
const baselineSource = execFileSync("git", ["--no-pager", "--git-dir=" + git,
  "cat-file", "blob", revision + ":" + scope + "business-question-model.ts"], {
  cwd: repo, encoding: "utf8", maxBuffer: 40_000,
  env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: blankConfig, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1",
    GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" },
});
const { outputText } = ts.transpileModule(baselineSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});
const baselineModule = { exports: {} };
const dependencies = Object.freeze({
  "./model.ts": { authoredText },
  "./question-engine/intake.js": { isDirectFirstOrderQuestion },
});
compileFunction(outputText, ["module", "exports", "require"])(baselineModule, baselineModule.exports, name => {
  assert.ok(Object.hasOwn(dependencies, name), "Unexpected baseline dependency");
  return dependencies[name];
});
const baseline = baselineModule.exports.guideFounderQuestion;
const idea = "Restore a make-believe paper clasp";
const group = "Imagined local readers";
const old = (question, buyer, context = idea) => baseline({ question, idea: context, buyer }, founderQuestionIntake);
const current = (question, buyer, context = idea) =>
  guideFounderQuestion({ question, idea: context, buyer }, founderQuestionIntake);
const noAction = question => ({ kind: "cannotAnswerOffline", question, reason: "unrecognized" });

test("the adapter matches 44078ba apart from the exact guard, direct Roman fallback, and reply veto", () => {
  const currentSource = readFileSync(new URL("./business-question-model.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const romanImport = 'import { isDirectRomanAcquisitionQuestion } from "./business-question-roman-acquisition.ts";\n';
  const romanFallback = [
    '  if (clue.intent === "open_question" && clue.status === "clarify" && clue.matchedIntents.length === 0) {',
    "    // The old engine's explicit unrelated result only fires when no idea is",
    "    // supplied. Keep that check ahead of the narrow typed practice suggestion.",
    "    const unscoped = idea.value ? runIntake(engine, { question }) : clue;",
    '    if (unscoped?.status === "clarify" && unscoped.intent === "scope") return cannot("unrelated");',
    '    if (clue.nextStep === "clarify_the_decision_without_guessing" &&',
    '        unscoped?.status === "clarify" && unscoped.intent === "open_question" &&',
    "        unscoped.nextStep === clue.nextStep && unscoped.matchedIntents.length === 0 &&",
    "        isDirectRomanAcquisitionQuestion(question)) {",
    '      if (!idea.value) return { kind: "addIdea", question };',
    '      return guardMixedAcquisition({ kind: "practice", question, next: "firstCustomer", buyerMissing: !buyer.value });',
    "    }",
    '    return cannot("unrecognized");',
    "  }",
  ].join("\n") + "\n";
  const originalFallback = [
    '  if (clue.intent === "open_question" && clue.status === "clarify" && clue.matchedIntents.length === 0) {',
    "    // The old engine's explicit unrelated result only fires when no idea is",
    "    // supplied. A question-only probe can retain that established check; it",
    "    // must never authorize an action or guess at an unknown topic.",
    "    const unscoped = idea.value ? runIntake(engine, { question }) : null;",
    '    return cannot(unscoped?.status === "clarify" && unscoped.intent === "scope" ? "unrelated" : "unrecognized");',
    "  }",
  ].join("\n") + "\n";
  const mixedImport = 'import { guardMixedAcquisition } from "./business-question-acquisition-guard.ts";\n';
  const replyImport = 'import { isNonRequestFounderReply } from "./business-question-reply-veto.ts";\n';
  const replyVeto = '  if (only && isNonRequestFounderReply(question, clue.intent)) return cannot("otherDecision");\n';
  const mixedGate = '  if (clue.intent === "multiple_intents" || clue.matchedIntents.length > 1) return cannot("mixed");\n';
  const evidenceGate = '  if (clue.status === "evidence_needed") {\n';
  assert.equal(currentSource.split(replyImport).length, 2);
  assert.equal(currentSource.split(replyVeto).length, 2);
  assert.ok(currentSource.includes(mixedImport + replyImport + romanImport));
  assert.ok(currentSource.includes(mixedGate + replyVeto + evidenceGate));
  const withoutReplyVeto = currentSource.replace(replyImport, "").replace(replyVeto, "");
  assert.equal(withoutReplyVeto.split(romanImport).length, 2);
  assert.equal(withoutReplyVeto.split(romanFallback).length, 2);
  const withoutRomanAddition = withoutReplyVeto.replace(romanImport, "").replace(romanFallback, originalFallback);
  const mixedReturn =
    '  const admitted: QuestionGuide = { kind: "practice", question, next: buyerQuestion ? "firstCustomer" : "assumptionEstimate", buyerMissing };\n' +
    '  return clue.intent === "first_customer" ? guardMixedAcquisition(admitted) : admitted;\n';
  const originalReturn = '  return { kind: "practice", question, next: buyerQuestion ? "firstCustomer" : "assumptionEstimate", buyerMissing };\n';
  assert.equal(withoutRomanAddition.split(mixedImport).length, 2);
  assert.equal(withoutRomanAddition.split(mixedReturn).length, 2);
  const withoutMixedGuard = withoutRomanAddition.replace(mixedImport, "").replace(mixedReturn, originalReturn);
  const withHelperRemoved = withoutMixedGuard.replace(/^\/\/ Narrow exception for a reported cancellation[\s\S]+?(?=^\/\/ This adapter consumes)/m, "");
  assert.notEqual(withHelperRemoved, withoutMixedGuard);
  const guard = '  if (clue.intent === "first_customer" && reportsCancelledFirstOrder(question)) return cannot("unrecognized");\n';
  assert.equal(withHelperRemoved.split(guard).length, 2);
  assert.equal(withHelperRemoved.replace(guard, ""), baselineSource.replace(/\r\n/g, "\n"));
});

test("the three complete non-request replies no longer inherit the historical action or evidence bucket", () => {
  const budget = "avunu, but budget ledu";
  const funding = "nahi, abhi loan nahi chahiye";
  const order = "How do I find my first customer? Kadhu, I mean the customer who already ordered.";
  assert.equal(old(budget, group).next, "assumptionEstimate");
  assert.equal(old(funding, group).reason, "evidence");
  assert.equal(old(order, group).next, "firstCustomer");
  for (const question of [budget, funding, order]) {
    assert.deepEqual(current(question, group), { kind: "cannotAnswerOffline", reason: "otherDecision", question });
  }
});


test("explicit first-customer cancellations fall back with exact text in English, Telugu and Hindi", () => {
  for (const question of [
    "My first customer has cancelled. How do I handle that?",
    "నా మొదటి కస్టమర్ తన ఆర్డర్‌ను రద్దు చేశారు. ఇప్పుడు నేను ఏం చేయాలి?",
    "My first customer canceled their order. What should I do next?",
    "My first customer called off their order. What should I do now?",
    "Our first buyer has called off their first order. What can we do next?",
    "पहला ग्राहक ऑर्डर रद्द कर चुका है। अब आगे क्या करूँ?",
    "मेरा पहला ग्राहक अपना ऑर्डर कैंसिल कर चुका है। अब मैं आगे क्या करूँ?",
    "నా మొదటి కస్టమర్ ఆర్డర్ రద్దు చేశారు. ఇప్పుడు ఏం చేయాలి?",
    "पहला ग्राहक ऑर्डर रद्द कर चुका है। अब क्या करूँ?",
    "  My first customer’s order was canceled. What should I do now?  ",
    "Our first buyer cancelled their order.",
    "మా మొదటి కస్టమర్ తన ఆర్డర్‌ను క్యాన్సిల్ చేశారు. ఇప్పుడు ఏమి చేయాలి?",
    "मेरा पहला ग्राहक अपना ऑर्डर रद्द कर चुका है। अब मैं क्या करूँ?",
  ]) {
    for (const buyer of ["", group]) {
      assert.equal(old(question, buyer).next, "firstCustomer", question);
      assert.deepEqual(current(question, buyer), noAction(question), question);
    }
    assert.equal(old(question, "", "").kind, "addIdea", question);
    assert.deepEqual(current(question, "", ""), noAction(question), question);
  }
});

test("the original legitimate questions and long service descriptions keep the full baseline result", () => {
  for (const question of [
    "How can I find my first customer?",
    "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?",
    "पहला ग्राहक कैसे मिलेगा?",
    "How can I land my first buyer for these woven trays?",
    "How do I land my first paid order?",
    "నా తొలి అమ్మకం ఎలా చేయాలి?",
    "पहला खरीदार कहाँ ढूँढूँ?",
    "पहली बिक्री कैसे करूँ?",
    "మొదటి కస్టమర్‌ని ఎలా వెతకాలి?",
    "మొదటి కస్టమర్ నాకు ఎలా దొరుకుతారు?",
    "మా కూలర్ మరమ్మతు పనికి మొదటి కస్టమర్ ఎలా దొరుకుతారు?",
    "मेरा पहला ग्राहक कैसे ढूँढ़ूँ?",
    "पहला ग्राहक कैसे मिल सकता है?",
    "मेरी सिलाई स्टैंड की मरम्मत के काम का पहला ग्राहक कैसे मिलेगा?",
    "How should I find my first customer for my lamp and bracket repairs?",
    "How can I find my first customer for a shop that sells invoicing templates?",
    "How can I find my first customer for invoice design and billing templates?",
    "How can I find my first customer for a refund processing service?",
    "How can I find my first customer for my lamp and bracket repairs that people can do with leftover parts?",
    "How can I test the idea without spending money?",
  ]) {
    for (const buyer of ["", group]) {
      const expected = old(question, buyer);
      assert.equal(expected.next, "firstCustomer", question);
      assert.deepEqual(current(question, buyer), expected);
    }
    assert.deepEqual(current(question, "", ""), old(question, "", ""), question);
  }
});

test("the narrow guard leaves separate acquisition, evidence, operating, safety and unresolved legacy cases untouched", () => {
  for (const question of [
    "My first customer has cancelled. How can I find a new buyer?",
    "My first customer called off their order. How can I find a new buyer?",
    "My first customer called off their order. What loan do I qualify for?",
    "My first customer canceled their order. What are the current local prices?",
    "My first customer called off a meeting. What should I do now?",
    "My first customer did not call off their order. What should I do next?",
    "My first customer might call off their order. What should I do next?",
    "My first customer called off. What should I do now?",
    "My first customer called off their order. What should I do next? Another question.",
    "నా మొదటి కస్టమర్ తన ఆర్డర్‌ను రద్దు చేయలేదు. ఇప్పుడు నేను ఏం చేయాలి?",
    "मेरा पहला ग्राहक ऑर्डर कैंसिल नहीं कर चुका है। अब मैं आगे क्या करूँ?",
    "My first customer has not cancelled. How do I handle that?",
    "If my first customer cancels, how do I handle that?",
    "Someone wrote, ‘My first customer has cancelled. How do I handle that?’",
    "Someone asked me “How can I get my first customer?”",
    "How can I reach my first customer for their full refund?",
    "How can I find my first customer for the unpaid invoice?",
    "My first customer has cancelled. How do I apply for a loan?",
    "My first customer has cancelled. What are the current local prices?",
    "My first customer has cancelled. How do I handle that? sample@example.invalid",
    "No loans. How can I find my first customer?",
    "How can I find my first customer and what loan do I qualify for?",
    "మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?",
    "How should I handle my first order from taking the request to handover?",
  ]) for (const buyer of ["", group]) assert.deepEqual(current(question, buyer), old(question, buyer), question);
});
