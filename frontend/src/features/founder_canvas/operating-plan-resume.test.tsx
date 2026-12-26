import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";

afterEach(cleanup);
const get = (key: string) => screen.getByTestId("founder-canvas-" + key);
const find = (key: string) => screen.queryByTestId("founder-canvas-" + key);
const click = (key: string) => fireEvent.click(get(key));
const type = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const details = () => get("operating-details").closest("details");
const noop = () => {};

const cases = [
  {
    locale: "en", idea: "Try one lamp repair booking",
    question: "How should I handle my first order from taking the request to handover?",
    trial: "Sketch a bench handover on the back of a note",
    note: "I know how to fit a clamp. No spare hands before noon.",
    interruption: "The bench is already occupied at pickup",
    response: "Rehearse showing where the lamp would wait on the paper sketch",
  },
  {
    locale: "te", idea: "బట్ట సంచుల చేతులు బాగు చేయాలి", question: "",
    trial: "ఒక్క సంచికి ఎలా కుడతానో కాగితం మీద చూపిస్తాను", note: "కుట్టడం వచ్చు. ఉదయం కాస్త సమయం ఉంది.",
    interruption: "పాత దారం చిక్కుకుపోతే", response: "పని ఆపి దారం ఎలా తీస్తానో కాగితం మీద గీసి చూస్తాను.",
  },
] as const;

function fromIdea(idea: string, question: string) {
  click("adult");
  click("begin");
  type("idea", idea);
  expect(get("buyer")).toHaveValue("");
  if (question) {
    click("question-open");
    type("question-input", question);
    click("question-check");
    expect(get("question-accepted").textContent).toBe(question);
    expect(get("question-follow")).toHaveAttribute("data-practice", "operatingPlan");
    click("question-follow");
    expect(get("question-trial-cue")).toHaveAttribute("data-practice", "operatingPlan");
  } else click("next-trial");
}

function reviewFallback(interruption: string, response: string) {
  expect(details()).not.toHaveAttribute("open");
  click("operating-details");
  type("operating-interruption", interruption);
  type("operating-response", response);
  expect(find("operating-result")).not.toBeInTheDocument();
  click("operating-review");
  expect(get("operating-result")).toHaveAttribute("data-status", "self_reviewed");
  expect(get("operating-result-interruption").textContent).toBe(interruption);
  expect(get("operating-result-response").textContent).toBe(response);
}

function noEstimate() {
  for (const field of ["setup", "perUnit", "estimate-result", "written-quote-panel", "quote-only"]) {
    expect(find(field)).not.toBeInTheDocument();
  }
}

test.each(cases)("explicit Edit after cross-step resume brings the authored fallback into focus ($locale)", s => {
  const ui = render(<FounderCanvasView locale={s.locale} hideAmounts={false} onExit={noop} />);
  const outbound = vi.spyOn(globalThis, "fetch");
  try {
    fromIdea(s.idea, s.question);
    type("trial", s.trial);
    click("capacity-open");
    type("capacity-note", s.note);
    click("next-operating");
    expect(get("operating-capacity-note").textContent).toBe(s.note);
    reviewFallback(s.interruption, s.response);
    click("operating-back");
    expect(find("question-trial-cue")).not.toBeInTheDocument();
    click("next-review");
    expect(get("plan-review-next")).toHaveAttribute("data-next", "pickBuyer");
    expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");
    expect(get("plan-review-operating-status")).toHaveAttribute("data-status", "self_reviewed");
    click("plan-review-customer");
    expect(get("customer-buyer")).toHaveValue("");
    expect(get("customer-no-spend")).toBeVisible();
    click("customer-back");
    click("next-review");
    click("plan-review-operating");
    expect(get("operating-result-interruption").textContent).toBe(s.interruption);
    expect(get("operating-result-response").textContent).toBe(s.response);
    expect(find("operating-details")).not.toBeInTheDocument();
    click("operating-edit");

    expect(details()).toHaveAttribute("open");
    expect(get("operating-interruption")).toHaveFocus();
    expect(get("operating-interruption")).toHaveValue(s.interruption);
    expect(get("operating-response")).toBeVisible();
    expect(get("operating-response")).toHaveValue(s.response);
    expect(get("operating-capacity-note").textContent).toBe(s.note);
    for (const key of ["prepare", "do", "handover"]) expect(get("operating-" + key)).toHaveValue("");
    expect(find("operating-result")).not.toBeInTheDocument();
    noEstimate();

    ui.rerender(<FounderCanvasView locale={s.locale} hideAmounts onExit={noop} />);
    expect(find("operating-view")).not.toBeInTheDocument();
    expect(find("capacity-note")).not.toBeInTheDocument();
    ui.rerender(<FounderCanvasView locale={s.locale} hideAmounts={false} onExit={noop} />);
    click("next-operating");
    expect(details()).not.toHaveAttribute("open");
    expect(find("operating-capacity-note")).not.toBeInTheDocument();
    expect(get("operating-interruption")).toHaveValue("");
    expect(get("operating-response")).toHaveValue("");
    click("reset");
    expect(find("operating-view")).not.toBeInTheDocument();
    expect(get("adult")).not.toBeChecked();
    noEstimate();
    expect(outbound).not.toHaveBeenCalled();
  } finally {
    outbound.mockRestore();
  }
});

test("ordinary and mixed plans keep their existing collapsed details and Prepare focus after re-entry", () => {
  for (const mixed of [false, true]) {
    render(<FounderCanvasView locale="hi" hideAmounts={false} onExit={noop} />);
    fromIdea("पुराने छाते के हत्थे ठीक करने हैं", "");
    type("trial", "कागज़ पर एक मरम्मत दिखाऊँ");
    click("next-operating");
    expect(details()).not.toHaveAttribute("open");
    type("operating-prepare", "कागज़ पर हत्थे की जगह बनाएँ");
    if (mixed) reviewFallback("निशान साफ़ नहीं दिखे", "दूसरी ओर बड़ा निशान बनाकर देखूँ");
    else click("operating-review");
    click("operating-back");
    click("next-operating");
    expect(get("operating-result")).toHaveAttribute("data-status", "self_reviewed");
    click("operating-edit");
    expect(details()).not.toHaveAttribute("open");
    expect(get("operating-prepare")).toHaveFocus();
    expect(get("operating-prepare")).toHaveValue("कागज़ पर हत्थे की जगह बनाएँ");
    noEstimate();
    cleanup();
  }
});
