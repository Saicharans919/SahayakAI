import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../api/client";
import {
  containsSpokenAmount,
  getStaticCardAudioPath,
  playServerTts,
  speakText,
  stopSpeaking,
} from "../i18n/audioHelper";

describe("AudioHelper, TTS Blob URL revocation & privacy masking", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    stopSpeaking(true);
  });

  it("resolves BCP-47 static card WAV paths across all 6 languages", () => {
    expect(getStaticCardAudioPath("te", "f01")).toBe("/audio/te-IN/f01.wav");
    expect(getStaticCardAudioPath("hi", "f02")).toBe("/audio/hi-IN/f02.wav");
    expect(getStaticCardAudioPath("kn", "f03")).toBe("/audio/kn-IN/f03.wav");
    expect(getStaticCardAudioPath("ta", "f04")).toBe("/audio/ta-IN/f04.wav");
    expect(getStaticCardAudioPath("ml", "f05")).toBe("/audio/ml-IN/f05.wav");
    expect(getStaticCardAudioPath("en", "storefront")).toBe("/audio/en-IN/storefront.wav");
  });

  it("supports silent caption mode and slow mode cleanly without browser speechSynthesis", () => {
    expect(
      speakText("నమస్కారం", { language: "te", silentMode: true, slowMode: true }),
    ).toBe("నమస్కారం");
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
      provider: "gemini",
      slow_mode: true,
    });
    const origAudio = globalThis.Audio;
    const holder: { endedCb: (() => void) | null } = { endedCb: null };
    class FakeAudio {
      playbackRate = 1;
      addEventListener(ev: string, cb: () => void) {
        if (ev === "ended") holder.endedCb = cb;
      }
      play() {
        return Promise.resolve();
      }
      pause() {}
      removeAttribute() {}
    }
    globalThis.Audio = FakeAudio as unknown as typeof Audio;

    try {
      await playServerTts("Hello", { language: "en", slowMode: true });
      expect(createMock).toHaveBeenCalledTimes(1);
      holder.endedCb?.();
      expect(revokeMock).toHaveBeenCalledWith("blob:tts-test-1");
    } finally {
      globalThis.Audio = origAudio;
      Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: origCreate });
      Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: origRevoke });
    }
  });
});
