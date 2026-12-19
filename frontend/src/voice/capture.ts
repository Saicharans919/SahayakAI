/**
 * Speech-friendly microphone capture controller with:
 * - echoCancellation, noiseSuppression, autoGainControl
 * - 24 kbps speech bitrate target & MIME-matched filename helper
 * - live Web Audio AnalyserNode level metering
 * - 30s max-duration guard with elapsed timer callback
 * - guaranteed track/context cleanup on stop, cancel, error, lock, or unmount
 */

export const DEFAULT_MAX_RECORDING_MS = 30_000;

export function getAudioFilenameForMime(mimeType?: string): string {
  const lower = (mimeType || "").toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a") || lower.includes("aac")) {
    return "recording.mp4";
  }
  if (lower.includes("ogg")) {
    return "recording.ogg";
  }
  if (lower.includes("wav")) {
    return "recording.wav";
  }
  return "recording.webm";
}

export interface VoiceCaptureStartOptions {
  maxDurationMs?: number;
  onLevel?: (level: number) => void;
  onElapsedMs?: (ms: number) => void;
  onAutoStop?: () => void;
}

export interface VoiceCaptureController {
  isSupported: () => boolean;
  start: (options?: VoiceCaptureStartOptions) => Promise<void>;
  stop: () => Promise<Blob | null>;
  cancel: () => void;
  isCapturing: () => boolean;
}

export function pickSupportedMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return undefined;
}

export function createVoiceCaptureController(): VoiceCaptureController {
  let activeStream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let capturing = false;
  let stopResolver: ((blob: Blob | null) => void) | null = null;
  let audioCtx: AudioContext | null = null;
  let rafId: number | null = null;
  let timerId: ReturnType<typeof setInterval> | null = null;
  let startedAt = 0;

  function cleanupMetersAndTimers() {
    if (rafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  }

  function releaseTracks() {
    cleanupMetersAndTimers();
    if (activeStream) {
      activeStream.getTracks().forEach((tr) => {
        try {
          tr.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      activeStream = null;
    }
  }

  function isSupported(): boolean {
    return (
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined"
    );
  }

  function attachLevelMeter(stream: MediaStream, onLevel?: (level: number) => void) {
    if (!onLevel || typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      audioCtx = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!capturing) return;
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i]! - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        onLevel(Math.min(1, Number((rms * 3.5).toFixed(2))));
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      // Safe no-op when Web Audio API is unavailable
    }
  }

  async function start(options?: VoiceCaptureStartOptions): Promise<void> {
    if (!isSupported()) {
      throw new Error("MIC_UNAVAILABLE");
    }
    cancel();

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    activeStream = stream;
    chunks = [];

    const preferredMime = pickSupportedMime();
    let rec: MediaRecorder;
    try {
      rec = preferredMime
        ? new MediaRecorder(stream, {
            mimeType: preferredMime,
            audioBitsPerSecond: 24_000,
          })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24_000 });
    } catch {
      rec = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
    }

    recorder = rec;
    capturing = true;
    startedAt = Date.now();

    attachLevelMeter(stream, options?.onLevel);

    const maxDurationMs = options?.maxDurationMs ?? DEFAULT_MAX_RECORDING_MS;
    if (options?.onElapsedMs || options?.onAutoStop) {
      timerId = setInterval(() => {
        if (!capturing) return;
        const elapsed = Date.now() - startedAt;
        options?.onElapsedMs?.(Math.min(elapsed, maxDurationMs));
        if (elapsed >= maxDurationMs) {
          cleanupMetersAndTimers();
          options?.onAutoStop?.();
        }
      }, 250);
    }

    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    rec.onstop = () => {
      capturing = false;
      releaseTracks();
      const mimeType = rec.mimeType || preferredMime || "audio/webm";
      const blob = chunks.length > 0 ? new Blob(chunks, { type: mimeType }) : null;
      chunks = [];
      recorder = null;
      const resolve = stopResolver;
      stopResolver = null;
      resolve?.(blob);
    };

    rec.onerror = () => {
      capturing = false;
      releaseTracks();
      chunks = [];
      recorder = null;
      const resolve = stopResolver;
      stopResolver = null;
      resolve?.(null);
    };

    rec.start();
  }

  function stop(): Promise<Blob | null> {
    if (!recorder || !capturing) {
      releaseTracks();
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      stopResolver = resolve;
      try {
        recorder?.stop();
      } catch {
        capturing = false;
        releaseTracks();
        recorder = null;
        stopResolver = null;
        resolve(null);
      }
    });
  }

  function cancel(): void {
    stopResolver = null;
    capturing = false;
    chunks = [];
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors during cancel
      }
    }
    recorder = null;
    releaseTracks();
  }

  return {
    isSupported,
    start,
    stop,
    cancel,
    isCapturing: () => capturing,
  };
}
