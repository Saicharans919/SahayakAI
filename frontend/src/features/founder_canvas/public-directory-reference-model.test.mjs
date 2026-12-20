import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assessDirectoryReference as assess } from "./public-directory-reference-model.ts";

const scope = Object.freeze({
  subject: "industries_office_source", state: "telangana", district: "hyderabad",
  placeRole: "operation", districtConfirmed: true, locale: "te",
});
const boundary = Object.freeze({ mode: "internal_review", audience: "adult", access: "open" });
const date = "2026-12-20";
const url = "https://hyderabad.telangana.gov.in/economy/";
const id = "hyderabad_dic_contact";
const result = reason => ({ kind: "source_to_check", status: "unavailable", reason });

// Exercise dates with separate, purely invented values. No such date is
// attributed to the named source, and even this fixture cannot return a link.
const fixture = Object.freeze({
  record_id: id, revision: 1, claim_key: id, assertion_code: id,
  topic: "business_support", state: "telangana", district: "hyderabad",
  source_url: url, checked_on: "2099-01-02", review_by: "2099-02-02",
  published_on: "2099-01-01", withdrawn: false, available_locales: ["te", "hi", "en"],
});
const fixtureDate = "2099-01-03";
const check = (changes, asOf = fixtureDate) => assess(scope, boundary, asOf, [{ ...fixture, ...changes }]);

test("the intended off-build checks never resolve a reference, including valid synthetic metadata", () => {
  for (const locale of ["te", "hi", "en"]) {
    assert.deepEqual(assess({ ...scope, locale }, boundary, fixtureDate, [fixture]), result("release_unavailable"));
  }
  assert.deepEqual(assess(scope, boundary, date), result("source_missing"));
  assert.deepEqual(assess(scope, boundary, date, null), result("source_incompatible"));
});

test("protected, helper, unknown and locked states stop before evidence inspection", () => {
  const poison = new Proxy([], { get() { assert.fail("must not inspect candidate data"); } });
  for (const context of [
    null, {}, { ...boundary, mode: "production" }, { ...boundary, access: "locked" },
    { ...boundary, audience: "child" }, { ...boundary, audience: "unresolved" },
    { ...boundary, audience: "helper" }, { ...boundary, audience: "adult_guest" },
  ]) assert.deepEqual(assess(scope, context, date, poison), result("protected_or_closed"));
});

test("requires one exact explicit operating district, not metro, a PIN, delivery or other purpose", () => {
  for (const change of [
    { state: "" }, { state: "andhra_pradesh" }, { district: "Hyderabad" },
    { district: "hyderabad_metro" }, { district: "secunderabad" }, { district: "500032" },
    { placeRole: "sale" }, { placeRole: "delivery" }, { placeRole: "sourcing" },
    { placeRole: "" }, { districtConfirmed: false }, { districtConfirmed: "true" },
    { subject: "market_prices" }, { subject: "permit_rules" }, { subject: "loan_eligibility" },
    { note: "Synthetic raw founder question" },
  ]) assert.deepEqual(assess({ ...scope, ...change }, boundary, fixtureDate, [fixture]),
    result("district_role_unconfirmed"));
  assert.deepEqual(assess("Hyderabad", boundary, fixtureDate, [fixture]), result("district_role_unconfirmed"));
  assert.deepEqual(assess({ ...scope, get locale() { assert.fail("must not read an accessor"); } },
    boundary, fixtureDate, [fixture]), result("district_role_unconfirmed"));
});

test("locale is exact on both sides and never falls back", () => {
  for (const locale of [null, "", "TE", "te-IN", "ta", "kn"]) {
    assert.deepEqual(assess({ ...scope, locale }, boundary, fixtureDate, [fixture]), result("locale_unavailable"));
  }
  for (const list of [[], ["en", "hi"], ["te", "te"], ["te", "ta"], ["te", , "en"], "te"]) {
    assert.deepEqual(check({ available_locales: list }), result("locale_unavailable"));
  }
});

test("the allowlist is an exact URL and claim; input cannot carry private/contact data", () => {
  for (const source_url of [
    url.replace("https:", "http:"), url.replace(".gov.in", ".gov.in.invalid"), url + "?q=1",
    url + "#marker", url.slice(0, -1), url.replace("/economy/", "/other/"),
    url.replace("https://", "https://hyderabad.telangana.gov.in@"), "javascript:void(0)",
  ]) assert.deepEqual(check({ source_url }), result("source_incompatible"));
  for (const change of [
    { record_id: "udyam_portal" }, { revision: 2 }, { claim_key: "other" }, { assertion_code: "other" },
    { district: null }, { topic: "registration" }, { contact: "synthetic test data" },
    { translations: { en: "not accepted by this metadata contract" } },
  ]) assert.deepEqual(check(change), result("source_incompatible"));
});

test("withdrawal, ambiguous records and date boundaries do not revive a source", () => {
  assert.deepEqual(check({ withdrawn: true }), result("source_withdrawn"));
  assert.deepEqual(assess(scope, boundary, fixtureDate, [fixture, { ...fixture, revision: 2 }]),
    result("source_conflict"));
  assert.deepEqual(assess(scope, boundary, fixtureDate, [fixture, fixture]), result("source_conflict"));
  assert.deepEqual(check({}, "2099-01-02"), result("release_unavailable"));
  assert.deepEqual(check({}, "2099-02-02"), result("release_unavailable"));
  assert.deepEqual(check({}, "2099-01-01"), result("source_stale"));
  assert.deepEqual(check({}, "2099-02-03"), result("source_stale"));
  for (const bad of [null, "2099-02-29", "2099-2-02", "2099-02-02T01:02Z"]) {
    assert.deepEqual(check({}, bad), result("date_unavailable"));
  }
  assert.deepEqual(check({ published_on: undefined }), result("publication_missing"));
  for (const change of [
    { published_on: "2099-01-03" }, { published_on: "2099-02-30" }, { checked_on: "2099-02-02" },
    { review_by: "2099-01-01" },
  ]) assert.deepEqual(check(change), result("source_incompatible"));
});

test("repo snapshot yields only the one source's metadata; its checked date is not publication", () => {
  const snapshot = JSON.parse(readFileSync(new URL("../../../../policy_corpus/knowledge/guidance_v1.json", import.meta.url), "utf8"));
  assert.equal(snapshot.snapshot, "2026-12-19.1");
  const matches = snapshot.records.filter(record => record.record_id === id);
  assert.equal(matches.length, 1);
  const [{ record_id, revision, claim_key, assertion_code, topic, state, district, source_url,
    checked_on, review_by, translations, published_on, published, published_at, source_updated_on,
  }] = matches;
  assert.deepEqual({ record_id, revision, claim_key, assertion_code, topic, state, district, source_url,
    checked_on, review_by }, {
    record_id: id, revision: 1, claim_key: id, assertion_code: id, topic: "business_support",
    state: "telangana", district: "hyderabad", source_url: url,
    checked_on: "2026-12-19", review_by: "2027-03-19",
  });
  assert.deepEqual(Object.keys(translations).sort(), ["en", "hi", "te"]);
  assert.deepEqual([published_on, published, published_at, source_updated_on], Array(4).fill(undefined));

  // The corpus loader defines missing withdrawal as false. Only copy-key
  // presence is inspected here; no source copy is passed into or by the model.
  const metadata = { record_id, revision, claim_key, assertion_code, topic, state, district,
    source_url, checked_on, review_by, withdrawn: matches[0].withdrawn ?? false,
    available_locales: Object.keys(translations) };
  for (const locale of ["te", "hi", "en"]) {
    assert.deepEqual(assess({ ...scope, locale }, boundary, date, [metadata]), result("publication_missing"));
  }
});
