import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { enqueueOfflineOperation, getPendingOperationCount } from "../offline/syncWorker";

describe("First Visit LanguageStart, Privacy Masking, Practice & Logout Purge (M2/M3)", () => {
  it("shows LanguageStart on fresh visit without saving an implicit Telugu preference", () => {
    window.localStorage.clear();
    render(<App />);
    expect(screen.getByTestId("language-start-screen")).toBeInTheDocument();
    expect(screen.getByTestId("start-card-te")).toBeInTheDocument();
    expect(screen.getByTestId("start-card-hi")).toBeInTheDocument();
    expect(screen.getByTestId("start-card-en")).toBeInTheDocument();
    expect(window.localStorage.getItem("sahayak_lang")).toBeNull();

    fireEvent.click(screen.getByTestId("start-listen-hi"));
    expect(screen.getByTestId("language-start-caption")).toBeInTheDocument();
    expect(window.localStorage.getItem("sahayak_lang")).toBeNull();

    fireEvent.click(screen.getByTestId("start-select-hi"));
    expect(window.localStorage.getItem("sahayak_lang")).toBe("hi");
    expect(document.documentElement.getAttribute("lang")).toBe("hi");
    expect(screen.getByTestId("home-money-summary")).toBeInTheDocument();
  });

  it("masks UI amounts AND accessible aria-labels when Hide Money is toggled", () => {
    render(<App initialLanguage="en" />);
    const budgetEl = screen.getByTestId("home-business-budget");
    expect(budgetEl).toHaveTextContent("₹4,000");

    fireEvent.click(screen.getByTestId("header-privacy-toggle"));
    expect(budgetEl).toHaveTextContent("₹ ••••");
    expect(budgetEl.getAttribute("aria-label")).toMatch(/hidden/i);
    expect(screen.getByTestId("home-savings-shield").getAttribute("aria-label")).toMatch(/hidden/i);
  });

  it("locks screen from Settings, hides header/nav/Home summary, and unlocks cleanly", () => {
    render(<App initialLanguage="en" />);
    fireEvent.click(screen.getByTestId("nav-more"));
    fireEvent.click(screen.getByTestId("privacy-toggle-lock"));
    expect(screen.getByTestId("privacy-lock-banner")).toBeInTheDocument();
    expect(screen.queryByTestId("home-money-summary")).not.toBeInTheDocument();
    expect(screen.queryByTestId("bottom-nav")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("guest-unlock-btn"));
    expect(screen.getByTestId("bottom-nav")).toBeInTheDocument();
  });

  it("purges localStorage and IndexedDB on Clear & Exit inside Settings", async () => {
    window.localStorage.setItem("sahayak_lang", "te");
    await enqueueOfflineOperation({
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "a".repeat(64),
      payload: { amount_inr: "120.00" },
    });
    expect(await getPendingOperationCount()).toBeGreaterThanOrEqual(1);

    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("nav-more"));
    fireEvent.click(screen.getByTestId("privacy-logout-purge"));

    await waitFor(async () => {
      expect(await getPendingOperationCount()).toBe(0);
    });
    expect(window.localStorage.length).toBe(0);
    expect(screen.getByTestId("privacy-lock-banner")).toBeInTheDocument();
  });
});
