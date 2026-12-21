import { checkCaseDay, type PlaceRole } from "./case-packet.ts";

// Disconnected synthetic contract test: no app caller, authority issuer,
// resolver, I/O, or real records. A supplied fixture marker is not trust.
const roleFor = {
  civilJurisdiction: "work",
  postalRouting: "deliver",
  destinationServiceability: "deliver",
} as const satisfies Record<string, PlaceRole>;

type Purpose = keyof typeof roleFor;

const sourceFor = {
  civilJurisdiction: "fixtureCivilRegister",
  postalRouting: "fixturePostalDirectory",
  destinationServiceability: "fixtureDestinationMatrix",
} as const satisfies Record<Purpose, string>;

type FixtureCode = `fixture-${string}`;
type Canonical = Readonly<{ kind: "canonical"; stateKey: FixtureCode; cityKey: FixtureCode; localityKey: FixtureCode }>;
type PlaceSelection = Canonical | Readonly<{ kind: "cityOnly"; cityKey: FixtureCode }>;
type Request = Readonly<{
  purpose: Purpose;
  place: PlaceSelection;
  asOf: string | null;
  serviceKey: FixtureCode | null;
}>;

const boundary = Object.freeze({
  runtime: "disconnectedFixtureOnly", evidence: "noneAdmitted", eligibility: "notEvaluated",
} as const);

type UnavailableReason = "invalidRequest" | "invalidFixture" | "noCurrentFixture" | "overlappingFixtures";
export type GeographyFixtureResult = typeof boundary & (
  | Readonly<{ state: "clarifyPlace"; askFor: "stateAndSmallerLocality" }>
  | Readonly<{ state: "clarifyDate"; askFor: "explicitCivilDay" }>
  | Readonly<{ state: "unavailable"; reason: UnavailableReason }>
  | Readonly<{ state: "syntheticMatch"; purpose: "civilJurisdiction"; jurisdictionKey: FixtureCode }>
  | Readonly<{ state: "syntheticMatch"; purpose: "postalRouting"; routingKey: FixtureCode }>
  | Readonly<{ state: "syntheticMatch"; purpose: "destinationServiceability" }>
);

const unavailable = (reason: UnavailableReason): GeographyFixtureResult =>
  Object.freeze({ ...boundary, state: "unavailable", reason });

function data(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (value === null || typeof value !== "object") return null;
  const prototype = Object.getPrototypeOf(value);
  if ((prototype !== Object.prototype && prototype !== null) || Reflect.ownKeys(value).length !== keys.length) return null;
  const copy: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(value, key);
    if (!field?.enumerable || !Object.hasOwn(field, "value")) return null;
    copy[key] = field.value;
  }
  return copy;
}

function rows(value: unknown): unknown[] | null {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return null;
  const size = Object.getOwnPropertyDescriptor(value, "length")?.value;
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0 || size > 32 ||
      Reflect.ownKeys(value).length !== size + 1) return null;
  const copy: unknown[] = [];
  for (let i = 0; i < size; i++) {
    const field = Object.getOwnPropertyDescriptor(value, String(i));
    if (!field?.enumerable || !Object.hasOwn(field, "value")) return null;
    copy.push(field.value);
  }
  return copy;
}

const fixtureCode = (value: unknown): value is FixtureCode =>
  typeof value === "string" && value.length <= 48 && value.trim() === value && /^fixture-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(value);
const civilDay = (value: unknown): value is string =>
  typeof value === "string" && value.length === 10 && checkCaseDay(value) !== "invalid";

function readPlace(value: unknown): PlaceSelection | null {
  const city = data(value, ["kind", "cityKey"]);
  if (city?.kind === "cityOnly" && fixtureCode(city.cityKey)) return { kind: "cityOnly", cityKey: city.cityKey };
  const place = data(value, ["kind", "stateKey", "cityKey", "localityKey"]);
  return place?.kind === "canonical" && fixtureCode(place.stateKey) &&
    fixtureCode(place.cityKey) && fixtureCode(place.localityKey)
    ? { kind: "canonical", stateKey: place.stateKey, cityKey: place.cityKey, localityKey: place.localityKey }
    : null;
}

function readRequest(value: unknown): Request | null {
  const baseFields = ["mode", "purpose", "role", "place", "asOf"];
  const request = data(value, baseFields) ?? data(value, [...baseFields, "serviceKey"]);
  if (!request || request.mode !== "fixtureOnly" || typeof request.purpose !== "string" ||
      !Object.hasOwn(roleFor, request.purpose)) return null;
  const purpose = request.purpose as Purpose;
  if (request.role !== roleFor[purpose] || (request.asOf !== null && !civilDay(request.asOf))) return null;
  const place = readPlace(request.place);
  if (!place) return null;
  const key = request.serviceKey;
  if (purpose === "destinationServiceability") {
    return fixtureCode(key) ? { purpose, place, asOf: request.asOf, serviceKey: key } : null;
  }
  return Object.hasOwn(request, "serviceKey") ? null : { purpose, place, asOf: request.asOf, serviceKey: null };
}

const outputKey = {
  civilJurisdiction: "jurisdictionKey",
  postalRouting: "routingKey",
  destinationServiceability: "serviceKey",
} as const satisfies Record<Purpose, string>;

export function checkGeographyFixture(request: unknown, fixture: unknown): GeographyFixtureResult {
  let asked: Request | null;
  try {
    asked = readRequest(request);
  } catch {
    return unavailable("invalidRequest");
  }
  if (!asked) return unavailable("invalidRequest");
  try {
    // Never use a fixture, postal code, route or guess to fill missing civil detail.
    if (asked.place.kind === "cityOnly")
      return Object.freeze({ ...boundary, state: "clarifyPlace", askFor: "stateAndSmallerLocality" });
    if (asked.asOf === null)
      return Object.freeze({ ...boundary, state: "clarifyDate", askFor: "explicitCivilDay" });

    const set = data(fixture, ["mode", "purpose", "source", "review", "rows"]);
    if (!set || set.mode !== "fixtureOnly" || set.purpose !== asked.purpose ||
        set.source !== sourceFor[asked.purpose] || set.review !== "fixtureReviewed") return unavailable("invalidFixture");
    const records = rows(set.rows);
    if (!records) return unavailable("invalidFixture");

    const { purpose, place, asOf, serviceKey } = asked;
    const key = outputKey[purpose];
    let matchCount = 0;
    let matchedKey: FixtureCode | null = null;
    for (const raw of records) {
      const record = data(raw, ["place", "effectiveFrom", "effectiveUntil", key]);
      if (!record) return unavailable("invalidFixture");
      const area = readPlace(record.place), result = record[key];
      const from = record.effectiveFrom, until = record.effectiveUntil;
      if (!area || area.kind !== "canonical" || !civilDay(from) || !civilDay(until) || from >= until || !fixtureCode(result))
        return unavailable("invalidFixture");
      if (area.stateKey !== place.stateKey || area.cityKey !== place.cityKey || area.localityKey !== place.localityKey ||
          asOf < from || asOf >= until || (purpose === "destinationServiceability" && result !== serviceKey)) continue;
      matchCount++;
      matchedKey = result;
    }
    // Multiple simultaneous records are ambiguous even if they name the same value.
    if (matchCount > 1) return unavailable("overlappingFixtures");
    if (matchedKey === null) return unavailable("noCurrentFixture");
    if (purpose === "civilJurisdiction")
      return Object.freeze({ ...boundary, state: "syntheticMatch", purpose, jurisdictionKey: matchedKey });
    if (purpose === "postalRouting")
      return Object.freeze({ ...boundary, state: "syntheticMatch", purpose, routingKey: matchedKey });
    // A match means only that a synthetic row matches this destination, service
    // and day. It cannot mean real coverage or a service/eligibility decision.
    return Object.freeze({ ...boundary, state: "syntheticMatch", purpose });
  } catch {
    return unavailable("invalidFixture");
  }
}
