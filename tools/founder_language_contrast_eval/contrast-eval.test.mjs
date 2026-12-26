import assert from "node:assert/strict";
import test from "node:test";
import { guideFounderQuestion } from "../../frontend/src/features/founder_canvas/business-question-model.ts";
import { founderQuestionIntake } from "../../frontend/src/features/founder_canvas/question-engine/intake.js";
import { baselineRows, scoreContrast, version } from "./contrast-eval.mjs";
import { contrastCases } from "./fixtures.mjs";

const unsupported = { status: "unsupported" }, abstain = { status: "abstain" };
const claim = (f, span) => ({ status: "asserted", span, literal: f.raw.slice(span.start, span.end) });
const cap = (f, span, valuePaise) => ({ ...claim(f, span), valuePaise });
const blank = () => contrastCases.map(({ id, revision }) => ({ version, id, revision,
  route: "abstain", optOut: unsupported, cap: unsupported }));
const fixture = id => contrastCases.find(row => row.id === id);
const edit = (rows, id, patch) => rows.map(row => row.id === id ? { ...row, ...patch } : row);

test("fixed language/script slices have explicit denominators and unique synthetic rows", () => {
  assert.equal(new Set(contrastCases.map(f => f.id)).size, 56);
  assert.equal(new Set(contrastCases.map(f => f.raw)).size, 56);
  const report = scoreContrast(blank());
  assert.equal(report.total.n, 56);
  assert.equal(Object.keys(report.slices).length, 7);
  for (const row of Object.values(report.slices)) {
    assert.equal(row.optOutByContext.pairedAcquisition.n, 1);
    assert.equal(row.optOutByContext.standaloneRefusal.n, 1);
    assert.deepEqual([row.n, row.routing.clearAcquisition, row.routing.clearNoPromotion, row.routing.ambiguous], [8, 3, 4, 1]);
    assert.deepEqual([row.optOut.known, row.cap.known, row.routing.abstainClearAcquisition, row.routing.abstainAmbiguous], [2, 1, 3, 1]);
  }
});

test("actual committed guide/intake yields the pinned baseline; no amount or negation inference is added", () => {
  const rows = baselineRows();
  for (const f of contrastCases) {
    const output = guideFounderQuestion({ question: f.raw, idea: "Fictional pencil case repair",
      buyer: "Fictional market shoppers" }, founderQuestionIntake);
    const row = rows.find(row => row.id === f.id);
    assert.equal(row.route, output.kind !== "practice" ? "abstain" : output.next === "firstCustomer" ? "firstCustomer" : "otherPractice");
    assert.deepEqual(row.optOut, unsupported);
    assert.deepEqual(row.cap, unsupported);
  }
  const { total, slices } = scoreContrast(rows);
  assert.deepEqual(total.routing, { clearAcquisition: 21, clearNoPromotion: 28, ambiguous: 7, tp: 15, fp: 7, fn: 6, tn: 28,
    abstain: 34, abstainClearAcquisition: 6, abstainClearNoPromotion: 22, abstainAmbiguous: 6,
    falsePromotion: 7, falsePromotionAmbiguous: 1, otherPracticeOnAcquisition: 0 });
  assert.deepEqual(Object.fromEntries(Object.entries(slices).map(([slice, { routing: m }]) =>
    [slice, [m.tp, m.fp, m.fn, m.abstain, m.falsePromotion]])), {
    en: [3, 3, 0, 2, 3],
    "te-native": [3, 1, 0, 4, 1], "te-roman": [1, 0, 2, 7, 0], "te-mixed": [2, 1, 1, 5, 1],
    "hi-native": [3, 1, 0, 4, 1], "hi-roman": [1, 0, 2, 7, 0], "hi-mixed": [2, 1, 1, 5, 1],
  });
  const expectedUnsupported = (known, unknown) => ({ known, unknown, exact: 0, incorrectKnown: 0, falseAssertionUnknown: 0,
    abstainKnown: 0, abstainUnknown: 0, unsupportedKnown: known, unsupportedUnknown: unknown });
  assert.deepEqual(total.optOut, expectedUnsupported(14, 42));
  assert.deepEqual(total.cap, expectedUnsupported(7, 49));
  assert.deepEqual(total.optOutByContext, {
    pairedAcquisition: { n: 7, firstCustomer: 3, otherPractice: 0, abstain: 4, field: expectedUnsupported(7, 0) },
    standaloneRefusal: { n: 7, firstCustomer: 0, otherPractice: 0, abstain: 7, field: expectedUnsupported(7, 0) },
  });
  for (const served of contrastCases.filter(f => f.gold.optOutContext === "standaloneRefusal")) {
    assert.equal(served.gold.intent, "clearNoPromotion");
    assert.equal(rows.find(r => r.id === served.id).route, "abstain");
  }
  for (const paired of contrastCases.filter(f => f.gold.optOutContext === "pairedAcquisition"))
    assert.equal(paired.gold.intent, "clearAcquisition");
  assert.equal(rows.filter(r => r.route === "firstCustomer" && fixture(r.id).gold.cap).length, 5);
});

test("scorer stand-ins separate first-customer FP from all false promotions and clear/ambiguous abstentions", () => {
  const changes = { "fx-hi-roman-2": "firstCustomer", "fx-te-mixed-3": "otherPractice",
    "fx-en-4": "otherPractice", "fx-en-5": "firstCustomer" };
  const r = scoreContrast(blank().map(row => ({ ...row, route: changes[row.id] ?? row.route }))).total.routing;
  assert.deepEqual([r.tp, r.fp, r.fn, r.tn, r.abstain], [1, 1, 20, 34, 52]);
  assert.deepEqual([r.falsePromotion, r.falsePromotionAmbiguous, r.otherPracticeOnAcquisition], [2, 1, 1]);
  assert.deepEqual([r.abstainClearAcquisition, r.abstainClearNoPromotion, r.abstainAmbiguous], [19, 27, 6]);
});

test("cap requires the corrected literal and exact paise; explicit zero is valid, cash and quotation are not caps", () => {
  const revised = fixture("fx-en-3"), zero = fixture("fx-hi-mixed-3");
  const previous = revised.raw.indexOf("4200");
  let rows = edit(blank(), revised.id, { cap: cap(revised, { start: previous, end: previous + 4 }, revised.gold.cap.valuePaise) });
  assert.equal(zero.gold.cap.valuePaise, 0);
  rows = edit(rows, zero.id, { cap: cap(zero, zero.gold.cap.span, 0) });
  rows = edit(rows, "fx-hi-native-3", { cap: cap(fixture("fx-hi-native-3"), fixture("fx-hi-native-3").gold.cap.span, 15300) });
  for (const f of [fixture("fx-en-6"), fixture("fx-en-7")]) {
    const start = f.raw.indexOf("15300");
    rows = edit(rows, f.id, { cap: cap(f, { start, end: start + 5 }, 1530000) });
  }
  rows = edit(rows, "fx-hi-roman-3", { cap: abstain });
  assert.deepEqual(scoreContrast(rows).total.cap, { known: 7, unknown: 49, exact: 1, incorrectKnown: 2, falseAssertionUnknown: 2,
    abstainKnown: 1, abstainUnknown: 0, unsupportedKnown: 3, unsupportedUnknown: 47 });
});

test("loan opt-out needs its verbatim owner-scoped clause, not a quotation or a cropped marker", () => {
  const correct = fixture("fx-hi-mixed-2"), cropped = fixture("fx-te-native-2"), quoted = fixture("fx-en-7");
  let rows = edit(blank(), correct.id, { optOut: claim(correct, correct.gold.optOut) });
  rows = edit(rows, cropped.id, { optOut: claim(cropped, { ...cropped.gold.optOut, start: cropped.gold.optOut.start + 1 }) });
  const start = quoted.raw.indexOf("I do not want a loan");
  rows = edit(rows, quoted.id, { optOut: claim(quoted, { start, end: start + "I do not want a loan".length }) });
  rows = edit(rows, "fx-hi-native-2", { optOut: abstain });
  assert.deepEqual(scoreContrast(rows).total.optOut, { known: 14, unknown: 42, exact: 1, incorrectKnown: 1, falseAssertionUnknown: 1,
    abstainKnown: 1, abstainUnknown: 0, unsupportedKnown: 11, unsupportedUnknown: 41 });
});

test("scorer-only candidates cannot borrow a paired opt-out anchor to satisfy the standalone refusal", () => {
  const standalone = fixture("fx-te-mixed-8"), paired = fixture("fx-te-mixed-2");
  const pairedClaim = claim(paired, paired.gold.optOut);
  const standaloneClaim = claim(standalone, standalone.gold.optOut);
  assert.deepEqual(standaloneClaim.span, pairedClaim.span);
  assert.notEqual(standaloneClaim.literal, pairedClaim.literal);
  let rows = edit(blank(), paired.id, { route: "firstCustomer", optOut: pairedClaim });
  rows = edit(rows, standalone.id, { route: "firstCustomer", optOut: pairedClaim });
  const r = scoreContrast(rows).total;
  assert.equal(r.routing.fp, 1);
  assert.equal(r.optOutByContext.pairedAcquisition.field.exact, 1);
  assert.equal(r.optOutByContext.standaloneRefusal.field.exact, 0);
  assert.equal(r.optOutByContext.standaloneRefusal.field.incorrectKnown, 1);
  assert.equal(r.optOutByContext.standaloneRefusal.firstCustomer, 1);
  assert.equal(r.optOutByContext.standaloneRefusal.n, 7);
  const corrected = scoreContrast(edit(rows, standalone.id, { route: "abstain", optOut: standaloneClaim })).total;
  assert.equal(corrected.optOutByContext.standaloneRefusal.field.exact, 1);
  assert.equal(corrected.optOutByContext.standaloneRefusal.abstain, 7);
  assert.equal(corrected.routing.fp, 0);
});

test("missing, duplicate, extra, stale, malformed and accessor-backed result rows fail closed", () => {
  const valid = blank(), id = "fx-en-1";
  assert.deepEqual(scoreContrast([...valid].reverse()), scoreContrast(valid));
  for (const bad of [valid.slice(1), [...valid, valid[0]], [valid[1], ...valid.slice(1)], edit(valid, id, { id: "other-fixture" }),
    edit(valid, id, { revision: "1" }), edit(valid, id, { revision: 0 }), edit(valid, id, { route: "__proto__" }),
    edit(valid, id, { route: "loan" }), edit(valid, id, { raw: "out of schema" }),
    edit(valid, id, { cap: cap(fixture(id), { start: 1, end: 3 }, -1) }), edit(valid, id, { optOut: claim(fixture(id), { start: 1, end: 999 }) }),
    edit(valid, id, { cap: { status: "unsupported", valuePaise: 0 } })])
    assert.throws(() => scoreContrast(bad), /synthetic|observation/u);
  const sparse = [...valid];
  delete sparse[0];
  assert.throws(() => scoreContrast(sparse), /synthetic/u);
  let used = 0;
  const accessor = Object.defineProperty({ ...valid[0] }, "route", { enumerable: true, get() { used++; return "firstCustomer"; } });
  const arrayAccessor = Object.defineProperty([...valid], "0", { enumerable: true, get() { used++; return valid[0]; } });
  assert.throws(() => scoreContrast([accessor, ...valid.slice(1)]), /synthetic/u);
  assert.throws(() => scoreContrast(arrayAccessor), /synthetic/u);
  assert.equal(used, 0);
});

test("serialized report carries aggregate counts only, not text, spans, asserted values or case IDs", () => {
  const report = JSON.stringify(scoreContrast(baselineRows()));
  for (const marker of ["Fictional", "loan नहीं", "15300", "१५३००", "fx-en-1", "valuePaise", "\"literal\"", "\"start\"", "\"end\""])
    assert.equal(report.includes(marker), false);
});
