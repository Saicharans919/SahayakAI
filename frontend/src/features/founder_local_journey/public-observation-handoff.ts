import type { FounderCasePacket } from "./case-packet.ts";

// Proposed offline handoff only. The present Case Packet has no canonical
// market selection or public-source authority. It is never passed here.
type CaseStamp = Readonly<Pick<FounderCasePacket, "version" | "caseRevision"> & { caseRef: string }>;
type RevisionPin = Readonly<{ ref: string; revision: number }>;
type Measure = Readonly<{ quantity: number; unitCode: string }>;
type Statistic = "minimum" | "maximum" | "modal";

export type HistoricalSellingScope = Readonly<{
  role: "sell";
  marketCode: string;
  sellingSiteCode: string;
  channelCode: string;
  commodityCode: string;
  gradeCode: string;
  tradeDay: string;
  statistic: Statistic;
  denominator: Measure;
  appliesTo: Measure;
}>;

export type PublicObservationRequest = Readonly<{
  caseStamp: CaseStamp;
  requestRevision: number;
  releasePin: RevisionPin;
  observationPin: RevisionPin;
  scope: HistoricalSellingScope;
}>;

type ReviewWindow = Readonly<{ publishedOn: string; reviewedOn: string; reviewBy: string }>;
type Release = ReviewWindow & Readonly<{
  state: "published" | "pending" | "conflict" | "withdrawn";
  pin: RevisionPin;
  stewardReviewRef: string;
}>;
type PublicRecord = ReviewWindow & Readonly<{
  kind: "historicalMarketObservation";
  pin: RevisionPin;
  releasePin: RevisionPin;
  publisherRef: string;
  documentRef: string;
  scope: HistoricalSellingScope;
}>;
type Selection =
  | Readonly<{ state: "missing" | "pending" | "conflict" | "withdrawn" }>
  | Readonly<{ state: "present"; record: PublicRecord }>;

export type CurrentObservationSnapshot = Readonly<{
  // A trusted civil review day, not the founder's scenario day or device clock.
  asOf: string;
  currentCase: CaseStamp;
  activeRequest: PublicObservationRequest | null;
  release: Release | null;
  selection: Selection;
}>;

declare const independentlyStewardedReader: unique symbol;
// Deliberately unissued here. A future authorized reader must obtain case,
// active binding, release and disposition from one fresh, coherent source view,
// independently of the proposed request. No UI reader or runtime issuer exists.
// This type marker is not runtime authentication; JS, tests, or a cast can
// supply a stand-in. A scope match below is conditional, not authorization.
export type IndependentlyStewardedObservationReader = (() => CurrentObservationSnapshot | null)
  & { readonly [independentlyStewardedReader]: never };

type UnavailableReason = "invalidRequest" | "sourceReaderUnavailable" | "currentStateUnavailable" |
  "caseChanged" | "requestChanged" | "releaseChanged" | "observationChanged" |
  "missing" | "pending" | "conflict" | "withdrawn" | "scopeMismatch" |
  "historicalDayRequired" | "reviewNotCurrent";

export type PublicObservationHandoff =
  | Readonly<{ state: "unavailable"; reason: UnavailableReason }>
  | Readonly<{
      state: "historicalScopeMatchOnly";
      caseRevision: number;
      requestRevision: number;
      releasePin: RevisionPin;
      observationPin: RevisionPin;
      publisherRef: string;
      documentRef: string;
      scope: HistoricalSellingScope;
      publishedOn: string;
      reviewedOn: string;
      releaseReviewedOn: string;
      asOf: string;
    }>;

const maxQuantity = 500;
const reserved = new Set(["unknown", "unresolved", "unspecified", "pending", "none", "any", "default", "not-applicable"]);
const knownCode = (x: unknown): x is string => typeof x === "string" && x.length <= 48 &&
  /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(x) && !reserved.has(x);
const positive = (x: unknown, max = Number.MAX_SAFE_INTEGER): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x >= 1 && x <= max;

function shape<K extends string>(x: unknown, keys: readonly K[]): x is Record<K, unknown> {
  if (typeof x !== "object" || x === null) return false;
  const proto = Object.getPrototypeOf(x);
  return (proto === Object.prototype || proto === null) && Reflect.ownKeys(x).length === keys.length &&
    keys.every(key => {
      const field = Object.getOwnPropertyDescriptor(x, key);
      return field !== undefined && field.enumerable === true && Object.hasOwn(field, "value");
    });
}

function civilDay(x: unknown): x is string {
  if (typeof x !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(x)) return false;
  const [year, month, day] = x.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= (month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31);
}

function caseStamp(x: unknown): CaseStamp | null {
  if (!shape(x, ["version", "caseRevision", "caseRef"]) || x.version !== "founder-local-case-v1" ||
      !positive(x.caseRevision) || !knownCode(x.caseRef)) return null;
  return Object.freeze({ version: x.version, caseRevision: x.caseRevision, caseRef: x.caseRef });
}

function pin(x: unknown): RevisionPin | null {
  return shape(x, ["ref", "revision"]) && knownCode(x.ref) && positive(x.revision)
    ? Object.freeze({ ref: x.ref, revision: x.revision }) : null;
}

function measure(x: unknown): Measure | null {
  return shape(x, ["quantity", "unitCode"]) && positive(x.quantity, maxQuantity) && knownCode(x.unitCode)
    ? Object.freeze({ quantity: x.quantity, unitCode: x.unitCode }) : null;
}

function sellingScope(x: unknown): HistoricalSellingScope | null {
  if (!shape(x, ["role", "marketCode", "sellingSiteCode", "channelCode", "commodityCode", "gradeCode",
    "tradeDay", "statistic", "denominator", "appliesTo"]) || x.role !== "sell" ||
    !knownCode(x.marketCode) || !knownCode(x.sellingSiteCode) || !knownCode(x.channelCode) ||
    !knownCode(x.commodityCode) || !knownCode(x.gradeCode) || !civilDay(x.tradeDay) ||
    !(x.statistic === "minimum" || x.statistic === "maximum" || x.statistic === "modal")) return null;
  const denominator = measure(x.denominator), appliesTo = measure(x.appliesTo);
  // This narrow seam does not infer conversions or rescale an observation.
  if (!denominator || !appliesTo || denominator.unitCode !== appliesTo.unitCode) return null;
  return Object.freeze({ role: x.role, marketCode: x.marketCode, sellingSiteCode: x.sellingSiteCode,
    channelCode: x.channelCode, commodityCode: x.commodityCode, gradeCode: x.gradeCode,
    tradeDay: x.tradeDay, statistic: x.statistic, denominator, appliesTo });
}

function request(x: unknown): PublicObservationRequest | null {
  if (!shape(x, ["caseStamp", "requestRevision", "releasePin", "observationPin", "scope"]) ||
      !positive(x.requestRevision)) return null;
  const stamp = caseStamp(x.caseStamp), releasePin = pin(x.releasePin), observationPin = pin(x.observationPin);
  const scope = sellingScope(x.scope);
  return stamp && releasePin && observationPin && scope
    ? Object.freeze({ caseStamp: stamp, requestRevision: x.requestRevision, releasePin, observationPin, scope }) : null;
}

const samePin = (a: RevisionPin, b: RevisionPin) => a.ref === b.ref && a.revision === b.revision;
const sameCase = (a: CaseStamp, b: CaseStamp) => a.version === b.version &&
  a.caseRef === b.caseRef && a.caseRevision === b.caseRevision;
const sameMeasure = (a: Measure, b: Measure) => a.quantity === b.quantity && a.unitCode === b.unitCode;
const sameScope = (a: HistoricalSellingScope, b: HistoricalSellingScope) => a.role === b.role &&
  a.marketCode === b.marketCode && a.sellingSiteCode === b.sellingSiteCode && a.channelCode === b.channelCode &&
  a.commodityCode === b.commodityCode && a.gradeCode === b.gradeCode && a.tradeDay === b.tradeDay &&
  a.statistic === b.statistic && sameMeasure(a.denominator, b.denominator) && sameMeasure(a.appliesTo, b.appliesTo);
const sameRequest = (a: PublicObservationRequest, b: PublicObservationRequest) => sameCase(a.caseStamp, b.caseStamp) &&
  a.requestRevision === b.requestRevision && samePin(a.releasePin, b.releasePin) &&
  samePin(a.observationPin, b.observationPin) && sameScope(a.scope, b.scope);
const unavailable = (reason: UnavailableReason): PublicObservationHandoff => Object.freeze({ state: "unavailable", reason });

function reviewWindow(x: Record<keyof ReviewWindow, unknown>, asOf: string): ReviewWindow | null {
  return civilDay(x.publishedOn) && civilDay(x.reviewedOn) && civilDay(x.reviewBy) &&
    x.publishedOn <= x.reviewedOn && x.reviewedOn <= asOf && asOf <= x.reviewBy
    ? { publishedOn: x.publishedOn, reviewedOn: x.reviewedOn, reviewBy: x.reviewBy } : null;
}

export function handoffPublicObservation(input: PublicObservationRequest,
    readCurrent?: IndependentlyStewardedObservationReader): PublicObservationHandoff {
  try {
    const asked = request(input);
    if (!asked) return unavailable("invalidRequest");
    if (typeof readCurrent !== "function") return unavailable("sourceReaderUnavailable");

    // No request/input or founder material is passed to the reader. One fresh
    // read on each invocation, no caching, silent rebinding or old result input.
    const now = readCurrent();
    if (!shape(now, ["asOf", "currentCase", "activeRequest", "release", "selection"]) ||
        !civilDay(now.asOf)) return unavailable("currentStateUnavailable");
    const activeCase = caseStamp(now.currentCase), activeRequest = request(now.activeRequest);
    if (!activeCase || !sameCase(activeCase, asked.caseStamp)) return unavailable("caseChanged");
    if (!activeRequest || !sameRequest(activeRequest, asked)) return unavailable("requestChanged");
    if (asked.scope.tradeDay >= now.asOf) return unavailable("historicalDayRequired");

    const release = now.release;
    if (release === null) return unavailable("missing");
    if (!shape(release, ["state", "pin", "stewardReviewRef", "publishedOn", "reviewedOn", "reviewBy"])) {
      return unavailable("currentStateUnavailable");
    }
    if (release.state === "withdrawn" || release.state === "conflict" || release.state === "pending") {
      return unavailable(release.state);
    }
    const releasePin = pin(release.pin);
    if (!releasePin || !samePin(releasePin, asked.releasePin)) return unavailable("releaseChanged");
    if (release.state !== "published" || !knownCode(release.stewardReviewRef)) {
      return unavailable("currentStateUnavailable");
    }
    const releaseReview = reviewWindow(release, now.asOf);
    if (!releaseReview) return unavailable("reviewNotCurrent");

    const selected = now.selection;
    if (shape(selected, ["state"]) &&
        (selected.state === "missing" || selected.state === "pending" || selected.state === "conflict" ||
         selected.state === "withdrawn")) return unavailable(selected.state);
    if (!shape(selected, ["state", "record"]) || selected.state !== "present") return unavailable("currentStateUnavailable");
    const row = selected.record;
    if (!shape(row, ["kind", "pin", "releasePin", "publisherRef", "documentRef", "scope",
      "publishedOn", "reviewedOn", "reviewBy"]) || row.kind !== "historicalMarketObservation" ||
      !knownCode(row.publisherRef) || !knownCode(row.documentRef)) return unavailable("currentStateUnavailable");
    const rowPin = pin(row.pin), rowRelease = pin(row.releasePin);
    if (!rowPin || !samePin(rowPin, asked.observationPin) || !rowRelease || !samePin(rowRelease, releasePin)) {
      return unavailable("observationChanged");
    }
    const rowScope = sellingScope(row.scope);
    if (!rowScope || !sameScope(rowScope, asked.scope)) return unavailable("scopeMismatch");
    const recordReview = reviewWindow(row, now.asOf);
    if (!recordReview || rowScope.tradeDay > recordReview.publishedOn ||
        recordReview.reviewedOn > releaseReview.publishedOn) return unavailable("reviewNotCurrent");

    return Object.freeze({ state: "historicalScopeMatchOnly", caseRevision: asked.caseStamp.caseRevision,
      requestRevision: asked.requestRevision, releasePin, observationPin: rowPin,
      publisherRef: row.publisherRef, documentRef: row.documentRef, scope: rowScope,
      publishedOn: recordReview.publishedOn, reviewedOn: recordReview.reviewedOn,
      releaseReviewedOn: releaseReview.reviewedOn, asOf: now.asOf });
  } catch {
    return unavailable("currentStateUnavailable");
  }
}
