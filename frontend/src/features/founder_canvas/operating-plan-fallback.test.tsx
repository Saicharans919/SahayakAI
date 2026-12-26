import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { operatingPlanCopy } from "./operating-plan-copy";

afterEach(cleanup);
const get = (key: string) => screen.getByTestId("founder-canvas-" + key);
const find = (key: string) => screen.queryByTestId("founder-canvas-" + key);
const click = (key: string) => fireEvent.click(get(key));
const type = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const noop = () => {};
const cases = [
  {
    locale: "te", idea: "చిన్న టీ బండి పెట్టాలి", trial: "బండి దగ్గర టీ ఎలా అందిస్తానో కాగితంపై గీసి చూస్తాను",
    note: "టీ చేయడం వచ్చు. ఇప్పటికి సాయం చేసేవాళ్లు లేరు.",
    interruption: "ఒకేసారి ఇద్దరు వస్తే నేనే టీ ఇచ్చి లెక్క చూసుకోలేను.",
    response: "ఒక్కరి వంతు అయ్యాకే ఇంకొకరికి ఇస్తానని కాగితం మీద రాసి చూస్తాను.",
  },
  {
    locale: "hi", idea: "खेत के भुट्टे सीधे परिवारों तक पहुँचाने हैं", trial: "खाली टोकरी से लेने का तरीका आज़माऊँ",
    note: "भुट्टे छाँटना आता है। दोपहर में एक मददगार है।",
    interruption: "मददगार आने से पहले कोई लेने आ जाए।",
    response: "खाली टोकरी से अकेले एक बार सौंपने का अभ्यास करूँ।",
  },
] as const;
function start(s: typeof cases[number]) {
  click("adult");
  click("begin");
  type("idea", s.idea);
  expect(get("buyer")).toHaveValue("");
  click("next-trial");
  type("trial", s.trial);
  click("capacity-open");
  type("capacity-note", s.note);
  click("next-review");
  expect(get("plan-review-next")).toHaveAttribute("data-next", "pickBuyer");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");
  click("plan-review-operating");
}
function noEstimate() {
  for (const field of ["setup", "perUnit", "estimate-result", "written-quote-panel", "quote-only"]) {
    expect(find(field)).not.toBeInTheDocument();
  }
}

test.each(cases)("a no-buyer founder can explicitly review only the fallback in $locale", s => {
  const mounted = render(<FounderCanvasView locale={s.locale} hideAmounts={false} onExit={noop} />);
  const outbound = vi.spyOn(globalThis, "fetch");
  try {
    start(s);
    expect(get("operating-capacity-note").textContent).toBe(s.note);
    click("operating-details");

    type("operating-response", s.response);
    click("operating-review");
    expect(get("operating-issue")).toHaveAttribute("data-reason", "interruption_needed");
    expect(get("operating-interruption")).toHaveFocus();
    expect(find("operating-result")).not.toBeInTheDocument();
    type("operating-interruption", s.interruption);
    type("operating-response", "");
    click("operating-review");
    expect(get("operating-issue")).toHaveAttribute("data-reason", "missing_step");
    expect(find("operating-result")).not.toBeInTheDocument();

    type("operating-response", s.response);
    for (const field of ["prepare", "do", "handover"]) expect(get("operating-" + field)).toHaveValue("");
    expect(find("operating-result")).not.toBeInTheDocument();
    click("operating-review");
    const copy = operatingPlanCopy[s.locale];
    expect(get("operating-result")).toHaveAttribute("data-status", "self_reviewed");
    expect(get("operating-result")).toHaveTextContent(copy.self_reviewed);
    for (const field of ["prepare", "do", "handover"]) {
      expect(get("operating-result-" + field)).toHaveTextContent(copy.notSet);
    }
    expect(get("operating-result-interruption").textContent).toBe(s.interruption);
    expect(get("operating-result-response").textContent).toBe(s.response);
    expect(get("operating-capacity-note").textContent).toBe(s.note);
    noEstimate();

    click("operating-back");
    click("next-review");
    expect(get("plan-review-operating-status")).toHaveAttribute("data-status", "self_reviewed");
    expect(get("plan-review-operating-status")).toHaveTextContent(copy.self_reviewed);
    expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");
    expect(get("plan-review-next")).toHaveAttribute("data-next", "pickBuyer");
    noEstimate();

    mounted.rerender(<FounderCanvasView locale={s.locale} hideAmounts onExit={noop} />);
    expect(find("plan-review-operating")).not.toBeInTheDocument();
    expect(get("plan-review-operating-status")).toHaveAttribute("data-status", "notStarted");
    expect(get("plan-review-view")).not.toHaveTextContent(s.response);
    mounted.rerender(<FounderCanvasView locale={s.locale} hideAmounts={false} onExit={noop} />);
    click("plan-review-operating");
    click("operating-details");
    expect(find("operating-capacity-note")).not.toBeInTheDocument();
    expect(get("operating-response")).toHaveValue("");
    expect(find("operating-result")).not.toBeInTheDocument();
    noEstimate();

    click("reset");
    expect(get("adult")).not.toBeChecked();
    expect(find("operating-view")).not.toBeInTheDocument();
    start(s);
    click("operating-details");
    expect(get("operating-response")).toHaveValue("");
    expect(outbound).not.toHaveBeenCalled();
  } finally {
    outbound.mockRestore();
  }
});
