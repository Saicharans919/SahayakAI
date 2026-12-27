import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { TaskProvider, useTask } from "../app/TaskProvider";
import { EntryEditor } from "../features/entries/EntryEditor";
import { F03MoneyShell } from "../features/f03_money";
import { F04OperateShell } from "../features/f04_operate";
import { PrivateReceiptCheck } from "../features/f04_operate/private-receipt-check";
import { getTranslations } from "../i18n";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";

const f = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  listDraft: vi.fn(), saveDraft: vi.fn(), deleteDraft: vi.fn(),
  orders: vi.fn(), debt: vi.fn(), settle: vi.fn(), unexpected: vi.fn(),
  network: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({ useSession: () => {
  if (!f.session) throw Error("Missing synthetic session");
  return f.session;
}}));
vi.mock("../offline/db", async load => ({
  ...await load<typeof import("../offline/db")>(),
  listLocalDrafts: f.listDraft, saveLocalDraft: f.saveDraft, deleteLocalDraft: f.deleteDraft,
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  return { ...real, apiClient: {
    ...Object.fromEntries(Object.keys(real.apiClient).map(k=>[k, async()=>{ f.unexpected(k); throw Error("Unexpected synthetic request"); }])),
    listOrders: f.orders, getDailyActions: async()=>[], listInventory: async()=>[], getUdhaarSummary: f.debt, settleUdhaar: f.settle,
  }};
});
function fakeSession(overrides: Partial<SessionContextValue> = {}) {
  return {
    phase: "guest", generation: 1, authToken: null, founderId: null, silentMode: true,
    effectiveLanguage:"en", language:"en", practiceMode:false, hideAmounts:false, hydrating:false,
    sliceFlags: {}, capitalFirewall:null, ...overrides,
  } as SessionContextValue;
}
const t = getTranslations("en"), pack = FALLBACK_DOMAIN_PACKS[0]!;
function DraftProbe() {
  const task=useTask();
  return <><button data-testid="probe-start" onClick={()=>task.startDraft({kind:"expense",amountInr:"57",item:"synthetic thread"})}>Start draft</button><p data-testid="probe-draft">{task.state.draft?.item}</p></>;
}
beforeEach(()=>{
  vi.clearAllMocks();
  f.session=fakeSession();
  f.listDraft.mockResolvedValue([]); f.saveDraft.mockResolvedValue(undefined); f.deleteDraft.mockResolvedValue(undefined);
  f.orders.mockResolvedValue([]); f.debt.mockResolvedValue({ entries: [] });
  f.settle.mockResolvedValue({});
  vi.stubGlobal("fetch", f.network);
  vi.spyOn(window,"scrollTo").mockImplementation(()=>{});
});
afterEach(()=>{
  cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  history.replaceState(null,"","/"); expect(f.network).not.toHaveBeenCalled(); expect(f.unexpected).not.toHaveBeenCalled();
});

test("guest editor hides offline save and keeps typed draft in memory only", async()=>{
  vi.useFakeTimers();
  render(<TaskProvider><DraftProbe /><EntryEditor t={t} initialAmount="57" initialKind="sale" /></TaskProvider>);
  expect(screen.queryByTestId("entry-save-offline-btn")).toBeNull();
  fireEvent.click(screen.getByTestId("probe-start"));
  expect(screen.getByTestId("probe-draft")).toHaveTextContent("synthetic thread");
  await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});
  expect(f.listDraft).not.toHaveBeenCalled(); expect(f.saveDraft).not.toHaveBeenCalled(); expect(f.deleteDraft).not.toHaveBeenCalled();
});

test("identified owner can still restore and back up a draft; practice cannot", async()=>{
  vi.useFakeTimers();
  f.session=fakeSession({phase:"authenticated",founderId:"synthetic-owner",authToken:"fake"});
  render(<TaskProvider><DraftProbe/></TaskProvider>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(f.listDraft).toHaveBeenCalledWith("synthetic-owner");
  fireEvent.click(screen.getByTestId("probe-start"));
  await act(async()=>{await vi.advanceTimersByTimeAsync(600);});
  expect(f.saveDraft).toHaveBeenCalledWith(expect.objectContaining({owner_id:"synthetic-owner",draft_id:"synthetic-owner:active_entry_draft"}),expect.any(Function));
  cleanup(); vi.clearAllMocks();
  f.session=fakeSession({phase:"authenticated",founderId:"synthetic-owner",authToken:"fake",practiceMode:true});
  render(<TaskProvider><DraftProbe/></TaskProvider>);
  fireEvent.click(screen.getByTestId("probe-start"));
  await act(async()=>{await vi.advanceTimersByTimeAsync(600);});
  expect(f.listDraft).not.toHaveBeenCalled(); expect(f.saveDraft).not.toHaveBeenCalled();
});
test("guest legacy money is a hold, never a fabricated calculation",()=>{
  render(<F03MoneyShell t={t} language="en" silentMode hideAmounts={false} authToken={null}
    domainPack={pack} sliceFlags={{}} businessLimitInr={4000} dailyHours={4} onCaptionUpdate={()=>{}}/>);
  expect(screen.getByTestId("f03-guest-note")).toBeVisible();
  expect(screen.queryByTestId("f03-actual-profit")).toBeNull();
  expect(screen.queryByTestId("f03-price-input")).toBeNull();
});
test("guest cancellation rehearsal asks for real facts and does not fabricate a count or loss",()=>{
  render(<F04OperateShell t={t} language="en" authToken={null} domainPack={pack}
    silentMode sliceFlags={{ENABLE_OFFLINE_SYNC:false,ENABLE_UDHAAR:false,ENABLE_STOREFRONT:false}} onPendingSyncChange={()=>{}}/>);
  const plan=screen.getByTestId("plan-repair-card");
  expect(plan).not.toHaveTextContent(/\d+ orders|₹100/);
  fireEvent.click(within(plan).getByTestId("trigger-cancel-plan-repair"));
  expect(plan).toHaveTextContent("whether materials have already been bought");
  expect(plan).not.toHaveTextContent(/\d+ orders|₹100/);
  expect(f.orders).not.toHaveBeenCalled();
});

const debt=(id:string, outstanding_inr:string)=>({txn_id:id,customer_label:"Fictional "+id,
  created_at:"2030-02-12T12:01:00+00:00",outstanding_inr,original_amount_inr:outstanding_inr,settled_amount_inr:"0.00"});
test("Udhaar settlement requires explicit positive amount for the exact selected balance",async()=>{
  f.debt.mockResolvedValue({entries:[debt("A","40.00"),debt("B","80.00")]});
  render(<PrivateReceiptCheck token="synthetic" language="en" allowWrite />);
  const select=await screen.findByTestId("f04-due-select");
  fireEvent.change(select,{target:{value:"A"}});
  const field=()=>screen.getByTestId("udhaar-settle-amount-input");
  const submit=()=>screen.getByTestId("udhaar-settle-submit-btn");
  expect(field()).toHaveValue(""); expect(submit()).toBeDisabled();
  fireEvent.click(submit()); expect(f.settle).not.toHaveBeenCalled();
  fireEvent.change(field(),{target:{value:"40.01"}}); fireEvent.click(submit()); expect(f.settle).not.toHaveBeenCalled();
  fireEvent.change(field(),{target:{value:"15.00"}});
  fireEvent.change(select,{target:{value:"B"}});
  expect(field()).toHaveValue(""); expect(submit()).toBeDisabled();
  fireEvent.change(field(),{target:{value:"80.00"}});
  fireEvent.click(submit());
  await waitFor(()=>expect(f.settle).toHaveBeenCalledTimes(1));
  expect(f.settle).toHaveBeenCalledWith("B",expect.objectContaining({amount_inr:"80.00"}),"synthetic");
});
