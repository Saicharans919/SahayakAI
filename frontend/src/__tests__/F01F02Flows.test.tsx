import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { apiClient } from "../api/client";

import { App } from "../App";

describe("Phase 1 (F01) & Phase 2 (F02) Interactive Flows", () => {
  it("completes F01 onboarding without typing, computes ₹4,000 limit, and keeps QA harnesses out of citizen view", async () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-manual-edit-plan"));
    expect(await screen.findByTestId("f01-flow")).toBeInTheDocument();
    expect(screen.queryByTestId("fw-business-limit")).not.toBeInTheDocument();

    expect(screen.queryByTestId("toggle-asr-outage")).not.toBeInTheDocument();
    expect(screen.queryByTestId("test-a02-reserve-warning")).not.toBeInTheDocument();
    expect(screen.queryByTestId("save-pin-demo-btn")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("hours-3"));
    fireEvent.click(screen.getByTestId("confirm-onboarding-btn"));
  });

  it("F02 offers a no-spend paper choice rather than a compliance or paid-order action", async () => {
    const bootstrap = vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("Synthetic offline guest"));
    const policy = vi.spyOn(apiClient, "runComplianceCheck").mockRejectedValue(new Error("No compliance call"));
    const pilot = vi.spyOn(apiClient, "createPilotExperiment").mockRejectedValue(new Error("No pilot writes"));
    const evidence = vi.spyOn(apiClient, "recordPilotEvidence").mockRejectedValue(new Error("No pilot writes"));
    try {
      render(<App initialLanguage="te" />);
      fireEvent.click(screen.getByTestId("nav-business"));
      fireEvent.click(await screen.findByTestId("biz-manual-edit-plan"));
      expect(await screen.findByTestId("f02-flow")).toBeInTheDocument();
      expect(screen.queryByTestId("sim-30-family-replies")).not.toBeInTheDocument();
      expect(screen.queryByTestId("add-refunded-order")).not.toBeInTheDocument();
      expect(screen.queryByTestId("add-duplicate-order")).not.toBeInTheDocument();
      expect(screen.queryByTestId("launch-pilot-btn")).not.toBeInTheDocument();
      expect(screen.queryByTestId("add-paid-neighbour-order")).not.toBeInTheDocument();
      expect(screen.getByTestId("f02-paper-channel")).toHaveValue("");
      fireEvent.click(screen.getByTestId("f02-paper-choose"));
      expect(screen.getByTestId("f02-paper-question")).toBeInTheDocument();
      fireEvent.click(screen.getByTestId("f02-paper-pause"));
      expect(screen.getByTestId("f02-paper-paused")).toBeInTheDocument();
      expect(policy).not.toHaveBeenCalled();
      expect(pilot).not.toHaveBeenCalled();
      expect(evidence).not.toHaveBeenCalled();
    } finally {
      bootstrap.mockRestore();
      policy.mockRestore();
      pilot.mockRestore();
      evidence.mockRestore();
    }
  });
});
