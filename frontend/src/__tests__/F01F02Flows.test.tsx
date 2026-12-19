import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";

describe("Phase 1 (F01) & Phase 2 (F02) Interactive Flows", () => {
  it("completes F01 onboarding without typing, computes ₹4,000 limit, and keeps QA harnesses out of citizen view", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("simple-card-f01").querySelector("button")!);
    expect(screen.getByTestId("f01-flow")).toBeInTheDocument();
    expect(screen.getByTestId("fw-business-limit")).toHaveTextContent("₹4,000");

    // QA buttons & hardcoded PIN button must not appear in citizen F01 screen
    expect(screen.queryByTestId("toggle-asr-outage")).not.toBeInTheDocument();
    expect(screen.queryByTestId("test-a02-reserve-warning")).not.toBeInTheDocument();
    expect(screen.queryByTestId("save-pin-demo-btn")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("hours-3"));
    fireEvent.click(screen.getByTestId("confirm-onboarding-btn"));
  });

  it("enforces F02 A05 compliance gate, A09 missing facts, and hides QA simulation buttons", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("simple-card-f02").querySelector("button")!);
    expect(screen.getByTestId("f02-flow")).toBeInTheDocument();

    // QA simulation buttons must not appear in citizen F02 screen
    expect(screen.queryByTestId("sim-30-family-replies")).not.toBeInTheDocument();
    expect(screen.queryByTestId("add-refunded-order")).not.toBeInTheDocument();
    expect(screen.queryByTestId("add-duplicate-order")).not.toBeInTheDocument();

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

    // Real paid neighbour order button stays functional
    fireEvent.click(screen.getByTestId("add-paid-neighbour-order"));
    expect(screen.getByTestId("ev-paid-count")).toHaveTextContent("1");
  });
});
