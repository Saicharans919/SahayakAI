import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {useState} from "react";
import {PlannerVoiceReview} from "./PlannerVoiceReview";
import {redactFounderText} from "../../screens/CoFounderWorkspace";
import type {PlannerVoiceFixturePort,PlannerVoiceListen,PlannerVoiceRecognize,PlannerVoiceScope,ReviewedVoiceDraft} from "./planner-voice-review";
const scope:PlannerVoiceScope={owner_id:"owner-a",session_generation:1,approval_epoch:1,locale:"en",case_ref:{case_id:"case-1",revision:2,snapshot_id:"snapshot-2",as_of:"2026-12-29"},turn_id:"turn-2",question_id:"q-2"};
const exact=(r:PlannerVoiceRecognize,transcript="Not ₹2000, ₹200; expected on 2026-12-29, not received.")=>({scope:r.scope,clip_id:r.clip_id,status:"review",transcript,confidence:null,requires_readback_confirmation:true});
const click=(id:string)=>fireEvent.click(screen.getByTestId("planner-voice-"+id));
const el=(id:string)=>screen.getByTestId("planner-voice-"+id);
const absent=(id:string)=>screen.queryByTestId("planner-voice-"+id);
const handler=(id:string)=>{const n=el(id),k=Object.keys(n).find(k=>k.startsWith("__reactProps$"))!;return (n as unknown as Record<string,{onClick:()=>void;onChange:(e:{currentTarget:{checked?:boolean;value?:string}})=>void}>)[k]};
const review=()=>{click("recognize");click("consent");click("go")};
const listen=()=>{click("listen");click("consent");click("go")};
const flush=()=>act(async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve()});
const safe=redactFounderText;
type Props=React.ComponentProps<typeof PlannerVoiceReview>;
function setup(over:Partial<Props>={}){
 const recognize=vi.fn(async(r:PlannerVoiceRecognize,_:AbortSignal)=>exact(r));
 const synthesize=vi.fn(async(_r:PlannerVoiceListen,_:AbortSignal)=>({}));
 const onReviewedDraft=vi.fn();
 const port:PlannerVoiceFixturePort={mode:"synthetic_fixture",recognize,synthesize};
 const props:Props={scope,port,sanitize:safe,isCurrent:()=>true,visible:true,allowed:true,onReviewedDraft,checkedReply:"Check the price before buying.",...over};
 return {props,recognize,synthesize,onReviewedDraft};
}
function wav(){
 const samples=2400,rate=24000,a=new ArrayBuffer(44+samples*2),v=new DataView(a),tag=(p:number,s:string)=>{[...s].forEach((x,i)=>v.setUint8(p+i,x.charCodeAt(0)))};
 tag(0,"RIFF");v.setUint32(4,a.byteLength-8,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,samples*2,true);v.setInt16(44,1,true);
 const b=new Blob([a],{type:"audio/wav"});Object.defineProperty(b,"arrayBuffer",{value:async()=>a.slice(0)});return b;
}
let fetchSpy:ReturnType<typeof vi.fn>,audioPlay:ReturnType<typeof vi.fn>,audioPause:ReturnType<typeof vi.fn>,revoke:ReturnType<typeof vi.fn>,create:ReturnType<typeof vi.fn>,instances:HTMLAudioElement[];
beforeEach(()=>{
 fetchSpy=vi.fn().mockRejectedValue(new Error("external disabled"));vi.stubGlobal("fetch",fetchSpy);
 audioPlay=vi.fn().mockResolvedValue(undefined);audioPause=vi.fn();revoke=vi.fn();create=vi.fn().mockReturnValue("blob:fixture");instances=[];
 vi.stubGlobal("Audio",class {onended:(()=>void)|null=null;onerror:(()=>void)|null=null;play=audioPlay;pause=audioPause;removeAttribute=vi.fn();load=vi.fn();constructor(_url:string){instances.push(this as unknown as HTMLAudioElement)}});
 vi.stubGlobal("URL",class extends URL {static createObjectURL=create;static revokeObjectURL=revoke});
});
afterEach(()=>{cleanup();expect(fetchSpy).not.toHaveBeenCalled();vi.unstubAllGlobals();vi.restoreAllMocks()});
it.each([
 ["en","Not ₹2000, ₹200; expected on 2026-12-29, not received.","Not ₹2000, ₹250; expected on 2026-12-30, not received."],
 ["te","₹2000 కాదు ₹200. డబ్బు రాలేదు.","₹2000 కాదు ₹250. డిసెంబర్ 30న రావచ్చు, ఇంకా రాలేదు."],
 ["hi","दो हज़ार नहीं, दो सौ रुपये। अभी मिले नहीं।","दो हज़ार नहीं, ढाई सौ रुपये। 30 दिसंबर को मिलने की उम्मीद है, अभी नहीं मिले।"],
] as const)("mounted %s: exact text, correction, separate parent draft and deliberate send",async(locale,initial,edited)=>{
 const s={...scope,locale},recognize=vi.fn(async(r:PlannerVoiceRecognize)=>exact(r,initial));
 const synthesize=vi.fn(),send=vi.fn(),drafted=vi.fn(),p=setup({scope:s,port:{mode:"synthetic_fixture",recognize,synthesize}});
 function Parent(){const [draft,setDraft]=useState<ReviewedVoiceDraft|null>(null);return <><PlannerVoiceReview {...p.props} onReviewedDraft={d=>{drafted(d);setDraft(d)}}/>{draft&&<><output data-testid="parent-draft">{draft.text}</output><button onClick={()=>send(draft)}>Separate send</button></>}</>}
 render(<Parent/>);expect(el("panel")).toHaveAttribute("data-live-voice-available","false");
 click("recognize");expect(el("go")).toBeDisabled();expect(recognize).not.toHaveBeenCalled();
 click("consent");click("go");await screen.findByTestId("planner-voice-draft");expect(el("draft")).toHaveValue(initial);
 expect(el("draft")).toHaveFocus();expect(drafted).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled();expect(audioPlay).not.toHaveBeenCalled();
 const old=handler("confirm").onClick;fireEvent.change(el("draft"),{target:{value:edited}});old();expect(drafted).not.toHaveBeenCalled();
 const consumed=handler("confirm").onClick;click("confirm");consumed();expect(drafted).toHaveBeenCalledOnce();expect(drafted).toHaveBeenCalledWith({scope:s,text:edited});
 expect(screen.getByTestId("parent-draft")).toHaveTextContent(edited);expect(send).not.toHaveBeenCalled();expect(synthesize).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText("Separate send"));expect(send).toHaveBeenCalledOnce();expect(send).toHaveBeenCalledWith({scope:s,text:edited});
 expect(recognize).toHaveBeenCalledOnce();expect(recognize.mock.calls[0][0]).toMatchObject({purpose:"recognize_synthetic_clip",consent:true,scope:s,clip_id:"planner-sample-"+locale+"-01"});
});
it("permission, visibility, exact scope and one-use consent retire old callbacks and late recognition",async()=>{
 let resolve:(x:unknown)=>void=()=>{};const recognize=vi.fn((_r:PlannerVoiceRecognize,_s:AbortSignal)=>new Promise(r=>resolve=r));
 const p=setup({port:{mode:"synthetic_fixture",recognize,synthesize:vi.fn()}});
 const app=render(<PlannerVoiceReview {...p.props}/>);click("recognize");const oldConsent=handler("consent").onChange;click("consent");const oldGo=handler("go").onClick;click("consent");oldGo();expect(recognize).not.toHaveBeenCalled();
 click("consent");click("go");expect(recognize).toHaveBeenCalledOnce();const req=recognize.mock.calls[0];app.rerender(<PlannerVoiceReview {...p.props} visible={false}/>);expect(req[1].aborted).toBe(true);expect(absent("panel")).toBeNull();
 app.rerender(<PlannerVoiceReview {...p.props}/>);await act(async()=>resolve(exact(req[0])));expect(absent("draft")).toBeNull();expect(absent("recognize")).toBeNull();
 const next={...scope,approval_epoch:2};app.rerender(<PlannerVoiceReview {...p.props} scope={next}/>);click("recognize");oldConsent({currentTarget:{checked:true}});oldGo();expect(el("go")).toBeDisabled();expect(recognize).toHaveBeenCalledOnce();
 app.rerender(<PlannerVoiceReview {...p.props} scope={next} allowed={false}/>);expect(absent("panel")).toBeNull();
});
it("sensitive or malformed output held; editing unsafe text cannot confirm; regrant after retire cannot resurrect",async()=>{
 const p=setup();const app=render(<PlannerVoiceReview {...p.props}/>);review();await screen.findByTestId("planner-voice-draft");
 fireEvent.change(el("draft"),{target:{value:"ABCDE1234F"}});expect(el("confirm")).toBeDisabled();
 const stale=handler("confirm").onClick;app.rerender(<PlannerVoiceReview {...p.props} isCurrent={()=>false}/>);app.rerender(<PlannerVoiceReview {...p.props}/>);
 stale();expect(p.onReviewedDraft).not.toHaveBeenCalled();expect(absent("draft")).toBeNull();expect(absent("recognize")).toBeNull();
 const bad=vi.fn(async(r:PlannerVoiceRecognize)=>({...exact(r),confidence:0.99}));
 const next={...scope,session_generation:2};app.rerender(<PlannerVoiceReview {...p.props} scope={next} port={{mode:"synthetic_fixture",recognize:bad,synthesize:vi.fn()}}/>);review();await flush();expect(absent("draft")).toBeNull();expect(el("status")).toBeVisible();expect(p.onReviewedDraft).not.toHaveBeenCalled();
});
it("explicit checked-reply playback validates Blob, stops and revokes exactly once, no recognition/auto-play",async()=>{
 const synthesize=vi.fn(async(r:PlannerVoiceListen)=>({scope:r.scope,text:r.text,status:"ready",audio:wav()}));
 const p=setup({port:{mode:"synthetic_fixture",recognize:vi.fn(),synthesize}});
 render(<PlannerVoiceReview {...p.props}/>);expect(audioPlay).not.toHaveBeenCalled();click("listen");expect(el("exact-reply")).toHaveTextContent(p.props.checkedReply!);expect(el("go")).toBeDisabled();expect(synthesize).not.toHaveBeenCalled();
 click("consent");click("go");await flush();expect(synthesize).toHaveBeenCalledOnce();expect(create).toHaveBeenCalledOnce();expect(audioPlay).toHaveBeenCalledOnce();
 expect(synthesize.mock.calls[0][0]).toEqual({scope,text:p.props.checkedReply,purpose:"listen_checked_reply",consent:true});
 const oldEnded=instances[0].onended!;click("stop");expect(audioPause).toHaveBeenCalledOnce();expect(revoke).toHaveBeenCalledOnce();expect(revoke).toHaveBeenCalledWith("blob:fixture");expect(absent("listen")).toBeNull();oldEnded.call(instances[0],new Event("ended"));expect(revoke).toHaveBeenCalledOnce();
 expect(p.props.port.recognize).not.toHaveBeenCalled();expect(p.onReviewedDraft).not.toHaveBeenCalled();
});
it("stop on hidden/exit; late Blob and stale listen response cannot play or create URL",async()=>{
 let resolve:(x:unknown)=>void=()=>{};const synthesize=vi.fn((_r:PlannerVoiceListen,_s:AbortSignal)=>new Promise(r=>resolve=r));
 const p=setup({port:{mode:"synthetic_fixture",recognize:vi.fn(),synthesize}});
 const app=render(<PlannerVoiceReview {...p.props}/>);listen();const [r,signal]=synthesize.mock.calls[0];fireEvent(window,new Event("pagehide"));expect(signal.aborted).toBe(true);await act(async()=>resolve({scope:r.scope,text:r.text,status:"ready",audio:wav()}));expect(create).not.toHaveBeenCalled();expect(audioPlay).not.toHaveBeenCalled();
 const fresh=vi.fn(async(r:PlannerVoiceListen)=>({scope:r.scope,text:r.text,status:"ready",audio:wav()}));
 app.rerender(<PlannerVoiceReview {...p.props} scope={{...scope,approval_epoch:2}} port={{...p.props.port,synthesize:fresh}}/>);listen();await flush();expect(audioPlay).toHaveBeenCalledOnce();app.unmount();expect(revoke).toHaveBeenCalledOnce();expect(audioPause).toHaveBeenCalledOnce();
});
it("changed case/turn/reply, ended or rejected audio retire the current playback only",async()=>{
 const synthesize=vi.fn(async(r:PlannerVoiceListen)=>({scope:r.scope,text:r.text,status:"ready",audio:wav()}));const p=setup({port:{mode:"synthetic_fixture",recognize:vi.fn(),synthesize}});
 const app=render(<PlannerVoiceReview {...p.props}/>);listen();await flush();const old=instances[0].onended!;act(()=>old.call(instances[0],new Event("ended")));expect(revoke).toHaveBeenCalledOnce();expect(absent("listen")).toBeNull();
 const next={...scope,case_ref:{...scope.case_ref!,revision:3,snapshot_id:"s3"},turn_id:"t3"};
 app.rerender(<PlannerVoiceReview {...p.props} scope={next} checkedReply="Check the new price."/>);listen();await flush();expect(audioPlay).toHaveBeenCalledTimes(2);act(()=>old.call(instances[0],new Event("ended")));expect(revoke).toHaveBeenCalledOnce();
 app.rerender(<PlannerVoiceReview {...p.props} scope={next} checkedReply="Different words."/>);expect(revoke).toHaveBeenCalledTimes(2);
 const bad=vi.fn(async(r:PlannerVoiceListen)=>({scope:r.scope,text:"wrong",status:"ready",audio:wav()}));app.rerender(<PlannerVoiceReview {...p.props} scope={{...next,approval_epoch:2}} port={{...p.props.port,synthesize:bad}}/>);
 listen();await flush();expect(audioPlay).toHaveBeenCalledTimes(2);expect(create).toHaveBeenCalledTimes(2);expect(el("status")).toBeVisible();
});
it("no recognition outside a current question/opening; no listening unsupported or unapproved",()=>{
 const p=setup({scope:{...scope,question_id:null},checkedReply:"ABCDE1234F"});const app=render(<PlannerVoiceReview {...p.props}/>);expect(absent("recognize")).toBeNull();expect(absent("listen")).toBeNull();
 app.rerender(<PlannerVoiceReview {...p.props} allowed={false}/>);expect(absent("panel")).toBeNull();
 expect(p.recognize).not.toHaveBeenCalled();expect(p.synthesize).not.toHaveBeenCalled();
});
