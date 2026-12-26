import {afterEach,expect,it,vi} from "vitest";
import {sendFirstLotDecision} from "./firstLotDecision";
import {makeLotPacket,acceptReply,cleanPacket} from "../features/f03_money/lotDecisionWire";
const ref={profile_id:"00000000-0000-0000-0000-000000000011",version:2},day="2032-06-11";
const p=makeLotPacket({kind:"reviewed",original:{source:"quote_not_paid",paise:100001,due:day},alternative:null,setAside:{paise:100000,on:day,forOriginal:true,forSmaller:false},cashBasis:"matched"},"actual",ref,"compare");
const r={version:p.version,goal:p.goal,profile_basis:ref,ceiling_basis:{review_ref:"ceiling_"+"a".repeat(32),version:3},original:{...p.original,mode:undefined,ceiling_relation:"not_above_owner_ceiling_only",excess_above_ceiling_paise:null,time_relation:"unknown",margin_relation:"unknown",cash_relation:"short_by_reported_set_aside",cash_gap_paise:1},
 alternative:null,comparison_basis:"owner_business_spending_ceiling_before_expenses_or_allocation",venture_headroom:"unknown_no_venture_attribution",verified_market_evidence:"none_admitted",evidence:"founder_report_only",action_authorized:false,
 recommendation:{next_check:"check_smaller_quote",counterargument:"lower_cost_not_affordability",question:"smaller_quote"},alternatives:[{next_check:"pause_no_spend",counterargument:"no_verified_demand",question:"market_evidence"}],
 unknowns:["original_capacity","original_margin","smaller_quote","market_evidence"],reasoning:"safe_deterministic"};
const body=JSON.stringify(r),wire=()=>JSON.parse(body);
afterEach(()=>vi.unstubAllGlobals());
it("checks actual paise difference for the exact held date and rejects a falsely covered or misattributed leg",()=>{
 expect(acceptReply(wire(),p).original.cash_gap_paise).toBe(1);
 for(const patch of [{cash_gap_paise:0},{cash_relation:"covered_by_reported_set_aside_only"},{due:"2032-06-12"},{time_relation:"fits_reported_estimate"},{source:"already_paid"}]){
 const v=wire();Object.assign(v.original,patch);expect(()=>acceptReply(v,p)).toThrow();}
});
it("rejects suggestions that are valid words but unsupported by the personally reviewed lot",()=>{
 for(const update of [ {recommendation:{next_check:"review_original_quote",counterargument:"reported_cash_not_approval",question:"original_margin"}},
  {unknowns:["smaller_quote","market_evidence"]},{recommendation:{next_check:"verify_smaller_cash",counterargument:"ceiling_not_cash",question:"smaller_set_aside"}},
  {ceiling_basis:{cap_id:ref.profile_id,version:3}},{profile_basis:{...ref,version:3}},{action_authorized:true}])expect(()=>acceptReply({...wire(),...update},p)).toThrow();
});
it("only exact reviewed primitive fields leave; unscoped cash or raw extras never initiate a send",async()=>{
 const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
 for(const bad of [{...p,owner_note:"not part of the form"},{...p,set_aside:{...p.set_aside!,on:"2032-06-12"}},{...p,constraints:{original:{capacity:{required_minutes:0,available_minutes:75},margin:null},alternative:null}}]){
  await expect(sendFirstLotDecision(bad as typeof p,"synthetic",new AbortController().signal,"en")).rejects.toThrow();
 }
 expect(fetch).not.toHaveBeenCalled();expect(cleanPacket(p)).toEqual(p);
});
it("refuses duplicate reply fields and excessive replies before displaying anything",async()=>{
 for(const malformed of [body.replace('"action_authorized":false','"action_authorized":true,"action_authorized":false'),body+" ".repeat(18000)]){
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(malformed,{status:200,headers:{"Content-Type":"application/json"}})));
  await expect(sendFirstLotDecision(p,"synthetic",new AbortController().signal,"te")).rejects.toThrow();
 }
});
