import { cleanup,fireEvent,render,screen,waitFor } from "@testing-library/react";
import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import VentureAddOrder from "./VentureAddOrder";
import type { VentureCaseResponse } from "../../api/client";

const api=vi.hoisted(()=>({getMe:vi.fn(),createLinkedVentureOrder:vi.fn(),getVentureOrderWorkspace:vi.fn(),getVentureLinkedOrderDetail:vi.fn()}));
vi.mock("../../api/client",()=>({COOKIE_SESSION_SENTINEL:"cookie",apiClient:api}));
const id="11111111-1111-4111-8111-111111111111",oid="22222222-2222-4222-8222-222222222222",owner="33333333-3333-4333-8333-333333333333";
const venture={id,venture_id:id,case_revision:1,status:"active",entry_mode:"challenge_idea",label:"Test lunch plan",business_category:"food",work_place:null,sell_place:null,channel:null} as VentureCaseResponse;
const choice={order_id:oid,customer_label:"Test office buyer",scheduled_for:"2027-01-02",order_status:"confirmed",order_version:1,linked_case_revision:1};
const workspace={venture_id:id,case_revision:1,linked_orders:[choice],available_orders:[],limited:false};
const order={id:oid,customer_label:"Test office buyer",items:[{name:"Lunch box",qty:2,unit:"pack"}],total_amount_inr:"300.00",advance_paid_inr:"0.00",amount_paid_inr:"0.00",udhaar_due_inr:"0.00",business_category:"food",unit_label:"pack",scheduled_for:"2027-01-02",record_version:1,status:"confirmed"};
const result={venture_id:id,linked_case_revision:1,order,already_linked:false};
const detail={venture_id:id,case_revision:1,order:choice,ledger_basis:"event_ledger",projection:{order_id:oid,order_total_paise:30000,recognized_sales_paise:0,advance_liability_paise:0,physical_cash_received_paise:0,digital_received_paise:0,outstanding_credit_paise:0,net_returns_paise:0,handover_completed:false,event_count:0,conservation_balanced:true},material_lines:[{line_index:0,item:"Lunch box",unit:"pack",quantity:"2"}]};
function mount(locale:"en"|"te"|"hi"="en",currentVisit=()=>true,verified=vi.fn()){
 return {verified,ui:render(<VentureAddOrder locale={locale} token="cookie" ownerId={owner} venture={venture} currentVisit={currentVisit} onClose={vi.fn()} onVerified={verified}/>)};
}
const q=(k:string)=>screen.getByTestId("venture-add-order-"+k);
function enter(qty="2",total="300"){
 for(const [k,v] of Object.entries({buyer:"Test office buyer",item:"Lunch box",quantity:qty,unit:"pack",total,day:"2027-01-02"}))fireEvent.change(q(k),{target:{value:v}});
}
describe("review and atomically create a saved-business order",()=>{
 beforeEach(()=>{
  document.cookie="sahayak_csrf=owned;path=/";
  for(const f of Object.values(api))f.mockReset();
  api.getMe.mockResolvedValue({id:owner,practice_mode_enabled:false});
  api.createLinkedVentureOrder.mockResolvedValue(result);api.getVentureOrderWorkspace.mockResolvedValue(workspace);api.getVentureLinkedOrderDetail.mockResolvedValue(detail);
 });
 afterEach(()=>{cleanup();document.cookie="sahayak_csrf=;Max-Age=0;path=/";});
 it("requires explicit review then confirmation, admits only actual matched order and link with exact zero-payment detail",async()=>{
  const {verified}=mount();enter();fireEvent.click(q("review"));expect(api.createLinkedVentureOrder).not.toHaveBeenCalled();
  expect(q("save")).toBeDisabled();expect(q("review-panel")).toHaveTextContent("₹300.00");
  fireEvent.click(q("confirm"));fireEvent.click(q("save"));await waitFor(()=>expect(verified).toHaveBeenCalledTimes(1));
  expect(api.createLinkedVentureOrder).toHaveBeenCalledTimes(1);
  const [vid,body]=api.createLinkedVentureOrder.mock.calls[0];expect(vid).toBe(id);expect(body).toMatchObject({expected_case_revision:1,founder_confirmed:true,customer_label:"Test office buyer",item:"Lunch box",quantity:2,unit:"pack",total_paise:30000,scheduled_for:"2027-01-02"});
  expect(verified.mock.calls[0].slice(0,2)).toEqual([workspace,choice]);expect(api.getVentureLinkedOrderDetail).toHaveBeenCalledWith(id,oid,"cookie",expect.any(AbortSignal));
 });
 it("retries only the frozen same operation after uncertain transport, never generates another body",async()=>{
  api.createLinkedVentureOrder.mockRejectedValueOnce(Error("lost response"));
  const {verified}=mount();enter();fireEvent.click(q("review"));fireEvent.click(q("confirm"));fireEvent.click(q("save"));
  await screen.findByTestId("venture-add-order-held");expect(screen.queryByTestId("venture-add-order-review")).toBeNull();
  fireEvent.click(q("retry"));await waitFor(()=>expect(verified).toHaveBeenCalledTimes(1));
  expect(api.createLinkedVentureOrder.mock.calls[0][1]).toEqual(api.createLinkedVentureOrder.mock.calls[1][1]);
 });
 it("holds wrong owner before dispatch",async()=>{
  api.getMe.mockResolvedValue({id:oid,practice_mode_enabled:false});const {verified}=mount();enter();fireEvent.click(q("review"));fireEvent.click(q("confirm"));fireEvent.click(q("save"));await screen.findByTestId("venture-add-order-held");
  expect(api.createLinkedVentureOrder).not.toHaveBeenCalled();expect(verified).not.toHaveBeenCalled();
 });
 it("does not admit malformed, mismatched or unlinked response",async()=>{
  api.getVentureOrderWorkspace.mockResolvedValue({...workspace,linked_orders:[]});
  const {verified}=mount();enter();fireEvent.click(q("review"));fireEvent.click(q("confirm"));fireEvent.click(q("save"));await screen.findByTestId("venture-add-order-held");
  expect(verified).not.toHaveBeenCalled();expect(api.getVentureLinkedOrderDetail).not.toHaveBeenCalled();
 });
 it("holds mixed native and ASCII digits before any review",()=>{
  mount("te");enter("౨","౩0౦");fireEvent.click(q("review"));expect(screen.getByRole("alert")).toBeVisible();expect(api.createLinkedVentureOrder).not.toHaveBeenCalled();
 });
 it("retires a stale visit before the pending owner check can dispatch",async()=>{
  let active=true,resolve:(x:unknown)=>void=()=>{};api.getMe.mockReturnValueOnce(new Promise(r=>{resolve=r}));
  const {verified}=mount("en",()=>active);enter();fireEvent.click(q("review"));fireEvent.click(q("confirm"));fireEvent.click(q("save"));await waitFor(()=>expect(api.getMe).toHaveBeenCalledTimes(1));
  active=false;resolve({id:owner,practice_mode_enabled:false});await new Promise(r=>setTimeout(r,20));expect(api.createLinkedVentureOrder).not.toHaveBeenCalled();expect(verified).not.toHaveBeenCalled();
 });
});
