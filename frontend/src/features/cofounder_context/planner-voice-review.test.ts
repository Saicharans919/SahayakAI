import {expect,it} from "vitest";
import {redactFounderText} from "../../screens/CoFounderWorkspace";
import {admitListen,admitRecognition,admitVoiceScope,admitVoiceWav,checkedReplySafe,plannerVoiceClips,sameVoiceScope,voiceDraftSafe,type PlannerVoiceListen,type PlannerVoiceRecognize,type PlannerVoiceScope} from "./planner-voice-review";
const scope:PlannerVoiceScope={owner_id:"owner-a",session_generation:1,approval_epoch:1,locale:"te",case_ref:{case_id:"case-1",revision:2,snapshot_id:"snapshot-2",as_of:"2026-12-29"},turn_id:"turn-2",question_id:"q-2"};
const request:PlannerVoiceRecognize={scope,clip_id:plannerVoiceClips.te,purpose:"recognize_synthetic_clip",consent:true};
const safe=redactFounderText;
const response={scope,clip_id:request.clip_id,status:"review",transcript:"₹2000 కాదు ₹200",confidence:null,requires_readback_confirmation:true};
function wav(rate=24000,samples=2400,mutate?:(v:DataView)=>void){
 const a=new ArrayBuffer(44+samples*2),v=new DataView(a),tag=(p:number,s:string)=>{[...s].forEach((x,i)=>v.setUint8(p+i,x.charCodeAt(0)))};
 tag(0,"RIFF");v.setUint32(4,a.byteLength-8,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,samples*2,true);if(samples>0)v.setInt16(44,1,true);mutate?.(v);
 const blob=new Blob([a],{type:"audio/wav"});
 // jsdom does not implement Blob.arrayBuffer; native browser does.
 Object.defineProperty(blob,"arrayBuffer",{value:async()=>a.slice(0)});
 return blob;
}
it("admits exact canonical snapshot, owner, session, approval, turn, question and locale only",()=>{
 expect(admitVoiceScope(scope)).toEqual(scope);expect(sameVoiceScope(scope,{...scope,case_ref:{...scope.case_ref}})).toBe(true);
 for(const x of [{...scope,owner_id:"owner-b"},{...scope,session_generation:2},{...scope,approval_epoch:2},{...scope,locale:"hi"},{...scope,turn_id:"turn-3"},{...scope,question_id:"q-3"},{...scope,case_ref:{...scope.case_ref,revision:3}},{...scope,case_ref:{...scope.case_ref,as_of:"2026-12-30"}}])expect(sameVoiceScope(scope,x)).toBe(false);
 for(const x of [{...scope,case_ref:null},{...scope,turn_id:null},{...scope,session_generation:0},{...scope,approval_epoch:1.5},{...scope,locale:"ta"},{...scope,case_ref:{...scope.case_ref,as_of:"2026-02-30"}},{...scope,extra:true}])expect(admitVoiceScope(x)).toBeNull();
 expect(admitVoiceScope({...scope,case_ref:null,turn_id:null,question_id:null})).not.toBeNull();
});
it("preserves native negation, amount, date and unknown authority; rejects false confidence, PII and scope substitution",()=>{
 expect(admitRecognition(response,request,safe)).toBe(response.transcript);
 for(const transcript of ["दो हज़ार नहीं, दो सौ रुपये। 29 दिसंबर को मिलने की उम्मीद है।","Not ₹2000, ₹200; expected on 2026-12-29, not received."])expect(admitRecognition({...response,transcript},request,safe)).toBe(transcript);
 for(const x of [{...response,confidence:0.9},{...response,status:"ready"},{...response,requires_readback_confirmation:false},{...response,clip_id:"other"},{...response,scope:{...scope,owner_id:"owner-b"}},{...response,extra:true},{...response,transcript:"ABCDE1234F"},{...response,transcript:"ＡＢＣＤＥ１２３４Ｆ"},{...response,transcript:"1234 5678 9012"},{...response,transcript:"word\u202e"},{...response,transcript:"word\u061c"},{...response,transcript:"word\u200e"},{...response,transcript:"word\u200f"},{...response,transcript:"..."},{...response,transcript:"[silence]"},{...response,transcript:"(inaudible)"},{...response,transcript:""},{...response,transcript:"x".repeat(301)}])expect(admitRecognition(x,request,safe)).toBeNull();
 expect(voiceDraftSafe("₹200",safe)).toBe(true);expect(voiceDraftSafe(" ₹200",safe)).toBe(false);
 expect(checkedReplySafe("Check your place…",safe)).toBe(true);expect(checkedReplySafe("Check ABCDE1234F",safe)).toBe(false);
});
it("rejects noncanonical, compressed, stereo, inconsistent or oversized audio",async()=>{
 expect(await admitVoiceWav(wav())).not.toBeNull();
 for(const blob of [new Blob(["hello"],{type:"audio/wav"}),new Blob([new Uint8Array(5000)],{type:"audio/mpeg"}),wav(8000),wav(16000),wav(48000),wav(24000,10),wav(24000,24000*21),wav(24000,2400,v=>v.setInt16(44,0,true)),wav(24000,2400,v=>v.setUint16(20,3,true)),wav(24000,2400,v=>v.setUint16(22,2,true)),wav(24000,2400,v=>v.setUint32(40,100,true)),wav(24000,2400,v=>v.setUint32(28,1,true)),wav(24000,2400,v=>v.setUint32(4,1,true))])expect(await admitVoiceWav(blob)).toBeNull();
});
it("only admits exact checked words, scope and WAV; no URL or provider fallback",async()=>{
 const req:PlannerVoiceListen={scope,text:"Check your costs.",purpose:"listen_checked_reply",consent:true},blob=wav();
 const o={scope,text:req.text,status:"ready",audio:blob};
 const admitted=await admitListen(o,req);expect(admitted).not.toBeNull();expect(admitted).not.toBe(blob);expect(admitted?.size).toBe(blob.size);
 for(const x of [{...o,text:"Approve it."},{...o,scope:{...scope,locale:"hi"}},{...o,status:"error"},{...o,audio:"https://example.invalid/audio.wav"},{...o,provider:"any"}])expect(await admitListen(x,req)).toBeNull();
});

it("rebuilds only checked canonical bytes from an otherwise substituted Blob",async()=>{
 const valid=wav(),bytes=await valid.arrayBuffer(),forged=new Blob([new Uint8Array(bytes.byteLength)],{type:"audio/wav"});
 Object.defineProperty(forged,"arrayBuffer",{value:async()=>bytes});
 const admitted=await admitVoiceWav(forged);expect(admitted).not.toBeNull();expect(admitted).not.toBe(forged);
 const actual=await new Promise<ArrayBuffer>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result as ArrayBuffer);r.onerror=reject;r.readAsArrayBuffer(admitted!)});
 expect(new Uint8Array(actual)).toEqual(new Uint8Array(bytes));
});
