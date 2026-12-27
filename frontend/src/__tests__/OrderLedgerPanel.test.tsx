import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  apiClient,
  ApiError,
  type OrderLedgerEventReceipt,
  type OrderLedgerProjectionResponse,
} from "../api/client";
import OrderLedgerPanel from "../features/order_ledger/OrderLedgerPanel";

const RAW_ENUM_RE =
  /\b(handover_settlement|credit_return|credit_collection|collection_reversal|collection_replacement|advance_applied|credit_reduction|status_unknown|CREDIT_OVERCOLLECTION)\b/;

const ORDER_ID = "11111111-1111-4111-8111-111111111111";

function proj(
  overrides: Partial<OrderLedgerProjectionResponse>,
): OrderLedgerProjectionResponse {
  return {
    order_id: ORDER_ID,
    order_total_paise: 120000,
    recognized_sales_paise: 0,
    advance_liability_paise: 0,
    physical_cash_received_paise: 0,
    digital_received_paise: 0,
    outstanding_credit_paise: 0,
    net_returns_paise: 0,
    handover_completed: false,
    event_count: 0,
    conservation_balanced: true,
    ...overrides,
  };
}

function receipt(
  id: string,
  opId: string,
  type: OrderLedgerEventReceipt["event_type"],
  amountPaise: number,
  channel: OrderLedgerEventReceipt["payment_channel"],
  projection: OrderLedgerProjectionResponse,
  linkedEventId: string | null = null,
): OrderLedgerEventReceipt {
  return {
    event_id: id,
    order_id: ORDER_ID,
    operation_id: opId,
    event_type: type,
    amount_paise: amountPaise,
    payment_channel: channel,
    linked_event_id: linkedEventId,
    payload_digest: "abc123",
    deduplicated: false,
    created_at: "2026-12-27T00:00:00Z",
    projection,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("OrderLedgerPanel (Kurnool Kirana conservation oracle, OPS-04..08)", () => {
  it("completes the full ₹1,200 Kurnool oracle with overcollection rejection, linked reversal/replacement, reconciliation, and hideAmounts clearing", async () => {
    const p0 = proj({});
    const p1 = proj({ advance_liability_paise: 20000, physical_cash_received_paise: 20000, event_count: 1 });
    const p2 = proj({
      recognized_sales_paise: 120000,
      advance_liability_paise: 0,
      physical_cash_received_paise: 50000,
      digital_received_paise: 20000,
      outstanding_credit_paise: 50000,
      handover_completed: true,
      event_count: 2,
    });
    const p3 = proj({ ...p2, recognized_sales_paise: 95000, outstanding_credit_paise: 25000, net_returns_paise: 25000, event_count: 3 });
    const p4 = proj({ ...p3, physical_cash_received_paise: 70000, outstanding_credit_paise: 5000, event_count: 4 });
    const p5 = proj({ ...p4, physical_cash_received_paise: 50000, outstanding_credit_paise: 25000, event_count: 5 });
    const p6 = proj({ ...p5, physical_cash_received_paise: 65000, outstanding_credit_paise: 10000, event_count: 6, conservation_balanced: true });

    vi.spyOn(apiClient, "getOrderLedgerProjection").mockResolvedValue(p0);
    const recordSpy = vi
      .spyOn(apiClient, "recordOrderLedgerEvent")
      .mockResolvedValueOnce(receipt("ev-1", "op-1", "advance", 20000, "cash", p1))
      .mockResolvedValueOnce(receipt("ev-2", "op-2", "handover_settlement", 120000, "mixed", p2))
      .mockResolvedValueOnce(receipt("ev-3", "op-3", "credit_return", 25000, "credit_reduction", p3))
      .mockResolvedValueOnce(receipt("ev-4", "op-4", "credit_collection", 20000, "cash", p4))
      .mockRejectedValueOnce(new ApiError("Overcollection", 422, "CREDIT_OVERCOLLECTION"))
      .mockResolvedValueOnce(receipt("ev-5", "op-5", "collection_reversal", 20000, "cash", p5, "ev-4"))
      .mockResolvedValueOnce(receipt("ev-6", "op-6", "collection_replacement", 15000, "cash", p6, "ev-5"));

    const reconcileSpy = vi
      .spyOn(apiClient, "reconcileOrderLedger")
      .mockResolvedValueOnce({ operation_id: "op-4", reconciliation_status: "committed", receipt: receipt("ev-4", "op-4", "credit_collection", 20000, "cash", p4) })
      .mockResolvedValueOnce({ operation_id: "op-missing", reconciliation_status: "status_unknown", receipt: null });

    const { rerender } = render(
      <OrderLedgerPanel locale="en" token="tok-1" hideAmounts={false} initialOrderId={ORDER_ID} />,
    );
    await screen.findByTestId("order-ledger-projection");

    // 1. Advance ₹200 cash
    fireEvent.change(screen.getByTestId("order-ledger-amount"), { target: { value: "200" } });
    fireEvent.click(screen.getByTestId("order-ledger-review-btn"));
    expect(screen.getByTestId("order-ledger-review-box")).toBeVisible();
    fireEvent.click(screen.getByTestId("order-ledger-confirm-btn"));
    await waitFor(() => expect(screen.getByTestId("ledger-advance")).toHaveTextContent("₹200"));

    // 2. Handover split: ₹200 adv + ₹300 cash + ₹200 digital + ₹500 credit
    fireEvent.change(screen.getByTestId("order-ledger-event-type"), { target: { value: "handover_settlement" } });
    fireEvent.change(screen.getByTestId("ledger-alloc-advance"), { target: { value: "200" } });
    fireEvent.change(screen.getByTestId("ledger-alloc-cash"), { target: { value: "300" } });
    fireEvent.change(screen.getByTestId("ledger-alloc-digital"), { target: { value: "200" } });
    fireEvent.change(screen.getByTestId("ledger-alloc-credit"), { target: { value: "500" } });
    fireEvent.click(screen.getByTestId("order-ledger-review-btn"));
    fireEvent.click(screen.getByTestId("order-ledger-confirm-btn"));
    await waitFor(() => expect(screen.getByTestId("ledger-recognized-sales")).toHaveTextContent("₹1,200"));

    // 3. ₹250 return against credit
    fireEvent.change(screen.getByTestId("order-ledger-event-type"), { target: { value: "credit_return" } });
    fireEvent.change(screen.getByTestId("order-ledger-amount"), { target: { value: "250" } });
    fireEvent.click(screen.getByTestId("order-ledger-review-btn"));
    fireEvent.click(screen.getByTestId("order-ledger-confirm-btn"));
    await waitFor(() => expect(screen.getByTestId("ledger-credit")).toHaveTextContent("₹250"));

    // 4. ₹200 cash collection
    fireEvent.change(screen.getByTestId("order-ledger-event-type"), { target: { value: "credit_collection" } });
    fireEvent.change(screen.getByTestId("order-ledger-amount"), { target: { value: "200" } });
    fireEvent.click(screen.getByTestId("order-ledger-review-btn"));
    fireEvent.click(screen.getByTestId("order-ledger-confirm-btn"));
    await waitFor(() => expect(screen.getByTestId("ledger-credit")).toHaveTextContent("₹50"));

    // 5. ₹60 overcollection rejected server-side
    fireEvent.change(screen.getByTestId("order-ledger-amount"), { target: { value: "60" } });
    fireEvent.click(screen.getByTestId("order-ledger-review-btn"));
    fireEvent.click(screen.getByTestId("order-ledger-confirm-btn"));
    expect(await screen.findByTestId("order-ledger-error")).toBeVisible();
    expect(screen.getByTestId("order-ledger-error").textContent).not.toMatch(RAW_ENUM_RE);

    // 6. Linked reversal ₹200 (selecting recorded ev-4)
    fireEvent.change(screen.getByTestId("order-ledger-event-type"), { target: { value: "collection_reversal" } });
    fireEvent.change(screen.getByTestId("order-ledger-linked-event"), { target: { value: "ev-4" } });
    fireEvent.change(screen.getByTestId("order-ledger-amount"), { target: { value: "200" } });
    fireEvent.click(screen.getByTestId("order-ledger-review-btn"));
    fireEvent.click(screen.getByTestId("order-ledger-confirm-btn"));
    await waitFor(() => expect(screen.getByTestId("ledger-credit")).toHaveTextContent("₹250"));

    // 7. Linked replacement ₹150 -> final conservation: ₹650 cash + ₹200 digital + ₹100 credit = ₹950
    fireEvent.change(screen.getByTestId("order-ledger-event-type"), { target: { value: "collection_replacement" } });
    fireEvent.change(screen.getByTestId("order-ledger-linked-event"), { target: { value: "ev-5" } });
    fireEvent.change(screen.getByTestId("order-ledger-amount"), { target: { value: "150" } });
    fireEvent.click(screen.getByTestId("order-ledger-review-btn"));
    fireEvent.click(screen.getByTestId("order-ledger-confirm-btn"));
    await waitFor(() => expect(screen.getByTestId("ledger-cash")).toHaveTextContent("₹650"));
    expect(screen.getByTestId("ledger-digital")).toHaveTextContent("₹200");
    expect(screen.getByTestId("ledger-credit")).toHaveTextContent("₹100");
    expect(screen.getByTestId("ledger-recognized-sales")).toHaveTextContent("₹950");
    expect(screen.getByTestId("order-ledger-projection")).toHaveAttribute("data-balanced", "true");
    expect(recordSpy).toHaveBeenCalledTimes(7);

    // 8. Lost-reply reconciliation (committed then status_unknown)
    fireEvent.change(screen.getByTestId("order-ledger-reconcile-input"), { target: { value: "op-4" } });
    fireEvent.click(screen.getByTestId("order-ledger-reconcile-btn"));
    expect(await screen.findByTestId("order-ledger-reconcile-status")).toHaveTextContent("Confirmed as recorded");

    fireEvent.change(screen.getByTestId("order-ledger-reconcile-input"), { target: { value: "op-missing" } });
    fireEvent.click(screen.getByTestId("order-ledger-reconcile-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("order-ledger-reconcile-status")).toHaveTextContent("Status not confirmed yet"),
    );
    expect(reconcileSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("order-ledger-panel").textContent).not.toMatch(RAW_ENUM_RE);

    // 9. Hide amounts clears projection & review state immediately
    rerender(<OrderLedgerPanel locale="en" token="tok-1" hideAmounts={true} initialOrderId={ORDER_ID} />);
    expect(screen.getByTestId("order-ledger-panel-hidden")).toBeVisible();
    expect(screen.queryByTestId("order-ledger-projection")).not.toBeInTheDocument();
  });
});
