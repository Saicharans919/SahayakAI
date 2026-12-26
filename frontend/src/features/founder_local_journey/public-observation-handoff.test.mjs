import assert from "node:assert/strict";
import test from "node:test";
import { handoffPublicObservation } from "./public-observation-handoff.ts";

// Synthetic shapes only. These stand-ins do not establish reader identity,
// actual canonical locations, availability, prices, or a trusted release.
function example(change = {}) {
  const requested = {
    caseStamp: { version: "founder-local-case-v1", caseRef: "private-test-case", caseRevision: 7 },
    requestRevision: 3,
    releasePin: { ref: "mock-release", revision: 2 },
    observationPin: { ref: "mock-observation", revision: 4 },
    scope: {
      role: "sell", marketCode: "mock-market", sellingSiteCode: "mock-market-yard-a",
      channelCode: "mock-channel", commodityCode: "mock-commodity", gradeCode: "mock-grade",
      tradeDay: "2030-06-18", statistic: "modal",
      denominator: { quantity: 1, unitCode: "mock-unit" },
      appliesTo: { quantity: 20, unitCode: "mock-unit" },
    },
    ...change,
  };
  return requested;
}
function snapshotFor(asked = example()) {
  return {
    asOf: "2030-06-20",
    currentCase: structuredClone(asked.caseStamp),
    activeRequest: structuredClone(asked),
    release: {
      state: "published", pin: structuredClone(asked.releasePin), stewardReviewRef: "mock-steward-review",
      publishedOn: "2030-06-20", reviewedOn: "2030-06-20", reviewBy: "2030-06-22",
    },
    selection: {
      state: "present",
      record: {
        kind: "historicalMarketObservation",
        pin: structuredClone(asked.observationPin),
        releasePin: structuredClone(asked.releasePin),
        publisherRef: "mock-publisher", documentRef: "mock-document",
        scope: structuredClone(asked.scope),
        publishedOn: "2030-06-19", reviewedOn: "2030-06-19", reviewBy: "2030-06-22",
      },
    },
  };
}
const off = (actual, reason) => assert.deepEqual(actual, { state: "unavailable", reason });
const ask = (input, snapshot = snapshotFor(input)) => handoffPublicObservation(input, () => snapshot);

test("one exact historical selling record projects only frozen reference metadata, never an amount or private case ref", () => {
  const request = example(), snapshot = snapshotFor(request);
  const beforeRequest = structuredClone(request), beforeSnapshot = structuredClone(snapshot);
  let calls = 0;
  const result = handoffPublicObservation(request, (...args) => {
    assert.deepEqual(args, []);
    calls++;
    return snapshot;
  });
  assert.equal(calls, 1);
  assert.deepEqual(result, {
    state: "historicalScopeMatchOnly", caseRevision: 7, requestRevision: 3,
    releasePin: { ref: "mock-release", revision: 2 },
    observationPin: { ref: "mock-observation", revision: 4 },
    publisherRef: "mock-publisher", documentRef: "mock-document", scope: request.scope,
    publishedOn: "2030-06-19", reviewedOn: "2030-06-19", releaseReviewedOn: "2030-06-20", asOf: "2030-06-20",
  });
  assert.equal(JSON.stringify(result).includes(request.caseStamp.caseRef), false);
  assert.deepEqual(request, beforeRequest);
  assert.deepEqual(snapshot, beforeSnapshot);
  assert.notStrictEqual(result.scope, snapshot.selection.record.scope);
  assert.notStrictEqual(result.releasePin, snapshot.release.pin);
  for (const item of [result, result.releasePin, result.observationPin, result.scope,
    result.scope.denominator, result.scope.appliesTo]) assert.ok(Object.isFrozen(item));
  snapshot.selection.record.scope.appliesTo.quantity = 22;
  assert.equal(result.scope.appliesTo.quantity, 20);
  assert.throws(() => { result.scope.appliesTo.quantity = 22; }, TypeError);
  off(handoffPublicObservation(result, () => snapshot), "invalidRequest");
});

test("no current reader, a boolean-shaped token, or no independent snapshot does not allow handoff", () => {
  const requested = example();
  off(handoffPublicObservation(requested), "sourceReaderUnavailable");
  off(handoffPublicObservation(requested, { verified: true }), "sourceReaderUnavailable");
  off(handoffPublicObservation(requested, () => null), "currentStateUnavailable");
  off(handoffPublicObservation(requested, () => ({ verified: true })), "currentStateUnavailable");
  off(handoffPublicObservation(requested, () => { throw new Error("DO NOT ECHO"); }), "currentStateUnavailable");
});

test("role must explicitly be sell and all canonical IDs must be nonempty, canonical and resolved", () => {
  const base = example();
  for (const role of ["work", "source", "deliver", "buy", "", undefined]) {
    off(handoffPublicObservation({ ...base, scope: { ...base.scope, role } }), "invalidRequest");
  }
  for (const field of ["marketCode", "sellingSiteCode", "channelCode", "commodityCode", "gradeCode"]) {
    for (const bad of ["", "unknown", "not-applicable", "unresolved", "Mock-yard", "mock--yard", " raw place ", undefined]) {
      off(handoffPublicObservation({ ...base, scope: { ...base.scope, [field]: bad } }), "invalidRequest");
    }
  }
});

test("no market, site, channel, commodity, grade, date, alternate statistic or units substitution", () => {
  const changes = [
    ["marketCode", "other-market"], ["sellingSiteCode", "other-yard"], ["channelCode", "other-channel"],
    ["commodityCode", "other-commodity"], ["gradeCode", "other-grade"], ["tradeDay", "2030-06-17"],
    ["statistic", "maximum"], ["statistic", "minimum"], ["role", "source"],
    ["denominator", { quantity: 2, unitCode: "mock-unit" }],
    ["appliesTo", { quantity: 21, unitCode: "mock-unit" }],
  ];
  for (const [field, value] of changes) {
    const requested = example(), s = snapshotFor(requested);
    s.selection.record.scope[field] = value;
    off(ask(requested, s), "scopeMismatch");
  }
  const requested = example(), s = snapshotFor(requested);
  s.selection.record.scope.denominator.unitCode = "different-unit";
  s.selection.record.scope.appliesTo.unitCode = "different-unit";
  off(ask(requested, s), "scopeMismatch");
});

test("exact positive bounded denominator and applicable quantity; no inferred conversions or lot rescaling", () => {
  const base = example();
  for (const field of ["denominator", "appliesTo"]) {
    for (const quantity of [0, -1, 1.5, "20", NaN, Infinity, 501, undefined]) {
      const scope = { ...base.scope, [field]: { ...base.scope[field], quantity } };
      off(handoffPublicObservation({ ...base, scope }), "invalidRequest");
    }
  }
  off(handoffPublicObservation({ ...base, scope: { ...base.scope, appliesTo: { quantity: 20, unitCode: "other-unit" } } }),
    "invalidRequest");
  const scope = { ...base.scope, denominator: { quantity: 1, unitCode: "mock-unit" },
    appliesTo: { quantity: 500, unitCode: "mock-unit" } };
  assert.equal(ask(example({ scope })).state, "historicalScopeMatchOnly");
  scope.appliesTo.quantity = 1;
  assert.equal(ask(example({ scope })).state, "historicalScopeMatchOnly");
});

test("historical trade day cannot be replaced by the source publication, review day, or a device-relative token", () => {
  const base = example();
  for (const tradeDay of ["2030-06-20", "2030-06-21"]) {
    off(ask(example({ scope: { ...base.scope, tradeDay } })), "historicalDayRequired");
  }
  for (const tradeDay of ["today", "", "2030-06-2", "2030-02-29", "2030-04-31", "0000-01-01", null]) {
    off(handoffPublicObservation(example({ scope: { ...base.scope, tradeDay } })), "invalidRequest");
  }
  const leap = example({ scope: { ...base.scope, tradeDay: "2028-02-29" } });
  assert.equal(ask(leap).state, "historicalScopeMatchOnly");
  const s = snapshotFor(base);
  const onlyPublication = { ...s.selection.record.scope };
  delete onlyPublication.tradeDay;
  s.selection.record.scope = onlyPublication;
  off(ask(base, s), "scopeMismatch");
});

test("source publication, record review, release publication, release review and as-of chronology must agree", () => {
  const request = example();
  for (const [target, updates] of [
    ["record", { publishedOn: "2030-06-17" }],
    ["record", { reviewedOn: "2030-06-18" }],
    ["record", { reviewedOn: "2030-06-21" }],
    ["release", { publishedOn: "2030-06-18" }],
    ["release", { reviewedOn: "2030-06-19" }],
    ["release", { reviewedOn: "2030-06-21" }],
    ["release", { publishedOn: "2030-04-31" }],
  ]) {
    const s = snapshotFor(request);
    Object.assign(target === "release" ? s.release : s.selection.record, updates);
    off(ask(request, s), "reviewNotCurrent");
  }
  const invalidClock = snapshotFor(request);
  invalidClock.asOf = "today";
  off(ask(request, invalidClock), "currentStateUnavailable");
});

test("both review windows are required and evaluated at the supplied trusted civil day", () => {
  const requested = example(), boundary = snapshotFor(requested);
  boundary.asOf = "2030-06-22";
  assert.equal(ask(requested, boundary).state, "historicalScopeMatchOnly");
  boundary.asOf = "2030-06-23";
  off(ask(requested, boundary), "reviewNotCurrent");
  for (const target of ["release", "record"]) {
    const snapshot = snapshotFor(requested);
    (target === "release" ? snapshot.release : snapshot.selection.record).reviewBy = "2030-06-19";
    off(ask(requested, snapshot), "reviewNotCurrent");
  }
});

test("missing, conflicting, pending and subsequently withdrawn source disposition never returns reference material", () => {
  const requested = example();
  let snapshot = snapshotFor(requested);
  let reads = 0;
  const reader = () => { reads++; return snapshot; };
  const historical = handoffPublicObservation(requested, reader);
  assert.equal(historical.state, "historicalScopeMatchOnly");
  for (const state of ["missing", "conflict", "pending", "withdrawn"]) {
    snapshot = { ...snapshot, selection: { state } };
    off(handoffPublicObservation(requested, reader), state);
  }
  assert.equal(reads, 5);
  for (const state of ["conflict", "pending", "withdrawn"]) {
    const source = snapshotFor(requested);
    source.release.state = state;
    off(ask(requested, source), state);
  }
  const sourceGone = snapshotFor(requested);
  sourceGone.release = null;
  off(ask(requested, sourceGone), "missing");
});

test("record and release references and revisions are independently pinned to the current selection", () => {
  const requested = example();
  for (const badPin of [
    { ref: "other-record", revision: 4 }, { ref: "mock-observation", revision: 5 },
  ]) {
    const s = snapshotFor(requested);
    s.selection.record.pin = badPin;
    off(ask(requested, s), "observationChanged");
  }
  const otherRelease = snapshotFor(requested);
  otherRelease.selection.record.releasePin = { ref: "mock-release", revision: 1 };
  off(ask(requested, otherRelease), "observationChanged");
  for (const badPin of [
    { ref: "other-release", revision: 2 }, { ref: "mock-release", revision: 3 },
  ]) {
    const s = snapshotFor(requested);
    s.release.pin = badPin;
    off(ask(requested, s), "releaseChanged");
  }
});

test("a case revision edit or a different case with the same revision rejects an old binding", () => {
  const original = example();
  for (const update of [{ caseRevision: 8 }, { caseRef: "another-private-case" }]) {
    const snapshot = snapshotFor(original);
    Object.assign(snapshot.currentCase, update);
    off(ask(original, snapshot), "caseChanged");
  }
});

test("latest release, even valid, cannot revive a stale case or rebind a prior request", () => {
  const old = example(), oldSnapshot = snapshotFor(old);
  const latest = example({
    caseStamp: { ...old.caseStamp, caseRevision: 8 },
    requestRevision: 4, releasePin: { ...old.releasePin, revision: 3 },
    observationPin: { ...old.observationPin, revision: 5 },
  });
  const fresh = snapshotFor(latest);
  off(ask(old, fresh), "caseChanged");
  off(ask({ ...old, releasePin: latest.releasePin, observationPin: latest.observationPin }, fresh), "caseChanged");
  off(ask({ ...old, caseStamp: latest.caseStamp, releasePin: latest.releasePin, observationPin: latest.observationPin },
    fresh), "requestChanged");
  const repinned = { ...old, releasePin: latest.releasePin, observationPin: latest.observationPin };
  oldSnapshot.release = fresh.release;
  oldSnapshot.selection = fresh.selection;
  off(ask(repinned, oldSnapshot), "requestChanged");
  assert.equal(ask(latest, fresh).state, "historicalScopeMatchOnly");
});

test("same revision numbers with changed quantity or cleared active request are not current", () => {
  const original = example();
  const candidate = { ...original, scope: { ...original.scope, appliesTo: { ...original.scope.appliesTo, quantity: 21 } } };
  off(ask(candidate, snapshotFor(original)), "requestChanged");
  const s = snapshotFor(original);
  s.activeRequest = null;
  off(ask(original, s), "requestChanged");
});

test("positive safe integer revision and typed canonical pins are mandatory", () => {
  const base = example();
  for (const bad of [0, -1, 1.25, Infinity, "7", Number.MAX_SAFE_INTEGER + 1]) {
    off(handoffPublicObservation({ ...base, requestRevision: bad }), "invalidRequest");
    off(handoffPublicObservation({ ...base, caseStamp: { ...base.caseStamp, caseRevision: bad } }), "invalidRequest");
    off(handoffPublicObservation({ ...base, releasePin: { ...base.releasePin, revision: bad } }), "invalidRequest");
    off(handoffPublicObservation({ ...base, observationPin: { ...base.observationPin, revision: bad } }), "invalidRequest");
  }
});

test("private and out-of-contract fields, pasted source links and property getters never become output", () => {
  const requested = example();
  off(handoffPublicObservation({ ...requested, founderWords: "PRIVATE FIELD" }), "invalidRequest");
  const bad = snapshotFor(requested);
  bad.selection.record.amountPaise = 500;
  off(ask(requested, bad), "currentStateUnavailable");
  const link = snapshotFor(requested);
  link.selection.record.documentRef = "https://example.invalid/";
  off(ask(requested, link), "currentStateUnavailable");
  let getters = 0;
  const polluted = { ...requested };
  Object.defineProperty(polluted, "scope", {
    enumerable: true, get() { getters++; return requested.scope; },
  });
  off(handoffPublicObservation(polluted), "invalidRequest");
  assert.equal(getters, 0);
});
