import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { CanvasLocale } from "../founder_canvas/model";
import FounderLocalJourney from "./index";
import { skillObservationCopy } from "./skill-observation-copy";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const locales: CanvasLocale[] = ["te", "hi", "en"];
const examples = { te: "Nenu cycle puncture baaga chestanu", hi: "Main bag ki zip theek kar sakti hoon", en: "I can patch a backpack strap" };

function discover(skill = examples.te) {
  click("adult");
  click("mode-discover");
  write("skill", skill);
}
function retain<E>(part: string, property = "onClick"): (event: E) => void {
  const node = get(part);
  const propsKey = Object.keys(node).find(key => key.startsWith("__reactProps$"));
  const props = propsKey && Reflect.get(node, propsKey);
  if (typeof props?.[property] !== "function") throw new Error("Expected retained control: " + part);
  return props[property];
}

test.each(locales)("%s: rejecting the ideas keeps Romanized/original skill and yields a paper step without an offer", locale => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const writeStorage = vi.spyOn(Storage.prototype, "setItem");
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  const skill = examples[locale], c = skillObservationCopy[locale];
  discover(skill);
  click("hypothesis-none");
  expect(get("offer")).toHaveValue("");
  expect(screen.getByRole("button", { name: c.open })).toBe(get("skill-observation-open"));
  click("skill-observation-open");
  expect(screen.getByRole("heading", { name: c.title })).toHaveFocus();
  expect(get("skill-observation-words").textContent).toBe(skill);
  expect(get("skill-observation-basis")).toHaveTextContent(c.basis.unknown);
  expect(get("skill-observation-step")).toHaveTextContent(c.steps.unknown);
  expect(find("offer")).not.toBeInTheDocument();
  expect(find("scenario-cash")).not.toBeInTheDocument();
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
  click("skill-observation-pause");
  expect(get("skill-observation")).toHaveAttribute("data-status", "paused");
  expect(find("skill-observation-step")).not.toBeInTheDocument();
  click("skill-observation-author");
  expect(get("skill")).toHaveValue(skill);
  expect(get("offer")).toHaveValue("");
  expect(writeStorage).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test("only reviewed founder-reported workaround changes the observation; no buyer or demand is invented", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  discover(examples.en);
  click("buyer-open");
  click("buyer-observed");
  click("buyer-existingWorkaround");
  click("skill-observation-open");
  expect(get("skill-observation-basis")).toHaveTextContent(skillObservationCopy.en.basis.unknown);
  click("skill-observation-author");
  click("buyer-review");
  click("skill-observation-open");
  expect(get("skill-observation-basis")).toHaveTextContent(skillObservationCopy.en.basis.reportedWorkaround);
  expect(get("skill-observation-step")).toHaveTextContent(skillObservationCopy.en.steps.reportedWorkaround);
  expect(find("buyer-result")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
});

test("a changed skill retires old review and field callbacks; a same-batch Pause retires the older Author choice", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  discover();
  const oldOpen = retain("skill-observation-open");
  const oldSkill = retain<{ currentTarget: { value: string } }>("skill", "onChange");
  const oldOffer = retain<{ currentTarget: { value: string } }>("offer", "onChange");
  write("skill", "I can patch a bag");
  write("skill", examples.te);
  act(() => { oldOpen(undefined); oldOffer({ currentTarget: { value: "Stale offer" } }); });
  expect(find("skill-observation")).not.toBeInTheDocument();
  expect(get("offer")).toHaveValue("");
  click("skill-observation-open");
  const oldAuthor = retain("skill-observation-author");
  const pause = retain("skill-observation-pause");
  act(() => { pause(undefined); oldAuthor(undefined); });
  expect(get("skill-observation")).toHaveAttribute("data-status", "paused");
  expect(find("offer")).not.toBeInTheDocument();
  click("skill-observation-author");
  act(() => { oldSkill({ currentTarget: { value: "Stale skill" } }); oldOffer({ currentTarget: { value: "Stale offer" } }); });
  expect(get("skill")).toHaveValue(examples.te);
  expect(get("offer")).toHaveValue("");
});

test("Hide removes exact words and the step; reveal and Clear never reopen an observation from an old control", () => {
  render(<FounderLocalJourney initialLocale="te" onExit={() => {}} />);
  discover();
  const oldOpen = retain("skill-observation-open");
  click("skill-observation-open");
  const oldAuthor = retain("skill-observation-author");
  click("amounts-visibility");
  act(() => { oldOpen(undefined); oldAuthor(undefined); });
  expect(get("route").outerHTML).not.toContain(examples.te);
  expect(find("skill-observation")).not.toBeInTheDocument();
  click("amounts-visibility");
  act(() => { oldOpen(undefined); oldAuthor(undefined); });
  expect(get("skill")).toHaveValue(examples.te);
  expect(find("skill-observation")).not.toBeInTheDocument();
  click("skill-observation-open");
  click("clear");
  expect(find("skill-observation")).not.toBeInTheDocument();
  click("adult");
  click("mode-discover");
  expect(get("skill")).toHaveValue("");
  expect(find("skill-observation-open")).not.toBeInTheDocument();
});

test("an authored offer uses the existing path, and rejected personal text does not qualify", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  discover(examples.en);
  write("skill", "Email: sample@example.invalid");
  expect(get("skill")).toHaveValue("");
  expect(find("skill-observation-open")).not.toBeInTheDocument();
  expect(get("route").outerHTML).not.toContain("sample@example.invalid");
  write("skill", examples.en);
  write("offer", "Check a loose bike valve on paper");
  expect(find("skill-observation-open")).not.toBeInTheDocument();
  click("cash-noSpend");
  click("review-offer");
  expect(get("accepted")).toBeInTheDocument();
  expect(find("skill-observation")).not.toBeInTheDocument();
});

test("a retired scope/date/unit/capacity callback cannot alter the fresh author form", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  discover(examples.en);
  const disclose = () => fireEvent.click(get("scope").querySelector("summary")!);
  disclose();
  write("sell", "Initial fictional selling area");
  write("unit", "strap");
  write("asOf", "2028-09-14");
  write("availableMinutes", "60");
  type Change = { currentTarget: { value: string } };
  const controls = ["sell", "unit", "asOf", "quantity", "availableMinutes", "minutesPerUnit"];
  const former = controls.map(part => retain<Change>(part, "onChange"));
  const oldNotApplicable = retain("source-not-applicable");
  click("skill-observation-open");
  click("skill-observation-author");
  disclose();
  act(() => {
    const wrong = ["Retired area", "old unit", "2028-10-01", "50", "180", "999"];
    former.forEach((callback, i) => callback({ currentTarget: { value: wrong[i] } }));
    oldNotApplicable(undefined);
  });
  expect(get("sell")).toHaveValue("Initial fictional selling area");
  expect(get("unit")).toHaveValue("strap");
  expect(get("asOf")).toHaveValue("2028-09-14");
  expect(get("quantity")).toHaveValue("");
  expect(get("availableMinutes")).toHaveValue("60");
  expect(get("minutesPerUnit")).toHaveValue("");
  expect(find("source-reset")).not.toBeInTheDocument();
  write("sell", "Fresh fictional selling area");
  write("unit", "repair");
  write("asOf", "2028-11-17");
  write("quantity", "3");
  write("availableMinutes", "75");
  write("minutesPerUnit", "25");
  click("source-not-applicable");
  expect(get("sell")).toHaveValue("Fresh fictional selling area");
  expect(get("unit")).toHaveValue("repair");
  expect(get("asOf")).toHaveValue("2028-11-17");
  expect(get("quantity")).toHaveValue("3");
  expect(get("availableMinutes")).toHaveValue("75");
  expect(get("minutesPerUnit")).toHaveValue("25");
  expect(get("source-reset")).toBeVisible();
  expect(find("receipt")).not.toBeInTheDocument();
});
