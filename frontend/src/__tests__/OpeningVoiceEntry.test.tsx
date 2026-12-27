import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {BlueprintApp} from "../BlueprintApp";
import type {LocalRecognizer} from "../voice/openingPhraseLocal";

class Device{
 static available=vi.fn(); static last:Device|null=null; constructor(){Device.last=this;}
 private local=false; get processLocally(){return this.local;}set processLocally(v:boolean){this.local=v;}
 lang="";continuous=true;interimResults=true;start=vi.fn();stop=vi.fn();abort=vi.fn();
 onresult:LocalRecognizer["onresult"]=null;onend:LocalRecognizer["onend"]=null;onerror:LocalRecognizer["onerror"]=null;
}
const b=(v:string)=>screen.getByTestId(v), q=(v:string)=>screen.queryByTestId(v), click=(v:string)=>fireEvent.click(b(v)), late=()=>{
 const d=Device.last!,done=d.onend!,result=d.onresult!;
 return ()=>act(()=>{result({resultIndex:0,results:{length:1,0:{isFinal:true,length:1,0:{transcript:"Mend a bag"}}}});done();});
};
const capture=async()=>{click("opening-voice-open");click("opening-voice-check");await screen.findByTestId("opening-voice-consent");click("opening-voice-consent");await screen.findByTestId("opening-voice-finish");};
const original=Object.getOwnPropertyDescriptor(document,"permissionsPolicy");
beforeEach(()=>{vi.stubEnv("VITE_ENABLE_LOCAL_OPENING_VOICE","true");vi.stubGlobal("SpeechRecognition",Device);vi.stubGlobal("isSecureContext",true);
 Object.defineProperty(document,"permissionsPolicy",{configurable:true,value:{allowsFeature:(k:string)=>k==="on-device-speech-recognition"}});
 vi.spyOn(document,"visibilityState","get").mockReturnValue("visible");Device.available.mockReset().mockResolvedValue("available");Device.last=null;
});
afterEach(()=>{cleanup();if(original)Object.defineProperty(document,"permissionsPolicy",original);else Reflect.deleteProperty(document,"permissionsPolicy");
 vi.unstubAllGlobals();vi.unstubAllEnvs();vi.restoreAllMocks();});
it("cannot enter capture before adult choice, from learning or with the gate off",async()=>{
 render(<BlueprintApp/>);expect(q("opening-voice-open")).toBeNull();click("start-select-te");expect(q("opening-voice-open")).toBeNull();
 click("audience-learning");await screen.findByTestId("offline-learning-practice",{}, {timeout:8000});expect(q("opening-voice-open")).toBeNull();click("offline-learning-exit");vi.stubEnv("VITE_ENABLE_LOCAL_OPENING_VOICE","false");
 click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});expect(q("opening-voice-open")).toBeNull();expect(b("local-founder-opening-line")).toBeVisible();expect(Device.available).not.toHaveBeenCalled();
});
it("only explicitly reviewed words enter the existing opening line, and no intent, account write or provider is started",async()=>{
 const network=vi.fn(),write=vi.spyOn(Storage.prototype,"setItem");vi.stubGlobal("fetch",network);render(<BlueprintApp/>);click("start-select-en");click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});
 await capture();late()();const preview=await screen.findByTestId("opening-voice-preview");expect(b("local-founder-opening-line")).toHaveValue("");
 fireEvent.change(preview,{target:{value:"Mend a strap"}});click("opening-voice-use");expect(b("local-founder-opening-line")).toHaveValue("Mend a strap");expect(b("local-founder-opening-line")).toHaveFocus();
 expect(b("local-founder-mode-critique")).toBeVisible();expect(q("local-founder-review-offer")).toBeNull();
 expect(q("opening-voice-open")).toBeNull();expect(network).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
});
it("moves keyboard focus through explicit opt-in, listening, reviewed text, and back to typing",async()=>{
 render(<BlueprintApp/>);click("start-select-en");click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});b("opening-voice-open").focus();click("opening-voice-open");expect(b("opening-voice-check")).toHaveFocus();
 click("opening-voice-check");expect(await screen.findByTestId("opening-voice-consent")).toHaveFocus();
 click("opening-voice-consent");expect(await screen.findByTestId("opening-voice-finish")).toHaveFocus();late()();
 expect(await screen.findByTestId("opening-voice-preview")).toHaveFocus();click("opening-voice-discard");expect(b("local-founder-opening-line")).toHaveFocus();
});
it("late readiness does not take focus from someone who returned to typing",async()=>{
 let ready!:(s:string)=>void;Device.available.mockImplementation(()=>new Promise(r=>{ready=r;}));
 render(<BlueprintApp/>);click("start-select-en");click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});click("opening-voice-open");click("opening-voice-check");
 b("local-founder-opening-line").focus();await act(async()=>{ready("available");await Promise.resolve();});
 expect(await screen.findByTestId("opening-voice-consent")).toBeVisible();expect(b("local-founder-opening-line")).toHaveFocus();expect(Device.last).toBeNull();
});
it.each(["type","hide","locale","exit"] as const)("retires an outstanding take on %s and rejects late device callbacks",async why=>{
 render(<BlueprintApp/>);click("start-select-en");click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});await capture();const stale=late(),device=Device.last!;
 if(why==="type")fireEvent.change(b("local-founder-opening-line"),{target:{value:"Keep these words"}});
 if(why==="hide")click("local-founder-amounts-visibility");
 if(why==="locale")click("local-founder-language-hi");
 if(why==="exit")click("local-founder-exit");
 expect(device.abort).toHaveBeenCalledOnce();stale();expect(q("opening-voice-preview")).toBeNull();expect(q("opening-voice-use")).toBeNull();
 if(why==="type")expect(b("local-founder-opening-line")).toHaveValue("Keep these words");
});

async function speakIntent(words:string){
 click("intent-voice-open");click("intent-voice-check");await screen.findByTestId("intent-voice-consent");expect(Device.last).toBeNull();
 click("intent-voice-consent");await screen.findByTestId("intent-voice-finish");const d=Device.last!;
 act(()=>{d.onresult!({resultIndex:0,results:{length:1,0:{isFinal:true,length:1,0:{transcript:words}}}});d.onend!();});return screen.findByTestId("intent-voice-preview");
}
it.each([["en","I have a business idea","critique"],["te","naaku idea ledu","discover"],["hi","मैं पहले से कारोबार करती हूँ","operate"]] as const)("%s confirms only the exact visible route, without filling the opening line",async(locale,words,mode)=>{
 const io=vi.fn();vi.stubGlobal("fetch",io);const writes=vi.spyOn(Storage.prototype,"setItem");
 render(<BlueprintApp/>);click("start-select-"+locale);expect(q("intent-voice-open")).toBeNull();click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});
 const preview=await speakIntent(words);expect(preview).toHaveValue(words);expect(b("intent-voice-match")).toHaveTextContent(b("local-founder-mode-"+mode).textContent!);
 expect(b("local-founder-opening-line")).toHaveValue("");expect(b("local-founder-mode-"+mode)).toBeVisible();click("intent-voice-use");expect(q("local-founder-mode-"+mode)).toBeNull();expect(io).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});
it("preserves typed opening, abstains on a question, refuses edit/undo replay, and leaves selection for the existing opening review",async()=>{
 render(<BlueprintApp/>);click("start-select-en");click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});
 const opening=b("local-founder-opening-line");fireEvent.change(opening,{target:{value:"Mend my neighbor's bag"}});expect(q("opening-voice-open")).toBeNull();
 const preview=await speakIntent("I have a business idea?");expect(q("intent-voice-use")).toBeNull();
 fireEvent.change(preview,{target:{value:"Find an idea"}});const use=b("intent-voice-use");
 const old=Reflect.get(use,Object.keys(use).find(k=>k.startsWith("__reactProps$"))!).onClick;
 fireEvent.change(preview,{target:{value:"Help with my business"}});fireEvent.change(preview,{target:{value:"Find an idea"}});act(()=>old());
 expect(q("local-founder-opening-line-continue")).toBeNull();click("intent-voice-use");
 expect(b("local-founder-opening-line")).toHaveValue("Mend my neighbor's bag");expect(b("local-founder-mode-discover")).toHaveAttribute("aria-pressed","true");expect(b("local-founder-opening-line-continue")).toBeVisible();
});
it("manual path or Hide wins the same batch over an old spoken confirmation",async()=>{
 render(<BlueprintApp/>);click("start-select-te");click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});await speakIntent("naaku idea undi");
 const btn=b("intent-voice-use"),old=Reflect.get(btn,Object.keys(btn).find(k=>k.startsWith("__reactProps$"))!).onClick;
 act(()=>{click("local-founder-amounts-visibility");old();});expect(q("intent-voice-preview")).toBeNull();expect(q("local-founder-mode-critique")).toBeNull();
});

const enterFieldJourney=async(locale="en",mode="critique")=>{render(<BlueprintApp/>);click("start-select-"+locale);click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});click("local-founder-mode-"+mode);};
async function takeField(slot:string){
 click("guided-field-voice-open");click("guided-field-voice-"+slot);expect(b("guided-field-voice-target")).toHaveTextContent((b("local-founder-"+slot) as HTMLInputElement).labels![0].textContent!);
 click("field-voice-check");await screen.findByTestId("field-voice-consent");click("field-voice-consent");await screen.findByTestId("field-voice-finish");return Device.last!;
}
function finalWords(d:Device,words:string){const result=d.onresult!,end=d.onend!;return ()=>act(()=>{result({resultIndex:0,results:{length:1,0:{isFinal:true,length:1,0:{transcript:words}}}});end();});}
function retained(id:string){const el=b(id);return Reflect.get(el,Object.keys(el).find(k=>k.startsWith("__reactProps$"))!).onClick as ()=>void;}
it.each([["en","critique","offer","Repair a cloth bag","Repair a zip"],["te","discover","skill","బట్ట కుట్టడం","సంచి కుట్టడం"],["hi","critique","unit","बैग","थैला"]] as const)("reviews and applies only the chosen %s %s %s field",async(locale,mode,slot,words,edit)=>{
 const network=vi.fn(),write=vi.spyOn(Storage.prototype,"setItem");vi.stubGlobal("fetch",network);await enterFieldJourney(locale,mode);
 if(slot==="unit")click("local-founder-step-next");
 const d=await takeField(slot);finalWords(d,words)();const preview=await screen.findByTestId("field-voice-preview");expect(preview).toHaveValue(words);expect(b("local-founder-"+slot)).toHaveValue("");
 fireEvent.change(preview,{target:{value:edit}});click("field-voice-use");expect(b("local-founder-"+slot)).toHaveValue(edit);expect(b("local-founder-"+slot)).toHaveFocus();
 if(slot==="skill")expect(b("local-founder-offer")).toHaveValue("");if(slot==="unit")expect(b("local-founder-quantity")).toHaveValue("");
 expect(q("field-voice-preview")).toBeNull();expect(network).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
});
it("only fills a blank open place role and cancels a take on disclosure closure, including close and reopen before the old Use",async()=>{
 await enterFieldJourney("te");click("local-founder-step-next");click("local-founder-step-next");const disclosure=b("local-founder-scope") as HTMLDetailsElement;
 act(()=>{disclosure.open=true;});fireEvent.change(b("local-founder-work"),{target:{value:"కర్నూలు"}});click("local-founder-sell-not-applicable");
 click("guided-field-voice-open");expect(q("guided-field-voice-work")).toBeNull();expect(q("guided-field-voice-sell")).toBeNull();click("guided-field-voice-close");
 const active=await takeField("source"),late=finalWords(active,"మార్కెట్");await act(async()=>{disclosure.open=false;});expect(active.abort).toHaveBeenCalledOnce();late();expect(q("field-voice-preview")).toBeNull();
 act(()=>{disclosure.open=true;});const d=await takeField("source");finalWords(d,"మార్కెట్")();await screen.findByTestId("field-voice-use");const stale=retained("field-voice-use");
 await act(async()=>{disclosure.open=false;disclosure.open=true;stale();});expect(b("local-founder-source")).toHaveValue("");expect(q("field-voice-preview")).toBeNull();
 finalWords(await takeField("source"),"మార్కెట్")();await screen.findByTestId("field-voice-use");click("field-voice-use");expect(b("local-founder-source")).toHaveValue("మార్కెట్");
 expect(b("local-founder-work")).toHaveValue("కర్నూలు");expect(b("local-founder-deliver")).toHaveValue("");expect(q("local-founder-sell")).toBeNull();
});
it("rejects numeric/overlong unit text and an old field action after draft edits, retarget or navigation",async()=>{
 await enterFieldJourney();click("local-founder-step-next");const unit=b("local-founder-unit");finalWords(await takeField("unit"),"a".repeat(29))();const preview=await screen.findByTestId("field-voice-preview");
 expect(q("field-voice-use")).toBeNull();fireEvent.change(preview,{target:{value:"₹200"}});expect(q("field-voice-use")).toBeNull();
 fireEvent.change(preview,{target:{value:"bag"}});const old=retained("field-voice-use");
 act(()=>{fireEvent.change(unit,{target:{value:"manual"}});fireEvent.change(unit,{target:{value:""}});old();});expect(unit).toHaveValue("");
 const d=await takeField("unit"),after=finalWords(d,"bag");click("local-founder-step-back");after();expect(d.abort).toHaveBeenCalledOnce();expect(q("field-voice-preview")).toBeNull();expect(b("local-founder-offer")).toHaveValue("");
});
it("does not add field capture or capability probes with flag off; normal typed intake still works",async()=>{
 vi.stubEnv("VITE_ENABLE_LOCAL_OPENING_VOICE","false");await enterFieldJourney();expect(q("guided-field-voice-open")).toBeNull();fireEvent.change(b("local-founder-offer"),{target:{value:"Fix bag"}});expect(b("local-founder-offer")).toHaveValue("Fix bag");expect(Device.available).not.toHaveBeenCalled();expect(Device.last).toBeNull();
});

async function takeMove(){
 click("intake-voice-open");click("intake-voice-check");await screen.findByTestId("intake-voice-consent");click("intake-voice-consent");await screen.findByTestId("intake-voice-finish");return Device.last!;
}
it.each([["en","Next question","Previous question","Pause here"],["te","taruvati prashna","వెనక్కి","ఇక్కడ ఆపు"],["hi","अगला सवाल","peeche jao","यहीं रुकें"]] as const)("moves exactly one reviewed %s step, pauses locally and never checks or sends the trial",async(locale,next,back,pause)=>{
 const network=vi.fn(),writes=vi.spyOn(Storage.prototype,"setItem");vi.stubGlobal("fetch",network);await enterFieldJourney(locale);
 fireEvent.change(b("local-founder-offer"),{target:{value:"Repair bag"}});
 finalWords(await takeMove(),back)();const preview=await screen.findByTestId("intake-voice-preview");expect(q("intake-voice-use")).toBeNull();
 fireEvent.change(preview,{target:{value:next}});expect(b("intake-voice-match")).toBeVisible();expect(q("local-founder-unit")).toBeNull();
 const first=retained("intake-voice-use");click("intake-voice-use");act(()=>first());expect(b("local-founder-unit")).toBeVisible();expect(q("local-founder-scope")).toBeNull();
 finalWords(await takeMove(),back)();click("intake-voice-use");expect(b("local-founder-offer")).toHaveValue("Repair bag");
 click("local-founder-step-next");click("local-founder-step-next");
 finalWords(await takeMove(),next)();const end=await screen.findByTestId("intake-voice-preview");expect(q("intake-voice-use")).toBeNull();expect(b("local-founder-review-offer")).toBeVisible();
 fireEvent.change(end,{target:{value:pause}});click("intake-voice-use");expect(q("local-founder-offer")).toBeNull();expect(q("intake-voice-open")).toBeNull();click("local-founder-amounts-visibility");expect(b("local-founder-offer")).toHaveValue("Repair bag");
 expect(network).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});
it("only one field or navigation take can run; switching retires local device callbacks",async()=>{
 await enterFieldJourney();const field=await takeField("offer"),lateField=finalWords(field,"Bag repair");
 const nav=await takeMove(),lateNav=finalWords(nav,"Next question");expect(field.abort).toHaveBeenCalledOnce();lateField();expect(q("field-voice-preview")).toBeNull();
 click("guided-field-voice-open");expect(nav.abort).toHaveBeenCalledOnce();lateNav();expect(q("intake-voice-use")).toBeNull();expect(b("local-founder-offer")).toHaveValue("");
 click("guided-field-voice-close");finalWords(await takeMove(),"Next?")();expect(q("intake-voice-use")).toBeNull();const preview=b("intake-voice-preview");
 fireEvent.change(preview,{target:{value:"Next"}});const old=retained("intake-voice-use");act(()=>{fireEvent.change(b("local-founder-offer"),{target:{value:"Typed"}});old();});expect(b("local-founder-offer")).toHaveValue("Typed");expect(q("local-founder-unit")).toBeNull();
});
it("voice Next is unavailable on an explicitly invalid capacity field; correcting it restores intent without skipping review",async()=>{
 await enterFieldJourney();click("local-founder-step-next");fireEvent.change(b("local-founder-quantity"),{target:{value:"abc"}});
 finalWords(await takeMove(),"Next")();expect(q("intake-voice-use")).toBeNull();fireEvent.change(b("local-founder-quantity"),{target:{value:"2"}});
 finalWords(await takeMove(),"Next")();click("intake-voice-use");expect(b("local-founder-review-offer")).toBeVisible();
});
