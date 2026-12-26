import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../api/client";
import { LanguageSheet } from "../components/LanguageSheet";
import { getTranslations } from "../i18n";
import { LanguageStart } from "../screens/LanguageStart";
import en from "../i18n/en.json";
import hi from "../i18n/hi.json";
import te from "../i18n/te.json";
import kn from "../i18n/kn.json";
import ta from "../i18n/ta.json";
import ml from "../i18n/ml.json";

const preload = vi.hoisted(() => vi.fn());
vi.mock("../i18n/fontLoader", () => ({ preloadAllLanguageFonts: preload }));

class Utterance {
  lang = "";
  voice: SpeechSynthesisVoice | null = null;
  rate = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly text: string) {}
}

afterEach(() => {
  cleanup();
  preload.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("language entry boundaries", () => {
  it("requests the compatibility preload only when draft choices are shown", () => {
    const select = vi.fn();
    const view = render(<LanguageStart onSelectLanguage={select} />);
    expect(preload).not.toHaveBeenCalled();
    for (const locale of ["kn", "ta", "ml"]) {
      expect(screen.queryByTestId("start-select-" + locale)).toBeNull();
    }
    view.rerender(<LanguageStart onSelectLanguage={select} showBetaLanguages />);
    expect(preload).toHaveBeenCalledTimes(1);
    for (const locale of ["kn", "ta", "ml"]) {
      expect(screen.getByTestId("start-select-" + locale)).toBeVisible();
    }
    expect(select).not.toHaveBeenCalled();
  });

  it("requests the compatibility preload only on an open sheet with draft choices", () => {
    const props = { activeLanguage:"en" as const, t:getTranslations("en"),
      onOpenChange:vi.fn(), onSelectLanguage:vi.fn() };
    const view = render(<LanguageSheet {...props} open={false} showBetaLanguages />);
    expect(preload).not.toHaveBeenCalled();
    view.rerender(<LanguageSheet {...props} open />);
    expect(screen.getByTestId("language-bottom-sheet")).toBeVisible();
    expect(preload).not.toHaveBeenCalled();
    expect(screen.queryByTestId("language-sheet-beta-section")).toBeNull();
    view.rerender(<LanguageSheet {...props} open showBetaLanguages />);
    expect(preload).toHaveBeenCalledTimes(1);
    for (const locale of ["kn", "ta", "ml"]) {
      expect(screen.getByTestId("lang-option-" + locale)).toBeVisible();
    }
  });

  it.each(["en", "hi", "te"] as const)("uses only a matching on-device voice, never a server, on %s preview", (locale) => {
    const local = { name:"Test local", lang:locale+"-IN", localService:true };
    const remote = { name:"Test remote", lang:locale+"-IN", localService:false };
    const speak = vi.fn();
    const fetcher = vi.fn().mockRejectedValue(new Error("Unexpected network"));
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
    vi.stubGlobal("speechSynthesis", { getVoices:() => [remote, local], speak, cancel:vi.fn() });
    const server = vi.spyOn(apiClient, "synthesizeTts");
    const select = vi.fn();
    render(<LanguageStart onSelectLanguage={select} />);
    fireEvent.click(screen.getByTestId("start-listen-" + locale));
    expect(screen.getByTestId("language-start-caption")).toHaveTextContent(getTranslations(locale).languageStart.exampleSentence);
    expect(speak).toHaveBeenCalledTimes(1);
    const utterance = speak.mock.calls[0][0] as Utterance;
    expect(utterance.voice).toBe(local);
    expect(utterance.rate).toBeCloseTo(0.84);
    expect(screen.getByTestId("start-listen-" + locale)).toHaveAttribute("aria-busy", "true");
    act(() => utterance.onend?.());
    expect(screen.getByTestId("start-listen-" + locale)).toHaveAttribute("aria-busy", "false");
    expect(server).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("sahayak_lang")).toBeNull();
    expect(preload).not.toHaveBeenCalled();
  });

  it.each(["en", "hi", "te"] as const)("uses captions only when %s has no matching on-device voice", (locale) => {
    const speak = vi.fn();
    const fetcher = vi.fn().mockRejectedValue(new Error("Unexpected network"));
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("speechSynthesis", { getVoices:() => [
      { name:"Remote", lang:locale+"-IN", localService:false },
      { name:"Undeclared", lang:locale+"-IN" },
    ], speak, cancel:vi.fn() });
    const server = vi.spyOn(apiClient, "synthesizeTts");
    render(<LanguageStart onSelectLanguage={vi.fn()} />);
    fireEvent.click(screen.getByTestId("start-listen-" + locale));
    expect(screen.getByTestId("language-start-caption")).toHaveTextContent(getTranslations(locale).languageStart.exampleSentence);
    expect(screen.getByTestId("start-listen-" + locale)).toHaveAttribute("aria-busy", "false");
    expect(speak).not.toHaveBeenCalled();
    expect(server).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("preserves the six translated assets while removing the legacy section number", () => {
    const keys = ["errorBody", "clearDevice", "clearDeviceFailed", "pinRequired"] as const;
    for (const bundle of [en, hi, te, kn, ta, ml]) {
      expect(bundle.flows.f02.channelAggregator).not.toContain("9(5)");
      expect(bundle.flows.f02.gstAggregatorTier).not.toContain("9(5)");
      for (const key of keys) expect(bundle.founderHelp[key].trim().length).toBeGreaterThan(0);
    }
  });
});
