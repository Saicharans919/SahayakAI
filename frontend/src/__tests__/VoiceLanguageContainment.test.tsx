import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient, type AuthTokenResponse, type QaPersonaResetResponse } from "../api/client";
import { LANG_STORAGE_KEY, SessionProvider, TOKEN_STORAGE_KEY, useSession, type SessionContextValue } from "../app/SessionProvider";
import { TaskProvider } from "../app/TaskProvider";
import { getTranslations, resolveEnabledLanguage, type Language } from "../i18n";
import { SAHAYAK_LOGOUT_SIGNAL_KEY } from "../offline/cachePurge";
import { audioController } from "../voice/audioController";
import * as capture from "../voice/capture";
import { VoiceDock } from "../voice/VoiceDock";
import { VoiceProvider, useVoice } from "../voice/VoiceProvider";

const payload = (preferred_language = "kn-IN") => ({
  access_token: "synthetic-new-token",
  founder_id: "synthetic-owner",
  display_name: "Synthetic",
  preferred_language,
} as AuthTokenResponse);
let latestSession: SessionContextValue;
function SessionProbe({ candidate = "kn" }: { candidate?: Language }) {
  const s = useSession();
  latestSession = s;
  return <>
    <output data-testid="probe">{s.phase}:{s.language ?? "unselected"}:{s.effectiveLanguage}:{s.sliceFlags.ENABLE_BETA_LANGUAGES ? "beta" : "primary"}:{s.founderId ?? "none"}:{s.hydrating ? "loading" : "settled"}</output>
    <button onClick={() => s.selectLanguage(candidate)}>Choose candidate</button>
    <button onClick={() => s.setSessionFromAuth(payload(candidate + "-IN"))}>Sign in</button>
    <button onClick={() => s.setSessionFromQaReset(payload(candidate + "-IN") as unknown as QaPersonaResetResponse)}>QA sign in</button>
    <button onClick={() => s.setPracticeMode(true)}>Practice</button>
  </>;
}

function permissionRows(granted: boolean) {
  return { dpdp_notice: "Synthetic only", consents: [{
    id: "fake-consent", purpose: "voice_transcription" as const,
    status: (granted ? "granted" : "withdrawn") as "granted" | "withdrawn",
    policy_version: "fixture", granted_at: "2026-12-01T00:00:00Z",
  }] };
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No network in this synthetic test")));
  vi.spyOn(apiClient, "getBootstrap").mockResolvedValue({
    slices: { ENABLE_BETA_LANGUAGES: true }, domain_packs: [],
  } as never);
  vi.spyOn(apiClient, "getMe").mockResolvedValue({
    id: "synthetic-owner", display_name: "Synthetic", preferred_language: "kn-IN",
    has_pin: false, inactivity_timeout_sec: 300,
  } as never);
  vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
    business_category: "custom", entry_mode: "start_new", unit_label: "item",
    offering_name: "Example", daily_hours: "2", skills: [], equipment: [],
    status: "proposed", version: 1,
  } as never);
  vi.spyOn(apiClient, "getCapitalFirewall").mockRejectedValue(new Error("No fixture balance"));
  vi.spyOn(apiClient, "listConsents").mockResolvedValue(permissionRows(false));
  vi.spyOn(apiClient, "updatePreferences").mockRejectedValue(new Error("No fixtures saved remotely"));
});
afterEach(() => {
  cleanup();
  audioController.stop(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Priority-language authority", () => {
  it.each(["kn", "ta", "ml"] as const)("cannot activate a persisted, initial or directly requested %s locale by default", async candidate => {
    window.localStorage.setItem(LANG_STORAGE_KEY, candidate + "-IN");
    expect(resolveEnabledLanguage(candidate)).toBeNull();
    const first = render(<SessionProvider><SessionProbe candidate={candidate} /></SessionProvider>);
    await waitFor(() => expect(latestSession.bootstrap?.slices.ENABLE_BETA_LANGUAGES).toBe(true));
    expect(screen.getByTestId("probe")).toHaveTextContent("guest:unselected:en:primary");
    expect(document.documentElement.lang).toBe("en");
    fireEvent.click(screen.getByText("Choose candidate"));
    expect(screen.getByTestId("probe")).toHaveTextContent("guest:unselected:en:primary");
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBe(candidate + "-IN");
    first.unmount();
    await act(async () => {
      render(<SessionProvider initialLanguage={candidate}><SessionProbe candidate={candidate} /></SessionProvider>);
    });
    expect(latestSession.language).toBeNull();
    expect(getTranslations(candidate).chooseLanguage).toBeTruthy();
  });

  it.each(["kn", "ta", "ml"] as const)("ignores %s preferred locale from auth, QA reset and profile hydration", async candidate => {
    vi.mocked(apiClient.getMe).mockResolvedValue({
      id: "synthetic-owner", display_name: "Synthetic", preferred_language: candidate + "-IN",
      has_pin: false, inactivity_timeout_sec: 300,
    } as never);
    const login = render(<SessionProvider><SessionProbe candidate={candidate} /></SessionProvider>);
    fireEvent.click(screen.getByText("Sign in"));
    await waitFor(() => expect(latestSession.founderId).toBe("synthetic-owner"));
    expect(latestSession.language).toBeNull();
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBeNull();
    login.unmount();
    window.localStorage.clear();
    const qa = render(<SessionProvider><SessionProbe candidate={candidate} /></SessionProvider>);
    fireEvent.click(screen.getByText("QA sign in"));
    await waitFor(() => expect(latestSession.founderId).toBe("synthetic-owner"));
    expect(latestSession.language).toBeNull();
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBeNull();
    qa.unmount();

    window.localStorage.setItem(TOKEN_STORAGE_KEY, "fixture-cold-token");
    render(<SessionProvider><SessionProbe candidate={candidate} /></SessionProvider>);
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("primary:synthetic-owner:settled"));
    expect(latestSession.language).toBeNull();
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBeNull();
    expect(apiClient.updatePreferences).not.toHaveBeenCalled();
  });

  it("permits an explicit beta QA fixture without changing default draft availability", async () => {
    await act(async () => {
      render(<SessionProvider initialLanguage="hi" initialSliceFlags={{ ENABLE_BETA_LANGUAGES: true }}><SessionProbe candidate="ta" /></SessionProvider>);
    });
    fireEvent.click(screen.getByText("Choose candidate"));
    expect(screen.getByTestId("probe")).toHaveTextContent("guest:ta:ta:beta");
    expect(document.documentElement.lang).toBe("ta");
    expect(window.localStorage.getItem(LANG_STORAGE_KEY)).toBe("ta");
  });
});

describe("Fresh adult owner entry", () => {
  it("cannot inherit a saved token, lock, preferences or server preference; requires a new login", async () => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, "old-fixture-token");
    window.localStorage.setItem(LANG_STORAGE_KEY, "en");
    window.localStorage.setItem("sahayak_session_locked", "1");
    window.localStorage.setItem("sahayak_has_pin", "1");
    window.localStorage.setItem("sahayak_theme", "dark");
    window.localStorage.setItem("sahayak_slow_voice", "1");
    vi.mocked(apiClient.getMe).mockResolvedValue({
      id: "synthetic-owner", display_name: "Synthetic", preferred_language: "hi-IN",
      has_pin: false, inactivity_timeout_sec: 300,
    } as never);
    render(<SessionProvider requireFreshAuth initialLanguage="te"><SessionProbe candidate="hi" /></SessionProvider>);
    expect(latestSession.phase).toBe("guest");
    expect(latestSession.authToken).toBeNull();
    expect(latestSession.hasPin).toBe(false);
    expect(latestSession.theme).toBe("light");
    expect(latestSession.slowVoice).toBe(false);
    expect(latestSession.language).toBe("te");
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: TOKEN_STORAGE_KEY, newValue: "other-fixture-token" })));
    fireEvent.click(screen.getByText("QA sign in"));
    expect(latestSession.authToken).toBeNull();
    expect(apiClient.getMe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Sign in"));
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("authenticated:te:te:primary:synthetic-owner:settled"));
    expect(apiClient.getMe).toHaveBeenCalledTimes(1);
    expect(apiClient.getMe).toHaveBeenCalledWith("synthetic-new-token");
    expect(apiClient.updatePreferences).not.toHaveBeenCalled();
  });

  it("a global crash purge retires a practice owner and a retained pre-purge auth callback", async () => {
    render(<SessionProvider initialLanguage="en"><SessionProbe /></SessionProvider>);
    fireEvent.click(screen.getByText("Sign in"));
    await waitFor(() => expect(latestSession.founderId).toBe("synthetic-owner"));
    fireEvent.click(screen.getByText("Practice"));
    const retainedLogin = latestSession.setSessionFromAuth;
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: TOKEN_STORAGE_KEY, oldValue: "unrelated-token", newValue: null })));
    expect(latestSession.authToken).toBe("synthetic-new-token");
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: SAHAYAK_LOGOUT_SIGNAL_KEY, newValue: "fixture-purge" })));
    expect(latestSession.phase).toBe("locked");
    expect(latestSession.authToken).toBeNull();
    expect(latestSession.practiceMode).toBe(false);
    act(() => retainedLogin(payload()));
    expect(latestSession.authToken).toBeNull();
    expect(latestSession.phase).toBe("locked");
  });
});

function VoiceProbe() {
  const v = useVoice();
  return <>
    <button onClick={v.openDock}>Open voice</button>
    <button onClick={() => { void v.allowMicAndStart(); }}>Mic directly</button>
    <button onClick={() => { void v.processTranscript("help"); }}>Reply directly</button>
    <VoiceDock />
  </>;
}

describe("Voice withdrawal and on-device preview", () => {
  it("shows the withdrawn notice without acquiring a mic, opening a file lease or sending TTS/ASR", async () => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, "fixture-token");
    const start = vi.fn().mockRejectedValue(new Error("No microphone in tests"));
    vi.spyOn(capture, "createVoiceCaptureController").mockReturnValue({
      start, cancel: vi.fn(), stop: vi.fn(async () => null),
      isSupported: () => true, isCapturing: () => false,
    });
    const tts = vi.spyOn(apiClient, "synthesizeTts");
    const asr = vi.spyOn(apiClient, "voiceTurn");
    render(<SessionProvider initialLanguage="en"><SessionProbe /><TaskProvider><VoiceProvider><VoiceProbe /></VoiceProvider></TaskProvider></SessionProvider>);
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("primary:synthetic-owner:settled"));
    fireEvent.click(screen.getByText("Open voice"));
    expect(screen.getByTestId("voice-error-box")).toHaveTextContent(getTranslations("en").voice.consentWithdrawnNotice);
    fireEvent.click(screen.getByText("Mic directly"));
    fireEvent.click(screen.getByTestId("voice-choose-upload"));
    fireEvent.click(screen.getByText("Reply directly"));
    expect(screen.getByTestId("voice-error-box")).toHaveTextContent(getTranslations("en").voice.consentWithdrawnNotice);
    expect(start).not.toHaveBeenCalled();
    expect(tts).not.toHaveBeenCalled();
    expect(asr).not.toHaveBeenCalled();
  });

  it("a guest's local reply cannot silently send reply text to the TTS endpoint", async () => {
    const tts = vi.spyOn(apiClient, "synthesizeTts");
    const readLocally = vi.spyOn(audioController, "speakText").mockReturnValue("");
    render(<SessionProvider initialLanguage="en"><TaskProvider><VoiceProvider><VoiceProbe /></VoiceProvider></TaskProvider></SessionProvider>);
    fireEvent.click(screen.getByText("Reply directly"));
    await waitFor(() => expect(readLocally).toHaveBeenCalledWith(getTranslations("en").voice.helpPrompt, expect.objectContaining({ localOnly: true })));
    expect(tts).not.toHaveBeenCalled();
  });

  it("local-only preview rejects remote, unverified and mismatched voices and never escalates to server on replay", async () => {
    const speak = vi.fn();
    const tts = vi.spyOn(apiClient, "synthesizeTts");
    vi.stubGlobal("speechSynthesis", {
      cancel: vi.fn(), speak,
      getVoices: () => [
        { lang: "en-IN", name: "Cloud English", localService: false },
        { lang: "en-IN", name: "Unverified English" },
        { lang: "hi-IN", name: "English name but Hindi locale", localService: true },
      ],
    });
    expect(audioController.speakText("Example", { language: "en", localOnly: true })).toBe("");
    audioController.repeatLastSpoken(true);
    const result = await audioController.playServerTts("Example", { language: "en", localOnly: true });
    expect(result.provider).toBe("caption-only");
    expect(speak).not.toHaveBeenCalled();
    expect(tts).not.toHaveBeenCalled();
  });

  it("uses a verified matching local voice on normal or slow replay without server calls", () => {
    const speak = vi.fn();
    const local = { lang: "en-IN", name: "Local", localService: true };
    vi.stubGlobal("speechSynthesis", { cancel: vi.fn(), speak, getVoices: () => [local] });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
    const tts = vi.spyOn(apiClient, "synthesizeTts");
    audioController.speakText("Example", { language: "en", localOnly: true });
    audioController.repeatLastSpoken(true);
    expect(speak).toHaveBeenCalledTimes(2);
    expect(speak.mock.calls[0][0]).toMatchObject({ text: "Example", voice: local, rate: 1 });
    expect(speak.mock.calls[1][0]).toMatchObject({ text: "Example", voice: local, rate: 0.84 });
    expect(tts).not.toHaveBeenCalled();
  });
});
