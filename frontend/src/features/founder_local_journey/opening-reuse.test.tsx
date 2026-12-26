import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const startUrl = window.location.href;
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
afterEach(() => { cleanup(); window.history.replaceState(null, "", startUrl); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
async function entry(locale: "en" | "hi" | "te") {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetch = vi.fn().mockRejectedValue(Error("Offline only"));
  vi.stubGlobal("fetch", fetch);
  const writes = vi.spyOn(Storage.prototype, "setItem");
  window.history.replaceState(null, "", "/#/founder-canvas/private");
  const { App } = await import("../../App");
  render(<App initialLanguage={locale} />);
  await screen.findByTestId("private-founder-start", {}, { timeout: 5000 });
  fireEvent.click(screen.getByTestId("private-founder-language-" + locale));
  fireEvent.click(screen.getByTestId("private-founder-start"));
  await screen.findByTestId("local-founder-adult", {}, { timeout: 5000 });
  click("adult");
  return () => { expect(fetch).not.toHaveBeenCalled(); expect(writes).not.toHaveBeenCalled(); };
}
function select(words: string) {
  const input = get("opening-line") as HTMLTextAreaElement;
  const start = input.value.indexOf(words);
  expect(start).toBeGreaterThanOrEqual(0);
  input.setSelectionRange(start, start + words.length);
}
function retain(part: string) {
  const node = get(part), key = Object.keys(node).find(name => name.startsWith("__reactProps$"));
  if (!key) throw Error("No retained action " + part);
  return Reflect.get(node, key).onClick as () => void;
}

test("actual private App copies only the explicitly highlighted offer after readback, with no derived money or old lifecycle action", async () => {
  const noIO = await entry("en");
  const offer = "Repair zips in cloth bags!";
  const note = "No loan please. " + offer + " My rough limit was ₹300.";
  write("opening-line", note);
  click("mode-critique");
  expect(find("offer")).toBeNull();
  expect(find("opening-reuse-literal")).toBeNull();
  select(offer); click("opening-reuse-offer");
  expect(get("opening-reuse-literal").textContent).toBe(offer);
  expect(find("offer")).toBeNull();
  const use = retain("opening-reuse-confirm"), exit = retain("exit");
  act(() => { use(); exit(); });
  expect(get("offer")).toHaveValue(offer);
  expect(get("cash-unknown")).toHaveAttribute("aria-pressed", "true");
  expect(find("businessCash")).toBeNull();
  expect(find("receipt")).toBeNull();
  expect(find("opening-line")).toBeNull();
  expect(get("route").innerHTML).not.toContain("rough limit");
  noIO();
});

test("actual private App makes leave-out the default, rejects overlong skill reuse, and keeps a fresh Hindi skill literal", async () => {
  const noIO = await entry("hi");
  write("opening-line", "a".repeat(112));
  click("mode-discover");
  click("opening-reuse-skill");
  expect(get("opening-reuse-issue")).toBeVisible();
  expect(find("opening-reuse-confirm")).toBeNull();
  const literal = "Main बैग सिल सकती हूँ.";
  write("opening-line", literal);
  click("mode-discover"); click("opening-reuse-skill");
  const stale = retain("opening-reuse-confirm"), choose = retain("mode-operate");
  act(() => { choose(); stale(); });
  expect(find("skill")).toBeNull(); expect(find("opening-reuse-literal")).toBeNull();
  click("opening-reuse-offer");
  click("opening-line-continue");
  expect(get("offer")).toHaveValue("");
  expect(get("route").innerHTML).not.toContain(literal);
  click("clear"); click("adult"); write("opening-line", literal);
  click("mode-discover"); click("opening-reuse-skill"); click("opening-reuse-confirm");
  expect(get("skill")).toHaveValue(literal);
  expect(get("offer")).toHaveValue("");
  noIO();
});

test("actual private App: a mixed-script noticed task enters the existing chooser only after a fresh explicit confirmation", async () => {
  const noIO = await entry("te");
  const task = "cycle టైరు గాలి చూడటం";
  write("opening-line", "Naaku idea ledu. " + task + " ani gamaninchanu.");
  click("mode-discover"); select(task); click("opening-reuse-noticed");
  const hidden = retain("opening-reuse-confirm");
  click("amounts-visibility");
  expect(get("route").innerHTML).not.toContain(task);
  click("amounts-visibility");
  act(hidden);
  expect(find("discovery-panel")).toBeNull();
  click("mode-discover"); select(task); click("opening-reuse-noticed"); click("opening-reuse-confirm");
  expect(get("discovery-subject")).toHaveValue(task);
  expect(find("skill-observation-words")).toBeNull();
  expect(find("discovery-use")).toBeNull();
  click("discovery-choose-oneExample"); click("discovery-use");
  expect(get("skill")).toHaveValue("");
  expect((get("offer") as HTMLTextAreaElement).value).toContain(task);
  expect(find("receipt")).toBeNull();
  noIO();
});
