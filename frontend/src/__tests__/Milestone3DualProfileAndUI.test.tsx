import "fake-indexeddb/auto";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../api/client";
import { App } from "../App";
import { HAS_PIN_STORAGE_KEY, LOCKED_STORAGE_KEY, TOKEN_STORAGE_KEY } from "../app/SessionProvider";
import { INITIAL_TASK_STATE, taskReducer } from "../app/taskReducer";
import { audioController } from "../voice/audioController";
import { getAudioFilenameForMime } from "../voice/capture";
import { interpretUtterance } from "../voice/interpret";
import { listLocalDrafts, saveLocalDraft } from "../offline/db";
import { formatInr, humanizePolicyOutcome, humanizeSupportCategory } from "../i18n/humanize";

afterEach(() => {
  vi.restoreAllMocks();
  audioController.stop(true);
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.location.hash = "";
});

describe("Milestone 3 — Dual-Profile Voice Engine, Audio Controller & Civic Privacy", () => {
  it("P0 voice negation safety: never commits on negative confirmations across hi/te/en", () => {
    const cancelSamples: Array<[string, "hi" | "te" | "en"]> = [
      ["मत लिखो", "hi"],
      ["नहीं लिखना", "hi"],
      ["नहीं", "hi"],
      ["రాయి వద్దు", "te"],
      ["వద్దు", "te"],
      ["ఆపు", "te"],
      ["don't save", "en"],
      ["do not save", "en"],
      ["cancel", "en"],
      ["stop", "en"],
      ["no", "en"],
      ["don't save 120", "en"],
    ];
    for (const [phrase, lang] of cancelSamples) {
      expect(
        interpretUtterance(phrase, { language: lang, hasActiveDraft: true }),
        `Expected stop_cancel for "${phrase}"`,
      ).toEqual({ type: "stop_cancel" });
    }
  });

  it("manual-edit protection: 'make it 120' updates amount without overwriting manual item", () => {
    const intent = interpretUtterance("make it 120", { language: "en", hasActiveDraft: true });
    expect(intent).toEqual({ type: "correction", amountInr: "120" });
    expect("item" in intent ? intent.item : undefined).toBeUndefined();

    // Verify revision guard skips overwriting manually edited item while applying amount
    let state = taskReducer(INITIAL_TASK_STATE, {
      type: "START_DRAFT",
      draftId: "drf_guard",
      kind: "expense",
      item: "Milk",
      amountInr: "100",
    });
    const baseRevs = { ...state.draft!.fieldRevisions };

    // User manually types "Fresh Milk" while voice/ASR is in flight
    state = taskReducer(state, {
      type: "EDIT_DRAFT",
      patch: { item: "Fresh Milk" },
      source: "manual",
    });

    // Delayed voice update tries to set BOTH item="Old" and amountInr="120"
    state = taskReducer(state, {
      type: "EDIT_DRAFT",
      patch: { item: "Old", amountInr: "120" },
      source: "voice",
      baseFieldRevisions: baseRevs,
    });
    expect(state.draft?.item).toBe("Fresh Milk");
    expect(state.draft?.amountInr).toBe("120");
    expect(state.draft?.voiceFilledFields.amountInr?.previousValue).toBe("100");

    // 1-tap Undo restores previous value cleanly
    state = taskReducer(state, { type: "UNDO_VOICE_FIELD", field: "amountInr" });
    expect(state.draft?.amountInr).toBe("100");
    expect(state.draft?.voiceFilledFields.amountInr).toBeUndefined();
  });

  it("preserves full multi-draft queue (drafts[0..N]) without dropping drafts[1..N]", () => {
    let state = taskReducer(INITIAL_TASK_STATE, {
      type: "START_DRAFT_QUEUE",
      draftId: "drf_q1",
      drafts: [
        { kind: "sale", item: "Tiffin", amountInr: "500", note: "10 tiffins", counterpartyLabel: "" },
        { kind: "expense", item: "Vegetables", amountInr: "600", note: "veg", counterpartyLabel: "" },
      ],
      voiceFilled: true,
    });
    expect(state.draftQueue).toHaveLength(2);
    expect(state.draft?.amountInr).toBe("500");

    state = taskReducer(state, { type: "SELECT_QUEUED_DRAFT", index: 1, draftId: "drf_q2" });
    expect(state.draftQueueIndex).toBe(1);
    expect(state.draft?.item).toBe("Vegetables");
    expect(state.draft?.amountInr).toBe("600");
  });

  it("unified audioController tracks lastSpokenText, barge-in stop, and MIME filename helper", () => {
    expect(getAudioFilenameForMime("audio/mp4")).toBe("recording.mp4");
    expect(getAudioFilenameForMime("audio/ogg;codecs=opus")).toBe("recording.ogg");
    expect(getAudioFilenameForMime("audio/webm;codecs=opus")).toBe("recording.webm");

    audioController.speakText("Hello farmer", { language: "en", silentMode: true });
    expect(audioController.getSnapshot().lastText).toBe("Hello farmer");
    expect(audioController.repeatLastSpoken(true)).toBe("Hello farmer");
    audioController.stop(true);
    expect(audioController.getSnapshot().lastText).toBe("");
    expect(audioController.getSnapshot().isPlaying).toBe(false);
  });

  it("formats Indian rupee grouping and humanizes raw backend enums", () => {
    expect(formatInr(150000)).toBe("₹1,50,000");
    expect(formatInr(150000, { hideAmounts: true })).toBe("₹ ••••");
    expect(humanizePolicyOutcome("applicable", "te")).not.toContain("applicable");
    expect(humanizePolicyOutcome("stale_or_paused", "hi")).not.toContain("stale_or_paused");
    expect(humanizeSupportCategory("bank_bc", "en")).toBe("Bank Helpdesk");
  });

  it("persists PIN lock across reload, hides header/nav/modals, and blocks authenticated calls", async () => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, "tok_locked");
    window.localStorage.setItem(LOCKED_STORAGE_KEY, "1");
    window.localStorage.setItem(HAS_PIN_STORAGE_KEY, "1");
    const getMeSpy = vi.spyOn(apiClient, "getMe").mockRejectedValue(new Error("Synthetic offline account"));
    const verifySpy = vi
      .spyOn(apiClient, "verifyPin")
      .mockResolvedValue({ verified: true, remaining_attempts: 5 });
    vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("offline"));

    render(<App initialLanguage="en" />);

    expect(screen.getByTestId("privacy-lock-banner")).toBeInTheDocument();
    expect(screen.queryByTestId("bottom-nav")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lang-pill")).not.toBeInTheDocument();
    expect(screen.queryByTestId("home-money-summary")).not.toBeInTheDocument();
    expect(getMeSpy).not.toHaveBeenCalled();

    // Entering valid PIN unlocks and clears persisted lock flag
    fireEvent.change(screen.getByTestId("pin-unlock-input"), { target: { value: "2468" } });
    fireEvent.click(screen.getByTestId("pin-unlock-submit"));
    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledWith("2468", "tok_locked", expect.any(AbortSignal));
      expect(window.localStorage.getItem(LOCKED_STORAGE_KEY)).toBeNull();
    });
  });

  it("enforces hideAmounts masking across F04 Daily Work UI", async () => {
    render(<App initialLanguage="en" />);
    fireEvent.click(screen.getByTestId("header-privacy-toggle"));
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
    // Private mode removes the finance panel (including its amount-bearing accessible tree).
    expect(screen.queryByTestId("f04-flow")).not.toBeInTheDocument();
    expect(screen.queryByTestId("udhaar-total-due")).not.toBeInTheDocument();
    expect(screen.getByRole("tabpanel")).not.toHaveTextContent(/₹[\s\d,.]*\d/);
    fireEvent.click(screen.getByTestId("header-privacy-toggle"));
    expect(await screen.findByTestId("f04-flow")).toBeInTheDocument();
  });

  it("does not restore a legacy guest draft, preserves it untouched, and keeps navigation functional", async () => {
    await saveLocalDraft({
      draft_id: "guest:active_entry_draft",
      owner_id: "guest",
      flow: "entries",
      revision: 2,
      payload: {
        draftId: "drf_restored",
        kind: "expense",
        item: "Sugar",
        amountInr: "240",
        note: "shop sugar",
        counterpartyLabel: "",
        fieldRevisions: { kind: 0, item: 1, amountInr: 1, note: 0, counterpartyLabel: 0 },
      },
      updated_at: new Date().toISOString(),
    });
    const before = await listLocalDrafts("guest");
    expect(before).toHaveLength(1);
    vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("Synthetic offline bootstrap"));
    vi.spyOn(apiClient, "previewAction").mockRejectedValue(new Error("No preview for guest"));
    const put = vi.spyOn(window.IDBObjectStore.prototype, "put");
    const add = vi.spyOn(window.IDBObjectStore.prototype, "add");

    render(<App initialLanguage="en" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    expect(window.location.hash).toBe("#/business");
    fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
    await act(async () => { await vi.dynamicImportSettled(); });
    fireEvent.click(await screen.findByTestId("open-money-safety"));
    expect(await screen.findByTestId("entry-item-input")).toHaveValue("");
    expect(screen.getByTestId("entry-amount-input")).not.toHaveValue("240");
    expect(screen.getByTestId("entry-note-input")).toHaveValue("");
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(await listLocalDrafts("guest")).toEqual(before);
    expect([...put.mock.contexts, ...add.mock.contexts].some(store =>
      store instanceof window.IDBObjectStore && store.name === "drafts")).toBe(false);
  });
});
