import { apiClient } from "../api/client";
import { toBcp47Language, type Language } from "./index";

export interface PlaybackOptions {
  language: Language;
  slowMode?: boolean;
  silentMode?: boolean;
  hideAmounts?: boolean;
  staticAudioClipPath?: string;
}

const AMOUNT_PATTERN = /(₹|\b\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?\b|[\u0C66-\u0C6F\u0966-\u096F])/;

export function containsSpokenAmount(text: string): boolean {
  return AMOUNT_PATTERN.test(text);
}

let lastSpokenText = "";
let lastOptions: PlaybackOptions = { language: "te", slowMode: false, silentMode: false };
let activeObjectUrl: string | null = null;
let activeAudioEl: HTMLAudioElement | null = null;

function revokeActiveObjectUrl(): void {
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.removeAttribute("src");
    } catch {
      // Ignore audio pause errors
    }
    activeAudioEl = null;
  }
  if (activeObjectUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // Ignore revocation errors
    }
    activeObjectUrl = null;
  }
}

function tryPlayAudioSrc(src: string, rate = 1.0, onDone?: () => void): boolean {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    onDone?.();
    return false;
  }
  try {
    const audio = new Audio(src);
    activeAudioEl = audio;
    audio.playbackRate = rate;
    if (onDone) {
      audio.addEventListener("ended", onDone, { once: true });
      audio.addEventListener("error", onDone, { once: true });
    }
    const p = audio.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => onDone?.());
    }
    return true;
  } catch {
    onDone?.();
    return false;
  }
}

/**
 * Plays spoken regional feedback with slow-speed (0.75x) replay and silent caption mode.
 * Respects privacy masking (`hideAmounts`) by suppressing any text containing amounts.
 */
export function speakText(text: string, options: PlaybackOptions): string {
  if (options.hideAmounts && containsSpokenAmount(text)) {
    return "";
  }

  lastSpokenText = text;
  lastOptions = options;

  if (options.silentMode) {
    return text;
  }

  if (options.staticAudioClipPath) {
    tryPlayAudioSrc(options.staticAudioClipPath, options.slowMode ? 0.75 : 1.0);
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = toBcp47Language(options.language);
      utterance.rate = options.slowMode ? 0.75 : 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Safe silent fallback when TTS engine is unavailable
    }
  }
  return text;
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

/** Calls /v1/compiler/tts (Gemini/Sarvam/BHASHINI/mock), revokes Blob URLs cleanly, and falls back offline. */
export async function playServerTts(
  text: string,
  options: PlaybackOptions,
): Promise<{ text: string; provider: string }> {
  if (options.hideAmounts && containsSpokenAmount(text)) {
    return { text: "", provider: "masked" };
  }
  if (options.silentMode) {
    return { text, provider: "silent" };
  }

  revokeActiveObjectUrl();
  try {
    const res = await apiClient.synthesizeTts({
      text: text.slice(0, 1000),
      language_code: toBcp47Language(options.language) as "te-IN",
      slow_mode: Boolean(options.slowMode),
    });
    if (res.audio_base64) {
      if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
        const blob = base64ToBlob(res.audio_base64, res.mime_type || "audio/wav");
        const url = URL.createObjectURL(blob);
        activeObjectUrl = url;
        tryPlayAudioSrc(url, options.slowMode ? 0.75 : 1.0, () => {
          if (activeObjectUrl === url) {
            revokeActiveObjectUrl();
          }
        });
      } else {
        tryPlayAudioSrc(
          `data:${res.mime_type};base64,${res.audio_base64}`,
          options.slowMode ? 0.75 : 1.0,
        );
      }
    }
    return { text, provider: res.provider };
  } catch {
    speakText(text, options);
    return { text, provider: "web-speech-fallback" };
  }
}

export function getStaticCardAudioPath(language: Language, cardId: string): string {
  const bcp = toBcp47Language(language);
  return `/audio/${bcp}/${cardId}.wav`;
}

export function repeatLastSpoken(slowMode?: boolean): string {
  if (!lastSpokenText) return "";
  return speakText(lastSpokenText, {
    ...lastOptions,
    slowMode: slowMode ?? lastOptions.slowMode,
  });
}

export function stopSpeaking(clearHistory = false): void {
  revokeActiveObjectUrl();
  if (clearHistory) {
    lastSpokenText = "";
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser synthesis errors
    }
  }
}
