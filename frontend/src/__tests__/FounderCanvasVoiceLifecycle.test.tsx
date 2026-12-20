import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { apiClient, type ActionDraftResponse, type VoiceTurnResponse } from "../api/client";
import { listLocalDrafts } from "../offline/db";
import { audioController } from "../voice/audioController";
import * as capture from "../voice/capture";

let App: typeof import("../App").App;
let ownerSequence = 0;

beforeAll(async () => {
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  ({ App } = await import("../App"));
});

afterAll(() => vi.unstubAllEnvs());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function deferred<T>() {
  let complete!: (value: T) => void;
  let fail!: (reason: Error) => void;
  const promise = new Promise<T>((resolve, reject) => { complete = resolve; fail = reject; });
  return { promise, complete, fail };
}

const clarification: VoiceTurnResponse = {
  status: "needs_clarification",
  transcript: "Synthetic first supplier entry",
  clarification_text: "Choose one fictional payment status",
  intent: "record_money",
  language_code: "en-IN",
  spoken_confirmation: "",
  provider: "test",
};

const answered: ActionDraftResponse = {
  status: "drafted",
  practice_mode: false,
  drafts: [{
    action_type: "expense", amount_inr: "25.00", items: [{ item: "Synthetic repair part" }],
    note: "Delayed synthetic voice answer",
  }],
};

function mockSession() {
  const owner = `local-voice-fixture-${++ownerSequence}`;
  window.localStorage.setItem("sahayak_auth_token", "synthetic-test-session");
  window.localStorage.setItem("sahayak_lang", "en");
  // All I/O is in-process; empty test File never reaches a real service.
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Test blocks network")));
  vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("No bootstrap in this test"));
  vi.spyOn(apiClient, "getMe").mockResolvedValue({
    id: owner, display_name: "Fictional member", preferred_language: "en-IN",
    has_pin: false, inactivity_timeout_sec: 300,
  } as never);
  vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
    business_category: "custom", entry_mode: "start_new", unit_label: "item",
    offering_name: "Synthetic practice kit", daily_hours: "2", status: "confirmed",
    skills: [], equipment: [], economic_archetype: "make_to_order", offer_card_type: "catalogue",
    requires_fssai: false, version: 1,
  } as never);
  vi.spyOn(apiClient, "getCapitalFirewall").mockRejectedValue(new Error("No stored amounts"));
  vi.spyOn(apiClient, "listConsents").mockResolvedValue({
    dpdp_notice: "Synthetic consent fixture",
    consents: [{
      id: "fixture-consent", purpose: "voice_transcription", status: "granted",
      policy_version: "fixture-version", granted_at: "2026-11-12T00:00:00Z",
    }],
  });
  vi.spyOn(apiClient, "previewAction").mockRejectedValue(new Error("No write preview"));
  const commit = vi.spyOn(apiClient, "commitAction").mockRejectedValue(new Error("No commit"));
  const start = vi.fn(async () => { throw new Error("Test blocks microphone"); });
  vi.spyOn(capture, "createVoiceCaptureController").mockImplementation(() => ({
    start, stop: vi.fn(async () => null), cancel: vi.fn(),
    isSupported: () => false, isCapturing: () => false,
  }));
  const speak = vi.spyOn(audioController, "playServerTts").mockResolvedValue({
    spoke: false, text: "", provider: "test",
  });
  const browserSpeak = vi.spyOn(audioController, "speakText").mockReturnValue("");
  return { owner, start, speak, browserSpeak, commit };
}

async function openEntry() {
  fireEvent.click(await screen.findByTestId("nav-business"));
  fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
  fireEvent.click(await screen.findByTestId("open-money-safety"));
  fireEvent.click(await screen.findByTestId("entry-voice-open"));
}

async function receiveSyntheticTranscript() {
  fireEvent.click(await screen.findByTestId("voice-consent-upload"));
  await act(async () => {
    fireEvent.change(screen.getByTestId("voice-dock-upload"), {
      target: { files: [new File([], "synthetic-empty.webm", { type: "audio/webm" })] },
    });
  });
}

function closeEntry() {
  fireEvent.click(within(screen.getByTestId("money-safety-modal")).getByRole("button", { name: "Close" }));
}

describe("Founder Canvas entry retires the legacy voice request", () => {
  it.each([
    { route: "clarification", settlement: "resolve" },
    { route: "clarification", settlement: "reject" },
    { route: "complex transcript", settlement: "resolve" },
    { route: "complex transcript", settlement: "reject" },
  ])("keeps Canvas typed-only after a late $route $settlement", async ({ route, settlement }) => {
    const { owner, start, speak, browserSpeak, commit } = mockSession();
    const pending = deferred<ActionDraftResponse>();
    const fromClarification = route === "clarification";
    const transcript = fromClarification ? clarification.transcript : "Synthetic tape 25 and clips 45";
    const voiceTurn = vi.spyOn(apiClient, "voiceTurn").mockResolvedValue({
      ...clarification,
      transcript,
      status: fromClarification ? "needs_clarification" : "ready",
    });
    // Deliberately ignore the signal so the UI must also reject the stale continuation.
    const compiler = vi.spyOn(apiClient, "draftAction").mockImplementation(() => pending.promise);

    render(<App initialLanguage="en" />);
    await openEntry();
    await receiveSyntheticTranscript();
    if (fromClarification) fireEvent.click(await screen.findByTestId("voice-clarify-paid_cash"));
    await waitFor(() => expect(compiler).toHaveBeenCalledOnce());
    expect(compiler.mock.calls[0]?.[0].transcript).toBe(transcript);
    const signal = compiler.mock.calls[0]?.[2];
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);

    closeEntry();
    expect(signal?.aborted).toBe(true);
    fireEvent.click(screen.getByTestId("nav-cofounder"));
    fireEvent.click(await screen.findByTestId("open-founder-canvas"));
    expect(await screen.findByTestId("founder-canvas-view")).toBeVisible();
    expect(screen.queryByTestId("cofounder-speak-btn")).not.toBeInTheDocument();

    await act(async () => {
      if (settlement === "resolve") pending.complete(answered);
      else pending.fail(new Error("Synthetic delayed failure"));
      await pending.promise.catch(() => {});
    });

    expect(screen.getByTestId("founder-canvas-view")).toBeVisible();
    for (const id of ["money-safety-modal", "voice-dock", "entry-voice-open", "voice-dock-upload",
      "spoken-caption-bar", "tts-fallback-notice"]) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
    expect(voiceTurn).toHaveBeenCalledOnce();
    expect(compiler).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
    expect(speak).not.toHaveBeenCalled();
    expect(browserSpeak).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();

    // Wait past the ordinary 500 ms draft autosave to verify no stale record was staged.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 550)); });
    const drafts = await listLocalDrafts(owner);
    expect(JSON.stringify(drafts)).not.toContain(transcript);
    expect(JSON.stringify(drafts)).not.toContain(answered.drafts![0]!.note);

    fireEvent.click(screen.getByTestId("nav-cofounder"));
    expect(screen.getByTestId("cofounder-speak-btn")).toBeVisible();
    await openEntry();
    expect(screen.getByTestId("voice-dock")).toBeVisible();
    expect(screen.getByTestId("voice-consent-upload")).toBeEnabled();
  });

  it("drops a pending upload reply after closing the sheet and entering Canvas", async () => {
    const { start, speak, browserSpeak, commit } = mockSession();
    const pending = deferred<VoiceTurnResponse>();
    const voiceTurn = vi.spyOn(apiClient, "voiceTurn").mockImplementation(() => pending.promise);
    const compiler = vi.spyOn(apiClient, "draftAction").mockRejectedValue(new Error("No compiler expected"));

    render(<App initialLanguage="en" />);
    await openEntry();
    await receiveSyntheticTranscript();
    expect(voiceTurn).toHaveBeenCalledOnce();
    const signal = voiceTurn.mock.calls[0]?.[2];
    expect(signal?.aborted).toBe(false);

    closeEntry();
    fireEvent.click(screen.getByTestId("nav-cofounder"));
    fireEvent.click(await screen.findByTestId("open-founder-canvas"));
    await act(async () => {
      pending.complete({
        ...clarification, status: "ready", drafts: answered.drafts,
      });
      await pending.promise;
    });

    expect(signal?.aborted).toBe(true);
    expect(await screen.findByTestId("founder-canvas-view")).toBeVisible();
    expect(screen.queryByTestId("money-safety-modal")).not.toBeInTheDocument();
    expect(screen.queryByTestId("voice-dock")).not.toBeInTheDocument();
    expect(compiler).not.toHaveBeenCalled();
    expect(speak).not.toHaveBeenCalled();
    expect(browserSpeak).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it("lets a current clarification complete in the normal Entry Sheet without a commit", async () => {
    const { start, commit } = mockSession();
    const pending = deferred<ActionDraftResponse>();
    vi.spyOn(apiClient, "voiceTurn").mockResolvedValue(clarification);
    const compiler = vi.spyOn(apiClient, "draftAction").mockImplementation(() => pending.promise);

    render(<App initialLanguage="en" />);
    await openEntry();
    await receiveSyntheticTranscript();
    fireEvent.click(await screen.findByTestId("voice-clarify-paid_cash"));
    expect(compiler.mock.calls[0]?.[2]?.aborted).toBe(false);
    await act(async () => { pending.complete(answered); await pending.promise; });
    expect(screen.getByTestId("money-safety-modal")).toBeVisible();
    expect(screen.getByTestId("entry-amount-input")).toHaveValue("25");
    expect(screen.queryByTestId("founder-canvas-view")).not.toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });
});
