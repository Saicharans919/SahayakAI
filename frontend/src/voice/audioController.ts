import { useSyncExternalStore } from "react";

import { apiClient } from "../api/client";
import { getTranslations, toBcp47Language, type Language } from "../i18n";

export interface AudioPlaybackOptions {
  language: Language;
  /** Only a confirmed on-device browser voice. No server or remote system voice. */
  localOnly?: boolean;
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
  notice: string | null;
}

const INDIC_VOICE_NAME_HINTS: Record<Language, string> = {
  te: "telugu",
  hi: "hindi",
  kn: "kannada",
  ta: "tamil",
  ml: "malayalam",
  en: "english",
};

export function getMissingVoiceNotice(language: Language): string {
  return getTranslations(language).founderHelp.missingVoice;
}

export function findMatchingBrowserVoice(
  language: Language,
  localOnly = false,
): SpeechSynthesisVoice | null {
  if ((import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" || import.meta.env.VITE_RENDER_AUTH_TEST === "true") || typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  const synth = window.speechSynthesis;
  const voices = typeof synth.getVoices === "function" ? synth.getVoices() : [];
  if (!voices || voices.length === 0) {
    return null;
  }
  const targetShort = language.toLowerCase();
  const nameHint = INDIC_VOICE_NAME_HINTS[language] ?? "";
  return (
    voices.find((v) => {
      const lang = (v.lang || "").toLowerCase();
      const name = (v.name || "").toLowerCase();
      if (localOnly && v.localService !== true) return false;
      return (
        lang === targetShort ||
        lang.startsWith(`${targetShort}-`) ||
        lang.startsWith(`${targetShort}_`) ||
        (!localOnly && nameHint ? name.includes(nameHint) : false)
      );
    }) ?? null
  );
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
  private playbackGeneration = 0;
  private activeAudio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private abortController: AbortController | null = null;
  private lastSpokenText = "";
  private lastTransport: "browser" | "server" = "browser";
  private lastOptions: AudioPlaybackOptions = {
    language: "te",
    slowMode: false,
    silentMode: false,
  };
  private isPlaying = false;
  private notice: string | null = null;
  private listeners = new Set<() => void>();
  private snapshot: AudioPlaybackSnapshot = {
    isPlaying: false,
    lastText: "",
    slowMode: false,
    notice: null,
  };

  private emit() {
    this.snapshot = {
      isPlaying: this.isPlaying,
      lastText: this.lastSpokenText,
      slowMode: Boolean(this.lastOptions.slowMode),
      notice: this.notice,
    };
    this.listeners.forEach((cb) => cb());
  }

  clearNotice(): void {
    if (this.notice !== null) {
      this.notice = null;
      this.emit();
    }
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
    if ((import.meta.env.VITE_RENDER_READ_ONLY_STAGING !== "true" && import.meta.env.VITE_RENDER_AUTH_TEST !== "true") && typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser synthesis errors
      }
    }
  }

  stop(clearHistory = false): void {
    this.playbackGeneration++;
    this.abortController?.abort();
    this.abortController = null;
    this.cleanupMedia();
    this.cancelBrowserSpeech();
    if (clearHistory) {
      this.lastSpokenText = "";
      this.notice = null;
    }
    this.isPlaying = false;
    this.emit();
  }

  /** Speaks via browser speechSynthesis (used directly or as server TTS fallback). */
  speakText(text: string, options: AudioPlaybackOptions): string {
    if((import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" || import.meta.env.VITE_RENDER_AUTH_TEST === "true")) return "";
    if (!text.trim() || options.locked) {
      return "";
    }
    if (options.hideAmounts && containsSpokenAmount(text)) {
      return "";
    }

    // Cancel any overlapping server audio or prior utterance first.
    const generation = ++this.playbackGeneration;
    this.abortController?.abort();
    this.abortController = null;
    this.cleanupMedia();
    this.cancelBrowserSpeech();

    this.lastSpokenText = text;
    this.lastTransport = "browser";
    this.lastOptions = { ...options };

    if (options.silentMode) {
      this.notice = null;
      this.isPlaying = false;
      this.emit();
      return text;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const matchedVoice = findMatchingBrowserVoice(options.language, options.localOnly);
      // NEVER read Telugu/Hindi/Indic text aloud with an English OS voice!
      if ((options.localOnly || options.language !== "en") && !matchedVoice) {
        this.notice = getMissingVoiceNotice(options.language);
        this.isPlaying = false;
        this.emit();
        options.onEnd?.();
        return "";
      }

      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = toBcp47Language(options.language);
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }
        utterance.rate = options.slowMode ? 0.84 : 1.0;
        this.notice = null;
        this.isPlaying = true;
        this.emit();
        options.onStart?.();
        const finish = () => {
          if (generation !== this.playbackGeneration) return;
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
      if (options.localOnly || options.language !== "en") {
        this.notice = getMissingVoiceNotice(options.language);
      }
      this.isPlaying = false;
      this.emit();
      if (options.localOnly) {
        options.onEnd?.();
        return "";
      }
    }
    return text;
  }

  private fallbackToLocalBrowser(text: string, options: AudioPlaybackOptions): { spoke: boolean; text: string; provider: string } {
    // Bind history before attempting speech, even if a profile guard returns
    // early: replay of a server hold must never re-dispatch the server.
    const localOptions = { ...options, localOnly: true };
    this.lastSpokenText = text;
    this.lastTransport = "browser";
    this.lastOptions = localOptions;
    const spoken = this.speakText(text, localOptions);
    if (!spoken || !this.isPlaying) {
      if (this.isPlaying) {
        this.isPlaying = false;
        this.emit();
        options.onEnd?.();
      }
      return { spoke: false, text, provider: options.language === "en" ? "caption-only" : "no-indic-voice" };
    }
    return { spoke: true, text, provider: "local-browser" };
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

    if (externalSignal?.aborted) return { spoke: false, text: "", provider: "aborted" };
    if (import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" || import.meta.env.VITE_RENDER_AUTH_TEST === "true") {
      // General server playback is unavailable in both hosted test profiles.
      // Their dedicated local practice controls are separate, never this API.
      this.stop(true);
      return { spoke: false, text, provider: "caption-only" };
    }
    if (options.localOnly) {
      this.speakText(text, options);
      return {
        spoke: this.isPlaying,
        text,
        provider: this.isPlaying ? "local-browser" : "caption-only",
      };
    }
    this.stop();
    this.notice = null;
    this.lastSpokenText = text;
    this.lastTransport = "server";
    this.lastOptions = { ...options };

    if (options.silentMode) {
      this.emit();
      return { spoke: false, text, provider: "silent" };
    }

    const controller = new AbortController();
    const generation = this.playbackGeneration;
    const forwardAbort = () => controller.abort();
    this.abortController = controller;
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", forwardAbort, { once: true });
      }
    }

    this.isPlaying = true;
    this.emit();
    options.onStart?.();

    try {
      if (controller.signal.aborted) return { spoke: false, text: "", provider: "aborted" };
      const res = await apiClient.synthesizeTts(
        {
          text: text.slice(0, 1000),
          language_code: toBcp47Language(options.language) as "te-IN",
          slow_mode: Boolean(options.slowMode),
        },
        controller.signal,
      );

      if (controller.signal.aborted || options.locked) {
        if (generation === this.playbackGeneration) {
          this.isPlaying = false; this.emit(); options.onEnd?.();
        }
        return { spoke: false, text: "", provider: "aborted" };
      }

      if (res.fallback_to_browser || !res.audio_base64) {
        return this.fallbackToLocalBrowser(text, options);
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
          // The provider renders the requested slow_mode in the audio itself.
          // Reapplying a client multiplier would slow it a second time.
          audio.playbackRate = 1.0;

          let finished = false;
          const finish = () => {
            if (finished) return;
            finished = true;
            controller.signal.removeEventListener("abort", finish);
            if (this.activeObjectUrl === url) this.cleanupMedia();
            if (generation === this.playbackGeneration) {
              this.isPlaying = false;
              this.emit();
            }
            resolve();
          };

          controller.signal.addEventListener("abort", finish, { once: true });
          if (controller.signal.aborted) { finish(); return; }
          audio.addEventListener("ended", finish, { once: true });
          audio.addEventListener("error", finish, { once: true });
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.catch === "function") {
            playPromise.catch(finish);
          } else {
            finish();
          }
        });

        if (controller.signal.aborted || generation !== this.playbackGeneration) {
          return { spoke: false, text: "", provider: "aborted" };
        }
        options.onEnd?.();
        return { spoke: true, text, provider: res.provider };
      }

      this.isPlaying = false;
      this.emit();
      options.onEnd?.();
      return { spoke: false, text, provider: res.provider };
    } catch {
      if (!controller.signal.aborted && !options.locked) {
        return this.fallbackToLocalBrowser(text, options);
      }
      if (generation === this.playbackGeneration) {
        this.isPlaying = false; this.emit(); options.onEnd?.();
      }
      return { spoke: false, text: "", provider: "aborted" };
    } finally {
      externalSignal?.removeEventListener("abort", forwardAbort);
      if (this.abortController === controller) {
        this.abortController = null;
      }
    }
  }

  repeatLastSpoken(slowMode?: boolean): string {
    if (!this.lastSpokenText) return "";
    const nextOptions: AudioPlaybackOptions = {
      ...this.lastOptions,
      slowMode: slowMode ?? this.lastOptions.slowMode,
    };
    // Never upgrade a local/caption example (or browser fallback) into a
    // server request by tapping Replay or Slow Replay.
    if (nextOptions.silentMode || nextOptions.localOnly || this.lastTransport === "browser") {
      return this.speakText(this.lastSpokenText, nextOptions);
    }
    const text = this.lastSpokenText;
    void this.playServerTts(text, nextOptions);
    return text;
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
