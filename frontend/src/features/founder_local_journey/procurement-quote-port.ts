import { matchQuoteScopes } from "../founder_canvas/written-quote-model.ts";
import { checkCaseDay } from "./case-packet.ts";
import type { ConfirmedPurchase, IndependentlyStewardedQuoteReader, StewardedQuoteSnapshot } from "./reviewed-cost-line.ts";

// Production deliberately has no authorized source. There is no runtime
// discovery, browser persistence, global registration or provider request.
export const currentProcurementQuoteReader: IndependentlyStewardedQuoteReader | undefined = undefined;

// A sealed local fixture port is for the synthetic practice/review harness.
// Its records are not public evidence, real supplier offers, or trusted keys.
// A future real steward needs separate authority, source lineage and rights.
export type FixtureQuoteRecord = Omit<StewardedQuoteSnapshot, "request">;
export type FixtureQuotePort = Readonly<{
  kind: "syntheticFixture";
  read: IndependentlyStewardedQuoteReader;
  subscribe: (notify: () => void) => () => void;
  getRevision: () => number;
  withdraw: (sourceRef: string) => void;
  advanceObservedDay: (day: string) => boolean;
}>;
const issuedPorts = new WeakSet<FixtureQuotePort>();
const validDay = (day: string) => !!day && checkCaseDay(day) !== "invalid";
const fixtureRef = (ref: string) => /^fixture-[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(ref);

function immutableData(value: unknown): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype)
    throw new Error("Fixture quote records require plain data.");
  const result: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || key === "__proto__" || !desc?.enumerable || !("value" in desc))
      throw new Error("Fixture quote records require own data fields.");
    result[key] = immutableData(desc.value);
  }
  return Object.freeze(result);
}

export function createFixtureQuotePort(input: readonly FixtureQuoteRecord[], initialObservedDay: string): FixtureQuotePort {
  if (!validDay(initialObservedDay)) throw new Error("Fixture observation day is required.");
  const records = Object.freeze(input.map(record => immutableData(record) as FixtureQuoteRecord));
  // Fixture-only identifiers prevent accidental labelling of a real source.
  if (records.some(record => !fixtureRef(record.sourceRef) || !fixtureRef(record.releaseRef)))
    throw new Error("Fixture quote identifiers are required.");

  const listeners = new Set<() => void>();
  const withdrawn = new Set<string>();
  let day = initialObservedDay;
  let revision = 0;
  function publish() {
    revision++;
    for (const notify of [...listeners]) notify();
  }
  const read = ((request: ConfirmedPurchase) => {
    try {
      // Conflicting exact records cannot be ranked into a winner.
      const candidates = records.filter(record => record.role === request.role && record.asOf === request.asOf &&
        matchQuoteScopes(request.scope, record.quoteScope).state === "match");
      if (candidates.length !== 1) return undefined;
      const record = candidates[0]!;
      if (record.state !== "reviewed" || record.permission !== "approvedForReuse" || withdrawn.has(record.sourceRef) ||
          ![record.asOf, record.reviewedOn, record.reviewBy, record.terms.issued, record.terms.validThrough].every(validDay) ||
          record.reviewedOn > day || record.terms.issued > day || record.asOf > day ||
          day > record.reviewBy || day > record.terms.validThrough) return undefined;
      // Return a fresh immutable binding, not a quote inferred from the request.
      // checkReviewedPurchase still validates the exact schema and economics.
      return Object.freeze({ ...record, request });
    } catch { return undefined; }
  }) as IndependentlyStewardedQuoteReader;
  const port: FixtureQuotePort = Object.freeze({
    kind: "syntheticFixture", read, getRevision: () => revision,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    withdraw(sourceRef: string) {
      if (!withdrawn.has(sourceRef)) { withdrawn.add(sourceRef); publish(); }
    },
    advanceObservedDay(next: string) {
      // A backward/invalid clock does not resurrect a withdrawn/expired source.
      if (!validDay(next) || next < day) return false;
      if (next !== day) { day = next; publish(); }
      return true;
    },
  });
  issuedPorts.add(port);
  return port;
}

export function localFixtureQuotePort(value?: FixtureQuotePort): FixtureQuotePort | undefined {
  return value && issuedPorts.has(value) ? value : undefined;
}
