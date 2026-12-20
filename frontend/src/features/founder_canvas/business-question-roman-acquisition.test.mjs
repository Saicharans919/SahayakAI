import assert from "node:assert/strict";
import test from "node:test";
import { isDirectRomanAcquisitionQuestion as direct } from "./business-question-roman-acquisition.ts";

test("plain Roman Telugu discovery uses independent subject, how/where and verb variants", () => {
  for (const question of [
    "Naa modati customer ela dorukutadu?",
    "Maa tholi buyer ekkada dorukutaaru?",
    "Na modhati buyer ni ekkada vetakaali?",
    "Mana toli buyer-nu elaa kanukkovaali",
    "  NAA  MODATI-CUSTOMER ela dorukutaadu?  ",
    "Modati konevaaru ekkadaa dorakutaaru?",
    "Naa tholi buyer ela vethakali?",
  ]) {
    assert.equal(direct(question), true, question);
  }
});

test("plain Roman Hindi discovery handles authored ways of asking where/how, not acquisition commands", () => {
  for (const question of [
    "Pehla grahak kaise milega?",
    "Mera pahla customer kahan milega?",
    "Apna pehla kharidar kaise dhoondhun?",
    "Hamare pehle graahak kahaan milenge?",
    "Mujhe pahle-khareedar kaise milega",
    "  MERE  PEHLE BUYER kahan dhundhun?  ",
    "Humare pahle grahak kaise khojun?",
  ]) {
    assert.equal(direct(question), true, question);
  }
});

test("bare Hindi mile could mean someone was already met, so it is not acquisition proof", () => {
  for (const question of [
    "Mere pehle buyer kahan mile?",
    "Hamare pehle graahak kaise mile?",
    "Pehle grahak kaise mile?",
    "Pahle buyer kahan mile",
    "Mujhe pahle-khareedar kaise mile",
  ]) assert.equal(direct(question), false, question);
  for (const question of [
    "Mere pehle buyer kahan milenge?",
    "Hamare pehle graahak kaise milega?",
    "Pehle grahak kaise milegi?",
    "Pahle buyer kahan dhoondhun",
  ]) assert.equal(direct(question), true, question);
});

test("brief replies, commands, incomplete and customer-about questions never make direct acquisition proof", () => {
  for (const question of [
    "", " ", "telusu", "tlusu", "kadu", "kadhu", "avunu", "avnu", "nahi", "nahin",
    "Pehla grahak dhoondo", "Modati customer vetuku", "Go get my first buyer",
    "pehla grahak", "Mere pehle customer ke baare mein kya karun?",
    "Naa modati customer gurinchi em cheyali?", "Naa customer ela dorukutadu?",
    "Pehla grahak milega?", "Naa first customer ela dorukutadu?", "Pehla grahak refund kaise karun?",
  ]) {
    assert.equal(direct(question), false, question);
  }
});

test("reported, cancelled, denied, hypothetical and multi-claim wording cannot be made into a new route", () => {
  for (const question of [
    "Naa modati customer order cancel chesadu. Ippudu em cheyali?",
    "Mere pehle grahak ne order cancel kar diya. Ab kya karun?",
    "Naa modati customer vaddu", "Mera pehla grahak nahi chahiye",
    "Nahi, Pehla grahak kaise milega?", "Kadhu modati buyer ela dorukutadu?",
    "Pehla grahak kaise nahi milega?", "Naa modati customer ela dorakadu?",
    "If I type Naa modati customer ela dorukutadu?", "Agar pehla grahak kaise milega?",
    "Kisi ne kaha: “Pehla grahak kaise milega?”",
    "Pehla grahak kaise milega unhone poocha", "Vallu Naa modati customer ela dorukutadu ani adigaru",
    "\"Pehla grahak kaise milega?\"", "'Naa modati customer ela dorukutadu?'",
    "Pehla grahak kaise milega? Which license do I need?",
    "Pehla grahak kaise milega aur loan kaise milega?",
    "Pehla grahak kaise milega? What are the local prices for a pack?",
    "Pehla grahak kaise milega? Sign in for me",
    "Naa modati customer ela dorukutadu?; Naa card details",
  ]) {
    assert.equal(direct(question), false, question);
  }
});

test("do not rewrite unsupported scripts, fake privacy markers, punctuation or control separators", () => {
  for (const question of [
    "How can I find my first customer?",
    "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?", "पहला ग्राहक कैसे मिलेगा?",
    "నా modati customer ela dorukutadu?", "मेरा pahla customer kaise milega?",
    "mudhal customer eppadi kidaippaar?", "Naa modati customer ela dorukutadu? fixture@example.invalid",
    "Pehla grahak kaise milega 0000 0000 0000", "Naa\tmodati customer ela dorukutadu?",
    "Pehla grahak kaise milega?\n", "Modati–buyer ela dorukutadu?", "Pehla grahak kaise milega??",
    "Naa modati customer ela dorukutadu?".padStart(301), undefined, null, {},
  ]) {
    assert.equal(direct(question), false, JSON.stringify(question));
  }
});
