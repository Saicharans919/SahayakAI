import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../api/client";
import {
  containsSpokenAmount,
  playServerTts,
  speakText,
  stopSpeaking,
} from "../i18n/audioHelper";
import { audioController } from "../voice/audioController";

describe("AudioHelper, TTS Blob URL revocation, Indic voice guard & privacy masking", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    stopSpeaking(true);
  });

  it("supports silent caption mode and slow mode cleanly without browser speechSynthesis", () => {
    expect(
      speakText("నమస్కారం", { language: "te", silentMode: true, slowMode: true }),
    ).toBe("నమస్కారం");
  });

  it("NEVER reads Telugu/Hindi text with an English-only Windows browser voice", async () => {
    const speakMock = vi.fn();
    const cancelMock = vi.fn();
    const origSynth = (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      value: {
        getVoices: () => [{ name: "Microsoft David - English (United States)", lang: "en-US" }],
        speak: speakMock,
        cancel: cancelMock,
      },
    });
    vi.spyOn(apiClient, "synthesizeTts").mockResolvedValue({
      audio_base64: "",
      mime_type: "audio/wav",
      language_code: "te-IN",
      char_count: 8,
      provider: "mock",
      slow_mode: false,
      fallback_to_browser: true,
    });

    try {
      const res = await playServerTts("నమస్కారం", { language: "te", silentMode: false });
      expect(res.provider).toBe("no-indic-voice");
      expect(speakMock).not.toHaveBeenCalled();
      expect(audioController.getSnapshot().notice).toContain("తెలుగు");
    } finally {
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        writable: true,
        value: origSynth,
      });
    }
  });

  it("suppresses masked/locked amount playback in both speakText and playServerTts", async () => {
    const ttsSpy = vi.spyOn(apiClient, "synthesizeTts");
    expect(containsSpokenAmount("Balance is ₹4,000")).toBe(true);
    expect(containsSpokenAmount("పాలు నూట ఇరవై")).toBe(false);

    expect(speakText("Amount ₹120", { language: "en", hideAmounts: true })).toBe("");
    const res = await playServerTts("Saved ₹120", { language: "en", hideAmounts: true });
    expect(res.provider).toBe("masked");
    expect(ttsSpy).not.toHaveBeenCalled();
  });

  it("creates and revokes Blob URL cleanly when playing server TTS WAV", async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const createMock = vi.fn(() => "blob:tts-test-1");
    const revokeMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: createMock });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: revokeMock });
    vi.spyOn(apiClient, "synthesizeTts").mockResolvedValue({
      audio_base64: btoa("RIFF0000WAVE"),
      mime_type: "audio/wav",
      language_code: "en-IN",
      char_count: 5,
      provider: "gemini_tts:gemini-2.5-flash-preview-tts",
      slow_mode: true,
      fallback_to_browser: false,
    });
    const origAudio = globalThis.Audio;
    const holder: { endedCb: (() => void) | null; rate?: number } = { endedCb: null };
    class FakeAudio {
      playbackRate = 1;
      addEventListener(ev: string, cb: () => void) {
        if (ev === "ended") holder.endedCb = cb;
      }
      play() {
        holder.rate = this.playbackRate;
        return Promise.resolve();
      }
      pause() {}
      removeAttribute() {}
    }
    globalThis.Audio = FakeAudio as unknown as typeof Audio;

    try {
      const playPromise = playServerTts("Hello", { language: "en", slowMode: true });
      await new Promise((r) => setTimeout(r, 10));
      expect(createMock).toHaveBeenCalledTimes(1);
      expect(apiClient.synthesizeTts).toHaveBeenCalledWith(expect.objectContaining({ slow_mode: true }), expect.any(AbortSignal));
      expect(holder.rate).toBe(1.0);
      holder.endedCb?.();
      await playPromise;
      expect(revokeMock).toHaveBeenCalledWith("blob:tts-test-1");
    } finally {
      globalThis.Audio = origAudio;
      Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: origCreate });
      Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: origRevoke });
    }
  });
});
