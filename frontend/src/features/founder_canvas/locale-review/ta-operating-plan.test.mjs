import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { tamilFounderCanvasOperatingDraft as draft } from "./ta-operating-plan.mjs";

const pin = "709e9b82f0bf94d13a692e7cbc2e90b7611f7347";
const base = "frontend/src/features/founder_canvas/";
const numbersPath = "frontend/src/i18n/localNumbers.ts";
const paths = new Set([numbersPath, ...["operating-plan-copy.ts", "operating-plan.tsx",
  "index.tsx", "plan-review.tsx", "model.ts", "operating-plan-model.ts"].map(file => base + file)]);
const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const blankConfig = path.join(git, "copy-review-no-global-config");
if (realpathSync(git) !== git || realpathSync(objects) !== objects ||
    existsSync(path.join(git, "commondir")) || existsSync(path.join(objects, "info", "alternates")) || existsSync(blankConfig)) {
  throw new Error("Expected this project's Git store");
}
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: blankConfig,
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function read(file, source = pin) {
  assert.ok(paths.has(file) && (source === pin ||
    (file === base + "operating-plan-copy.ts" && source === "b5e3a8561b18b7064aa1bf115f09ca594ff4d826")));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", source + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function load(file, deps = {}) {
  const { outputText, diagnostics } = ts.transpileModule(read(file), {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  compileFunction(outputText, ["exports", "require"], { filename: file })(out, specifier => {
    assert.ok(Object.hasOwn(deps, specifier), "Unexpected dependency " + specifier);
    return deps[specifier];
  });
  return out;
}
const keys = obj => Object.keys(obj).sort();
const { operatingPlan: copy } = draft.copies;
const source = read(base + "operating-plan-copy.ts");
const lead = "export const operatingPlanCopy = ";
const view = read(base + "operating-plan.tsx");
const host = read(base + "index.tsx");
const planView = read(base + "plan-review.tsx");
const model = load(base + "model.ts", { "../../i18n/localNumbers.ts": load(numbersPath) });
const operations = load(base + "operating-plan-model.ts", { "./model.ts": model });

test("29 exact Tamil Operating Plan keys; the pinned React dictionary has no drift from b5e3a85", () => {
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.sourceRevision, pin);
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(draft.scope, "react_founder_canvas_operating_copy_only");
  assert.deepEqual(keys(draft.copies), ["operatingPlan"]);
  assert.equal(source, read(base + "operating-plan-copy.ts", "b5e3a8561b18b7064aa1bf115f09ca594ff4d826"));
  assert.ok(source.startsWith(lead) && source.trimEnd().endsWith(" as const;"));
  const current = runInNewContext("(" + source.trimEnd().slice(lead.length, -" as const;".length) + ")", {}, { timeout: 1000 });
  assert.deepEqual(keys(current), ["en", "hi", "te"]);
  assert.equal(keys(copy).length, 29);
  for (const alternative of Object.values(current)) {
    assert.deepEqual(keys(alternative), keys(copy));
    for (const [key, text] of Object.entries(copy)) {
      assert.ok(text && text === text.trim() && /\p{Script=Tamil}/u.test(text), key);
      assert.ok([...text].filter(ch => /\p{Letter}/u.test(ch)).every(ch => /\p{Script=Tamil}/u.test(ch)), key);
      assert.doesNotMatch(text + alternative[key], /[{}]|\uFFFD|\?\?\?|%[ds]/u, key);
      assert.notEqual(text, alternative[key], key);
      assert.deepEqual(draft.lookup("operatingPlan", key), { status: "draft_text", text });
    }
  }
});

test("the exact React bindings cover both operating and Plan Review; error, edit, skip and reset stay keyboard accessible in source", () => {
  const direct = [...view.matchAll(/\bc\.(\w+)/gu), ...(host + planView).matchAll(/\boperatingCopy\.(\w+)/gu)]
    .map(([, key]) => key);
  const dynamic = [...operations.operatingFields, "missing_step", "interruption_needed", "scope_unavailable",
    "scope_changed", "skipped", "unknown_field", "notStarted", "unchecked"];
  assert.deepEqual([...new Set([...direct, ...dynamic])].sort(), keys(copy));

  assert.match(view, /maxLength: operatingLimits\[key\]/u);
  assert.match(view, /"aria-describedby": \[formatArea && id\("area-help"\), error && id\(key \+ "-error"\)/u);
  assert.match(view, /<label[^>]+htmlFor=\{id\(key\)\}>\{c\[key\]\}/u);
  assert.match(view, /\? canvasCopy\[locale\]\[reason\] : c\[reason\]/u);
  assert.match(view, /querySelector<HTMLElement>\("#" \+ id\(issue\.field\)\)\?\.focus\(\)/u);
  assert.match(view, /if \(reviewed\) title\.current\?\.focus\(\)/u);
  assert.match(view, /querySelector<HTMLElement>\("#" \+ id\("prepare"\)\)\?\.focus\(\)/u);
  assert.match(view, /onChange\(skipOperatingPlan\(draft\)\);\s*onBack\(\)/u);
  assert.match(host, /setOperatingDraft\(null\)/u);
  assert.match(host, /data-testid=\{id\("reset"\)\} onClick=\{clear\}/u);
  assert.match(host, /onOperating=\{hideAmounts \? undefined : openOperating\}/u);
  assert.match(planView, /operatingCopy\[operatingStatus\]/u);
  assert.doesNotMatch(view, /\bplaceholder\s*[:=]/u);
});

test("real pure model keeps optional roles and sticky practice state; missing, private and clear do not imply completion", () => {
  const scope = { idea: "பழைய துணியில் சின்னப் பை", trial: "ஒரு மாதிரியைக் காட்டிப் பார்க்கலாம்", revision: 0 };
  const empty = operations.openOperatingPlan(scope);
  assert.equal(empty.status, "unchecked");
  assert.deepEqual(operations.reviewOperatingPlan(scope, empty).issue, { field: "prepare", reason: "missing_step" });
  const bad = operations.editOperatingField(empty, "handoverArea", "sample@example.invalid");
  assert.equal(bad.issue.reason, "private");
  assert.equal(bad.draft.fields.handoverArea, "");
  const onlyResponse = operations.editOperatingField(empty, "response", "வேறு நேரம் பார்க்கலாம்").draft;
  const prepare = operations.editOperatingField(onlyResponse, "prepare", "துணியை எடுத்து வைப்பேன்").draft;
  assert.equal(operations.reviewOperatingPlan(scope, prepare).issue.reason, "interruption_needed");
  const interruption = operations.editOperatingField(prepare, "interruption", "நேரம் கிடைக்கவில்லை").draft;
  const work = operations.editOperatingField(interruption, "workArea", "கற்பனை நகர்").draft;
  const result = operations.reviewOperatingPlan(scope, work);
  assert.equal(result.draft.status, "self_reviewed");
  assert.deepEqual(result.draft.review.areas, { work: "கற்பனை நகர்", handover: null });
  assert.equal(result.draft.review.steps.handover, null);
  assert.equal(operations.editOperatingField(result.draft, "do", "மடித்துக் காட்டுவேன்").draft.review, null);
  assert.equal(operations.reviewOperatingPlan({ ...scope, revision: 1 }, result.draft).issue.reason, "scope_changed");
  assert.equal(operations.skipOperatingPlan(result.draft).status, "skipped");
  assert.ok(Object.values(operations.clearOperatingPlan(result.draft).fields).every(text => text === ""));

  assert.match(copy.note, /கற்பனையில் செய்யும் ஒத்திகை.+அனுப்பவோ கொடுக்கவோ இல்லை/u);
  assert.match(copy.stepHelp, /மற்றவற்றைக் காலியாக விடலாம்/u);
  assert.match(copy.areaHelp, /ஆள் பெயர், முகவரி, பின் கோடு வேண்டாம்.+இரண்டு இடங்களும் வேறாக இருக்கலாம்/u);
  assert.notEqual(copy.workArea, copy.handoverArea);
  assert.equal(new Set([copy.notSet, copy.notStarted, copy.unchecked, copy.self_reviewed, copy.skipped]).size, 5);
  assert.match(copy.self_reviewed, /நீங்களே பார்த்துவிட்டீர்கள்.+முடிந்ததாகக் குறிக்கப்படவில்லை/u);
});

test("no fallback, runtime consumer, activation flag or new non-copy capability", () => {
  const unavailable = { status: "unavailable", text: null };
  for (const args of [["canvas", "format"], ["operatingPlan", "constructor"], ["operatingPlan", "completed"],
    ["operatingPlan", null], ["__proto__", "toString"], [null, "title"]]) {
    assert.deepEqual(draft.lookup(...args), unavailable);
  }
  assert.deepEqual(keys(draft), ["copies", "locale", "localeName", "lookup", "scope", "sourceRevision", "status"]);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copies) && Object.isFrozen(copy));
  assert.equal(model.isCanvasLocale("ta"), false);
  assert.doesNotMatch(host + view + planView, /\blocale-review\b|\btamilFounderCanvasOperatingDraft\b/u);
});
