import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";

describe("Phase 3 (F03), Phase 4 (F04), and Phase 5 (F05 / ReadBill) Interactive Flows", () => {
  it("F03 verifies +20% shock (A06), 0-hour guard (A07), pre/post cancellation (A14), editable inputs, and Teach-Back (A13)", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(screen.getByTestId("biz-tab-profit"));
    expect(screen.getByTestId("f03-flow")).toBeInTheDocument();
    expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("₹300");
    expect(screen.getByTestId("f03-price-input")).toBeInTheDocument();
    expect(screen.getByTestId("f03-cost-input")).toBeInTheDocument();
    expect(screen.getByTestId("f03-units-input")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("toggle-cost-shock-20"));
    expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("₹160");

    fireEvent.click(screen.getByTestId("btn-cancel-4-preshop"));
    expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("₹180");

    fireEvent.click(screen.getByTestId("btn-cancel-4-postshop"));
    expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("-₹100");

    fireEvent.click(screen.getByTestId("btn-zero-hours"));
    expect(screen.getByTestId("f03-hourly-pay")).toHaveTextContent("0 గం");

    fireEvent.click(screen.getByTestId("tb-answer-wrong-profit"));
    expect(screen.getByTestId("teach-back-feedback")).toBeInTheDocument();
  });

  it("F04 verifies interactive clarification, draft rejection (A18), offline IndexedDB queue (A19), and Plan Repair (A14)", async () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(screen.getByTestId("biz-tab-ledger"));
    expect(screen.getByTestId("f04-flow")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("compiler-parse-voice"));
    expect(screen.getByTestId("compiler-ambiguity-box")).toBeInTheDocument();
    expect(screen.getByTestId("compiler-clarify-udhaar")).toBeInTheDocument();
    expect(screen.getByTestId("compiler-clarify-planned")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("compiler-reject-draft"));
    expect(screen.getByTestId("compiler-rejected-notice")).toBeInTheDocument();

    const headingText = screen.getByTestId("f04-compiler-heading").textContent ?? "";
    const voiceInput = screen.getByLabelText(headingText);
    fireEvent.change(voiceInput, { target: { value: "పాలు ₹150" } });
    fireEvent.click(screen.getByTestId("compiler-save-offline"));
    await waitFor(() => {
      expect(screen.getByTestId("offline-draft-saved-banner")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("trigger-cancel-plan-repair"));
    expect(screen.getByTestId("plan-repair-card")).toHaveTextContent("₹100");
  });

  it("ReadBill 3-step view scans bills safely and F05 shows humanized PMEGP paused card, consent block (A11), and backup fallback (A12)", () => {
    render(<App initialLanguage="te" />);

    // Split Read a Bill 3-step progressive view
    fireEvent.click(screen.getByTestId("nav-bill"));
    expect(screen.getByTestId("read-bill-view")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("scan-bill-btn"));
    const sandboxResult = screen.getByTestId("doc-sandbox-result");
    expect(sandboxResult).toHaveAttribute("data-tool-calls", "0");

    // Go My Business -> Schemes / Local Help
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(screen.getByTestId("biz-tab-schemes"));
    expect(screen.getByTestId("f05-flow")).toBeInTheDocument();
    expect(screen.queryByTestId("scan-injection-test-btn")).not.toBeInTheDocument();

    // A09: PMEGP live paused alert card with humanized Telugu label (no raw stale_or_paused!)
    const pmegpCard = screen.getByTestId("scheme-PMEGP_KVIC_STATUS");
    expect(pmegpCard).not.toHaveTextContent("stale_or_paused");
    expect(pmegpCard).toHaveTextContent("తాత్కాలికంగా నిలిపివేయబడింది");

    // Switch to Local Contacts & Business Summary tab
    fireEvent.click(screen.getByTestId("f05-tab-connect"));

    // A11: withdraw sharing consent -> advance referral is blocked
    fireEvent.click(screen.getByTestId("connect-consent-switch"));
    fireEvent.click(screen.getByTestId("advance-referral-btn"));
    expect(screen.getByTestId("a11-consent-blocked-banner")).toBeInTheDocument();

    // A12: mark unresolved -> verified backup contact card surfaced
    fireEvent.click(screen.getByTestId("mark-referral-unresolved-btn"));
    expect(screen.getByTestId("a12-fallback-contact-card")).toBeInTheDocument();
  });
});
