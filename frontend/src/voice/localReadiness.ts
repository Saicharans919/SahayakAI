/**
 * Read-only preflight for an opt-in, local-only short-command trial.
 * This module does not discover browser APIs, open a mic, install language
 * packs, start recognition, transmit data, or select an alternate provider.
 */
export type LocalAsrLocale = "te-IN" | "hi-IN" | "en-IN";

export type LocalAsrOptions = Readonly<{
  langs: readonly [LocalAsrLocale];
  processLocally: true;
  quality: "command" | "dictation";
}>;

// A future integration may inject only the verified local availability API.
// No recognizer instance, install() method, or capture/transport hook belongs here.
export type QueryLocalAsrAvailability = (options: LocalAsrOptions) => Promise<unknown>;

export type LocalAsrContext = Readonly<{
  audience: "adult" | "child" | "unknown";
  consent: "granted" | "not-granted" | "revoked";
  policy: "allowed" | "denied" | "unknown";
  locale: string;
  quality?: "command" | "dictation";
  // Caller must abort on revoke, lock, exit/background, audience/policy/locale change.
  signal: AbortSignal;
}>;

type TapReason =
  | "cancelled"
  | "audience"
  | "consent"
  | "policy"
  | "unsupported-locale"
  | "no-query"
  | "downloadable"
  | "downloading"
  | "unavailable"
  | "unknown-status"
  | "query-failed"
  | "timeout";

export type LocalAsrReadiness =
  | Readonly<{ mode: "tap"; reason: TapReason }>
  | Readonly<{ mode: "local-candidate"; locale: LocalAsrLocale }>;

const AVAILABILITY_TIMEOUT_MS = 2_000;

const tap = (reason: TapReason): LocalAsrReadiness => ({ mode: "tap", reason });

const isSupportedLocale = (value: string): value is LocalAsrLocale =>
  value === "te-IN" || value === "hi-IN" || value === "en-IN";

/**
 * "local-candidate" is one current availability observation, not proof of
 * local ASR operation, microphone permission, or authority to capture.
 * Keep tap/type usable, and separately recheck consent/policy/security and
 * enforce processLocally before any future device test can start.
 */
export async function checkLocalAsrReadiness(
  { audience, consent, policy, locale, signal, quality = "command" }: LocalAsrContext,
  query?: QueryLocalAsrAvailability,
): Promise<LocalAsrReadiness> {
  if (signal.aborted) return tap("cancelled");
  if (audience !== "adult") return tap("audience");
  if (consent !== "granted") return tap("consent");
  if (policy !== "allowed") return tap("policy");
  if (!isSupportedLocale(locale)) return tap("unsupported-locale");
  if (typeof query !== "function") return tap("no-query");

  const aborted = Symbol();
  const timedOut = Symbol();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: () => void = () => {};
  const cancellation = new Promise<typeof aborted>((resolve) => {
    onAbort = () => resolve(aborted);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    if (signal.aborted) return tap("cancelled");
    const timeout = new Promise<typeof timedOut>((resolve) => {
      timer = setTimeout(() => resolve(timedOut), AVAILABILITY_TIMEOUT_MS);
    });
    const result = await Promise.race([
      query({ langs: [locale], processLocally: true, quality }),
      cancellation,
      timeout,
    ]);
    if (signal.aborted || result === aborted) return tap("cancelled");
    if (result === timedOut) return tap("timeout");
    switch (result) {
      case "available":
        return { mode: "local-candidate", locale };
      case "downloadable":
      case "downloading":
      case "unavailable":
        return tap(result);
      default:
        return tap("unknown-status");
    }
  } catch {
    // Do not expose platform exception messages or retry via another service.
    return tap(signal.aborted ? "cancelled" : "query-failed");
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}
