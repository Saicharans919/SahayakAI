import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";

describe("Phase 1 (F01) & Phase 2 (F02) Interactive Flows", () => {
  it("completes F01 onboarding without typing, computes ₹4,000 limit, and keeps QA harnesses out of citizen view", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(screen.getByTestId("biz-manual-edit-plan"));
    expect(screen.getByTestId("f01-flow")).toBeInTheDocument();
    expect(screen.getByTestId("fw-business-limit")).toHaveTextContent("₹4,000");

    expect(screen.queryByTestId("toggle-asr-outage")).not.toBeInTheDocument();
    expect(screen.queryByTestId("test-a02-reserve-warning")).not.toBeInTheDocument();
    expect(screen.queryByTestId("save-pin-demo-btn")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("hours-3"));
    fireEvent.click(screen.getByTestId("confirm-onboarding-btn"));
  });

  it("enforces F02 A05 compliance gate, humanized policy outcomes, and hides QA simulation buttons", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(screen.getByTestId("biz-manual-edit-plan"));
    expect(screen.getByTestId("f02-flow")).toBeInTheDocument();

    expect(screen.queryByTestId("sim-30-family-replies")).not.toBeInTheDocument();
    expect(screen.queryByTestId("add-refunded-order")).not.toBeInTheDocument();
    expect(screen.queryByTestId("add-duplicate-order")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("launch-pilot-btn"));
    expect(screen.getByTestId("a05-compliance-block-alert")).toBeInTheDocument();

    // Missing sales channel shows humanized Telugu outcome (zero raw missing_facts enum!)
    fireEvent.click(screen.getByTestId("channel-missing"));
    expect(screen.getByTestId("fssai-outcome")).not.toHaveTextContent("missing_facts");
    expect(screen.getByTestId("fssai-outcome")).toHaveTextContent("మరిన్ని వివరాలు కావాలి");

    // Delivery Aggregator shows humanized Telugu tax rule
    fireEvent.click(screen.getByTestId("channel-aggregator"));
    expect(screen.getByTestId("gst-outcome")).toHaveTextContent("Sec 9(5)");
    fireEvent.click(screen.getByTestId("acknowledge-compliance-btn"));
    fireEvent.click(screen.getByTestId("launch-pilot-btn"));
    expect(screen.queryByTestId("a05-compliance-block-alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("add-paid-neighbour-order"));
    expect(screen.getByTestId("ev-paid-count")).toHaveTextContent("1");
  });
});
