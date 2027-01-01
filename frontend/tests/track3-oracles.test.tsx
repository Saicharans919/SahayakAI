import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import cards from "../../contracts/blueprint-v3/fixtures/kurnool_four_proof_cards.v1.json";
import evidence from "../../contracts/blueprint-v3/fixtures/withdrawal_and_supersession.v1.json";
import { FounderDecisionReview } from "../src/features/founder_canvas/decision-review";
import { reviewFounderDecision, type ReviewedDecisionFact } from "../src/features/founder_canvas/decision-model";

afterEach(cleanup);
const get = (id: string) => screen.getByTestId("founder-decision-" + id);
const change = (id: string, value: string) => fireEvent.change(get(id), { target: { value } });

test.each(["en", "te", "hi"] as const)("tailor loses the borrowed tool in the %s decision review", locale => {
  const { skill, buyer, borrowed } = cards.cards.tailor;
  const core = { idea: skill, buyer, sell: "", work: "", delivery: "" };
  render(<FounderDecisionReview locale={locale} core={core} onFocusIdea={() => {}} />);
  fireEvent.click(get("discover"));
  change("skill", skill);
  fireEvent.click(get("capacity").closest("details")!.querySelector("summary")!);
  change("capacity", borrowed.before);
  fireEvent.click(get("review"));
  for (const option of borrowed.old_hypotheses) expect(get(option)).toBeInTheDocument();
  fireEvent.click(get("oneTask"));
  change("capacity", borrowed.after_loss);
  expect(screen.queryByTestId("founder-decision-result")).not.toBeInTheDocument();
  expect(get("skill")).toHaveValue(skill);
  fireEvent.click(get("review"));
  expect(screen.queryByTestId("founder-decision-oneTask")).not.toBeInTheDocument();
  for (const option of borrowed.expected_available_after_loss) expect(get(option)).toBeInTheDocument();
  expect(get("authored")).toHaveTextContent(skill);

  // Switch mode and explicitly set the same revised capacity: mode switching is not consent.
  fireEvent.click(get("critique"));
  change("capacity", borrowed.after_loss);
  fireEvent.click(get("review"));
  expect(get("next")).toHaveAttribute("data-next", borrowed.expected_next_critique);
  expect(get("authored")).toHaveTextContent(core.idea);
});

test.each(evidence.display_drills)("scoped decision display: $id", row => {
  const input = { mode: "critique" as const, capacity: "ready" as const, idea: "Bag stitching",
    buyer: "Repair shop", operate: "Test worksite", sell: "Test worksite", channel: "Direct",
    jurisdictions: { operate: "SyntheticArea" } };
  const record: ReviewedDecisionFact = {
    fact: "applicableRule", scope: { role: "operate", place: input.operate,
      jurisdiction: input.jurisdictions.operate, channel: input.channel, subject: input.idea },
    sourceRef: "Fixture", sourceVersion: "vOne", ruleVersion: "rOne",
    checkedDay: "2026-10-10", observationDay: "2026-10-01", validThrough: row.valid_through,
    status: row.claim_status === "withdrawn" ? "withdrawn" : "reviewed",
    observationCode: "FictionalCheck", finding: "supports",
  };
  const r = reviewFounderDecision(input, undefined, { asOf: row.as_of, records: [record] });
  expect("facts" in r && r.facts.applicableRule.status)
    .toBe(row.expected_fact_status);
});
