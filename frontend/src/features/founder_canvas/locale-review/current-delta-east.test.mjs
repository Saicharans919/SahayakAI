import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import { currentDeltaEast as draft } from "./current-delta-east.mjs";

const base = "frontend/src/features/founder_canvas/";
const origin = "709e9b82f0bf94d13a692e7cbc2e90b7611f7347";
const final = "158666a5a10984b1897f7a8ef590e8a39c4da551";
const changes = {
  question: {
    file: "business-question-copy.ts", binding: "businessQuestionCopy",
    before: "6ef5966fed6c41f5518a76f1d7388d3b526aa517", since: "0ce896aff62d45b9e93f75e393b15961044b07a6",
    keys: ["trialOperating"], count: 24,
  },
  firstCustomer: {
    file: "customer-copy.ts", binding: "firstCustomerCopy",
    before: "f4b1af81771639edd7975f7773c6df681d470f95", since: "25210330c947730a3ab166e8d419d320b1470eac",
    keys: ["decisionPrompt", "changeOneThing", "notSure", "pause", "notSureNext", "pauseNext"], count: 24,
  },
  writtenQuote: {
    file: "written-quote-copy.ts", binding: "writtenQuoteCopy",
    before: "d411739851ca7f70eda5a7c8341ded6d640b44ad", since: final,
    keys: ["pairStart", "pairNote", "pairA", "pairB", "pairNext", "pairCheck", "pairClear", "pairTie", "pairExpired"], count: 53,
  },
};
const views = ["business-question.tsx", "customer.tsx", "plan-review.tsx", "written-quote.tsx"];
const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const blankConfig = path.join(git, "copy-review-no-global-config");
if (realpathSync(git) !== git || realpathSync(objects) !== objects ||
    existsSync(path.join(git, "commondir")) || existsSync(path.join(objects, "info", "alternates")) ||
    existsSync(blankConfig)) throw new Error("Expected this project's Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: blankConfig,
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function read(revision, file) {
  assert.ok((revision === final && views.includes(file)) || Object.values(changes).some(item =>
    item.file === file && [origin, final, item.before, item.since].includes(revision)), "Unknown pin/path");
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + base + file],
    { cwd: repo, env, encoding: "utf8", maxBuffer: 160_000 });
}
function dictionary(revision, item) {
  const body = read(revision, item.file).trimEnd();
  const prefix = "export const " + item.binding + " = ";
  assert.ok(body.startsWith(prefix) && body.endsWith(" as const;"));
  return runInNewContext("(" + body.slice(prefix.length, -" as const;".length) + ")", {}, { timeout: 1000 });
}

const keys = value => Object.keys(value).sort();
const active = ["en", "hi", "te"];
const scripts = {
  as: /\p{Script=Bengali}/u, bn: /\p{Script=Bengali}/u, gu: /\p{Script=Gujarati}/u,
  or: /\p{Script=Oriya}/u, pa: /\p{Script=Gurmukhi}/u,
};
const asciiLetters = { pairA: ["A"], pairB: ["B"], pairNext: ["B"] };
const placeholders = /[{}]|\uFFFD|\?\?\?|%[ds]|\b(?:TODO|placeholder|TBD)\b/iu;
const amounts = /[\p{Nd}₹]/u;

test("the active 0ce896a, 2521033 and 158666a copy changes are exactly 1 + 6 + 9 new keys", () => {
  let count = 0;
  for (const [surface, change] of Object.entries(changes)) {
    const [old, before, added, current] =
      [origin, change.before, change.since, final].map(revision => dictionary(revision, change));
    const newKeys = [...change.keys].sort();
    for (const table of [old, before, added, current]) assert.deepEqual(keys(table), active);
    for (const locale of active) {
      assert.deepEqual(keys(before[locale]), keys(old[locale]), surface + "/" + locale);
      assert.deepEqual(keys(added[locale]).filter(key => !Object.hasOwn(before[locale], key)), newKeys);
      assert.deepEqual(keys(current[locale]).filter(key => !Object.hasOwn(old[locale], key)), newKeys);
      assert.equal(keys(current[locale]).length, change.count);
      for (const key of keys(old[locale])) assert.equal(current[locale][key], old[locale][key], key);
      for (const key of newKeys) {
        assert.equal(current[locale][key], added[locale][key], key);
        assert.doesNotMatch(current[locale][key], placeholders, key);
      }
    }
    count += newKeys.length;
  }
  assert.equal(count, 16);
});

test("five exact, frozen locale dictionaries cover 80 new strings with no cross-language fallback or placeholder", () => {
  assert.ok(Object.isFrozen(draft));
  assert.deepEqual(keys(draft), keys(scripts));
  assert.equal(draft.en, undefined);
  assert.equal(draft.hi, undefined);
  assert.equal(draft.te, undefined);
  let count = 0;
  for (const [locale, source] of Object.entries(draft)) {
    assert.ok(Object.isFrozen(source));
    assert.deepEqual(keys(source), keys(changes), locale);
    for (const [surface, table] of Object.entries(source)) {
      assert.ok(Object.isFrozen(table));
      assert.deepEqual(keys(table), [...changes[surface].keys].sort(), locale + "/" + surface);
      const original = dictionary(final, changes[surface]);
      for (const [key, text] of Object.entries(table)) {
        const name = locale + "/" + surface + "/" + key;
        assert.ok(typeof text === "string" && text.trim() === text && scripts[locale].test(text), name);
        assert.doesNotMatch(text, placeholders, name);
        assert.doesNotMatch(text, amounts, name);
        const letters = [...text].filter(char => /\p{Letter}/u.test(char) && !scripts[locale].test(char));
        assert.deepEqual(letters, Object.hasOwn(asciiLetters, key) ? asciiLetters[key] : [], name);
        for (const lang of active) assert.notEqual(text, original[lang][key], name + "/" + lang);
        if (locale === "as") {
          assert.doesNotMatch(text, /\u09B0/u, name);
          assert.notEqual(text, draft.bn[surface][key], name);
        }
        if (locale === "bn") assert.doesNotMatch(text, /[\u09F0\u09F1]/u, name);
        count++;
      }
    }
  }
  assert.equal(count, 80);
});

test("the exact app bindings remain an optional rehearse/revise/pause choice and a fictional comparison", () => {
  const [question, customer, planReview, quote] = views.map(file => read(final, file));
  assert.match(question, /next === "operatingPlan" \? c\.trialOperating/u);
  assert.match(question, /next && !needsIdea && <button type="button"/u);
  assert.match(customer, /\{allowDecision \? <div[^>]+role="group" aria-labelledby=\{hook\("decision-prompt"\)\}/u);
  assert.match(customer, /onClick=\{beginEdit\}>\{c\.changeOneThing\}/u);
  assert.match(customer, /\["notSure", "pause"\][\s\S]+?aria-pressed=\{choice === option\}/u);
  assert.match(customer, /choice === "notSure" \? c\.notSureNext : c\.pauseNext/u);
  assert.match(planReview, /notSure: notSureNext, pause: pauseNext/u);
  for (const suffix of changes.writtenQuote.keys) assert.match(quote, new RegExp("\\bc\\." + suffix + "\\b", "u"));
  assert.match(quote, /paired && reason === "expired" \? c\.pairExpired/u);
  assert.match(quote, /result\.equal && <p>\{c\.pairTie\}/u);
  assert.doesNotMatch(question + customer + planReview + quote, /\bcurrentDeltaEast\b|\bcurrent-delta-east\b/u);
});

test("localized review anchors keep the two fictional totals and uncertainty separate from suppliers, observations and action", () => {
  // These are draft meaning checks, not native review or release gates.
  const semantics = {
    bn: ["চেষ্টাটা কীভাবে করবেন, ঠিক করুন", /আর কিছু করতে হবে না/u,
      /বানিয়ে লিখুন.+সরবরাহকারীর নাম.+যাচাই করা হয় না/u, /অনুশীলনের.+সমান/u, /বানানো.+মেয়াদ পেরিয়ে/u],
    as: ["চেষ্টাটো কেনেকৈ কৰিব ঠিক কৰক", /আৰু একো কৰিব নালাগে/u,
      /সাজি লিখক.+যোগান ধৰোঁতাৰ নাম.+নিশ্চিত কৰা নহয়/u, /অনুশীলনৰ.+সমান/u, /সাজি লোৱা.+তাৰিখ পাৰ/u],
    gu: ["અજમાયશ કેવી રીતે કરશો એની યોજના બનાવો", /બીજું કંઈ કરવાનું નથી/u,
      /બનાવીને લખો.+સપ્લાયરનું નામ.+ચકાસાતા નથી/u, /પ્રેક્ટિસની.+સરખી/u, /કલ્પિત.+તારીખ પસાર/u],
    or: ["ଚେଷ୍ଟାଟି କିପରି କରିବେ ଯୋଜନା କରନ୍ତୁ", /ଆଉ କିଛି କରିବା ଦରକାର ନାହିଁ/u,
      /କଳ୍ପନା କରି ଲେଖନ୍ତୁ.+ବିକ୍ରେତାଙ୍କ ନାଁ.+ଯାଞ୍ଚ ହୁଏନି/u, /ଅଭ୍ୟାସର.+ସମାନ/u, /କଳ୍ପିତ.+ତାରିଖ ପାର/u],
    pa: ["ਅਜ਼ਮਾਇਸ਼ ਕਿਵੇਂ ਕਰਨੀ ਹੈ, ਉਸ ਦੀ ਯੋਜਨਾ ਬਣਾਓ", /ਹੋਰ ਕੁਝ ਕਰਨ ਦੀ ਲੋੜ ਨਹੀਂ/u,
      /ਕਲਪਨਾ ਤੋਂ ਲਿਖੋ.+ਸਪਲਾਇਰ ਦਾ ਨਾਂ.+ਤਸਦੀਕ ਨਹੀਂ ਹੁੰਦੀ/u, /ਅਭਿਆਸ ਦੀਆਂ.+ਬਰਾਬਰ/u, /ਕਲਪਿਤ.+ਤਾਰੀਖ਼ ਲੰਘ/u],
  };
  for (const [locale, [cta, stop, scope, sameTotals, expired]] of Object.entries(semantics)) {
    const { question, firstCustomer, writtenQuote } = draft[locale];
    assert.ok(question.trialOperating.includes("«" + cta + "»"), locale);
    assert.notEqual(firstCustomer.notSure, firstCustomer.pause, locale);
    assert.notEqual(firstCustomer.notSureNext, firstCustomer.pauseNext, locale);
    assert.match(firstCustomer.pauseNext, stop, locale);
    assert.match(writtenQuote.pairNote, scope, locale);
    assert.match(writtenQuote.pairTie, sameTotals, locale);
    assert.match(writtenQuote.pairExpired, expired, locale);
  }
});
