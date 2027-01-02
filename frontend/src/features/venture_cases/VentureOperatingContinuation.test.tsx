import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import VentureOperatingContinuation, { workspaceNext } from "./VentureOperatingContinuation";
import type { VentureCaseResponse } from "../../api/client";
const { getVentureOrderWorkspace, getVentureLinkedOrderDetail, linkExistingVentureOrder, getMe, updateVentureCase }=vi.hoisted(()=>({getVentureOrderWorkspace:vi.fn(),getVentureLinkedOrderDetail:vi.fn(),linkExistingVentureOrder:vi.fn(),getMe:vi.fn(),updateVentureCase:vi.fn()}));
vi.mock("../../api/client",()=>({COOKIE_SESSION_SENTINEL:"cookie",apiClient:{getVentureOrderWorkspace,getVentureLinkedOrderDetail,linkExistingVentureOrder,getMe,updateVentureCase}}));
const id="11111111-1111-4111-8111-111111111111", oid="22222222-2222-4222-8222-222222222222", OWNER="33333333-3333-4333-8333-333333333333";
const venture={id,venture_id:id,case_revision:1,status:"active",label:"Test case",entry_mode:"challenge_idea",business_category:"custom",
  work_place:"Test work",sell_place:"Test sell",channel:"Test pickup",authored_text:"Test lunch"} as VentureCaseResponse;
const order={order_id:oid,customer_label:"Test Customer A",scheduled_for:"2027-01-02",order_status:"confirmed",order_version:3,linked_case_revision:null};
const workspace={venture_id:id,case_revision:1,linked_orders:[],available_orders:[order],limited:false};
const linked={...workspace,available_orders:[],linked_orders:[{...order,linked_case_revision:1}]};
function mount(allowLink=true,currentVisit=()=>true,onOpenOperating=vi.fn(),onUpdated=vi.fn()){
  return render(<VentureOperatingContinuation locale="en" token="cookie" ownerId={OWNER} venture={venture} allowLink={allowLink} currentVisit={currentVisit} onOpenOperating={onOpenOperating} onUpdated={onUpdated}/>)
}
describe("saved plan operating continuation",()=>{
  beforeEach(()=>{
    document.cookie="sahayak_csrf=owned;path=/";
    getMe.mockReset().mockResolvedValue({id:OWNER,practice_mode_enabled:false});
    getVentureOrderWorkspace.mockReset().mockResolvedValue(workspace);getVentureLinkedOrderDetail.mockReset();linkExistingVentureOrder.mockReset();updateVentureCase.mockReset();
  });
  afterEach(()=>{cleanup();document.cookie="sahayak_csrf=;Max-Age=0;path=/";vi.clearAllMocks();});
  it("opens each account-wide operating task without writes and holds links in hosted profile",()=>{
    const open=vi.fn();mount(false,()=>true,open);
    expect(screen.queryByTestId("venture-order-links-open")).toBeNull();
    expect(screen.queryByTestId("venture-workspace-edit")).toBeNull();
    fireEvent.click(screen.getByTestId("venture-operating-open"));
    for(const t of ["stock","cash","profit","schemes"])fireEvent.click(screen.getByTestId("venture-workspace-task-"+t));
    expect(open.mock.calls.map(c=>c[0])).toEqual(["orders","stock","cash","profit","schemes"]);
    expect(getVentureOrderWorkspace).not.toHaveBeenCalled();expect(getVentureLinkedOrderDetail).not.toHaveBeenCalled();expect(linkExistingVentureOrder).not.toHaveBeenCalled();
  });
  it("requires exact explicit confirmation, opens the actual verified linked order, and reloads its receipt",async()=>{
    const navigate=vi.fn();mount(true,()=>true,navigate);
    fireEvent.click(screen.getByTestId("venture-order-links-open"));
    await screen.findByTestId("venture-order-link-select");
    fireEvent.change(screen.getByTestId("venture-order-link-select"),{target:{value:oid}});
    fireEvent.click(screen.getByTestId("venture-order-link-review-button"));
    expect(screen.getByTestId("venture-order-link-submit")).toBeDisabled();
    expect(linkExistingVentureOrder).not.toHaveBeenCalled();
    linkExistingVentureOrder.mockResolvedValue({venture_id:id,order_id:oid,linked_case_revision:1,already_linked:false});
    getVentureOrderWorkspace.mockResolvedValue(linked);
    fireEvent.click(screen.getByTestId("venture-order-link-confirm"));
    fireEvent.click(screen.getByTestId("venture-order-link-submit"));
    await waitFor(()=>expect(screen.getByTestId("venture-order-link-status")).toHaveTextContent("Order link recorded."));
    expect(linkExistingVentureOrder).toHaveBeenCalledTimes(1);
    expect(linkExistingVentureOrder.mock.calls[0].slice(0,3)).toEqual([id,{order_id:oid,expected_case_revision:1,expected_order_version:3,founder_confirmed:true},"cookie"]);
    fireEvent.click(await screen.findByTestId("venture-linked-order-"+oid));
    expect(navigate).toHaveBeenCalledWith("orders",{orderId:oid,label:"Test Customer A · 2027-01-02"});
    fireEvent.click(screen.getByRole("button",{name:"Refresh recorded orders"}));await screen.findByTestId("venture-linked-order-"+oid);
    expect(linkExistingVentureOrder).toHaveBeenCalledTimes(1);
  });
  it("explicitly confirms a current-view plan detail update, and never creates another business",async()=>{
    const changed=vi.fn();mount(true,()=>true,vi.fn(),changed);
    fireEvent.click(screen.getByTestId("venture-workspace-edit"));
    fireEvent.change(screen.getByTestId("venture-workspace-edit-field"),{target:{value:"sell_place"}});
    fireEvent.change(screen.getByTestId("venture-workspace-edit-value"),{target:{value:"Test new selling area"}});
    fireEvent.click(screen.getByTestId("venture-workspace-edit-review"));
    expect(screen.getByTestId("venture-workspace-edit-submit")).toBeDisabled();expect(updateVentureCase).not.toHaveBeenCalled();
    updateVentureCase.mockResolvedValue({...venture,sell_place:"Test new selling area",case_revision:2});
    fireEvent.click(screen.getByTestId("venture-workspace-edit-confirm"));fireEvent.click(screen.getByTestId("venture-workspace-edit-submit"));
    await waitFor(()=>expect(changed).toHaveBeenCalledWith({...venture,sell_place:"Test new selling area",case_revision:2}));
    expect(updateVentureCase.mock.calls[0].slice(0,3)).toEqual([id,{expected_case_revision:1,sell_place:"Test new selling area"},"cookie"]);
    expect(linkExistingVentureOrder).not.toHaveBeenCalled();
  });
  it("rejects wrong owner-case response and sends no write",async()=>{
    getVentureOrderWorkspace.mockResolvedValue({...workspace,venture_id:oid});
    mount();fireEvent.click(screen.getByTestId("venture-order-links-open"));
    await screen.findByTestId("venture-order-link-status");
    expect(screen.queryByTestId("venture-order-link-select")).toBeNull();
    expect(linkExistingVentureOrder).not.toHaveBeenCalled();
  });
  it("ignores late response after retirement without dispatch",async()=>{
    let complete:(v:typeof workspace)=>void=()=>{};
    getVentureOrderWorkspace.mockReturnValue(new Promise(resolve=>{complete=resolve}));
    const ui=mount();fireEvent.click(screen.getByTestId("venture-order-links-open"));
    await waitFor(()=>expect(getVentureOrderWorkspace).toHaveBeenCalledOnce());
    ui.unmount();complete(workspace);expect(linkExistingVentureOrder).not.toHaveBeenCalled();
  });
  it("holds a cookie must-match owner before any link or private record read",async()=>{
    getMe.mockResolvedValue({id:oid,practice_mode_enabled:false});
    mount();fireEvent.click(screen.getByTestId("venture-order-links-open"));
    await screen.findByTestId("venture-order-link-status");
    expect(getVentureOrderWorkspace).not.toHaveBeenCalled();expect(linkExistingVentureOrder).not.toHaveBeenCalled();
  });
  const beforeHandover={order_id:oid,order_total_paise:30000,recognized_sales_paise:0,advance_liability_paise:5000,
    physical_cash_received_paise:5000,digital_received_paise:0,outstanding_credit_paise:0,net_returns_paise:0,
    handover_completed:false,event_count:1,conservation_balanced:true};
  const detail={venture_id:id,case_revision:1,order:linked.linked_orders[0],ledger_basis:"event_ledger",
    projection:beforeHandover,material_lines:[{line_index:0,item:"Lunch box",unit:"pack",quantity:"2"}]};
  async function openDetail(raw:unknown,navigate=vi.fn()){
    getVentureOrderWorkspace.mockResolvedValue(linked);getVentureLinkedOrderDetail.mockResolvedValue(raw);
    mount(true,()=>true,navigate);fireEvent.click(screen.getByTestId("venture-order-links-open"));
    const button=await screen.findByTestId("venture-linked-order-check-"+oid);
    expect(getVentureLinkedOrderDetail).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(()=>expect(getVentureLinkedOrderDetail).toHaveBeenCalledTimes(1));
    return navigate;
  }
  it("shows actual received advance, not credit before handover, and opens the exact recorded material line",async()=>{
    const navigate=await openDetail(detail);expect(await screen.findByTestId("venture-order-received")).toHaveTextContent("₹50.00");
    expect(screen.getByTestId("venture-next-recorded-order")).toHaveTextContent("An advance is recorded for this order.");
    expect(screen.getByTestId("venture-current-next-check")).not.toHaveTextContent("Ask a possible buyer");
    expect(screen.getByTestId("venture-next-material-line-0")).toHaveTextContent("Lunch box · 2 pack");
    fireEvent.click(screen.getByTestId("venture-next-open-selected-order"));
    expect(navigate).toHaveBeenCalledWith("orders",{orderId:oid,label:"Test Customer A · 2027-01-02"});
    expect(screen.getByTestId("venture-order-owed-unestablished")).toBeVisible();
    expect(screen.queryByTestId("venture-order-owed")).toBeNull();
    expect(getVentureLinkedOrderDetail.mock.calls[0].slice(0,3)).toEqual([id,oid,"cookie"]);
    fireEvent.click(screen.getByTestId("venture-order-material-line-0"));
    expect(navigate).toHaveBeenCalledWith("stock",{orderId:oid,label:"Test Customer A · 2027-01-02",materialLine:{
      id:oid,version:3,index:0,day:"2027-01-02",item:"Lunch box",unit:"pack",quantity:"2"}});
    expect(linkExistingVentureOrder).not.toHaveBeenCalled();expect(updateVentureCase).not.toHaveBeenCalled();
  });
  it("after canonical handover shows exact net received and confirmed credit owed, no prep shortcut",async()=>{
    await openDetail({...detail,material_lines:[],projection:{...beforeHandover,recognized_sales_paise:30000,
      advance_liability_paise:0,physical_cash_received_paise:10000,digital_received_paise:5000,
      outstanding_credit_paise:15000,handover_completed:true,event_count:2}});
    expect(await screen.findByTestId("venture-order-received")).toHaveTextContent("₹150.00");
    expect(screen.getByTestId("venture-order-owed")).toHaveTextContent("₹150.00");
    expect(screen.getByTestId("venture-next-recorded-order")).toHaveTextContent("Check the recorded amount still owed");
    expect(screen.queryByTestId("venture-next-material-line-0")).toBeNull();
    expect(screen.queryByTestId("venture-order-material-line-0")).toBeNull();
  });
  it("holds legacy overlapping money rather than displaying invented zero balances",async()=>{
    await openDetail({...detail,ledger_basis:"legacy_payment_fields_held",projection:null,material_lines:[]});
    expect(await screen.findByTestId("venture-order-ledger-held")).toHaveTextContent("Older payment fields");
    expect(screen.queryByTestId("venture-order-received")).toBeNull();
    expect(screen.getByTestId("venture-next-recorded-order")).toHaveTextContent("The payment record needs checking first.");
    expect(screen.queryByTestId("venture-order-material-line-0")).toBeNull();
  });
  it.each([
    {...detail,case_revision:2},
    {...detail,order:{...detail.order,order_version:4}},
    {...detail,projection:{...beforeHandover,conservation_balanced:false}},
    {...detail,projection:{...beforeHandover,physical_cash_received_paise:999}},
  ])("holds wrong case/order versions or an invalid projection",async raw=>{
    await openDetail(raw);
    expect(await screen.findByTestId("venture-order-detail-held")).toBeVisible();
    expect(screen.queryByTestId("venture-order-received")).toBeNull();
    expect(screen.queryByTestId("venture-order-material-line-0")).toBeNull();
  });
  it("requires an exact linked order before replacing setup guidance; refresh retires its next action",async()=>{
    getVentureOrderWorkspace.mockResolvedValue(linked);getVentureLinkedOrderDetail.mockResolvedValue(detail);
    mount();expect(screen.getByTestId("venture-current-next-check")).toHaveTextContent("First open the linked orders");
    expect(getVentureOrderWorkspace).not.toHaveBeenCalled();expect(getVentureLinkedOrderDetail).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("venture-order-links-open"));fireEvent.click(await screen.findByTestId("venture-linked-order-check-"+oid));
    expect(await screen.findByTestId("venture-next-recorded-order")).toHaveTextContent("An advance is recorded");
    fireEvent.click(screen.getByRole("button",{name:"Refresh recorded orders"}));await screen.findByTestId("venture-linked-order-check-"+oid);
    expect(screen.getByTestId("venture-current-next-check")).toHaveTextContent("Choose an order below");
    expect(screen.queryByTestId("venture-next-recorded-order")).toBeNull();expect(linkExistingVentureOrder).not.toHaveBeenCalled();
  });
  it("after full settlement gives order history guidance and no material shortcut",async()=>{
    await openDetail({...detail,material_lines:[],projection:{...beforeHandover,recognized_sales_paise:30000,
      advance_liability_paise:0,physical_cash_received_paise:30000,digital_received_paise:0,
      outstanding_credit_paise:0,handover_completed:true,event_count:3}});
    expect(await screen.findByTestId("venture-next-recorded-order")).toHaveTextContent("No recorded money is still owed for this order.");
    expect(screen.queryByTestId("venture-next-material-line-0")).toBeNull();expect(updateVentureCase).not.toHaveBeenCalled();
  });
  it("updates next check from the same persisted plan fields",()=>{
    expect(workspaceNext({...venture,work_place:null})).toBe("work");
    expect(workspaceNext({...venture,sell_place:null})).toBe("sell");
    expect(workspaceNext({...venture,channel:null})).toBe("channel");
    expect(workspaceNext(venture)).toBe("buyer");
    expect(workspaceNext({...venture,entry_mode:"existing_operator"})).toBe("running");
  });
});
