import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "./index";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const get = (key: string) => screen.getByTestId("local-founder-" + key);
const find = (key: string) => screen.queryByTestId("local-founder-" + key);
const click = (key: string) => fireEvent.click(get(key));
const write = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
function route(locale: "en" | "te" | "hi", skill?: string) {
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  click("adult");
  click("mode-discover");
  if (skill) write("skill", skill);
  click(skill ? "skill-observation-open" : "no-skill-observation-open");
  click("discovery-open");
}
function retainedClick(key: string) {
  const node = get(key);
  const props = Object.keys(node).find(name => name.startsWith("__reactProps$"));
  if (!props) throw new Error("Retained control not available");
  return Reflect.get(node, props).onClick as () => void;
}

test("one reusable sample stays possible without a stated person; the selected no-spend draft reaches the existing customer exercise", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const storage = vi.spyOn(Storage.prototype, "setItem");
  route("en", "Bag strap repairs");
  expect(find("discovery-use")).toBeNull();
  click("discovery-time-yes");
  click("discovery-tools-yes");
  click("discovery-person-unsure");
  click("discovery-reviewCosts");
  expect(get("discovery-oneExample")).toHaveAttribute("data-scope", "usingWhatYouHave");
  expect(get("discovery-guidedStep")).toHaveAttribute("data-scope", "paper");
  expect(get("discovery-oneExample")).toHaveAttribute("data-cash", "noSpend");
  click("discovery-choose-oneExample");
  expect(get("discovery-preview")).toHaveTextContent("Prepare one example for: Bag strap repairs");
  expect(find("offer")).toBeNull();
  click("discovery-use");
  expect(get("offer")).toHaveValue("Prepare one example for: Bag strap repairs");
  expect(get("unit")).toHaveValue("example");
  expect(get("quantity")).toHaveValue("");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  click("begin-practice");
  click("customer-open");
  expect(get("customer-panel")).toBeVisible();
  expect(find("handover-handedOver")).toBeNull();
  expect(find("receipt")).toBeNull();
  expect(storage).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test("Hindi cost-review path keeps a Romanized skill verbatim and cannot assume cash or start without a fresh cost check", async () => {
  route("hi", "Bag ki zip theek karna");
  click("discovery-time-yes");
  click("discovery-tools-yes");
  click("discovery-person-yes");
  click("discovery-reviewCosts");
  expect(get("discovery-guidedStep")).toHaveAttribute("data-cash", "unknown");
  click("discovery-choose-guidedStep");
  expect(get("discovery-preview")).toHaveTextContent("Bag ki zip theek karna");
  click("discovery-use");
  expect((get("offer") as HTMLInputElement).value).toContain("Bag ki zip theek karna");
  expect(get("quantity")).toHaveValue("");
  click("review-offer");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "unknown");
  expect(get("cycle-authority")).toHaveAttribute("data-status", "reviewRequired");
  expect(await screen.findByTestId("local-founder-cycle-toggle")).toBeVisible();
  expect(find("begin-practice")).toBeNull();
});

test("Telugu paper observation accepts literal mixed script only after explicit choice and retires retained actions on edits and Hide", () => {
  route("te");
  expect(find("discovery-choose-oneExample")).toBeNull();
  write("discovery-subject", "sample@example.invalid");
  expect(get("discovery-subject")).toHaveValue("");
  expect(get("route").innerHTML).not.toContain("sample@example.invalid");
  const subject = "cycle టైరు గాలి చూడటం";
  write("discovery-subject", subject);
  click("discovery-choose-guidedStep");
  expect(get("discovery-preview")).toHaveTextContent(subject);
  const oldUse = retainedClick("discovery-use");
  const change = retainedClick("discovery-time-no");
  act(() => { change(); oldUse(); });
  expect(find("discovery-preview")).toBeNull();
  expect(find("offer")).toBeNull();
  click("discovery-choose-oneExample");
  const beforeHide = retainedClick("discovery-use");
  click("amounts-visibility");
  click("amounts-visibility");
  act(beforeHide);
  expect(find("discovery-panel")).toBeNull();
  expect(get("offer")).toHaveValue("");
  expect(get("skill")).toHaveValue("");
  expect(get("route").innerHTML).not.toContain(subject);
});
