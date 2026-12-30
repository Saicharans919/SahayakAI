import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const previousUrl = window.location.href;
type Locale = "en" | "te" | "hi";
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const idea = (part: string) => get("idea-difference-" + part);
const absent = (part: string) => expect(find("idea-difference-" + part)).toBeNull();
const choose = (part: string) => click("idea-difference-" + part);
const condition = () => get("decision-basis-condition");
const rootOffer = "Repair carry bags — मरम्मत";
function retained(part: string): () => void {
  const button = idea(part);
  const key = Object.keys(button).find(k => k.startsWith("__reactProps$"));
  const callback = key && Reflect.get(button, key)?.onClick;
  if (typeof callback !== "function") throw Error("Missing committed " + part);
  return () => callback();
}

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  history.replaceState(null, "", previousUrl);
});
async function visit(locale: Locale, mode: "critique" | "operate" = "critique") {
  await screen.findByTestId("private-founder-start", {}, { timeout: 5000 });
  fireEvent.click(screen.getByTestId("private-founder-language-" + locale));
  fireEvent.click(screen.getByTestId("private-founder-start"));
  await screen.findByTestId("local-founder-adult", {}, { timeout: 5000 });
  click("adult"); click("mode-" + mode);
}
type Inputs = { skip?: "sellingArea" | "channel" | "day"; timeShort?: boolean; mode?: "critique" | "operate" };
function reviewOffer(inputs: Inputs = {}) {
  write("offer",rootOffer); write("unit","bag"); write("quantity","2");
  write("availableMinutes",inputs.timeShort ? "30" : "70"); write("minutesPerUnit","20");
  write("work","Different work site"); write("source","Different sourcing site"); write("deliver","Different delivery site");
  if (inputs.skip !== "sellingArea") write("sell","Example selling area");
  if (inputs.skip !== "day") write("asOf","2032-02-29");
  if (inputs.skip !== "channel") click("selling-channel-direct");
  click("cash-estimate"); write("unitCost","40"); click("terms-noOther"); write("businessCash","300");
  click("review-offer");
}
async function app(locale: Locale, inputs: Inputs = {}) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW","false");
  const network = vi.fn().mockRejectedValue(Error("No actual I/O"));
  const db=vi.fn(), worker=vi.fn(), socket=vi.fn();
  const xhr=vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(() => { throw Error("No actual I/O"); });
  const writes=vi.spyOn(Storage.prototype,"setItem"), reads=vi.spyOn(Storage.prototype,"getItem");
  vi.stubGlobal("fetch",network); vi.stubGlobal("indexedDB",{open:db});
  vi.stubGlobal("Worker",worker); vi.stubGlobal("WebSocket",socket);
  history.replaceState(null,"","/#/founder-canvas/private");
  const { App } = await import("../../App");
  render(<App initialLanguage={locale} />);
  await visit(locale,inputs.mode); reviewOffer(inputs);
  await screen.findByTestId("local-founder-purchase-toggle");
  return () => { for (const spy of [network,db,worker,socket,xhr,writes,reads]) expect(spy).not.toHaveBeenCalled(); };
}
function compare(friction: "wait" | "access" | "rework", proposals = "yes") {
  choose("friction-" + friction); choose("observation-seen"); choose("scope-same");
  choose("proposal-" + proposals); choose("review");
}

test.each([["en","wait","drop the shorter-wait claim"],["te","access","సులభమనే మాట వదిలేయండి"],
  ["hi","rework","दावा छोड़ें"]] as const)("actual %s: one matched %s friction only adds a falsifiable paper cue", async (locale,friction,clue) => {
  const noIO=await app(locale);
  expect(condition()).toHaveAttribute("data-condition","buyerNeed");
  const original=condition().textContent;
  choose("toggle");
  expect(idea("scope")).toHaveTextContent("Example selling area");
  expect(idea("scope")).not.toHaveTextContent(/Different work site|Different sourcing site|Different delivery site/);
  expect(idea("scope").querySelector("time")).toHaveAttribute("datetime","2032-02-29");
  expect(idea("scope").textContent).toContain(rootOffer);
  absent("result");
  compare(friction);
  expect(idea("result")).toHaveAttribute("data-kind","paperCheck");
  expect(idea("result")).toHaveAttribute("data-detail",friction);
  expect(idea("result")).toHaveTextContent(clue);
  expect(condition()).toHaveAttribute("data-condition","buyerNeed");
  expect(condition()).toHaveTextContent(clue);
  expect(condition().textContent).not.toBe(original);
  expect(get("decision-basis-evidence")).toHaveAttribute("data-grade","noneAdmitted");
  expect(find("receipt")).toBeNull();
  choose("toggle");
  absent("result"); expect(condition().textContent).toBe(original);
  noIO();
});

test("a proposed advantage with not-seen, different-context, or conflicting answers never becomes a matched result", async () => {
  const noIO=await app("en"); choose("toggle"); choose("review");
  expect(idea("result")).toHaveAttribute("data-detail","chooseFriction");
  choose("friction-wait"); choose("observation-notSeen"); choose("proposal-yes"); choose("review");
  expect(idea("result")).toHaveAttribute("data-detail","notSeen");
  choose("observation-seen"); choose("scope-different"); choose("review");
  expect(idea("result")).toHaveAttribute("data-detail","differentScope");
  choose("scope-unsure"); choose("review");
  expect(idea("result")).toHaveAttribute("data-detail","scopeUnknown");
  choose("scope-same"); choose("proposal-no"); choose("review");
  expect(idea("result")).toHaveAttribute("data-kind","revise");
  expect(idea("result")).toHaveAttribute("data-detail","notAddressed");
  choose("proposal-unsure"); choose("review");
  expect(idea("result")).toHaveAttribute("data-detail","proposalUnknown");
  expect(condition()).not.toHaveTextContent("drop the shorter-wait claim");
  expect(find("receipt")).toBeNull();
  noIO();
});

test.each(["sellingArea","channel","day"] as const)("actual Review missing %s does not infer a substitute or open the comparison controls", async skip => {
  const noIO=await app("en",{skip}); choose("toggle");
  expect(idea("missing")).toHaveAttribute("data-reason",skip);
  absent("review"); absent("scope"); absent("result");
  expect(condition()).not.toHaveTextContent("Different delivery site");
  noIO();
});

test("cost and time holds keep precedence; ordinary operate has no critique panel", async () => {
  const noIO=await app("en",{timeShort:true}); choose("toggle"); compare("wait");
  expect(idea("result")).toHaveAttribute("data-kind","paperCheck");
  expect(condition()).toHaveAttribute("data-condition","timeOrQuantity");
  expect(condition()).not.toHaveTextContent("drop the shorter-wait claim");
  click("edit"); write("availableMinutes","70"); click("review-offer");
  click("cycle-toggle");
  for (const field of ["namedPurchase","otherInputs","buyerSide","otherUpfront"])
    write("cycle-" + field + "-basis","notApplicable");
  write("cycle-paidWork-basis","wholeCycle"); write("cycle-paidWork-amount","160");
  write("cycle-cap","100"); write("cycle-cash","240"); click("cycle-coverage"); click("cycle-review");
  choose("toggle"); compare("rework");
  expect(idea("result")).toHaveAttribute("data-kind","paperCheck");
  expect(condition()).toHaveAttribute("data-condition","overCap");
  expect(condition()).not.toHaveTextContent("drop the less-rework claim");
  expect(find("begin-practice")).toBeNull();
  click("exit"); await visit("en","operate"); reviewOffer();
  absent("section"); noIO();
});

test("same-batch edits, changed review, Hide and Exit retire old Review controls even with identical renewed wording", async () => {
  const noIO=await app("en"); choose("toggle"); compare("wait");
  const stale=retained("review");
  act(() => { choose("friction-access"); stale(); }); absent("result");
  choose("observation-seen"); choose("scope-same"); choose("proposal-yes"); choose("review");
  const oldEdit=retained("review");
  act(() => { click("edit"); oldEdit(); });
  write("sell","Another selling area"); click("review-offer");
  act(oldEdit); absent("result");
  choose("toggle"); compare("wait");
  const oldHide=retained("review"); click("amounts-visibility");
  absent("section"); click("amounts-visibility"); act(oldHide); absent("result");
  choose("toggle"); compare("rework");
  const oldExit=retained("review"); click("exit");
  await visit("en"); reviewOffer(); act(oldExit);
  absent("result"); expect(idea("toggle")).toHaveAttribute("aria-expanded","false");
  expect(condition()).not.toHaveTextContent("drop the less-rework claim");
  noIO();
});
