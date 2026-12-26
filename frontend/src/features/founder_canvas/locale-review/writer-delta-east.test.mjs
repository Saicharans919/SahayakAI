import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import { writerDeltaEast } from "./writer-delta-east.mjs";
import { assameseFounderCanvasDraft } from "./as.mjs";
import { bengaliFounderCanvasDraft } from "./bn.mjs";
import { gujaratiFounderCanvasDraft } from "./gu.mjs";
import { odiaFounderCanvasDraft } from "./or.mjs";
import { punjabiFounderCanvasDraft } from "./pa.mjs";

const older = "5ac0993e505fe1f28ef55759e3cfdca383fef536";
const solo = "82c26e9220a1da9a4327bf6c2a8ba16369ac4f7a";
const writer = "b358dce480dd424942a7e91d3d0871fced02ab66";
const active = ["en", "hi", "te"];
const writingKeys = ["writerHelpExisting", "writerHelpExistingNote", "writerHelpLooking", "writerHelpLookingNote",
  "writerHelpOpen", "writerHelpPrompt", "writerHelpUnsure", "writerHelpUnsureNote"];
const bindings = {
  question: { file: "business-question-copy.ts", declaration: "businessQuestionCopy", keys: writingKeys },
  firstCustomer: { file: "customer-copy.ts", declaration: "firstCustomerCopy", keys: ["noSpend"] },
};
const base = {
  as: assameseFounderCanvasDraft, bn: bengaliFounderCanvasDraft, gu: gujaratiFounderCanvasDraft,
  or: odiaFounderCanvasDraft, pa: punjabiFounderCanvasDraft,
};
const scripts = {
  as: /\p{Script=Bengali}/u, bn: /\p{Script=Bengali}/u, gu: /\p{Script=Gujarati}/u,
  or: /\p{Script=Oriya}/u, pa: /\p{Script=Gurmukhi}/u,
};
const keys = value => Object.keys(value).sort();
const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const config = path.join(git, "copy-review-no-global-config");
assert.equal(realpathSync(git), git);
assert.equal(realpathSync(objects), objects);
assert.ok(!existsSync(path.join(git, "commondir")) && !existsSync(path.join(objects, "info", "alternates")) && !existsSync(config));
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: config, GIT_NO_REPLACE_OBJECTS: "1",
  GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function read(rev, file) {
  assert.ok(
    ([older, solo, writer].includes(rev) && [bindings.question.file, bindings.firstCustomer.file].includes(file))
    || (rev === writer && ["business-question.tsx", "customer.tsx"].includes(file))
    || (rev === solo && file === "customer.tsx"),
    "Unknown pin/path",
  );
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob",
    rev + ":frontend/src/features/founder_canvas/" + file],
  { cwd: repo, env, encoding: "utf8", maxBuffer: 100_000 });
}

function copyAt(rev, surface) {
  const { file, declaration } = bindings[surface];
  const prefix = "export const " + declaration + " = ";
  const suffix = " as const;";
  const text = read(rev, file).trimEnd();
  assert.ok(text.startsWith(prefix) && text.endsWith(suffix));
  const table = runInNewContext("(" + text.slice(prefix.length, -suffix.length) + ")", {}, {
    timeout: 1000, contextCodeGeneration: { strings: false, wasm: false },
  });
  return JSON.parse(JSON.stringify(table));
}

test("pinned actual copy adds exactly eight writer keys and replaces one solo-rehearsal phrase", () => {
  const beforeWriter = copyAt(solo, "question");
  const afterWriter = copyAt(writer, "question");
  const beforeSolo = copyAt(older, "firstCustomer");
  const afterSolo = copyAt(solo, "firstCustomer");
  assert.deepEqual(beforeWriter, copyAt(older, "question"));
  assert.deepEqual(afterSolo, copyAt(writer, "firstCustomer"));
  for (const table of [beforeWriter, afterWriter, beforeSolo, afterSolo]) assert.deepEqual(keys(table), active);
  for (const locale of active) {
    assert.equal(keys(beforeWriter[locale]).length, 34);
    assert.equal(keys(afterWriter[locale]).length, 42);
    assert.deepEqual(keys(afterWriter[locale]).filter(key => !Object.hasOwn(beforeWriter[locale], key)), writingKeys);
    for (const key of keys(beforeWriter[locale])) assert.equal(afterWriter[locale][key], beforeWriter[locale][key], key);
    assert.equal(keys(beforeSolo[locale]).length, 24);
    assert.deepEqual(keys(beforeSolo[locale]), keys(afterSolo[locale]));
    assert.deepEqual(keys(afterSolo[locale]).filter(key => beforeSolo[locale][key] !== afterSolo[locale][key]), ["noSpend"]);
  }
  assert.match(afterWriter.en.writerHelpExistingNote, /what happened.+what you want to decide, without personal details/u);
  assert.match(afterSolo.en.noSpend, /one sentence.+quick sketch.+on your own.+choose a buyer, buy anything or send a message/u);
});

test("five frozen overlays contain exactly forty added strings and five distinct replacements, with no script fallback", () => {
  const reference = { question: copyAt(writer, "question"), firstCustomer: copyAt(writer, "firstCustomer") };
  assert.ok(Object.isFrozen(writerDeltaEast));
  assert.deepEqual(keys(writerDeltaEast), keys(scripts));
  let questions = 0;
  let customer = 0;
  for (const [locale, draft] of Object.entries(writerDeltaEast)) {
    assert.ok(Object.isFrozen(draft));
    assert.deepEqual(keys(draft), keys(bindings), locale);
    for (const [surface, table] of Object.entries(draft)) {
      assert.ok(Object.isFrozen(table));
      assert.deepEqual(keys(table), bindings[surface].keys, locale + "/" + surface);
      for (const [key, text] of Object.entries(table)) {
        const label = locale + "/" + surface + "/" + key;
        assert.ok(typeof text === "string" && text.trim() === text && scripts[locale].test(text), label);
        assert.ok([...text].every(char => !/\p{Letter}/u.test(char) || scripts[locale].test(char)), label);
        assert.doesNotMatch(text, /[{}\p{Nd}₹]|\uFFFD|\?\?\?|%[ds]|\b(?:TODO|placeholder|TBD)\b/iu, label);
        for (const primary of active) assert.notEqual(text, reference[surface][primary][key], label);
        if (locale === "as") {
          assert.doesNotMatch(text, /\u09B0/u, label);
          assert.notEqual(text, writerDeltaEast.bn[surface][key], label);
        }
        if (locale === "bn") assert.doesNotMatch(text, /[\u09F0\u09F1]/u, label);
        if (surface === "question") questions++;
        else {
          assert.notEqual(text, base[locale].copies.firstCustomer.noSpend, label);
          customer++;
        }
      }
    }
  }
  assert.deepEqual([questions, customer], [40, 5]);
});

test("pinned UI binds draft tips only in a blank unchecked question, and solo practice before selecting a buyer", () => {
  const question = read(writer, "business-question.tsx");
  const customer = read(writer, "customer.tsx");
  assert.equal(customer, read(solo, "customer.tsx"));
  const start = question.indexOf("function CustomerQuestionWritingHelp(");
  const end = question.indexOf("export function FounderBusinessQuestion(", start);
  assert.ok(start >= 0 && end > start);
  const helper = question.slice(start, end);
  for (const key of writingKeys) assert.ok(helper.includes("c." + key), key);
  assert.match(helper, /useState<WriterRole \| null>\(null\)/u);
  assert.match(helper, /function CustomerQuestionWritingHelp\(\{ locale, parentOpen \}/u);
  assert.match(helper, /type="radio"[^>]+checked=\{chosen === role\}/u);
  assert.doesNotMatch(helper, /<textarea\b|\bon(?:Check|Follow|Insert)\b|\bset(?:Value|Question)\b|\bfetch\b/u);
  assert.match(question, /open && value === "" && guide === null && writerHelpRevision !== undefined/u);
  assert.match(customer, /data-testid=\{hook\("no-spend"\)\}[\s\S]*?<p>\{c\.noSpend\}<\/p>/u);
  assert.match(customer, /noSpendRehearsal\("h2"\)[\s\S]*?customerFields\.map/u);
  assert.doesNotMatch(question + customer, /writerDeltaEast|writer-delta-east/u);
});

test("draft notes distinguish the first customer from an existing order and keep solo practice no-spend/no-contact", () => {
  // Draft comprehension anchors only; this is not a native-language review.
  const patterns = {
    as: [/প্ৰথম গ্ৰাহক বিচাৰি/u, /আগতে পোৱা অৰ্ডাৰ/u, /ব্যক্তিগত তথ্য নিদিয়াকৈ.+কি হ’ল/u, /খালী ৰাখিব.+পাছত/u,
      /এটা বাক্যত.+ছবি আঁকক.+অকলে.+ক্ৰেতা বাছিব.+একো কিনিব.+বাৰ্তা পঠিয়াব নালাগে/u],
    bn: [/প্রথম ক্রেতা খুঁজছি/u, /আগে পাওয়া.+অর্ডার/u, /কী হয়েছে.+ব্যক্তিগত তথ্য দেবেন না/u, /খালি রাখতে.+পরে/u,
      /এক বাক্যে.+ছবি এঁকে.+একাই.+ক্রেতা বাছতে.+কিছু কিনতে.+বার্তা পাঠাতে হবে না/u],
    gu: [/પહેલો ગ્રાહક શોધવો/u, /પહેલેથી મળેલા ઓર્ડર/u, /શું થયું.+અંગત માહિતી ન આપો/u, /ખાલી રાખી.+પાછા/u,
      /એક વાક્યમાં.+ચિત્ર દોરો.+જાતે.+ખરીદદાર પસંદ.+કંઈ ખરીદવાની.+સંદેશ મોકલવાની જરૂર નથી/u],
    or: [/ପ୍ରଥମ ଗ୍ରାହକ ଖୋଜୁଛି/u, /ଆଗରୁ ମିଳିଥିବା ଅର୍ଡର/u, /ବ୍ୟକ୍ତିଗତ ବିବରଣୀ ନ ଦେଇ କଣ ହେଲା/u, /ଖାଲି ଛାଡ଼ି.+ପରେ/u,
      /ଗୋଟିଏ ବାକ୍ୟରେ.+ଚିତ୍ର ଆଙ୍କନ୍ତୁ.+ନିଜେ.+କ୍ରେତା ବାଛିବା.+କିଛି କିଣିବା.+ବାର୍ତ୍ତା ପଠାଇବା ଦରକାର ନାହିଁ/u],
    pa: [/ਪਹਿਲਾ ਗਾਹਕ ਲੱਭਣਾ/u, /ਪਹਿਲਾਂ ਮਿਲੇ ਆਰਡਰ/u, /ਨਿੱਜੀ ਜਾਣਕਾਰੀ ਦਿੱਤੇ ਬਿਨਾਂ.+ਕੀ ਹੋਇਆ/u, /ਖ਼ਾਲੀ ਛੱਡ.+ਮਗਰੋਂ/u,
      /ਇੱਕ ਵਾਕ ਵਿੱਚ.+ਚਿੱਤਰ ਬਣਾ.+ਆਪ ਕਰ.+ਗਾਹਕ ਚੁਣਨ.+ਕੁਝ ਖ਼ਰੀਦਣ.+ਸੁਨੇਹਾ ਭੇਜਣ ਦੀ ਲੋੜ ਨਹੀਂ/u],
  };
  for (const [locale, anchors] of Object.entries(patterns)) {
    const { question: q, firstCustomer } = writerDeltaEast[locale];
    assert.equal(new Set([q.writerHelpLooking, q.writerHelpExisting, q.writerHelpUnsure]).size, 3, locale);
    [q.writerHelpLooking, q.writerHelpExisting, q.writerHelpExistingNote, q.writerHelpUnsureNote,
      firstCustomer.noSpend].forEach((text, index) => assert.match(text, anchors[index], locale));
  }
});
