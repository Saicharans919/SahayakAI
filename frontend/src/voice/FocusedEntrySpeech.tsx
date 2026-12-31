import {useLayoutEffect,useRef,useState} from "react";
import type {CanvasLocale} from "../features/founder_canvas/model";
import {focusedGuideCopy} from "../features/founder_local_journey/focused-guide-copy";
import {entryModes,type Mode} from "../features/founder_local_journey/model";
import {OpeningPhraseReview} from "./OpeningPhraseReview";

const tags={en:"en-IN",te:"te-IN",hi:"hi-IN"} as const;
const labels={
 en:{listen:"Listen to the three choices",stop:"Stop reading",unavailable:"No matching voice is ready on this device. Choose a button instead.",busy:"Other audio is playing. Try again later."},
 te:{listen:"మూడు ఎంపికలు వినండి",stop:"చదవడం ఆపండి",unavailable:"ఈ పరికరంలో ఈ భాషలో చదివి వినిపించే సదుపాయం లేదు. కింద బటన్ నొక్కండి.",busy:"మరో శబ్దం వస్తోంది. తర్వాత వినండి."},
 hi:{listen:"तीनों विकल्प सुनें",stop:"पढ़ना रोकें",unavailable:"इस डिवाइस पर इस भाषा में पढ़कर सुनाने की सुविधा तैयार नहीं है। नीचे बटन दबाएँ।",busy:"दूसरी आवाज़ चल रही है। बाद में सुनें।"}
} as const;
type Status="idle"|"playing"|"busy"|"unavailable";
type Job={synth:SpeechSynthesis;utterance:SpeechSynthesisUtterance;timer?:number};
type Props={locale:CanvasLocale;basis:object;commandReady:boolean;readReady:boolean;isCurrent:()=>boolean;onChoose:(mode:Mode)=>void;returnFocus:()=>void};

// The only spoken strings are the same closed, static labels rendered on
// the entry page. Never read a founder transcript, field, DOM or user data.
export function FocusedEntrySpeech({locale,basis,commandReady,readReady,isCurrent,onChoose,returnFocus}:Props){
 const [status,setStatus]=useState<Status>("idle"),[micBusy,setMicBusy]=useState(false);
 const mounted=useRef(false),host=useRef<HTMLDivElement>(null),job=useRef<Job|null>(null),mic=useRef(false);
 const current=useRef(isCurrent),renderFrame={},frame=useRef<object|null>(null);
 useLayoutEffect(()=>{current.current=isCurrent;frame.current=renderFrame;return()=>{frame.current=null;};});
 const permitted=()=>{try{return mounted.current&&!!host.current?.isConnected&&document.visibilityState==="visible"&&current.current();}catch{return false;}};
 const release=(cancel:boolean)=>{
   const j=job.current;if(!j)return;job.current=null;j.utterance.onend=null;j.utterance.onerror=null;
   if(j.timer!==undefined)window.clearTimeout(j.timer);
   if(cancel)try{j.synth.cancel();}catch{/* no alternative audio path */}
 };
 useLayoutEffect(()=>{
   mounted.current=true;mic.current=false;setMicBusy(false);setStatus("idle");
   const retire=()=>{frame.current=null;release(true);setStatus("idle");};
   const hidden=()=>{if(document.visibilityState!=="visible")retire();};
   document.addEventListener("visibilitychange",hidden);window.addEventListener("pagehide",retire);
   return()=>{mounted.current=false;release(true);document.removeEventListener("visibilitychange",hidden);window.removeEventListener("pagehide",retire);};
 },[basis,locale]);
 useLayoutEffect(()=>{if(job.current&&(!readReady||!permitted())){release(true);setStatus("idle");}});
 const onActivityChange=(busy:boolean)=>{if(!mounted.current)return;mic.current=busy;setMicBusy(busy);};
 const listen=()=>{
   if(frame.current!==renderFrame||!permitted()||!readReady||mic.current||job.current)return;
   try{
     if(window.isSecureContext!==true||window.top!==window.self||typeof window.SpeechSynthesisUtterance!=="function"){setStatus("unavailable");return;}
     const synth=window.speechSynthesis,tag=tags[locale];
     if(!synth||typeof synth.getVoices!=="function"||typeof synth.speak!=="function"||typeof synth.cancel!=="function"){setStatus("unavailable");return;}
     if(synth.speaking||synth.pending||synth.paused){setStatus("busy");return;}
     const localVoice=synth.getVoices().find(v=>v?.localService===true&&typeof v.lang==="string"&&v.lang.toLowerCase()===tag.toLowerCase());
     if(!localVoice){setStatus("unavailable");return;}
     const copy=focusedGuideCopy(locale);
     // The ordering is shared with the actual three mode buttons.
     const utterance=new window.SpeechSynthesisUtterance([copy.modeTitle,...entryModes.map(m=>copy.modes[m])].join(". "));
     utterance.lang=tag;utterance.voice=localVoice;
     if(utterance.voice!==localVoice||utterance.lang!==tag||localVoice.localService!==true||!permitted()||mic.current){setStatus("unavailable");return;}
     const j:Job={synth,utterance};job.current=j;
     const finish=(next:Status)=>{if(job.current!==j)return;release(false);setStatus(next);};
     utterance.onend=()=>finish("idle");utterance.onerror=()=>finish("unavailable");
     j.timer=window.setTimeout(()=>{if(job.current===j){release(true);setStatus("unavailable");}},30000);
     setStatus("playing");synth.speak(utterance);
   }catch{release(true);setStatus("unavailable");}
 };
 const words=labels[locale],shown=job.current;
 // While reading, no microphone component is mounted. The same-turn
 // isCurrent guard rejects a retained consent action even before commit.
 return <div ref={host} className="space-y-2" data-testid="focused-entry-speech">
   {readReady&&<button type="button" data-testid={status==="playing"?"entry-read-stop":"entry-read-listen"}
     disabled={micBusy} className="cf-utility min-h-[48px] min-w-[48px]"
     onClick={status==="playing"?()=>{if(frame.current===renderFrame&&shown&&job.current===shown){release(true);setStatus("idle");}}:listen}>
     {status==="playing"?words.stop:words.listen}
   </button>}
   {(status==="unavailable"||status==="busy")&&<p role="status" data-testid="entry-read-status">{words[status]}</p>}
   {commandReady&&status!=="playing"&&<OpeningPhraseReview initialIntentReady allowPhrase={false}
     locale={locale} audience="adult" allowed basis={basis} isCurrent={()=>isCurrent()&&!job.current}
     onActivityChange={onActivityChange}
     intents={{labels:focusedGuideCopy(locale).modes,returnFocus,choose:onChoose}} onUse={()=>{}}/>}
 </div>;
}
