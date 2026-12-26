import "fake-indexeddb/auto";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiClient } from "../api/client";
import { formatApiError } from "../api/requestPolicy";
import { SessionProvider } from "../app/SessionProvider";
import { TaskProvider } from "../app/TaskProvider";
import { F04OperateShell } from "../features/f04_operate";
import { F05SupportShell } from "../features/f05_support";
import { getTranslations } from "../i18n";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { enqueueOfflineOperation, flushPendingOperations, listPendingOperations } from "../offline/syncWorker";
import { VoiceProvider } from "../voice/VoiceProvider";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("Milestone 2 hardening — language lock, debouncing, resilience & offline re-preview", () => {
  it("formatApiError handles Safari/Firefox network errors, TimeoutError, and Hindi ApiError", () => {
    expect(formatApiError(new Error("Load failed"), "hi")).toContain("इंटरनेट नहीं है");
    expect(formatApiError(new Error("NetworkError when attempting to fetch resource."), "te")).toContain(
      "ఇంటర్నెట్",
    );
    const timeoutErr = new DOMException("Request timed out", "TimeoutError");
    expect(formatApiError(timeoutErr, "en")).toContain("timed out");
    const apiErr = new ApiError("Server denied", 403, "DOCUMENT_CONSENT_REQUIRED", "తెలుగు లోపం", "दस्तावेज़ अनुमति चाहिए।");
    expect(formatApiError(apiErr, "hi")).toBe("दस्तावेज़ अनुमति चाहिए।");
    expect(formatApiError(apiErr, "te")).toBe("తెలుగు లోపం");
  });

  it("syncWorker automatically re-fetches a fresh preview_hash for placeholder offline entries", async () => {
    const op = await enqueueOfflineOperation({
      owner_id: "founder-m2",
      action_id: "act_offline_m2",
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "0".repeat(64),
      expires_at: null,
      payload: { amount_inr: "250.00", item: "Milk", note: "Morning milk" },
    });

    const freshHash = "a".repeat(64);
    const previewSpy = vi.spyOn(apiClient, "previewAction").mockResolvedValue({
      action_id: "act_offline_m2",
      action_type: "expense",
      amount_inr: "250.00",
      expected_record_version: 1,
      items: [{ item: "Milk" }],
      preview_hash: freshHash,
      expires_at: new Date(Date.now() + 600_000).toISOString(),
      practice_mode: false,
      capital_reserve_warning: false,
      over_limit_by_inr: "0.00",
      blocks_recording: false,
      readback_te: "ok",
      readback_en: "ok",
    });
    const batchSpy = vi.spyOn(apiClient, "syncOfflineBatch").mockResolvedValue({
      results: [{ operation_id: op.operation_id, status: "committed" }],
      batch_rolled_back: false,
    });
    vi.spyOn(apiClient, "getOperationStatus").mockResolvedValue({
      operation_id: op.operation_id,
      transaction_id: "txn-m2-1",
      action_type: "expense",
      amount_inr: "250.00",
      note: "Morning milk",
      status: "committed",
    });

    const res = await flushPendingOperations("fake-jwt", "founder-m2");
    expect(previewSpy).toHaveBeenCalledTimes(1);
    expect(batchSpy).toHaveBeenCalledTimes(1);
    expect(batchSpy.mock.calls[0]?.[0].operations[0]?.preview_hash).toBe(freshHash);
    expect(res.syncedCount).toBe(1);
    expect(await listPendingOperations("founder-m2")).toHaveLength(0);
  });

  it("F04 starts with empty input (no Telugu prefill in English or Hindi) and localized placeholder", () => {
    const foodPack = FALLBACK_DOMAIN_PACKS[0]!;
    const enT = getTranslations("en");
    const hiT = getTranslations("hi");

    const { rerender } = render(
      <SessionProvider initialLanguage="en">
        <TaskProvider>
          <VoiceProvider activeBusinessCategory="food">
            <F04OperateShell
              t={enT}
              language="en"
              authToken={null}
              domainPack={foodPack}
              sliceFlags={{}}
              onPendingSyncChange={() => {}}
              onCaptionUpdate={() => {}}
            />
          </VoiceProvider>
        </TaskProvider>
      </SessionProvider>,
    );

    const enInput = screen.getByTestId("f04-money-note") as HTMLInputElement;
    expect(enInput.value).toBe("");
    expect(screen.getByTestId("f04-compiler-heading")).toHaveTextContent("Check what happened with the money");

    rerender(
      <SessionProvider initialLanguage="hi">
        <TaskProvider>
          <VoiceProvider activeBusinessCategory="food">
            <F04OperateShell
              t={hiT}
              language="hi"
              authToken={null}
              domainPack={foodPack}
              sliceFlags={{}}
              onPendingSyncChange={() => {}}
              onCaptionUpdate={() => {}}
            />
          </VoiceProvider>
        </TaskProvider>
      </SessionProvider>,
    );

    const hiInput = screen.getByTestId("f04-money-note") as HTMLInputElement;
    expect(hiInput.value).toBe("");
    expect(screen.getByTestId("f04-compiler-heading")).toHaveTextContent("पैसे के बारे में क्या हुआ");
  });

  it("F05 keeps entered preparation facts local even after the old screening delay", async () => {
    vi.useFakeTimers();
    const network = vi.fn().mockRejectedValue(new Error("No network in F05 fixture"));
    vi.stubGlobal("fetch", network);
    vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("Synthetic signed-out offline bootstrap"));
    const screenSpy = vi.spyOn(apiClient, "screenAllSchemes").mockResolvedValue({
      business_category: "food",
      evaluated_as_of: "2026-04-01",
      pmegp_paused_alert: true,
      items: [],
    });
    vi.spyOn(apiClient, "listSupportResources").mockResolvedValue([]);

    const foodPack = FALLBACK_DOMAIN_PACKS[0]!;
    const t = getTranslations("en");
    render(
      <SessionProvider initialLanguage="en">
        <F05SupportShell
          t={t}
          language="en"
          silentMode={true}
          authToken={null}
          domainPack={foodPack}
          sliceFlags={{}}
          businessLimitInr={4000}
          onCaptionUpdate={() => {}}
        />
      </SessionProvider>,
    );

    const region = screen.getByTestId("f05-scheme-region");
    expect(region).toHaveValue("unknown");
    fireEvent.change(region, { target: { value: "andhra" } });
    fireEvent.change(screen.getByTestId("f05-scheme-shop"), { target: { value: "no" } });
    expect(screen.getByTestId("f05-scheme-vendor")).toHaveValue("unknown");

    await act(async () => {
      vi.advanceTimersByTime(450);
    });
    expect(screenSpy).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
    expect(screen.getByTestId("f05-scheme-not-checked")).toHaveTextContent("No current rules have been checked");
  });
});
