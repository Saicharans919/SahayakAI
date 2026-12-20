import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import { noviceDeltaEast as draft } from "./novice-delta-east.mjs";
import { assameseFounderCanvasDraft } from "./as.mjs";
import { bengaliFounderCanvasDraft } from "./bn.mjs";
import { gujaratiFounderCanvasDraft } from "./gu.mjs";
import { odiaFounderCanvasDraft } from "./or.mjs";
import { punjabiFounderCanvasDraft } from "./pa.mjs";

const base = "frontend/src/features/founder_canvas/";
const baseline = "3034fbb2d13fbd4d9e4e33139bc50805e05478d2";
const capacity = "6567504bba77926f7e219a7103b12223a142e442";
const priceRole = "8659046c3060d84ce617df49aa082b626bd6775f";
const discovery = "3678fdae48a74221b7e25bd0635869d96899456e";
const quoteRoute = "d4f72a3a2147bb5c435f3f99262b3209f80ff3ec";
const reviewRoute = "afeb8b0a32afbd810c53cf49b479f462c816c4c6";
const changes = {
  trialCapacity: {
    file: "trial-capacity-copy.ts", prefix: "export const trialCapacityCopy = ", suffix: " as const;",
    pins: [capacity, quoteRoute],
    keys: ["entry", "prompt", "help", "authored", "prepare"],
  },
  question: {
    file: "business-question-copy.ts", prefix: "export const businessQuestionCopy = ", suffix: " as const;",
    pins: [baseline, capacity, priceRole, discovery, quoteRoute],
    keys: ["priceUnavailable", "priceRoleLegend", "priceRoleBuy", "priceRoleSell", "priceRoleUnsure",
      "priceSellIntro", "priceSellMarket", "priceSellProduct", "priceSellTrade", "priceUnsureNote"],
    revised: "trialQuote",
  },
  ideaDiscovery: {
    file: "idea-discovery-copy.ts", prefix: "export const discoveryCopy: Record<CanvasLocale, DiscoveryCopy> = ", suffix: ";",
    pins: [discovery, quoteRoute],
    keys: ["open", "prompt", "privacy", "show", "observe", "sketch", "neither", "observeStep",
      "sketchStep", "fallback", "writeIdea", "private", "format", "unsupported"],
  },
  planReview: {
    file: "plan-review-copy.ts", prefix: "export const planReviewCopy = ", suffix: " as const;",
    pins: [quoteRoute, reviewRoute],
    keys: [],
    revised: "entry",
  },
};
const views = ["index.tsx", "operating-plan.tsx", "business-question.tsx", "idea-discovery.tsx", "written-quote-copy.ts"];
const active = ["en", "hi", "te"];
const previous = {
  as: assameseFounderCanvasDraft, bn: bengaliFounderCanvasDraft, gu: gujaratiFounderCanvasDraft,
  or: odiaFounderCanvasDraft, pa: punjabiFounderCanvasDraft,
};
const scripts = {
  as: /\p{Script=Bengali}/u, bn: /\p{Script=Bengali}/u, gu: /\p{Script=Gujarati}/u,
  or: /\p{Script=Oriya}/u, pa: /\p{Script=Gurmukhi}/u,
};
const unfilled = /[{}]|\uFFFD|\?\?\?|%[ds]|\b(?:TODO|placeholder|TBD)\b|[\p{Nd}₹]/iu;
const keys = value => Object.keys(value).sort();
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
  assert.ok((revision === quoteRoute && views.includes(file)) || (revision === reviewRoute && file === "index.tsx") ||
    Object.values(changes).some(item =>
    item.file === file && item.pins.includes(revision)), "Unknown pin/path");
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + base + file],
    { cwd: repo, env, encoding: "utf8", maxBuffer: 160_000 });
}
function dictionary(revision, spec) {
  const body = read(revision, spec.file).trimEnd();
  const start = body.indexOf(spec.prefix);
  assert.ok(start >= 0 && start === body.lastIndexOf(spec.prefix) && body.endsWith(spec.suffix), spec.file);
  const objectLiteral = body.slice(start + spec.prefix.length, -spec.suffix.length);
  const result = runInNewContext("(" + objectLiteral + ")", {}, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return JSON.parse(JSON.stringify(result));
}

test("6567504, 8659046, 3678fda, d4f72a3 and afeb8b0 define exactly 29 additions and two replacements", () => {
  const cap = changes.trialCapacity;
  const q = changes.question;
  const idea = changes.ideaDiscovery;
  const capacityAtPin = dictionary(capacity, cap);
  const discoveryAtPin = dictionary(discovery, idea);
  assert.deepEqual(keys(capacityAtPin), active);
  assert.deepEqual(keys(discoveryAtPin), active);
  assert.deepEqual(capacityAtPin, dictionary(quoteRoute, cap));
  assert.deepEqual(discoveryAtPin, dictionary(quoteRoute, idea));

  const [original, before, added, later, final] =
    [baseline, capacity, priceRole, discovery, quoteRoute].map(ref => dictionary(ref, q));
  for (const table of [original, before, added, later, final]) assert.deepEqual(keys(table), active);
  assert.deepEqual(original, before);
  assert.deepEqual(added, later);
  for (const locale of active) {
    assert.deepEqual(keys(capacityAtPin[locale]), [...cap.keys].sort());
    assert.deepEqual(keys(discoveryAtPin[locale]), [...idea.keys].sort());
    assert.equal(keys(original[locale]).length, 24);
    assert.equal(keys(final[locale]).length, 34);
    assert.deepEqual(keys(added[locale]).filter(key => !Object.hasOwn(before[locale], key)), [...q.keys].sort());
    assert.deepEqual(keys(final[locale]), keys(later[locale]));
    assert.deepEqual(keys(final[locale]).filter(key => final[locale][key] !== later[locale][key]), [q.revised]);
    for (const key of keys(before[locale])) assert.equal(added[locale][key], before[locale][key]);
  }
  assert.equal(cap.keys.length + q.keys.length + idea.keys.length, 29);
  const reviewBefore = dictionary(quoteRoute, changes.planReview);
  const reviewAfter = dictionary(reviewRoute, changes.planReview);
  assert.deepEqual(keys(reviewBefore), active);
  assert.deepEqual(keys(reviewAfter), active);
  for (const locale of active) {
    assert.equal(keys(reviewAfter[locale]).length, 24);
    assert.deepEqual(keys(reviewAfter[locale]), keys(reviewBefore[locale]));
    assert.deepEqual(keys(reviewAfter[locale]).filter(key => reviewAfter[locale][key] !== reviewBefore[locale][key]), ["entry"]);
  }
});

test("five exact frozen dictionaries provide 145 added and ten changed strings, without language fallback", () => {
  const reference = Object.fromEntries(Object.entries(changes).map(([surface, spec]) =>
    [surface, dictionary(surface === "planReview" ? reviewRoute : quoteRoute, spec)]));
  assert.ok(Object.isFrozen(draft));
  assert.deepEqual(keys(draft), keys(scripts));
  let additions = 0;
  let replacements = 0;
  for (const [locale, source] of Object.entries(draft)) {
    assert.ok(Object.isFrozen(source));
    assert.deepEqual(keys(source), keys(changes), locale);
    for (const [surface, table] of Object.entries(source)) {
      const spec = changes[surface];
      const expected = spec.revised ? [...spec.keys, spec.revised] : spec.keys;
      assert.ok(Object.isFrozen(table));
      assert.deepEqual(keys(table), [...expected].sort(), locale + "/" + surface);
      for (const [key, text] of Object.entries(table)) {
        const name = locale + "/" + surface + "/" + key;
        assert.ok(typeof text === "string" && text.trim() === text && scripts[locale].test(text), name);
        assert.doesNotMatch(text, unfilled, name);
        assert.ok([...text].every(char => !/\p{Letter}/u.test(char) || scripts[locale].test(char)), name);
        for (const lang of active) assert.notEqual(text, reference[surface][lang][key], name);
        if (locale === "as") {
          assert.doesNotMatch(text, /\u09B0/u, name);
          assert.notEqual(text, draft.bn[surface][key], name);
        }
        if (locale === "bn") assert.doesNotMatch(text, /[\u09F0\u09F1]/u, name);
        if (key === spec.revised) replacements++; else additions++;
      }
    }
  }
  assert.deepEqual([additions, replacements], [145, 10]);
  assert.equal(draft.en, undefined);
  assert.equal(draft.hi, undefined);
  assert.equal(draft.te, undefined);
});

test("pinned real-app bindings keep readiness, price role, beginner choices and direct quote routes separate", () => {
  const [host, operating, q, idea, quoteCopy] = views.map(file => read(quoteRoute, file));
  for (const key of ["entry", "prompt", "help"]) assert.ok(host.includes("capacityCopy." + key), key);
  for (const key of ["authored", "prepare"]) assert.ok(operating.includes("capacityCopy." + key), key);
  for (const key of [...changes.question.keys, "trialQuote"]) assert.ok(q.includes("c." + key), key);
  assert.match(q, /type="radio"[^>]+checked=\{priceRole === role\}/u);
  assert.match(q, /guide\?\.kind === "localPriceUnavailable" && priceRole !== "buy" \? null/u);
  for (const key of ["open", "prompt", "privacy", "show", "observe", "sketch", "neither", "writeIdea"])
    assert.ok(idea.includes("{c." + key + "}"), key);
  assert.match(idea, /\{c\[phase\]\}/u);
  assert.match(idea, /\{c\[issue\]\}/u);
  assert.match(idea, /setPhase\(parsed\.value \? "choices" : "fallback"\)/u);
  assert.match(host, /onClick=\{openGuidedQuote\}[^>]*>\{writtenQuoteCopy\[locale\]\.entry\}/u);
  assert.match(host, /function openGuidedQuote\(\) \{\s*if \([^\n]+!checkText\(\["trial"\]\)\) return;/u);
  assert.match(quoteCopy, /entry: "Check written quote terms \(optional\)"/u);
  const reviewedHost = read(reviewRoute, "index.tsx");
  assert.match(reviewedHost, /<button type="submit" data-testid=\{id\("next-review"\)\} className=\{primary\}>\{reviewCopy\.entry\}/u);
  assert.doesNotMatch(host + reviewedHost + operating + q + idea, /novice-delta-east|noviceDeltaEast/u);
});

test("localized review anchors retain no-spend practice, source/delivery separation and the existing quote button name", () => {
  // Structural and draft meaning checks; not native-language or handset verification.
  const anchors = {
    as: [/সাজি লোৱা.+যোগাযোগৰ তথ্য.+টকাৰ কথা নিদিব/u, /পৰীক্ষা কৰা হোৱা নাই/u, /পাইকাৰী বজাৰত.+ক্ৰেতাই/u,
      /বজাৰত.+তাৰিখ/u, /মানৰ শ্ৰেণী.+হিচাপত দাম.+কেঁচা মাকৈৰ থোক.+শুকান মাকৈৰ গুটি/u,
      /কাটিব.+মাল কোনে লৈ যাব.+টকা কেতিয়া কেনেকৈ/u, /ব্যৱসায় এটা ঠিক কৰিব নালাগে/u,
      /পৰিমাণ তাতেই বেলেগকৈ.+চেষ্টাৰ পৰিমাণ বা খৰচ নিলিখিলেও/u],
    bn: [/বানিয়ে লিখুন.+যোগাযোগের তথ্য.+টাকার হিসাব দেবেন না/u, /যাচাই করা হয়নি/u, /পাইকারি বাজারে.+ক্রেতার দেওয়া প্রস্তাব নয়/u,
      /বাজারে.+কবে নথিভুক্ত/u, /গ্রেড.+এককের.+তাজা ভুট্টার মোচা.+শুকনো ভুট্টার দানা/u,
      /কাটা হবে.+মাল কে নিয়ে যাবে.+টাকা কখন কীভাবে/u, /ব্যবসা বেছে নিতে হবে না/u,
      /পরিমাণ আছে.+আলাদা করে সেখানেই.+চেষ্টার পরিমাণ বা খরচ লিখতে হবে না/u],
    gu: [/કલ્પિત વિગતો.+સંપર્ક.+પૈસાની માહિતી નહીં/u, /ચકાસી નથી/u, /જથ્થાબંધ બજારમાં.+ખરીદદારની.+ઓફર નથી/u,
      /બજારનું નામ.+તારીખ/u, /ગ્રેડ.+એકમ.+તાજા મકાઈના ડોડા.+સૂકા દાણા/u,
      /કપાત.+માલ કોણ લઈ જશે.+પૈસા ક્યારે ને કેવી રીતે/u, /ધંધો પસંદ કરવાની જરૂર નથી/u,
      /જથ્થો ત્યાં અલગથી.+અજમાયશનો જથ્થો કે ખર્ચ લખવાની જરૂર નથી/u],
    or: [/କଳ୍ପନା କରି ଲେଖନ୍ତୁ.+ଯୋଗାଯୋଗ.+ଟଙ୍କା କଥା ଲେଖନ୍ତୁନି/u, /ଯାଞ୍ଚ ହୋଇନି/u, /ପାଇକାରି ବଜାରରେ.+କ୍ରେତା/u,
      /ବଜାରରେ.+ନାଁ.+ତାରିଖ/u, /ଗ୍ରେଡ୍.+ମାପ.+କଞ୍ଚା ମକା ଭୁଟା.+ଶୁଖିଲା ମକା ଦାନା/u,
      /କଟିବ.+ମାଲ୍ କିଏ ନେଇଯିବ.+ଟଙ୍କା କେବେ କିପରି/u, /ବ୍ୟବସାୟ ବାଛିବା ଜରୁରୀ ନୁହେଁ/u,
      /ପରିମାଣ ସେଠାରେ ଅଲଗା.+ଚେଷ୍ଟାର ପରିମାଣ ବା ଖର୍ଚ୍ଚ ଲେଖିବା ଦରକାର ନାହିଁ/u],
    pa: [/ਕਲਪਨਾ ਤੋਂ ਲਿਖੋ.+ਸੰਪਰਕ.+ਪੈਸਿਆਂ ਦੀ ਜਾਣਕਾਰੀ ਨਾ ਦਿਓ/u, /ਜਾਂਚੀ ਨਹੀਂ ਗਈ/u, /ਥੋਕ ਮੰਡੀ ਵਿੱਚ.+ਖ਼ਰੀਦਦਾਰ/u,
      /ਮੰਡੀ ਦਾ ਨਾਂ.+ਤਾਰੀਖ਼/u, /ਗ੍ਰੇਡ.+ਮਾਪ.+ਤਾਜ਼ੀਆਂ ਛੱਲੀਆਂ.+ਸੁੱਕੇ ਦਾਣੇ/u,
      /ਕਟੌਤੀ.+ਮਾਲ ਕੌਣ ਚੁੱਕ ਕੇ ਲੈ ਜਾਵੇਗਾ.+ਪੈਸੇ ਕਦੋਂ ਤੇ ਕਿਵੇਂ/u, /ਕਾਰੋਬਾਰ ਚੁਣਨ ਦੀ ਲੋੜ ਨਹੀਂ/u,
      /ਮਾਤਰਾ ਉੱਥੇ ਵੱਖਰੀ.+ਅਜ਼ਮਾਇਸ਼ ਦੀ ਮਾਤਰਾ ਜਾਂ ਖ਼ਰਚੇ ਭਰਨ ਦੀ ਲੋੜ ਨਹੀਂ/u],
  };
  const reviewCtas = {
    as: /চেষ্টাৰ পৰিকল্পনা চাওক/u, bn: /চেষ্টার পরিকল্পনাটা দেখুন/u,
    gu: /અજમાયશની યોજના જુઓ/u, or: /ଚେଷ୍ଟାର ଯୋଜନା ଦେଖନ୍ତୁ/u, pa: /ਅਜ਼ਮਾਇਸ਼ ਦੀ ਯੋਜਨਾ ਵੇਖੋ/u,
  };
  for (const [locale, patterns] of Object.entries(anchors)) {
    const { trialCapacity: cap, question: q, ideaDiscovery: idea } = draft[locale];
    [cap.help, cap.authored, q.priceSellIntro, q.priceSellMarket, q.priceSellProduct, q.priceSellTrade,
      idea.fallback, q.trialQuote].forEach((value, i) => assert.match(value, patterns[i], locale));
    assert.equal(new Set([q.priceRoleBuy, q.priceRoleSell, q.priceRoleUnsure]).size, 3, locale);
    assert.notEqual(idea.observeStep, idea.sketchStep, locale);
    const baseQuote = previous[locale].copies.writtenQuote.entry.replace(/ \([^)]+\)$/u, "");
    assert.ok(q.trialQuote.includes("«" + baseQuote + "»"), locale);
    assert.notEqual(q.trialQuote, previous[locale].copies.question.trialQuote, locale);
    assert.match(draft[locale].planReview.entry, reviewCtas[locale], locale);
    assert.doesNotMatch(draft[locale].planReview.entry, /[()]/u, locale);
    assert.notEqual(draft[locale].planReview.entry, previous[locale].copies.planReview.entry, locale);
  }
});
