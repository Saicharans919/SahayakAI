import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { supplyCopy } from "./copy";

const c = supplyCopy.en;
const get = (id: string) => screen.getByTestId("local-founder-" + id);
const click = (id: string) => fireEvent.click(get(id));
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const baseUrl = window.location.href;
async function start(noSpend = true) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  const fetcher = vi.fn().mockRejectedValue(new Error("Unexpected synthetic network use"));
  vi.stubGlobal("fetch", fetcher);
  const writes = vi.spyOn(Storage.prototype, "setItem");
  window.history.replaceState(null, "", "/#/founder-canvas/private");
  const { App } = await import("../../App");
  render(<App initialLanguage="en" />);
  await screen.findByTestId("private-founder-start");
  fireEvent.click(screen.getByTestId("private-founder-language-en"));
  fireEvent.click(screen.getByTestId("private-founder-start"));
  await screen.findByTestId("local-founder-adult");
  click("adult"); click("mode-operate");
  type(get("offer"), "Mend cloth bags"); type(get("unit"), "bags"); type(get("quantity"), "2");
  type(get("availableMinutes"), "60"); type(get("minutesPerUnit"), "20");
  if (noSpend) click("cash-noSpend");
  else {
    type(get("asOf"),"2027-01-11");click("cash-estimate");
    type(get("unitCost"),"10");type(get("businessCash"),"100");click("terms-noOther");
  }
  click("review-offer");
  await screen.findByTestId("local-founder-purchase-toggle");
  return { fetcher, writes };
}
const area = () => within(screen.getByRole("region", { name: c.title }));
const press = (name: string) => fireEvent.click(area().getByRole("button", { name }));
const fill = (label: string, text: string) => type(area().getByLabelText(label), text);
afterEach(() => { cleanup(); window.history.replaceState(null, "", baseUrl); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test("private review: five input spools, not two output bags; overlapping counts abstain and disjoint counts produce only an input gap", async () => {
  const { fetcher, writes } = await start();
  const snapshot = () => [get("accepted").getAttribute("data-case-revision"), get("accepted-quantity").textContent,
    get("scenario-cash").textContent, get("accepted-capacity").textContent];
  const prior = snapshot();
  press(c.open); fill(c.item, "Thread"); fill(c.unit, "spools"); fill(c.needed, "5"); press(c.accept);
  fill(c.counts.onHand, "10"); fill(c.counts.reserved, "4"); fill(c.counts.unusable, "3");
  fireEvent.click(area().getByLabelText(c.same)); fill(c.piles, "overlap"); press(c.review);
  expect(area().getByRole("status")).toHaveTextContent(c.status.overlap);
  expect(area().queryByText(c.available("3", "spools"))).toBeNull();
  fill(c.piles, "separate"); press(c.review);
  expect(area().getByText(c.available("3", "spools"))).toBeVisible();
  expect(area().getByText(c.shortBy("2", "spools"))).toBeVisible();
  expect(area().getByRole("status")).not.toHaveTextContent(/bags|₹/u);
  expect(snapshot()).toEqual(prior);
  click("amounts-visibility"); expect(screen.queryByText(c.shortBy("2", "spools"))).toBeNull();
  click("amounts-visibility"); expect(area().getByRole("button", { name: c.open })).toHaveAttribute("aria-expanded", "false");
  click("edit"); type(get("quantity"), "1"); click("review-offer");
  expect(area().getByRole("button", { name: c.open })).toHaveAttribute("aria-expanded", "false");
  expect(area().queryByRole("status")).toBeNull();
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  click("begin-practice"); click("handover-unknown"); click("next-receipt");
  expect(get("receipt")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: c.title })).toBeNull();
  expect(fetcher).not.toHaveBeenCalled(); expect(writes).not.toHaveBeenCalled();
});
function countGap() {
  press(c.open); fill(c.item, "Thread"); fill(c.unit, "spools"); fill(c.needed, "5"); press(c.accept);
  fill(c.counts.onHand,"10"); fill(c.counts.reserved,"4"); fill(c.counts.unusable,"3");
  fireEvent.click(area().getByLabelText(c.same)); fill(c.piles,"separate"); press(c.review);
}
const q = (s:string) => screen.getByTestId("local-founder-purchase-" + s);
const queryQ = (s:string) => screen.queryByTestId("local-founder-purchase-" + s);

test("a current shortage can seed only item, matched supplier unit and shortage in the real quote draft", async () => {
  const {fetcher,writes}=await start(false); const before=[get("accepted-quantity").textContent,get("scenario-cash").textContent];
  countGap();
  expect(q("gap-option")).toHaveTextContent("Thread"); expect(q("gap-option")).toHaveTextContent("2 spools");
  expect(q("gap-use")).toHaveTextContent("My supplier uses exactly");
  expect(queryQ("quantity")).toBeNull();
  fireEvent.click(q("gap-use"));
  expect(q("item")).toHaveValue("Thread");expect(q("unit")).toHaveValue("spools");expect(q("quantity")).toHaveValue("2");
  expect(q("spec")).toHaveValue("");expect(q("delivery")).toHaveValue("");expect(queryQ("gap-option")).toBeNull();
  expect(q("verified-total")).toHaveAttribute("data-status","unknown");expect(queryQ("line")).toBeNull();
  expect([get("accepted-quantity").textContent,get("scenario-cash").textContent]).toEqual(before);
  expect(fetcher).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});
test("matched existing draft is protected until Replace, while mismatched units and stale shortages cannot transfer", async () => {
  await start(false);fireEvent.click(q("toggle"));
  type(q("item"),"Thread");type(q("unit"),"boxes");type(q("quantity"),"8");type(q("spec"),"Old spec");type(q("delivery"),"Old area");
  countGap();expect(q("gap-mismatch")).toBeVisible();expect(queryQ("gap-use")).toBeNull();expect(q("quantity")).toHaveValue("8");
  type(q("unit"),"spools"); expect(q("gap-use")).toHaveTextContent("replace");
  expect(q("spec")).toHaveValue("Old spec");expect(q("delivery")).toHaveValue("Old area");
  // Retain the actual control handler so an edit made before a delayed
  // event is checked against the currently issued stock view.
  const b = q("gap-use"), k=Object.keys(b).find(k=>k.startsWith("__reactProps$"))!;
  const old=Reflect.get(b,k).onClick as ()=>void;
  fill(c.counts.reserved,"5"); expect(queryQ("gap-use")).toBeNull();
  act(()=>old());expect(q("quantity")).toHaveValue("8");expect(q("spec")).toHaveValue("Old spec");
  fireEvent.click(area().getByLabelText(c.same));fill(c.piles,"overlap");press(c.review);
  expect(queryQ("gap-use")).toBeNull();
  fill(c.piles,"separate");press(c.review);fireEvent.click(q("gap-use"));
  expect(q("quantity")).toHaveValue("3");expect(q("spec")).toHaveValue("");expect(q("delivery")).toHaveValue("");
  expect(queryQ("gap-option")).toBeNull();expect(q("verified-total")).toHaveAttribute("data-status","unknown");
});
