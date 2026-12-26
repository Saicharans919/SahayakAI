import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../App";
import type { SessionContextValue } from "../app/SessionProvider";

const fx = vi.hoisted(() => ({
  current: null as SessionContextValue | null, directory: vi.fn(), history: vi.fn(), extra: vi.fn(), localWrite: vi.fn(),
  fetch: vi.fn(), clipboard: vi.fn(), print: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.current) throw Error("Missing fixture owner"); return fx.current; },
}));
vi.mock("../api/client", async load => {
  const orig = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(orig.apiClient).map(key => [key, async () => {
    fx.extra(key); throw Error("Unexpected service call");
  }]));
  return { ...orig, apiClient: { ...blocked, listConsents: async () => ({ consents: [] }),
    listSupportResources: fx.directory, listReferrals: fx.history } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: fx.localWrite,
}));
vi.mock("../app/coFounderStore", async load => {
  const orig = await load<typeof import("../app/coFounderStore")>();
  return { ...orig, loadCoFounderState: () => orig.EMPTY_COFOUNDER_STATE, saveCoFounderState: fx.localWrite };
});
const noop = () => {};
function owner(delta: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, founderId: "owner-a", authToken: "token-a", founderName: "PRIVATE_NAME_91347",
    hasPin: true, hydrating: false, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, selectLanguage: noop,
    setTheme: noop, setSilentMode: noop, toggleSilentMode: noop, setSlowVoice: noop, toggleSlowVoice: noop, setPracticeMode: noop,
    togglePracticeMode: noop, setHideAmounts: noop, toggleHideAmounts: noop, lockNow: noop, unlockSession: noop, setSessionFromAuth: noop,
    setSessionFromQaReset: noop, refreshAccount: async () => {}, refreshCapitalFirewall: async () => null,
    refreshConsents: async () => {}, logoutAndPurge: async () => {}, setHasPin: noop, setInactivityTimeoutSec: noop, setSliceFlags: noop, ...delta,
  };
}
const root = () => screen.getByTestId("business-pack-card");
const id = (k: string) => "f05-sheet-" + k;
const get = (k: string) => within(root()).getByTestId(id(k));
const click = (k: string) => fireEvent.click(get(k));
const set = (k: string, v: string) => fireEvent.change(get(k), { target: { value: v } });
const absent = (k: string) => expect(screen.queryByTestId(id(k))).toBeNull();
function retained(el: HTMLElement, event = "onClick"): (arg?: unknown) => void {
  const name = Object.keys(el).find(x => x.startsWith("__reactProps$"));
  if (!name) throw Error("React handler missing");
  return (el as unknown as Record<string, Record<string, (arg?: unknown) => void>>)[name][event];
}
async function app(s: SessionContextValue) {
  fx.current=s; history.replaceState(null, "", "/#/connect");
  const ui=render(<App initialLanguage={s.language}/>);
  await screen.findByTestId("f05-flow");
  await act(async () => {});
  return async (s: SessionContextValue) => { await act(async () => { fx.current=s; ui.rerender(<App initialLanguage={s.language}/>); }); };
}
let clip: PropertyDescriptor | undefined;
beforeEach(() => {
  vi.clearAllMocks(); fx.directory.mockReset().mockResolvedValue([]); fx.history.mockReset().mockResolvedValue([]);
  vi.stubGlobal("fetch", fx.fetch); vi.stubGlobal("print", fx.print);
  clip=Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable:true, value:{ writeText:fx.clipboard } });
});
afterEach(() => {
  try {
    for (const spy of [fx.extra, fx.localWrite, fx.fetch, fx.print, fx.clipboard]) expect(spy).not.toHaveBeenCalled();
  } finally {
    cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks();
    if (clip) Object.defineProperty(navigator,"clipboard",clip); else Reflect.deleteProperty(navigator,"clipboard");
    fx.current=null; history.replaceState(null,"","/");
  }
});
test.each([
  ["en","  Plan a small first order  ","Which packaging works?","Printed cards","bundle"],
  ["te","చిన్న ఆర్డర్ చేసిచూడాలి","Ela ప్యాక్ చేయాలి?","నా కార్డులు","కట్ట"],
  ["hi","पहला छोटा ऑर्डर लेना है","Kaise पैक करूँ?","मेरे कार्ड","गड्डी"],
] as const)("%s private review shows exactly what I wrote and nothing from the directory or my profile", async (l,p,q,o,u) => {
  await app(owner({language:l,effectiveLanguage:l}));
  const storage=vi.spyOn(Storage.prototype,"setItem");
  for (const f of ["purpose","question","offer","unit"]) expect(get(f)).toHaveValue("");
  expect(root()).not.toHaveTextContent(/91347|₹/u);
  expect(screen.queryByTestId("download-business-pack-pdf")).toBeNull();
  expect(root().querySelector("a,[download],audio")).toBeNull();
  click("review"); expect(get("issue")).toBeVisible(); absent("readback");
  set("purpose",p); click("review"); absent("readback");
  set("question",q); click("review");
  expect(get("read-purpose").textContent).toBe(p); expect(get("read-question").textContent).toBe(q);
  absent("read-offer"); absent("read-unit");
  click("edit"); set("offer",o); set("unit",u); click("review");
  expect(get("read-offer").textContent).toBe(o); expect(get("read-unit").textContent).toBe(u);
  click("clear"); absent("readback"); expect(get("purpose")).toHaveValue("");
  expect(storage).not.toHaveBeenCalled();
  expect(fx.directory).toHaveBeenCalledTimes(1); expect(fx.history.mock.calls).toEqual([["token-a"]]);
});
test("same-batch old review, masked/revealed, different owner and tab do not revive a note", async () => {
  const update=await app(owner()); set("purpose","old owner only"); set("question","Which material?");
  const review=retained(get("review")); const change=retained(get("question"),"onChange");
  act(() => { change({currentTarget:{value:"Which shape?"}}); review(); }); absent("readback");
  click("review"); expect(get("read-question")).toHaveTextContent("Which shape?");
  const oldEdit=retained(get("edit")); await update(owner({hideAmounts:true})); act(oldEdit);
  expect(get("closed")).toBeVisible(); expect(root().textContent).not.toContain("Which shape?");
  await update(owner()); expect(get("question")).toHaveValue(""); act(oldEdit); absent("readback");
  set("purpose","temporary"); set("question","old account"); const beforeOwner=retained(get("review"));
  await update(owner({generation:2,founderId:"owner-b",authToken:"token-b"})); act(beforeOwner);
  expect(get("purpose")).toHaveValue(""); absent("readback");
  set("purpose","another"); set("question","current"); const beforeTab=retained(get("review"));
  const leave=retained(screen.getByTestId("f05-tab-schemes"));
  act(()=>{leave();beforeTab();}); expect(screen.queryByTestId("business-pack-card")).toBeNull();
  expect(screen.getByTestId("f05-scheme-not-checked")).toBeVisible();
  fireEvent.click(screen.getByTestId("f05-tab-connect")); await act(async()=>{});
  expect(get("question")).toHaveValue(""); absent("readback");
});
test("guest can write a paper note while unrelated directory is still loading; late result never supplies note fields", async () => {
  let finish!: (x: unknown[])=>void;
  fx.directory.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  await app(owner({phase:"guest",founderId:null,authToken:null,founderName:""}));
  set("purpose","Find the right material"); set("question","Which paper size fits?");
  set("unit","A4"); click("review");
  await act(async()=>finish([{id:"r1",is_active:true,name:"Private Directory Label",district:"Sample",state:"Elsewhere"}]));
  expect(get("read-unit").textContent).toBe("A4"); absent("read-offer");
  expect(root()).not.toHaveTextContent("Private Directory Label"); expect(fx.history).not.toHaveBeenCalled();
});
