import { apiClient } from "../api/client";
import { toBcp47Language, type Language } from "./index";

export interface PlaybackOptions {
  language: Language;
  slowMode?: boolean;
  silentMode?: boolean;
  staticAudioClipPath?: string;
}

let lastSpokenText = "";
let lastOptions: PlaybackOptions = { language: "te", slowMode: false, silentMode: false };

function tryPlayAudioSrc(src: string, rate = 1.0): boolean {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return false;
  }
  try {
    const audio = new Audio(src);
    audio.playbackRate = rate;
    void audio.play().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

/**
 * Plays spoken regional feedback with slow-speed (0.75x) replay and silent caption mode.
 * Supports pre-cached static 6-card audio clips under /audio/{lang}/ and falls back to
 * Web Speech API cleanly in headless browsers.
 */
export function speakText(text: string, options: PlaybackOptions): string {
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

/** Calls /v1/compiler/tts (Sarvam/Gemini/BHASHINI/mock) and falls back cleanly offline. */
export async function playServerTts(
  text: string,
  options: PlaybackOptions,
): Promise<{ text: string; provider: string }> {
  if (options.silentMode) {
    return { text, provider: "silent" };
  }
  try {
    const res = await apiClient.synthesizeTts({
      text: text.slice(0, 1000),
      language_code: toBcp47Language(options.language) as "te-IN",
      slow_mode: Boolean(options.slowMode),
    });
    if (res.audio_base64) {
      tryPlayAudioSrc(
        `data:${res.mime_type};base64,${res.audio_base64}`,
        options.slowMode ? 0.75 : 1.0,
      );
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

export function stopSpeaking(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser synthesis errors
    }
  }
}
