import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ApiError } from "../api/client";
import type { CapitalFirewallViewState, SessionContextValue } from "../app/SessionProvider";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, preview: vi.fn(), save: vi.fn(), legacy: vi.fn(), cap: vi.fn(), other: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Synthetic owner required"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fx.other(key);
    throw Error("No service action is approved in this fixture");
  }]));
  return { ...original, apiClient: {
    ...blocked, previewBusinessProfile: fx.preview, saveReviewedBusinessProfile: fx.save,
    saveBusinessProfile: fx.legacy, saveCapitalFirewall: fx.cap,
    listConsents: async () => ({ consents: [] }), listPilotExperiments: async () => [],
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { fx.writes(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: fx.writes };
});

const noop = () => {};
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-profile-token", founderId: "synthetic-profile-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: FALLBACK_DOMAIN_PACKS, consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: noop, setTheme: noop, setSilentMode: noop, toggleSilentMode: noop, setSlowVoice: noop,
    toggleSlowVoice: noop, setPracticeMode: noop, togglePracticeMode: noop, setHideAmounts: noop, toggleHideAmounts: noop,
    lockNow: noop, unlockSession: noop, setSessionFromAuth: noop, setSessionFromQaReset: noop,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: noop, setInactivityTimeoutSec: noop, setSliceFlags: noop, ...overrides,
  };
}
const cap: CapitalFirewallViewState = {
  hydrated: true, totalSavingsInr: 7500, householdReserveInr: 7000, businessLimitInr: 500,
  spentSoFarInr: 0, remainingLimitInr: 500, exceedsBusinessLimit: false,
};
type PlannedReview = {
  business_category: "tailoring" | "food";
  entry_mode: "already_running" | "start_new";
  offering_name: string; unit_label: string; daily_hours: string;
  skills: string[]; equipment: string[];
};
// These values are synthetic. Treat a review key as opaque in the UI.
const expiresAt = Math.floor(Date.now() / 1000) + 300;
const key = "pr1." + expiresAt + "." + "a".repeat(64);
const nextKey = "pr1." + expiresAt + "." + "b".repeat(64);
const token = "synthetic-profile-token";
function preview(body: PlannedReview, review_key = key) {
  return { saved: false as const, reviewed: { ...body }, review_key, expires_at_epoch_s: expiresAt };
}
function confirmed(body: PlannedReview) {
  return {
    ...body, status: "confirmed" as const, version: 3, economic_archetype: "make_to_order",
    offer_card_type: "rate_card", requires_fssai: false,
  };
}
function request(offering_name: string, unit_label: string, chips = true): PlannedReview {
  return {
    business_category: "tailoring", entry_mode: "already_running", offering_name, unit_label,
    daily_hours: "2.50", skills: chips ? ["alterations", "blouse_stitching"] : [],
    equipment: chips ? ["steam_iron", "sewing_machine"] : [],
  };
}
const get = (key: string) => screen.getByTestId("f01-profile-" + key);
const absent = (key: string) => expect(screen.queryByTestId("f01-profile-" + key)).not.toBeInTheDocument();
const click = (key: string) => fireEvent.click(get(key));
const change = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const offer = "Buttons mariyu అంచు stitching";
const unit = "one పొట్లం";
function core(name = offer, label = unit, hours = "2.5") {
  change("stage", "already_running");
  change("category", "tailoring");
  change("offer", name);
  change("unit", label);
  change("hours", hours);
}
function handler(node: HTMLElement, name: "onChange" | "onClick"): (event?: unknown) => void {
  const prop = Object.keys(node).find(key => key.startsWith("__reactProps$"));
  if (!prop) throw Error("No current test render props");
  return (node as unknown as Record<string, Record<string, (event?: unknown) => void>>)[prop][name];
}
async function app(initial: SessionContextValue, myBusiness = false) {
  fx.session = initial;
  history.replaceState(null, "", myBusiness ? "/#/business" : "/#/f01");
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(<App initialLanguage={initial.effectiveLanguage} />); });
  if (myBusiness) {
    const manual = await screen.findByTestId("biz-manual-edit-plan");
    await act(async () => { fireEvent.click(manual); });
  }
  await screen.findByTestId("f01-flow");
  const update = (next: SessionContextValue) => {
    fx.session = next;
    ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
  };
  return Object.assign((next: SessionContextValue) => act(async () => { update(next); }), { update });
}

beforeEach(() => {
  vi.clearAllMocks();
  fx.preview.mockReset().mockImplementation(async (body: PlannedReview) => preview(body));
  fx.save.mockReset().mockImplementation(async (body: PlannedReview) => confirmed(body));
  // Tempting success if the client regresses to legacy; every case prohibits it.
  fx.legacy.mockReset().mockImplementation(async (body: PlannedReview) => confirmed(body));
  fx.cap.mockRejectedValue(Error("Profile never saves cap"));
  vi.stubGlobal("fetch", fx.fetch);
});
afterEach(() => {
  try {
    expect(fx.other).not.toHaveBeenCalled();
    expect(fx.fetch).not.toHaveBeenCalled();
    expect(fx.writes).not.toHaveBeenCalled();
    expect(fx.cap).not.toHaveBeenCalled();
    expect(fx.legacy).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    fx.session = null;
  }
});


function orderedChips() {
  // Both lists intentionally opposite to the order in the pack.
  click("skills-alterations"); click("skills-blouse_stitching");
  click("equipment-steam_iron"); click("equipment-sewing_machine");
}
async function review() {
  await act(async () => { click("review"); });
  return screen.findByTestId("f01-profile-save");
}
function noAuthority() { absent("readback"); absent("save"); absent("saved"); }
function held(status: 409 | 428) {
  return new ApiError("Synthetic review no longer current", status,
    status === 409 ? "BUSINESS_PROFILE_REVIEW_REQUIRED" : "BUSINESS_PROFILE_PREVIEW_REQUIRED");
}

describe("F01 checked profile through actual signed-in Plan", () => {
  test.each([
    ["en", "Canvas Tote as ordered", "one pair bag", "2.5"],
    ["te", "kapda పని, bag", "ఒక bundle", "౨.౫"],
    ["hi", "silai का काम", "एक parcel", "२.५"],
  ] as const)("actual %s: type locally, explicit one Preview, then checked Save of the same seven fields", async (language, offering, unitLabel, hours) => {
    await app(session({ language, effectiveLanguage: language }), language === "en");
    for (const field of ["stage", "category", "offer", "unit", "hours"]) expect(get(field)).toHaveValue("");
    click("review");
    noAuthority();
    expect(fx.preview).not.toHaveBeenCalled();
    core(offering, unitLabel, hours); orderedChips();
    expect(fx.preview).not.toHaveBeenCalled();
    expect(fx.save).not.toHaveBeenCalled();
    const initial = handler(get("review"), "onClick");
    await act(async () => { initial(); initial(); });
    const save = await screen.findByTestId("f01-profile-save");
    const body = request(offering, unitLabel);
    expect(fx.preview.mock.calls).toEqual([[body, token]]);
    expect(fx.save).not.toHaveBeenCalled();
    expect(get("reviewed-offer").textContent).toBe(offering);
    expect(get("reviewed-unit").textContent).toBe(unitLabel);
    expect(get("readback")).not.toHaveTextContent(key);
    absent("saved");
    const saveAction = handler(save, "onClick");
    await act(async () => { saveAction(); saveAction(); });
    expect(await screen.findByTestId("f01-profile-saved")).toBeVisible();
    expect(fx.save.mock.calls).toEqual([[body, token, key]]);
    expect(fx.preview).toHaveBeenCalledTimes(1);
  });

  test("unchanged guest paper never calls either new endpoint", async () => {
    await app(session({ phase: "guest", founderId: null, authToken: null }));
    absent("review-card");
    fireEvent.click(screen.getByTestId("confirm-onboarding-btn"));
    expect(screen.getByTestId("f01-practice-100-btn")).toBeVisible();
    expect(fx.preview).not.toHaveBeenCalled();
    expect(fx.save).not.toHaveBeenCalled();
  });

  test("owner explicit no time is distinct from blank, and retained Review after a queued edit sees neither draft on wire", async () => {
    await app(session());
    core(offer, unit, "0"); click("review");
    expect(get("clarify")).toHaveAttribute("data-reason", "noTime");
    noAuthority();
    expect(fx.preview).not.toHaveBeenCalled();
    change("hours", "2.5");
    const reviewAction = handler(get("review"), "onClick");
    const editAction = handler(get("unit"), "onChange");
    await act(async () => { editAction({ target: { value: "fresh bundle" }, currentTarget: { value: "fresh bundle" } }); reviewAction(); });
    expect(fx.preview).not.toHaveBeenCalled();
    await review();
    expect(fx.preview.mock.calls).toEqual([[request(offer, "fresh bundle", false), token]]);
  });

  const wrongEcho: [string, Partial<PlannedReview>][] = [
    ["category", { business_category: "food" }], ["stage", { entry_mode: "start_new" }],
    ["offer", { offering_name: "different offer" }], ["unit", { unit_label: "different unit" }],
    ["hours", { daily_hours: "2.51" }], ["ordered skills", { skills: ["blouse_stitching", "alterations"] }],
    ["ordered tools", { equipment: ["sewing_machine", "steam_iron"] }],
  ];
  test.each(wrongEcho)("wrong preview %s echo can never authorize checked Save", async (_field, bad) => {
    fx.preview.mockImplementationOnce(async (body: PlannedReview) => ({ ...preview(body), reviewed: { ...body, ...bad } }));
    await app(session());
    core(); orderedChips();
    await act(async () => { click("review"); });
    expect(fx.preview).toHaveBeenCalledTimes(1);
    noAuthority();
    expect(get("unit")).toHaveValue(unit);
    expect(fx.save).not.toHaveBeenCalled();
  });

  test.each([
    ["empty key", { review_key: "" }],
    ["missing key", { review_key: undefined }],
    ["already-saved projection", { saved: true }],
  ] as const)("%s gives no current review or Save", async (_label, bad) => {
    fx.preview.mockImplementationOnce(async (body: PlannedReview) => ({ ...preview(body), ...bad }));
    await app(session()); core();
    await act(async () => { click("review"); });
    expect(fx.preview).toHaveBeenCalledTimes(1);
    noAuthority();
    expect(fx.save).not.toHaveBeenCalled();
  });

  test("late old-owner preview after Hide and owner transition cannot revive its review key or authored text", async () => {
    let resolve!: (r: ReturnType<typeof preview>) => void;
    fx.preview.mockImplementationOnce(() => new Promise(yes => { resolve = yes; }));
    const update = await app(session());
    core(); click("review");
    await waitFor(() => expect(fx.preview).toHaveBeenCalledTimes(1));
    absent("save"); expect(fx.save).not.toHaveBeenCalled();
    await update(session({ hideAmounts: true }));
    expect(get("masked")).toBeVisible();
    await update(session({ generation: 2, founderId: "synthetic-next-owner", authToken: "synthetic-next-token" }));
    await act(async () => resolve(preview(request(offer, unit, false))));
    noAuthority();
    expect(get("unit")).toHaveValue("");
    expect(fx.preview.mock.calls).toEqual([[request(offer, unit, false), token]]);
    expect(fx.save).not.toHaveBeenCalled();
  });

  test.each(["edit", "pause", "hide", "owner"] as const)("retained checked Save is retired by same-turn %s before transport dispatch", async action => {
    const update = await app(session());
    core(); const save = handler(await review(), "onClick");
    if (action === "edit") {
      const edit = handler(get("edit"), "onClick");
      await act(async () => { edit(); save(); });
    }
    if (action === "pause") {
      const pause = handler(get("pause"), "onClick");
      await act(async () => { save(); pause(); });
      expect(get("paused")).toBeVisible();
    }
    if (action === "hide") {
      await act(async () => { save(); update.update(session({ hideAmounts: true })); });
      expect(get("masked")).toBeVisible();
    }
    if (action === "owner") {
      await act(async () => {
        save();
        update.update(session({ generation: 2, founderId: "synthetic-next-owner", authToken: "synthetic-next-token" }));
      });
      expect(get("unit")).toHaveValue("");
    }
    await act(async () => { save(); });
    expect(fx.preview).toHaveBeenCalledTimes(1);
    expect(fx.save).not.toHaveBeenCalled();
    noAuthority();
  });

  test.each([409, 428] as const)("checked write %s retires the existing lease: explicit fresh review required and no legacy retry", async status => {
    fx.save.mockRejectedValueOnce(held(status));
    const originalPreview = request(offer, unit, false);
    await app(session()); core();
    const retired = handler(await review(), "onClick");
    await act(async () => { retired(); });
    noAuthority();
    await act(async () => { retired(); });
    expect(fx.save.mock.calls).toEqual([[originalPreview, token, key]]);
    expect(fx.preview).toHaveBeenCalledTimes(1);
    fx.preview.mockImplementationOnce(async (body: PlannedReview) => preview(body, nextKey));
    const current = await review();
    expect(fx.preview.mock.calls).toEqual([[originalPreview, token], [originalPreview, token]]);
    await act(async () => { retired(); });
    expect(fx.save).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(current); });
    expect(await screen.findByTestId("f01-profile-saved")).toBeVisible();
    expect(fx.save.mock.calls).toEqual([[originalPreview, token, key], [originalPreview, token, nextKey]]);
  });

  test("a late successful acknowledgement for a retired owner does not promote the new owner", async () => {
    let resolve!: (r: ReturnType<typeof confirmed>) => void;
    fx.save.mockImplementationOnce(() => new Promise(yes => { resolve = yes; }));
    const update = await app(session()); core();
    fireEvent.click(await review());
    await waitFor(() => expect(fx.save).toHaveBeenCalledTimes(1));
    await update(session({ generation: 2, founderId: "synthetic-next-owner", authToken: "synthetic-next-token" }));
    await act(async () => resolve(confirmed(request(offer, unit, false))));
    expect(get("offer")).toHaveValue("");
    noAuthority();
    expect(fx.save.mock.calls).toEqual([[request(offer, unit, false), token, key]]);
  });

  test("a mismatched final confirmed acknowledgement never promotes client profile", async () => {
    fx.save.mockImplementationOnce(async (body: PlannedReview) => ({ ...confirmed(body), unit_label: "not the reviewed unit" }));
    await app(session()); core();
    const save = await review();
    await act(async () => { fireEvent.click(save); });
    noAuthority();
    expect(fx.save).toHaveBeenCalledTimes(1);
    expect(get("unit")).toHaveValue(unit);
  });
  test("expiry after valid readback requires another deliberate review", async () => {
    await app(session()); core();
    const old = handler(await review(), "onClick");
    const clock = vi.spyOn(Date, "now").mockReturnValue((expiresAt + 1) * 1000);
    try {
      await act(async () => { old(); });
      noAuthority();
      expect(get("unit")).toHaveValue(unit);
      expect(fx.save).not.toHaveBeenCalled();
      expect(fx.preview).toHaveBeenCalledTimes(1);
    } finally { clock.mockRestore(); }
  });

  test("editing while preview is pending retires it, and changing the spending basis also retires review", async () => {
    let resolve!: (result: ReturnType<typeof preview>) => void;
    fx.preview.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const update = await app(session({ capitalFirewall: cap })); core();
    click("review"); change("unit", "one edited bundle");
    await act(async () => resolve(preview(request(offer, unit, false))));
    noAuthority();
    expect(get("unit")).toHaveValue("one edited bundle");
    const save = handler(await review(), "onClick");
    await update(session({ capitalFirewall: { ...cap, businessLimitInr: 400, remainingLimitInr: 400 } }));
    await act(async () => { save(); });
    noAuthority();
    expect(fx.save).not.toHaveBeenCalled();
  });
});
