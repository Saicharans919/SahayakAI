import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiClient, type BoundPreviewResponse } from "../api/client";
import { SessionProvider } from "../app/SessionProvider";
import { TaskProvider } from "../app/TaskProvider";
import { MoneySafetyModal } from "../components/MoneySafetyModal";
import { getTranslations } from "../i18n";
import { purgeAllSensitiveCaches } from "../offline/cachePurge";
import { listLocalDrafts } from "../offline/db";
import { listPendingOperations } from "../offline/syncWorker";

const t = getTranslations("en");

function makePreview(amount: string, actionId: string, rev: number): BoundPreviewResponse {
  return {
    action_id: actionId,
    action_type: "expense",
    amount_inr: amount,
    expected_record_version: rev,
    items: [{ item: "milk" }],
    preview_hash: `${rev}`.padStart(64, "a"),
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    practice_mode: false,
    capital_reserve_warning: false,
    over_limit_by_inr: "0.00",
    blocks_recording: false,
    readback_te: `₹${amount}`,
    readback_en: `Expense ₹${amount}`,
    readback_hi: `₹${amount}`,
  };
}

describe("EntryLifecycle — M4 unified EntryEditor, single-flight commit & reversal", () => {
  beforeEach(async () => {
    await purgeAllSensitiveCaches();
    window.localStorage.setItem("sahayak_auth_token", "tok_test");
    window.localStorage.setItem("sahayak_lang", "en");

    vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("skip"));
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      id: "founder_1",
      phone_e164: "+919000000001",
      display_name: "Lakshmi",
      preferred_language: "en-IN",
      has_pin: false,
      inactivity_timeout_sec: 300,
    } as never);
    vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
      business_category: "food",
      entry_mode: "start_new",
      unit_label: "meal",
      offering_name: "Tiffin",
      daily_hours: "4",
      skills: [],
      equipment: [],
      status: "confirmed",
      economic_archetype: "make_to_order",
      offer_card_type: "menu",
      requires_fssai: true,
      version: 1,
    } as never);
    vi.spyOn(apiClient, "getCapitalFirewall").mockResolvedValue({
      total_savings_inr: "10000.00",
      household_reserve_inr: "6000.00",
      business_limit_inr: "4000.00",
      spent_so_far_inr: "0.00",
      remaining_limit_inr: "4000.00",
      exceeds_business_limit: false,
    } as never);
    vi.spyOn(apiClient, "listConsents").mockResolvedValue({ consents: [] } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("edits ₹150 -> ₹120, aborts stale preview, enforces single-flight commit, shows verified receipt & reverses (B2)", async () => {
    const aborts: boolean[] = [];
    const previewSpy = vi.spyOn(apiClient, "previewAction").mockImplementation(async (body, _tok, sig) => {
      if (sig) {
        sig.addEventListener("abort", () => aborts.push(true));
      }
      return makePreview(String(body.amount_inr), body.action_id, body.expected_record_version);
    });

    let commitCalls = 0;
    const commitSpy = vi.spyOn(apiClient, "commitAction").mockImplementation(async (body) => {
      commitCalls += 1;
      await new Promise((r) => setTimeout(r, 25));
      return {
        committed: true,
        deduplicated: false,
        practice_mode: false,
        transaction_id: "txn-120-verified",
        operation_id: body.operation_id,
        amount_inr: String(body.amount_inr),
        capital_reserve_warning: false,
        over_limit_by_inr: "0.00",
        blocks_recording: false,
        receipt_te: "₹120 సేవ్ అయింది",
        receipt_en: "Saved ₹120",
        receipt_hi: "₹120 सेव हुआ",
      };
    });

    const reverseSpy = vi.spyOn(apiClient, "reverseAction").mockResolvedValue({
      reversal_txn_id: "txn-rev-120",
      reverses_txn_id: "txn-120-verified",
      amount_inr: "120.00",
      receipt_te: "రివర్స్ అయింది",
      receipt_en: "Linked reversal recorded for ₹120.00.",
      receipt_hi: "रिवर्सल दर्ज हो गया।",
    });

    const firewallSpy = vi.spyOn(apiClient, "getCapitalFirewall");

    render(
      <SessionProvider initialLanguage="en">
        <TaskProvider>
          <MoneySafetyModal open={true} onOpenChange={() => {}} initialAmount="150" t={t} />
        </TaskProvider>
      </SessionProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
    });
    expect(previewSpy).toHaveBeenCalled();

    // Edit amount ₹150 -> ₹120: immediately invalidates preview & triggers fresh preview
    fireEvent.change(screen.getByTestId("entry-amount-input"), { target: { value: "120" } });
    expect(screen.getByTestId("money-safety-amount")).toHaveTextContent("₹120");
    await waitFor(() => {
      expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
      expect(previewSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ amount_inr: "120.00" }),
        "tok_test",
        expect.any(AbortSignal),
      );
    });

    // Double-click confirm rapidly -> synchronous single-flight guard fires only 1 commit
    const confirmBtn = screen.getByTestId("entry-confirm-btn");
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByTestId("entry-receipt")).toBeInTheDocument();
    });
    expect(commitCalls).toBe(1);
    expect(commitSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("entry-receipt-amount")).toHaveTextContent("₹120");
    expect(screen.getByTestId("entry-receipt-txnid")).toHaveTextContent("txn-120-verified");

    const fwCountBeforeReverse = firewallSpy.mock.calls.length;

    // Reverse entry and confirm capital firewall refreshes (B2)
    fireEvent.click(screen.getByTestId("entry-receipt-reverse-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("entry-receipt-reversed-badge")).toBeInTheDocument();
    });
    expect(reverseSpy).toHaveBeenCalledTimes(1);
    expect(firewallSpy.mock.calls.length).toBeGreaterThan(fwCountBeforeReverse);
  });

  it("keeps mixed-script manual input unadmitted and supports native typing through a new exact preview", async () => {
    const preview = vi.spyOn(apiClient,"previewAction").mockImplementation(async body =>
      makePreview(String(body.amount_inr),body.action_id,body.expected_record_version));
    const commit = vi.spyOn(apiClient,"commitAction");
    render(<SessionProvider initialLanguage="en"><TaskProvider>
      <MoneySafetyModal open={true} onOpenChange={() => {}} initialAmount="150" t={t}/>
    </TaskProvider></SessionProvider>);
    await waitFor(() => expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    const input = screen.getByTestId("entry-amount-input");
    const prior = preview.mock.calls.length;
    for (const raw of ["३0౦0","౩౦౦०","३,०००.25","१20","౧20"]) {
      fireEvent.change(input,{target:{value:raw}});
      expect(input).toHaveValue(raw);
      expect(input).toHaveAttribute("aria-invalid","true");
      expect(screen.getByTestId("money-safety-amount")).toHaveTextContent("—");
      expect(screen.getByTestId("entry-reserve-pill")).toHaveTextContent(t.entries.mixedDigitsError);
      fireEvent.click(screen.getByRole("button",{name:"Digit 2"}));
      expect(input).toHaveValue(raw);
      expect(screen.getByTestId("entry-confirm-btn")).toBeDisabled();
    }
    expect(preview.mock.calls.length).toBe(prior);
    expect(commit).not.toHaveBeenCalled();
    await waitFor(async () => {
      const stored = await listLocalDrafts("founder_1");
      expect(stored.find(row => row.flow === "entries")?.payload.amountInr).toBe("");
    }, {timeout: 2000});
    expect(input).toHaveValue("౧20");
    // A user typing one native digit at a time must not create mixed scripts
    // merely because the controlled input previously displayed ASCII.
    for (const raw of ["౧","౧౨","౧౨౦","౧౨౦.","౧౨౦.౫","౧౨౦.౫౦"]) {
      fireEvent.change(input,{target:{value:raw}});
      expect(input).toHaveValue(raw);
    }
    await waitFor(() => expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    expect(preview.mock.calls.at(-1)?.[0].amount_inr).toBe("120.50");
    expect(input).toHaveAttribute("aria-invalid","false");
    expect(screen.getByTestId("money-safety-amount")).toHaveAttribute("aria-label",expect.stringContaining("₹120.50"));
    fireEvent.change(input,{target:{value:"౧౨"}});
    fireEvent.click(screen.getByRole("button",{name:"Digit 3"}));
    expect(input).toHaveValue("123");
    await waitFor(() => expect(preview.mock.calls.at(-1)?.[0].amount_inr).toBe("123.00"));
    expect(commit).not.toHaveBeenCalled();
  });

  it("shows zero fake receipt on 409 error and marks unknown on network drop", async () => {
    vi.spyOn(apiClient, "previewAction").mockImplementation(async (body) =>
      makePreview(String(body.amount_inr), body.action_id, body.expected_record_version),
    );
    vi.spyOn(apiClient, "commitAction")
      .mockRejectedValueOnce(new ApiError("Preview binding invalid", 409, "PREVIEW_BINDING_INVALID"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    render(
      <SessionProvider initialLanguage="en">
        <TaskProvider>
          <MoneySafetyModal open={true} onOpenChange={() => {}} initialAmount="120" t={t} />
        </TaskProvider>
      </SessionProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    fireEvent.click(screen.getByTestId("entry-confirm-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("entry-status-notice")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("entry-receipt")).not.toBeInTheDocument();

    // After fresh preview, simulate lost reply -> unknown state (persisted in IndexedDB!)
    await waitFor(() => expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    fireEvent.click(screen.getByTestId("entry-confirm-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("entry-check-status-btn")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("entry-receipt")).not.toBeInTheDocument();
    const ops = await listPendingOperations("founder_1");
    expect(ops[0]?.status).toBe("unknown");
  });
});
