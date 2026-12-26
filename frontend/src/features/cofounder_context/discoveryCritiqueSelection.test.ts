import {describe,expect,test} from "vitest";
import {expectedGoods,prepareGoods,type GoodsPacket} from "../../api/goodsOpportunityContract";
import {expectedOpportunity,prepareOpportunity,type OpportunityPacket} from "../../api/earningOpportunityContract";
import {offerForCritique,discoveryOfferCurrent,adoptDiscoveryIdea,readDiscoveryIdea,retireDiscoveryIdea,retireDiscoveryOffer,type DiscoveryCase,type CurrentDiscoveryPick} from "./discoveryCritiqueSelection";
const trial=():DiscoveryCase=>({owner:{},business:{},contextVisit:{},revision:{},day:"2032-03-01"});
const svc:OpportunityPacket={version:"discovery_offer_v2",purpose:"compare_service_offer_hypotheses",confirmed:true,language:"en",task_shape:"service_task",can_deliver:"yes",can_guide:"yes",delivery_assets:"yes",delivery_time:"yes",buyer_reach:"requested_help",guidance_assets:"yes",guidance_time:"yes",learner_reach:"reachable_not_asked"};
const goods:GoodsPacket={version:"discovery_goods_v3",purpose:"compare_goods_offer_hypotheses",confirmed:true,language:"en",item_shape:"tangible_item",can_make:"yes",make_buyer_reach:"requested_help",make_handover:"yes",make_time:"yes",make_materials:"yes",resale_basis:"matched_supplier_offer",resale_time:"yes",resale_handover:"yes",resale_buyer_reach:"reachable_not_asked"};
const service=(scope:DiscoveryCase,i:0|1=0,ed:Partial<OpportunityPacket>={}):CurrentDiscoveryPick=>{const result=expectedOpportunity(prepareOpportunity({...svc,...ed}));return {family:"service",scope,result,selected:result.options[i]!}};
const tangible=(scope:DiscoveryCase,i:0|1=0,ed:Partial<GoodsPacket>={}):CurrentDiscoveryPick=>{const result=expectedGoods(prepareGoods({...goods,...ed}));return {family:"goods",scope,result,selected:result.options[i]!}};
describe("actual chosen business possibility is only a hypothesis in a fresh critique",()=>{
 test.each([["service",0,"deliver_task"],["service",1,"guide_one_step"],["goods",0,"make_to_order"],["goods",1,"resell_item"]] as const)("%s selected %s alone is reviewed as %s",(kind,i,route)=>{
 const s=trial(),p=(kind==="service"?service:tangible)(s,i),t={...s,revision:{}},src=offerForCritique(p,s,()=>p,true)!;expect(src.route).toBe(route);expect(Object.keys(src).sort()).toEqual(["kind","family","route"].sort());
 expect(readDiscoveryIdea(null,t)).toBeNull();expect(adoptDiscoveryIdea(src,t,false,()=>true)).toBeNull();
 const g=adoptDiscoveryIdea(src,t,true,()=>true)!;expect(readDiscoveryIdea(g,t)).toEqual({family:kind,route,friction:"unknown",conversation:"unknown",observation:"unknown",evidence:"noneAdmitted",actionAuthorized:false});
 expect(adoptDiscoveryIdea(src,t,true,()=>true)).toBeNull();expect(readDiscoveryIdea({...g},t)).toBeNull();retireDiscoveryIdea(g);expect(readDiscoveryIdea(g,t)).toBeNull();
 });
 test.each(["en","te","hi"] as const)("no request/price/name/outcome or buyer interest leaks from reported reach in %s",language=>{
 const s=trial(),p=tangible(s,0,{language}),t={...s,revision:{}};
 const src=offerForCritique(p,s,()=>p,true)!,g=adoptDiscoveryIdea(src,t,true,()=>true)!;expect(Object.values(readDiscoveryIdea(g,t)!)).not.toContain("requested_help");expect(JSON.stringify(g)).not.toMatch(/price|buyer|₹|language|label/);
 });
 test.each(["owner","business","contextVisit","revision","day"] as const)("genuine pick cannot be relabelled under a second still-live %s",k=>{
 const s=trial(),t={...s,[k]:k==="day"?"2032-03-02":{}},p=service(s);
 expect(offerForCritique(p,t,()=>p,true)).toBeNull();expect(offerForCritique({...p,scope:t},t,()=>p,true)).toBeNull();
 const offer=offerForCritique(p,s,()=>p,true)!;if(k!=="revision"){expect(discoveryOfferCurrent(offer,t)).toBe(false);expect(adoptDiscoveryIdea(offer,{...t,revision:{}},true,()=>true)).toBeNull();}
 });
 test("an available sibling in the same returned comparison is not the option that was selected",()=>{
 const s=trial(),p=tangible(s);if(p.family!=="goods")throw Error("fixture");const sib={...p,selected:p.result.options[1]!};
 expect(offerForCritique(sib,s,()=>p,true)).toBeNull();expect(offerForCritique({...p,selected:{...p.selected}},s,()=>p,true)).toBeNull();
 expect(offerForCritique(p,s,()=>null,true)).toBeNull();expect(offerForCritique(p,s,()=>p,false)).toBeNull();expect(offerForCritique(p,s,()=>({...p,result:{...p.result}}),true)).toBeNull();
 });
 test("blocked, unknown, wrong route/check, or wrong result boundary can't become a chosen idea",()=>{
 const s=trial();for(const p of [service(s,0,{can_deliver:"no"}),service(s,1,{can_guide:"unknown"}),tangible(s,1,{resale_basis:"none"})])expect(offerForCritique(p,s,()=>p,true)).toBeNull();
 const p=tangible(s);if(p.family!=="goods")throw Error("fixture");const malformed={...p.selected,next_test:"scope_one_made_item"} as const;
 const fake={...p,result:{...p.result,options:[malformed,p.result.options[0]!]},selected:malformed} as CurrentDiscoveryPick;
 expect(offerForCritique(fake,s,()=>fake,true)).toBeNull();const unauth={...p,result:{...p.result,action_authorized:true}} as unknown as CurrentDiscoveryPick;expect(offerForCritique(unauth,s,()=>unauth,true)).toBeNull();
 });
 test("different critique revision, expired source, unmounted target, or edit-and-undo retires that decision",()=>{
 const s=trial(),p=service(s);let picked:CurrentDiscoveryPick|null=p;const src=offerForCritique(p,s,()=>picked,true)!;expect(adoptDiscoveryIdea(src,s,true,()=>true)).toBeNull();const t={...s,revision:{}},g=adoptDiscoveryIdea(src,t,true,()=>true)!;
 expect(readDiscoveryIdea(g,{...t,revision:{}})).toBeNull();picked=null;expect(readDiscoveryIdea(g,t)).toBeNull();picked=p;expect(readDiscoveryIdea(g,t)).toBeNull();
 const src2=offerForCritique(p,s,()=>picked,true)!;let active=true;const g2=adoptDiscoveryIdea(src2,t,true,()=>active)!;active=false;expect(readDiscoveryIdea(g2,t)).toBeNull();active=true;expect(readDiscoveryIdea(g2,t)).toBeNull();retireDiscoveryOffer(src2);expect(discoveryOfferCurrent(src2,t)).toBe(false);
 });
});
