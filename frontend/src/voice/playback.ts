import { apiClient } from "../api/client";
import { toBcp47Language, type Language } from "../i18n";
import { containsSpokenAmount, speakText, stopSpeaking } from "../i18n/audioHelper";

function base64ToBlob(base64: string, mimeType: string): Blob {
  const clean = base64.includes(",") ? base64.split(",")[1] ?? "" : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || "audio/wav" });
}

export interface VoicePlaybackOptions {
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  locked: boolean;
  slowMode?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

export interface VoicePlaybackController {
  speak: (text: string, options: VoicePlaybackOptions) => Promise<{ spoke: boolean; provider: string }>;
  stop: () => void;
}

/**
 * Plays verified Gemini TTS WAV audio via Blob URL with guaranteed URL.revokeObjectURL cleanup
 * and strict privacy suppression (never speaks amounts when hideAmounts || locked).
 */
export function createVoicePlaybackController(): VoicePlaybackController {
  let activeAudio: HTMLAudioElement | null = null;
  let activeObjectUrl: string | null = null;
  let abortController: AbortController | null = null;

  function cleanupAudio() {
    if (activeAudio) {
      try {
        activeAudio.pause();
        activeAudio.removeAttribute("src");
      } catch {
        // Ignore cleanup errors
      }
      activeAudio = null;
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

  function stop() {
    abortController?.abort();
    abortController = null;
    cleanupAudio();
    stopSpeaking();
  }

  async function speak(
    text: string,
    options: VoicePlaybackOptions,
  ): Promise<{ spoke: boolean; provider: string }> {
    stop();

    if (!text.trim() || options.silentMode || options.locked) {
      return { spoke: false, provider: "suppressed" };
    }
    if (options.hideAmounts && containsSpokenAmount(text)) {
      return { spoke: false, provider: "masked" };
    }

    options.onStart?.();
    const controller = new AbortController();
    abortController = controller;

    try {
      const res = await apiClient.synthesizeTts(
        {
          text: text.slice(0, 1000),
          language_code: toBcp47Language(options.language) as "te-IN",
          slow_mode: Boolean(options.slowMode),
        },
        controller.signal,
      );

      if (controller.signal.aborted) {
        options.onEnd?.();
        return { spoke: false, provider: "aborted" };
      }

      if (res.fallback_to_browser || !res.audio_base64) {
        speakText(text, {
          language: options.language,
          silentMode: options.silentMode,
          slowMode: options.slowMode,
          hideAmounts: options.hideAmounts,
        });
        options.onEnd?.();
        return { spoke: true, provider: "web-speech-fallback" };
      }

      if (
        res.audio_base64 &&
        typeof Audio !== "undefined" &&
        typeof URL !== "undefined" &&
        typeof URL.createObjectURL === "function"
      ) {
        const blob = base64ToBlob(res.audio_base64, res.mime_type || "audio/wav");
        const url = URL.createObjectURL(blob);
        activeObjectUrl = url;

        await new Promise<void>((resolve) => {
          const audio = new Audio(url);
          activeAudio = audio;
          // Server already applies slow pace metadata; avoid double-slowing (0.75 * 0.75).
          audio.playbackRate = 1.0;

          const finish = () => {
            if (activeObjectUrl === url) {
              cleanupAudio();
            } else if (typeof URL.revokeObjectURL === "function") {
              try {
                URL.revokeObjectURL(url);
              } catch {
                // ignore
              }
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
        return { spoke: true, provider: res.provider };
      }

      options.onEnd?.();
      return { spoke: false, provider: res.provider };
    } catch {
      if (!controller.signal.aborted && !options.locked) {
        speakText(text, {
          language: options.language,
          silentMode: options.silentMode,
          slowMode: options.slowMode,
          hideAmounts: options.hideAmounts,
        });
      }
      options.onEnd?.();
      return { spoke: !controller.signal.aborted, provider: "web-speech-fallback" };
    } finally {
      if (abortController === controller) {
        abortController = null;
      }
    }
  }

  return { speak, stop };
}
