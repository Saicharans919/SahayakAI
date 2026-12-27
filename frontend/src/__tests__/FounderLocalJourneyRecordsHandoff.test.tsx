import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const local = "#/founder-canvas";
const oldUrl = window.location.href;
const g = (suffix: string) => screen.getByTestId("local-founder-" + suffix);
const click = (suffix: string) => fireEvent.click(g(suffix));
const write = (suffix: string, value: string) => fireEvent.change(g(suffix), { target: { value } });
const absent = (id: string) => expect(screen.queryByTestId(id)).not.toBeInTheDocument();
const canary = "Fictional cycle repair 723";

function handler(el: HTMLElement): () => void {
  const key = Object.keys(el).find(k => k.startsWith("__reactProps$"));
  if (!key) throw new Error("missing mounted React handler");
  return (el as unknown as Record<string,{onClick:()=>void}>)[key].onClick;
}

async function launch(locale: "en" | "te" | "hi" = "en", url = local, owner = false) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  const fetcher = vi.fn().mockRejectedValue(new Error("Synthetic blocked network"));
  vi.stubGlobal("fetch", fetcher);
  const { apiClient } = await import("../api/client");
  const { App } = await import("../App");
  const preview = vi.spyOn(apiClient, "previewAction").mockRejectedValue(new Error("Blocked preview"));
  const commit = vi.spyOn(apiClient, "commitAction").mockRejectedValue(new Error("Blocked commit"));
  if (owner) {
    window.localStorage.setItem("sahayak_auth_token", "synthetic-owner-session");
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      id:"synthetic-founder-handoff",display_name:"Fictional owner", preferred_language: locale+"-IN",
      has_pin:false,inactivity_timeout_sec:300,
    } as never);
    vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
      business_category:"custom",entry_mode:"start_new",unit_label:"item",offering_name:"Existing fictional profile",
      daily_hours:"2",status:"confirmed",skills:[],equipment:[],economic_archetype:"make_to_order",
      offer_card_type:"catalogue",requires_fssai:false,version:1,
    } as never);
    vi.spyOn(apiClient, "getCapitalFirewall").mockRejectedValue(new Error("No fixture amounts"));
    vi.spyOn(apiClient, "listConsents").mockResolvedValue({dpdp_notice:"Fixture",consents:[]});
  }
  window.history.replaceState(null,"",url);
  const r = render(<App initialLanguage={locale}/>);
  return {...r,fetcher,preview,commit};
}

async function receipt() {
  // Settle the actual lazy practice import (including a cold module graph)
  // before driving its controls. The route selector must still mount.
  await act(async () => { await vi.dynamicImportSettled(); });
  await screen.findByTestId("local-founder-adult");
  absent("local-founder-open-records");
  click("adult");
  click("mode-critique");
  write("offer", canary);
  write("work","Practice town A"); write("sell","Practice town B");
  write("unit","repair"); write("quantity","2");
  write("availableMinutes","60"); write("minutesPerUnit","20");
  click("cash-estimate"); write("unitCost","95.25");
  write("fixedCost","25.00"); write("businessCash","216.00"); click("terms-complete");
  click("review-offer");
  click("begin-practice");
  click("handover-handedOver"); click("payment-digital"); click("next-receipt");
  expect(g("receipt")).toBeVisible();
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
  window.localStorage.clear(); window.sessionStorage.clear();
  window.history.replaceState(null,"",oldUrl);
});

test.each([
  ["en","This is only practice, not a transaction."],
  ["te","నిజమైన లావాదేవీ కాదు"],
  ["hi","असली लेन-देन नहीं"],
] as const)("%s: current receipt hands off only one-use ledger navigation and requires manual blank entry", async (locale,boundary) => {
  const app=await launch(locale);
  await receipt();
  const cta=g("open-records"), stale=handler(cta);
  expect(cta).toBeVisible();
  expect(g("records-boundary")).toHaveTextContent(boundary);
  expect(app.fetcher).not.toHaveBeenCalled();
  click("open-records");
  expect(await screen.findByTestId("biz-tab-ledger")).toHaveAttribute("aria-selected","true");
  const entry = await screen.findByTestId("open-money-safety");
  expect(window.location.hash).toBe("#/business");
  expect(window.history.state).toBeNull();
  absent("local-founder-route");
  absent("money-safety-modal"); absent("approved-ledger-entry");
  expect(document.body).not.toHaveTextContent(canary);
  expect(app.preview).not.toHaveBeenCalled(); expect(app.commit).not.toHaveBeenCalled();
  expect(app.fetcher.mock.calls.every(([,init]) => !init?.method || init.method==="GET")).toBe(true);
  fireEvent.click(entry);
  expect(await screen.findByTestId("entry-item-input")).toHaveValue("");
  expect(screen.getByTestId("entry-amount-input")).toHaveValue("");
  expect(screen.getByTestId("entry-note-input")).toHaveValue("");
  expect(app.preview).not.toHaveBeenCalled(); expect(app.commit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("entry-cancel-btn"));
  fireEvent.click(screen.getByTestId("nav-cofounder"));
  fireEvent.click(screen.getByTestId("nav-business"));
  expect(await screen.findByTestId("biz-tab-plan")).toHaveAttribute("aria-selected","true");
  act(stale);
  expect(screen.getByTestId("biz-tab-plan")).toHaveAttribute("aria-selected","true");
});

test("identified owner may land on existing ledger, but never receives practice details or a preview",async()=>{
 const app=await launch("en",local,true);
 await receipt();
 expect(app.fetcher).not.toHaveBeenCalled();
 click("open-records");
 expect(await screen.findByTestId("biz-tab-ledger")).toHaveAttribute("aria-selected","true");
 const entry = await screen.findByTestId("open-money-safety");
 absent("money-safety-modal"); expect(document.body).not.toHaveTextContent(canary);
 expect(app.preview).not.toHaveBeenCalled(); expect(app.commit).not.toHaveBeenCalled();
 expect(app.fetcher.mock.calls.every(([,init])=>!init?.method||init.method==="GET")).toBe(true);
 fireEvent.click(entry);
 expect(await screen.findByTestId("entry-item-input")).toHaveValue("");
 expect(screen.getByTestId("entry-amount-input")).toHaveValue("");
 expect(screen.getByTestId("entry-note-input")).toHaveValue("");
});

test("leaving a pending My Business chunk retires the one-use ledger handoff before the destination can mount", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const requested = vi.fn();
  vi.doMock("../screens/MyBusinessView", async importOriginal => {
    requested();
    await gate;
    return importOriginal();
  });
  try {
    const app = await launch();
    await receipt();
    const stale = handler(g("open-records"));
    click("open-records");
    const home = await screen.findByTestId("nav-cofounder");
    await waitFor(() => expect(requested).toHaveBeenCalled());
    // Only the navigation shell exists until the actual My Business module loads.
    // Leaving now must discard the unseen route seed rather than consume or replay it.
    absent("biz-tab-ledger");
    absent("biz-tab-plan");
    absent("f04-flow");
    absent("open-money-safety");
    expect(app.preview).not.toHaveBeenCalled();
    expect(app.commit).not.toHaveBeenCalled();
    fireEvent.click(home);
    expect(home).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByTestId("nav-business"));
    release();
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(await screen.findByTestId("biz-tab-plan")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("biz-tab-ledger")).toHaveAttribute("aria-selected", "false");
    act(stale);
    expect(screen.getByTestId("biz-tab-plan")).toHaveAttribute("aria-selected", "true");
    expect(document.body).not.toHaveTextContent(canary);
    absent("money-safety-modal");
    expect(app.preview).not.toHaveBeenCalled();
    expect(app.commit).not.toHaveBeenCalled();
    expect(app.fetcher.mock.calls.every(([,init]) => !init?.method || init.method === "GET")).toBe(true);
  } finally {
    release();
    vi.doUnmock("../screens/MyBusinessView");
  }
});

test("hide, edit and new direct visits retire old receipt handlers",async()=>{
 await launch();
 await receipt();
 const stale=handler(g("open-records"));
 act(()=>{click("amounts-visibility");stale();});
 absent("local-founder-open-records");
 expect(window.location.hash).toBe(local);
 click("amounts-visibility");
 const second=handler(g("open-records"));
 click("edit");
 act(second);
 expect(window.location.hash).toBe(local);
 expect(g("offer")).toBeVisible();
 click("exit");
 expect(await screen.findByTestId("nav-business")).toBeVisible();
 expect(window.location.hash).toBe("");
 act(()=>{
  window.history.replaceState(null,"",local);
  window.dispatchEvent(new PopStateEvent("popstate"));
 });
 await screen.findByTestId("local-founder-adult");
 act(stale);
 expect(g("adult")).toBeVisible();
 absent("local-founder-open-records");
 expect(window.location.hash).toBe(local);
});

test("private chooser retains its isolated exit; ordinary business URL does not seed ledger",async()=>{
 await launch("en","#/founder-canvas/private");
 await screen.findByTestId("private-founder-start");
 fireEvent.click(screen.getByTestId("private-founder-language-en"));
 fireEvent.click(screen.getByTestId("private-founder-start"));
 await receipt();
 absent("local-founder-open-records");
 click("exit");
 expect(await screen.findByTestId("private-founder-start")).toBeVisible();
 expect(window.location.hash).toBe("#/founder-canvas/private");
 act(()=>{
  window.history.replaceState(null,"","#/business");
  window.dispatchEvent(new PopStateEvent("popstate"));
 });
 expect(await screen.findByTestId("biz-tab-plan")).toHaveAttribute("aria-selected","true");
 absent("money-safety-modal");
});

test("locked account retains PIN privacy gate; no auto editor or retained seed",async()=>{
 window.localStorage.setItem("sahayak_session_locked","1");
 const app=await launch();
 await receipt();
 click("open-records");
 expect(await screen.findByTestId("privacy-lock-banner")).toBeVisible();
 absent("my-business-view"); absent("money-safety-modal");
 expect(app.preview).not.toHaveBeenCalled(); expect(app.commit).not.toHaveBeenCalled();
 fireEvent.click(screen.getByTestId("guest-unlock-btn"));
 await waitFor(()=>expect(screen.getByTestId("biz-tab-plan")).toHaveAttribute("aria-selected","true"));
 absent("money-safety-modal");
});
