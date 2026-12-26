import {useLayoutEffect,useRef,useState} from "react";
import type {ReviewLanguage} from "./review";
import {revisedDiscoveryCopy} from "./revised-discovery-copy";
import {trialBriefCopy} from "./trial-brief-copy";

export type PriorObservation="sampleMet"|"sampleMiss"|"described"|"noneDescribed";
const options={
  sampleMet:["onePart","repeat"],sampleMiss:["onePart","repeat"],
  described:["workaround","longest"],noneDescribed:["example","longest"],
} as const;
type Change=typeof options[PriorObservation][number];
const plan={onePart:"onePartPlan",repeat:"repeatPlan",workaround:"workaroundPlan",longest:"longestPlan",example:"examplePlan"} as const;
const outcomes={sample:["noAttempt","samplePass","sampleFail"],talk:["noAttempt","account","unclear"]} as const;
type FreshOutcome=typeof outcomes[keyof typeof outcomes][number];
type Draft=Readonly<{phase:"closed"|"editing"|"preview"|"active";change:Change|null;confirmed:boolean;
  outcome:FreshOutcome|null;reported:boolean}>;
const blank=(phase:Draft["phase"]="closed"):Draft=>({phase,change:null,confirmed:false,outcome:null,reported:false});
const id=(name:string)=>"reviewed-revised-"+name;
const btn="cf-utility min-h-[48px]";
export function RevisedDiscoveryTrial({locale,prior,current}:{
  locale:ReviewLanguage;prior:PriorObservation;current:()=>boolean;
}){
  const words=revisedDiscoveryCopy[locale],brief=trialBriefCopy[locale];
  const sample=prior==="sampleMet"||prior==="sampleMiss";
  const allowed:readonly Change[]=options[prior], answers:readonly FreshOutcome[]=outcomes[sample?"sample":"talk"];
  const [draft,setDraft]=useState<Draft>(()=>blank());
  const active=useRef<Draft|null>(draft);
  useLayoutEffect(()=>{const first=blank();active.current=first;setDraft(first);return()=>{active.current=null;};},[prior,locale]);
  function apply(next:Draft){if(active.current===draft&&current()&&active.current===draft){active.current=next;setDraft(next);}}
  if(draft.phase==="closed")return <button type="button" data-testid={id("open")} className={btn}
    onClick={()=>apply(blank("editing"))}>{words.open}</button>;
  return <section aria-label={words.change} data-testid={id("panel")} className="space-y-2">
    <p>{words.observation}: {brief[prior]}</p><p>{words.was}: {sample?words.sampleWas:words.talkWas}</p>
    {draft.phase==="editing" && <>
      <label>{words.change}<select data-testid={id("change")} className="min-h-[48px] w-full" value={draft.change??""}
        onChange={e=>{const v=e.currentTarget.value,selected=allowed.find(x=>x===v);
          if(!v||selected)apply({...blank("editing"),change:selected??null});}}>
        <option value="">{words.choose}</option>{allowed.map(x=><option key={x} value={x}>{words[x]}</option>)}
      </select></label>
      <label><input type="checkbox" data-testid={id("capacity")} disabled={!draft.change}
        checked={draft.confirmed} onChange={e=>{if(draft.change)apply({...draft,confirmed:e.currentTarget.checked});}}/>
        {sample?words.sampleResources:words.talkResources}</label>
      <button type="button" data-testid={id("preview")} className={btn} disabled={!draft.change||!draft.confirmed}
        onClick={()=>{if(draft.confirmed&&draft.change&&allowed.includes(draft.change))apply({...draft,phase:"preview"});}}>{words.preview}</button>
    </>}
    {draft.change && (draft.phase==="preview"||draft.phase==="active") && <>
      <h5>{draft.phase==="preview"?words.newPlan:words.active}</h5><p data-testid={id("instruction")} data-change={draft.change}>{words[plan[draft.change]]}</p>
      {draft.phase==="preview" && <button type="button" data-testid={id("adopt")} className={btn}
        onClick={()=>{if(draft.confirmed&&draft.change)apply({...draft,phase:"active",outcome:null,reported:false});}}>{words.use}</button>}
      {draft.phase==="active" && <>
        {!draft.reported && <p data-testid={id("unknown")}>{words.unknown}</p>}
        <label>{words.question}<select data-testid={id("outcome")} className="min-h-[48px] w-full"
          value={draft.outcome??""} onChange={e=>{const v=e.currentTarget.value,selected=answers.find(x=>x===v);
            if(!v||selected)apply({...draft,outcome:selected??null,reported:false});}}>
          <option value="">{brief.pick}</option>{answers.map(x=><option key={x} value={x}>{words[x]}</option>)}
        </select></label>
        {!draft.reported && <button type="button" data-testid={id("record")} className={btn} disabled={!draft.outcome}
          onClick={()=>{if(draft.outcome&&answers.includes(draft.outcome))apply({...draft,reported:true});}}>{words.review}</button>}
        {draft.reported&&draft.outcome && <p role="status" data-testid={id("reported")} data-outcome={draft.outcome}>
          {words[draft.outcome]}. {words.notProof}</p>}
      </>}
      <button type="button" data-testid={id("edit")} className={btn}
        onClick={()=>apply({...blank("editing"),change:draft.change})}>{words.edit}</button>
    </>}
    <button type="button" data-testid={id("close")} className={btn} onClick={()=>apply(blank())}>{words.close}</button>
  </section>;
}
