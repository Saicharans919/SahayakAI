import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";

describe("Phase 1 (F01) & Phase 2 (F02) Interactive Flows", () => {
  it("completes F01 onboarding without typing, computes ₹4,000 limit, and triggers A17 keypad fallback", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("simple-card-f01").querySelector("button")!);
    expect(screen.getByTestId("f01-flow")).toBeInTheDocument();
    expect(screen.getByTestId("fw-business-limit")).toHaveTextContent("₹4,000");

    fireEvent.click(screen.getByTestId("hours-3"));
    fireEvent.click(screen.getByTestId("confirm-onboarding-btn"));

    // A17 ASR outage keypad fallback banner
    fireEvent.click(screen.getByTestId("toggle-asr-outage"));
    expect(screen.getByTestId("asr-outage-keypad-banner")).toBeInTheDocument();
  });

  it("enforces F02 A05 compliance gate, A09 missing facts, A03 30-family weak flag, and A04 dedup/refund exclusion", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("simple-card-f02").querySelector("button")!);
    expect(screen.getByTestId("f02-flow")).toBeInTheDocument();

    // A05: Launching paid pilot before acknowledging compliance shows block alert
    fireEvent.click(screen.getByTestId("launch-pilot-btn"));
    expect(screen.getByTestId("a05-compliance-block-alert")).toBeInTheDocument();

    // A09: Missing sales channel switches FSSAI & GST to missing_facts
    fireEvent.click(screen.getByTestId("channel-missing"));
    expect(screen.getByTestId("fssai-outcome")).toHaveTextContent("missing_facts");

    // Select Delivery Aggregator (Sec 9(5)) and acknowledge compliance -> pilot unlocks
    fireEvent.click(screen.getByTestId("channel-aggregator"));
    expect(screen.getByTestId("gst-outcome")).toHaveTextContent("Sec 9(5)");
    fireEvent.click(screen.getByTestId("acknowledge-compliance-btn"));
    fireEvent.click(screen.getByTestId("launch-pilot-btn"));
    expect(screen.queryByTestId("a05-compliance-block-alert")).not.toBeInTheDocument();

    // A03: 30 family/friend replies + 0 paid orders flagged weak with family bias warning
    fireEvent.click(screen.getByTestId("sim-30-family-replies"));
    expect(screen.getByTestId("evidence-tier-badge")).toHaveTextContent("weak");
    expect(screen.getByTestId("family-bias-warning")).toBeInTheDocument();

    // A04: Adding a refunded order and duplicate UID excludes both from validated paid count
    fireEvent.click(screen.getByTestId("add-refunded-order"));
    expect(screen.getByTestId("ev-refund-count")).toHaveTextContent("1");
    expect(screen.getByTestId("ev-paid-count")).toHaveTextContent("0 (0 ext)");

    fireEvent.click(screen.getByTestId("add-duplicate-order"));
    expect(screen.getByTestId("duplicate-excluded-notice")).toBeInTheDocument();
  });
});
