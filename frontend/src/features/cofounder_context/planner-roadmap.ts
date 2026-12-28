/** Shared, pure display projection for admitted setup plans. No state or write authority. */
import type {components} from "../../api/schema";
import {plannerDisplayTextSafe} from "./planner-ui-contract";
type Schema=components["schemas"];
type Phase=Readonly<{key:Schema["RoadmapPhaseItem"]["phase_key"];title:string;guidance:string;status:Schema["RoadmapPhaseItem"]["status"];unknowns:readonly string[]}>;
export type PlannerRoadmap=Readonly<{title:string;stale:boolean;phases:readonly Phase[]}>;
export const roadmapPhaseKeys=Object.freeze(["target_customers","market_validation","premises","equipment","sourcing","startup_and_working_capital","pricing","financing","rules_to_verify","selling_strategy","staged_launch","next_practical_action"] as const);
const phases=new Set<Phase["key"]>(roadmapPhaseKeys),statuses=new Set(["pending","ready_to_review","blocked","reviewed","stale"]);
const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
const token=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(v);
const positive=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
const safe=(v:unknown,max:number,sanitize:(s:string)=>string):v is string=>typeof v==="string"&&v.length>0&&Array.from(v).length<=max&&v.trim()===v&&plannerDisplayTextSafe(v,sanitize);
const textList=(v:unknown,max:number,sanitize:(s:string)=>string):readonly string[]|null=>Array.isArray(v)&&v.length<=max&&v.every(s=>safe(s,300,sanitize))?Object.freeze([...v]):null;
/** Ordinary reviewed/mock flow retains exactly the existing projection. Private
 * callers additionally verify the exact raw canonical proposal and current action. */
export function admitPlannerRoadmap(raw:unknown,hypotheses:unknown,revision:number,sanitize:(s:string)=>string):PlannerRoadmap|null{
 const r=obj(raw);if(!r||!token(r.chosen_hypothesis_id)||!safe(r.chosen_model_title,120,sanitize)||typeof r.stale!=="boolean"||!positive(r.generated_at_revision)||r.generated_at_revision>revision||!Array.isArray(r.phases)||r.phases.length!==12||!Array.isArray(hypotheses))return null;
 const chosen=hypotheses.filter(h=>obj(h)?.id===r.chosen_hypothesis_id);
 if(chosen.length!==1||!["selected","stale"].includes(String(obj(chosen[0])?.status))||obj(chosen[0])?.title!==r.chosen_model_title)return null;
 const rows:Phase[]=[];
 for(const x of r.phases){const p=obj(x);if(!p||!phases.has(p.phase_key as Phase["key"])||rows.some(old=>old.key===p.phase_key)||!statuses.has(String(p.status))||!safe(p.title,160,sanitize)||!safe(p.guidance,800,sanitize))return null;const unknowns=textList(p.unknowns,12,sanitize);if(!unknowns||p.status==="blocked"&&!unknowns.length)return null;rows.push(Object.freeze({key:p.phase_key as Phase["key"],title:p.title,guidance:p.guidance,status:p.status as Phase["status"],unknowns}))}
 return Object.freeze({title:r.chosen_model_title,stale:r.stale,phases:Object.freeze(rows)});
}
