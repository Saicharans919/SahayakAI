import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { audioController } from "../voice/audioController";
import { App } from "../App";
import { INITIAL_TASK_STATE, taskReducer, type TaskState } from "../app/taskReducer";

const fixture = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  preview: vi.fn(), drafts: vi.fn(), backup: vi.fn(), queueCount: vi.fn(), list: vi.fn(), status: vi.fn(), unexpected: vi.fn(), network: vi.fn(), write: vi.fn(), audio: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fixture.session) throw Error("Synthetic session required"); return fixture.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const deny = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fixture.unexpected(key);
    throw Error("No service or file action in this fixture");
  }]));
  return { ...original, apiClient: {
    ...deny, listDocuments: fixture.list, listDocumentStatuses: fixture.status, previewAction: fixture.preview, listConsents: async () => ({ consents: [] }),
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: fixture.queueCount,
  getOwnerSyncSummary: async () => ({ pending:[], unknown:[], needsReview:[], lastReceipt:null }),
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { fixture.write(); throw Error("No writes"); },
}));
vi.mock("../offline/db", async load => ({
  ...await load<typeof import("../offline/db")>(), listLocalDrafts: fixture.drafts, saveLocalDraft: fixture.backup,
  deleteLocalDraft: fixture.write,
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: fixture.write };
});

const idle = () => {};
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-paper-token", founderId: "synthetic-paper-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
    toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
    lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => { fixture.write(); },
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...overrides,
  };
}
const guest = { phase: "guest", authToken: null, founderId: null } as const;
async function app(s: SessionContextValue = session()) {
  fixture.session = s;
  history.replaceState(null, "", "/");
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  fireEvent.click(await screen.findByTestId("nav-bill"));
  await screen.findByTestId("read-bill-view");
  return (next: SessionContextValue) => act(async () => {
    fixture.session = next;
    ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
  });
}
const byId = (key: string) => screen.getByTestId(key);
const get = (part: string) => byId("bill-manual-" + part);

const click = (part: string) => fireEvent.click(get(part));
const change = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
function amounts(total: string, paid: string, printed: string, terms = "confirmed") {
  change("total", total);
  change("paid", paid);
  change("printedDue", printed);
  change("terms", terms);
}

function handler(node: HTMLElement, name: "onChange" | "onClick"): (event?: unknown) => void {
  const key = Object.keys(node).find(part => part.startsWith("__reactProps$"));
  if (!key) throw Error("Unable to capture current React props");
  return (node as unknown as Record<string, Record<string, (event?: unknown) => void>>)[key][name];
}

beforeEach(() => {
  vi.clearAllMocks();
  fixture.drafts.mockReset().mockResolvedValue([]);
  fixture.queueCount.mockReset().mockResolvedValue(0);
  fixture.backup.mockReset().mockResolvedValue(undefined);
  fixture.preview.mockReset().mockImplementation(async (body) => ({
    action_id: body.action_id, expected_record_version:body.expected_record_version, action_type: body.action_type,
    amount_inr:body.amount_inr, items:body.items, practice_mode:false, budget_review_needed:true,
    readback_en:"Synthetic expense preview",readback_te:"ఖర్చు",readback_hi:"खर्च",
    expires_at:new Date(Date.now()+240_000).toISOString(),preview_hash:"0".repeat(64),
  }));
  fixture.list.mockResolvedValue([]);
  fixture.status.mockResolvedValue([]);
  fixture.audio.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", fixture.network);
  vi.spyOn(audioController, "playServerTts").mockImplementation(fixture.audio);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => {
  try {
    expect(fixture.unexpected).not.toHaveBeenCalled();
    expect(fixture.network).not.toHaveBeenCalled();
    expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.audio).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fixture.session = null;
  }
});


const attest = () => byId("bill-paid-attest-today");
const prepare = () => byId("bill-paid-prepare");
const noEditor = () => expect(screen.queryByTestId("entry-editor")).toBeNull();
const noTransfer = () => expect(screen.queryByTestId("bill-paid-prepare")).toBeNull();
async function review(total="100",paid="48.35",due="51.65") {
  click("open"); amounts(total,paid,due); click("review"); await act(async()=>{});
}
test.each([
  ["en","100","48.35","51.65",/one|once today/i],
  ["te","౧౦౦","౪౮.౩౫","౫౧.౬౫",/ఈరోజు/u],
  ["hi","१००","४८.३५","५१.६५",/आज/u],
] as const)("actual %s reviewed paid amount alone enters the owner expense editor after a today-only attestation",async(language,total,paid,due,today)=>{
  await app(session({language,effectiveLanguage:language})); await review(total,paid,due);
  expect(attest()).not.toBeChecked(); expect(attest()).toHaveAccessibleName(today); expect(prepare()).toBeDisabled();
  expect(fixture.preview).not.toHaveBeenCalled(); expect(fixture.backup).not.toHaveBeenCalled(); noEditor();
  fireEvent.click(attest()); expect(prepare()).toBeEnabled(); noEditor();
  const hand=handler(prepare(),"onClick"); act(()=>{hand();hand();});
  expect(await screen.findByTestId("entry-editor")).toBeVisible(); expect(byId("entry-amount-input")).toHaveValue("48.35");
  expect(byId("entry-item-input")).toHaveValue("");
  await waitFor(()=>expect(fixture.preview).toHaveBeenCalledTimes(1));
  expect(Number(fixture.preview.mock.calls[0][0].amount_inr)).toBe(48.35);
  expect(fixture.preview.mock.calls[0][0].action_type).toBe("expense");
  expect(fixture.preview.mock.calls[0][0].note).toBeUndefined();
  expect(fixture.preview.mock.calls[0][0].counterparty_label).toBeUndefined();
  await waitFor(()=>expect(fixture.backup).toHaveBeenCalled());
  expect(fixture.backup.mock.calls[0][0].payload).toMatchObject({kind:"expense",amountInr:"48.35",note:"",item:"",counterpartyLabel:""});
  expect(fixture.unexpected).not.toHaveBeenCalled(); expect(fixture.write).not.toHaveBeenCalled();
});
test("paper only when paid is zero, missing, mismatched or over the bill total",async()=>{
  await app(); click("open");
  for(const [total,paid,due] of [["100","0","100"],["100","","51.65"],["100","48.35","50"],["100","110","0"]]){
    amounts(total,paid,due); click("review"); noTransfer(); noEditor();
  }
  expect(fixture.preview).not.toHaveBeenCalled(); expect(fixture.backup).not.toHaveBeenCalled();
});
test("a guest, sample bill or file path offers no handoff",async()=>{
  const update=await app(session(guest)); await review(); noTransfer(); click("dismiss");
  fireEvent.click(byId("bill-practice-open")); noTransfer(); fireEvent.click(byId("bill-practice-dismiss")); noTransfer();
  await update(session()); noTransfer(); expect(fixture.preview).not.toHaveBeenCalled();
});
test("revoking the attestation, editing the amount or leaving the mode retires captured callbacks",async()=>{
  await app(); await review(); fireEvent.click(attest());
  const h=handler(prepare(),"onClick"); const uncheck=handler(attest(),"onChange");
  act(()=>{uncheck({currentTarget:{checked:false}});h();}); noEditor();
  fireEvent.click(attest()); const old=handler(prepare(),"onClick"); const edit=handler(get("paid"),"onChange");
  act(()=>{edit({currentTarget:{value:"49.35"}});old();}); noTransfer(); noEditor();
  amounts("100","48.35","51.65"); click("review"); expect(attest()).not.toBeChecked();
  fireEvent.click(attest()); const beforeClose=handler(prepare(),"onClick"); const close=handler(get("dismiss"),"onClick");
  act(()=>{close();beforeClose();}); noEditor(); noTransfer(); expect(fixture.preview).not.toHaveBeenCalled();
});
test("Hide and another owner retire old payment intent",async()=>{
  const update=await app(); await review(); fireEvent.click(attest()); const preHide=handler(prepare(),"onClick");
  await update(session({hideAmounts:true})); act(preHide); noEditor(); noTransfer();
  await update(session()); await review(); fireEvent.click(attest()); const beforeOwner=handler(prepare(),"onClick");
  await update(session({founderId:"other",generation:2,authToken:"other-token"})); act(beforeOwner); noEditor(); noTransfer();
  expect(fixture.preview).not.toHaveBeenCalled();
});
test("an unresolved restore followed by an existing older draft never unlocks bill transfer",async()=>{
  let finish!: (x:unknown[]) => void;
  fixture.drafts.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  await app(); await review(); noTransfer(); noEditor();
  await act(async()=>finish([{draft_id:"synthetic-paper-owner:active_entry_draft",revision:2,payload:{
    kind:"expense",amountInr:"12.70",item:"Existing supplies",note:"already planned"}}]));
  noTransfer(); noEditor(); expect(fixture.preview).not.toHaveBeenCalled();
  // The established task provider can back up its restored draft, but not a replacement from the bill.
  expect(fixture.backup.mock.calls.every(([r])=>r.payload.amountInr==="12.70")).toBe(true);
});
test.each(["restore error","unreadable draft","nonempty queue","queue error"])("ordinary review withheld on %s",async(mode)=>{
  if(mode==="restore error")fixture.drafts.mockRejectedValueOnce(Error("read failed"));
  if(mode==="unreadable draft")fixture.drafts.mockResolvedValueOnce([{draft_id:"synthetic-paper-owner:active_entry_draft",payload:{}}]);
  if(mode==="nonempty queue")fixture.queueCount.mockResolvedValue(1);
  if(mode==="queue error")fixture.queueCount.mockRejectedValue(Error("queue unknown"));
  await app(); await review(); noTransfer(); noEditor(); expect(fixture.preview).not.toHaveBeenCalled();
});
test("reducer admits paid paise only on an empty bill view; competing queues, reviews and receipts are unchanged",()=>{
  const bill:TaskState={...INITIAL_TASK_STATE,view:"bill"};
  const actPaid={type:"BEGIN_BILL_EXPENSE_IF_EMPTY",draftId:"bill-reviewed",paidPaise:4835} as const;
  const line={kind:"sale" as const,item:"Existing",amountInr:"13.20",counterpartyLabel:"",note:""};
  const queue=taskReducer(bill,{type:"START_DRAFT_QUEUE",draftId:"keep",drafts:[line]});
  const existing=taskReducer(bill,{type:"START_DRAFT",draftId:"mine",...line});
  const receipt=taskReducer(bill,{type:"SET_RECEIPT",receipt:{
    operationId:"keep",transactionId:"keep",actionType:"sale",amountInr:"13.20",item:"Existing",note:"",
    practiceMode:false,status:"committed",recordedAt:"2030-01-01"}});
  const prepared=taskReducer(bill,actPaid);
  expect(prepared.draft).toMatchObject({draftId:"bill-reviewed",amountInr:"48.35",kind:"expense"});
  for(const prior of [existing,queue,{...queue,draft:null},receipt,prepared,INITIAL_TASK_STATE]){
    expect(taskReducer(prior,actPaid)).toBe(prior);
  }
  for(const paidPaise of [0, -1, 4.7, Infinity, 100_000_000]){
    expect(taskReducer(bill,{...actPaid,paidPaise})).toBe(bill);
  }
});