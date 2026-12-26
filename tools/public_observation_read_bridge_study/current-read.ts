import {
  handoffPublicObservation, type IndependentlyStewardedObservationReader, type PublicObservationRequest,
} from "../../frontend/src/features/founder_local_journey/public-observation-handoff.ts";

// Wiring seam only. A view's opt-in and numeric epochs are local barriers,
// not source authorizations, user identities, or a trusted-reader issuer.
export type LocalObservationOptIn = Readonly<{
  intent: "reviewHistoricalSellingEvidence";
  viewEpoch: number;
  request: PublicObservationRequest;
}>;

type AtomicReadSlot = Readonly<{
  selection: LocalObservationOptIn;
  viewEpoch: number;
  evidenceEpoch: number;
  state: "ready" | "loading" | "missing" | "withdrawn" | "conflict";
  // The future steward port must bind this to this exact atomic read. This
  // module cannot manufacture/brand a reader or promote a fixture.
  reader: IndependentlyStewardedObservationReader | null;
}>;

declare const currentObservationPort: unique symbol;
export type IndependentlyCurrentObservationPort = Readonly<{
  readAtomic: () => AtomicReadSlot | null;
  // A no-argument, already-bound refresh. Its fulfilled payload is untrusted
  // and deliberately never used as source results.
  refresh: () => Promise<unknown>;
}> & { readonly [currentObservationPort]: never };

export type ObservationReviewMarker =
  | Readonly<{ kind: "missingEvidence"; reason: "noVerifiedSellingObservation"; noPrice: true }>
  | Readonly<{ kind: "historicalScopeMatchOnly"; noPrice: true }>;

const missing: ObservationReviewMarker = Object.freeze({
  kind: "missingEvidence", reason: "noVerifiedSellingObservation", noPrice: true,
});
const matched: ObservationReviewMarker = Object.freeze({ kind: "historicalScopeMatchOnly", noPrice: true });

const epoch = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
function onlyKeys<K extends string>(x: unknown, keys: readonly K[]): x is Record<K, unknown> {
  if (x === null || typeof x !== "object") return false;
  const proto = Object.getPrototypeOf(x);
  return (proto === Object.prototype || proto === null) &&
    Reflect.ownKeys(x).length === keys.length &&
    keys.every(k => {
      const d = Object.getOwnPropertyDescriptor(x, k);
      return !!d && d.enumerable && Object.hasOwn(d, "value");
    });
}
function validRequest(x: unknown): x is PublicObservationRequest {
  // Reuse the handoff's existing exact input checks, with no reader or I/O.
  const check = handoffPublicObservation(x as PublicObservationRequest);
  return check.state === "unavailable" && check.reason === "sourceReaderUnavailable";
}
function optInAt(x: unknown, view: number, serializedRequest: string): boolean {
  return onlyKeys(x, ["intent", "viewEpoch", "request"]) &&
    x.intent === "reviewHistoricalSellingEvidence" && x.viewEpoch === view &&
    validRequest(x.request) && JSON.stringify(x.request) === serializedRequest;
}
function eligibleSlot(
  x: unknown, choice: unknown, view: number, fixedRequest: string,
  requireReady: boolean,
): x is AtomicReadSlot {
  return onlyKeys(x, ["selection", "viewEpoch", "evidenceEpoch", "state", "reader"]) &&
    x.selection === choice && x.viewEpoch === view && epoch(x.evidenceEpoch) &&
    (x.state === "ready" || !requireReady && x.state === "loading") &&
    (typeof x.reader === "function" || !requireReady && x.reader === null) &&
    optInAt(choice, view, fixedRequest);
}

/**
 * Future private-flow controller retains one opt-in object's identity only
 * while the exact accepted case, request and view are still active. Lock,
 * mask, edit/undo, session/owner change, clear, or exit must retire it.
 *
 * A future trusted port advances evidenceEpoch on release/rights changes or
 * withdrawal and returns a coherent current slot, or null if it cannot.
 * No such port exists here. The positive marker is for a review only, never
 * market price, current availability, case authority, spending, or a write.
 */
export async function checkCurrentObservation(
  choice: unknown, port?: IndependentlyCurrentObservationPort,
): Promise<ObservationReviewMarker> {
  try {
    if (!port || !onlyKeys(port, ["readAtomic", "refresh"]) ||
        typeof port.readAtomic !== "function" || typeof port.refresh !== "function" ||
        !onlyKeys(choice, ["intent", "viewEpoch", "request"]) ||
        choice.intent !== "reviewHistoricalSellingEvidence" || !epoch(choice.viewEpoch) ||
        !validRequest(choice.request)) return missing;
    const readAtomic = port.readAtomic;
    const refresh = port.refresh;
    const view = choice.viewEpoch;
    // Hold a private immutable-by-value copy so mutating the caller's object
    // after the await cannot alter which original request is adjudicated.
    const request: PublicObservationRequest = structuredClone(choice.request);
    const encoded = JSON.stringify(request);
    const before = readAtomic();
    if (!eligibleSlot(before, choice, view, encoded, false)) return missing;
    const evidenceEpoch = before.evidenceEpoch;

    await refresh(); // ignored; only a fresh atomic view may supply a reader

    const after = readAtomic();
    if (!eligibleSlot(after, choice, view, encoded, true) ||
        after.evidenceEpoch !== evidenceEpoch || !after.reader) return missing;
    const reader = after.reader;
    const candidate = handoffPublicObservation(request, reader);
    if (candidate.state !== "historicalScopeMatchOnly") return missing;
    // Do not project a successful read if that read itself retired the slot.
    const last = readAtomic();
    if (!eligibleSlot(last, choice, view, encoded, true) ||
        last.evidenceEpoch !== evidenceEpoch || last.reader !== reader) return missing;
    return matched;
  } catch {
    return missing;
  }
}
