import { useSyncExternalStore } from "react";

import { apiClient } from "../api/client";
import { toBcp47Language, type Language } from "../i18n";

export interface AudioPlaybackOptions {
  language: Language;
  slowMode?: boolean;
  silentMode?: boolean;
  hideAmounts?: boolean;
  locked?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

export interface AudioPlaybackSnapshot {
  isPlaying: boolean;
  lastText: string;
  slowMode: boolean;
}

const AMOUNT_PATTERN = /(₹|\b\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?\b|[\u0C66-\u0C6F\u0966-\u096F])/;

export function containsSpokenAmount(text: string): boolean {
  return AMOUNT_PATTERN.test(text);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const clean = base64.includes(",") ? base64.split(",")[1] ?? "" : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || "audio/wav" });
}

/**
 * Single application-wide audio orchestrator.
 * Guarantees:
 * - Only ONE audio handle or Web Speech utterance can ever play at a time.
 * - Global Replay / Slow Replay always replays the actual last spoken text.
 * - Normal = 1.0x, Slow = 0.84x (never double-slowed when server handles slow_mode).
 * - Strict privacy masking: never speaks amounts when hideAmounts or locked is true.
 */
class AudioController {
  private activeAudio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private abortController: AbortController | null = null;
  private lastSpokenText = "";
  private lastOptions: AudioPlaybackOptions = {
    language: "te",
    slowMode: false,
    silentMode: false,
  };
  private isPlaying = false;
  private listeners = new Set<() => void>();
  private snapshot: AudioPlaybackSnapshot = {
    isPlaying: false,
    lastText: "",
    slowMode: false,
  };

  private emit() {
    this.snapshot = {
      isPlaying: this.isPlaying,
      lastText: this.lastSpokenText,
      slowMode: Boolean(this.lastOptions.slowMode),
    };
    this.listeners.forEach((cb) => cb());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): AudioPlaybackSnapshot => this.snapshot;

  private cleanupMedia() {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.removeAttribute("src");
      } catch {
        // Ignore cleanup errors
      }
      this.activeAudio = null;
    }
    if (
      this.activeObjectUrl &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      try {
        URL.revokeObjectURL(this.activeObjectUrl);
      } catch {
        // Ignore revocation errors
      }
      this.activeObjectUrl = null;
    }
  }

  private cancelBrowserSpeech() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser synthesis errors
      }
    }
  }

  stop(clearHistory = false): void {
    this.abortController?.abort();
    this.abortController = null;
    this.cleanupMedia();
    this.cancelBrowserSpeech();
    if (clearHistory) {
      this.lastSpokenText = "";
    }
    this.isPlaying = false;
    this.emit();
  }

  /** Speaks via browser speechSynthesis (used directly or as server TTS fallback). */
  speakText(text: string, options: AudioPlaybackOptions): string {
    if (!text.trim() || options.locked) {
      return "";
    }
    if (options.hideAmounts && containsSpokenAmount(text)) {
      return "";
    }

    // Cancel any overlapping server audio or prior utterance first
    this.abortController?.abort();
    this.abortController = null;
    this.cleanupMedia();
    this.cancelBrowserSpeech();

    this.lastSpokenText = text;
    this.lastOptions = { ...options };

    if (options.silentMode) {
      this.isPlaying = false;
      this.emit();
      return text;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = toBcp47Language(options.language);
        utterance.rate = options.slowMode ? 0.84 : 1.0;
        this.isPlaying = true;
        this.emit();
        options.onStart?.();
        const finish = () => {
          this.isPlaying = false;
          this.emit();
          options.onEnd?.();
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        window.speechSynthesis.speak(utterance);
      } catch {
        this.isPlaying = false;
        this.emit();
        options.onEnd?.();
      }
    } else {
      this.isPlaying = false;
      this.emit();
    }
    return text;
  }

  /** Calls /v1/compiler/tts with barge-in cancellation, Blob URL cleanup & browser fallback. */
  async playServerTts(
    text: string,
    options: AudioPlaybackOptions,
    externalSignal?: AbortSignal,
  ): Promise<{ spoke: boolean; text: string; provider: string }> {
    if (!text.trim() || options.locked) {
      return { spoke: false, text: "", provider: "suppressed" };
    }
    if (options.hideAmounts && containsSpokenAmount(text)) {
      return { spoke: false, text: "", provider: "masked" };
    }

    this.stop();
    this.lastSpokenText = text;
    this.lastOptions = { ...options };

    if (options.silentMode) {
      this.emit();
      return { spoke: false, text, provider: "silent" };
    }

    const controller = new AbortController();
    this.abortController = controller;
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", () => controller.abort(), { once: true });
      }
    }

    this.isPlaying = true;
    this.emit();
    options.onStart?.();

    try {
      const res = await apiClient.synthesizeTts(
        {
          text: text.slice(0, 1000),
          language_code: toBcp47Language(options.language) as "te-IN",
          slow_mode: Boolean(options.slowMode),
        },
        controller.signal,
      );

      if (controller.signal.aborted || options.locked) {
        this.isPlaying = false;
        this.emit();
        options.onEnd?.();
        return { spoke: false, text: "", provider: "aborted" };
      }

      if (res.fallback_to_browser || !res.audio_base64) {
        this.speakText(text, options);
        return { spoke: true, text, provider: "web-speech-fallback" };
      }

      if (
        typeof Audio !== "undefined" &&
        typeof URL !== "undefined" &&
        typeof URL.createObjectURL === "function"
      ) {
        const blob = base64ToBlob(res.audio_base64, res.mime_type || "audio/wav");
        const url = URL.createObjectURL(blob);
        this.activeObjectUrl = url;

        await new Promise<void>((resolve) => {
          const audio = new Audio(url);
          this.activeAudio = audio;
          // Server already applies slow_mode metadata; keep playbackRate 1.0 to avoid double-slowing.
          audio.playbackRate = 1.0;

          const finish = () => {
            if (this.activeObjectUrl === url) {
              this.cleanupMedia();
            } else if (typeof URL.revokeObjectURL === "function") {
              try {
                URL.revokeObjectURL(url);
              } catch {
                // ignore
              }
            }
            if (this.abortController === controller || !this.activeAudio) {
              this.isPlaying = false;
              this.emit();
            }
            resolve();
          };

          audio.addEventListener("ended", finish, { once: true });
          audio.addEventListener("error", finish, { once: true });
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.catch === "function") {
            playPromise.catch(finish);
          } else {
            finish();
          }
        });

        options.onEnd?.();
        return { spoke: true, text, provider: res.provider };
      }

      this.isPlaying = false;
      this.emit();
      options.onEnd?.();
      return { spoke: false, text, provider: res.provider };
    } catch {
      if (!controller.signal.aborted && !options.locked) {
        this.speakText(text, options);
        return { spoke: true, text, provider: "web-speech-fallback" };
      }
      this.isPlaying = false;
      this.emit();
      options.onEnd?.();
      return { spoke: false, text: "", provider: "aborted" };
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
    }
  }

  repeatLastSpoken(slowMode?: boolean): string {
    if (!this.lastSpokenText) return "";
    return this.speakText(this.lastSpokenText, {
      ...this.lastOptions,
      slowMode: slowMode ?? this.lastOptions.slowMode,
    });
  }
}

export const audioController = new AudioController();

export function useAudioState(): AudioPlaybackSnapshot {
  return useSyncExternalStore(
    audioController.subscribe,
    audioController.getSnapshot,
    audioController.getSnapshot,
  );
}
