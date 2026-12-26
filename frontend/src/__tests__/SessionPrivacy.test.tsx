import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EMPTY_COFOUNDER_STATE, saveCoFounderState } from "../app/coFounderStore";
import { App } from "../App";
import { listLocalDrafts, saveLocalDraft } from "../offline/db";

describe("First Visit LanguageStart, Privacy Masking, Practice & Logout Purge (M2/M3)", () => {
  it("shows LanguageStart on fresh visit without saving an implicit Telugu preference", async () => {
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
    expect(await screen.findByTestId("cofounder-workspace")).toBeInTheDocument();
  });

  it("ignores legacy guest saved budget and masks the amount UI when Hide Money is toggled", async () => {
    // Seed an actually approved synthetic plan, never rely on a default budget.
    saveCoFounderState({...EMPTY_COFOUNDER_STATE, approvedPlan: {"businessCategory":"food","offeringName":"QA tiffin plan","unitLabel":"meal","startupCostInr":2000,"totalSavingsInr":10500,"householdReserveInr":6500,"businessLimitInr":4000,"expectedDailyProfitMinInr":15,"expectedDailyProfitMaxInr":25,"firstThreeSteps":[],"schemes":[],"approvedAt":"2026-12-01T00:00:00Z"}});
    render(<App initialLanguage="en" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    const budgetEl = await screen.findByTestId("home-business-budget");
    expect(budgetEl).not.toHaveTextContent("₹4,000");
    expect(screen.getByTestId("home-savings-shield")).not.toHaveTextContent("₹6,500");

    fireEvent.click(screen.getByTestId("header-privacy-toggle"));
    expect(budgetEl).toHaveTextContent("••••");
    expect(budgetEl).not.toHaveAccessibleName(/4,000/);
    expect(screen.getByTestId("home-savings-shield")).toHaveTextContent("••••");
  });

  it("locks screen from Settings, hides header/nav/workspace, and unlocks cleanly", async () => {
    render(<App initialLanguage="en" />);
    fireEvent.click(screen.getByTestId("header-settings-btn"));
    fireEvent.click(await screen.findByTestId("privacy-toggle-lock"));
    expect(screen.getByTestId("privacy-lock-banner")).toBeInTheDocument();
    expect(screen.queryByTestId("cofounder-workspace")).not.toBeInTheDocument();
    expect(screen.queryByTestId("bottom-nav")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("guest-unlock-btn"));
    expect(screen.getByTestId("bottom-nav")).toBeInTheDocument();
  });

  it("purges localStorage and IndexedDB on Clear & Exit inside Settings", async () => {
    window.localStorage.setItem("sahayak_lang", "te");
    const privateDraft = (owner: string) => ({
      draft_id: owner + ":entry", owner_id: owner, revision: 1, flow: "entries",
      updated_at: "2026-12-01T00:00:00Z",
      payload: { draftId: "draft_fixture", kind: "expense", item: "rice", amountInr: "120.00", note: "" },
    });
    await saveLocalDraft(privateDraft("guest"));
    await saveLocalDraft(privateDraft("other-founder"));
    expect(await listLocalDrafts("guest")).toHaveLength(1);
    expect(await listLocalDrafts("other-founder")).toHaveLength(1);

    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("header-settings-btn"));
    fireEvent.click(await screen.findByTestId("privacy-logout-purge"));

    await waitFor(async () => {
      expect(await listLocalDrafts("guest")).toHaveLength(0);
    });
    expect(await listLocalDrafts("other-founder")).toHaveLength(1);
    expect(window.localStorage.getItem("sahayak_lang")).toBeNull();
    expect(screen.getByTestId("privacy-lock-banner")).toBeInTheDocument();
  });
});
