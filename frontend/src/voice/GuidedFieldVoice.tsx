import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import type {RefObject} from "react";
import {IntakeMoveReview} from "./IntakeMoveReview";
import {intakeMoveCopy,type IntakeMove,type IntakePosition} from "./intakeNavigation";
import type {CanvasLocale} from "../features/founder_canvas/model";
import {caseTextLimits,isPlaceRole,safeCaseText,type CaseTextField} from "../features/founder_local_journey/case-packet";
import {OpeningPhraseReview} from "./OpeningPhraseReview";
export type SpokenSlot={id:CaseTextField;label:string};
type Props={localDictation?:boolean;allowNavigation?:boolean;locale:CanvasLocale;basis:object;slots:readonly SpokenSlot[];isCurrent:()=>boolean;onUse:(slot:CaseTextField,words:string)=>void;onReturn:()=>void;navigation:{anchor:RefObject<HTMLDivElement>;step:IntakePosition;forward:boolean;onMove:(move:IntakeMove)=>void}};
const c={
 en:["Speak a detail","Which blank field do you want to fill?","Field","Use these words for","These words can’t be used for this field. Edit them or type instead.","Choose a different field","Close"],
 te:["ఒక వివరాన్ని చెప్పండి","ఏ ఖాళీ వివరాన్ని నింపాలి?","వివరం","ఈ మాటలను ఇక్కడ పెట్టండి","ఈ మాటలు ఈ వివరానికి సరిపోవు. మార్చండి లేదా టైప్ చేయండి.","వేరే వివరాన్ని ఎంచుకోండి","మూసివేయండి"],
 hi:["एक जानकारी बोलें","कौन-सी खाली जगह भरनी है?","जानकारी","ये शब्द यहाँ रखें","ये शब्द इस जगह नहीं रखे जा सकते। इन्हें बदलें या टाइप करें।","दूसरी जानकारी चुनें","बंद करें"]
} as const;
export function validFieldWords(id:CaseTextField,raw:unknown):string|null{
 if(!Object.prototype.hasOwnProperty.call(caseTextLimits,id)||typeof raw!=="string"||!raw.trim()||raw.length>caseTextLimits[id])return null;
 // Money/quantities are never transcribed into numeric fields. A place or unit needs a name,
 // not a standalone count, amount, or identifier.
 if((id==="unit"||isPlaceRole(id))&&(!/\p{L}/u.test(raw)||/[₹$€£]/u.test(raw)))return null;
 const result=safeCaseText(id,raw);return result.ok&&result.value?result.value:null;
}
export function GuidedFieldVoice({locale,basis,slots,isCurrent,onUse,onReturn,navigation,localDictation=false,allowNavigation=true}:Props){
 const [view,setView]=useState<{basis:object;open:boolean;slot:CaseTextField|"navigation"|null}>({basis,open:false,slot:null});
 const live=useRef(view),panel=useRef<HTMLElement>(null),opener=useRef<HTMLButtonElement>(null);
 useLayoutEffect(()=>{live.current=view;return()=>{if(live.current===view)live.current={basis,slot:null,open:false};};},[view,basis]);
 const disclosureCheck=useRef<()=>boolean>(()=>true);
 const caseCurrent=()=>live.current===view&&basis===view.basis&&isCurrent()&&document.visibilityState==="visible";
 const current=()=>caseCurrent()&&!!panel.current?.isConnected&&!panel.current.closest("details:not([open])")&&disclosureCheck.current();
 const [anchor,setAnchor]=useState<HTMLDivElement|null>(null);useEffect(()=>{setAnchor(navigation.anchor.current);},[navigation.anchor]);
 const change=(open:boolean,slot:CaseTextField|"navigation"|null)=>{const next={basis,open,slot};live.current=next;setView(next);};
 // Native details remains mounted when collapsed. Discard the take even if it
 // closes and reopens before the browser dispatches its coalesced toggle event.
 useLayoutEffect(()=>{
  const disclosure=panel.current?.closest("details");
  if(!view.open||view.slot==="navigation"||!disclosure)return;
  let revoked=false;const retire=()=>{if(live.current===view)change(false,null);};
  const lost=(rows:MutationRecord[])=>!disclosure.open||rows.some(row=>row.oldValue!==null);
  const observer=new MutationObserver(rows=>{if(lost(rows)){revoked=true;retire();}});
  observer.observe(disclosure,{attributes:true,attributeOldValue:true,attributeFilter:["open"]});
  const check=()=>{if(!revoked&&lost(observer.takeRecords())){revoked=true;queueMicrotask(retire);}return !revoked;};
  const onToggle=()=>{if(!check())retire();};disclosureCheck.current=check;
  disclosure.addEventListener("toggle",onToggle);
  return()=>{observer.disconnect();disclosure.removeEventListener("toggle",onToggle);if(disclosureCheck.current===check)disclosureCheck.current=()=>true;};
 },[view]);
 const navigating=view.basis===basis&&view.open&&view.slot==="navigation";
 const active=!!slots.length&&view.basis===basis&&view.open&&!navigating;
 const target=active?slots.find(s=>s.id===view.slot):null,words=c[locale];
 const choose=(id:CaseTextField|null)=>{if(current())change(true,id);};
 useLayoutEffect(()=>{
  if(basis!==view.basis){change(false,null);return;}
  if(!view.open)return;
  const retire=()=>{if(live.current.open)change(false,null);};const onHidden=()=>{if(document.visibilityState==="hidden")retire();};
  window.addEventListener("pagehide",retire);document.addEventListener("visibilitychange",onHidden);return()=>{window.removeEventListener("pagehide",retire);document.removeEventListener("visibilitychange",onHidden);};
 },[basis,view.basis,view.open]);
 useLayoutEffect(()=>{if(active&&!target)panel.current?.querySelector<HTMLButtonElement>('[data-voice-slot]')?.focus();},[active,view.slot,target?.id]);
 const navCurrent=()=>caseCurrent()&&!!anchor?.isConnected;
 const nav=allowNavigation&&anchor&&createPortal(navigating?<IntakeMoveReview locale={locale} step={navigation.step} forward={navigation.forward} basis={view} isCurrent={navCurrent}
   onCancel={()=>{if(navCurrent()){change(false,null);onReturn();}}}
   onMove={move=>{if(!navCurrent())return;change(false,null);navigation.onMove(move);}}/>:
   <button type="button" className="cf-utility min-h-[48px]" data-testid="intake-voice-open" onClick={()=>{if(navCurrent())change(true,"navigation");}}>{intakeMoveCopy[locale].open}</button>,anchor);
 return <>{nav}{slots.length>0&&<section ref={panel} className="space-y-2" data-testid="guided-field-voice">
  {!active?<button ref={opener} type="button" className="cf-utility min-h-[48px]" data-testid="guided-field-voice-open"
    onClick={()=>{if(current())change(true,null);}}>{words[0]}</button>:<>
   {!target?<><p>{words[1]}</p><div className="flex flex-wrap gap-2">{slots.map(s=><button type="button" key={s.id} className="cf-utility min-h-[48px]" data-voice-slot={s.id} data-testid={"guided-field-voice-"+s.id} onClick={()=>choose(s.id)}>{s.label}</button>)}</div></>:<>
    <p data-testid="guided-field-voice-target"><strong>{words[2]}:</strong> {target.label}</p>
    <OpeningPhraseReview key={target.id} localQuality={localDictation?"dictation":"command"} locale={locale} audience="adult" allowed basis={view}
      fieldReview={{id:target.id,limit:caseTextLimits[target.id],label:words[3]+": "+target.label,invalid:words[4],accept:s=>validFieldWords(target.id,s)}}
      isCurrent={current} onReturnToTyping={()=>{if(current()){change(false,null);onReturn();}}}
      onUse={s=>{if(!current()||!slots.some(row=>row.id===target.id))return;const text=validFieldWords(target.id,s);if(!text)return;change(false,null);onUse(target.id,text);}}/>
    <button type="button" className="cf-utility min-h-[48px]" data-testid="guided-field-voice-retarget" onClick={()=>choose(null)}>{words[5]}</button></>}
   <button type="button" className="cf-utility min-h-[48px]" data-testid="guided-field-voice-close" onClick={()=>{if(current()){change(false,null);onReturn();}}}>{words[6]}</button>
  </>}
 </section>}</>;
}
