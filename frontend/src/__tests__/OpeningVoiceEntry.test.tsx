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
it("cannot enter capture before adult choice, from learning or with the gate off",()=>{
 render(<BlueprintApp/>);expect(q("opening-voice-open")).toBeNull();click("start-select-te");expect(q("opening-voice-open")).toBeNull();
 click("audience-learning");expect(q("opening-voice-open")).toBeNull();click("offline-learning-exit");vi.stubEnv("VITE_ENABLE_LOCAL_OPENING_VOICE","false");
 click("audience-adult");expect(q("opening-voice-open")).toBeNull();expect(b("local-founder-opening-line")).toBeVisible();expect(Device.available).not.toHaveBeenCalled();
});
it("only explicitly reviewed words enter the existing opening line, and no intent, account write or provider is started",async()=>{
 const network=vi.fn(),write=vi.spyOn(Storage.prototype,"setItem");vi.stubGlobal("fetch",network);render(<BlueprintApp/>);click("start-select-en");click("audience-adult");
 await capture();late()();const preview=await screen.findByTestId("opening-voice-preview");expect(b("local-founder-opening-line")).toHaveValue("");
 fireEvent.change(preview,{target:{value:"Mend a strap"}});click("opening-voice-use");expect(b("local-founder-opening-line")).toHaveValue("Mend a strap");expect(b("local-founder-opening-line")).toHaveFocus();
 expect(b("local-founder-mode-critique")).toBeVisible();expect(q("local-founder-review-offer")).toBeNull();
 expect(q("opening-voice-open")).toBeNull();expect(network).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
});
it("moves keyboard focus through explicit opt-in, listening, reviewed text, and back to typing",async()=>{
 render(<BlueprintApp/>);click("start-select-en");click("audience-adult");b("opening-voice-open").focus();click("opening-voice-open");expect(b("opening-voice-check")).toHaveFocus();
 click("opening-voice-check");expect(await screen.findByTestId("opening-voice-consent")).toHaveFocus();
 click("opening-voice-consent");expect(await screen.findByTestId("opening-voice-finish")).toHaveFocus();late()();
 expect(await screen.findByTestId("opening-voice-preview")).toHaveFocus();click("opening-voice-discard");expect(b("local-founder-opening-line")).toHaveFocus();
});
it("late readiness does not take focus from someone who returned to typing",async()=>{
 let ready!:(s:string)=>void;Device.available.mockImplementation(()=>new Promise(r=>{ready=r;}));
 render(<BlueprintApp/>);click("start-select-en");click("audience-adult");click("opening-voice-open");click("opening-voice-check");
 b("local-founder-opening-line").focus();await act(async()=>{ready("available");await Promise.resolve();});
 expect(await screen.findByTestId("opening-voice-consent")).toBeVisible();expect(b("local-founder-opening-line")).toHaveFocus();expect(Device.last).toBeNull();
});
it.each(["type","hide","locale","exit"] as const)("retires an outstanding take on %s and rejects late device callbacks",async why=>{
 render(<BlueprintApp/>);click("start-select-en");click("audience-adult");await capture();const stale=late(),device=Device.last!;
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
 render(<BlueprintApp/>);click("start-select-"+locale);expect(q("intent-voice-open")).toBeNull();click("audience-adult");
 const preview=await speakIntent(words);expect(preview).toHaveValue(words);expect(b("intent-voice-match")).toHaveTextContent(b("local-founder-mode-"+mode).textContent!);
 expect(b("local-founder-opening-line")).toHaveValue("");expect(b("local-founder-mode-"+mode)).toBeVisible();click("intent-voice-use");expect(q("local-founder-mode-"+mode)).toBeNull();expect(io).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});
it("preserves typed opening, abstains on a question, refuses edit/undo replay, and leaves selection for the existing opening review",async()=>{
 render(<BlueprintApp/>);click("start-select-en");click("audience-adult");
 const opening=b("local-founder-opening-line");fireEvent.change(opening,{target:{value:"Mend my neighbor's bag"}});expect(q("opening-voice-open")).toBeNull();
 const preview=await speakIntent("I have a business idea?");expect(q("intent-voice-use")).toBeNull();
 fireEvent.change(preview,{target:{value:"Find an idea"}});const use=b("intent-voice-use");
 const old=Reflect.get(use,Object.keys(use).find(k=>k.startsWith("__reactProps$"))!).onClick;
 fireEvent.change(preview,{target:{value:"Help with my business"}});fireEvent.change(preview,{target:{value:"Find an idea"}});act(()=>old());
 expect(q("local-founder-opening-line-continue")).toBeNull();click("intent-voice-use");
 expect(b("local-founder-opening-line")).toHaveValue("Mend my neighbor's bag");expect(b("local-founder-mode-discover")).toHaveAttribute("aria-pressed","true");expect(b("local-founder-opening-line-continue")).toBeVisible();
});
it("manual path or Hide wins the same batch over an old spoken confirmation",async()=>{
 render(<BlueprintApp/>);click("start-select-te");click("audience-adult");await speakIntent("naaku idea undi");
 const btn=b("intent-voice-use"),old=Reflect.get(btn,Object.keys(btn).find(k=>k.startsWith("__reactProps$"))!).onClick;
 act(()=>{click("local-founder-amounts-visibility");old();});expect(q("intent-voice-preview")).toBeNull();expect(q("local-founder-mode-critique")).toBeNull();
});
