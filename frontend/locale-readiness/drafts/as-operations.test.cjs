"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { readCopy } = require("../next-step-delta.cjs");

const revision = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const repo = fs.realpathSync(path.resolve(__dirname, "..", "..", ".."));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const viewPath = "frontend/open-business-intake/operations-view.js";
const htmlPath = "frontend/open-business-intake/index.html";
if (fs.realpathSync(git) !== git || fs.realpathSync(objects) !== objects ||
    fs.existsSync(path.join(git, "commondir")) ||
    fs.existsSync(path.join(objects, "info", "alternates"))) throw new Error("Expected only the local project Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function pinned(file) {
  assert.ok([viewPath, htmlPath].includes(file));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
const view = pinned(viewPath);
const html = pinned(htmlPath);
const before = readCopy(view);
const peer = name => readCopy(fs.readFileSync(path.join(__dirname, name), "utf8"), true);
const host = peer("as.js");
const bnOps = peer("bn-operations.js");
const filename = path.join(__dirname, "as-operations.js");
const source = fs.readFileSync(filename, "utf8");
const mod = { exports: {} };
vm.compileFunction(source, ["module"], { filename })(mod);
const as = mod.exports;
const junk = /(?:\uFFFD|\?{2,}|\{[^}]+\}|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

function assamese(text, key) {
  assert.equal(typeof text, "string", key);
  // This Unicode block is shared; a Bengali-script match alone is not
  // copy provenance or an Assamese language validation.
  assert.match(text.replace(/\P{L}/gu, ""), /^\p{Script_Extensions=Bengali}+$/u, key);
  assert.doesNotMatch(text, /\u09B0/u, "Bengali র in " + key);
  assert.doesNotMatch(text, junk, key);
}

test("62 exact pinned Wave 9 operations labels, Assamese lexical/script identity, and no source or Bengali fallback", () => {
  assert.equal(as.sourceRevision, revision);
  assert.equal(as.sourceFile, viewPath);
  assert.equal(as.surface, "open-business-operations");
  assert.equal(as.scope, "wave9_operations_view_only");
  assert.equal(as.locale, "as");
  assert.equal(as.localeName, "অসমীয়া");
  assert.equal(as.status, "unreviewed_copy_draft");
  const keys = Object.keys(before).sort();
  assert.equal(keys.length, 62);
  assert.deepEqual(Object.keys(as.copy).sort(), keys);
  assert.deepEqual(Object.keys(readCopy(source, true)).sort(), keys);
  for (const [key, originals] of Object.entries(before)) {
    const text = as.copy[key];
    assamese(text, key);
    assert.ok(!Object.values(originals).includes(text), "source fallback at " + key);
    assert.notEqual(text, bnOps[key], "Bengali fallback at " + key);
    assert.deepEqual(as.lookup(key), { status: "draft_text", text });
  }
  assert.match(as.copy.idea, /\u09F1.+\u09F0/u); // ব্যৱসায়ৰ (ৱ, ৰ)
  assert.match(as.copy.title, /কামটো কেনেকৈ চলিব/u);
});

test("author statements, authored draft, starting suggestion, reviewed and unknown remain distinct", () => {
  const c = as.copy;
  for (const [viewKey, hostKey] of [
    ["idea", "cue_offerKey"], ["buyer", "cue_buyerKey"], ["question", "yourQuestion"],
    ["sellingLocality", "cue_sellingKey"], ["operatingLocality", "cue_operatingKey"],
  ]) assert.equal(c[viewKey], host[hostKey], viewKey);
  assert.equal(new Set([c.sellingLocality, c.operatingLocality, host.locality]).size, 3);
  assert.match(c.confirmed, /আপুনি যি লিখিছে \(পৰীক্ষা কৰা হোৱা নাই\)/u);
  assert.match(c.contextNote, /আপুনি দিয়া তথ্য.+আন কোনো উৎসৰ পৰা পৰীক্ষা কৰা হোৱা নাই/u);
  assert.match(c.unknown, /এতিয়াও জনা নাই/u);
  assert.match(c.unknowns, /যিবোৰ কথা এতিয়াও জনা নাই/u);
  assert.match(c.noOtherUnknowns, /অনুশীলনৰ বাবে.+বাস্তৱ অৱস্থা এতিয়াও পৰীক্ষা কৰিব লাগিব/u);
  assert.match(c.nextUnknown, /আগতে কেৱল এই কথাটো জানি লওক:$/u);
  assert.equal(c.proposal, "আৰম্ভণিৰ প্ৰস্তাৱিত ধাপ");
  assert.equal(c.authored, "আপুনি লিখা ধাপ");
  assert.match(c.needs_context, /আৰু কিছু তথ্য লাগিব/u);
  assert.match(c.needs_review, /সলনি কৰাৰ পাছত.+আকৌ চাওক/u);
  assert.match(c.proposed, /অনুশীলনৰ বাবে সাজু.+বাস্তৱত কৰা হোৱা নাই/u);
  assert.equal(c.reviewed, "আপুনি ধাপটো আকৌ চাইছে");
  assert.equal(c.didReview, "ধাপটো চালোঁ");
  for (const key of ["reviewed", "didReview", "saveContext", "saveStage"]) {
    assert.doesNotMatch(c[key], /অনুমোদন|নিশ্চিত|পৰীক্ষা|সম্পূৰ্ণ/u, key);
  }
  assert.match(view, /"data-op-source": value == null \? "unknown" : "authored"/u);
  assert.match(view, /draft\.authored \? "authored" : "proposal"/u);
  assert.match(view, /if \(stage\.changedInputs\.length\) reviewed\.delete\(stage\.id\)/u);
});

test("fictional work and exceptions are not a completed order, handover, expense or payment", () => {
  const c = as.copy;
  assert.match(c.intro, /কেৱল অনুশীলন.+অৰ্ডাৰ দিয়া নহয়.+পঠিওৱাৰ ব্যৱস্থা কৰা নহয়.+হিচাপো লিখি ৰখা নহয়/u);
  assert.match(c.privacy, /কাল্পনিক ঠাই আৰু ক্ৰেতাৰ ধৰণ.+নাম, ফোন নম্বৰ, ঠিকনা বা একাউণ্টৰ তথ্য নিলিখিব/u);
  assert.match(c.stepsHint, /চেষ্টা কৰি চাবলৈ দিয়া ধাপ, হৈ যোৱা কাম নহয়/u);
  assert.match(c.prepareHint, /কাম কৰা ঠাইত.+কিমান সময়.+অনুশীলনৰ বাবে একো নিকিনিব/u);
  assert.match(c.finishHint, /হাতত দিয়া বা কাম শেষ.+অনুমান কৰি কোনোটোৱেই সম্পূৰ্ণ বুলি নধৰিব/u);
  assert.match(c.exceptionNote, /কাল্পনিক ঘটনাৰ কথা \(ইচ্ছা কৰিলে লিখক\)/u);
  assert.match(c.ask_which_request_detail_is_missing, /নজনা কথা এটা সোধক.+ইয়াক অৰ্ডাৰ বুলি নধৰিব/u);
  assert.match(c.do_not_mark_handover_complete_when_unclear, /হাতত দিয়া হ’ল বুলি নধৰিব.+কোনে ল’ব, ক’ত আৰু কেতিয়া/u);
  assert.match(c.do_not_mark_payment_received_when_unconfirmed, /টকা পোৱা হ’ল বুলি নধৰিব.+এতিয়াও নিশ্চিত নহয়.+টকা লোৱা, পঠিওৱা বা তাৰ হিচাপ লিখি ৰখা নহয়/u);
  assert.match(c.evidence, /বাস্তৱতে যিবোৰ কথা পৰীক্ষা কৰিব লাগিব/u);
  assert.match(c.actual_buyer_requirements_unverified, /ক্ৰেতাক সঁচাকৈ কি লাগে.+পৰীক্ষা কৰা হোৱা নাই/u);
  assert.match(c.actual_service_or_handover_conditions_unverified, /কাম কৰা ঠাই আৰু ক্ৰেতাৰ হাতত দিয়াৰ ঠাই.+পৰীক্ষা কৰা হোৱা নাই/u);
  assert.match(c.capacity_and_safety_not_verified, /সময়, কামটো কৰিব পৰা সামৰ্থ্য আৰু সুৰক্ষা.+পৰীক্ষা কৰিব লাগিব/u);
  assert.match(view, /if \(last\?\.evidenceNeeded\.length\)[\s\S]+for \(const k of last\.evidenceNeeded\) ul\.append\(el\("li", T\(k\)\)\)/u);
});

test("pinned keyboard and focus targets, input/error and rehearsal-only clear are covered", () => {
  const c = as.copy;
  assert.deepEqual(
    [...view.matchAll(/keyboardHeading\("h[1-6]", "([A-Za-z0-9_]+)"/gu)].map((m) => m[1]),
    ["exceptionTitle", "title"],
  );
  assert.match(view, /"data-op-focus":"review-next"/u);
  assert.match(view, /button\("goReview"/u);
  assert.match(view, /button\("didReview"/u);
  assert.match(view, /keyboardHeading\("h3", current\.kind, "exception-result"\)/u);
  assert.match(view, /role:"alert", tabindex:"-1", "data-op-focus":"error"/u);
  assert.match(view, /pa\("stopped"\)|el\("p", T\("stopped"\), \{class:"callout", role:"status"\}\)/u);
  assert.match(view, /function clear\(\) \{\s+if \(closed\) return;\s+wipe\(\);\s+render\("title"\)/u);
  assert.match(c.nextReview, /আগতে এই ধাপটো আকৌ চাওক:$/u);
  assert.equal(c.goReview, "সেই ধাপটোলৈ যাওক");
  assert.match(c.invalid_short_text_or_stage, /চমুকৈ লিখক আৰু ধাপটোৰ নাম এটা দিয়ক/u);
  assert.match(c.invalid, /তথ্যৰে অনুশীলন কৰিব পৰা নগ’ল/u);
  assert.match(c.unavailable, /ফাইলটো খুলিব পৰা নগ’ল/u);
  assert.match(c.personal_detail_not_used, /ব্যক্তিগত তথ্য ব্যৱহাৰ কৰা হোৱা নাই.+কাল্পনিক ঠাই বা ক্ৰেতাৰ ধৰণ/u);
  assert.match(c.stop, /এই অনুশীলনৰ তথ্য মচক/u);
  assert.match(c.stopped, /অনুশীলনৰ তথ্য মচি দিয়া হৈছে.+একো জমা কৰি ৰখা হোৱা নাই/u);
});

test("frozen export is an inert copy-only draft; no active language, later feature or fallback", () => {
  const sandbox = {};
  for (const key of ["document", "navigator", "fetch", "localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest"]) {
    Object.defineProperty(sandbox, key, { get() { throw new Error("draft touched " + key); } });
  }
  vm.runInContext(source, vm.createContext(sandbox), { filename });
  const draft = sandbox.OpenBusinessAssameseOperationsDraft;
  assert.deepEqual(Object.keys(sandbox), ["OpenBusinessAssameseOperationsDraft"]);
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(as.copy));
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy));
  for (const key of ["released", "enabled", "flags", "nativeReviewProof", "browserReady", "ttsReady", "asrReady", "mount"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  for (const key of ["hero", "evidenceOpen", "funds", "firstOrderOpen", "typedClearTitle", "title ",
    "__proto__", "constructor", "as", "bn", null, []]) {
    assert.deepEqual(as.lookup(key), { status: "unavailable", text: null });
  }
  assert.match(view, /const locales = \["te", "hi", "en"\]/u);
  assert.match(html, /id="open-operations" aria-controls="operations-mount" aria-expanded="false"/u);
  assert.doesNotMatch(html, /drafts\/as-operations\.js|<option\s+value=["']as["']/u);
  assert.doesNotMatch(view, /OpenBusinessAssameseOperationsDraft/u);
});
