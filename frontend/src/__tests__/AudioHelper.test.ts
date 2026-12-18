import { describe, expect, it } from "vitest";

import { getStaticCardAudioPath, speakText } from "../i18n/audioHelper";

describe("AudioHelper & static card audio paths", () => {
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
});
