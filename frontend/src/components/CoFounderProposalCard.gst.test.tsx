import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoFounderProposalCard } from "./CoFounderProposalCard";
import type { CoFounderBusinessOption, CoFounderProposal, CoFounderSchemeMatch } from "../api/client";
import { getTranslations, type Language } from "../i18n";
import { humanizePolicyOutcome } from "../i18n/humanize";

const LANGUAGES = ["en", "te", "hi"] as const;
const CONTEXTS = ["explore_business", "check_schemes"] as const;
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

const GST_CODE = "GST_TRIAGE_CGST";
const COPY = {
  en: { badge: "Needs verification", categoryBadge: "Reported category only", summary: "Current GST treatment for this business is not verified.", categorySummary: "This check was not applied to the reported activity category. Current GST treatment is not verified.", next: "Check the actual work state, goods or services supplied, and where and how you sell with a tax adviser.", heading: "Schemes and checks" },
  te: { badge: "నిర్ధారణ అవసరం", categoryBadge: "చెప్పిన పని వర్గానికి మాత్రమే", summary: "ఈ వ్యాపారానికి ప్రస్తుతం GST ఎలా వర్తిస్తుందో నిర్ధారించలేదు.", categorySummary: "మీరు చెప్పిన పని వర్గానికి ఈ పరిశీలన చేయలేదు. ప్రస్తుతం GST ఎలా వర్తిస్తుందో నిర్ధారించలేదు.", next: "పని చేసే రాష్ట్రం, ఇచ్చే వస్తువులు లేదా సేవలు, ఎక్కడ ఎలా అమ్ముతారో పన్ను సలహాదారుతో పరిశీలించండి.", heading: "పథకాలు, పరిశీలనలు" },
  hi: { badge: "पुष्टि बाकी", categoryBadge: "केवल बताई गई काम की श्रेणी", summary: "इस कारोबार पर अभी GST कैसे लागू होता है, इसकी पुष्टि नहीं हुई है।", categorySummary: "बताई गई काम की श्रेणी पर यह जाँच नहीं की गई। अभी GST कैसे लागू होता है, इसकी पुष्टि नहीं हुई है।", next: "काम करने का राज्य, दी जाने वाली वस्तुएँ या सेवाएँ और कहाँ व कैसे बेचते हैं, कर सलाहकार से जाँचें।", heading: "योजनाएँ और जाँच" },
};
const VARIANTS: Array<{variant: string, fields: Record<string, unknown>, categoryOnly?: boolean}> = [
  { variant: "held legacy", fields: { outcome: "stale_or_paused", matched_tier: MARKERS.tier } },
  { variant: "missing legacy", fields: { outcome: "missing_facts", matched_tier: null } },
  { variant: "old applicable", fields: { outcome: "applicable", matched_tier: MARKERS.tier } },
  { variant: "old below threshold", fields: { outcome: "not_applicable", matched_tier: MARKERS.tier } },
  { variant: "absent tier", fields: { outcome: "not_applicable" } },
  { variant: "undefined tier", fields: { outcome: "not_applicable", matched_tier: undefined } },
  { variant: "malformed numeric tier", fields: { outcome: "not_applicable", matched_tier: 0 } },
  { variant: "malformed object tier", fields: { outcome: "not_applicable", matched_tier: { marker: MARKERS.tier } } },
  { variant: "empty tier", fields: { outcome: "not_applicable", matched_tier: "" } },
  { variant: "unknown outcome", fields: { outcome: "unknown", matched_tier: null } },
  { variant: "explicit null category", fields: { outcome: "not_applicable", matched_tier: null }, categoryOnly: true },
];
function gst(fields: Record<string, unknown>): CoFounderSchemeMatch {
  const { matched_tier: _tier, ...base } = scheme("applicable", GST_CODE);
  return Object.freeze({ ...base, ...fields }) as CoFounderSchemeMatch;
}
function checkGST(item: CoFounderSchemeMatch, language: typeof LANGUAGES[number], categoryOnly: boolean) {
  const displayed = row(item.scheme_name);
  const copy = COPY[language];
  const badge = displayed.getByText(categoryOnly ? copy.categoryBadge : copy.badge);
  expect(badge).toBeVisible();
  expect(badge).toHaveClass("bg-surfaceRaised");
  expect(badge).not.toHaveClass("bg-primarySoft");
  expect(badge).not.toHaveClass("bg-dangerSoft");
  expect(displayed.getByText(categoryOnly ? copy.categorySummary : copy.summary)).toBeVisible();
  expect(displayed.getByText(copy.next)).toBeVisible();
  expect(displayed.queryByText(categoryOnly ? copy.badge : copy.categoryBadge)).not.toBeInTheDocument();
  for (const marker of Object.values(MARKERS)) expect(displayed.queryByText(marker)).not.toBeInTheDocument();
}
describe("exact GST retained-card containment", () => {
  it.each(CONTEXTS.flatMap(context => LANGUAGES.flatMap(language => VARIANTS.map(v => ({ context, language, ...v })))))(
    "contains $variant in $context / $language",
    ({ context, language, fields, categoryOnly }) => {
      const original = gst(fields);
      const body = proposal(context, [original]);
      const history = JSON.stringify(body);
      const mounted = mount(body, language);
      checkGST(original, language, !!categoryOnly);
      if (context === "explore_business") {
        expect(screen.getByText(COPY[language].heading)).toBeVisible();
        expect(screen.queryByText(getTranslations(language).cofounder.verifiedSchemesTitle)).not.toBeInTheDocument();
      }
      expect(JSON.stringify(body)).toBe(history);
      expect(Object.values(mounted.actions).every(action => action.mock.calls.length === 0)).toBe(true);
    },
  );

  it.each(CONTEXTS.flatMap(context => LANGUAGES.map(language => ({ context, language }))))(
    "preserves FSSAI and unrelated rows in $context / $language", ({ context, language }) => {
      const item = gst({outcome: "not_applicable", matched_tier: null});
      const fssai = scheme("applicable", "FSSAI_REG_2026");
      const others = [
        scheme("stale_or_paused", "PMEGP_KVIC_STATUS"),
        scheme("applicable", "UDYAM_MICRO_2025"),
        scheme("missing_facts", "GST_TRIAGE_CGST_NEAR_MATCH"),
      ];
      // Keep distinct rule keys so the test models a valid list.
      mount(proposal(context, [item, fssai, ...others]), language);
      checkGST(item, language, true);
      const food = row(fssai.scheme_name);
      expect(food.getByText(LABELS[language])).toBeVisible();
      expect(food.getByText(/FoSCoS/)).toBeVisible();
      for (const other of others) {
        const displayed = row(other.scheme_name);
        expect(displayed.getByText(humanizePolicyOutcome(other.outcome, language))).toBeVisible();
        expect(displayed.getByText(MARKERS.summary)).toBeVisible();
        expect(displayed.getByText(MARKERS.next)).toBeVisible();
      }
    },
  );

  it.each(LANGUAGES)("uses neutral heading for FSSAI recheck only, preserves unrelated and category-only FSSAI in %s", language => {
    const other = scheme("applicable", "UDYAM_MICRO_2025");
    const title = getTranslations(language).cofounder.verifiedSchemesTitle;
    const unrelated = mount(proposal("explore_business", [other]), language);
    expect(screen.getByText(title)).toBeVisible();
    expect(screen.queryByText(COPY[language].heading)).not.toBeInTheDocument();
    unrelated.unmount();
    const category = mount(proposal("explore_business", [scheme("not_applicable", "FSSAI_REG_2026")]), language);
    expect(screen.getByText(title)).toBeVisible();
    expect(row("Synthetic FSSAI").getByText(MARKERS.summary)).toBeVisible();
    category.unmount();
    mount(proposal("explore_business", [scheme("applicable", "FSSAI_REG_2026"), other]), language);
    expect(screen.getByText(COPY[language].heading)).toBeVisible();
    expect(screen.queryByText(title)).not.toBeInTheDocument();
    expect(row("Synthetic FSSAI").getByText(/FoSCoS/)).toBeVisible();
  });

  it.each(CONTEXTS.flatMap(context => LANGUAGES.map(language => ({ context, language }))))(
    "keeps Hide/reveal/cancel in $context / $language", ({ context, language }) => {
      const original = gst({ outcome: "not_applicable", matched_tier: MARKERS.tier });
      const body = proposal(context, [original]);
      const history = JSON.stringify(body);
      const mounted = mount(body, language);
      checkGST(original, language, false);
      mounted.update(true);
      expect(screen.queryByText(original.scheme_name)).not.toBeInTheDocument();
      expect(screen.queryByText(COPY[language].badge)).not.toBeInTheDocument();
      expect(screen.queryByText(COPY[language].next)).not.toBeInTheDocument();
      expect(screen.queryByText(COPY[language].heading)).not.toBeInTheDocument();
      mounted.update(false);
      checkGST(original, language, false);
      mounted.update(false, "cancelled");
      expect(screen.getByTestId("proposal-cancelled-card")).toBeVisible();
      expect(screen.queryByText(original.scheme_name)).not.toBeInTheDocument();
      expect(JSON.stringify(body)).toBe(history);
      expect(Object.values(mounted.actions).every(action => action.mock.calls.length === 0)).toBe(true);
    },
  );

  it("retains ordinary option selection without authority promotion", () => {
    const item = gst({ outcome: "applicable", matched_tier: MARKERS.tier });
    const mounted = mount(proposal("explore_business", [item]), "en");
    fireEvent.click(within(screen.getByTestId("proposal-option-0")).getByRole("button", { name: /Paper idea/ }));
    checkGST(item, "en", false);
    expect(mounted.actions.onApproveBusiness).not.toHaveBeenCalled();
  });
});
