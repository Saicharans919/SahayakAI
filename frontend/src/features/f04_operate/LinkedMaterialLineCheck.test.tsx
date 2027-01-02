import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MaterialLineCheck } from "./MaterialLineCheck";
import type { OrderResponse } from "../../api/client";
import type { LinkedMaterialTarget } from "./material-line-review";
const {getVentureLinkedOrderDetail,reviewOrderMaterial}=vi.hoisted(()=>({getVentureLinkedOrderDetail:vi.fn(),reviewOrderMaterial:vi.fn()}));
vi.mock("../../api/client",()=>({COOKIE_SESSION_SENTINEL:"cookie",apiClient:{getVentureLinkedOrderDetail,reviewOrderMaterial}}));
const id="11111111-1111-4111-8111-111111111111",cid="22222222-2222-4222-8222-222222222222", stock="33333333-3333-4333-8333-333333333333";
const target:LinkedMaterialTarget={id,version:3,index:1,day:"2027-01-02",item:"Lunch box",quantity:"2",unit:"pack",ventureId:cid,caseRevision:4};
const order:OrderResponse={id,status:"confirmed",record_version:3,scheduled_for:target.day,customer_label:"Test buyer",total_amount_inr:"300.00",advance_paid_inr:"0.00",amount_paid_inr:"0.00",udhaar_due_inr:"0.00",business_category:"retail_vending",unit_label:"pack",items:[{name:"Other item",qty:1,unit:"pack"},{name:target.item,qty:2,unit:"pack"}]};
const projection={order_id:id,order_total_paise:30000,recognized_sales_paise:0,advance_liability_paise:0,physical_cash_received_paise:0,digital_received_paise:0,outstanding_credit_paise:0,net_returns_paise:0,handover_completed:false,event_count:0,conservation_balanced:true};
const response={venture_id:cid,case_revision:4,order:{order_id:id,order_status:"confirmed",order_version:3,scheduled_for:target.day,linked_case_revision:1},
 ledger_basis:"event_ledger",projection,material_lines:[{line_index:1,item:target.item,unit:target.unit,quantity:"2"}]};
const materials=[{id:stock,version:7,name:"Rice",unit:"kg",recorded:3000}];
function mount(rows=[order]){return render(<MaterialLineCheck token="cookie" language="en" orders={rows} materials={materials} initialLinkedMaterial={target} current={()=>true}/>)}
const put=(field:string,value:string)=>fireEvent.change(screen.getByTestId("material-order-"+field),{target:{value}});
async function fill(){
 await screen.findByTestId("material-linked-line-readback");
 put("stock",stock);put("output-basis","1");put("material-basis","2");
 expect(screen.getByTestId("material-order-review")).toBeDisabled();
 fireEvent.click(screen.getByTestId("material-order-attest"));
}
describe("exact linked order line -> existing material recipe review",()=>{
 beforeEach(()=>{document.cookie="sahayak_csrf=owner;path=/";getVentureLinkedOrderDetail.mockReset().mockResolvedValue(response);reviewOrderMaterial.mockReset();});
 afterEach(()=>{cleanup();document.cookie="sahayak_csrf=;Max-Age=0;path=/";vi.unstubAllEnvs();});
 it("uses recorded date, order version and line, no re-entry or write, explicit material and recipe check",async()=>{
   mount();
   expect(await screen.findByTestId("material-linked-line-readback")).toHaveTextContent("2027-01-02 · Lunch box · 2 pack");
   expect(screen.getByTestId("material-linked-recipe-guide")).toHaveTextContent("Choose one material you really use");
   expect(screen.queryByTestId("material-order-day")).toBeNull();expect(screen.queryByTestId("material-order-line")).toBeNull();
   expect(reviewOrderMaterial).not.toHaveBeenCalled();
   await fill();reviewOrderMaterial.mockResolvedValue({basis:"reviewed_material_v1",order_id:id,order_version:3,line_index:1,
     stock_id:stock,stock_version:7,work_day:target.day,output_item:target.item,output_quantity:"2",output_unit:"pack",
     material:"Rice",material_unit:"kg",recipe_material_quantity:"2",recipe_output_quantity:"1",required_material:"4",last_recorded_on_hand:"3",
     conditional_shortfall:"1",source:"founder_confirmed_recipe_for_selected_line",scope_origin:"selected_owner_records_not_venture_verified",stock_basis:"last_recorded_not_a_physical_count",action_authorized:false});
   fireEvent.click(screen.getByTestId("material-order-review"));
   expect(await screen.findByTestId("material-order-required")).toHaveTextContent("4 kg");
   expect(screen.getByTestId("material-order-gap")).toHaveTextContent("1 kg");
   expect(screen.getByTestId("material-linked-result-guide")).toHaveTextContent("what you physically have");
   expect(getVentureLinkedOrderDetail).toHaveBeenCalledTimes(2);
   expect(reviewOrderMaterial.mock.calls[0][1]).toEqual({basis:"reviewed_material_v1",order_id:id,order_version:3,line_index:1,
     stock_id:stock,stock_version:7,work_day:target.day,recipe:{output_quantity:"1",output_unit:"pack",material_quantity:"2",material_unit:"kg",confirmed_same_output_material_and_site:true}});
 });
 it("refuses stale order/version or mismatched line before any recipe read",async()=>{
   mount([{...order,record_version:4}]);expect(await screen.findByTestId("material-linked-held")).toBeVisible();
   expect(getVentureLinkedOrderDetail).not.toHaveBeenCalled();expect(reviewOrderMaterial).not.toHaveBeenCalled();
 });
 it("refuses material dispatch if the order was handed over after navigation while legacy status remains confirmed",async()=>{
   mount();await fill();
   getVentureLinkedOrderDetail.mockResolvedValue({...response,projection:{...projection,handover_completed:true,recognized_sales_paise:30000,outstanding_credit_paise:30000,event_count:1},material_lines:[]});
   fireEvent.click(screen.getByTestId("material-order-review"));
   await waitFor(()=>expect(screen.getByTestId("material-linked-held")).toHaveTextContent("already handed over"));
   expect(reviewOrderMaterial).not.toHaveBeenCalled();
 });
 it("holds wrong saved case revision without falling back to another line",async()=>{
   getVentureLinkedOrderDetail.mockResolvedValue({...response,case_revision:5});mount();
   await waitFor(()=>expect(screen.getByTestId("material-linked-held")).toHaveTextContent("no longer verified"));
   expect(screen.queryByTestId("material-order-day")).toBeNull();expect(reviewOrderMaterial).not.toHaveBeenCalled();
 });
});
