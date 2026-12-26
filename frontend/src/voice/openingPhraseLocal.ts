import { checkLocalAsrReadiness, type LocalAsrContext, type LocalAsrOptions } from "./localReadiness";
import { caseTextLimits, safeCaseText } from "../features/founder_local_journey/case-packet";

type Result = { isFinal: boolean; length: number; 0?: { transcript?: unknown } };
type ResultEvent = { resultIndex: number; results: { length: number; 0?: Result } };
export type LocalRecognizer = {
  processLocally: boolean; lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: ResultEvent) => void) | null; onend: (() => void) | null; onerror: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
type DeviceAPI = { new(): LocalRecognizer; available(options: LocalAsrOptions): Promise<unknown> };
export type VoiceHost = () => { secure: boolean; foreground: boolean; policy: boolean; api?: DeviceAPI };
export const browserVoiceHost: VoiceHost = () => {
  const w = window as Window & { SpeechRecognition?: DeviceAPI };
  // Never use a prefixed/legacy constructor: it may perform recognition remotely.
  const d = document as Document & { permissionsPolicy?: {allowsFeature(s:string):boolean}; featurePolicy?: {allowsFeature(s:string):boolean} };
  const policy = d.permissionsPolicy ?? d.featurePolicy;
  return {secure: w.isSecureContext === true && w.top === w.self, foreground: d.visibilityState === "visible",
    policy: Boolean(policy?.allowsFeature("on-device-speech-recognition")), api: w.SpeechRecognition};
};
export function acceptedOpening(raw: unknown) {
  if(typeof raw !== "string" || raw.length > caseTextLimits.offer) return null;
  const checked=safeCaseText("offer",raw);
  return checked.ok && checked.value ? checked.value : null;
}
export type LocalTake = { finish():void; discard():void };
function resolve(host:VoiceHost,ctx:LocalAsrContext) {
  if(ctx.signal.aborted || ctx.audience!=="adult" || ctx.policy!=="allowed" || ctx.consent!=="granted")return null;
  try {
    const h=host(), api=h.api;
    return h.secure && h.foreground && h.policy && typeof api==="function" && typeof api.available==="function" &&
      api.prototype && "processLocally" in api.prototype ? api : null;
  } catch{return null;}
}
// Availability/pack checks and microphone start are separate gestures. Only the
// real standard API may supply the local recognizer; no media blobs or alternate provider.
export async function localPhraseAvailable(ctx:LocalAsrContext,host:VoiceHost=browserVoiceHost){
  const api=resolve(host,ctx);
  if(!api)return false;
  return (await checkLocalAsrReadiness(ctx,opts=>api.available(opts))).mode==="local-candidate" && resolve(host,ctx)===api;
}
export async function beginLocalPhrase(ctx:LocalAsrContext,onResult:(words:string|null)=>void,host:VoiceHost=browserVoiceHost):Promise<LocalTake|null>{
  const api=resolve(host,ctx);
  if(!api || !(await localPhraseAvailable(ctx,host)) || resolve(host,ctx)!==api)return null;
  let rec:LocalRecognizer;
  try{
    rec=new api();
    if(!("processLocally" in rec))return null;
    rec.processLocally=true; rec.lang=ctx.locale; rec.interimResults=false; rec.continuous=false;
    if(rec.processLocally!==true || rec.lang!==ctx.locale || rec.continuous || rec.interimResults)return null;
  }catch{return null;}
  let ended=false, final:string|null=null, timer:ReturnType<typeof setTimeout>;
  const close=(emit:boolean,stopDevice:boolean)=>{
    if(ended)return;ended=true;
    const words=final;final=null; clearTimeout(timer);ctx.signal.removeEventListener("abort",cancel);
    rec.onresult=null;rec.onend=null;rec.onerror=null;
    if(stopDevice){try{rec.abort();}catch{/* already closed */}}
    if(emit && !ctx.signal.aborted)onResult(words);
  };
  const cancel=()=>close(false,true);
  const fail=()=>{final=null;close(true,true);};
  rec.onresult=e=>{
    if(ended || resolve(host,ctx)!==api){cancel();return;}
    const result=e.results?.[0];
    // Reject alternate/multi-result envelopes instead of assembling or guessing a sentence.
    final=e.resultIndex===0 && e.results?.length===1 && result?.isFinal===true && result.length===1 ?
      acceptedOpening(result[0]?.transcript):null;
  };
  rec.onerror=fail;
  rec.onend=()=>{if(resolve(host,ctx)===api)close(true,false);else cancel();};
  ctx.signal.addEventListener("abort",cancel,{once:true});
  timer=setTimeout(fail,8_000);
  try{if(resolve(host,ctx)!==api){cancel();return null;}rec.start();}catch{cancel();return null;}
  return {discard:cancel,finish(){if(ended)return;try{rec.stop();}catch{fail();}}};
}
