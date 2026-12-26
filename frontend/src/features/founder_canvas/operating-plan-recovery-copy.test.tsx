import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderCanvasView from "./index";
import { operatingPlanCopy } from "./operating-plan-copy";
import { operatingPlanMissingStepCopy } from "./operating-plan-recovery-copy";

afterEach(cleanup);
const get = (name: string) => screen.getByTestId("founder-canvas-" + name);
const find = (name: string) => screen.queryByTestId("founder-canvas-" + name);
const click = (name: string) => fireEvent.click(get(name));
const type = (name: string, value: string) => fireEvent.change(get(name), { target: { value } });

const locales = [
  { locale: "te", main: "ఒక దశ", pair: "అప్పుడు ఏం చేస్తారో", skip: "ఈ ప్లాన్ వదిలేయొచ్చు" },
  { locale: "hi", main: "एक कदम", pair: "तब आप क्या करेंगे", skip: "यह योजना छोड़ दें" },
  { locale: "en", main: "one main step", pair: "what you’d do", skip: "skip this plan" },
] as const;

test.each(locales)("no-step recovery tells founders what to write or how to skip in $locale", s => {
  render(<FounderCanvasView locale={s.locale} hideAmounts={false} onExit={() => {}} />);
  click("adult");
  click("begin");
  type("idea", "Fictional umbrella-handle repair");
  click("next-trial");
  type("trial", "Try a sketch using scrap paper");
  click("next-operating");

  const labels = operatingPlanCopy[s.locale];
  const details = get("operating-details").closest("details");
  const prepare = get("operating-prepare");
  expect(details).not.toHaveAttribute("open");
  click("operating-review");
  const issue = get("operating-issue");
  expect(issue).toHaveAttribute("data-reason", "missing_step");
  expect(issue).toHaveTextContent(operatingPlanMissingStepCopy[s.locale]);
  for (const text of [s.main, labels.details.split(" (")[0], s.pair, s.skip]) expect(issue).toHaveTextContent(text);
  expect(prepare).toHaveFocus();
  expect(prepare).toHaveAttribute("aria-describedby", issue.id);
  expect(details).not.toHaveAttribute("open");
  expect(get("operating-skip")).toBeEnabled();
  expect(find("operating-result")).not.toBeInTheDocument();
  expect(find("estimate-result")).not.toBeInTheDocument();

  // The guidance does not select a path, open details, or fill any field.
  click("operating-details");
  expect(details).toHaveAttribute("open");
  type("operating-response", "Show the spare sketch");
  click("operating-review");
  expect(get("operating-issue")).toHaveAttribute("data-reason", "interruption_needed");
  expect(get("operating-issue")).toHaveTextContent(labels.interruption_needed);
  expect(get("operating-interruption")).toHaveFocus();

  type("operating-interruption", "Paper gets damp");
  click("operating-review");
  expect(get("operating-result")).toHaveAttribute("data-status", "self_reviewed");
  for (const field of ["prepare", "do", "handover"]) {
    expect(get("operating-result-" + field)).toHaveTextContent(labels.notSet);
  }
  expect(get("operating-result-response")).toHaveTextContent("Show the spare sketch");
  click("operating-skip");
  expect(get("trial")).toHaveValue("Try a sketch using scrap paper");
  expect(find("operating-view")).not.toBeInTheDocument();
});
