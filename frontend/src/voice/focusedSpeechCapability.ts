import {useEffect,useState} from "react";
import type {CanvasLocale} from "../features/founder_canvas/model";
import {browserVoiceHost,type VoiceHost} from "./openingPhraseLocal";
import {checkLocalAsrReadiness,type LocalAsrLocale} from "./localReadiness";

type Status="checking"|"available"|"downloadable"|"downloading"|"unavailable";
export type FocusedSpeechCapability=Readonly<{command:Status;dictation:Status;readAloud:boolean}>;
const empty:FocusedSpeechCapability={command:"unavailable",dictation:"unavailable",readAloud:false};
const tags:Record<CanvasLocale,LocalAsrLocale>={en:"en-IN",te:"te-IN",hi:"hi-IN"};
export const voiceCopy={
 en:{checking:"Checking whether voice is ready on this device…",downloadable:"Your device needs the language pack for voice commands. We won't install anything. Use the choices or type for now.",downloading:"Your device is still setting up this language. Use the choices or type for now.",unavailable:"This language isn't ready for local speech on this device. Use the choices or type.",commandOnly:"Voice can choose a path. Type your business details; local dictation isn't ready.",dictationOnly:"Use a button to choose a path. You can speak your business details on the next screens.",available:"Speak to choose a path, or use the buttons below.",detail:"Local speech is optional. Review the words before using them. No audio leaves this device.",readUnavailable:"A matching local voice is not ready; read the written next step instead."},
 te:{checking:"ఇక్కడ మాటలతో వాడగలమో చూస్తున్నాం…",downloadable:"మాటలతో వాడాలంటే ఈ పరికరంలో ఈ భాషకు సదుపాయం సిద్ధం చేయాలి. మేము ఏమీ డౌన్‌లోడ్ చేయము. ఇప్పటికి బటన్ నొక్కండి లేదా టైప్ చేయండి.",downloading:"మాటలతో వాడే సదుపాయం ఇంకా సిద్ధం కాలేదు. ఇప్పటికి నొక్కండి లేదా టైప్ చేయండి.",unavailable:"ఇక్కడ ఈ భాషలో మాట్లాడి వివరాలు చెప్పే సదుపాయం ఇంకా సిద్ధంగా లేదు. ఇప్పటికి నొక్కండి లేదా టైప్ చేయండి.",commandOnly:"మాటలతో దారి ఎంచుకోవచ్చు. వ్యాపార వివరాలు టైప్ చేయండి.",dictationOnly:"ముందు కింద బటన్ నొక్కి మీకు కావాల్సింది ఎంచుకోండి. తర్వాత మీ వ్యాపార వివరాలు మాటల్లో చెప్పొచ్చు.",available:"మాటలతో దారి ఎంచుకోండి. లేదా కింద బటన్ నొక్కండి.",detail:"మీ మాటలు చూసి సరైనవో కాదో చెప్పండి. ఆడియో ఈ పరికరాన్ని దాటి వెళ్లదు.",readUnavailable:"ఈ భాషలో చదివి వినిపించే గొంతు ఇక్కడ అందుబాటులో లేదు. కింద రాసిన మాటలు చూడండి."},
 hi:{checking:"देख रहे हैं कि यहाँ बोलकर चलाना मुमकिन है या नहीं…",downloadable:"इस डिवाइस पर इस भाषा को बोलकर इस्तेमाल करने की सुविधा अभी तैयार नहीं है। हम कुछ डाउनलोड नहीं करेंगे। अभी बटन दबाएँ या लिखें।",downloading:"यहाँ बोलने की सुविधा अभी तैयार नहीं है। बटन दबाएं या लिखें।",unavailable:"यहाँ इस भाषा में बोलकर जानकारी देने की सुविधा अभी तैयार नहीं है। बटन दबाएँ या लिखें।",commandOnly:"बोलकर विकल्प चुन सकते हैं। कारोबार की जानकारी लिखें।",dictationOnly:"पहले नीचे दिया बटन दबाकर रास्ता चुनें। आगे कारोबार की जानकारी बोल सकते हैं।",available:"बोलकर विकल्प चुनें, या नीचे दिए बटन दबाएं।",detail:"बोले हुए शब्द देखकर ही उपयोग करें। आपकी आवाज़ इस डिवाइस से बाहर नहीं जाएगी।",readUnavailable:"इस भाषा में पढ़कर सुनाने की आवाज़ यहाँ उपलब्ध नहीं है। लिखा हुआ अगला कदम देखें।"}
} as const;
function readingReady(locale:CanvasLocale){
 try{return window.isSecureContext===true&&window.top===window.self&&typeof window.SpeechSynthesisUtterance==="function"&&window.speechSynthesis.getVoices().some(v=>v.localService===true&&v.lang.toLowerCase()===tags[locale].toLowerCase());}catch{return false}
}
// Read-only device preflight: no recognizer instantiation, install, capture or remote fallback.
// Actual microphone consent is separate and must be granted at the reviewed utterance control.
export async function deviceSpeechCapability(locale:CanvasLocale,signal:AbortSignal,host:VoiceHost=browserVoiceHost):Promise<FocusedSpeechCapability>{
 let h:ReturnType<VoiceHost>;try{h=host()}catch{return empty}
 const api=h.api;
 if(signal.aborted||!h.secure||!h.foreground||!h.policy||typeof api!=="function"||typeof api.available!=="function"||!("processLocally" in api.prototype))return {...empty,readAloud:!signal.aborted&&readingReady(locale)};
 const check=async(quality:"command"|"dictation"):Promise<Status>=>{
   const res=await checkLocalAsrReadiness({locale:tags[locale],audience:"adult",policy:"allowed",consent:"granted",quality,signal},opts=>api.available(opts));
   if(signal.aborted)return "unavailable";
   return res.mode==="local-candidate"?"available":res.reason==="downloadable"||res.reason==="downloading"?res.reason:"unavailable";
 };
 const [command,dictation]=await Promise.all([check("command"),check("dictation")]);
 return signal.aborted?empty:{command,dictation,readAloud:readingReady(locale)};
}
export function useFocusedSpeechCapability(locale:CanvasLocale,enabled:boolean):FocusedSpeechCapability{
 const [state,set]=useState<{locale:CanvasLocale;value:FocusedSpeechCapability}>({locale,value:empty});
 useEffect(()=>{
  if(!enabled)return;
  const ctl=new AbortController(),synth=window.speechSynthesis;
  set({locale,value:{...empty,command:"checking",dictation:"checking",readAloud:readingReady(locale)}});
  void deviceSpeechCapability(locale,ctl.signal).then(value=>{if(!ctl.signal.aborted)set({locale,value})});
  const voices=()=>{if(!ctl.signal.aborted)set(old=>old.locale===locale?{locale,value:{...old.value,readAloud:readingReady(locale)}}:old)};
  synth?.addEventListener?.("voiceschanged",voices);
  return()=>{ctl.abort();synth?.removeEventListener?.("voiceschanged",voices)};
 },[locale,enabled]);
 return enabled&&state.locale===locale?state.value:empty;
}
