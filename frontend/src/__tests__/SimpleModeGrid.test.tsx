import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../api/client";
import { App } from "../App";

const FORBIDDEN_HOME_JARGON = [
  /Action Compiler/i,
  /Founder Context/i,
  /Deterministic Engine/i,
  /Evidence-to-Action/i,
  /Plan Repair/i,
  /Provenance/i,
  /\bRLS\b/i,
  /Atomic Commit/i,
  /Feature Flags/i,
  /QA Inspector/i,
  /Live DB Session/i,
];

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.location.hash = "";
});

describe("SahayakAI Co-Founder First Civic UI Shell", () => {
  it("renders calm Telugu Co-Founder workspace with 4 starter prompts, unified composer, 3-tab bottom nav, and zero jargon", async () => {
    render(<App initialLanguage="te" />);
    expect(await screen.findByTestId("cofounder-workspace")).toBeInTheDocument();
    expect(screen.getByTestId("cofounder-context-strip")).toBeInTheDocument();
    expect(screen.getByTestId("starter-prompt-0")).toBeInTheDocument();
    expect(await screen.findByTestId("starter-prompt-1")).toBeInTheDocument();
    expect(screen.getByTestId("starter-prompt-2")).toBeInTheDocument();
    expect(screen.getByTestId("starter-prompt-3")).toBeInTheDocument();
    expect(screen.getByTestId("cofounder-composer")).toBeInTheDocument();
    expect(screen.getByTestId("cofounder-speak-btn")).toBeInTheDocument();
    expect(screen.getByTestId("bottom-nav")).toBeInTheDocument();
    expect(screen.getByTestId("nav-cofounder")).toBeInTheDocument();
    expect(screen.getByTestId("nav-business")).toBeInTheDocument();
    expect(screen.getByTestId("nav-bill")).toBeInTheDocument();
    expect(screen.getByTestId("header-settings-btn")).toBeInTheDocument();

    expect(screen.queryByTestId("privacy-toggle-lock")).not.toBeInTheDocument();
    expect(screen.queryByTestId("practice-toggle")).not.toBeInTheDocument();
    expect(screen.queryByTestId("open-qa-inspector")).not.toBeInTheDocument();

    const bodyText = document.body.textContent ?? "";
    for (const pattern of FORBIDDEN_HOME_JARGON) {
      expect(bodyText).not.toMatch(pattern);
    }
  });

  it("keeps focus on the same Plan disclosure as its manual tools load or close", async () => {
    render(<App initialLanguage="en" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    const toggle = await screen.findByTestId("biz-manual-edit-plan");
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle).toHaveFocus();
    expect(await screen.findByTestId("f01-domain-heading")).toBeVisible();
    expect(screen.getByTestId("biz-manual-edit-plan")).toBe(toggle);
    expect(toggle).toHaveFocus();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });

  it("supports full Co-Founder Propose -> Optional Edit -> Approve -> Saved to My Business loop", async () => {
    const idea: NonNullable<Awaited<ReturnType<typeof apiClient.coFounderStream>>["turn"]> = {
      turn_id: "turn_test_1",
      transcript: "I want to start a mushroom business near me",
      language_code: "en-IN",
      intent: "explore_business",
      assistant_reply: "Here are 2 realistic mushroom business options with safe budget splits.",
      spoken_reply: "Here are 2 realistic mushroom business options with safe budget splits.",
      next_suggestions: ["Check profit for 15 packs"],
      provider: "mock",
      workflow_stage: "S1_IDEA_SETUP",
      completed_stages: [],
      resolved_area_type: "metro",
      proposal: {
        proposal_id: "prop_1",
        intent: "explore_business",
        title: "Mushroom Business Options",
        summary: "Pick one and approve to save.",
        can_approve: true,
        business_options: [
          {
            option_id: "opt_1",
            title: "Home Oyster Mushroom Grow Bags",
            business_category: "food",
            economic_archetype: "make_to_order",
            unit_label: "pack",
            why_it_fits: "Start with 25 bags in a cool room.",
            startup_cost_inr: "3500.00",
            recommended_total_savings_inr: "10000.00",
            recommended_home_reserve_inr: "6000.00",
            recommended_business_budget_inr: "4000.00",
            expected_daily_profit_min_inr: "270.00",
            expected_daily_profit_max_inr: "360.00",
            suggested_price_inr: "90.00",
            suggested_unit_cost_inr: "45.00",
            suggested_daily_units: 8,
            first_three_steps: ["Buy spawn", "Run 20-bag trial", "Pre-book packs"],
            schemes: [],
          },
        ],
        money_drafts: [],
        schemes: [],
        clarify_options: [],
      },
    };
    vi.spyOn(apiClient, "coFounderStream").mockImplementation(async (_request, onEvent) => {
      const payload = { turn: idea, proposals: [idea.proposal!], error: null, founder_case: null };
      onEvent({ version: 1, type: "final_turn", seq: 1, turn_id: idea.turn_id, payload });
      return payload;
    });
    const apply=vi.spyOn(apiClient, "coFounderApply").mockResolvedValue({
      applied: true,
      persisted_remotely: false,
      apply_type: "business_setup",
      message: "Saved to My Business ✓",
      total_savings_inr: "5000.00",
      household_reserve_inr: "2000.00",
      business_limit_inr: "3000.00",
      capital_reserve_warning: false,
      over_limit_by_inr: "0.00",
    });

    render(<App initialLanguage="en" />);
    fireEvent.click(await screen.findByTestId("starter-prompt-1"));
    expect(screen.queryByTestId("proposal-card-explore_business")).toBeNull();
    fireEvent.change(screen.getByTestId("personal-context-state"),{target:{value:"Telangana"}});
    fireEvent.change(screen.getByTestId("personal-context-hours"),{target:{value:"2"}});
    fireEvent.click(screen.getByTestId("personal-context-confirm"));fireEvent.click(screen.getByTestId("cofounder-send-btn"));

    expect(await screen.findByTestId("proposal-card-explore_business")).toBeInTheDocument();
    expect(screen.getByTestId("proposal-edit-panel")).toBeInTheDocument();
    expect(screen.getByTestId("proposal-edit-savings")).toHaveValue("");
    expect(screen.getByTestId("proposal-edit-reserve")).toHaveValue("");
    expect(screen.getByTestId("proposal-approve-btn")).toBeDisabled();
    fireEvent.change(screen.getByTestId("proposal-edit-savings"),{target:{value:"౫,౦౦౦"}});
    fireEvent.change(screen.getByTestId("proposal-edit-reserve"),{target:{value:"౨0౦౦"}});
    expect(screen.getByTestId("proposal-approve-btn")).toBeDisabled();
    fireEvent.change(screen.getByTestId("proposal-edit-reserve"),{target:{value:"౨,౦౦౦"}});
    expect(screen.getByTestId("proposal-approve-btn")).toBeEnabled();
    expect(screen.getByTestId("proposal-actual-budget")).toHaveTextContent("3,000");
    expect(apply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("proposal-approve-btn"));
    expect(await screen.findByTestId("proposal-saved-badge")).toBeInTheDocument();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0]![0].business_setup).toMatchObject({total_savings_inr:"5000",household_reserve_inr:"2000"});

    fireEvent.click(screen.getByTestId("proposal-view-business-btn"));
    expect(await screen.findByTestId("approved-business-plan-card")).toHaveTextContent(
      "Home Oyster Mushroom Grow Bags",
    );
  });

  it("opens big-button Language Bottom Sheet, switches languages, and toggles ₹100 practice banner inside Settings", async () => {
    render(<App initialLanguage="te" />);
    expect(document.documentElement.getAttribute("lang")).toBe("te");

    fireEvent.click(screen.getByTestId("lang-pill"));
    expect(screen.getByTestId("language-bottom-sheet")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("lang-option-en"));
    expect(document.documentElement.getAttribute("lang")).toBe("en");
    expect(screen.getByTestId("nav-cofounder")).toHaveTextContent("Co-Founder");

    fireEvent.click(screen.getByTestId("header-settings-btn"));
    fireEvent.click(await screen.findByTestId("practice-toggle"));
    expect(screen.getByTestId("practice-banner")).toBeInTheDocument();
  });

  it("opens UPI-style MoneySafetyModal from My Business Ledger with en-IN formatting and updates amount via keypad", async () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
    fireEvent.click(await screen.findByTestId("open-money-safety"));
    await waitFor(() => {
      expect(screen.getByTestId("money-safety-amount")).toHaveTextContent("₹0");
    });

    fireEvent.click(screen.getByRole("button", { name: "తుడువు" }));
    fireEvent.click(screen.getByRole("button", { name: "అంకె 6" }));
    fireEvent.click(screen.getByRole("button", { name: "అంకె 0" }));
    fireEvent.click(screen.getByRole("button", { name: "అంకె 0" }));
    expect(screen.getByTestId("money-safety-amount")).toHaveTextContent("₹600");
  });
});
