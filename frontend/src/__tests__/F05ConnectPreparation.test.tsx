import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, directory: vi.fn(), history: vi.fn(), unexpected: vi.fn(),
  fetch: vi.fn(), storage: vi.fn(), clipboard: vi.fn(), consent: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Synthetic session required"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fx.unexpected(key);
    throw Error("No authorization for a service call in this fixture");
  }]));
  return { ...original, apiClient: {
    ...blocked, listConsents: async () => ({ consents: [] }), listSupportResources: fx.directory, listReferrals: fx.history,
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { fx.storage(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: fx.storage };
});

const noop = () => {};
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-connect-token", founderId: "synthetic-connect-owner",
    founderName: "PROFILE_NAME_CANARY", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: noop, setTheme: noop, setSilentMode: noop, toggleSilentMode: noop, setSlowVoice: noop,
    toggleSlowVoice: noop, setPracticeMode: noop, togglePracticeMode: noop, setHideAmounts: noop, toggleHideAmounts: noop,
    lockNow: noop, unlockSession: noop, setSessionFromAuth: noop, setSessionFromQaReset: noop,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => { fx.consent(); },
    logoutAndPurge: async () => {}, setHasPin: noop, setInactivityTimeoutSec: noop, setSliceFlags: noop, ...overrides,
  };
}
function row(id: string, name: string, district: string, state = "Synthetic state", is_active = true) {
  return { id, name, district, state, is_active, category: "dic", verified_by: "VERIFIER_CANARY",
    verified_at: "2034-04-14", address_or_portal: "https://example.test/ADDRESS_CANARY", contact_channel: "CONTACT_CANARY" };
}
const town = row("town", "Fictional Help Desk", "Sample Town");
const other = row("other", "Fictional Document Desk", "Other Town");
const referral = (status: string) => ({
  id: "synthetic-old-referral", status, resource: row("prior", "PRIOR_CHOICE_CANARY", "Prior location"),
  fallback_surfaced: true, fallback_resource: row("fallback", "FALLBACK_CANARY", "Cross district"),
  questions_en: ["SUGGESTED_TEXT_CANARY"], outcome_notes: "OUTCOME_CANARY", summary_payload: { business_limit_inr: 667930, business_category: "category-canary" },
});
const get = (key: string) => screen.getByTestId("f05-connect-" + key);
const absent = (key: string) => expect(screen.queryByTestId("f05-connect-" + key)).not.toBeInTheDocument();
const click = (key: string) => fireEvent.click(get(key));
const change = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const card = () => screen.getByTestId("connect-referral-card");
function handler(element: HTMLElement, name: "onClick" | "onChange"): (event?: unknown) => void {
  const key = Object.keys(element).find(name => name.startsWith("__reactProps$"));
  if (!key) throw Error("Unable to capture current React props");
  return (element as unknown as Record<string, Record<string, (e?: unknown) => void>>)[key][name];
}
async function app(s: SessionContextValue = session(), route = "/#/connect") {
  fx.session = s;
  history.replaceState(null, "", route);
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  await screen.findByTestId("f05-flow");
  return (next: SessionContextValue) => act(async () => {
    fx.session = next;
    ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
  });
}
let clipboardBefore: PropertyDescriptor | undefined;
beforeEach(() => {
  vi.clearAllMocks();
  fx.directory.mockReset().mockResolvedValue([town, other, row("inactive", "INACTIVE_CANARY", "Other", "State", false)]);
  fx.history.mockReset().mockResolvedValue([referral("shared")]);
  vi.stubGlobal("fetch", fx.fetch);
  clipboardBefore = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: fx.clipboard } });
});
afterEach(() => {
  try {
    expect(fx.fetch).not.toHaveBeenCalled();
    expect(fx.unexpected).not.toHaveBeenCalled();
    expect(fx.storage).not.toHaveBeenCalled();
    expect(fx.clipboard).not.toHaveBeenCalled();
    expect(fx.consent).not.toHaveBeenCalled();
  } finally {
    cleanup();
    if (clipboardBefore) Object.defineProperty(navigator, "clipboard", clipboardBefore);
    else Reflect.deleteProperty(navigator, "clipboard");
    history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    fx.session = null;
  }
});

test.each([
  ["en", "Which papers should I keep ready?", /as listed/u, /Previous referral status, as recorded/u],
  ["te", "Nenu ఏ పత్రాలు తీసుకురావాలి?", /జాబితాలో/u, /నమోదైన స్థితి/u],
  ["hi", "Main कौन से कागज़ लाऊँ?", /सूची में/u, /दर्ज स्थिति/u],
] as const)("actual %s Connect starts without a destination and reviews only the authored private question", async (language, question, asListed, historical) => {
  await app(session({ language, effectiveLanguage: language }));
  await screen.findByTestId("f05-connect-history");
  expect(get("choice")).toHaveValue("");
  absent("listed");
  absent("question");
  expect(get("history")).toHaveTextContent(historical);
  expect(card()).not.toHaveTextContent(/CANARY|667930|Cross district/u);
  for (const old of ["advance-referral-btn", "mark-referral-unresolved-btn", "connect-consent-switch", "a12-fallback-contact-card"]) {
    expect(screen.queryByTestId(old)).not.toBeInTheDocument();
  }
  expect(screen.getByTestId("business-pack-card")).toBeVisible();
  change("choice", "other");
  expect(get("listed")).toHaveTextContent("Fictional Document Desk");
  expect(get("listed")).toHaveTextContent("Other Town");
  expect(get("listed")).toHaveTextContent(asListed);
  expect(get("listed").querySelector("a")).toBeNull();
  change("topic", "documents");
  expect(get("question")).toHaveValue("");
  change("question", question);
  absent("preview");
  click("review");
  expect(get("preview-question").textContent).toBe(question);
  expect(get("preview")).not.toHaveTextContent(/Fictional Help Desk|CANARY/u);
  expect(fx.history.mock.calls).toEqual([["synthetic-connect-token"]]);
  expect(fx.directory).toHaveBeenCalledTimes(1);
  change("choice", "town");
  absent("preview");
  expect(get("topic")).toHaveValue("");
  click("pause");
  expect(get("paused")).toBeVisible();
  absent("listed");
  absent("question");
  click("resume");
  expect(get("choice")).toHaveValue("");
});

test("unavailable guest directory still permits an explicit general question, not any fallback", async () => {
  fx.directory.mockRejectedValueOnce(Error("Synthetic directory unavailable"));
  await app(session({ phase: "guest", founderId: null, authToken: null }));
  await screen.findByText(/directory is unavailable/i);
  expect(fx.history).not.toHaveBeenCalled();
  expect(get("choice")).toHaveValue("");
  change("choice", "general");
  change("topic", "method");
  change("question", "Call 9999554433 or share ₹1200?");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "edit");
  absent("preview");
  change("question", "How can I check the right contact method?");
  click("review");
  expect(get("preview")).toHaveTextContent("No listing selected");
  expect(get("preview")).not.toHaveTextContent(/Fictional Help Desk|Other Town|number or website was verified/u);
  absent("listed");
});

test("same-batch edit, tab retirement and Hide cannot reuse previous private review", async () => {
  const updateSession = await app();
  await screen.findByTestId("f05-connect-history");
  change("choice", "other");
  change("topic", "documents");
  change("question", "Old question should not be reviewed");
  const oldReview = handler(get("review"), "onClick");
  const edit = handler(get("question"), "onChange");
  act(() => { edit({ currentTarget: { value: "Which papers should be ready?" } }); oldReview(); });
  absent("preview");
  const staleBeforeTab = handler(get("review"), "onClick");
  const close = handler(screen.getByTestId("f05-tab-schemes"), "onClick");
  act(() => { close(); staleBeforeTab(); });
  expect(screen.queryByTestId("connect-referral-card")).not.toBeInTheDocument();
  expect(screen.getByTestId("f05-scheme-not-checked")).toBeVisible();
  fireEvent.click(screen.getByTestId("f05-tab-connect"));
  await screen.findByTestId("f05-connect-history");
  expect(get("choice")).toHaveValue("");
  change("choice", "general");
  change("topic", "method");
  change("question", "This question is private");
  click("review");
  const oldPause = handler(get("pause"), "onClick");
  await updateSession(session({ hideAmounts: true }));
  act(() => oldPause());
  expect(get("masked")).toBeVisible();
  expect(card()).not.toHaveTextContent(/private$|Fictional Help Desk/u);
  for (const key of ["choice", "listed", "question", "preview", "history"]) absent(key);
  await updateSession(session());
  await screen.findByTestId("f05-connect-history");
  expect(get("choice")).toHaveValue("");
  absent("preview");
});

test("old owner's delayed resource and history cannot populate the new owner; Schemes does not load them", async () => {
  let finishDirectory!: (value: ReturnType<typeof row>[]) => void;
  let finishHistory!: (value: ReturnType<typeof referral>[]) => void;
  fx.directory.mockImplementationOnce(() => new Promise(resolve => { finishDirectory = resolve; }));
  fx.history.mockImplementationOnce(() => new Promise(resolve => { finishHistory = resolve; }));
  const updateSession = await app(session(), "/#/f05");
  expect(screen.getByTestId("f05-scheme-not-checked")).toBeVisible();
  expect(fx.directory).not.toHaveBeenCalled();
  expect(fx.history).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("f05-tab-connect"));
  expect(fx.history.mock.calls).toEqual([["synthetic-connect-token"]]);
  await updateSession(session({ generation: 2, authToken: "new-test-token", founderId: "new-test-owner" }));
  if (screen.getByTestId("f05-tab-connect").getAttribute("aria-selected") === "false") {
    fireEvent.click(screen.getByTestId("f05-tab-connect"));
  }
  await screen.findByTestId("f05-connect-history");
  await act(async () => {
    finishDirectory([row("ghost", "OLD_OWNER_DIRECTORY_CANARY", "Prior place")]);
    finishHistory([referral("visited")]);
  });
  expect(fx.history).toHaveBeenLastCalledWith("new-test-token");
  expect(get("choice")).toHaveValue("");
  expect(card()).not.toHaveTextContent(/OLD_OWNER_DIRECTORY_CANARY|Visited/u);
  expect(get("history")).toHaveTextContent(/Shared/u);
});


test("contact-shaped text in directory names and locations is withheld without guessing at the label", async () => {
  fx.directory.mockResolvedValueOnce([
    row("phone-name", "Fixture desk +00 000-777-1234", "North district"),
    row("domain-district", "Fictional Documents Desk", "North district desk.example.test"),
    row("phone-state", "Fictional Service Desk", "Do not partially reuse", "Synthetic ०० ११ २२ ३३"),
    row("safe-te", "Dr. B. R. సహాయ కేంద్రం", "పేరు జిల్లా", "ఊహా రాష్ట్రం"),
    row("safe-hi", "कौशल सहायता केंद्र", "कल्पित इलाका", "नमूना राज्य"),
    row("unknown-domain", "Fictional Desk", "Bare hostname office．example．invalid"),
    row("small-office", "Office 7", "Ward 5"),
    row("missing-place", "Fictional General Desk", "", ""),
  ]);
  await app();
  await screen.findByTestId("f05-connect-history");
  expect(get("choice")).not.toHaveTextContent(/Fixture desk|000-777-1234|desk\.example\.test|०० ११ २२ ३३/u);
  expect(Array.from((get("choice") as HTMLSelectElement).options).map(option => option.value)).not.toContain("phone-name");
  change("choice", "domain-district");
  expect(get("listed")).toHaveTextContent("Fictional Documents Desk");
  expect(get("listed")).toHaveTextContent("Location withheld");
  expect(get("listed")).not.toHaveTextContent(/North district|Synthetic state|desk\.example\.test/u);
  expect(get("listed").querySelector("a")).toBeNull();
  change("choice", "phone-state");
  expect(get("listed")).toHaveTextContent("Location withheld");
  expect(get("listed")).not.toHaveTextContent(/Do not partially reuse|०० ११ २२ ३३/u);
  change("choice", "safe-te");
  expect(get("listed")).toHaveTextContent("Dr. B. R. సహాయ కేంద్రం");
  expect(get("listed")).toHaveTextContent("పేరు జిల్లా, ఊహా రాష్ట్రం");
  change("choice", "safe-hi");
  expect(get("listed")).toHaveTextContent("कौशल सहायता केंद्र");
  expect(get("listed")).toHaveTextContent("कल्पित इलाका, नमूना राज्य");
  change("choice", "unknown-domain");
  expect(get("listed")).toHaveTextContent("Location withheld");
  expect(get("listed")).not.toHaveTextContent("example");
  change("choice", "small-office");
  expect(get("listed")).toHaveTextContent("Office 7");
  expect(get("listed")).toHaveTextContent("Ward 5");
  change("choice", "missing-place");
  expect(get("listed")).toHaveTextContent("Location not clear in the listing");
  expect(get("listed")).not.toHaveTextContent("Location withheld");
  change("choice", "general");
  change("topic", "method");
  change("question", "How can I confirm the right contact method?");
  click("review");
  expect(get("preview")).toHaveTextContent("No listing selected");
  expect(card()).not.toHaveTextContent(/desk\.example\.test|000-777-1234/u);
});
