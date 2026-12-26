import assert from "node:assert/strict";
import test from "node:test";
import { checkSellingLiteral, reviewSellingEvidenceNeed, sellingEvidenceNeedVersion } from "./selling-evidence-need.ts";

const fakeReport = { dayKind: "trading", tradeDay: "2032-02-29", asOfDay: "2032-02-29", asOfStatus: "confirmed", market: "  Mixed मंडी సంత  ", commodity: "Sample maize",
  form: "dry", grade: "Grade 2", unit: "quintal", statistic: "modal", sameRow: "same" };
const fakeBuyer = { sellingArea: "Possible selling area", offer: "Sample dry maize", unit: "sealed basket",
  payment: "later", deductions: "noneStated", collection: "buyerPickup" };
const ask = (field, issue = "missing", reason) => ({ state: "ask", field, issue, ...(reason ? { reason } : {}) });
const review = (kind, draft, withheld) =>
  reviewSellingEvidenceNeed(kind, draft, { checkingDay: "2032-02-29", withheld });

test("an exact historical need is founder stated, not a price, public record, or canonical place", () => {
  for (const statistic of ["min", "max", "modal"]) {
    const result = review("wholesale", { ...fakeReport, statistic });
    assert.deepEqual(result, { state: "noReviewedRecord", need: {
      version: sellingEvidenceNeedVersion, purpose: "privatePaperCheck", provenance: "founderRequestedScope",
      publicEvidence: "noneAdmitted", claim: "historicalWholesaleReport", tradeDay: "2032-02-29", asOfDay: "2032-02-29", market: fakeReport.market,
      commodity: "Sample maize", form: "dry", grade: "Grade 2", unit: "quintal", statistic,
    } });
    assert.equal(Object.isFrozen(result.need), true);
  }
});

test("trade day, not posting day, calendar validity, exact statistic, and a single compatible row are indispensable", () => {
  for (const [changes, field, kind] of [
    [{ dayKind: "", market: "" }, "dayKind", "missing"], [{ dayKind: "posted" }, "dayKind", "conflict"],
    [{ tradeDay: "" }, "tradeDay", "missing"], [{ tradeDay: "2031-02-29" }, "tradeDay", "conflict"],
    [{ tradeDay: "0000-02-29" }, "tradeDay", "conflict"], [{ tradeDay: "2032-02-29T10:01" }, "tradeDay", "conflict"],
    [{ grade: "", unit: "" }, "grade", "missing"], [{ statistic: "average" }, "statistic", "conflict"],
    [{ sameRow: "different" }, "sameRow", "conflict"], [{ sameRow: "unsure" }, "sameRow", "missing"],
  ]) assert.deepEqual(review("wholesale", { ...fakeReport, ...changes }), ask(field, kind));
});

test("trade day cannot follow the confirmed historical as-of day, and neither can outrun the injected local day", () => {
  assert.deepEqual(review("wholesale", { ...fakeReport, asOfDay: "" }), ask("asOfDay"));
  assert.deepEqual(review("wholesale", { ...fakeReport, asOfDay: "2032-02-30" }), ask("asOfDay", "conflict"));
  assert.deepEqual(review("wholesale", { ...fakeReport, asOfStatus: "unsure" }), ask("asOfStatus"));
  assert.deepEqual(review("wholesale", { ...fakeReport, asOfDay: "2032-02-28" }),
    ask("tradeDay", "conflict", "tradeAfterAsOf"));
  assert.deepEqual(review("wholesale", { ...fakeReport, tradeDay: "2032-03-01", asOfDay: "2032-03-02" }),
    ask("asOfDay", "conflict", "asOfInFuture"));
  assert.deepEqual(review("wholesale", { ...fakeReport, tradeDay: "2032-03-01" }),
    ask("tradeDay", "conflict", "tradeAfterAsOf"));
  for (const checkingDay of [undefined, null, "2032-02-30", "2032-02-29T23:00:00Z", "", 20320229]) {
    assert.deepEqual(reviewSellingEvidenceNeed("wholesale", fakeReport, { checkingDay }),
      ask("asOfDay", "missing", "checkingDayUnavailable"));
  }
  const historical = review("wholesale", { ...fakeReport, tradeDay: "2032-02-27", asOfDay: "2032-02-28" });
  assert.equal(historical.state, "noReviewedRecord");
  assert.equal(historical.need.asOfDay, "2032-02-28");
  assert.equal(Object.hasOwn(historical.need, "checkingDay"), false);
  assert.equal(reviewSellingEvidenceNeed("buyerTerms", fakeBuyer).state, "noReviewedRecord");
});

test("buyer terms are a separate prospective scope, not a wholesale report or payment assurance", () => {
  const actual = review("buyerTerms", fakeBuyer);
  assert.equal(actual.state, "noReviewedRecord");
  assert.deepEqual(actual.need, { version: sellingEvidenceNeedVersion, purpose: "privatePaperCheck", provenance: "founderRequestedScope",
    publicEvidence: "noneAdmitted", claim: "prospectiveBuyerTerms", ...fakeBuyer });
  assert.deepEqual(review("buyerTerms", { ...fakeBuyer, payment: "unsure", deductions: "" }), ask("payment"));
  assert.deepEqual(review("buyerTerms", { ...fakeBuyer, deductions: "unsure" }), ask("deductions"));
  assert.deepEqual(review("buyerTerms", { ...fakeBuyer, collection: "unsure" }), ask("collection"));
  assert.deepEqual(review("buyerTerms", { ...fakeBuyer, tradeDay: "2032-02-29" }), ask("scope", "conflict"));
  assert.deepEqual(review("wholesale", fakeBuyer), ask("scope", "conflict"));
});

test("scope is closed and does not read forged getters, unsafe literals, amounts, or source-like fields", () => {
  for (const patch of [{ marketId: "1" }, { publicEvidence: "verified" }, { amount: "90" }, { question: "show private text" },
    { sellerNumber: "050001" }, { datePosted: "2032-02-29" }]) {
    assert.deepEqual(review("wholesale", { ...fakeReport, ...patch }), ask("scope", "conflict"));
  }
  let read = false;
  const record = { ...fakeReport, get market() { read = true; return "not a data field"; } };
  assert.deepEqual(review("wholesale", record), ask("scope", "conflict"));
  assert.equal(read, false);
  for (const market of ["Sample +00 000-777-1234", "Sample market fixture.test", "fixture@example.test", "Market ₹123",
    "Market Rs 650", "https://fixture.test", "Market \u202e test"]) {
    assert.deepEqual(review("wholesale", { ...fakeReport, market }), ask("market", "withheld"));
  }
  assert.deepEqual(checkSellingLiteral("grade", "  Grade 2  "), { ok: true, value: "  Grade 2  " });
  assert.deepEqual(review("wholesale", fakeReport, new Set(["form"])), ask("form", "withheld"));
  assert.deepEqual(review("neverSelected", fakeReport), ask("scope"));
});
