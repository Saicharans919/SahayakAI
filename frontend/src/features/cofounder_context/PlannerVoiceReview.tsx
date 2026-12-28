import {useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import {admitListen,admitRecognition,admitVoiceScope,checkedReplySafe,plannerVoiceClips,sameVoiceScope,voiceDraftSafe,type PlannerVoiceFixturePort,type PlannerPrivateVoicePort,type PlannerVoiceListen,type PlannerVoiceRecognize,type PlannerVoiceScope,type ReviewedVoiceDraft} from "./planner-voice-review";
import "./planner-voice-review.css";

const words={
 en:{title:"Voice review",notice:"Fictional audio test only. No microphone or live speech service. Use invented details.",recognize:"Review the sample voice",recognizeConsent:"Use this one fictional audio clip to prepare text for me to check.",listen:"Listen to this checked reply",listenConsent:"Play an audio sample for these exact checked words only.",waiting:"Preparing the sample.",review:"Did we get the words right?",draft:"Correct the words if needed",uncertain:"This text may be wrong. Check the amounts and meaning. No confidence score is available.",confirm:"Use these words in my draft",safe:"Check the words, keep them under 300 characters and remove personal details.",done:"Draft handed back for review. Nothing was sent to the planner.",stop:"Stop and clear",hold:"We could not check this sample. Type your reply instead.",playing:"Playing the checked reply.",finished:"Audio stopped.",closed:"Sample cleared. Type your reply or continue with the current plan.",confirmListen:"Listen now",cancel:"Cancel"},
 te:{title:"మాటలను సరిచూద్దాం",notice:"ఇది ఊహించిన ఆడియోతో చేసే పరీక్ష మాత్రమే. మైక్ లేదా లైవ్ వాయిస్ సేవ లేదు. ఊహించిన వివరాలే ఇవ్వండి.",recognize:"నమూనా మాటలు చూద్దాం",recognizeConsent:"ఈ ఒక్క నమూనా ఆడియోలోని మాటలను నేను చూసి సరిచేసుకోవడానికి చూపించండి.",listen:"చూసిన జవాబు వినండి",listenConsent:"ఇక్కడ చూపిన జవాబు మాటలకే ఆడియో నమూనా వినిపించండి.",waiting:"నమూనాను సిద్ధం చేస్తున్నాం.",review:"మీ మాటలు సరిగ్గా వచ్చాయా?",draft:"అవసరమైతే మాటలు సరిచేయండి",uncertain:"ఈ మాటల్లో తప్పులు ఉండొచ్చు. మొత్తాలు, అర్థం సరిచూడండి. ఎంత ఖచ్చితమో తెలియదు.",confirm:"ఈ మాటలను నా ముసాయిదాలో పెట్టండి",safe:"మాటలు 300 అక్షరాల్లో ఉంచండి. వ్యక్తిగత వివరాలు తీసేయండి.",done:"మాటలు ముసాయిదాకు ఇచ్చాం. ప్లానర్‌కు ఇంకా పంపలేదు.",stop:"ఆపి తీసేయండి",hold:"ఈ నమూనాను సరిచూడలేకపోయాం. బదులుగా టైప్ చేయండి.",playing:"చూసిన జవాబు వినిపిస్తోంది.",finished:"ఆడియో ఆగింది.",closed:"నమూనా తీసేశాం. టైప్ చేయండి లేదా ఇప్పటి ప్లాన్‌తో కొనసాగండి.",confirmListen:"ఇప్పుడు వినండి",cancel:"వద్దు"},
 hi:{title:"बोली हुई बात जाँचें",notice:"यह सिर्फ़ काल्पनिक ऑडियो की जाँच है। माइक या लाइव आवाज़ सेवा नहीं है। काल्पनिक जानकारी ही दें।",recognize:"नमूने की बात जाँचें",recognizeConsent:"इस एक काल्पनिक ऑडियो की बात मुझे लिखकर दिखाएँ, ताकि मैं जाँच सकूँ।",listen:"जाँचा हुआ जवाब सुनें",listenConsent:"यहाँ दिखाए गए ठीक इन्हीं शब्दों का ऑडियो नमूना चलाएँ।",waiting:"नमूना तैयार हो रहा है।",review:"क्या आपकी बात सही लिखी गई?",draft:"ज़रूरत हो तो शब्द ठीक करें",uncertain:"लिखने में गलती हो सकती है। रकम और मतलब जाँचें। सही होने का कोई स्कोर उपलब्ध नहीं है।",confirm:"ये शब्द मेरे मसौदे में रखें",safe:"बात 300 अक्षरों में रखें। निजी जानकारी हटाएँ।",done:"शब्द मसौदे में रखने के लिए दिए गए। प्लानर को अभी नहीं भेजे गए।",stop:"रोकें और हटाएँ",hold:"यह नमूना जाँच नहीं पाए। इसकी जगह लिखकर जवाब दें।",playing:"जाँचा हुआ जवाब चल रहा है।",finished:"ऑडियो रुक गया।",closed:"नमूना हटा दिया। लिखकर जवाब दें या मौजूदा प्लान पर लौटें।",confirmListen:"अभी सुनें",cancel:"रद्द करें"},
} as const;
type Phase="idle"|"ask-recognition"|"recognizing"|"review"|"ask-listen"|"loading"|"playing"|"done"|"stopped"|"held";
type Frame={key:string;phase:Phase;consent:boolean;text:string};
type Props=Readonly<{
 scope:PlannerVoiceScope;port:PlannerVoiceFixturePort|PlannerPrivateVoicePort;visible:boolean;allowed:boolean;
 /** Parent must synchronously check its current authenticated authority and
  * exact admitted planner context. False retires an active interaction. */
 isCurrent:(scope:PlannerVoiceScope)=>boolean;
 sanitize:(text:string)=>string;
 /** Exact reply from the parent's currently admitted turn, not raw model text. */
 checkedReply?:string;
 /** Draft-only handback; never call the planner transition in this callback. */
 onReviewedDraft:(draft:ReviewedVoiceDraft)=>void;
 onActivity?:(active:boolean)=>void;
}>;
const empty=(key:string,phase:Phase="idle"):Frame=>({key,phase,consent:false,text:""});
const documentVisible=()=>document.visibilityState!=="hidden";

/** Unmounted, injected synthetic-test-only component. No capture, provider,
 * fetch, storage, or automatic send/play. The parent owns the composer. */
export function PlannerVoiceReview(props:Props){
 const {scope,port,visible,allowed,isCurrent,sanitize,checkedReply}=props;
 const privatePort=port.mode==="private_synthetic_voice"?port:null;
 const admitted=admitVoiceScope(scope),key=admitted?JSON.stringify([admitted,privatePort?.runId??null]):"",id=useId();
 const w=privatePort?{...words.hi,title:"निजी आवाज़ की जाँच",notice:"तय काल्पनिक ऑडियो ही। माइक नहीं खुलता। आपकी पुष्टि पर ही नमूना या जाँचा जवाब आवाज़ सेवा को जाएगा।",recognize:"तय ऑडियो की बात जाँचें",recognizeConsent:"इस एक तय काल्पनिक ऑडियो को Google की आवाज़ सेवा में जाँचने की अनुमति दें।",listenConsent:"इन्हीं जाँचे गए शब्दों को Google की आवाज़ सेवा में भेजकर सुनें।",confirm:"ठीक यही तय बात चुनें",done:"तय बात चुनी गई। AI को अभी नहीं भेजा गया। अलग से भेजें।",hold:"आवाज़ का नमूना पुष्ट नहीं हुआ। तय लिखे जवाब से आगे बढ़ें।",closed:"आवाज़ रुक गई। पहले भेजा अनुरोध वापस नहीं लिया जा सकता।",safe:"तय काल्पनिक उदाहरण के शब्द हूबहू ठीक करें। निजी जानकारी न दें।"}:words[admitted?.locale??"en"];
 const privateReady=!!privatePort&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE==="true"&&admitted?.locale==="hi";
 const ready=!!admitted&&allowed&&visible&&(port.mode==="synthetic_fixture"||privateReady)&&isCurrent(admitted);
 const [frame,setFrame]=useState<Frame>(()=>empty(key));
 const liveFrame=useRef<Frame|null>(null),latest=useRef<Props>(props);latest.current=props;
 const mounted=useRef(false),used=useRef(new Map<string,Set<"recognize"|"listen">>());
 const active=useRef<{abort:AbortController;frame:Frame}|null>(null);
 const sound=useRef<{audio:HTMLAudioElement;url:string}|null>(null);
 const input=useRef<HTMLTextAreaElement>(null),panel=useRef<HTMLElement>(null),focus=useRef<string|null>(null);
 function stopAudio(){
  const playing=sound.current;sound.current=null;if(!playing)return;
  playing.audio.onended=null;playing.audio.onerror=null;
  try{playing.audio.pause();playing.audio.removeAttribute("src");playing.audio.load()}catch{/* no fallback */}
  URL.revokeObjectURL(playing.url);
 }
 function release(){
  active.current?.abort.abort();active.current=null;stopAudio();
 }
 function authorized(){
  const p=latest.current;
  return !!admitted&&mounted.current&&p.visible&&p.allowed&&p.port===port&&(p.port.mode==="synthetic_fixture"||privateReady)&&sameVoiceScope(admitted,p.scope)&&
   p.checkedReply===checkedReply&&documentVisible()&&p.isCurrent(admitted);
 }
 function update(v:Frame,phase:Phase,consent=false,text="",target?:string){
  if(!valid(v))return false;
  const next={key,phase,consent,text};liveFrame.current=next;focus.current=target??null;if(privatePort)latest.current.onActivity?.(["ask-recognition","recognizing","review","ask-listen","loading","playing"].includes(phase));setFrame(next);return true;
 }
 function valid(v:Frame){return liveFrame.current===v&&authorized()&&liveFrame.current===v}
 function retire(phase:Phase="stopped",target?:string){
  release();const next=empty(key,phase);liveFrame.current=next;focus.current=target??null;if(privatePort)latest.current.onActivity?.(false);if(mounted.current)setFrame(next);
 }
 useLayoutEffect(()=>{
  mounted.current=true;return()=>{mounted.current=false;liveFrame.current=null;release()};
 },[]);
 useLayoutEffect(()=>{
  retire("idle");
  return()=>{liveFrame.current=null;release()};
  // The caller supplies immutable scope values; change the epoch for renewed authority.
 },[key,port,ready,checkedReply]);
 useEffect(()=>{
  const hide=()=>{if(!documentVisible())retire("stopped")},leave=()=>retire("stopped");
  document.addEventListener("visibilitychange",hide);window.addEventListener("pagehide",leave);
  const timer=window.setInterval(()=>{
   const v=liveFrame.current;if(v&&v.phase!=="idle"&&v.phase!=="stopped"&&!authorized())retire("stopped");
  },250);
  return()=>{document.removeEventListener("visibilitychange",hide);window.removeEventListener("pagehide",leave);window.clearInterval(timer)};
 },[key,port,ready,checkedReply]);
 useLayoutEffect(()=>{
  const target=focus.current;focus.current=null;
  if(target&&documentVisible()&&latest.current.visible)panel.current?.querySelector<HTMLElement>(`[data-testid="planner-voice-${target}"]`)?.focus();
 },[frame]);
 const v=frame.key===key?frame:empty(key);
 const available=(purpose:"recognize"|"listen")=>!used.current.get(key)?.has(purpose);
 const canRecognize=!!admitted&&(!admitted.case_ref||admitted.question_id!==null)&&available("recognize")&&(!privatePort||privatePort.canRecognize(admitted));
 const canListen=!!admitted?.case_ref&&checkedReplySafe(checkedReply,sanitize)&&available("listen")&&(!privatePort||privatePort.canListen(admitted,checkedReply));
 function consume(purpose:"recognize"|"listen"){
  if(!available(purpose))return false;
  let set=used.current.get(key);if(!set){set=new Set();used.current.set(key,set)}set.add(purpose);return true;
 }
 function begin(v:Frame,phase:"recognizing"|"loading",purpose:"recognize"|"listen"){
  if(!admitted||!valid(v)||!v.consent||active.current||!consume(purpose))return null;
  if(!update(v,phase))return null;
  const request={abort:new AbortController(),frame:liveFrame.current!};active.current=request;return request;
 }
 function current(r:NonNullable<typeof active.current>){return active.current===r&&!r.abort.signal.aborted&&valid(r.frame)}
 async function recognize(v:Frame){
  if(!admitted||!canRecognize||v.phase!=="ask-recognition")return;
  const r=begin(v,"recognizing","recognize");if(!r)return;
  const body:PlannerVoiceRecognize=Object.freeze({scope:admitted,clip_id:privatePort?.clipId??plannerVoiceClips[admitted.locale],purpose:"recognize_synthetic_clip",consent:true});
  try{
   const raw=await port.recognize(body,r.abort.signal);if(!current(r))return;
   const text=admitRecognition(raw,body,latest.current.sanitize,!!privatePort);if(!text)throw new Error("unadmitted");
   active.current=null;update(r.frame,"review",false,text,"draft");
  }catch{if(current(r))retire("held","status")}
 }
 async function listen(v:Frame){
  if(!admitted||!canListen||!checkedReplySafe(checkedReply,latest.current.sanitize)||v.phase!=="ask-listen")return;
  const r=begin(v,"loading","listen");if(!r)return;
  const body:PlannerVoiceListen=Object.freeze({scope:admitted,text:checkedReply,purpose:"listen_checked_reply",consent:true});
  try{
   const raw=await port.synthesize(body,r.abort.signal);if(!current(r))return;
   const blob=await admitListen(raw,body);if(!current(r))return;if(!blob)throw new Error("unadmitted");
   const url=URL.createObjectURL(blob);let audio:HTMLAudioElement;
   try{audio=new Audio(url)}catch(e){URL.revokeObjectURL(url);throw e}
   sound.current={audio,url};
   active.current=null;update(r.frame,"playing",false,"","stop");
   const playing=liveFrame.current!;
   audio.onended=()=>{if(valid(playing))retire("stopped","status");else if(sound.current?.audio===audio)stopAudio()};
   audio.onerror=()=>{if(valid(playing))retire("held","status");else if(sound.current?.audio===audio)stopAudio()};
   try{await audio.play()}catch{if(valid(playing))retire("held","status")}
   if(!valid(playing)&&sound.current?.audio===audio)stopAudio();
  }catch{if(current(r))retire("held","status")}
 }
 const draftReady=(text:string)=>!!admitted&&voiceDraftSafe(text,latest.current.sanitize)&&(!privatePort||privatePort.matchesDraft(admitted,text));
 function confirm(v:Frame){
  if(!admitted||v.phase!=="review"||!valid(v)||!input.current||input.current.value!==v.text||!draftReady(v.text))return;
  const draft=Object.freeze({scope:admitted,text:v.text});
  if(update(v,"done",false,"","status"))latest.current.onReviewedDraft(draft);
 }
 const [revokeStatus,setRevokeStatus]=useState<"none"|"confirmed"|"unconfirmed">("none");
 const revokeAbort=useRef<AbortController|null>(null);
 useLayoutEffect(()=>{setRevokeStatus("none");return()=>{revokeAbort.current?.abort();revokeAbort.current=null}},[key,port,ready]);
 async function stopExplicit(v:Frame,revokePermission=false){
  if(!valid(v)||revokeAbort.current)return;
  const asking=v.phase==="ask-recognition"||v.phase==="ask-listen";
  const attempted=!!privatePort&&!!admitted&&privatePort.canRevoke(admitted)&&(revokePermission||!asking&&!!used.current.get(key)?.size);
  retire("stopped","status");
  if(!attempted||!privatePort||!admitted)return;
  const retired=liveFrame.current!,c=new AbortController();revokeAbort.current=c;latest.current.onActivity?.(true);
  try{const result=await privatePort.revoke(admitted,c.signal);if(revokeAbort.current===c&&!c.signal.aborted&&valid(retired)&&result.requested)setRevokeStatus(result.confirmed?"confirmed":"unconfirmed")}
  catch{if(revokeAbort.current===c&&!c.signal.aborted&&valid(retired))setRevokeStatus("unconfirmed")}
  finally{if(revokeAbort.current===c){revokeAbort.current=null;if(valid(retired))latest.current.onActivity?.(false)}}
 }
 if(!ready||!admitted)return null;
 const ask=v.phase==="ask-recognition"||v.phase==="ask-listen";
 const work=v.phase==="recognizing"||v.phase==="loading"||v.phase==="playing"||v.phase==="review"||ask;
 const status=v.phase==="held"?w.hold:v.phase==="done"?w.done:v.phase==="stopped"?w.closed:v.phase==="playing"?w.playing:v.phase==="recognizing"||v.phase==="loading"?w.waiting:"";
 return <section ref={panel} className="planner-voice-review" aria-labelledby={id+"-heading"} data-testid="planner-voice-panel" data-voice-mode={privatePort?"private-synthetic-voice":"synthetic-fixture"} data-live-voice-available="false">
  <h3 id={id+"-heading"}>{w.title}</h3><p className="planner-voice-muted">{w.notice}</p>
  {!work&&<>
   {canRecognize&&<button type="button" className="cf-utility" data-testid="planner-voice-recognize" onClick={()=>update(v,"ask-recognition",false,"","consent")}>{w.recognize}</button>}
   {canListen&&<button type="button" className="cf-utility" data-testid="planner-voice-listen" onClick={()=>update(v,"ask-listen",false,"","consent")}>{w.listen}</button>}
  </>}
  {ask&&<>
   {v.phase==="ask-listen"&&<blockquote data-testid="planner-voice-exact-reply"><bdi>{checkedReply}</bdi></blockquote>}
   <label className="planner-voice-consent"><input type="checkbox" data-testid="planner-voice-consent" checked={v.consent} onChange={e=>update(v,v.phase,e.currentTarget.checked)}/>{v.phase==="ask-recognition"?w.recognizeConsent:w.listenConsent}</label>
   <button type="button" className="cf-utility planner-primary" data-testid="planner-voice-go" disabled={!v.consent} onClick={()=>v.phase==="ask-recognition"?void recognize(v):void listen(v)}>{v.phase==="ask-recognition"?w.recognize:w.confirmListen}</button>
  </>}
  {v.phase==="review"&&<>
   <h4>{w.review}</h4>{privatePort&&<p data-testid="private-voice-recognition-proof">जाँचा गया मॉडल: Gemini Transcribe. शब्दों की पुष्टि अभी बाकी है।</p>}<p id={id+"-uncertain"}>{w.uncertain}</p>
   <label htmlFor={id+"-draft"}>{w.draft}</label>
   <textarea ref={input} id={id+"-draft"} data-testid="planner-voice-draft" value={v.text} aria-describedby={id+"-uncertain"} maxLength={600} rows={3} autoComplete="off" spellCheck={false} onChange={e=>update(v,"review",false,e.currentTarget.value)}/>
   {!draftReady(v.text)&&<p role="status">{w.safe}</p>}
   <button type="button" className="cf-utility planner-primary" data-testid="planner-voice-confirm" disabled={!draftReady(v.text)} onClick={()=>confirm(v)}>{w.confirm}</button>
  </>}
  {status&&<p role="status" aria-live="polite" tabIndex={-1} data-testid="planner-voice-status">{status}</p>}
  {privatePort&&v.phase==="playing"&&<p data-testid="private-voice-playback-proof">जाँचा गया मॉडल: Gemini 3.8 Flash-Lite TTS.</p>}
  {privatePort&&revokeStatus!=="none"&&<p role="status" data-testid="private-voice-revoke-status">{revokeStatus==="confirmed"?"सर्वर ने इस आवाज़ जाँच को बंद किया।":"आवाज़ रोक दी गई, सर्वर से बंद होने की पुष्टि नहीं मिली।"}</p>}
  {work&&<button type="button" className="cf-utility" data-testid="planner-voice-stop" onClick={()=>void stopExplicit(v)}>{ask?w.cancel:w.stop}</button>}
  {!work&&privatePort?.canRevoke(admitted)&&revokeStatus==="none"&&!revokeAbort.current&&<button type="button" className="cf-utility" data-testid="private-voice-revoke" onClick={()=>void stopExplicit(v,true)}>{"आवाज़ की अनुमति वापस लें"}</button>}
 </section>
}
