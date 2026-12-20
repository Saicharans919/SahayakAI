import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient, type AuthTokenResponse } from "../api/client";
import { COFOUNDER_STORAGE_KEY } from "../app/coFounderStore";
import { LOCKED_STORAGE_KEY, SessionProvider, TOKEN_STORAGE_KEY, useSession } from "../app/SessionProvider";
import { SAHAYAK_LOGOUT_SIGNAL_KEY } from "../offline/cachePurge";
import { listLocalDrafts, saveLocalDraft } from "../offline/db";
import { audioController } from "../voice/audioController";

const token = (owner: string) => `synthetic-token-${owner}`;
function tokenPayload(owner: string): AuthTokenResponse {
  return { founder_id: owner, display_name: owner, access_token: token(owner) } as AuthTokenResponse;
}
function Probe({ name, owner }: { name: string; owner: string }) {
  const s = useSession();
  return <div>
    <div data-testid={`${name}-view`}>{s.phase}:{s.founderId ?? "nobody"}:{s.authToken ? "signed" : "unsigned"}:{s.practiceMode ? "practice" : "real"}</div>
    <button onClick={() => s.setSessionFromAuth(tokenPayload(owner))}>{name} login</button>
    <button onClick={() => s.setPracticeMode(!s.practiceMode)}>{name} practice</button>
    <button onClick={() => { void s.logoutAndPurge(); }}>{name} logout</button>
  </div>;
}
function event(key: string, value: string | null, oldValue?: string) {
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: value, oldValue }));
  });
}
function click(label: string) { fireEvent.click(screen.getByRole("button", { name: label })); }
const marker = (prefix: string, owner: string) => `${prefix}:${owner}`;

beforeEach(() => {
  vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("offline"));
  vi.spyOn(apiClient, "updatePreferences").mockRejectedValue(new Error("offline"));
  vi.spyOn(apiClient, "getMe").mockImplementation(async (t) => ({
    id: (t ?? "").replace("synthetic-token-", ""), display_name: "Synthetic",
    has_pin: true, inactivity_timeout_sec: 300, preferred_language: "en-IN",
    pin_failed_attempts: 0, practice_mode_enabled: false,
  }));
  vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
    business_category: "food", entry_mode: "start_new", offering_name: "Example",
    unit_label: "meal", daily_hours: "2", skills: [], equipment: [], status: "proposed",
    economic_archetype: "make_to_order", offer_card_type: "menu", requires_fssai: true, version: 1,
  });
  vi.spyOn(apiClient, "getCapitalFirewall").mockRejectedValue(new Error("offline"));
  vi.spyOn(apiClient, "listConsents").mockRejectedValue(new Error("offline"));
});
afterEach(() => vi.restoreAllMocks());

describe("owner-scoped device privacy events", () => {
  it("locks only the addressed owner; removing the marker cannot unlock either tab", async () => {
    render(<><SessionProvider initialLanguage="en"><Probe name="one" owner="founder-one" /></SessionProvider>
      <SessionProvider initialLanguage="en"><Probe name="two" owner="founder-two" /></SessionProvider></>);
    click("one login");
    click("two login");
    const audioStop = vi.spyOn(audioController, "stop");
    const lock = marker(LOCKED_STORAGE_KEY, "founder-one");
    event(lock, "synthetic-lock");
    expect(screen.getByTestId("one-view")).toHaveTextContent("locked:founder-one:signed");
    expect(screen.getByTestId("two-view")).toHaveTextContent("authenticated:founder-two:signed");
    expect(audioStop).toHaveBeenCalledWith(true);
    event(lock, null);
    expect(screen.getByTestId("one-view")).toHaveTextContent("locked:");
    click("two practice");
    event(marker(LOCKED_STORAGE_KEY, "founder-two"), "synthetic-lock");
    expect(screen.getByTestId("two-view")).toHaveTextContent("authenticated:founder-two:signed:practice");
    click("two practice");
    expect(screen.getByTestId("two-view")).toHaveTextContent("locked:founder-two:signed:real");
  });

  it("removes member records and masks the session before a blocked sign-out completes", async () => {
    const logout = vi.spyOn(apiClient, "logout").mockImplementation(() => new Promise(() => {}));
    for (const owner of ["logout-owner", "other-owner"]) {
      window.localStorage.setItem(marker(COFOUNDER_STORAGE_KEY, owner), "synthetic-data");
      await saveLocalDraft({ draft_id: owner, owner_id: owner, flow: "entries", revision: 1,
        payload: {item: "paper"}, updated_at: "2026-12-19T00:00:00.000Z" });
    }
    render(<SessionProvider initialLanguage="en"><Probe name="origin" owner="logout-owner" /></SessionProvider>);
    click("origin login");
    click("origin logout");
    expect(screen.getByTestId("origin-view")).toHaveTextContent("locked:nobody:unsigned");
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(marker(COFOUNDER_STORAGE_KEY, "logout-owner"))).toBeNull();
    expect(window.localStorage.getItem(marker(COFOUNDER_STORAGE_KEY, "other-owner"))).toBe("synthetic-data");
    expect(logout).toHaveBeenCalledOnce();
    await waitFor(async () => expect(await listLocalDrafts("logout-owner")).toEqual([]));
    expect(await listLocalDrafts("other-owner")).toHaveLength(1);
  });

  it("masks a same-owner sibling immediately after confirmed sign-out", () => {
    render(<SessionProvider initialLanguage="en"><Probe name="recipient" owner="addressed-owner" /></SessionProvider>);
    click("recipient login");
    event(marker(SAHAYAK_LOGOUT_SIGNAL_KEY, "unrelated-owner"), "synthetic-logout");
    expect(screen.getByTestId("recipient-view")).toHaveTextContent("authenticated:addressed-owner:signed");
    event(marker(SAHAYAK_LOGOUT_SIGNAL_KEY, "addressed-owner"), "synthetic-logout");
    expect(screen.getByTestId("recipient-view")).toHaveTextContent("locked:nobody:unsigned");
  });

  it("checks a new tab's verified owner before hydrating their locked private data", async () => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token("locked-owner"));
    window.localStorage.setItem(marker(LOCKED_STORAGE_KEY, "locked-owner"), "synthetic-lock");
    render(<SessionProvider initialLanguage="en"><Probe name="cold" owner="locked-owner" /></SessionProvider>);
    await waitFor(() => expect(screen.getByTestId("cold-view")).toHaveTextContent("locked:locked-owner:signed"));
    expect(apiClient.getBusinessProfile).not.toHaveBeenCalled();
  });
});
