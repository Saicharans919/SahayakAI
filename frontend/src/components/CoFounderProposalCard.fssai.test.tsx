import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoFounderProposalCard } from "./CoFounderProposalCard";
import type { CoFounderBusinessOption, CoFounderProposal, CoFounderSchemeMatch } from "../api/client";
import { getTranslations, type Language } from "../i18n";
import { humanizePolicyOutcome } from "../i18n/humanize";

const LANGUAGES = ["en", "te", "hi"] as const;
const CONTEXTS = ["explore_business", "check_schemes"] as const;
const HELD = ["stale_or_paused", "missing_facts", "applicable"] as const;
const LABELS = { en: "Needs verification", te: "\u0c28\u0c3f\u0c30\u0c4d\u0c27\u0c3e\u0c30\u0c23 \u0c05\u0c35\u0c38\u0c30\u0c02", hi: "\u092a\u0941\u0937\u094d\u091f\u093f \u092c\u093e\u0915\u0940" };
const MARKERS = { tier: "SYNTHETIC_OLD_TIER", summary: "SYNTHETIC_OLD_SUMMARY", next: "SYNTHETIC_OLD_NEXT" };

function scheme(outcome: CoFounderSchemeMatch["outcome"], code = "FSSAI_REG_2026"): CoFounderSchemeMatch {
  return Object.freeze({
    rule_code: code, scheme_name: code === "FSSAI_REG_2026" ? "Synthetic FSSAI" : "Synthetic " + code,
    outcome, matched_tier: MARKERS.tier, summary: MARKERS.summary,
    next_step: MARKERS.next, source_url: "https://synthetic-test.gov.in/not-a-real-source",
  });
}

function option(rows: CoFounderSchemeMatch[]): CoFounderBusinessOption {
  return {
    option_id: "synthetic-option", title: "Paper idea", why_it_fits: "Fictional exercise",
    business_category: "food", economic_archetype: "make_to_order",
    unit_label: "pack", startup_cost_inr: "0", expected_daily_profit_min_inr: "0",
    expected_daily_profit_max_inr: "0", recommended_business_budget_inr: "0",
    recommended_home_reserve_inr: "0", recommended_total_savings_inr: "0",
    suggested_daily_units: 1, suggested_price_inr: "1", suggested_unit_cost_inr: "1",
    first_three_steps: ["Ask a possible buyer"], schemes: rows,
  };
}

function proposal(context: typeof CONTEXTS[number], rows: CoFounderSchemeMatch[]): CoFounderProposal {
  return Object.freeze({
    proposal_id: "synthetic-proposal", title: "Synthetic check",
    summary: "Review before acting", intent: context, can_approve: false,
    ...(context === "check_schemes" ? { schemes: rows } : { business_options: [option(rows)] }),
  });
}

function mount(body: CoFounderProposal, language: Language, hideAmounts = false,
               status: "pending" | "cancelled" = "pending") {
  const actions = {
    onApproveBusiness: vi.fn(async () => {}),
    onApproveProfit: vi.fn(async () => {}),
    onApproveMoney: vi.fn(async () => {}),
    onCancel: vi.fn(), onOpenBillScanner: vi.fn(), onOpenMyBusiness: vi.fn(), onQuickReply: vi.fn(),
  };
  const props = { proposal: body, t: getTranslations(language), language, ...actions };
  const mounted = render(<CoFounderProposalCard {...props} hideAmounts={hideAmounts} status={status}/>);
  return {
    ...mounted, actions,
    update: (hidden: boolean, nextStatus: "pending" | "cancelled" = status) =>
      mounted.rerender(<CoFounderProposalCard {...props} hideAmounts={hidden} status={nextStatus}/>),
  };
}

function row(name: string) {
  const el = screen.getByText(name).parentElement?.parentElement;
  if (!el) throw new Error("Expected a mounted scheme row");
  return within(el);
}

afterEach(() => vi.restoreAllMocks());

describe("exact FSSAI retained-card authority", () => {
  it.each(CONTEXTS.flatMap(context => LANGUAGES.flatMap(language => HELD.map(outcome => ({ context, language, outcome })))))(
    "shows current neutral recheck in $context / $language / $outcome",
    ({ context, language, outcome }) => {
      const original = scheme(outcome);
      const body = proposal(context, [original]);
      const history = JSON.stringify(body);
      const mounted = mount(body, language);
      const displayed = row(original.scheme_name);
      const badge = displayed.getByText(LABELS[language]);
      expect(badge).toBeVisible();
      expect(badge).toHaveClass("bg-surfaceRaised");
      expect(badge).not.toHaveClass("bg-primarySoft", "bg-dangerSoft");
      expect(displayed.getByText(/FoSCoS/)).toBeVisible();
      for (const marker of Object.values(MARKERS)) expect(screen.queryByText(marker)).not.toBeInTheDocument();
      expect(JSON.stringify(body)).toBe(history);
      expect(Object.values(mounted.actions).every(action => action.mock.calls.length === 0)).toBe(true);
    },
  );

  it.each(LANGUAGES)("preserves exact nonapplicable and unrelated outcomes in %s", language => {
    const rows = [
      scheme("not_applicable"),
      scheme("stale_or_paused", "PMEGP_KVIC_STATUS"),
      scheme("applicable", "UDYAM_MICRO_2025"),
      scheme("missing_facts", "FSSAI_REG_2026_NEAR_MATCH"),
    ];
    mount(proposal("check_schemes", rows), language);
    for (const item of rows) {
      const displayed = row(item.scheme_name);
      expect(displayed.getByText(humanizePolicyOutcome(item.outcome, language))).toBeVisible();
      expect(displayed.getByText(MARKERS.summary)).toBeVisible();
      expect(displayed.getByText(MARKERS.next)).toBeVisible();
      expect(displayed.queryByText(LABELS[language])).not.toBeInTheDocument();
    }
    expect(row("Synthetic PMEGP_KVIC_STATUS").getByText(humanizePolicyOutcome("stale_or_paused", language))).toHaveClass("bg-dangerSoft");
    expect(row("Synthetic UDYAM_MICRO_2025").getByText(humanizePolicyOutcome("applicable", language))).toHaveClass("bg-primarySoft");
  });

  it.each(CONTEXTS.flatMap(context => LANGUAGES.map(language => ({ context, language }))))(
    "keeps existing Hide/reveal/cancel gates in $context / $language", ({ context, language }) => {
      const original = scheme("applicable");
      const body = proposal(context, [original]);
      const mounted = mount(body, language);
      expect(row(original.scheme_name).getByText(LABELS[language])).toBeVisible();
      mounted.update(true);
      expect(screen.queryByText(original.scheme_name)).not.toBeInTheDocument();
      expect(screen.queryByText(LABELS[language])).not.toBeInTheDocument();
      expect(screen.queryByText(/FoSCoS/)).not.toBeInTheDocument();
      mounted.update(false);
      expect(row(original.scheme_name).getByText(LABELS[language])).toBeVisible();
      mounted.update(false, "cancelled");
      expect(screen.getByTestId("proposal-cancelled-card")).toBeVisible();
      expect(screen.queryByText(original.scheme_name)).not.toBeInTheDocument();
      expect(Object.values(mounted.actions).every(action => action.mock.calls.length === 0)).toBe(true);
    },
  );

  it("retains option selection without promoting the retained claim", () => {
    const body = proposal("explore_business", [scheme("applicable")]);
    const mounted = mount(body, "en");
    const opt = screen.getByTestId("proposal-option-0");
    fireEvent.click(within(opt).getByRole("button", { name: /Paper idea/ }));
    expect(row("Synthetic FSSAI").getByText(LABELS.en)).toBeVisible();
    expect(mounted.actions.onApproveBusiness).not.toHaveBeenCalled();
  });
});
