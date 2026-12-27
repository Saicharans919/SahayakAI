import { browserVoiceHost, type LocalRecognizer, type VoiceHost } from "../../voice/openingPhraseLocal";
import { checkLocalAsrReadiness } from "../../voice/localReadiness";

export type CaptureResult = "final" | "empty" | "unavailable";
export type ProbeCallbacks = {
  ready(ms: number): void;
  done(result: CaptureResult, transcript: string, ms: number): void;
};
const limitMs = 8000;
// The recognition service owns its input track. Do not open a second mic
// stream, MediaRecorder, vendor-prefixed recognizer, or a network fallback.
export function captureTelugu(signal: AbortSignal, callbacks: ProbeCallbacks, host: VoiceHost = browserVoiceHost) {
  const start = performance.now();
  const elapsed = () => Math.max(0, Math.round(performance.now() - start));
  type Recognizer = LocalRecognizer & { onstart: (() => void) | null };
  let rec: Recognizer | undefined;
  let ended = false;
  const lease = new AbortController();
  const resolve = () => {
    try {
      const h = host(), api = h.api;
      return !signal.aborted && !lease.signal.aborted && document.hasFocus() && document.visibilityState === "visible"
        && h.foreground && h.secure && h.policy && typeof api === "function" && typeof api.available === "function"
        && api.prototype && "processLocally" in api.prototype ? api : undefined;
    } catch { return undefined; }
  };
  let timer: ReturnType<typeof setTimeout>;
  const release = (graceful: boolean) => {
    if (ended) return false;
    ended = true;
    clearTimeout(timer);
    signal.removeEventListener("abort", discard);
    lease.abort(); // Retire pending availability *before* platform callbacks.
    if (rec) {
      rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
      if (graceful) { try { rec.stop(); } catch { /* may have ended */ } }
      try { rec.abort(); } catch { /* platform may already have released input */ }
    }
    return true;
  };
  function discard() { release(false); }
  const done = (result: CaptureResult, raw = "") => {
    if (!release(false) || signal.aborted) return;
    callbacks.done(result, raw, elapsed());
  };
  timer = setTimeout(() => done("empty"), limitMs);
  signal.addEventListener("abort", discard, { once: true });
  void (async () => {
    try {
      const api = resolve();
      if (!api) { done("unavailable"); return; }
      const available = await checkLocalAsrReadiness({
        audience: "adult", consent: "granted", policy: "allowed", locale: "te-IN", signal: lease.signal,
      }, opts => api.available(opts));
      if (ended) return;
      if (available.mode !== "local-candidate" || resolve() !== api) { done("unavailable"); return; }
      rec = new api() as Recognizer;
      if (typeof rec.processLocally !== "boolean") { done("unavailable"); return; }
      rec.processLocally = true; rec.lang = "te-IN"; rec.continuous = false; rec.interimResults = false;
      if (rec.processLocally !== true || rec.lang !== "te-IN" || rec.continuous || rec.interimResults) { done("unavailable"); return; }
      const live = () => !ended && resolve() === api && performance.now() - start < limitMs;
      rec.onresult = e => {
        if (!live()) { done("empty"); return; }
        const row = e.results?.[0];
        // Reject compound, interim, malformed, and alternate result envelopes.
        if (e.resultIndex !== 0 || e.results?.length !== 1 || !row || row.length !== 1) { done("empty"); return; }
        if (!row.isFinal) return;
        const raw = row[0]?.transcript;
        if (typeof raw !== "string" || !raw.trim() || raw.length > 160 || /[\p{Cc}\p{Cf}]/u.test(raw)) { done("empty"); return; }
        done("final", raw);
      };
      rec.onend = () => done("empty");
      rec.onerror = () => done("unavailable");
      if (!live()) { done("unavailable"); return; }
      rec.onstart = () => { if (live()) callbacks.ready(elapsed()); else done("empty"); };
      rec.start();
    } catch { done("unavailable"); }
  })();
  return { stop() { if (release(true) && !signal.aborted) callbacks.done("empty", "", elapsed()); }, discard };
}
