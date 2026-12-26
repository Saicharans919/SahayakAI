import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient, type BoundPreviewResponse } from "../api/client";
import { SessionProvider } from "../app/SessionProvider";
import { TaskProvider } from "../app/TaskProvider";
import { MoneySafetyModal } from "../components/MoneySafetyModal";
import { getTranslations, type Language } from "../i18n";
import { uncheckedBudgetNote } from "../features/entries/preview";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(lang: Language) {
  window.localStorage.setItem("sahayak_auth_token", "synthetic-owner-token");
  window.localStorage.setItem("sahayak_lang", lang);
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("no real requests in this test"))));
  vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("fixture"));
  vi.spyOn(apiClient, "getMe").mockResolvedValue({
    id: "fixture-owner", display_name: "Fixture", preferred_language: lang + "-IN",
    has_pin: false, inactivity_timeout_sec: 300,
  } as never);
  vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({ business_category: "food", entry_mode: "start_new", unit_label: "meal", daily_hours: "4", skills: [], equipment: [], status: "confirmed", economic_archetype: "make_to_order", offer_card_type: "menu", requires_fssai: true, version: 1 } as never);
  vi.spyOn(apiClient, "getCapitalFirewall").mockRejectedValue(new Error("needs review"));
  vi.spyOn(apiClient, "listConsents").mockResolvedValue({ consents: [] } as never);
  const t = getTranslations(lang);
  render(
    <SessionProvider initialLanguage={lang}><TaskProvider>
      <MoneySafetyModal open={true} onOpenChange={() => {}} initialAmount="9999" t={t} />
    </TaskProvider></SessionProvider>,
  );
  return t;
}

describe("real expense readback / budget source", () => {
  it.each(["en", "te", "hi"] as const)("keeps unknown separate from overage and from recorded receipt (%s)", async lang => {
    let release!: (legacy: boolean) => void;
    const preview = vi.spyOn(apiClient, "previewAction").mockImplementation(body => new Promise(resolve => {
      release = legacy => resolve({
        action_id: body.action_id, action_type: body.action_type, amount_inr: String(body.amount_inr),
        expected_record_version: body.expected_record_version, items: [], preview_hash: "b".repeat(64),
        expires_at: new Date(Date.now() + 600_000).toISOString(), practice_mode: false,
        capital_reserve_warning: false, over_limit_by_inr: legacy ? "0.00" : null,
        ...(!legacy && { budget_review_needed: true }),
        blocks_recording: false, readback_en: "Fictional expense", readback_te: "ఖర్చు", readback_hi: "खर्च",
      } as BoundPreviewResponse);
    }));
    const commit = vi.spyOn(apiClient, "commitAction").mockImplementation(async body => ({
      committed: true, deduplicated: false, practice_mode: false, transaction_id: "fixture-receipt",
      operation_id: body.operation_id, amount_inr: String(body.amount_inr), capital_reserve_warning: false,
      budget_review_needed: true, over_limit_by_inr: null, blocks_recording: false,
      receipt_en: "Recorded expense", receipt_te: "ఖర్చు నమోదు", receipt_hi: "खर्च दर्ज",
    }));
    mount(lang);
    await waitFor(() => expect(preview).toHaveBeenCalled());
    expect(screen.getByTestId("entry-reserve-pill")).toHaveTextContent(uncheckedBudgetNote(lang, false));
    expect(screen.getByTestId("entry-confirm-btn")).toBeDisabled();
    await act(async () => release(false));
    await waitFor(() => expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    expect(screen.getByTestId("entry-reserve-pill")).toHaveTextContent(uncheckedBudgetNote(lang, true));
    expect(screen.getByTestId("entry-reserve-pill")).not.toHaveTextContent(/4[,.]?000|9999/);
    expect(commit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("entry-confirm-btn"));
    await waitFor(() => expect(screen.getByTestId("entry-receipt")).toBeInTheDocument());
    expect(screen.getByTestId("entry-receipt")).toHaveTextContent(uncheckedBudgetNote(lang, true));
    expect(screen.getByTestId("entry-receipt-txnid")).toHaveTextContent("fixture-receipt");
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("shows only the current checked finding, not a household safety guarantee (over=%s)", async over => {
    vi.spyOn(apiClient, "previewAction").mockImplementation(async body => ({
      action_id: body.action_id, action_type: body.action_type, amount_inr: String(body.amount_inr),
      expected_record_version: body.expected_record_version, items: [], preview_hash: "b".repeat(64),
      expires_at: new Date(Date.now() + 600_000).toISOString(), practice_mode: false,
      capital_reserve_warning: over, budget_review_needed: false, over_limit_by_inr: over ? "7.35" : "0.00",
      blocks_recording: false, warning_en: over ? "Reviewed expense exceeds the limit by ₹7.35" : null,
      readback_en: "Fictional expense", readback_te: "ఖర్చు",
    } as BoundPreviewResponse));
    const commit = vi.spyOn(apiClient, "commitAction");
    mount("en");
    await waitFor(() => expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    const note = screen.getByTestId("entry-reserve-pill");
    expect(note).toHaveTextContent(over ? /exceeds the limit by ₹7.35/ : /within the reviewed limit based on recorded spending/);
    expect(note).not.toHaveTextContent(/home savings stays safe/i);
    expect(commit).not.toHaveBeenCalled();
  });

  it("does not turn an older no-warning preview into a measured within-budget result", async () => {
    vi.spyOn(apiClient, "previewAction").mockImplementation(async body => ({
      action_id: body.action_id, action_type: body.action_type, amount_inr: String(body.amount_inr),
      expected_record_version: body.expected_record_version, items: [], preview_hash: "b".repeat(64),
      expires_at: new Date(Date.now() + 600_000).toISOString(), practice_mode: false,
      capital_reserve_warning: false, over_limit_by_inr: "0.00", blocks_recording: false,
      readback_en: "Fictional expense", readback_te: "ఖర్చు",
    } as BoundPreviewResponse));
    const commit = vi.spyOn(apiClient, "commitAction");
    mount("en");
    await waitFor(() => expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    expect(screen.getByTestId("entry-reserve-pill")).toHaveTextContent(uncheckedBudgetNote("en", false));
    expect(commit).not.toHaveBeenCalled();
  });
});
