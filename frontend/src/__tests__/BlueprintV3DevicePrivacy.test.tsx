import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient, type PinVerifyResponse } from "../api/client";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { PinLockGate } from "../components/PrivacyLock";
import { SyncStatus } from "../components/SyncStatus";
import { getTranslations, type Language } from "../i18n";
import { purgeAllSensitiveCaches } from "../offline/cachePurge";
import { getOfflineDb, listLocalDrafts, saveLocalDraft, type PendingOperationRecord } from "../offline/db";
import { setOfflineSyncOwner } from "../offline/syncWorker";
import { audioController } from "../voice/audioController";
import { EntryReceipt } from "../features/entries/EntryReceipt";

const t = getTranslations("en");
const owner = "privacy-fixture-owner";

function Boom(): never { throw new Error("Private fixture crash details"); }

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No real connection in tests")));
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await purgeAllSensitiveCaches();
  setOfflineSyncOwner(null);
});

describe("Blueprint v3 device and lock privacy", () => {
  it("clears device stores and runtime caches before allowing crash recovery, without issuing a server request", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.localStorage.setItem("sahayak_auth_token", "synthetic-secret");
    window.localStorage.setItem("sahayak_cofounder_state:" + owner, "synthetic-state");
    window.localStorage.setItem("sahayak_lang", "hi");
    window.sessionStorage.setItem("fixture-session", "private");
    await saveLocalDraft({ draft_id:"synthetic-entry", owner_id:owner, revision:1, flow:"entries",
      updated_at:"2026-01-01T00:00:00Z", payload:{draftId:"draft", kind:"expense", amountInr:"12.34"} });
    expect(await listLocalDrafts(owner)).toHaveLength(1);
    const names = new Set(["fixture-api-cache","fixture-runtime"]);
    const remove = vi.fn(async (name:string) => names.delete(name));
    vi.stubGlobal("caches", { keys:async()=>[...names], delete:remove });
    const stop = vi.spyOn(audioController, "stop");
    const onReset = vi.fn();
    render(<ErrorBoundary onReset={onReset}><Boom /></ErrorBoundary>);
    fireEvent.click(screen.getByTestId("error-boundary-reset-btn"));
    expect(window.localStorage.getItem("sahayak_auth_token")).toBeNull();
    expect(screen.getByTestId("error-boundary-reload-btn")).toBeDisabled();
    await waitFor(() => expect(onReset).toHaveBeenCalledOnce());
    expect(stop).toHaveBeenCalledWith(true);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(await listLocalDrafts(owner)).toEqual([]);
    expect(remove).toHaveBeenCalledTimes(2);
    expect(names.size).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("holds the crashed screen when cleanup is not confirmed instead of restarting with unclear local state", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.localStorage.setItem("sahayak_auth_token", "synthetic-secret");
    vi.stubGlobal("caches", { keys:async()=> { throw new Error("Fixture storage blocked"); } });
    const onReset = vi.fn();
    render(<ErrorBoundary onReset={onReset}><Boom /></ErrorBoundary>);
    fireEvent.click(screen.getByTestId("error-boundary-reset-btn"));
    await screen.findByText(t.founderHelp.clearDeviceFailed);
    expect(screen.getByTestId("error-boundary-reload-btn")).toBeDisabled();
    expect(screen.getByTestId("error-boundary-fallback")).toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["en","hi","te"] as const)("signed-in no-PIN block permits only clear/sign-out in %s", async (language) => {
    const onUnlock = vi.fn(), logout = vi.fn(async()=>{});
    const verify = vi.spyOn(apiClient, "verifyPin");
    const translations = getTranslations(language);
    render(<PinLockGate authToken="synthetic-token" t={translations} language={language}
      hasPin={false} onUnlock={onUnlock} onLogoutPurged={logout} />);
    expect(screen.queryByTestId("guest-unlock-btn")).toBeNull();
    expect(screen.queryByTestId("pin-unlock-submit")).toBeNull();
    expect(screen.getByText(translations.founderHelp.pinRequired)).toBeVisible();
    fireEvent.click(screen.getByTestId("privacy-logout-purge"));
    expect(logout).toHaveBeenCalledOnce();
    expect(onUnlock).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });

  it.each(["owner change","logout"] as const)("a successful delayed PIN reply cannot unlock after %s", async (change) => {
    const onUnlock = vi.fn(), logout = vi.fn(async()=>{});
    let reply!:(v:PinVerifyResponse)=>void;
    const verify = vi.spyOn(apiClient, "verifyPin").mockImplementation(
      ()=>new Promise(resolve=>{ reply=resolve; }));
    const props = {t, authToken:"synthetic-a", hasPin:true, onUnlock, onLogoutPurged:logout};
    const view = render(<PinLockGate {...props}/>);
    fireEvent.change(screen.getByTestId("pin-unlock-input"), {target:{value:"2754"}});
    fireEvent.click(screen.getByTestId("pin-unlock-submit"));
    expect(verify).toHaveBeenCalledOnce();
    const signal = verify.mock.calls[0]?.[2];
    if (change==="owner change") {
      view.rerender(<PinLockGate {...props} authToken="synthetic-b" hasPin={false}/>);
    } else {
      fireEvent.click(screen.getByTestId("privacy-logout-purge"));
    }
    expect(signal?.aborted).toBe(true);
    await act(async()=>{ reply({verified:true, remaining_attempts:3}); });
    expect(onUnlock).not.toHaveBeenCalled();
    expect(screen.getByTestId("privacy-lock-banner")).toBeInTheDocument();
  });

  it("regular (non-proof) queue records and last receipt all hide arbitrary item names and amounts", async () => {
    const db = await getOfflineDb();
    const states = ["pending","unknown","needs_review"] as const;
    for (const status of states) {
      const record: PendingOperationRecord = { operation_id:"ordinary-"+status, owner_id:owner,
        action_id:"fake", action_type:"expense", expected_record_version:1, preview_hash:"a".repeat(64),
        expires_at:null, status, payload:{amount_inr:"123.45",item:"PRIVATE_"+status},
        client_created_at:"2026-01-01T00:00:00Z", updated_at:"2026-01-01T00:00:00Z" };
      await db.put("pending_operations",record);
    }
    await db.put("receipts",{ operation_id:"ordinary-receipt", owner_id:owner,
      transaction_id:"synthetic-receipt", action_type:"sale", amount_inr:"987.65", item:"PRIVATE_latest",
      note:"", status:"committed", recorded_at:"2026-01-01T00:00:00Z" });
    const props = {t,language:"en" as Language,ownerId:owner,authToken:"synthetic-token", onReopenOperation:vi.fn()};
    const view=render(<SyncStatus {...props} hideAmounts={false}/>);
    await screen.findByText("PRIVATE_latest", {exact:false});
    const panel=screen.getByTestId("sync-status-panel");
    for (const status of states) expect(panel).toHaveTextContent("PRIVATE_"+status);
    view.rerender(<SyncStatus {...props} hideAmounts/>);
    expect(panel).not.toHaveTextContent(/PRIVATE_|123\.45|987\.65/);
    expect(panel).toHaveTextContent("••••");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("hidden receipt excludes the item, warning, full reference, and sends only masked audio text", async () => {
    const play=vi.spyOn(audioController,"playServerTts").mockResolvedValue({spoke:false,text:"",provider:"fixture"});
    render(<EntryReceipt t={t} language="en" silentMode={false} hideAmounts
      receipt={{operationId:"op",transactionId:"synthetic-txn",actionType:"expense",amountInr:"567.89",
      item:"PRIVATE item", note:"PRIVATE note", warningText:"PRIVATE ₹567.89",
      practiceMode:false,status:"committed",recordedAt:"2026-01-01T00:00:00Z"}} onNewEntry={()=>{}} />);
    const receipt=screen.getByTestId("entry-receipt");
    expect(receipt).not.toHaveTextContent(/PRIVATE|567\.89|synthetic-txn/);
    fireEvent.click(screen.getByRole("button",{name:`${t.repeatAudio}: ${t.entries.receiptTitle}`}));
    expect(play).toHaveBeenCalledWith(t.home.summaryVoiceMasked, expect.objectContaining({hideAmounts:true}));
    expect(fetch).not.toHaveBeenCalled();
  });
});
