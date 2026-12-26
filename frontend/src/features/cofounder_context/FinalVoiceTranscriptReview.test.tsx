import {useState} from "react";
import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import type {CoFounderFinalTurnPayload,CoFounderStreamEvent} from "../../api/client";
import type {CoFounderTurnEntry} from "../../screens/CoFounderWorkspace";
import {admitReturnedVoiceText as admit} from "./finalVoiceTranscript";
import type {ReviewLanguage} from "./review";
const noop=()=>{};
const id=(k:string)=>"final-voice-review-"+k;
const q=(key:string)=>screen.getByTestId(key),click=(key:string)=>fireEvent.click(q(key)),set=(key:string,value:string)=>fireEvent.change(q(key),{target:{value}});
const main="cofounder-text-input";
const payload=(locale:ReviewLanguage,text:string,turnId="turn_voice_fixture"):CoFounderFinalTurnPayload=>({
  founder_case:null,proposals:[],research_resources:[],error:null,
  turn:{turn_id:turnId,transcript:text,assistant_reply:"Fixture reply",spoken_reply:"Fixture reply",language_code:locale+"-IN",intent:"explore_business",
    workflow_stage:"S1_IDEA_SETUP",completed_stages:[],next_suggestions:[],proposal:null,provider:"fixture",resolved_area_type:"metro",
    resolved_state:null,resolved_pincode:null},
});
const scope=(locale:ReviewLanguage)=>({source:"voice_final" as const,locale,current:true,permitted:true,duplicate:false});
function retained(key:string){
  const node=q(key),k=Object.keys(node).find(x=>x.startsWith("__reactProps$"));const cb=k&&Reflect.get(node,k).onClick;
  if(typeof cb!=="function")throw Error("Not a committed handler");return ()=>cb();
}
function marker(){
  // Inert in-memory NON-audio marker for the mocked API boundary, never a real file/device or upload.
  fireEvent.change(q("cofounder-audio-upload"),{target:{files:[new File(["mock boundary marker, not audio"],"fixture.bin",{type:"application/octet-stream"})]}});
}
function confirmTestContext(){click("personal-context-open");set("personal-context-state","Telangana");set("personal-context-hours","1");click("personal-context-confirm");}
async function mounted(locale:ReviewLanguage,enabled=true){
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_COFOUNDER_FINAL_VOICE_TEXT_REVIEW",String(enabled));
  vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","true");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM","true");
  vi.stubEnv("VITE_ENABLE_REVIEWED_DISCOVERY_COMPARE","true");
  vi.stubEnv("VITE_ENABLE_REVIEWED_DISCOVERY_OFFERS","true");
  vi.stubEnv("VITE_ENABLE_REVIEWED_DISCOVERY_GOODS","false");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_FOUNDER_TURN_REVIEW","false");
  const deny=()=>{throw Error("No real media, socket or external call in a synthetic fixture");};
  const fetch=vi.fn(deny);vi.stubGlobal("fetch",fetch);vi.stubGlobal("WebSocket",vi.fn(deny));vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(deny);
  const {apiClient}=await import("../../api/client");
  const voice=vi.spyOn(apiClient,"coFounderVoiceStream").mockRejectedValue(Error("No real voice request"));
  const text=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(Error("No real text request"));
  const reviewed=vi.spyOn(apiClient,"streamReviewedIntent").mockRejectedValue(Error("No real enum request"));
  const apply=vi.spyOn(apiClient,"coFounderApply").mockImplementation(deny);
  const interpret=vi.spyOn(apiClient,"interpretFounderTurn").mockImplementation(deny);
  const {CoFounderWorkspace}=await import("../../screens/CoFounderWorkspace");
  const {EMPTY_COFOUNDER_STATE}=await import("../../app/coFounderStore");
  const {getTranslations}=await import("../../i18n");
  function Harness({hide=false,owner="owner-a",allowed=true}:{hide?:boolean;owner?:string;allowed?:boolean}){
    const [turns,setTurns]=useState<CoFounderTurnEntry[]>([]);
    return <CoFounderWorkspace t={getTranslations(locale)} language={locale} voiceAllowed={allowed} silentMode slowVoice={false} hideAmounts={hide}
      authToken={owner} practiceMode={false} authenticated businessCategory="custom" offeringName="" dailyHours={1} capitalFirewall={null}
      fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE} turns={turns} onTurnsChange={setTurns}
      onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop} onSchemesChecked={noop} onOpenAuth={noop}
      onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop}/>;
  }
  const ui=render(<Harness/>);
  await screen.findByTestId("reviewed-intent-open");
  // Real personalized audio needs reviewed context before the mock upload; never assume a State or hours.
  confirmTestContext();
  return {ui,Harness,voice,text,reviewed,apply,interpret,fetch};
}
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();});

test("successful exact final text is bounded, provenance and consent explicit; no guessed fallback or unsafe interior",()=>{
  const value="bag repair పని",p=payload("te",value);
  expect(admit(p,scope("te"),value)).toEqual({turnId:"turn_voice_fixture",locale:"te",literal:value});
  for(const s of [{...scope("te"),current:false},{...scope("te"),permitted:false},{...scope("te"),duplicate:true},{...scope("te"),locale:"hi" as const}])
    expect(admit(p,s,value)).toBeNull();
  expect(admit({...p,turn:{...p.turn!,intent:"cancel"}},scope("te"),value)).toBeNull();
  expect(admit({...p,turn:null,error:{code:"turn_failed",retryable:false}},scope("te"),value)).toBeNull();
  expect(admit(p,scope("te"),"normalized replacement")).toBeNull();
  for(const raw of [""," ","repair bags phone: 9999999999","repair bags test@example.invalid","https://example.invalid","word ".repeat(70),"line\nother"]){
    expect(admit(payload("te",raw),scope("te"),raw)).toBeNull();
  }
});

test.each([["te","naaku bag repair పని"],["hi","kapde का cover"],["en","repair bags"]] as const)(
  "completed %s remote result only after promise, optional separate draft and A10 use preserve main typed words",async(locale,words)=>{
  const w=await mounted(locale);const typed="Typed draft stays here";set(main,typed);const final=payload(locale,words);
  let finish!:(x:CoFounderFinalTurnPayload)=>void;
  w.voice.mockImplementationOnce((_form,onEvent)=>{
    // Even a mocked final callback before completion is not admission.
    onEvent({version:1,turn_id:final.turn!.turn_id,seq:1,type:"final_turn",payload:final} as CoFounderStreamEvent);
    return new Promise(resolve=>{finish=resolve;});
  });
  marker();await waitFor(()=>expect(w.voice).toHaveBeenCalledTimes(1));expect(screen.queryByTestId(id("open"))).toBeNull();
  await act(async()=>{finish(final);});await screen.findByTestId(id("open"));
  expect(q(main)).toHaveValue(typed);click(id("open"));expect(q(id("literal"))).toHaveTextContent(words);
  expect(screen.queryByTestId(id("draft"))).toBeNull();expect(q(main)).toHaveValue(typed);
  click(id("use"));expect(q(id("draft"))).toHaveValue(words);expect(q(main)).toHaveValue(typed);
  await screen.findByTestId("reviewed-intent-open");
  // Optional separate enum-only decision path, deliberately invoked.
  w.reviewed.mockResolvedValueOnce({version:1,turn_id:"turn_reviewed_fixture",seq:1,type:"final_turn",payload:{reviewed_intent_result:{
    version:1,intent:"discover",status:"needs_clarification",next_check:"clarify_available_tools_time",evidence:"noneAdmitted",action_authorized:false}}});
  click("reviewed-intent-open");set("reviewed-intent-purpose","discover");set("reviewed-intent-basis","unknown");click("reviewed-intent-review");
  click("reviewed-intent-send");await screen.findByTestId("earning-offer-open");click("earning-offer-open");
  click("earning-literal-task-whole");expect(q("earning-literal-task-literal")).toHaveTextContent(words);
  click("earning-literal-task-confirm");expect(q("earning-offer-task")).toHaveValue(words);
  expect(JSON.stringify(w.reviewed.mock.calls[0]?.[0])).not.toContain(words);
  expect(w.voice).toHaveBeenCalledTimes(1);expect(w.text).not.toHaveBeenCalled();expect(w.interpret).not.toHaveBeenCalled();expect(w.apply).not.toHaveBeenCalled();expect(w.fetch).not.toHaveBeenCalled();
  set(id("draft"),"changed local wording");expect(screen.queryByTestId("earning-offer-panel")).toBeNull();expect(q(main)).toHaveValue(typed);
  click(id("close"));expect(screen.queryByTestId(id("panel"))).toBeNull();expect(q(main)).toHaveValue(typed);
},15000);

test("owner switch, consent revocation and Hide retire old final/preview even if the mocked promise ignores abort",async()=>{
  const w=await mounted("en");let done!:(v:CoFounderFinalTurnPayload)=>void;
  w.voice.mockImplementationOnce(()=>new Promise(r=>{done=r;}));marker();await waitFor(()=>expect(w.voice).toHaveBeenCalledTimes(1));
  w.ui.rerender(<w.Harness owner="owner-b"/>);await act(async()=>done(payload("en","repair bags")));
  expect(screen.queryByTestId(id("open"))).toBeNull();
  expect(screen.queryByTestId("personal-context-confirmed")).toBeNull();confirmTestContext();
  w.voice.mockResolvedValueOnce(payload("en","new task","turn_new_voice"));marker();await screen.findByTestId(id("open"));click(id("open"));
  const old=retained(id("use"));w.ui.rerender(<w.Harness owner="owner-b" hide/>);act(()=>old());expect(screen.queryByTestId(id("draft"))).toBeNull();
  w.ui.rerender(<w.Harness owner="owner-b"/>);confirmTestContext();w.voice.mockResolvedValueOnce(payload("en","third task","turn_third_voice"));marker();
  await screen.findByTestId(id("open"));click(id("open"));const revoked=retained(id("use"));
  w.ui.rerender(<w.Harness owner="owner-b" allowed={false}/>);act(()=>revoked());expect(screen.queryByTestId(id("panel"))).toBeNull();
  expect(w.text).not.toHaveBeenCalled();expect(w.fetch).not.toHaveBeenCalled();
},15000);

test("default-off voice answer, duplicate voice result, and a normal typed reply never create extra local transcript review",async()=>{
  const off=await mounted("en",false);off.voice.mockResolvedValueOnce(payload("en","repair bags"));marker();
  await waitFor(()=>expect(off.voice).toHaveBeenCalledTimes(1));await waitFor(()=>expect(screen.queryByTestId("cofounder-thinking")).toBeNull());
  expect(screen.queryByTestId(id("panel"))).toBeNull();cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();
  const w=await mounted("en");const p=payload("en","repair bags");w.voice.mockResolvedValueOnce(p);marker();await screen.findByTestId(id("open"));
  click(id("close"));w.voice.mockResolvedValueOnce(p);marker();await waitFor(()=>expect(w.voice).toHaveBeenCalledTimes(2));
  await waitFor(()=>expect(screen.queryByTestId("cofounder-thinking")).toBeNull());expect(screen.queryByTestId(id("panel"))).toBeNull();
  w.text.mockResolvedValueOnce(payload("en","typed answer","turn_typed_fixture"));set(main,"A different typed request");click("cofounder-send-btn");
  await waitFor(()=>expect(w.text).toHaveBeenCalledTimes(1));await waitFor(()=>expect(screen.queryByTestId("cofounder-thinking")).toBeNull());
  expect(screen.queryByTestId(id("panel"))).toBeNull();expect(w.fetch).not.toHaveBeenCalled();
},15000);
