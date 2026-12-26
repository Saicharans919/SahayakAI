import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { FirstHandoverPlan } from "./index";

afterEach(cleanup);
const get = (key: string) => screen.getByTestId("first-handover-" + key);
const find = (key: string) => screen.queryByTestId("first-handover-" + key);
const click = (key: string) => fireEvent.click(get(key));
const write = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const basis = { caseRevision: 3, displayRevision: 4, estimateRevision: 5, quantity: 3, minutesPerUnit: 20 };
function retained(key: string) {
  const el = get(key), handle = Object.keys(el).find(k => k.startsWith("__reactProps$"));
  if (!handle) throw new Error("No mounted control");
  return Reflect.get(el, handle).onClick as () => void;
}

test("delivery adds only the distinct handover minutes, and changing to buyer pickup does not carry the prior fit", () => {
  render(<FirstHandoverPlan basis={basis} locale="en" />);
  click("toggle");
  click("delivery");
  click("separate");
  write("sameDayFreeMinutes", "70");
  click("confirm");
  click("review");
  expect(get("result")).toHaveAttribute("data-state", "missing");
  expect(get("result").querySelector("[data-field=extraMinutes]")).toBeVisible();
  write("extraMinutes", "15");
  click("review");
  expect(get("result")).toHaveAttribute("data-state", "short");
  expect(get("total")).toHaveTextContent("75");
  expect(get("added")).toHaveTextContent("15");
  expect(get("gap")).toHaveTextContent("5");
  click("pickup");
  expect(find("result")).toBeNull();
  expect(find("extraMinutes")).toBeNull();
  click("review");
  expect(get("result").querySelector("[data-field=overhead]")).toBeVisible();
});

test("Hindi includes already-counted minutes once, and explicit zero requires a separate selection", () => {
  render(<FirstHandoverPlan basis={basis} locale="hi" />);
  click("toggle");
  click("visit");
  click("included");
  write("sameDayFreeMinutes", "६०");
  click("confirm");
  click("review");
  expect(get("result")).toHaveAttribute("data-state", "fits");
  expect(get("added")).toHaveTextContent("0");
  click("separate");
  write("extraMinutes", "०");
  click("review");
  expect(get("result")).toHaveAttribute("data-state", "invalid");
  click("none");
  click("review");
  expect(get("result")).toHaveAttribute("data-state", "fits");
});

test("changing the review or masking retires the result and retained callbacks", () => {
  const { rerender } = render(<FirstHandoverPlan basis={basis} locale="te" />);
  click("toggle");
  click("pickup");
  click("none");
  write("sameDayFreeMinutes", "౬౦");
  click("confirm");
  const oldReview = retained("review");
  click("review");
  expect(get("result")).toHaveAttribute("data-state", "fits");
  const next = { ...basis, estimateRevision: 6 };
  rerender(<FirstHandoverPlan basis={next} locale="te" masked />);
  expect(find("root")).toBeNull();
  rerender(<FirstHandoverPlan basis={next} locale="te" />);
  act(oldReview);
  expect(find("panel")).toBeNull();
  click("toggle");
  expect(get("sameDayFreeMinutes")).toHaveValue("");
  expect(find("result")).toBeNull();
});
