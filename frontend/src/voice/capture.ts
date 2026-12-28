/** One microphone acquisition across all controllers. Audio stays in memory until an explicit stop. */
export const DEFAULT_MAX_RECORDING_MS = 30_000;

export function getAudioFilenameForMime(mimeType?: string): string {
  const lower = (mimeType ?? "").toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a") || lower.includes("aac")) return "recording.mp4";
  if (lower.includes("ogg")) return "recording.ogg";
  if (lower.includes("wav")) return "recording.wav";
  return "recording.webm";
}

export interface VoiceCaptureStartOptions {
  maxDurationMs?: number;
  onLevel?: (level: number) => void;
  /** Six normalized frequency bands, for display only. Never persisted. */
  onSpectrum?: (bands: readonly number[]) => void;
  onElapsedMs?: (ms: number) => void;
  onAutoStop?: () => void;
  /** A lost page/device invalidates the clip, notifies UI, and never submits it. */
  onInterrupted?: () => void;
  /** Opt in: endpoint only after speech followed by sustained quiet. */
  endpointSilenceMs?: number;
}

export interface VoiceCaptureController {
  isSupported: () => boolean;
  start: (options?: VoiceCaptureStartOptions) => Promise<void>;
  stop: () => Promise<Blob | null>;
  cancel: () => void;
  isCapturing: () => boolean;
}

export function pickSupportedMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return;
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]
    .find((mime) => MediaRecorder.isTypeSupported(mime));
}

type Lease = {
  pending: boolean; cancelled: boolean; stopping: boolean; finished: boolean;
  stream: MediaStream | null; rec: MediaRecorder | null; chunks: Blob[];
  ctx: AudioContext | null; raf: number | null;
  timer: ReturnType<typeof setInterval> | null;
  stopTimer: ReturnType<typeof setTimeout> | null;
  done: Promise<Blob | null>; settle: (value: Blob | null) => void;
  unlisten?: () => void;
};

let shared: Lease | null = null;
function stopTracks(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => { try { track.stop(); } catch { /* already released */ } });
}
function clearMeter(s: Lease) {
  if (s.raf !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(s.raf);
  s.raf = null;
  if (s.timer !== null) clearInterval(s.timer);
  s.timer = null;
  const ctx = s.ctx;
  s.ctx = null;
  if (ctx && ctx.state !== "closed") { try { void ctx.close().catch(() => {}); } catch { /* unsupported */ } }
}

export function createVoiceCaptureController(): VoiceCaptureController {
  let local: Lease | null = null;
  const isSupported = () => (import.meta.env.VITE_RENDER_READ_ONLY_STAGING !== "true" && import.meta.env.VITE_RENDER_AUTH_TEST !== "true") && typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia)
    && typeof MediaRecorder !== "undefined";
  const isCurrent = (s: Lease) => shared === s && local === s && !s.cancelled && !s.finished;

  function release(s: Lease, result: Blob | null) {
    if (s.finished) return;
    s.finished = true;
    s.unlisten?.(); s.unlisten = undefined;
    clearMeter(s);
    if (s.stopTimer !== null) clearTimeout(s.stopTimer);
    if (s.rec) {
      s.rec.onstop = null; s.rec.ondataavailable = null; s.rec.onerror = null;
      try { if (s.rec.state !== "inactive") s.rec.stop(); } catch { /* already stopped */ }
    }
    stopTracks(s.stream);
    s.rec = null; s.stream = null; s.chunks.length = 0;
    if (local === s) local = null;
    // A browser permission prompt cannot be aborted. Don't open another one until the first settles.
    if (!s.pending && shared === s) shared = null;
    s.settle(result);
  }

  function cancel() {
    if (!local) return;
    local.cancelled = true;
    release(local, null);
  }

  function stop(): Promise<Blob | null> {
    const s = local;
    if (!s) return Promise.resolve(null);
    if (!s.rec || s.pending) { cancel(); return s.done; }
    if (s.stopping) return s.done;
    s.stopping = true;
    clearMeter(s);
    s.stopTimer = setTimeout(() => release(s, null), 2000);
    try { s.rec.stop(); } catch { release(s, null); }
    return s.done;
  }

  async function start(options: VoiceCaptureStartOptions = {}) {
    if (!isSupported()) throw new Error("MIC_UNAVAILABLE");
    if (shared !== null) throw new Error("MIC_BUSY");
    let settle!: (value: Blob | null) => void;
    const done = new Promise<Blob | null>((resolve) => { settle = resolve; });
    const s: Lease = { pending: true, cancelled: false, stopping: false, finished: false,
      stream: null, rec: null, chunks: [], ctx: null, raf: null, timer: null, stopTimer: null, done, settle };
    local = s; shared = s;
    const interrupt = () => {
      if (!isCurrent(s)) return;
      cancel(); options.onInterrupted?.();
    };
    if (typeof document !== "undefined" && typeof window !== "undefined") {
      const visibility = () => { if (document.hidden) interrupt(); };
      document.addEventListener("visibilitychange", visibility);
      window.addEventListener("pagehide", interrupt);
      s.unlisten = () => { document.removeEventListener("visibilitychange", visibility); window.removeEventListener("pagehide", interrupt); };
    }
    let signalled = false;
    const autoStop = () => {
      if (signalled || !isCurrent(s) || s.stopping) return;
      signalled = true;
      try { options.onAutoStop?.(); } finally { if (isCurrent(s) && !s.stopping) void stop(); }
    };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      s.pending = false;
      if (!isCurrent(s)) {
        stopTracks(stream);
        throw new DOMException("Recording cancelled", "AbortError");
      }
      s.stream = stream;
      const mime = pickSupportedMime();
      let rec: MediaRecorder;
      try { rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24_000 }); }
      catch { rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); }
      s.rec = rec;
      rec.ondataavailable = (event) => {
        if (isCurrent(s) && event.data?.size) s.chunks.push(event.data);
      };
      rec.onstop = () => {
        const blob = isCurrent(s) && s.stopping && s.chunks.length
          ? new Blob(s.chunks, { type: rec.mimeType || mime || "audio/webm" }) : null;
        release(s, blob);
      };
      rec.onerror = interrupt;
      rec.start();
      const startedAt = Date.now();
      const maxMs = Math.min(DEFAULT_MAX_RECORDING_MS, Math.max(250, options.maxDurationMs || DEFAULT_MAX_RECORDING_MS));
      s.timer = setInterval(() => {
        if (!isCurrent(s) || s.stopping) return;
        const ms = Date.now() - startedAt;
        options.onElapsedMs?.(Math.min(ms, maxMs));
        if (ms >= maxMs) autoStop();
      }, 250);
      if (!(options.onLevel || options.onSpectrum || options.endpointSilenceMs) || typeof window === "undefined") return;
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx || typeof requestAnimationFrame !== "function") return;
        const ctx = new Ctx(); s.ctx = ctx;
        const analyser = ctx.createAnalyser(); analyser.fftSize = 256;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);
        const freq = new Uint8Array(analyser.frequencyBinCount);
        const edges = [0, 2, 5, 11, 23, 47, freq.length];
        let lastTick = -Infinity, speechStarted = false, voiced = 0, quietSince = 0;
        const tick = (now: number) => {
          if (!isCurrent(s) || s.stopping) return;
          if (now - lastTick >= 65) {
            lastTick = now;
            analyser.getByteTimeDomainData(samples);
            let energy = 0;
            for (const sample of samples) energy += ((sample - 128) / 128) ** 2;
            const rms = Math.sqrt(energy / samples.length);
            options.onLevel?.(Math.min(1, rms * 3.5));
            if (options.onSpectrum) {
              analyser.getByteFrequencyData(freq);
              options.onSpectrum(edges.slice(1).map((end, i) => {
                let sum = 0;
                for (let j = edges[i]!; j < end; j++) sum += freq[j]!;
                return sum / Math.max(1, 255 * (end - edges[i]!));
              }));
            }
            if (options.endpointSilenceMs && options.endpointSilenceMs > 0) {
              if (rms > 0.035) { voiced++; speechStarted ||= voiced >= 3; quietSince = 0; }
              else { voiced = 0; if (!quietSince) quietSince = now; }
              if (speechStarted && quietSince && now - quietSince >= Math.max(1000, options.endpointSilenceMs)) autoStop();
            }
          }
          if (isCurrent(s) && !s.stopping) s.raf = requestAnimationFrame(tick);
        };
        s.raf = requestAnimationFrame(tick);
      } catch { /* Meter is optional: recording and manual Done still work. */ }
    } catch (error) {
      s.pending = false;
      release(s, null);
      if (shared === s) shared = null;
      if (s.cancelled) throw new DOMException("Recording cancelled", "AbortError");
      throw error;
    }
  }
  return { isSupported, start, stop, cancel,
    isCapturing: () => Boolean(local && !local.pending && !local.finished && !local.stopping) };
}
