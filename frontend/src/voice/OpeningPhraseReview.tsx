import { useLayoutEffect, useRef, useState } from "react";
import { acceptedOpening, beginLocalPhrase, browserVoiceHost, localPhraseAvailable, type LocalTake, type VoiceHost } from "./openingPhraseLocal";
import type { CanvasLocale } from "../features/founder_canvas/model";
import {commandCopy,commandExamples,matchSpokenIntent} from "./closedIntent";
import type {Mode} from "../features/founder_local_journey/model";
import { caseTextLimits } from "../features/founder_local_journey/case-packet";

const copy = {
  en:{offer:"Speak instead of typing",help:"You can keep typing. Voice works only if this language is already on your device. Nothing is sent from this voice check.",check:"Check my device",ask:"Ready on this device. May SahayakAI use the microphone for this one sentence? You can change the words before using them.",start:"Allow mic and speak once",wait:"Checking this device…",listening:"Listening to one sentence.",finish:"Finish speaking",use:"Use these words",review:"Check or edit what you said",discard:"Discard and type",again:"Record again",no:"Voice isn’t available here. Type your words instead.",bad:"That sentence couldn’t be used. Try again without private details, or type instead."},
  te:{offer:"టైప్ చేయకుండా చెప్పండి",help:"టైప్ చేయవచ్చు. ఈ భాష మీ పరికరంలో ముందే ఉంటేనే మాట్లాడవచ్చు. ఈ తనిఖీ నుంచి ఏదీ బయటకు పంపం.",check:"నా పరికరంలో చూసుకోండి",ask:"ఈ ఒక్క వాక్యం గుర్తించడానికి మైక్‌ని వాడొచ్చా? మీ మాటలు ఈ ఫోన్‌లోనే గుర్తిస్తాం; బయటికి పంపం. చెప్పిన మాటలు చూసి, సరిచేసి, మీరు ఒప్పుకుంటేనే వాడతాం.",start:"మైక్ అనుమతించి ఒకసారి మాట్లాడండి",wait:"పరికరంలో చూస్తున్నాం…",listening:"ఒక వాక్యం చెప్పండి.",finish:"చెప్పడం అయింది",use:"ఈ మాటలు వాడండి",review:"మీ మాటలు చూసి సరిచేయండి",discard:"తీసేసి టైప్ చేస్తాను",again:"మళ్లీ చెబుతాను",no:"ఇక్కడ మాట్లాడే సదుపాయం లేదు. మీ మాటలు టైప్ చేయండి.",bad:"ఈ మాటలు వాడలేము. వ్యక్తిగత వివరాలు లేకుండా మళ్లీ చెప్పండి లేదా టైప్ చేయండి."},
  hi:{offer:"टाइप करने की जगह बोलें",help:"आप टाइप भी कर सकते हैं। बोलना तभी चलेगा जब यह भाषा आपके डिवाइस पर पहले से हो। इस जाँच से कुछ बाहर नहीं भेजा जाता।",check:"मेरे डिवाइस पर जाँचें",ask:"सिर्फ़ इस एक वाक्य के लिए माइक इस्तेमाल करें? आवाज़ इसी फ़ोन में समझी जाएगी, बाहर नहीं भेजेंगे। लिखे हुए शब्द देखकर ठीक करें; आपकी मंज़ूरी के बाद ही इस्तेमाल होगा।",start:"माइक की अनुमति देकर एक बार बोलें",wait:"डिवाइस पर जाँच हो रही है…",listening:"एक वाक्य बोलें।",finish:"बोलना पूरा हुआ",use:"ये शब्द इस्तेमाल करें",review:"अपने शब्द जाँचें या बदलें",discard:"हटाकर टाइप करें",again:"फिर से बोलें",no:"यहाँ बोलने की सुविधा उपलब्ध नहीं है। अपने शब्द टाइप करें।",bad:"यह वाक्य इस्तेमाल नहीं हो सका। निजी जानकारी के बिना फिर बोलें या टाइप करें।"}
} as const;
type Stage="off"|"intro"|"checking"|"ready"|"starting"|"recording"|"finishing"|"review"|"no"|"bad";
type View={stage:Stage;words:string;basis:object;locale:CanvasLocale};
type Props={ locale:CanvasLocale; audience:"adult"|"child"|"unknown"; allowed:boolean; basis:object; onUse:(s:string)=>void; isCurrent?:()=>boolean; onReturnToTyping?:()=>void; allowPhrase?:boolean; localQuality?:"command"|"dictation"; initialIntentReady?:boolean; onActivityChange?:(busy:boolean)=>void; fieldReview?:{id:string;prefix?:string;suggestion?:(value:string)=>string|null;limit:number;label:string;invalid:string;accept:(value:unknown)=>string|null}; intents?:{labels:Record<Mode,string>;choose:(mode:Mode)=>void;returnFocus?:()=>void}; host?:VoiceHost };
export function OpeningPhraseReview({locale,audience,allowed,basis,onUse,isCurrent,onReturnToTyping,allowPhrase=true,localQuality="command",initialIntentReady=false,onActivityChange,fieldReview,intents,host=browserVoiceHost}:Props) {
 const c=copy[locale], [v,render]=useState<View>({stage:"off",words:"",basis,locale}), current=useRef(v);
 const purpose=useRef<"phrase"|"intent">(initialIntentReady?"intent":"phrase");
 const panel=useRef<HTMLElement>(null),focusStages=useRef<Stage[]>([]);
 const active=useRef(false), controller=useRef<AbortController|null>(null), take=useRef<LocalTake|null>(null);
 const checkBasis=(f?:()=>boolean)=>{try{return !f||f()===true;}catch{return false;}};
 const hasIntents=!!intents;
 const permitted=allowed&&audience==="adult"&&(allowPhrase||hasIntents)&&checkBasis(isCurrent);
 const live=useRef(isCurrent);useLayoutEffect(()=>{live.current=isCurrent;},[isCurrent]);
 const validNow=()=>checkBasis(live.current);
 const activity=useRef(onActivityChange);useLayoutEffect(()=>{activity.current=onActivityChange;},[onActivityChange]);
 const set=(stage:Stage,words="")=>{const next={stage,words,basis,locale};current.current=next;render(next);
   activity.current?.(stage==="checking"||stage==="starting"||stage==="recording"||stage==="finishing"||stage==="review");};
 const dispose=()=>{controller.current?.abort();controller.current=null;take.current?.discard();take.current=null;};
 useLayoutEffect(()=>{
   active.current=permitted;focusStages.current=fieldReview?["intro"]:[];dispose();purpose.current=initialIntentReady?"intent":"phrase";set(initialIntentReady&&hasIntents?"ready":fieldReview?"intro":"off");
   const retire=()=>{focusStages.current=[];dispose();set("off");};
   const leftPanel=(event:FocusEvent)=>{if(event.target instanceof Node&&!panel.current?.contains(event.target))focusStages.current=[];};
   const hide=()=>{if(document.visibilityState!=="visible")retire();};
   document.addEventListener("focusin",leftPanel);document.addEventListener("visibilitychange",hide);window.addEventListener("pagehide",retire);
   return ()=>{active.current=false;focusStages.current=[];dispose();activity.current?.(false);document.removeEventListener("focusin",leftPanel);document.removeEventListener("visibilitychange",hide);window.removeEventListener("pagehide",retire);};
 },[basis,locale,permitted,host,allowPhrase,hasIntents,fieldReview?.id,initialIntentReady]);
 const ok=()=>!!(active.current && permitted && current.current===v && v.basis===basis && v.locale===locale &&
   document.visibilityState==="visible" && validNow());
 const context=(signal:AbortSignal)=>({audience,policy:"allowed" as const,consent:"granted" as const,locale:({en:"en-IN",te:"te-IN",hi:"hi-IN"} as const)[locale],quality:purpose.current==="intent"?"command" as const:localQuality,signal});
 async function check(){
   if(!ok())return;focusStages.current=["ready","no"];dispose();const ctl=new AbortController();controller.current=ctl;set("checking");
   const ready=await localPhraseAvailable(context(ctl.signal),()=>validNow()?host():{secure:false,foreground:false,policy:false});
   if(active.current && controller.current===ctl&&!ctl.signal.aborted)set(ready?"ready":"no");
 }
 async function start(){
   if(!ok()||v.stage!=="ready")return;focusStages.current=["recording","review","bad","no"];dispose();const ctl=new AbortController();controller.current=ctl;set("starting");
   const session=await beginLocalPhrase(context(ctl.signal),words=>{
     if(!active.current || controller.current!==ctl || ctl.signal.aborted || !validNow())return;
     take.current=null;set(words?"review":"bad",words??"");
   },()=>validNow()?host():{secure:false,foreground:false,policy:false});
   if(!active.current||controller.current!==ctl||ctl.signal.aborted){session?.discard();return;}
   if(current.current.stage!=="starting")return;
   if(!session){set("no");return;}take.current=session;set("recording");
 }
 const discard=()=>{if(!ok())return;focusStages.current=[];dispose();set("off");if(purpose.current==="intent")intents?.returnFocus?.();else onReturnToTyping?.();};
 const stage=v.basis===basis&&v.locale===locale?v.stage:"off";
 useLayoutEffect(()=>{
   if(!permitted||!active.current||!validNow()||!focusStages.current.includes(stage))return;
   if(document.activeElement!==document.body&&!panel.current?.contains(document.activeElement)){focusStages.current=[];return;}
   const target=({intro:"check",ready:"consent",recording:"finish",review:"preview",bad:"again",no:"discard"} as Partial<Record<Stage,string>>)[stage];
   focusStages.current=stage==="recording"?["review","bad"]:[];
   if(target)panel.current?.querySelector<HTMLElement>('[data-testid="'+(purpose.current==="intent"?"intent-voice-":fieldReview?(fieldReview.prefix??"field-voice-"):"opening-voice-")+target+'"]')?.focus();
 },[stage,basis,locale,permitted]);
 if(!permitted)return null;
 const cc=commandCopy[locale],intent=purpose.current==="intent",prefix=intent?"intent-voice-":fieldReview?(fieldReview.prefix??"field-voice-"):"opening-voice-";
 const usable=fieldReview?fieldReview.accept(v.words):acceptedOpening(v.words);
 const match=intent&&intents&&stage==="review"?matchSpokenIntent(locale,v.words):null;
 const button=(id:string,label:string,action:()=>void,explicitPrefix=prefix)=><button type="button" data-testid={explicitPrefix+id} className="min-h-[48px] min-w-[48px] rounded-xl border border-borderStrong px-3 py-2" onClick={action}>{label}</button>;
 return <section ref={panel} aria-label={c.offer} className="space-y-2">
   {stage==="off"?<div className="flex flex-wrap gap-2">
       {intents&&button("open",cc.open,()=>{if(ok()){purpose.current="intent";focusStages.current=["intro"];set("intro");}},"intent-voice-")}
       {allowPhrase&&button("open",c.offer,()=>{if(ok()){purpose.current="phrase";focusStages.current=["intro"];set("intro");}},fieldReview?(fieldReview.prefix??"field-voice-"):"opening-voice-")}
     </div>:<>
     {intent&&<div data-testid="intent-voice-examples"><p>{cc.instruction}</p><ul>{commandExamples(locale).map(e=><li key={e}>{e}</li>)}</ul></div>}
     <p role="status">{stage==="intro"?c.help:stage==="checking"||stage==="starting"?c.wait:stage==="ready"?c.ask:
       stage==="recording"||stage==="finishing"?c.listening:stage==="no"?c.no:stage==="bad"?c.bad:c.review}</p>
     {stage==="intro"&&button("check",c.check,()=>void check())}
     {stage==="ready"&&button("consent",c.start,()=>void start())}
     {stage==="recording"&&button("finish",c.finish,()=>{if(ok()){focusStages.current=["review","bad"];set("finishing");take.current?.finish();}})}
     {stage==="review"&&<><label><span className="block">{c.review}</span><textarea maxLength={fieldReview?.limit??caseTextLimits.offer} rows={2} value={v.words}
       autoComplete="off" spellCheck={false} data-testid={prefix+"preview"} onChange={e=>{if(ok()){const s=e.currentTarget.value;
         if(s&&!acceptedOpening(s)){dispose();set("bad");}else set("review",s);}}}/></label>
       {fieldReview?.suggestion?.(v.words)&&<p role="status" data-testid={prefix+"match"}>{fieldReview.suggestion(v.words)}</p>}
       {intent&&intents?<div role="status" data-testid="intent-voice-match">{match?<><p>{cc.choice}: <strong>{intents.labels[match]}</strong></p>
         {button("use",cc.confirm,()=>{if(!ok()||matchSpokenIntent(locale,v.words)!==match)return;dispose();set("off");intents.choose(match);})}</>:<p>{cc.noMatch}</p>}</div>:
         allowPhrase&&usable?button("use",fieldReview?.label??c.use,()=>{if(!ok())return;const words=fieldReview?fieldReview.accept(v.words):acceptedOpening(v.words);dispose();set("off");if(words)onUse(words);}):fieldReview&&v.words?<p role="status">{fieldReview.invalid}</p>:null}</>}
     {(stage==="review"||stage==="bad")&&button("again",c.again,()=>{if(ok()){focusStages.current=["intro"];dispose();set("intro");}})}
     {button("discard",c.discard,discard)}
   </>}
 </section>;
}
