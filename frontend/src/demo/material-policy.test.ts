import {describe,expect,it,vi} from "vitest";
const {webcrypto}=await vi.importActual<{webcrypto:Crypto}>("node:crypto");
import type {OrderResponse,CatalogueDeskRequest,apiClient} from "../api/client";
import {makeDemoApi} from "./api";
import {demoMaterials,demoMaterialId,demoZeroMaterialId,demoUnknownMaterialId,reviewDemoMaterial,reviewFictionalUsable} from "./material";
import {makeDemoDesk,demoDeskKeys as keys} from "./policy";
import {demoRetailBasis} from "./finance";
import type {MaterialRequest} from "../features/f04_operate/material-line-review";
const id="11111111-1111-4111-8111-000000000002",day="2026-12-28";
const order:OrderResponse={id,customer_label:"Fictional",items:[{name:"Demo essentials",unit:"pack",qty:10}],scheduled_for:day,business_category:"retail_vending",unit_label:"pack",status:"confirmed",record_version:1,total_amount_inr:"1200.00",advance_paid_inr:"0.00",amount_paid_inr:"0.00",udhaar_due_inr:"0.00"};
const material=(stock=demoMaterialId,unit="pack",per="3",out="1"):MaterialRequest=>({basis:"reviewed_material_v1",order_id:id,order_version:1,line_index:0,stock_id:stock,stock_version:1,work_day:day,recipe:{output_quantity:out,output_unit:"pack",material_quantity:per,material_unit:unit,confirmed_same_output_material_and_site:true}});
describe("fictional exact material preparation",()=>{
 it("same selected line, known stock, true zero and unknown are separate; no action",()=>{
  const stocks=demoMaterials();const a=reviewDemoMaterial([order],stocks,material());
  expect(a).toMatchObject({work_day:day,output_item:"Demo essentials",output_quantity:"10",required_material:"30",last_recorded_on_hand:"24",conditional_shortfall:"6",stock_basis:"last_recorded_not_a_physical_count",material_unit:"pack",action_authorized:false});
  expect(reviewDemoMaterial([order],stocks,material(demoZeroMaterialId,"carton"))).toMatchObject({required_material:"30",last_recorded_on_hand:"0",conditional_shortfall:"30"});
  expect(reviewDemoMaterial([order],stocks,material(demoUnknownMaterialId,"roll"))).toMatchObject({required_material:"30",last_recorded_on_hand:null,conditional_shortfall:null,stock_basis:"unknown"});
  expect(stocks).toEqual(demoMaterials());expect(order.record_version).toBe(1);
 });
 it("measured quantities exact without unit conversion, fractional pack and residual held",()=>{
  const o={...order,items:[{name:"Fictional measured output",qty:"0.750",unit:"kg"}]},s={...demoMaterials()[0],ingredient_name:"Fictional ingredient",unit:"g",stock_on_hand:"90"};const q={...material(s.id,"g","200","1"),recipe:{...material(s.id,"g","200","1").recipe,output_unit:"kg"}};
  expect(reviewDemoMaterial([o],[s],q)).toMatchObject({required_material:"150",last_recorded_on_hand:"90",conditional_shortfall:"60",output_unit:"kg",material_unit:"g"});
  expect(()=>reviewDemoMaterial([order],demoMaterials(),material(demoMaterialId,"pack","1","3"))).toThrow();
  expect(()=>reviewDemoMaterial([order],demoMaterials(),material(demoMaterialId,"kg"))).toThrow();
  expect(()=>reviewDemoMaterial([order],demoMaterials(),{...material(),recipe:{...material().recipe,output_unit:"kg"}})).toThrow();
 });
 it("closed body and current exact record versions/status/date only",()=>{
  for(const q of [{...material(),work_day:"2026-12-29"},{...material(),order_version:2},{...material(),stock_version:2},{...material(),line_index:1},{...material(),recipe:{...material().recipe,confirmed_same_output_material_and_site:false}},{...material(),anything:"extra"}] as MaterialRequest[])expect(()=>reviewDemoMaterial([order],demoMaterials(),q)).toThrow();
  for(const rows of [[{...order,status:"fulfilled" as const}],[order,order],[{...order,items:[{item:"Demo",quantity:10}]}]])expect(()=>reviewDemoMaterial(rows,demoMaterials(),material())).toThrow();
 });
 it("usable count requires same reviewed material and disjoint piles; unknown or explicit zero, never recorded stock",()=>{
  const base={total:"20",reserved:"4",unusable:"2",same:true,piles:"separate" as const};
  expect(reviewFictionalUsable("30","pack","en",base)).toEqual({kind:"short",available:14000000,shortage:16000000});
  expect(reviewFictionalUsable("30","pack","en",{...base,total:"0",reserved:"0",unusable:"0"})).toEqual({kind:"short",available:0,shortage:30000000});
  expect(reviewFictionalUsable("30","pack","en",{...base,total:""}).kind).toBe("missing");
  expect(reviewFictionalUsable("30","pack","en",{...base,piles:"overlap"}).kind).toBe("overlap");
  expect(reviewFictionalUsable("30","pack","en",{...base,total:"1"}).kind).toBe("overcount");
  expect(reviewFictionalUsable("30","pack","en",{...base,total:"0.5"}).kind).toBe("invalid");
  expect(reviewFictionalUsable("30","pack","te",{...base,total:"20",same:false}).kind).toBe("different");
  expect(reviewFictionalUsable("150","g","hi",{...base,total:"१६०",reserved:"२",unusable:"३"})).toMatchObject({kind:"fits",available:155000000,shortage:0});
 });
 it("the adapter rejects a stale recipe after synthetic ledger revision or stock revision",async()=>{
  const api=makeDemoApi<typeof apiClient>(),row=(await api.listOrders("demo"))[0],q={...material(),work_day:row.scheduled_for!};
  const signal=new AbortController().signal;await expect(api.reviewOrderMaterial("demo",q,signal)).resolves.toMatchObject({required_material:"30"});
  await api.recordOrderLedgerEvent(id,{operation_id:"advance-example",event_type:"advance",amount_paise:20000,payment_channel:"cash"},"demo");
  await expect(api.reviewOrderMaterial("demo",q,signal)).rejects.toThrow();
  const next={...q,order_version:2};await expect(api.reviewOrderMaterial("demo",next,signal)).resolves.toMatchObject({order_version:2});
  await api.upsertInventory({ingredient_name:"Demo essentials pack",stock_on_hand:"25",unit:"pack",per_meal_qty:"1",unit_cost_inr:"80.00"},"demo");
  await expect(api.reviewOrderMaterial("demo",next,signal)).rejects.toThrow();
  await expect(api.reviewOrderMaterial("demo",{...next,stock_version:2},signal)).resolves.toMatchObject({conditional_shortfall:"5"});
 });
});
describe("fictional reviewed source admission",()=>{
 it("shows exactly one invented source or an explicit hold for each source conflict/date/scope",async()=>{
  if(!crypto.subtle)vi.stubGlobal("crypto",webcrypto);
  const demo=makeDemoDesk(day,()=>day);
  for(const language of ["en","te","hi"] as const){
   const {data}=await demo.getWorkCatalogue(day,language,"demo");expect(data.release_revision).toMatch(/^fictional-desk-v1:[a-f0-9]{64}$/);expect(data.areas).toHaveLength(2);expect(data.activities).toHaveLength(2);
   const body=(area:string,activity:string):CatalogueDeskRequest=>({catalogue:{release_revision:data.release_revision!,as_of:day,language},request:{expected_profile:{...demoRetailBasis},place_role:"work",work_area:{state_key:keys.state,civil_area_key:area},activity_key:activity,as_of:day,language,founder_confirmed_scope:true}});
   const good=await demo.previewCatalogueWorkDesk(body(keys.north,keys.retail),"demo");expect(good.displayDay).toBe(day);expect(good.data.desk).toMatchObject({state:"evidence_compatible",field:"responsible_desk",action_authorized:false,as_of:day,snapshot_revision:data.release_revision,scope_origin:"founder_declared_not_verified"});expect(good.data.desk.sources).toHaveLength(1);expect(good.data.desk.sources?.[0]?.claim_revision).toBe("fixture-north-retail-v1");expect(good.data.desk.sources?.[0]?.original_url).toMatch(/^https:\/\/example\.invalid\//);
   for(const [area,activity,reason] of [[keys.south,keys.retail,"contradictory"],[keys.north,keys.repair,"retired"],[keys.south,keys.repair,"missing"]]){const held=await demo.previewCatalogueWorkDesk(body(area,activity),"demo");expect(held).toMatchObject({fictionalReason:reason,data:{desk:{state:"needs_check",desk_label:null,sources:[],action_authorized:false}}})}
   const goodReq=body(keys.north,keys.retail);for(const wrong of [{...goodReq,request:{...goodReq.request,place_role:"selling"}},{...goodReq,request:{...goodReq.request,founder_confirmed_scope:false}},{...goodReq,request:{...goodReq.request,expected_profile:{...demoRetailBasis,version:2}}},{...goodReq,request:{...goodReq.request,work_area:{state_key:"real-place",civil_area_key:keys.north}}},{...goodReq,catalogue:{...goodReq.catalogue,release_revision:"other:hash"}},{...goodReq,source:"invented by caller"}] as CatalogueDeskRequest[])await expect(demo.previewCatalogueWorkDesk(wrong,"demo")).rejects.toThrow();
  }
  vi.unstubAllGlobals();
 });
 it("future/expired/previous-display catalogue cannot yield a source",async()=>{
  if(!crypto.subtle)vi.stubGlobal("crypto",webcrypto);let display=day;const demo=makeDemoDesk(day,()=>display);
  async function request(date:string){const {data}=await demo.getWorkCatalogue(date,"en","demo");return {catalogue:{release_revision:data.release_revision!,as_of:date,language:"en" as const},request:{expected_profile:{...demoRetailBasis},place_role:"work" as const,work_area:{state_key:keys.state,civil_area_key:keys.north},activity_key:keys.retail,as_of:date,language:"en" as const,founder_confirmed_scope:true}}}
  const current=await request(day);for(const date of ["2026-12-29","2026-12-20"]){const x=await demo.previewCatalogueWorkDesk(await request(date),"demo");expect(x).toMatchObject({fictionalReason:"date_unreviewed",data:{desk:{desk_label:null,sources:[]}}})}
  display="2026-12-30";await expect(demo.previewCatalogueWorkDesk(current,"demo")).rejects.toThrow();const expired=await demo.previewCatalogueWorkDesk(await request(day),"demo");expect(expired).toMatchObject({fictionalReason:"date_unreviewed",data:{desk:{sources:[],desk_label:null}}});vi.unstubAllGlobals();
 });
});
