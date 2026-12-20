// Node-side labels for the existing Marathi Plan Review seam only. Only the
// resolved strings, not this verifier or the draft modules, go into the review build.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import ts from "typescript";

import { marathiFounderCanvasDraft } from "../../src/features/founder_canvas/locale-review/mr.mjs";
import { currentDeltaSouth } from "../../src/features/founder_canvas/locale-review/current-delta-south.mjs";
import { noviceDeltaSouth } from "../../src/features/founder_canvas/locale-review/novice-delta-south.mjs";
import { recapNextStepDelta } from "../../src/features/founder_canvas/locale-review/recap-next-step-delta.mjs";

const canvas = new URL("../../src/features/founder_canvas/", import.meta.url);
const keys = value => Object.keys(value).sort();
const activeLocales = ["en", "hi", "te"];
const decisionKeys = ["notSureNext", "pauseNext"];
// SHA-256 of sorted key/string dictionaries for the exact active labels, not
// formatting or (for Customer) unrelated labels. Re-review before updating a pin.
const pinned = {
  plan: { file: "plan-review-copy.ts", binding: "planReviewCopy", revision: "21da493", digest: "eaeef236cf304c9389a7b637fd7f9bd58b06998805b9721f234581fdafb5931c" },
  operating: { file: "operating-plan-copy.ts", binding: "operatingPlanCopy", revision: "b5e3a85", digest: "3fe7f01d7cd198618d7f537da53752a9f2178324d1e3e8c4bd7725353631785d" },
  decisions: { file: "customer-copy.ts", binding: "firstCustomerCopy", revision: "2521033", digest: "08854678c33006364e329d2d5f254e7eda658b8bf9ca71e9cb4c7956fbae2373", only: decisionKeys },
};

function properties(node) {
  assert.ok(ts.isObjectLiteralExpression(node), "Review copy must be a literal dictionary");
  const result = Object.create(null);
  for (const property of node.properties) {
    assert.ok(ts.isPropertyAssignment(property) && ts.isIdentifier(property.name), "Unexpected review label binding");
    const key = property.name.text;
    assert.ok(!Object.hasOwn(result, key), "Duplicate review label: " + key);
    result[key] = property.initializer;
  }
  return result;
}

function sourceKeys({ file, binding, revision, digest, only }, readSource) {
  const source = ts.createSourceFile(file, readSource(file), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  assert.deepEqual(source.parseDiagnostics, []);
  const matches = source.statements.filter(ts.isVariableStatement).flatMap(s => [...s.declarationList.declarations])
    .filter(d => ts.isIdentifier(d.name) && d.name.text === binding);
  assert.equal(matches.length, 1, binding);
  const [{ initializer }] = matches;
  assert.ok(initializer && ts.isAsExpression(initializer), binding);
  const locales = properties(initializer.expression);
  assert.deepEqual(keys(locales), activeLocales);
  const rows = Object.fromEntries(activeLocales.map(locale => {
    const labels = properties(locales[locale]);
    return [locale, Object.fromEntries((only ?? keys(labels)).map(key => {
      const literal = labels[key];
      assert.ok(literal && ts.isStringLiteral(literal) && literal.text.trim(), binding + "/" + locale + "/" + key);
      return [key, literal.text];
    }))];
  }));
  assert.equal(createHash("sha256").update(JSON.stringify(rows), "utf8").digest("hex"), digest,
    "Active " + binding + " changed since " + revision + ". Re-review Marathi labels before rendering.");
  for (const locale of activeLocales) assert.deepEqual(keys(rows[locale]), keys(rows.en), binding + "/" + locale);
  return keys(rows.en);
}

function assertReviewLabels(labels, expected, scope) {
  assert.deepEqual(keys(labels), [...expected].sort(), scope);
  for (const [key, label] of Object.entries(labels)) {
    assert.ok(typeof label === "string" && label === label.trim() && /\p{Script=Devanagari}/u.test(label) &&
      [...label].filter(char => /\p{Letter}/u.test(char)).every(char => /\p{Script=Devanagari}/u.test(char)),
    "Missing label or unexpected script at " + scope + "/" + key);
  }
}

export function resolveMarathiPlanReviewLabels(readSource = file => readFileSync(new URL(file, canvas), "utf8")) {
  const draft = marathiFounderCanvasDraft;
  assert.equal(draft.locale, "mr");
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(draft.sourceRevision, "709e9b82f0bf94d13a692e7cbc2e90b7611f7347");
  const planKeys = sourceKeys(pinned.plan, readSource);
  const operatingKeys = sourceKeys(pinned.operating, readSource);
  const neededDecisions = sourceKeys(pinned.decisions, readSource);
  const trialEntry = noviceDeltaSouth.mr.planReview;
  const nextStep = recapNextStepDelta.mr.planReview;
  assertReviewLabels(trialEntry, ["entry"], "trial priority overlay");
  assertReviewLabels(nextStep, ["pickBuyer", "pickSignal"], "next-step overlay");
  const { notSureNext, pauseNext } = currentDeltaSouth.mr.firstCustomer;
  assertReviewLabels({ notSureNext, pauseNext }, neededDecisions, "decision overlay");

  const planReview = Object.freeze({ ...draft.copies.planReview, ...trialEntry, ...nextStep });
  const operatingPlan = draft.copies.operatingPlan;
  assertReviewLabels(planReview, planKeys, "Plan Review");
  assertReviewLabels(operatingPlan, operatingKeys, "Operating Plan labels");
  const decisionLabels = Object.freeze({ notSure: notSureNext, pause: pauseNext });
  return Object.freeze({ planReview, operatingPlan, decisionLabels });
}
