import {lazy, Suspense, useLayoutEffect, useRef, useState} from "react";
import type {DiscoveryPacket, Topic} from "../../api/discoveryCompare";
const RemoteDiscovery=import.meta.env.VITE_ENABLE_REVIEWED_DISCOVERY_COMPARE==="true" ? lazy(()=>import("./RemoteDiscovery").then(m=>({default:m.RemoteDiscovery}))) : null;
import {discoveryRequirements, type Availability, type Readiness, type TrialConstraint, type TrialKind} from "../founder_decision/discovery-prerequisites";
import {RevisedDiscoveryTrial} from "./RevisedDiscoveryTrial";
import {trialBriefCopy} from "./trial-brief-copy";
import {discoveryComparisonCopy} from "./discovery-comparison-copy";
import type {ReviewLanguage} from "./review";

const fields = ["time","tools","person"] as const;
const routes = ["oneExample","guidedStep"] as const;
type Choice=Readonly<{kind: TrialKind;outcome:Outcome|null;reviewed:boolean}>;
type Draft = Readonly<{visit: object; phase: "closed"|"edit"|"compared"; answers: Availability;choice:Choice|null}>;
const fresh = (visit:object,phase:Draft["phase"]="closed"):Draft => ({
  visit, phase, choice:null, answers:{time:null, tools:null, person:null},
});
function isAnswer(value:string):value is Readiness {
  return value==="yes" || value==="no" || value==="unsure";
}
const outcomes={
  oneExample:["notTried","sampleMet","sampleMiss"],
  guidedStep:["notTried","noConversation","described","noneDescribed"],
} as const;
type Outcome=typeof outcomes[TrialKind][number];
const feedback={
  notTried:"afterNotTried",sampleMet:"afterSampleMet",sampleMiss:"afterSampleMiss",
  noConversation:"afterNoConversation",described:"afterDescribed",noneDescribed:"afterNoneDescribed",
} as const;
const id=(name:string)=>"reviewed-discovery-"+name;
export function ReviewedDiscoveryComparison({locale,visit,currentVisit,serviceToken}:{
  locale:ReviewLanguage;visit:object;currentVisit:()=>boolean;serviceToken?:string;
}){
  const words=discoveryComparisonCopy[locale],brief=trialBriefCopy[locale];
  const [draft,setDraft]=useState<Draft>(()=>fresh(visit));
  const active=useRef<Draft|null>(draft);
  useLayoutEffect(()=>{
    const initial=fresh(visit);active.current=initial;setDraft(initial);
    return ()=>{active.current=null;};
  },[visit]);
  const epoch=useRef(0);const inputs=useRef<Partial<Record<Topic,HTMLSelectElement>>>({});
  const visible=draft.visit===visit;
  function current(prior:Draft){return prior===active.current && prior.visit===visit && currentVisit() && prior===active.current;}
  function apply(prior:Draft,next:Draft){if(!current(prior))return;active.current=next;epoch.current++;setDraft(next);}
  function edit(field:TrialConstraint,v:string){if(v!==""&&!isAnswer(v))return;
    apply(draft,{...draft,phase:"edit",choice:null,answers:{...draft.answers,[field]:v||null}});}
  if(!visible)return null;
  if(draft.phase==="closed")return <button type="button" className="cf-utility min-h-[48px]" data-testid={id("open")}
    onClick={()=>apply(draft,fresh(visit,"edit"))}>{words.open}</button>;
  const short={time:words.timeShort,tools:words.toolsShort,person:words.personShort};
  function option(kind:TrialKind){
    const {requirements}=discoveryRequirements(kind,draft.answers);
    const status=requirements.some(r=>r.answer==="no")?"held":requirements.some(r=>r.answer!=="yes")?"unknown":"ready";
    return <article key={kind} data-testid={id(kind)} data-status={status}>
      <h4>{words[kind]}</h4><p>{words[status]}</p><ul>{requirements.map(r=>
        <li key={r.field}>{short[r.field]}: {r.answer ? words[r.answer] : words.unsure}</li>)}</ul>
      <p>{kind==="oneExample"?words.sampleLearn:words.talkLearn}</p>
      {status==="ready" && !draft.choice && <button type="button" className="cf-utility min-h-[48px]"
        data-testid={id("choose-"+kind)} onClick={()=>{
          if(draft.phase==="compared"&&!draft.choice&&!discoveryRequirements(kind,draft.answers).limiting)
            apply(draft,{...draft,choice:{kind,outcome:null,reviewed:false}});
        }}>{brief.choose}: {words[kind]}</button>}
    </article>;
  }
  const choice=draft.choice;
  const wireAnswer=(k:Topic)=>draft.answers[k]==="unsure"?"unknown":draft.answers[k] as "yes"|"no";
  const packet:DiscoveryPacket|null=draft.phase==="compared"&&fields.every(k=>isAnswer(draft.answers[k]??"")) ? {
    version:"discovery_compare_v1",purpose:"compare_no_spend_trials",confirmed:true,language:locale,
    time:wireAnswer("time"),tools:wireAnswer("tools"),person:wireAnswer("person"),
  }:null;
  const service=!!RemoteDiscovery && !!serviceToken;
  const intro={en:"Choose what is available. Compare privately here, or separately review three choices before sending them to Sahayak.",
    te:"ఏమున్నాయో ఎంచుకోండి. ఇక్కడే పోల్చుకోవచ్చు. సహాయక్‌కు పంపాలంటే మూడు ఎంపికలు విడిగా చూసి పంపండి.",
    hi:"क्या उपलब्ध है चुनें। तुलना यहीं रख सकते हैं, या अलग से तीन जवाब देखकर सहायक को भेज सकते हैं।"};
  function showBrief(c:Choice){
    const allowed:readonly Outcome[]=outcomes[c.kind];
    return <section aria-label={brief.selected} data-testid={id("brief")} data-kind={c.kind}>
      <h4>{brief.selected}: {words[c.kind]}</h4>
      <p>{c.kind==="oneExample"?brief.startSample:brief.startTalk}</p>
      <label>{brief.outcome}<select data-testid={id("outcome")} className="min-h-[48px] w-full" value={c.outcome??""}
        onChange={e=>{const v=e.currentTarget.value;const next=allowed.find(x=>x===v);
          if(v===""||next)apply(draft,{...draft,choice:{...c,outcome:next??null,reviewed:false}});}}>
        <option value="">{brief.pick}</option>{allowed.map(v=><option key={v} value={v}>{brief[v]}</option>)}
      </select></label>
      {!c.reviewed && <button type="button" className="cf-utility min-h-[48px]" data-testid={id("use-outcome")}
        disabled={!c.outcome} onClick={()=>{
          if(c.outcome&&allowed.includes(c.outcome))apply(draft,{...draft,choice:{...c,reviewed:true}});
        }}>{brief.save}</button>}
      {c.reviewed&&c.outcome&&<p role="status" data-testid={id("next-step")} data-observation={c.outcome}>{brief[feedback[c.outcome]]}</p>}
      {c.reviewed && (c.outcome==="sampleMet"||c.outcome==="sampleMiss"||c.outcome==="described"||c.outcome==="noneDescribed") &&
        <RevisedDiscoveryTrial key={c.outcome} locale={locale} prior={c.outcome} current={()=>current(draft)}/>}
      <p>{brief.boundary}</p><button type="button" className="cf-utility min-h-[48px]"
        data-testid={id("back")} onClick={()=>apply(draft,{...draft,choice:null})}>{brief.back}</button>
    </section>;
  }
  return <section data-testid={id("panel")} aria-label={words.title} className="space-y-3">
    <h3>{words.title}</h3><p>{service?intro[locale]:words.intro}</p>
    {fields.map(field=><label key={field} className="block">{words[field]}
      <select ref={el=>{if(el)inputs.current[field]=el;else delete inputs.current[field];}} className="min-h-[48px] w-full" data-testid={id(field)} value={draft.answers[field]??""}
        onChange={e=>edit(field,e.currentTarget.value)}>
        <option value="">{words.choose}</option>{(["yes","no","unsure"] as const).map(v=>
          <option key={v} value={v}>{words[v]}</option>)}
      </select></label>)}
    {draft.phase==="edit" && <button type="button" className="cf-utility min-h-[48px]" data-testid={id("compare")}
      disabled={fields.some(k=>!draft.answers[k])}
      onClick={()=>{if(fields.every(k=>draft.answers[k]))apply(draft,{...draft,phase:"compared"});}}>{words.compare}</button>}
    {draft.phase==="compared" && <div role="status" data-testid={id("result")}>{routes.map(option)}<p>{words.note}</p></div>}
    {packet && !choice && RemoteDiscovery && serviceToken && <Suspense fallback={null}><RemoteDiscovery key={epoch.current}
      packet={packet} token={serviceToken} current={()=>current(draft)} focusTopic={k=>{if(current(draft))inputs.current[k]?.focus();}}
      useTrial={r=>{const kind=r==="sample"?"oneExample":"guidedStep";
        if(current(draft)&&!discoveryRequirements(kind,draft.answers).limiting)apply(draft,{...draft,choice:{kind,outcome:null,reviewed:false}});}} /></Suspense>}
    {draft.phase==="compared" && choice && showBrief(choice)}
    <button type="button" className="cf-utility min-h-[48px]" data-testid={id("close")}
      onClick={()=>apply(draft,fresh(visit))}>{words.close}</button>
  </section>;
}
