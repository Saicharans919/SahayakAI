import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const previousUrl = window.location.href;
type Locale = "en" | "te" | "hi";
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
function retain(part: string): () => void {
  const node = get(part);
  const key = Object.keys(node).find(k => k.startsWith("__reactProps$"));
  const callback = key && Reflect.get(node,key)?.onClick;
  if (typeof callback !== "function") throw Error("Missing current " + part);
  return () => callback();
}
const one = () => get("discovery-oneExample");
const guided = () => get("discovery-guidedStep");
const noOffer = () => { expect(find("offer")).toBeNull(); expect(find("receipt")).toBeNull(); };
const initialLiteral = "Bag ki zip  తెలుగులో ठीक करना";

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  window.history.replaceState(null, "", previousUrl);
});
async function visit(locale: Locale, literal: string | null = initialLiteral) {
  await screen.findByTestId("private-founder-start", {}, { timeout: 5000 });
  fireEvent.click(screen.getByTestId("private-founder-language-" + locale));
  fireEvent.click(screen.getByTestId("private-founder-start"));
  await screen.findByTestId("local-founder-adult", {}, { timeout: 5000 });
  click("adult"); click("mode-discover");
  if (literal !== null) write("skill",literal);
}
async function app(locale: Locale, literal: string | null = initialLiteral) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW","false");
  const fetch=vi.fn().mockRejectedValue(Error("No actual I/O"));
  const worker=vi.fn(), socket=vi.fn(), db=vi.fn();
  const writes=vi.spyOn(Storage.prototype,"setItem"), reads=vi.spyOn(Storage.prototype,"getItem");
  vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(() => { throw Error("No actual I/O"); });
  vi.stubGlobal("fetch",fetch); vi.stubGlobal("indexedDB",{open:db});
  vi.stubGlobal("Worker",worker); vi.stubGlobal("WebSocket",socket);
  history.replaceState(null,"","/#/founder-canvas/private");
  const { App } = await import("../../App");
  render(<App initialLanguage={locale} />);
  await visit(locale,literal);
  return () => { for (const spy of [fetch,worker,socket,db,writes,reads,XMLHttpRequest.prototype.open])
    expect(spy).not.toHaveBeenCalled(); };
}
function open(named = true) {
  click(named ? "skill-observation-open" : "no-skill-observation-open");
  click("discovery-open");
}

test.each(["en","te","hi"] as const)("actual %s: tools no, time and willing-person possibility yes is conversation only", async locale => {
  const noIO=await app(locale); open();
  click("discovery-time-yes"); click("discovery-tools-no"); click("discovery-person-yes");
  expect(one()).toHaveAttribute("data-scope","paper");
  expect(guided()).toHaveAttribute("data-scope","usingWhatYouHave");
  expect(get("discovery-oneExample-needs-tools")).toHaveAttribute("data-status","no");
  expect(get("discovery-guidedStep-needs-person")).toHaveAttribute("data-status","yes");
  expect(find("discovery-guidedStep-needs-tools")).toBeNull();
  expect(get("discovery-guidedStep-not-required")).toHaveAttribute("data-field","tools");
  expect(find("discovery-preview")).toBeNull(); expect(find("discovery-use")).toBeNull();
  expect(get("discovery-guidedStep-learn").textContent).not.toBe(get("discovery-oneExample-learn").textContent);
  noOffer();
  click("discovery-choose-guidedStep");
  expect(get("discovery-preview").textContent).toContain(initialLiteral);
  expect(get("discovery-scope-reset")).toBeVisible();
  noOffer();
  click("discovery-use");
  expect((get("offer") as HTMLInputElement).value.endsWith(initialLiteral)).toBe(true);
  expect(get("quantity")).toHaveValue("");
  expect(find("receipt")).toBeNull();
  noIO();
});

test("one sample stays possible with time and tools but no stated person; both possible remains an explicit learning choice", async () => {
  const noIO=await app("en"); open();
  expect(get("discovery-guidedStep-needs-person")).toHaveAttribute("data-status","unanswered");
  click("discovery-time-yes"); click("discovery-tools-yes"); click("discovery-person-unsure");
  expect(one()).toHaveAttribute("data-scope","usingWhatYouHave");
  expect(guided()).toHaveAttribute("data-scope","paper");
  expect(get("discovery-guidedStep-needs-person")).toHaveAttribute("data-status","unsure");
  expect(find("discovery-oneExample-needs-person")).toBeNull();
  expect(get("discovery-oneExample-not-required")).toHaveAttribute("data-field","person");
  click("discovery-person-yes");
  expect(one()).toHaveAttribute("data-scope","usingWhatYouHave");
  expect(guided()).toHaveAttribute("data-scope","usingWhatYouHave");
  expect(get("discovery-oneExample-learn")).toHaveTextContent("check and repeat yourself");
  expect(get("discovery-guidedStep-learn")).toHaveTextContent("explanation be unclear");
  expect(find("discovery-use")).toBeNull();
  click("discovery-choose-oneExample");
  expect(get("discovery-preview").textContent).toContain("Prepare one example for: " + initialLiteral);
  click("discovery-cancel"); noOffer();
  expect(find("discovery-preview")).toBeNull();
  noIO();
});

test("no time offers distinct paper fallbacks; blank, decline, Back and Pause do not draft an offer", async () => {
  const noIO=await app("en",null); open(false);
  click("discovery-time-no"); click("discovery-tools-yes"); click("discovery-person-yes");
  expect(one()).toHaveAttribute("data-scope","paper"); expect(guided()).toHaveAttribute("data-scope","paper");
  expect(one()).toHaveTextContent("sketch one finished example"); expect(guided()).toHaveTextContent("one question about where");
  expect(find("discovery-choose-guidedStep")).toBeNull(); expect(find("discovery-use")).toBeNull();
  click("discovery-cancel"); noOffer();
  click("no-skill-observation-back");
  expect(get("offer")).toHaveValue("");
  open(false);
  write("discovery-subject","Sort cloth scraps");
  click("discovery-choose-guidedStep");
  expect(get("discovery-preview")).toHaveTextContent("Draft a question about: Sort cloth scraps");
  const old=retain("discovery-use");
  click("skill-observation-pause"); act(old);
  expect(get("skill-observation")).toHaveAttribute("data-status","paused");
  expect(find("discovery-panel")).toBeNull(); noOffer();
  noIO();
});

test("accepted new-idea draft clears the actual prefilled work, selling, source and delivery roles, day, channel and figures", async () => {
  const noIO=await app("en");
  fireEvent.click(get("scope").querySelector("summary")!);
  for (const [key,label] of Object.entries({work:"Prior work",sell:"Prior selling",source:"Prior sourcing",deliver:"Prior delivery"})) {
    write(key,label); expect(get(key)).toHaveValue(label);
  }
  write("asOf","2031-04-25"); click("selling-channel-direct");
  write("quantity","7"); write("availableMinutes","31"); write("minutesPerUnit","15");
  click("cash-estimate"); write("unitCost","21"); write("fixedCost","12"); write("businessCash","75");
  open(); click("discovery-time-yes"); click("discovery-tools-yes"); click("discovery-person-unsure");
  click("discovery-choose-oneExample");
  expect(get("discovery-scope-reset")).toHaveTextContent("Previous location details");
  click("discovery-use");
  for (const field of ["work","sell","source","deliver","asOf","quantity","availableMinutes","minutesPerUnit"])
    expect(get(field)).toHaveValue("");
  expect(get("selling-channel-direct")).toHaveAttribute("aria-pressed","false");
  click("cash-estimate");
  for (const field of ["unitCost","fixedCost","businessCash"]) expect(get(field)).toHaveValue("");
  expect((get("offer") as HTMLInputElement).value.endsWith(initialLiteral)).toBe(true);
  expect(find("receipt")).toBeNull();
  noIO();
});

test("retained draft use after answer edit, Hide, or a new visit cannot copy a retired mixed-script task", async () => {
  const noIO=await app("te",null); open(false);
  write("discovery-subject",initialLiteral);
  click("discovery-choose-guidedStep");
  const oldFirst=retain("discovery-use"), toolsNo=retain("discovery-tools-no");
  act(() => { toolsNo(); oldFirst(); });
  expect(find("discovery-preview")).toBeNull(); noOffer();
  click("discovery-choose-guidedStep");
  const masked=retain("discovery-use");
  click("amounts-visibility");
  expect(find("discovery-panel")).toBeNull();
  click("amounts-visibility"); act(masked);
  expect(find("discovery-panel")).toBeNull(); expect(get("offer")).toHaveValue("");
  expect(get("route").textContent).not.toContain(initialLiteral);
  open(false); write("discovery-subject","Second test task"); click("discovery-choose-oneExample");
  const newVisit=retain("discovery-use");
  click("exit"); await visit("te",null);
  act(newVisit);
  expect(get("offer")).toHaveValue(""); expect(find("receipt")).toBeNull();
  open(false);
  expect(get("discovery-subject")).toHaveValue("");
  expect(find("discovery-use")).toBeNull();
  noIO();
});
