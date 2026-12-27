import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, COOKIE_SESSION_SENTINEL, setCookieSessionModeForTest, setClientAudienceMode } from "../api/client";
import { checkedCreditSummary } from "../api/creditReadBasis";
import { PrivateReceiptCheck, debtCopy } from "../features/f04_operate/private-receipt-check";
import { formatPaise } from "../i18n/localNumbers";

const uuid1 = "11111111-1111-4111-8111-111111111111";
const uuid2 = "22222222-2222-4222-8222-222222222222";
const marker = "owner-linked-reversals-v1";
const headers = (changes: Record<string, string> = {}) => new Headers({
  "Content-Type": "application/json", "Cache-Control": "private, no-store", "X-Sahayak-Credit-Basis": marker, ...changes,
});
const row = (txn_id: string, settled_amount_inr: string, outstanding_inr: string) => ({
  txn_id, customer_label: "Same fictional name", original_amount_inr: "500.00", settled_amount_inr, outstanding_inr,
  created_at: "2032-02-29T05:30:00+00:00", whatsapp_reminder_text: "REMINDER_CANARY_DO_NOT_COPY",
  needs_review: false, over_settled_discrepancy_inr: "0.00",
});
const valid = () => ({ entries: [row(uuid1, "0.00", "500.00"), row(uuid2, "120.00", "380.00")],
  total_owed_to_me_inr: "880.00", open_accounts_count: 2 });
const response = (body: unknown, status = 200, h = headers()) => new Response(JSON.stringify(body), { status, headers: h });

beforeEach(() => { setCookieSessionModeForTest(true); setClientAudienceMode("adult"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); setClientAudienceMode(null); setCookieSessionModeForTest(null); });

describe("recovered owner credit read matches the current wire contract", () => {
  it("admits current 9-field rows, keeps same-name identities separate, removes legacy outreach", () => {
    const got = checkedCreditSummary(valid(), headers());
    expect(got.total_owed_to_me_inr).toBe("880.00");
    expect(got.entries?.map(e => [e.txn_id, e.outstanding_inr, e.whatsapp_reminder_text])).toEqual([
      [uuid1,"500.00",""], [uuid2,"380.00",""]]);
    expect(Object.isFrozen(got)).toBe(true);
    expect(Object.isFrozen(got.entries)).toBe(true);
    expect(got.entries?.every(Object.isFrozen)).toBe(true);
    expect(checkedCreditSummary({entries:[], total_owed_to_me_inr:"0.00",open_accounts_count:0}, headers()).entries).toEqual([]);
  });
  const badHeaders: Record<string, string>[] = [
    {"X-Sahayak-Credit-Basis":""}, {"X-Sahayak-Credit-Basis":"owner-linked-reversals-v0"},
    {"Cache-Control":"private"}, {"Cache-Control":"no-store"}, {"Cache-Control":"private,no-store,public"},
    {"Content-Type":"text/plain"},
  ];
  it.each(badHeaders)("rejects unknown or cacheable read headers %j", changed => expect(() => checkedCreditSummary(valid(), headers(changed))).toThrow());
  it.each([
    { needs_review:true }, { over_settled_discrepancy_inr:"30.00" }, { settled_amount_inr:"530.00", outstanding_inr:"0.00" },
    { settled_amount_inr:"121.00" }, { original_amount_inr:"0.00" }, { original_amount_inr:"500.001" },
    { original_amount_inr:500 }, { outstanding_inr:"-1.00" }, { txn_id:"not-a-uuid" },
    { created_at:"2031-02-29T00:00:00Z" }, { created_at:"2032-02-29T00:00:00" },
    { currency:"USD" }, { whatsapp_reminder_text:[] }, { customer_label:"" },
  ])("rejects malformed or disputed row %j", changed => {
    const body = valid(); Object.assign(body.entries[0], changed);
    expect(() => checkedCreditSummary(body, headers())).toThrow();
  });
  it("rejects duplicate IDs, wrong aggregate, wrong open count and old seven-field DTO", () => {
    const body = valid(); body.entries[1].txn_id = uuid1;
    expect(() => checkedCreditSummary(body, headers())).toThrow();
    expect(() => checkedCreditSummary({...valid(),total_owed_to_me_inr:"0.00"}, headers())).toThrow();
    expect(() => checkedCreditSummary({...valid(),open_accounts_count:0}, headers())).toThrow();
    const old = valid(); Reflect.deleteProperty(old.entries[0], "needs_review"); Reflect.deleteProperty(old.entries[0], "over_settled_discrepancy_inr");
    expect(() => checkedCreditSummary(old, headers())).toThrow();
  });
  it("uses the existing cookie-only GET, never a bearer token or mutation, and preserves exact 409", async () => {
    const fetch = vi.spyOn(globalThis,"fetch").mockResolvedValueOnce(response(valid())).mockResolvedValueOnce(response({
      error:{code:"UDHAAR_BALANCE_REVIEW_REQUIRED",message_en:"PRIVATE_DIAGNOSTIC"},
    },409, headers({"X-Sahayak-Credit-Basis":""})));
    expect((await apiClient.getUdhaarSummary(COOKIE_SESSION_SENTINEL)).entries?.length).toBe(2);
    await expect(apiClient.getUdhaarSummary(COOKIE_SESSION_SENTINEL)).rejects.toMatchObject({status:409,code:"UDHAAR_BALANCE_REVIEW_REQUIRED"});
    for (const [url, init] of fetch.mock.calls) {
      expect(String(url)).toMatch(/\/v1\/ops\/udhaar$/u);
      expect(init?.method ?? "GET").toBe("GET"); expect(init?.credentials).toBe("include");
      expect(init?.cache).toBe("no-store"); expect(init?.redirect).toBe("error");
      expect(new Headers(init?.headers).has("Authorization")).toBe(false);
      expect(init?.body).toBeUndefined();
    }
  });
  it.each(["en", "te", "hi"] as const)("mounts actual checked wire and retires old records on a 409 (%s)", async language => {
    const fetch = vi.spyOn(globalThis,"fetch").mockResolvedValueOnce(response(valid())).mockResolvedValueOnce(response({
      error:{code:"UDHAAR_BALANCE_REVIEW_REQUIRED",message_en:"PRIVATE_DIAGNOSTIC"},
    },409, headers({"X-Sahayak-Credit-Basis":""})));
    render(<PrivateReceiptCheck token={COOKIE_SESSION_SENTINEL} language={language} allowWrite/>);
    const select = await screen.findByTestId("f04-due-select") as HTMLSelectElement;
    expect([...select.options].map(o => o.value)).toEqual(["",uuid1,uuid2]);
    expect(screen.queryByTestId(`udhaar-copy-reminder-${uuid1}`)).toBeNull();
    fireEvent.change(select,{target:{value:uuid2}});
    expect(screen.getByTestId("f04-due-basis")).toHaveTextContent(formatPaise(38000,language));
    fireEvent.click(screen.getByTestId("f04-due-refresh"));
    await waitFor(() => expect(screen.getByTestId("f04-due-read-status")).toHaveTextContent(debtCopy.checkBalance[language]));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId("f04-due-select")).toBeNull();
    expect(screen.queryByTestId("udhaar-record-panel")).toBeNull();
    expect(screen.queryByTestId("udhaar-settle-panel")).toBeNull();
    expect(document.body).not.toHaveTextContent("PRIVATE_DIAGNOSTIC");
    expect(document.body).not.toHaveTextContent("REMINDER_CANARY_DO_NOT_COPY");
  });
});
