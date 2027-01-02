import { expectedOpportunity, type Fact, type Loc, type OpportunityPacket, type Reach, type Route, type Tri } from "../../api/earningOpportunityContract.ts";
import { expectedGoods, type GoodsField, type GoodsPacket, type GoodsRoute } from "../../api/goodsOpportunityContract.ts";
import { safeCaseText } from "./case-packet.ts";

export type Family = "service" | "goods";
export type FamilyRoute = Route | GoodsRoute;
type Basis = GoodsPacket["resale_basis"];
type Row = Readonly<{name:string; route:FamilyRoute|null; ready:Tri; assets:Tri; time:Tri; handover:Tri; reach:Reach; basis:Basis}>;
export type FamilyDraft = Readonly<Record<Family, Row>>;
export type FamilyEdit = {type:"familyEdit";family:Family;field:keyof Row;value:string};
export const families = ["service","goods"] as const;
export const routes = { service:["deliver_task","guide_one_step"], goods:["make_to_order","resell_item"] } as const;
export const reaches = ["requested_help","reachable_not_asked","no_one_reachable","unknown"] as const;
export const stocks = ["counted_matching_stock","matched_supplier_offer","supplier_lead","none","unknown"] as const;
export const tri = ["yes","no","unknown"] as const;
const blank:Row = {name:"",route:null,ready:"unknown",assets:"unknown",time:"unknown",handover:"unknown",reach:"unknown",basis:"unknown"};
export const emptyFamilyDraft:FamilyDraft = {service:blank,goods:blank};

export function editFamily(d:FamilyDraft, e:FamilyEdit):FamilyDraft {
  if(!families.includes(e.family)||typeof e.value !== "string")return d;
  const row=d[e.family], f=e.field, v=e.value;
  if(f==="route"){
    if(!(routes[e.family] as readonly string[]).includes(v)||v===row.route)return d;
    // A different route is a different claim, even for identically named work.
    return {...d,[e.family]:{...blank,route:v}};
  }
  if(!row.route)return d;
  if(f==="name"){
    const checked=safeCaseText("offer",v), name=checked.ok?checked.value:"";
    if(checked.ok && name===row.name)return d;
    // “I have stock/tools/time/a possible buyer” describes this named item/task,
    // never a replacement with the same route. Leave the other family intact.
    return {...d,[e.family]:{...blank,route:row.route,name}};
  }
  if(f==="reach"?!(reaches as readonly string[]).includes(v):
     f==="basis"?row.route!=="resell_item"||!(stocks as readonly string[]).includes(v):
     (f!=="ready"&&f!=="assets"&&f!=="time"&&f!=="handover")||!(tri as readonly string[]).includes(v))return d;
  return row[f]===v?d:{...d,[e.family]:{...row,[f]:v}};
}

export type Pick = Readonly<{family:Family;route:FamilyRoute;name:string;test:string}>;
// A check is educational guidance only; unlike Pick it is never selectable.
export type FamilyCheck = Readonly<{family:Family;route:FamilyRoute;name:string;status:"blocked"|"unknown";fact:Fact|GoodsField}>;
export type FamilyAssessment = {kind:"pick";pick:Pick}|{kind:"check";check:FamilyCheck};
export const supplierFirst = (p:Pick|null) => p?.family==="goods" && p.route==="resell_item" &&
  (p.test==="ask_supplier_about_item"||p.test==="check_supplier_item_terms");

export type ServiceFamilyFacts = {name:string;answers:{[K in Fact]:OpportunityPacket[K]}};
export type GoodsFamilyFacts = {name:string;fields:{[K in GoodsField]:GoodsPacket[K]}};
// The same projections drive the local shortlist and a signed-in, editable review.
// No label or other-family fields are included in a remote packet.
export function serviceFacts(row:FamilyDraft["service"]):ServiceFamilyFacts["answers"] { return {
    can_deliver:row.route==="deliver_task"?row.ready:"unknown",delivery_time:row.route==="deliver_task"?row.time:"unknown",
    delivery_assets:row.route==="deliver_task"?row.assets:"unknown",buyer_reach:row.route==="deliver_task"?row.reach:"unknown",
    can_guide:row.route==="guide_one_step"?row.ready:"unknown",guidance_time:row.route==="guide_one_step"?row.time:"unknown",
    guidance_assets:row.route==="guide_one_step"?row.assets:"unknown",learner_reach:row.route==="guide_one_step"?row.reach:"unknown",
  }; }
export function goodsFacts(row:FamilyDraft["goods"]):GoodsFamilyFacts["fields"] { return {
    can_make:row.route==="make_to_order"?row.ready:"unknown",make_materials:row.route==="make_to_order"?row.assets:"unknown",
    make_time:row.route==="make_to_order"?row.time:"unknown",make_handover:row.route==="make_to_order"?row.handover:"unknown",
    make_buyer_reach:row.route==="make_to_order"?row.reach:"unknown",resale_basis:row.route==="resell_item"?row.basis:"unknown",
    resale_time:row.route==="resell_item"?row.time:"unknown",resale_handover:row.route==="resell_item"?row.handover:"unknown",
    resale_buyer_reach:row.route==="resell_item"?row.reach:"unknown",
  }; }
export function familyAssessment(d:FamilyDraft,f:Family,language:Loc="en"):FamilyAssessment|null{
  const row=d[f]; const text=safeCaseText("offer",row.name);
  if(!text.ok||!text.value||!row.route||!(routes[f] as readonly string[]).includes(row.route))return null;
  const options=f==="service"?expectedOpportunity({version:"discovery_offer_v2",purpose:"compare_service_offer_hypotheses",
    confirmed:true,language,task_shape:"service_task",...serviceFacts(row)}).options:
    expectedGoods({version:"discovery_goods_v3",purpose:"compare_goods_offer_hypotheses",
    confirmed:true,language,item_shape:"tangible_item",...goodsFacts(row)}).options;
  const o=options.find(o=>o.route===row.route);
  if(!o)return null;
  // Prefer an explicit present limit to any unanswered field. Use the same
  // contract ordering and projector as the choice gate, never infer a fact.
  if(o.blocked_by.length)return {kind:"check",check:{family:f,route:row.route,name:text.value,status:"blocked",fact:o.blocked_by[0]}};
  if(o.unknowns.length)return {kind:"check",check:{family:f,route:row.route,name:text.value,status:"unknown",fact:o.unknowns[0]}};
  return o.next_test?{kind:"pick",pick:{family:f,route:row.route,name:text.value,test:o.next_test}}:null;
}
export function familyPick(d:FamilyDraft,f:Family,language:Loc="en"):Pick|null{
  const assessment=familyAssessment(d,f,language);
  return assessment?.kind==="pick"?assessment.pick:null;
}
