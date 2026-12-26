import type {OpportunityResult} from "../../api/earningOpportunityContract";
import type {GoodsResult} from "../../api/goodsOpportunityContract";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";

export type DiscoveryCase=Readonly<{owner:object;business:object;contextVisit:object;revision:object;day:string}>;
export type CurrentDiscoveryPick=Readonly<
 {family:"service";scope:DiscoveryCase;result:OpportunityResult;selected:OpportunityResult["options"][number]}|
 {family:"goods";scope:DiscoveryCase;result:GoodsResult;selected:GoodsResult["options"][number]}
>;
type OfferRoute=CurrentDiscoveryPick["selected"]["route"];
type Family=CurrentDiscoveryPick["family"];
export type DiscoveryCritiqueOffer=Readonly<{kind:"chosen_discovery_option";family:Family;route:OfferRoute}>;
export type DiscoveryIdeaGrant=Readonly<{kind:"selected_option_in_critique"}>;
export type DiscoveryIdea=Readonly<{family:Family;route:OfferRoute;friction:"unknown";conversation:"unknown";observation:"unknown";evidence:"noneAdmitted";actionAuthorized:false}>;
type Source=Readonly<{scope:DiscoveryCase;live:()=>boolean;used:{value:boolean}}>;
const offers=new WeakMap<DiscoveryCritiqueOffer,Source>(),grants=new WeakMap<DiscoveryIdeaGrant,Readonly<{scope:DiscoveryCase;idea:DiscoveryIdea;live:()=>boolean}>>();
const obj=(v:unknown)=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const date=()=>{const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const n=(k:string)=>p.find(x=>x.type===k)?.value;return n("year")+"-"+n("month")+"-"+n("day");};
const validCase=(s:DiscoveryCase)=>!!s&&obj(s.owner)&&obj(s.business)&&obj(s.contextVisit)&&obj(s.revision)&&!!recordedCivilDay(s.day)&&s.day>=date();
const sameOrigin=(a:DiscoveryCase,b:DiscoveryCase)=>a.owner===b.owner&&a.business===b.business&&a.contextVisit===b.contextVisit&&a.day===b.day;
const sameCase=(a:DiscoveryCase,b:DiscoveryCase)=>sameOrigin(a,b)&&a.revision===b.revision;
const snapshot=(s:DiscoveryCase):DiscoveryCase=>Object.freeze({owner:s.owner,business:s.business,contextVisit:s.contextVisit,revision:s.revision,day:s.day});
const safe=(f:()=>boolean)=>{try{return f()===true;}catch{return false;}};
const guard=(f:()=>boolean)=>{let live=true;return ()=>live&&(live=safe(f));};
// The original send/shape validators own the returned results. The transition independently checks
// the actual selected option belongs to that exact result and still has a supported check.
function eligible(p:CurrentDiscoveryPick):boolean{
 if(!p||!validCase(p.scope)||!p.selected||!p.result||p.result.action_authorized!==false||p.result.evidence!=="founder_report_only"||
  !Array.isArray(p.result.options)||p.result.options.length!==2||p.result.options.filter(x=>x===p.selected).length!==1||
  new Set(p.result.options.map(x=>x.route)).size!==2||!p.selected.next_test||p.selected.unknowns.length||p.selected.blocked_by.length)return false;
 const o=p.selected;
 if(p.family==="service"&&p.result.version==="discovery_offer_v2"&&p.result.options.every(x=>x.route==="deliver_task"||x.route==="guide_one_step")){
  if(o.route==="deliver_task")return (o.state==="scope_offer"&&o.next_test==="scope_one_deliverable")||(o.state==="ask_interest"&&o.next_test==="ask_if_task_help_wanted");
  if(o.route==="guide_one_step")return (o.state==="scope_offer"&&o.next_test==="scope_one_guided_step")||(o.state==="ask_interest"&&o.next_test==="ask_if_guidance_wanted");
 }
 if(p.family==="goods"&&p.result.version==="discovery_goods_v3"&&p.result.options.every(x=>x.route==="make_to_order"||x.route==="resell_item")){
  if(o.route==="make_to_order")return (o.state==="scope_item"&&o.next_test==="scope_one_made_item")||(o.state==="ask_interest"&&o.next_test==="ask_if_made_item_wanted");
  if(o.route==="resell_item")return (o.state==="scope_item"&&o.next_test==="review_one_stock_item")||(o.state==="ask_interest"&&o.next_test==="ask_if_stock_item_wanted")||
   (o.state==="verify_supplier"&&o.next_test==="check_supplier_item_terms")||(o.state==="ask_supplier"&&o.next_test==="ask_supplier_about_item");
 }
 return false;
}
export function offerForCritique(pick:CurrentDiscoveryPick,sourceCase:DiscoveryCase,readCurrent:()=>CurrentDiscoveryPick|null,confirmed:boolean):DiscoveryCritiqueOffer|null{
 if(confirmed!==true||!validCase(sourceCase)||!safe(()=>eligible(pick))||!sameCase(pick.scope,sourceCase)||typeof readCurrent!=="function")return null;
 const scope=snapshot(sourceCase),family=pick.family,route=pick.selected.route,selected=pick.selected,result=pick.result;
 const live=guard(()=>{const now=readCurrent();return !!now&&sameCase(sourceCase,scope)&&eligible(now)&&sameCase(now.scope,scope)&&now.family===family&&now.result===result&&now.selected===selected&&now.selected.route===route;});
 if(!live())return null;
 const offer=Object.freeze({kind:"chosen_discovery_option" as const,family,route});offers.set(offer,{scope,live,used:{value:false}});return offer;
}
export function discoveryOfferCurrent(offer:DiscoveryCritiqueOffer|null,scope:DiscoveryCase):boolean{
 if(!offer||!validCase(scope))return false;const s=offers.get(offer);return !!s&&sameOrigin(s.scope,scope)&&s.live();
}
export function adoptDiscoveryIdea(offer:DiscoveryCritiqueOffer,targetCase:DiscoveryCase,confirmed:boolean,current:()=>boolean):DiscoveryIdeaGrant|null{
 const s=offers.get(offer);
 if(!s||s.used.value||confirmed!==true||!validCase(targetCase)||!sameOrigin(s.scope,targetCase)||s.scope.revision===targetCase.revision||typeof current!=="function"||!s.live())return null;
 const scope=snapshot(targetCase);const live=guard(()=>offers.get(offer)===s&&s.live()&&sameCase(scope,targetCase)&&validCase(scope)&&current()&&s.live());
 if(!live()||s.used.value)return null;s.used.value=true;
 const grant=Object.freeze({kind:"selected_option_in_critique" as const}),idea:DiscoveryIdea=Object.freeze({family:offer.family,route:offer.route,friction:"unknown",conversation:"unknown",observation:"unknown",evidence:"noneAdmitted",actionAuthorized:false});
 grants.set(grant,{scope,idea,live});return grant;
}
export function readDiscoveryIdea(grant:DiscoveryIdeaGrant|null,targetCase:DiscoveryCase):DiscoveryIdea|null{
 if(!grant||!validCase(targetCase))return null;const x=grants.get(grant);return x&&sameCase(x.scope,targetCase)&&x.live()?x.idea:null;
}
export function retireDiscoveryOffer(offer:DiscoveryCritiqueOffer|null){if(offer)offers.delete(offer);}
export function retireDiscoveryIdea(grant:DiscoveryIdeaGrant|null){if(grant)grants.delete(grant);}
