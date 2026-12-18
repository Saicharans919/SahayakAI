/**
 * Safe microphone capture controller with guaranteed track release on stop,
 * abort, error, privacy lock, unmount, or visibilitychange.
 */
export interface VoiceCaptureController {
  isSupported: () => boolean;
  start: () => Promise<void>;
  stop: () => Promise<Blob | null>;
  cancel: () => void;
  isCapturing: () => boolean;
}

export function createVoiceCaptureController(): VoiceCaptureController {
  let activeStream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let capturing = false;
  let stopResolver: ((blob: Blob | null) => void) | null = null;

  function releaseTracks() {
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

  async function start(): Promise<void> {
    if (!isSupported()) {
      throw new Error("MIC_UNAVAILABLE");
    }
    cancel();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    activeStream = stream;
    chunks = [];

    const preferredMime =
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : typeof MediaRecorder.isTypeSupported === "function" &&
            MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : undefined;

    const rec = preferredMime
      ? new MediaRecorder(stream, { mimeType: preferredMime })
      : new MediaRecorder(stream);

    recorder = rec;
    capturing = true;

    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    rec.onstop = () => {
      capturing = false;
      releaseTracks();
      const mimeType = rec.mimeType || "audio/webm";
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
