import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../api/client";
import { audioController } from "../voice/audioController";

const modes = ["denied", "held", "fallback_response", "empty_audio"] as const;
type Mode = typeof modes[number];

function rejectedOrFallback(mode: Mode, languageCode: "en-IN" | "hi-IN" | "te-IN") {
  const tts = vi.spyOn(apiClient, "synthesizeTts");
  if (mode === "denied" || mode === "held") {
    return tts.mockRejectedValue(Object.assign(new Error("Synthetic playback hold"), {
      status: mode === "denied" ? 403 : 503,
    }));
  }
  return tts.mockResolvedValue({
    audio_base64: "",
    mime_type: "audio/wav",
    language_code: languageCode,
    char_count: 7,
    provider: "mock",
    slow_mode: false,
    fallback_to_browser: mode === "fallback_response",
  });
}

function fakeVoices(voices: Array<{lang: string; name: string; localService?: boolean}>) {
  const speak = vi.fn();
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    constructor(readonly text: string) {}
  });
  vi.stubGlobal("speechSynthesis", {cancel: vi.fn(), speak, getVoices: () => voices});
  return speak;
}

describe("Server TTS fallbacks must remain local-only", () => {
  afterEach(() => {
    audioController.stop(true);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each(modes)("caption only for remote/unverified English voices after %s; replay stays local", async mode => {
    const speak = fakeVoices([
      {lang:"en-IN", name:"Cloud English", localService:false},
      {lang:"en-IN", name:"Unverified English"},
      {lang:"hi-IN", name:"Wrong language", localService:true},
    ]);
    const tts = rejectedOrFallback(mode,"en-IN");
    const result = await audioController.playServerTts("Example", {language:"en"});
    expect(result).toMatchObject({spoke:false, text:"Example", provider:"caption-only"});
    expect(speak).not.toHaveBeenCalled();
    audioController.repeatLastSpoken(true);
    expect(speak).not.toHaveBeenCalled();
    expect(tts).toHaveBeenCalledTimes(1);
  });

  it.each(modes)("chooses the verified local Hindi voice after %s; replay never sends", async mode => {
    const local = {lang:"hi-IN", name:"Local Hindi", localService:true};
    const speak = fakeVoices([
      {lang:"hi-IN", name:"Cloud Hindi", localService:false},
      {lang:"hi-IN", name:"Unverified Hindi"},
      local,
    ]);
    const tts = rejectedOrFallback(mode,"hi-IN");
    const result = await audioController.playServerTts("उदाहरण", {language:"hi"});
    expect(result).toMatchObject({spoke:true, text:"उदाहरण", provider:"local-browser"});
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toMatchObject({text:"उदाहरण", voice:local, rate:1});
    audioController.repeatLastSpoken(true);
    expect(speak).toHaveBeenCalledTimes(2);
    expect(speak.mock.calls[1][0]).toMatchObject({voice:local, rate:0.84});
    expect(tts).toHaveBeenCalledTimes(1);
  });
  it.each(["VITE_RENDER_AUTH_TEST","VITE_RENDER_READ_ONLY_STAGING"])(
    "hosted profile %s never submits general server playback or stores replay history", async flag => {
      vi.stubEnv(flag,"true");
      const tts = rejectedOrFallback("held","en-IN");
      const speak = fakeVoices([{lang:"en-IN",name:"Local",localService:true}]);
      const result = await audioController.playServerTts("Example",{language:"en"});
      expect(result).toMatchObject({spoke:false,text:"Example",provider:"caption-only"});
      expect(audioController.getSnapshot()).toMatchObject({isPlaying:false,lastText:""});
      expect(audioController.repeatLastSpoken(true)).toBe("");
      expect(tts).not.toHaveBeenCalled();
      expect(speak).not.toHaveBeenCalled();
    });

  it.each(["VITE_RENDER_AUTH_TEST","VITE_RENDER_READ_ONLY_STAGING"])(
    "if a profile gate closes during a pending server request, %s retires replay and playing", async flag => {
      let reject!: (error: Error) => void;
      const tts = vi.spyOn(apiClient,"synthesizeTts").mockImplementation(
        () => new Promise((_,fail)=>{reject=fail;})
      );
      const speak = fakeVoices([{lang:"en-IN",name:"Local",localService:true}]);
      const playing = audioController.playServerTts("Example",{language:"en"});
      expect(tts).toHaveBeenCalledOnce();
      vi.stubEnv(flag,"true");
      reject(new Error("Synthetic playback hold"));
      const result=await playing;
      expect(result).toMatchObject({spoke:false,text:"Example",provider:"caption-only"});
      expect(audioController.getSnapshot().isPlaying).toBe(false);
      expect(audioController.repeatLastSpoken(true)).toBe("");
      expect(tts).toHaveBeenCalledTimes(1);
      expect(speak).not.toHaveBeenCalled();
    });

  it("recognizes a verified Telugu on-device voice without choosing a remote first match", async () => {
    const local={lang:"te-IN",name:"Local Telugu",localService:true};
    const speak=fakeVoices([{lang:"te-IN",name:"Cloud Telugu",localService:false},local]);
    const tts=rejectedOrFallback("held","te-IN");
    expect(await audioController.playServerTts("నమస్కారం",{language:"te"}))
      .toMatchObject({spoke:true,provider:"local-browser"});
    expect(speak.mock.calls[0][0]).toMatchObject({voice:local});
    audioController.repeatLastSpoken();
    expect(tts).toHaveBeenCalledOnce();
  });

});
