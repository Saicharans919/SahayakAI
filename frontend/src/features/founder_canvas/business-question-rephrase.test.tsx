import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderCanvasView from "./index";
import { businessQuestionCopy } from "./business-question-copy";
import type { CanvasLocale } from "./model";

afterEach(cleanup);
const idea = "Make a fictional woven sample";
const noop = () => {};
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const q = (part: string) => get("question-" + part);
const findQ = (part: string) => find("question-" + part);
const click = (part: string) => fireEvent.click(get(part));
const edit = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const roles = ["looking", "existing", "unsure"] as const;

function toggleQuestion(opening: boolean) {
  const panel = q("panel") as HTMLDetailsElement;
  panel.open = opening;
  fireEvent(panel, new Event("toggle"));
}
function start(authoredIdea = idea) {
  click("adult");
  click("begin");
  if (authoredIdea) edit("idea", authoredIdea);
}
function check(text: string) {
  edit("question-input", text);
  click("question-check");
}
function openBlankHelp() {
  expect(q("writer-help-toggle")).toHaveAttribute("type", "button");
  expect(q("writer-help-toggle")).toHaveAttribute("aria-expanded", "false");
  expect(findQ("writer-help-roles")).not.toBeInTheDocument();
  click("question-writer-help-toggle");
  expect(q("writer-help-toggle")).toHaveAttribute("aria-expanded", "true");
  for (const role of roles) expect(q("writer-help-" + role)).not.toBeChecked();
  expect(findQ("writer-help-note")).not.toBeInTheDocument();
}
function choose(role: typeof roles[number]) {
  click("question-writer-help-" + role);
  expect(q("writer-help-" + role)).toBeChecked();
  expect(q("writer-help-note")).toBeVisible();
}
function verifyNoAnswerOrAction() {
  expect(q("input")).toHaveValue("");
  expect(findQ("result")).not.toBeInTheDocument();
  expect(findQ("follow")).not.toBeInTheDocument();
  expect(find("trial")).not.toBeInTheDocument();
  expect(q("writer-help").querySelector("a, [data-practice], [data-paise]")).toBeNull();
}
function exactUnknown(text: string) {
  expect(q("input")).toHaveValue(text);
  expect(q("accepted").textContent).toBe(text);
  expect(q("result")).toHaveAttribute("data-kind", "cannotAnswerOffline");
  expect(q("result")).toHaveAttribute("data-reason", "unrecognized");
  expect(findQ("follow")).not.toBeInTheDocument();
  expect(findQ("writer-help"), text).not.toBeInTheDocument();
}

test.each<CanvasLocale>(["te", "hi", "en"])("blank %s editor offers deliberate writing tips only, without filling or submitting the question", locale => {
  render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  start();
  expect(findQ("writer-help")).not.toBeInTheDocument();
  toggleQuestion(true);
  const c = businessQuestionCopy[locale];
  expect(screen.getByRole("button", { name: c.writerHelpOpen })).toBe(q("writer-help-toggle"));
  verifyNoAnswerOrAction();
  openBlankHelp();
  const group = within(screen.getByRole("group", { name: c.writerHelpPrompt }));
  expect(group.getByRole("radio", { name: c.writerHelpLooking })).toBe(q("writer-help-looking"));
  expect(group.getByRole("radio", { name: c.writerHelpExisting })).toBe(q("writer-help-existing"));
  expect(group.getByRole("radio", { name: c.writerHelpUnsure })).toBe(q("writer-help-unsure"));
  for (const [role, tip] of [
    ["looking", c.writerHelpLookingNote], ["existing", c.writerHelpExistingNote], ["unsure", c.writerHelpUnsureNote],
  ] as const) {
    choose(role);
    expect(q("writer-help-note").textContent).toBe(tip);
    expect(q("writer-help-note").parentElement).toHaveAttribute("aria-live", "polite");
    expect(screen.getAllByTestId("founder-canvas-question-writer-help-note")).toHaveLength(1);
    verifyNoAnswerOrAction();
  }
  click("question-check");
  expect(q("result")).toHaveAttribute("data-kind", "empty");
  expect(findQ("writer-help")).not.toBeInTheDocument();
});

test("writing help requires an ordinary nonblank authored Idea and strictly blank question", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start("");
  toggleQuestion(true);
  expect(findQ("writer-help")).not.toBeInTheDocument();
  for (const unaccepted of ["   \n ", "Make a paper note using sample@example.invalid", "x".repeat(161)]) {
    edit("idea", unaccepted);
    expect(findQ("writer-help")).not.toBeInTheDocument();
  }
  edit("idea", idea);
  openBlankHelp();
  choose("looking");
  edit("question-input", " ");
  expect(findQ("writer-help")).not.toBeInTheDocument();
  expect(q("input")).toHaveValue(" ");
  click("question-clear");
  expect(q("input")).toHaveFocus();
  openBlankHelp();
});

test("typed text is never interpreted to offer help: ordinary, negated, reported, and future price remain verbatim", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  toggleQuestion(true);
  const questions = [
    "  Who might want to see my woven sample?\nSomething to consider.  ",
    "ఈ నమూనా ముందుగా ఎవరికి చూపిస్తే బాగుంటుంది?",
    "यह नमूना पहले किसे दिखाऊँ?",
    "I don’t need to reword my question for a buyer.",
    "ग्राहक का सवाल कैसे लिखूँ, यह मुझे मत बताइए।",
    "కస్టమర్ ప్రశ్నను ఎలా మార్చి అడగాలో నాకు చెప్పొద్దు.",
    "Someone wrote, ‘How can I rephrase my question for a buyer?’",
    "Who could see my sample? Could I get 500 for it?",
    "What would a buyer give me for one bundle around here next week?",
    "వచ్చే వారం ఈ చిన్న కట్టకు కొనేవాళ్లు ఏమి ఇస్తారు?",
    "अगले हफ़्ते इस गठरी के बदले खरीदार क्या देंगे?",
    "My first customer called off their order. What should I do now?",
    "Was the second goal before halftime?",
  ];
  for (const text of questions) {
    edit("question-input", text);
    expect(findQ("writer-help"), text).not.toBeInTheDocument();
    click("question-check");
    exactUnknown(text);
  }
});

test("recognized price and buyer actions are unchanged, and a scrubbed editor does not offer help", () => {
  render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  toggleQuestion(true);

  check("What are the current local prices?");
  expect(q("price-roles")).toBeInTheDocument();
  expect(findQ("writer-help")).not.toBeInTheDocument();
  expect(findQ("follow")).not.toBeInTheDocument();
  click("question-price-sell");
  expect(q("price-sell-checklist")).toBeVisible();
  expect(findQ("follow")).not.toBeInTheDocument();
  click("question-price-buy");
  expect(q("follow")).toHaveAttribute("data-practice", "writtenQuoteTerms");
  check("How can I find my first customer?");
  expect(q("goal-open")).toBeInTheDocument();
  expect(findQ("follow")).not.toBeInTheDocument();
  expect(findQ("writer-help")).not.toBeInTheDocument();

  check("Do I need a permit before I show this sample to a buyer?");
  expect(q("result")).toHaveAttribute("data-reason", "evidence");
  expect(findQ("writer-help")).not.toBeInTheDocument();
  check("How can I find my first customer and what loan do I qualify for?");
  expect(q("result")).toHaveAttribute("data-reason", "mixed");
  expect(findQ("writer-help")).not.toBeInTheDocument();
  check("Who should see my sample? demo@example.invalid");
  expect(q("input")).toHaveValue("");
  expect(q("error")).toHaveAttribute("data-issue", "private");
  expect(findQ("accepted")).not.toBeInTheDocument();
  expect(findQ("writer-help")).not.toBeInTheDocument();
});

test("typing, the help button or question panel closing, Idea edit, locale, mask, and reset discard the unstored choice", () => {
  const { rerender, unmount } = render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
  start();
  toggleQuestion(true);
  openBlankHelp();
  choose("looking");
  click("question-writer-help-toggle");
  openBlankHelp();
  choose("existing");
  toggleQuestion(false);
  expect(findQ("writer-help")).not.toBeInTheDocument();
  toggleQuestion(true);
  openBlankHelp();
  choose("unsure");
  edit("idea", "A separate made-up project");
  edit("idea", idea);
  openBlankHelp();
  choose("existing");
  edit("question-input", "Who?");
  expect(findQ("writer-help")).not.toBeInTheDocument();
  expect(q("input")).toHaveValue("Who?");
  click("question-clear");
  openBlankHelp();
  choose("looking");

  rerender(<FounderCanvasView locale="hi" hideAmounts={false} onExit={noop} />);
  openBlankHelp();
  choose("unsure");
  rerender(<FounderCanvasView locale="hi" hideAmounts={true} onExit={noop} />);
  expect(findQ("panel")).not.toBeInTheDocument();
  rerender(<FounderCanvasView locale="hi" hideAmounts={false} onExit={noop} />);
  expect(findQ("writer-help")).not.toBeInTheDocument();
  toggleQuestion(true);
  openBlankHelp();
  choose("existing");

  click("reset");
  start();
  toggleQuestion(true);
  openBlankHelp();
  choose("looking");
  unmount();
  render(<FounderCanvasView locale="hi" hideAmounts={false} onExit={noop} />);
  start();
  toggleQuestion(true);
  openBlankHelp();
});
