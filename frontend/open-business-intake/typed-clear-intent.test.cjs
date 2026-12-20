"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const filename = path.join(__dirname, "typed-clear-intent.js");
const source = fs.readFileSync(filename, "utf8");
const mod = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(mod);
const api = mod.exports;

test("explicit audited Telugu, Hindi and English requests only ask for confirmation", () => {
  for (const phrase of [
    "ఆపేయండి. నేను రాసింది తీసేయండి.",
    "रुकिए। मैंने जो लिखा है उसे मिटा दीजिए।",
    "Stop and clear what I entered.",
  ]) assert.equal(api.detect(phrase), "request_confirmation", phrase);
});

test("a few exact current-practice forms allow optional terminal punctuation, casing and outer spaces", () => {
  for (const phrase of [
    "   PLEASE CLEAR THIS PRACTICE!  ",
    "stop and clear this practice",
    "Clear what I entered",
    "यह अभ्यास मिटा दीजिए",
    "अभ्यास रोकिए और लिखा हुआ मिटा दीजिए।",
    "इस अभ्यास में जो लिखा है उसे मिटा दीजिए।",
    "నేను రాసింది తీసేయండి.",
    "ఈ సాధన ఆపి నేను రాసింది తీసేయండి",
    "ఈ సాధనలో రాసింది తుడిచేయండి.",
  ]) assert.equal(api.detect(phrase), "request_confirmation", phrase);
});

test("ordinary customer cancellation is not a reset in any of the three languages", () => {
  for (const phrase of [
    "కొనే వాళ్లు ఆర్డర్ రద్దు చేస్తే తర్వాత ఏం చూడాలి?",
    "अगर खरीदार काम रद्द कर दे, उसके बाद मैं क्या करूँ?",
    "What should I do if a buyer cancels the job?",
    "Cancel the customer's order.",
    "రేపటి ఆర్డర్ ఆపేయండి.",
    "पुराना ऑर्डर रद्द कर दीजिए।",
  ]) assert.equal(api.detect(phrase), "unrecognized", phrase);
});

test("quoted, negated, hypothetical, mixed and interrogative turns abstain", () => {
  for (const phrase of [
    '"Stop and clear what I entered."',
    "“रुकिए। मैंने जो लिखा है उसे मिटा दीजिए।”",
    "‘ఆపేయండి. నేను రాసింది తీసేయండి.’",
    "I was told to stop and clear what I entered.",
    "If I say stop and clear what I entered, what happens?",
    "Don't stop and clear what I entered.",
    "Do not clear this practice.",
    "यह अभ्यास मत मिटाइए।",
    "నేను రాసింది తీసేయకండి.",
    "अगर मैं कहूँ कि यह अभ्यास मिटा दीजिए तो क्या होगा?",
    "ఈ సాధనను ఖాళీ చేయండి అని అంటే ఏమవుతుంది?",
    "Stop and clear this practice?",
    "Stop and clear what I entered. How much are the boxes?",
    "यह अभ्यास मिटा दीजिए। पहले खरीदार कहाँ मिलेंगे?",
    "ఆపేయండి. నేను రాసింది తీసేయండి. పెట్టెల ధర ఎంత?",
    "Clear this practice; what are today’s prices?",
    "Which box should I buy? Clear this practice.",
    "Please clear this practice and load a new example.",
  ]) assert.equal(api.detect(phrase), "unrecognized", phrase);
});

test("no loose substrings, historical records, account actions, typed approval or arbitrary data", () => {
  const untouched = () => { throw new Error("non-string input must not be inspected"); };
  for (const value of [
    "Stop.", "Cancel.", "Reset", "Clear", "Yes", "Confirm", "Clear records on the account",
    "Clear all my saved practice", "  clear this   practice ", "Clear this\npractice.",
    "Clear this practice..", "Clear this practice.\n", "Clear this practice \u202e", "Ｓｔｏｐ and clear what I entered.",
    "\u00a0Clear this practice.", "\tClear this practice.",
    " ".repeat(100) + "Clear this practice.", "", "   ", null, undefined, 42, [],
    { get text() { return untouched(); }, toString: untouched },
  ]) assert.equal(api.detect(value), "unrecognized");
});

test("classic browser and CommonJS expose only an inert detector, never clearing or echoing text", () => {
  assert.ok(Object.isFrozen(api));
  assert.deepEqual(Object.keys(api), ["detect"]);
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB",
    "XMLHttpRequest", "confirm", "setTimeout"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("detector touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename });
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessTypedClearIntent"]);
  const browser = sandbox.OpenBusinessTypedClearIntent;
  assert.deepEqual(Object.keys(browser), ["detect"]);
  for (const phrase of ["Stop and clear what I entered.", "रुकिए। मैंने जो लिखा है उसे मिटा दीजिए।",
    "ఆపేయండి. నేను రాసింది తీసేయండి.", "unrelated fictional question", null]) {
    assert.equal(browser.detect(phrase), api.detect(phrase));
    assert.ok(["request_confirmation", "unrecognized"].includes(browser.detect(phrase)));
  }
});
