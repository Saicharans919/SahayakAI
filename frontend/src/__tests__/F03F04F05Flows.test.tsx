import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";

describe("Phase 3 (F03), Phase 4 (F04), and Phase 5 (F05) Interactive Flows", () => {
  it("F03 verifies +20% shock (A06), 0-hour guard (A07), pre/post cancellation (A14), and non-blocking Teach-Back (A13)", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("simple-card-f03").querySelector("button")!);
    expect(screen.getByTestId("f03-flow")).toBeInTheDocument();
    expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("₹300");

    // A06: +20% ingredient cost shock -> ₹160 profit
    fireEvent.click(screen.getByTestId("toggle-cost-shock-20"));
    expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("₹160");

    // A14: 4 cancelled pre-shop = ₹180 profit vs post-shop = -₹100 loss
    fireEvent.click(screen.getByTestId("btn-cancel-4-preshop"));
    expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("₹180");

    fireEvent.click(screen.getByTestId("btn-cancel-4-postshop"));
    expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("-₹100");

    // A07: zero-hour guard
    fireEvent.click(screen.getByTestId("btn-zero-hours"));
    expect(screen.getByTestId("f03-hourly-pay")).toHaveTextContent("0 గం");

    // A13: wrong teach-back answer gives simpler analogy without blocking
    fireEvent.click(screen.getByTestId("tb-answer-wrong-profit"));
    expect(screen.getByTestId("teach-back-feedback")).toBeInTheDocument();
  });

  it("F04 verifies ambiguity clarification, draft rejection (A18), offline IndexedDB queue (A19), and Plan Repair (A14)", async () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("simple-card-f04").querySelector("button")!);
    expect(screen.getByTestId("f04-flow")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("compiler-parse-voice"));
    expect(screen.getByTestId("compiler-ambiguity-box")).toBeInTheDocument();

    // A18: reject draft cleanly
    fireEvent.click(screen.getByTestId("compiler-reject-draft"));
    expect(screen.getByTestId("compiler-rejected-notice")).toBeInTheDocument();

    // A19: enter a real amount, save draft to IndexedDB offline queue & increment Pending Sync badge
    const headingText = screen.getByTestId("f04-compiler-heading").textContent ?? "";
    const voiceInput = screen.getByLabelText(headingText);
    fireEvent.change(voiceInput, { target: { value: "పాలు ₹150" } });
    fireEvent.click(screen.getByTestId("compiler-save-offline"));
    await waitFor(() => {
      expect(screen.getByTestId("offline-draft-saved-banner")).toBeInTheDocument();
    });

    // A14: post-shop cancellation updates Plan Repair tomorrow's 3 actions
    fireEvent.click(screen.getByTestId("trigger-cancel-plan-repair"));
    expect(screen.getByTestId("plan-repair-card")).toHaveTextContent("₹100");
  });

  it("F05 hides QA injection harness, scans bills safely, shows PMEGP paused card, consent block (A11), and backup fallback (A12)", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("simple-card-f05").querySelector("button")!);
    expect(screen.getByTestId("f05-flow")).toBeInTheDocument();

    // QA injection button must not appear in citizen F05 screen
    expect(screen.queryByTestId("scan-injection-test-btn")).not.toBeInTheDocument();

    // Normal bill scan flow works cleanly
    fireEvent.click(screen.getByTestId("scan-bill-btn"));
    const sandboxResult = screen.getByTestId("doc-sandbox-result");
    expect(sandboxResult).toHaveAttribute("data-tool-calls", "0");

    // A09: PMEGP live paused alert card
    expect(screen.getByTestId("scheme-PMEGP_KVIC_STATUS")).toHaveTextContent("stale_or_paused");

    // A11: withdraw sharing consent -> advance referral is blocked
    fireEvent.click(screen.getByTestId("connect-consent-switch"));
    fireEvent.click(screen.getByTestId("advance-referral-btn"));
    expect(screen.getByTestId("a11-consent-blocked-banner")).toBeInTheDocument();

    // A12: mark unresolved -> verified backup contact card surfaced
    fireEvent.click(screen.getByTestId("mark-referral-unresolved-btn"));
    expect(screen.getByTestId("a12-fallback-contact-card")).toBeInTheDocument();
  });
});
