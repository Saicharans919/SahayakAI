import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { skillObservationCopy } from "../features/founder_local_journey/skill-observation-copy";

const id = (part: string) => "local-founder-" + part;
const get = (part: string) => screen.getByTestId(id(part));
const absent = (...parts: string[]) => parts.forEach(part => expect(screen.queryByTestId(id(part))).not.toBeInTheDocument());
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const locales = ["en", "te", "hi"] as const;
type Locale = typeof locales[number];
const knownSkill = { en: "I can repair straps", te: "Nenu bag straps repair chestanu", hi: "Main bag ke straps theek kar sakti hoon" };
const zeroText = { en: "0", te: "౦", hi: "०" };
const startingUrl = window.location.href;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", startingUrl);
  window.localStorage.clear();
  window.sessionStorage.clear();
  document.documentElement.lang = "te";
});

async function launch(locale: Locale, mode: "discover" | "critique" | "operate" | null = "discover") {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetcher = vi.fn().mockRejectedValue(new Error("Offline synthetic fixture: no real I/O"));
  const db = vi.fn();
  const xhr = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => { throw Error("No real XHR"); });
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("indexedDB", { open: db });
  window.history.replaceState(null, "", "/");
  const { App } = await import("../App");
  render(<App />);
  fireEvent.click(await screen.findByTestId("start-select-" + locale));
  const home = await screen.findByTestId("open-founder-canvas");
  const calls = fetcher.mock.calls.length;
  const probes = db.mock.calls.length;
  const reads = vi.spyOn(Storage.prototype, "getItem");
  const writes = vi.spyOn(Storage.prototype, "setItem");
  const deletes = vi.spyOn(Storage.prototype, "removeItem");
  fireEvent.click(home);
  await screen.findByTestId(id("adult"), {}, { timeout: 5000 });
  expect(get("route")).toHaveAttribute("lang", locale);
  if (mode) {
    click("adult");
    click("mode-" + mode);
  }
  return () => {
    expect(fetcher).toHaveBeenCalledTimes(calls);
    expect(db).toHaveBeenCalledTimes(probes);
    expect(xhr).not.toHaveBeenCalled();
    expect(reads).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
    expect(deletes).not.toHaveBeenCalled();
  };
}

function retain(part: string): () => void {
  const node = get(part);
  const key = Object.keys(node).find(name => name.startsWith("__reactProps$"));
  const props = key && Reflect.get(node, key);
  if (typeof props?.onClick !== "function") throw Error("Expected current click: " + part);
  return props.onClick;
}

const cases = locales.flatMap(locale => (["unknown", "noSpend", "zero"] as const).map(cash => ({ locale, cash })));
test.each(cases)("$locale / $cash: first-use App discovery offers a one-step paper choice without an idea or named skill", async ({ locale, cash }) => {
  const verifyIO = await launch(locale);
  const c = skillObservationCopy[locale];
  expect(get("skill")).toHaveValue("");
  expect(get("offer")).toHaveValue("");
  absent("hypotheses", "skill-observation", "skill-observation-open", "receipt");
  expect(get("cash-unknown")).toHaveAttribute("aria-pressed", "true");
  if (cash === "noSpend") click("cash-noSpend");
  if (cash === "zero") {
    click("cash-estimate");
    write("businessCash", zeroText[locale]);
  } else absent("businessCash");
  expect(screen.getByRole("button", { name: c.noSkillOpen })).toBe(get("no-skill-observation-open"));
  click("no-skill-observation-open");
  expect(screen.getByRole("heading", { name: c.title })).toHaveFocus();
  expect(get("skill-observation")).toHaveAttribute("data-status", "reviewed");
  expect(get("skill-observation-basis")).toHaveTextContent(c.basis.noNamedSkill);
  expect(get("skill-observation-step")).toHaveTextContent(c.steps.noNamedSkill);
  const panel = get("skill-observation");
  expect(panel).toHaveTextContent(c.boundary);
  expect(panel.querySelector("input,textarea,select,a,form")).toBeNull();
  expect(within(panel).getAllByRole("button")).toEqual([get("discovery-open"), get("skill-observation-pause"), get("no-skill-observation-back")]);
  absent("skill", "skill-observation-words", "offer", "scenario-cash", "accepted", "begin-practice", "receipt", "skill-observation-author");
  const oldBack = retain("no-skill-observation-back"), pause = retain("skill-observation-pause");
  act(() => { pause(); oldBack(); });
  expect(get("skill-observation")).toHaveAttribute("data-status", "paused");
  expect(get("skill-observation")).toHaveTextContent(c.paused);
  absent("skill-observation-step", "receipt");
  click("no-skill-observation-back");
  expect(get("skill")).toHaveValue("");
  expect(get("offer")).toHaveValue("");
  expect(get("cash-" + (cash === "zero" ? "estimate" : cash))).toHaveAttribute("aria-pressed", "true");
  if (cash === "zero") expect(get("businessCash")).toHaveValue(zeroText[locale]);
  else absent("businessCash");
  absent("skill-observation", "receipt");
  verifyIO();
});

test.each(locales)("%s: Back keeps the choice open; a genuinely authored skill and a later personal offer keep their original flows", async locale => {
  const verifyIO = await launch(locale);
  click("no-skill-observation-open");
  click("no-skill-observation-back");
  write("skill", knownSkill[locale]);
  absent("no-skill-observation-open");
  expect(get("hypotheses")).toHaveTextContent(knownSkill[locale]);
  click("hypothesis-none");
  click("skill-observation-open");
  expect(get("skill-observation-words").textContent).toBe(knownSkill[locale]);
  expect(get("skill-observation-step")).toHaveTextContent(skillObservationCopy[locale].steps.unknown);
  absent("no-skill-observation-back", "receipt");
  click("skill-observation-author");
  expect(get("offer")).toHaveValue("");
  write("offer", "Fictional paper strap repair");
  click("cash-noSpend");
  click("review-offer");
  expect(get("authored-offer")).toHaveTextContent("Fictional paper strap repair");
  expect(get("accepted")).toHaveAttribute("data-evidence", "noneAdmitted");
  absent("receipt");
  verifyIO();
});

test("old chooser and Back are inert across an authored skill, undo, Hide/show and pagehide", async () => {
  const verifyIO = await launch("hi");
  const priorOpen = retain("no-skill-observation-open");
  write("skill", knownSkill.hi);
  act(priorOpen);
  absent("no-skill-observation-open", "skill-observation");
  write("skill", "");
  act(priorOpen);
  absent("skill-observation");
  click("no-skill-observation-open");
  const oldPause = retain("skill-observation-pause"), oldBack = retain("no-skill-observation-back");
  const hide = retain("amounts-visibility");
  act(() => { hide(); oldBack(); oldPause(); });
  absent("no-skill-observation-open", "skill-observation", "skill-observation-step", "receipt");
  click("amounts-visibility");
  act(() => { oldBack(); oldPause(); });
  absent("skill-observation");
  click("no-skill-observation-open");
  act(oldBack);
  expect(get("skill-observation")).toHaveAttribute("data-status", "reviewed");
  fireEvent(window, new Event("pagehide"));
  expect(get("adult")).toBeVisible();
  absent("skill-observation", "receipt");
  verifyIO();
});

test("no-named-skill observation remains outside blocked wording, underage and the other entry routes", async () => {
  const verifyIO = await launch("en", null);
  click("not-adult");
  absent("no-skill-observation-open", "skill-observation", "receipt");
  click("clear");
  for (const mode of ["critique", "operate"]) {
    click("adult");
    click("mode-" + mode);
    absent("no-skill-observation-open", "skill-observation");
    click("clear");
  }
  click("adult");
  click("mode-discover");
  write("skill", "Email: fictional-blocked-marker@example.invalid");
  expect(get("neutral-issue")).toBeVisible();
  expect(get("skill")).toHaveValue("");
  absent("no-skill-observation-open", "skill-observation", "receipt");
  expect(get("route").outerHTML).not.toContain("fictional-blocked-marker");
  verifyIO();
});
