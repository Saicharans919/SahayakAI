import {useLayoutEffect,useMemo,useRef,useState} from "react";
import type {components} from "../../api/schema";
import type {VentureCaseResponse} from "../../api/client";
import {plannerDisplayTextSafe} from "../cofounder_context/planner-ui-contract";
import {redactFounderText} from "../../screens/CoFounderWorkspace";
import type {OwnerPlannerLivePort,OwnerPlannerContractTestPort} from "../cofounder_context/planner-owner-live-api";
import type {SavedCaseSummary,ManagementReceipt} from "./OwnerPlannerSavedCaseActions";

export type OwnerSavedCasePort=OwnerPlannerLivePort|OwnerPlannerContractTestPort;
export type SavedWire=components["schemas"]["FounderPlannerSavedCaseSummary"];
type List=components["schemas"]["FounderPlannerSavedCaseListResponse"];
type Transition=components["schemas"]["FounderManagementTransitionResponse"];
type Locale="en"|"te"|"hi";
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const pos=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
const safe=(v:unknown,max:number):v is string=>typeof v==="string"&&v.trim()===v&&v.length>0&&Array.from(v).length<=max&&plannerDisplayTextSafe(v,redactFounderText)&&!/(?:https?:\/\/|www\.|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?<!\p{Nd})[6-9]\p{Nd}{9}(?!\p{Nd}))/iu.test(v.normalize("NFKC"));
const token=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(v);
const day=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/u.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const nullable=(a:unknown,b:unknown)=>(a??null)===(b??null);
function matches(row:SavedWire,venture:VentureCaseResponse){
 return row.venture_id===venture.venture_id&&row.venture_case_revision===venture.case_revision&&row.label===venture.label&&row.status===venture.status&&row.entry_mode===venture.entry_mode&&row.business_category===venture.business_category&&nullable(row.work_place,venture.work_place)&&nullable(row.sell_place,venture.sell_place)&&nullable(row.channel,venture.channel);
}
export function admitSavedCaseList(raw:List,cases:readonly VentureCaseResponse[],today:string):Map<string,SavedWire>|null{
 if(!obj(raw)||!Array.isArray(raw.cases)||raw.cases.length>1000||!day(today))return null;
 const result=new Map<string,SavedWire>();
 for(const row of raw.cases){
   if(!obj(row)||typeof row.venture_id!=="string"||result.has(row.venture_id))return null;
   const venture=cases.find(v=>v.venture_id===row.venture_id);
   if(!venture||!matches(row,venture)||!pos(row.venture_case_revision)||!pos(row.saved_plan_revision)||row.saved_plan_revision>row.venture_case_revision||
      !obj(row.planner_case_ref)||!pos(row.planner_case_ref.revision)||!token(row.planner_case_ref.case_id)||!token(row.planner_case_ref.snapshot_id)||!day(row.planner_case_ref.as_of)||row.planner_case_ref.as_of>today||
      !["en","te","hi"].includes(row.locale)||!safe(row.chosen_model_title,100)||row.next_task_title!=null&&!safe(row.next_task_title,120)||
      typeof row.plan_stale!=="boolean"||row.plan_stale!==(row.venture_case_revision!==row.saved_plan_revision||row.status!=="active"||row.planner_case_ref.as_of!==today)||
      typeof row.management_transitioned!=="boolean")return null;
   result.set(row.venture_id,structuredClone(row));
 }
 return result;
}
export const summaryFromSaved=(row:SavedWire):SavedCaseSummary=>({ventureId:row.venture_id,ventureRevision:row.venture_case_revision,planRevision:row.saved_plan_revision,chosenModelTitle:row.chosen_model_title,nextTaskTitle:row.next_task_title??null,stale:row.plan_stale,managementTransitioned:row.management_transitioned});
const factLabels={
 en:{skills:"Skills",experience:"Experience",education:"Education",resources_equipment:"Tools",help_available:"Help available",available_time:"Time",potential_customers:"Possible customers",buyer_observations:"What buyers said",business_idea:"Business idea",premises:"Work place"},
 te:{skills:"తెలిసిన పనులు",experience:"అనుభవం",education:"చదువు",resources_equipment:"పనిముట్లు",help_available:"సహాయం",available_time:"సమయం",potential_customers:"కొనేవారు",buyer_observations:"కొనేవారు చెప్పినవి",business_idea:"వ్యాపార ఆలోచన",premises:"పని చేసే చోటు"},
 hi:{skills:"कौशल",experience:"अनुभव",education:"पढ़ाई",resources_equipment:"औज़ार",help_available:"मदद",available_time:"समय",potential_customers:"संभावित ग्राहक",buyer_observations:"ग्राहकों की बात",business_idea:"कारोबार का विचार",premises:"काम की जगह"},
} as const;
const routeWords={
 en:{venture_case:"Saved business",reviewed_plan:"Reviewed plan",resume_planner:"Co-Founder conversation",transition_to_management:"Management decision",decision_receipt:"Decision review",quotes:"Price notes",orders:"Orders and payments",scenario_estimate:"Cost estimate"},
 te:{venture_case:"సేవ్ చేసిన వ్యాపారం",reviewed_plan:"చూసిన ప్లాన్",resume_planner:"సహాయకుడితో మాటలు",transition_to_management:"వ్యాపారం నడిపే నిర్ణయం",decision_receipt:"నిర్ణయం సరిచూడండి",quotes:"ధర వివరాలు",orders:"ఆర్డర్లు, చెల్లింపులు",scenario_estimate:"ఖర్చు అంచనా"},
 hi:{venture_case:"सेव कारोबार",reviewed_plan:"जाँचा प्लान",resume_planner:"सहायक से बातचीत",transition_to_management:"कारोबार सँभालने का फैसला",decision_receipt:"फैसला जाँचें",quotes:"लिखे हुए भाव",orders:"ऑर्डर और भुगतान",scenario_estimate:"खर्च का अनुमान"},
} as const;
export function admitManagementReceipt(raw:Transition,row:SavedWire,locale:Locale,canOrders:boolean):ManagementReceipt|null{
 if(!obj(raw)||raw.transitioned!==true||typeof raw.already_transitioned!=="boolean"||raw.venture_id!==row.venture_id||raw.venture_case_revision!==row.venture_case_revision||raw.saved_plan_revision!==row.saved_plan_revision||raw.status!=="active"||raw.locale!==locale||
   raw.label!==row.label||raw.entry_mode!==row.entry_mode||raw.business_category!==row.business_category||raw.chosen_model_title!==row.chosen_model_title||!nullable(raw.work_place,row.work_place)||!nullable(raw.sell_place,row.sell_place)||!nullable(raw.channel,row.channel)||raw.financial_records_created!==0||raw.committed_money_or_order!==false||raw.requires_separate_approval!==true)return null;
 const id=row.venture_id,expected={
   venture_case:"/v1/venture-cases/"+id,reviewed_plan:"/v1/venture-cases/"+id+"/reviewed-plan",resume_planner:"/v1/cofounder/planner/ventures/"+id+"/resume",
   transition_to_management:"/v1/cofounder/planner/ventures/"+id+"/transition-to-management",decision_receipt:"/v1/venture-cases/"+id+"/decision-receipt",quotes:"/v1/venture-cases/"+id+"/quotes",orders:"/v1/ops/orders",scenario_estimate:"/v1/finance/scenario-estimate",
 };
 const keys=Object.keys(expected) as (keyof typeof expected)[];
 if(!obj(raw.management_routes)||Object.keys(raw.management_routes).length!==keys.length||!keys.every(k=>raw.management_routes[k]===expected[k]))return null;
 const facts=raw.confirmed_facts??{},confirmedFacts:string[]=[];
 if(!obj(facts)||Object.keys(facts).length>50)return null;
 for(const [k,v] of Object.entries(facts)){
   if(Object.hasOwn(factLabels[locale],k)&&safe(v,240))confirmedFacts.push(factLabels[locale][k as keyof typeof factLabels.en]+": "+v);
 }
 return {ventureId:id,ventureRevision:row.venture_case_revision,alreadyTransitioned:raw.already_transitioned,confirmedFacts,financialRecordsCreated:0,
    availableRoutes:keys.map(k=>({key:k,label:routeWords[locale][k],actionable:k==="orders"&&canOrders||k==="quotes"||k==="scenario_estimate"}))};
}
type ListState={status:"loading"|"held"|"ready";rows:Map<string,SavedWire>};
export function useOwnerSavedCaseList(port:OwnerSavedCasePort|undefined,cases:readonly VentureCaseResponse[],enabled:boolean,refresh:number){
 const [retry,setRetry]=useState(0),scope=useMemo(()=>({}),[port,cases,enabled,refresh,retry]);
 const [entry,setEntry]=useState<{scope:object;value:ListState}|null>(null);
 const active=useRef<object|null>(null);
 useLayoutEffect(()=>{
   active.current=scope;
   if(!enabled||!port)return()=>{active.current=null};
   if(!port.isCurrent()||document.visibilityState!=="visible"){setEntry({scope,value:{status:"held",rows:new Map()}});return()=>{active.current=null};}
   const ctrl=new AbortController();
   const current=()=>active.current===scope&&!ctrl.signal.aborted&&port.isCurrent()&&document.visibilityState==="visible";
   const retire=()=>{ctrl.abort();if(active.current===scope)setEntry({scope,value:{status:"held",rows:new Map()}})};
   const hidden=()=>{if(document.visibilityState!=="visible"||!port.isCurrent())retire()};
   document.addEventListener("visibilitychange",hidden);window.addEventListener("pagehide",retire);
   const timer=window.setInterval(hidden,500);
   setEntry({scope,value:{status:"loading",rows:new Map()}});
   void port.listSavedCases(ctrl.signal).then(raw=>{
     if(!current())return;
     const rows=admitSavedCaseList(raw,cases,port.snapshot_day);
     setEntry({scope,value:rows?{status:"ready",rows}:{status:"held",rows:new Map()}});
   }).catch(()=>{if(current())setEntry({scope,value:{status:"held",rows:new Map()}})});
   return()=>{active.current=null;ctrl.abort();document.removeEventListener("visibilitychange",hidden);window.removeEventListener("pagehide",retire);window.clearInterval(timer)};
 },[scope]);
 const value=entry?.scope===scope?entry.value:{status:"loading" as const,rows:new Map<string,SavedWire>()};
 return {...value,reload:()=>setRetry(n=>n+1)};
}
