import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../api/client";

import { App } from "../App";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Phase 3 (F03), Phase 4 (F04), and Phase 5 (F05 / ReadBill) Interactive Flows", () => {
  it("legacy guest finance holds instead of inventing an estimate or enabling account actions", async () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-tab-profit"));
    expect(await screen.findByTestId("f03-flow")).toBeInTheDocument();
    expect(screen.getByTestId("f03-guest-note")).toBeVisible();
    for (const id of ["f03-actual-profit", "f03-price-input", "f03-cost-input", "f03-units-input",
      "toggle-cost-shock-20", "btn-cancel-4-preshop", "btn-cancel-4-postshop"]) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
  });

  it("F04 uses private money intent readback without a parser or raw queue, and keeps Plan Repair (A14)", async () => {
    const network = vi.fn().mockRejectedValue(new Error("No network in F04 fixture"));
    vi.stubGlobal("fetch", network);
    vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("Synthetic signed-out offline bootstrap"));
    const parser = vi.spyOn(apiClient, "draftAction").mockRejectedValue(new Error("No parser in F04 private readback"));
    render(<App initialLanguage="te" />);
    fireEvent.click(await screen.findByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
    expect(await screen.findByTestId("f04-flow")).toBeInTheDocument();

    const note = "repu ₹314 plan";
    fireEvent.change(screen.getByTestId("f04-money-note"), { target: { value: note } });
    fireEvent.change(screen.getByTestId("f04-money-direction"), { target: { value: "planned" } });
    fireEvent.click(screen.getByTestId("f04-money-review"));
    expect(screen.getByTestId("f04-money-reviewed-note").textContent).toBe(note);
    expect(screen.queryByTestId("f04-money-amount")).not.toBeInTheDocument();
    expect(screen.queryByTestId("f04-money-reviewed-amount")).not.toBeInTheDocument();
    expect(screen.queryByTestId("compiler-save-offline")).not.toBeInTheDocument();
    expect(screen.queryByTestId("offline-draft-saved-banner")).not.toBeInTheDocument();
    expect(parser).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("trigger-cancel-plan-repair"));
    expect(screen.getByTestId("plan-repair-card")).not.toHaveTextContent("₹100");
  });

  it("ReadBill 3-step view scans bills safely and unverified F05 preserves Connect consent and backup", async () => {
    const network = vi.fn().mockRejectedValue(new Error("No network in F05 fixture"));
    vi.stubGlobal("fetch", network);
    vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("Synthetic signed-out offline bootstrap"));
    const policy = vi.spyOn(apiClient, "screenAllSchemes");
    const directory = vi.spyOn(apiClient, "listSupportResources").mockResolvedValue([]);
    vi.spyOn(apiClient, "listReferrals").mockResolvedValue([]);
    render(<App initialLanguage="te" />);

    // Split Read a Bill 3-step progressive view (guest practice flow — no OCR call without consent/auth)
    fireEvent.click(screen.getByTestId("nav-bill"));
    expect(await screen.findByTestId("read-bill-view")).toBeInTheDocument();
    expect(screen.queryByTestId("scan-bill-btn")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("bill-practice-open"));
    expect(screen.getByTestId("bill-practice-card")).toBeInTheDocument();

    // Go My Business -> Schemes / Local Help
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-tab-schemes"));
    expect(await screen.findByTestId("f05-flow")).toBeInTheDocument();
    expect(screen.queryByTestId("scan-injection-test-btn")).not.toBeInTheDocument();

    // No evidence was admitted; the Schemes panel does not advertise a rule status.
    expect(screen.queryByTestId("scheme-PMEGP_KVIC_STATUS")).not.toBeInTheDocument();
    expect(screen.getByTestId("f05-scheme-not-checked")).toBeInTheDocument();
    expect(screen.getByTestId("f05-scheme-question")).toBeInTheDocument();

    // Switch to Local Contacts & Business Summary tab (paper-only in guest mode)
    fireEvent.click(screen.getByTestId("f05-tab-connect"));
    expect(screen.getByTestId("connect-referral-card")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("f05-connect-pause"));
    expect(screen.getByTestId("f05-connect-paused")).toBeInTheDocument();
    await waitFor(() => expect(directory).toHaveBeenCalledTimes(1));
    expect(policy).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
  });
});
