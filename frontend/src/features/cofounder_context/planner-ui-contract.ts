/** Proposed UI adapter schema, not a live backend API. A synthetic fixture
 * implements this port in tests only. The server, not the UI, owns reasoning,
 * evidence and all case revisions. */
export type PlannerLocale = "en"|"te"|"hi";
export const plannerStages = ["discover","compare","establish","finance","first_customer","launch","operate"] as const;
export type PlannerStage = typeof plannerStages[number];
export type PlannerCaseRef = Readonly<{case_id:string;snapshot_id:string;revision:number;as_of:string}>;
export type PlannerEvidence = Readonly<{id:string;status:"founder_reported"|"reviewed_source"|"unknown";label:string;source_ref:string|null;checked_on:string|null}>;
export type PlannerHypothesis = Readonly<{id:string;title:string;reason:string;evidence_refs:readonly string[];unknowns:readonly string[]}>;
export type PlannerTask = Readonly<{id:string;title:string;reason:string;status:"ready_to_review"|"blocked";evidence_refs:readonly string[];unknowns:readonly string[]}>;
export type PlannerInteraction =
  | Readonly<{kind:"question";id:string;text:string}>
  | Readonly<{kind:"options";options:readonly PlannerHypothesis[]}>
  | Readonly<{kind:"task";task:PlannerTask}>;
export type PlannerTurn = Readonly<{
 version:"founder-planner-ui-v1";turn_id:string;case_ref:PlannerCaseRef;locale:PlannerLocale;stage:PlannerStage;
 reply:string;evidence:readonly PlannerEvidence[];unknowns:readonly string[];interaction:PlannerInteraction
}>;
export type PlannerAction =
 | Readonly<{kind:"start";text:string}>
 | Readonly<{kind:"answer";question_id:string;text:string}>
 | Readonly<{kind:"message";text:string}>
 | Readonly<{kind:"consider";hypothesis_id:string}>
 | Readonly<{kind:"review_task";task_id:string}>;
export type PlannerRequest = Readonly<{version:"founder-planner-ui-v1";locale:PlannerLocale;case_ref:PlannerCaseRef|null;action:PlannerAction}>;
export interface PlannerFixturePort {
 readonly mode:"synthetic_fixture";
 readonly owner_id:string;
 readonly session_generation:number;
 /** Trusted fixture clock, supplied independently of the returned narrative. */
 readonly snapshot_day:string;
 isCurrent:()=>boolean;
 request:(body:PlannerRequest,signal:AbortSignal)=>Promise<unknown>;
}

function obj(value:unknown,keys:readonly string[]):Record<string,unknown>|null {
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const proto=Object.getPrototypeOf(value);if(proto!==Object.prototype&&proto!==null)return null;
 const fields=Object.getOwnPropertyDescriptors(value);
 return Reflect.ownKeys(fields).length===keys.length&&keys.every(key=>Object.hasOwn(fields,key)&&Object.hasOwn(fields[key],"value"))?
  value as Record<string,unknown>:null;
}
function token(v:unknown):v is string{return typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(v)}
function text(v:unknown,max=600):v is string {
 return typeof v==="string"&&v.trim()===v&&v.length>0&&Array.from(v).length<=max&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v);
}
/** For admitted server display text only. The shared redactor canonicalizes
 * NFKC before removing sensitive identifiers. A compatibility glyph (e.g.
 * an evidence label's bounded ellipsis) can change without redaction.
 * Preserve the exact wire/display value; reject any additional redaction.
 * Outbound founder input and review guards keep exact sanitizer equality. */
export function plannerDisplayTextSafe(value:string,sanitize:(s:string)=>string):boolean {
 const normalized=value.normalize("NFKC"),checked=sanitize(value);
 const forbidden=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
 return !forbidden.test(value)&&!forbidden.test(normalized)&&(checked===value||checked===normalized)&&sanitize(normalized)===normalized;
}

export function plannerTurnDisplaySafe(turn:PlannerTurn,sanitize:(s:string)=>string):boolean {
 const interaction=turn.interaction;
 const texts=[turn.reply,...turn.unknowns,...turn.evidence.flatMap(e=>e.source_ref?[e.label,e.source_ref]:[e.label]),
  ...(interaction.kind==="question"?[interaction.text]:interaction.kind==="options"?interaction.options.flatMap(o=>[o.title,o.reason,...o.unknowns]):[interaction.task.title,interaction.task.reason,...interaction.task.unknowns])];
 return texts.every(s=>plannerDisplayTextSafe(s,sanitize));
}

function uniqueList(v:unknown,max:number,predicate:(x:unknown)=>x is string):string[]|null {
 if(!Array.isArray(v)||v.length>max||!Array.from(v).every(predicate)||new Set(v).size!==v.length)return null;
 return [...v];
}
function day(v:unknown):v is string {
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(v))return false;
 const d=new Date(v+"T00:00:00.000Z");
 return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===v;
}
function caseRef(v:unknown):PlannerCaseRef|null{
 const r=obj(v,["case_id","snapshot_id","revision","as_of"]);
 return r&&token(r.case_id)&&token(r.snapshot_id)&&typeof r.revision==="number"&&Number.isSafeInteger(r.revision)&&r.revision>=1&&day(r.as_of)?
  Object.freeze({case_id:r.case_id,snapshot_id:r.snapshot_id,revision:r.revision,as_of:r.as_of}):null;
}
function evidenceList(v:unknown,asOf:string):PlannerEvidence[]|null{
 if(!Array.isArray(v)||v.length>12)return null;
 const out:PlannerEvidence[]=[];
 for(const x of v){
  const e=obj(x,["id","status","label","source_ref","checked_on"]);
  if(!e||!token(e.id)||!text(e.label,200)||out.some(old=>old.id===e.id))return null;
  const status=e.status;
  if(status!=="founder_reported"&&status!=="reviewed_source"&&status!=="unknown")return null;
  if(status==="reviewed_source"){
   if(!token(e.source_ref)||!day(e.checked_on)||e.checked_on>asOf)return null;
  }else if(status==="unknown"){if(e.source_ref!==null||e.checked_on!==null)return null}
  else if(e.source_ref!==null||(e.checked_on!==null&&(!day(e.checked_on)||e.checked_on>asOf)))return null;
  out.push(Object.freeze({id:e.id,status,label:e.label,source_ref:e.source_ref as string|null,checked_on:e.checked_on as string|null}));
 }
 return out;
}
function evidenceBasis(v:Record<string,unknown>,evidence:readonly PlannerEvidence[]){
 const refs=uniqueList(v.evidence_refs,8,token),unknowns=uniqueList(v.unknowns,8,(x):x is string=>text(x,220));
 if(!refs||!unknowns||refs.some(id=>!evidence.some(e=>e.id===id))||
    (!refs.length&&!unknowns.length)||
    (!refs.some(id=>evidence.find(e=>e.id===id)?.status==="reviewed_source")&&!unknowns.length))return null;
 return {evidence_refs:Object.freeze(refs),unknowns:Object.freeze(unknowns)};
}
function hypothesis(v:unknown,evidence:readonly PlannerEvidence[]):PlannerHypothesis|null{
 const h=obj(v,["id","title","reason","evidence_refs","unknowns"]);
 if(!h||!token(h.id)||!text(h.title,100)||!text(h.reason,280))return null;
 const basis=evidenceBasis(h,evidence);return basis?Object.freeze({id:h.id,title:h.title,reason:h.reason,...basis}):null;
}
function task(v:unknown,evidence:readonly PlannerEvidence[]):PlannerTask|null{
 const t=obj(v,["id","title","reason","status","evidence_refs","unknowns"]);
 if(!t||!token(t.id)||!text(t.title,120)||!text(t.reason,280)||(t.status!=="ready_to_review"&&t.status!=="blocked"))return null;
 const basis=evidenceBasis(t,evidence);
 if(!basis||t.status==="blocked"&&!basis.unknowns.length)return null;
 return Object.freeze({id:t.id,title:t.title,reason:t.reason,status:t.status,...basis});
}
function interaction(v:unknown,evidence:readonly PlannerEvidence[],locale:PlannerLocale):PlannerInteraction|null{
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const k=Object.getOwnPropertyDescriptor(v,"kind");
 if(!k||!Object.hasOwn(k,"value"))return null;
 if(k.value==="question"){
  const q=obj(v,["kind","id","text"]);return q&&token(q.id)&&text(q.text,240)?Object.freeze({kind:"question",id:q.id,text:q.text}):null;
 }
 if(k.value==="options"){
  const d=obj(v,["kind","options"]);if(!d||!Array.isArray(d.options)||d.options.length<1||d.options.length>2)return null;
  const options:PlannerHypothesis[]=[];
  const normalized=(s:string)=>s.normalize("NFC").replace(/\s+/gu," ").trim().toLocaleLowerCase(locale);
  for(const raw of d.options){const p=hypothesis(raw,evidence);if(!p||options.some(o=>o.id===p.id||normalized(o.title)===normalized(p.title)))return null;options.push(p)}
  return Object.freeze({kind:"options",options:Object.freeze(options)});
 }
 if(k.value==="task"){const d=obj(v,["kind","task"]),t=d?task(d.task,evidence):null;return t?Object.freeze({kind:"task",task:t}):null}
 return null;
}

/** Reject unknown shapes, stale revisions, case switches, dangling evidence,
 * duplicate props and unbounded outputs. Never infer facts from narrative.
 * This is structural decoding only: an authenticated server must still bind
 * every factual/numerical claim, permission and recommendation to verified
 * evidence/current case, and enforce a single semantic question before this
 * proposed adapter can be mounted with actual model output. */
export function admitPlannerTurn(raw:unknown,locale:PlannerLocale,previous:PlannerTurn|null,seen:ReadonlySet<string>,snapshotDay:string):PlannerTurn|null {
 const r=obj(raw,["version","turn_id","case_ref","locale","stage","reply","evidence","unknowns","interaction"]);
 if(!r||r.version!=="founder-planner-ui-v1"||r.locale!==locale||!token(r.turn_id)||seen.has(r.turn_id)||
  typeof r.stage!=="string"||!(plannerStages as readonly string[]).includes(r.stage)||!text(r.reply,500))return null;
 const ref=caseRef(r.case_ref);
 if(!day(snapshotDay)||!ref||ref.as_of!==snapshotDay||seen.has("snapshot:"+ref.snapshot_id)||previous&&(ref.case_id!==previous.case_ref.case_id||ref.revision<previous.case_ref.revision||ref.snapshot_id===previous.case_ref.snapshot_id))return null;
 const evidence=evidenceList(r.evidence,snapshotDay),unknowns=uniqueList(r.unknowns,8,(v):v is string=>text(v,240));
 if(!evidence||!unknowns)return null;
 const act=interaction(r.interaction,evidence,locale);if(!act)return null;
 return Object.freeze({version:"founder-planner-ui-v1",turn_id:r.turn_id,case_ref:ref,locale,
   stage:r.stage as PlannerStage,reply:r.reply,evidence:Object.freeze(evidence),unknowns:Object.freeze(unknowns),interaction:act});
}
