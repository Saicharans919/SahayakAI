import {useLayoutEffect,useReducer,useRef,useState} from "react";
import type {CanvasLocale} from "../features/founder_canvas/model";
import type {TrialRationale} from "../features/founder_local_journey/private-trial-rationale";
import {focusedSpokenRationale} from "./focusedSpokenRationale";
import {privateTrialCopy} from "../features/founder_local_journey/private-trial-rationale-copy";

const tags={en:"en-IN",te:"te-IN",hi:"hi-IN"} as const;
const labels={
 en:{listen:"Listen to the reason and next step",stop:"Stop reading",unavailable:"No matching on-device voice is available. You can read the two lines above.",busy:"Other audio is playing. You can read the two lines above or try again later.",note:"This plays only the two lines above on this device. Your name, amounts and business details are not read out."},
 te:{listen:"కారణం, తర్వాతి పని వినండి",stop:"చదవడం ఆపండి",unavailable:"ఈ పరికరంలో ఈ భాషకు సరైన గొంతు లేదు. పైన ఉన్న రెండు వాక్యాలు చదవవచ్చు.",busy:"మరో శబ్దం వస్తోంది. పైన ఉన్న రెండు వాక్యాలు చదవండి లేదా తర్వాత ప్రయత్నించండి.",note:"ఈ పరికరంలో పైన ఉన్న రెండు వాక్యాలు మాత్రమే వినిపిస్తాయి. మీ పేరు, డబ్బు వివరాలు, వ్యాపార వివరాలు చదవదు."},
 hi:{listen:"वजह और अगला कदम सुनें",stop:"पढ़ना रोकें",unavailable:"इस डिवाइस पर इस भाषा की आवाज़ नहीं मिली। ऊपर की दो पंक्तियाँ पढ़ सकते हैं।",busy:"दूसरी आवाज़ चल रही है। ऊपर की दो पंक्तियाँ पढ़ें या बाद में कोशिश करें।",note:"इस डिवाइस पर सिर्फ़ ऊपर की दो पंक्तियाँ पढ़ी जाएँगी। आपका नाम, रकम और कारोबार का ब्योरा नहीं पढ़ा जाएगा।"}
} as const;
type State="idle"|"playing"|"unavailable"|"busy";
type Job={synth:SpeechSynthesis;utterance:SpeechSynthesisUtterance;timer?:number};
// Accept closed, local rationale codes only; never read the DOM, founder text, or monetary values to choose spoken content.
export function DecisionReadAloud({locale,reason,next,basis,current,inline=false}:{inline?:boolean;locale:CanvasLocale;reason:TrialRationale["reason"];next:TrialRationale["next"];basis:number;current:()=>boolean}){
 const [state,set]=useState<State>("idle"),host=useRef<HTMLDivElement>(null),job=useRef<Job|null>(null),generation=useRef(0),ready=useRef(false);
 const [,retireView]=useReducer((n:number)=>n+1,0),pageActive=useRef(true);
 const latest=useRef(current);useLayoutEffect(()=>{latest.current=current;});
 const can=()=>{try{return ready.current&&pageActive.current&&latest.current()&&document.visibilityState!=="hidden"&&(inline?!!host.current?.isConnected&&!host.current.closest("details:not([open])"):host.current?.closest("details")?.open===true);}catch{return false;}};
 function detach(j:Job){j.utterance.onend=null;j.utterance.onerror=null;if(j.timer!==undefined)window.clearTimeout(j.timer);}
 function release(cancel:boolean){const j=job.current;if(!j)return;job.current=null;detach(j);if(cancel)try{j.synth.cancel();}catch{/* no alternate transport */}}
 useLayoutEffect(()=>{
   ready.current=true;generation.current++;set("idle");
   const stop=()=>{generation.current++;thisFrame.current=null;release(true);set("idle");retireView();};
   const pageHide=()=>{pageActive.current=false;stop();},pageShow=()=>{pageActive.current=true;};
   const hide=()=>{if(document.visibilityState==="hidden")stop();};
   const disclosure=host.current?.closest("details");const toggle=()=>{if(!disclosure?.open)stop();};
   window.addEventListener("pagehide",pageHide);window.addEventListener("pageshow",pageShow);document.addEventListener("visibilitychange",hide);disclosure?.addEventListener("toggle",toggle);
   return ()=>{ready.current=false;generation.current++;release(true);window.removeEventListener("pagehide",pageHide);window.removeEventListener("pageshow",pageShow);document.removeEventListener("visibilitychange",hide);disclosure?.removeEventListener("toggle",toggle);};
 },[basis,locale,reason,next,inline]);
 useLayoutEffect(()=>{if(job.current&&!can()){generation.current++;release(true);set("idle");}});
 const thisFrame=useRef<{basis:number;locale:CanvasLocale;reason:TrialRationale["reason"];next:TrialRationale["next"]}|null>(null);
 const frame={basis,locale,reason,next};
 useLayoutEffect(()=>{thisFrame.current=frame;return()=>{thisFrame.current=null;};});
 function listen(){
   if(thisFrame.current!==frame||!can()||job.current)return;
   try{
     if(window.isSecureContext!==true||window.top!==window.self||typeof window.SpeechSynthesisUtterance!=="function"){set("unavailable");return;}
     const synth=window.speechSynthesis,tag=tags[locale];
     if(!synth||typeof synth.getVoices!=="function"||typeof synth.speak!=="function"||typeof synth.cancel!=="function"){set("unavailable");return;}
     if(synth.speaking||synth.pending||synth.paused){set("busy");return;}
     const v=synth.getVoices().find(v=>v?.localService===true&&typeof v.lang==="string"&&v.lang.toLowerCase()===tag.toLowerCase());
     if(!v){set("unavailable");return;}
     const copy=inline?focusedSpokenRationale[locale]:privateTrialCopy[locale],u=new window.SpeechSynthesisUtterance(copy.reasons[reason]+" "+copy.steps[next]);
     u.lang=tag;u.voice=v;if(u.voice!==v||u.lang!==tag||v.localService!==true||!can()) {set("unavailable");return;}
     const j:Job={synth,utterance:u},epoch=++generation.current;job.current=j;
     const finish=(status:State)=>{if(job.current!==j||epoch!==generation.current)return;release(false);set(status);};
     u.onend=()=>finish("idle");u.onerror=()=>finish("unavailable");
     j.timer=window.setTimeout(()=>{if(job.current===j){generation.current++;release(true);set("unavailable");}},30000);
     set("playing");synth.speak(u);
   }catch{release(true);set("unavailable");}
 }
 const t=labels[locale],shownJob=job.current;
 return <div ref={host} className="space-y-1" data-testid="decision-read-aloud">
   {inline&&<><p className="font-semibold" data-testid="focused-read-reason">{focusedSpokenRationale[locale].reasons[reason]}</p><p data-testid="focused-read-next">{focusedSpokenRationale[locale].steps[next]}</p></>}
   <p className="text-sm">{t.note}</p><button type="button" data-testid={state==="playing"?"decision-read-stop":"decision-read-listen"} className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 font-semibold"
    onClick={state==="playing"?()=>{if(thisFrame.current===frame&&shownJob&&job.current===shownJob){generation.current++;release(true);set("idle");}}:listen}>{state==="playing"?t.stop:t.listen}</button>
   {(state==="unavailable"||state==="busy")&&<p role="status" data-testid="decision-read-status">{t[state]}</p>}
 </div>;
}
