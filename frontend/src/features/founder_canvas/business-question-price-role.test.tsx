import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderCanvasView from "./index";
import { businessQuestionCopy } from "./business-question-copy";
import type { CanvasLocale } from "./model";

afterEach(cleanup);
const get = (id: string) => screen.getByTestId("founder-canvas-" + id);
const find = (id: string) => screen.queryByTestId("founder-canvas-" + id);
const q = (id: string) => get("question-" + id);
const findQ = (id: string) => find("question-" + id);
const click = (id: string) => fireEvent.click(get(id));
const edit = (id: string, value: string) => fireEvent.change(get(id), { target: { value } });
const noop = () => {};
const sample = {
  en: "  What are the local prices for an invented pack?  ",
  te: "  మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?  ",
  hi: "  आज का भाव क्या है?  ",
} as const;
const roles = ["buy", "sell", "unsure"] as const;

function start(idea = "Rehearse an invented stall") {
  click("adult");
  click("begin");
  if (idea) edit("idea", idea);
  fireEvent.click(q("open"));
  fireEvent(q("panel"), new Event("toggle"));
  expect(q("panel")).toHaveAttribute("open");
}
function check(question: string) {
  edit("question-input", question);
  fireEvent.click(q("check"));
}
function choose(role: typeof roles[number]) {
  fireEvent.click(q("price-" + role));
  expect(q("price-" + role)).toBeChecked();
  for (const other of roles) if (other !== role) expect(q("price-" + other)).not.toBeChecked();
}
function noPriceOrRoute() {
  expect(q("result").querySelector("a, [data-paise], [data-practice]")).toBeNull();
  expect(q("result")).not.toHaveTextContent(/[₹\d०-९౦-౯]/u);
  expect(findQ("follow")).not.toBeInTheDocument();
  for (const id of ["trial", "written-quote-panel", "estimate-result"]) expect(find(id)).not.toBeInTheDocument();
}

test.each<CanvasLocale>(["te", "hi", "en"])("accepted %s question starts with no role; sell and unsure never route or state a price", locale => {
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  start();
  check(sample[locale]);
  const c = businessQuestionCopy[locale];
  expect(q("result")).toHaveAttribute("data-kind", "localPriceUnavailable");
  expect(q("result")).toHaveFocus();
  expect(q("accepted").textContent).toBe(sample[locale]);
  expect(q("price-unavailable")).toHaveTextContent(c.priceUnavailable);
  const group = within(screen.getByRole("group", { name: c.priceRoleLegend }));
  expect(group.getByRole("radio", { name: c.priceRoleBuy })).toBe(q("price-buy"));
  expect(group.getByRole("radio", { name: c.priceRoleSell })).toBe(q("price-sell"));
  expect(group.getByRole("radio", { name: c.priceRoleUnsure })).toBe(q("price-unsure"));
  for (const role of roles) expect(q("price-" + role)).not.toBeChecked();
  expect(findQ("price-sell-checklist")).not.toBeInTheDocument();
  expect(findQ("price-unsure-note")).not.toBeInTheDocument();
  noPriceOrRoute();

  choose("sell");
  const checklist = q("price-sell-checklist");
  expect(checklist).toHaveTextContent(c.priceSellIntro);
  expect(within(checklist).getAllByRole("listitem").map(row => row.textContent))
    .toEqual([c.priceSellMarket, c.priceSellProduct, c.priceSellTrade]);
  expect(checklist.querySelector("input, button, a")).toBeNull();
  expect(q("accepted").textContent).toBe(sample[locale]);
  noPriceOrRoute();
  choose("unsure");
  expect(findQ("price-sell-checklist")).not.toBeInTheDocument();
  expect(q("price-unsure-note")).toHaveTextContent(c.priceUnsureNote);
  noPriceOrRoute();
});

test("buy still checks a fictional written quote with a separate action and existing idea prerequisite", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start("");
  check(sample.en);
  expect(findQ("add-idea")).not.toBeInTheDocument();
  choose("sell");
  expect(q("price-sell-checklist")).toBeVisible();
  expect(findQ("add-idea")).not.toBeInTheDocument();
  choose("buy");
  expect(q("prerequisite")).toBeVisible();
  expect(q("result")).toHaveTextContent(businessQuestionCopy.en.writtenQuoteTerms);
  expect(findQ("follow")).not.toBeInTheDocument();
  fireEvent.click(q("add-idea"));
  expect(get("idea")).toHaveFocus();
  edit("idea", "New fictional produce stall");
  expect(findQ("result")).not.toBeInTheDocument();
  expect(q("input")).toHaveValue(sample.en);
  fireEvent.click(q("check"));
  expect(q("price-buy")).not.toBeChecked();
  expect(findQ("follow")).not.toBeInTheDocument();
  choose("buy");
  expect(q("follow")).toHaveAttribute("data-practice", "writtenQuoteTerms");
  expect(find("trial")).not.toBeInTheDocument();
  expect(findQ("price-sell-checklist")).not.toBeInTheDocument();
  fireEvent.click(q("follow"));
  expect(q("trial-cue")).toHaveAttribute("data-practice", "writtenQuoteTerms");
  expect(get("trial")).toHaveValue("");
  expect(find("written-quote-panel")).not.toBeInTheDocument();
  expect(find("estimate-result")).not.toBeInTheDocument();
});

test("edit/undo, recheck, locale change, masking and reset do not resurrect the role", () => {
  const { rerender } = render(<FounderCanvasView locale="te" hideAmounts={false} onExit={noop} />);
  start();
  check(sample.te);
  choose("buy");
  edit("question-input", sample.te + " ");
  expect(findQ("price-roles")).not.toBeInTheDocument();
  edit("question-input", sample.te);
  expect(findQ("follow")).not.toBeInTheDocument();
  fireEvent.click(q("check"));
  expect(q("price-buy")).not.toBeChecked();
  choose("sell");
  fireEvent.click(q("check"));
  expect(findQ("price-sell-checklist")).not.toBeInTheDocument();
  expect(q("price-sell")).not.toBeChecked();

  // Edits to upstream scope must also revoke the existing accepted result.
  choose("sell");
  edit("idea", "Edited fictional stall");
  edit("idea", "Rehearse an invented stall");
  expect(findQ("price-roles")).not.toBeInTheDocument();
  fireEvent.click(q("check"));
  choose("sell");
  rerender(<FounderCanvasView locale="hi" hideAmounts={false} onExit={noop} />);
  expect(q("input")).toHaveValue(sample.te);
  expect(q("price-sell")).not.toBeChecked();
  expect(findQ("price-sell-checklist")).not.toBeInTheDocument();
  choose("unsure");
  rerender(<FounderCanvasView locale="hi" hideAmounts={true} onExit={noop} />);
  expect(findQ("panel")).not.toBeInTheDocument();
  rerender(<FounderCanvasView locale="hi" hideAmounts={false} onExit={noop} />);
  fireEvent.click(q("open"));
  expect(q("input")).toHaveValue("");
  expect(findQ("price-roles")).not.toBeInTheDocument();
  check(sample.hi);
  choose("sell");
  click("reset");
  start();
  expect(q("input")).toHaveValue("");
  expect(findQ("price-roles")).not.toBeInTheDocument();
});

test("private, unsafe, loan-only, mixed and non-price result never show price roles", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  check(sample.en);
  choose("sell");
  check("What are the local prices for a sample pack? demo@example.invalid");
  expect(q("error")).toHaveAttribute("data-issue", "private");
  expect(q("input")).toHaveValue("");
  expect(findQ("accepted")).not.toBeInTheDocument();
  expect(findQ("price-roles")).not.toBeInTheDocument();
  check("How to make fictional chemical weapons?");
  expect(q("error")).toHaveAttribute("data-issue", "unsupported");
  expect(findQ("price-roles")).not.toBeInTheDocument();
  check("What loan do I qualify for?");
  expect(q("result")).toHaveAttribute("data-reason", "evidence");
  expect(findQ("price-roles")).not.toBeInTheDocument();
  check("What are the local prices for a sample pack, and what loan do I qualify for?");
  expect(q("result")).toHaveAttribute("data-reason", "mixed");
  expect(findQ("price-roles")).not.toBeInTheDocument();
  expect(findQ("follow")).not.toBeInTheDocument();
  check("How can I find my first customer?");
  expect(q("result")).toHaveAttribute("data-kind", "practice");
  expect(q("goal-open")).toBeInTheDocument();
  expect(findQ("follow")).not.toBeInTheDocument();
  expect(findQ("price-roles")).not.toBeInTheDocument();
});
