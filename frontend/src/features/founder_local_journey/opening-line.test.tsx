import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { CanvasLocale } from "../founder_canvas/model";
import FounderLocalJourney from "./index";
import { openingLineCopy } from "./opening-line-copy";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const examples = [
  ["te", "Loan vaddu; Hyderabad lo పని, Warangal buyer issue undi.", "operate"],
  ["hi", "मुझे loan नहीं चाहिए; Vijayawada में काम, Markapuram district ka सवाल है।", "discover"],
  ["en", "I don't want a loan. I work in Kurnool and have a customer question.", "critique"],
] as const;

function retain(part: string): () => void {
  const node = get(part);
  const propsKey = Object.keys(node).find(candidate => candidate.startsWith("__reactProps$"));
  const props = propsKey && Reflect.get(node, propsKey);
  if (typeof props?.onClick !== "function") throw new Error("Expected mounted mode button " + part);
  return props.onClick;
}

test.each(examples)("%s: pilot-area words and negation stay literal until an explicit route is confirmed", (locale, note, mode) => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const storage = vi.spyOn(Storage.prototype, "setItem");
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  const c = openingLineCopy[locale];
  click("adult");
  expect(screen.getByLabelText(c.label)).toBe(get("opening-line"));
  write("opening-line", note);
  expect(get("opening-line")).toHaveValue(note);
  expect(get("route")).toHaveAttribute("lang", locale);
  expect(find("offer")).not.toBeInTheDocument();
  expect(find("skill")).not.toBeInTheDocument();
  expect(find("opening-line-continue")).not.toBeInTheDocument();
  click("mode-" + mode);
  expect(get("mode-" + mode)).toHaveAttribute("aria-pressed", "true");
  expect(get("opening-line")).toHaveValue(note);
  expect(find("offer")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: c.next })).toBe(get("opening-line-continue"));
  click("opening-line-continue");
  expect(find("opening-line")).not.toBeInTheDocument();
  expect(get("offer")).toHaveValue("");
  if (mode === "discover") expect(get("skill")).toHaveValue("");
  expect(get("route").outerHTML).not.toContain(note);
  expect(get("route")).toHaveAttribute("lang", locale);
  expect(fetch).not.toHaveBeenCalled();
  expect(storage).not.toHaveBeenCalled();
});

const locales: CanvasLocale[] = ["te", "hi", "en"];
test.each(locales)("%s: a blank line still takes one explicit tap, and skipping a line restores that path", locale => {
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  click("adult");
  expect(find("opening-line-continue")).not.toBeInTheDocument();
  write("opening-line", "Customer issue undi");
  click("opening-line-skip");
  expect(get("opening-line")).toHaveValue("");
  expect(find("opening-line-continue")).not.toBeInTheDocument();
  click("mode-operate");
  expect(get("offer")).toHaveValue("");
  expect(find("opening-line")).not.toBeInTheDocument();
});

test("an old confirmation is inert after editing, undoing, Hide and reveal", () => {
  render(<FounderLocalJourney initialLocale="te" onExit={() => {}} />);
  click("adult");
  const oldOneTap = retain("mode-operate");
  const words = examples[0][1];
  write("opening-line", words);
  act(() => { oldOneTap(); });
  expect(find("offer")).not.toBeInTheDocument();
  click("mode-discover");
  const oldContinue = retain("opening-line-continue");
  write("opening-line", "Oka customer question undi");
  write("opening-line", words);
  act(() => { oldContinue(); });
  expect(find("offer")).not.toBeInTheDocument();
  click("mode-discover");
  const hiddenContinue = retain("opening-line-continue");
  click("amounts-visibility");
  expect(get("route").outerHTML).not.toContain(words);
  act(() => { hiddenContinue(); });
  click("amounts-visibility");
  expect(get("opening-line")).toHaveValue(words);
  expect(find("opening-line-continue")).not.toBeInTheDocument();
  act(() => { hiddenContinue(); });
  expect(find("offer")).not.toBeInTheDocument();
  click("mode-discover");
  click("opening-line-continue");
  expect(get("skill")).toHaveValue("");
  expect(get("offer")).toHaveValue("");
});

test("private paste is not retained or echoed; explicit Clear and pagehide delete the accepted opening line", () => {
  render(<FounderLocalJourney initialLocale="hi" onExit={() => {}} />);
  click("adult");
  write("opening-line", "Vijayawada में customer का सवाल");
  write("opening-line", "Email: practice@example.invalid");
  expect(get("opening-line")).toHaveValue("");
  expect(get("opening-line-issue")).toBeVisible();
  expect(get("route").outerHTML).not.toContain("practice@example.invalid");
  expect(get("route").outerHTML).not.toContain("Vijayawada");
  write("opening-line", "Markapuram district में काम");
  click("clear");
  click("adult");
  expect(get("opening-line")).toHaveValue("");
  write("opening-line", "Kurnool mein काम");
  fireEvent(window, new Event("pagehide"));
  click("adult");
  expect(get("opening-line")).toHaveValue("");
  expect(get("route").outerHTML).not.toContain("Kurnool");
});

test.each(["exit", "language-hi", "clear"])("committed Continue retires the old %s in the same batch", older => {
  const exit = vi.fn();
  render(<FounderLocalJourney initialLocale="en" onExit={exit} />);
  click("adult");
  write("opening-line", examples[0][1]);
  click("mode-discover");
  const navigate = retain("opening-line-continue");
  const previousLifecycle = retain(older);
  act(() => { navigate(); previousLifecycle(); });
  expect(exit).not.toHaveBeenCalled();
  expect(get("route")).toHaveAttribute("lang", "en");
  expect(get("offer")).toHaveValue("");
  expect(get("skill")).toHaveValue("");
  expect(find("opening-line")).not.toBeInTheDocument();
  click(older);
  if (older === "exit") expect(exit).toHaveBeenCalledOnce();
  if (older === "language-hi") expect(get("route")).toHaveAttribute("lang", "hi");
  expect(get("adult")).toBeVisible();
});

test.each([false, true])("blank one-tap authoring retires old lifecycle controls, including after Skip (%s)", skip => {
  const exit = vi.fn();
  render(<FounderLocalJourney initialLocale="en" onExit={exit} />);
  click("adult");
  if (skip) {
    write("opening-line", "Customer issue undi");
    click("opening-line-skip");
  }
  const navigate = retain("mode-operate");
  const oldExit = retain("exit"), oldLanguage = retain("language-hi"), oldClear = retain("clear");
  act(() => { navigate(); oldExit(); oldLanguage(); oldClear(); });
  expect(exit).not.toHaveBeenCalled();
  expect(get("route")).toHaveAttribute("lang", "en");
  expect(get("offer")).toHaveValue("");
  click("exit");
  expect(exit).toHaveBeenCalledOnce();
});

test("selecting a pending mode without Continue is not a route transition", () => {
  const exit = vi.fn();
  render(<FounderLocalJourney initialLocale="en" onExit={exit} />);
  click("adult");
  write("opening-line", "Customer issue undi");
  const select = retain("mode-operate"), currentExit = retain("exit");
  act(() => { select(); currentExit(); });
  expect(exit).toHaveBeenCalledOnce();
  expect(get("adult")).toBeVisible();
  expect(find("offer")).not.toBeInTheDocument();
});

test.each(["edit", "skip", "choose another mode"])("a stale Continue after a batch %s cannot suppress the current Exit", mutation => {
  const exit = vi.fn();
  render(<FounderLocalJourney initialLocale="en" onExit={exit} />);
  click("adult");
  write("opening-line", examples[0][1]);
  click("mode-discover");
  const pending = retain("opening-line-continue"), currentExit = retain("exit");
  const node = get("opening-line");
  const key = Object.keys(node).find(part => part.startsWith("__reactProps$"));
  const edit = key && Reflect.get(node, key).onChange;
  if (typeof edit !== "function") throw new Error("Expected the current opening line handler");
  const skip = retain("opening-line-skip"), chooseAnother = retain("mode-operate");
  act(() => {
    if (mutation === "edit") edit({ currentTarget: { value: "A new paper practice question" } });
    else if (mutation === "skip") skip();
    else chooseAnother();
    pending();
    currentExit();
  });
  expect(exit).toHaveBeenCalledOnce();
  expect(get("adult")).toBeVisible();
  expect(find("opening-line")).not.toBeInTheDocument();
  expect(find("offer")).not.toBeInTheDocument();
});

test("a stale blank Route after a same-batch first edit cannot suppress the current Clear", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  click("adult");
  const oldRoute = retain("mode-operate"), currentClear = retain("clear");
  const node = get("opening-line");
  const key = Object.keys(node).find(part => part.startsWith("__reactProps$"));
  const edit = key && Reflect.get(node, key).onChange;
  if (typeof edit !== "function") throw new Error("Expected the current opening line handler");
  act(() => {
    edit({ currentTarget: { value: "A first mixed note: Warangal lo పని" } });
    oldRoute();
    currentClear();
  });
  expect(get("adult")).toBeVisible();
  expect(find("offer")).not.toBeInTheDocument();
  click("adult");
  expect(get("opening-line")).toHaveValue("");
});
