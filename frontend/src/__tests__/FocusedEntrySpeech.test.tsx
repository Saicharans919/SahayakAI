import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";
import {voiceCopy} from "../voice/focusedSpeechCapability";
import type {LocalRecognizer} from "../voice/openingPhraseLocal";

class Device {
 static available=vi.fn();static install=vi.fn();static last:Device|null=null;
 constructor(){Device.last=this;}
 private local=false;get processLocally(){return this.local;}set processLocally(value:boolean){this.local=value;}
 lang="";continuous=true;interimResults=true;start=vi.fn();stop=vi.fn();abort=vi.fn();
 onresult:LocalRecognizer["onresult"]=null;onend:LocalRecognizer["onend"]=null;onerror:LocalRecognizer["onerror"]=null;
}
class Utterance {
 voice:unknown=null;lang="";onend:(()=>void)|null=null;onerror:(()=>void)|null=null;
 constructor(public text:string){}
}
const locales=["en","te","hi"] as const;
const by=(id:string)=>screen.getByTestId(id),q=(id:string)=>screen.queryByTestId(id);
const click=(id:string)=>fireEvent.click(by(id)),path=(name:string)=>"local-founder-"+name;
const retained=(id:string)=>{const el=by(id);return Reflect.get(el,Object.keys(el).find(k=>k.startsWith("__reactProps$"))!).onClick as ()=>void;};
const originalPolicy=Object.getOwnPropertyDescriptor(document,"permissionsPolicy");
let visibility:"visible"|"hidden"="visible";
const setupSpeech=(locale:typeof locales[number])=>{
 const sameRemote={lang:locale+"-IN",localService:false},otherLocal={lang:"fr-FR",localService:true},exact={lang:locale+"-IN",localService:true};
 const target=new EventTarget(),speak=vi.fn(),cancel=vi.fn(),getVoices=vi.fn(()=>[sameRemote,otherLocal,exact]);
 const speech=Object.assign(target,{getVoices,speak,cancel,speaking:false,pending:false,paused:false});
 vi.stubGlobal("speechSynthesis",speech);vi.stubGlobal("SpeechSynthesisUtterance",Utterance);
 return {speech,speak,cancel,getVoices,exact,sameRemote,otherLocal};
};
const mount=(locale:typeof locales[number],adult=true)=>render(<FounderLocalJourney initialLocale={locale} adultConfirmed={adult} presentation="focused" onExit={()=>{}}/>);
const ready=async()=>await screen.findByTestId("entry-read-listen");
beforeEach(()=>{
 vi.stubEnv("VITE_ENABLE_LOCAL_OPENING_VOICE","true");vi.stubGlobal("SpeechRecognition",Device);vi.stubGlobal("isSecureContext",true);
 Object.defineProperty(document,"permissionsPolicy",{configurable:true,value:{allowsFeature:()=>true}});
 visibility="visible";vi.spyOn(document,"visibilityState","get").mockImplementation(()=>visibility);
 Device.available.mockReset().mockResolvedValue("available");Device.install.mockReset();Device.last=null;
});
afterEach(()=>{cleanup();if(originalPolicy)Object.defineProperty(document,"permissionsPolicy",originalPolicy);else Reflect.deleteProperty(document,"permissionsPolicy");
 vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();});
function complete(d:Device,words:string){
 act(()=>{d.onresult!({resultIndex:0,results:{length:1,0:{isFinal:true,length:1,0:{transcript:words}}}});d.onend!();});
}

it.each(locales)("reads only the visible heading and three choices in %s, without mic, data, navigation or automatic playback",async locale=>{
 const a=setupSpeech(locale),network=vi.fn(),write=vi.spyOn(Storage.prototype,"setItem");vi.stubGlobal("fetch",network);
 mount(locale);await ready();expect(a.speak).not.toHaveBeenCalled();expect(Device.last).toBeNull();
 const expected=[screen.getByRole("heading",{level:1}).textContent,...["critique","discover","operate"].map(mode=>by(path("mode-"+mode)).textContent)].join(". ");
 const staleConsent=retained("intent-voice-consent"),listen=retained("entry-read-listen");
 click("entry-read-listen");expect(a.speak).toHaveBeenCalledOnce();
 const u=a.speak.mock.calls[0]![0] as Utterance;
 expect(u.text).toBe(expected);expect(u.voice).toBe(a.exact);expect(u.lang).toBe(locale+"-IN");
 expect(q("intent-voice-consent")).toBeNull();act(()=>{staleConsent();listen();});expect(Device.last).toBeNull();expect(a.speak).toHaveBeenCalledOnce();
 expect(by(path("mode-critique"))).toBeVisible();expect(by(path("mode-discover"))).toBeVisible();expect(by(path("mode-operate"))).toBeVisible();
 expect(q(path("offer"))).toBeNull();expect(network).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();expect(Device.install).not.toHaveBeenCalled();
 click("entry-read-stop");expect(a.cancel).toHaveBeenCalledOnce();expect(u.onend).toBeNull();expect(u.onerror).toBeNull();
 expect(by("intent-voice-consent")).toBeVisible();expect(Device.last).toBeNull();click(path("mode-critique"));expect(by(path("offer"))).toBeVisible();
});

it.each([[ "en","Repair bags" ],["te","sanchi kuttadam"],["hi","थैला सिलना"]] as const)("truthfully advertises dictation-only %s then reviews a spoken detail before using it",async(locale,words)=>{
 const a=setupSpeech(locale),network=vi.fn(),write=vi.spyOn(Storage.prototype,"setItem");vi.stubGlobal("fetch",network);
 Device.available.mockImplementation(async (opt:{quality:string})=>opt.quality==="dictation"?"available":"unavailable");
 mount(locale);const cap=by(path("voice-capability"));await waitFor(()=>expect(cap).toHaveAttribute("data-dictation","available"));
 expect(cap).toHaveTextContent(voiceCopy[locale].dictationOnly);expect(q("intent-voice-consent")).toBeNull();expect(Device.last).toBeNull();
 click(path("mode-critique"));click("guided-field-voice-open");click("guided-field-voice-offer");click("field-voice-check");
 await screen.findByTestId("field-voice-consent");expect(Device.last).toBeNull();click("field-voice-consent");await screen.findByTestId("field-voice-finish");
 complete(Device.last!,words);const preview=await screen.findByTestId("field-voice-preview");expect(preview).toHaveValue(words);expect(by(path("offer"))).toHaveValue("");
 click("field-voice-use");expect(by(path("offer"))).toHaveValue(words);expect(by(path("offer"))).toHaveFocus();expect(network).not.toHaveBeenCalled();
 expect(write).not.toHaveBeenCalled();expect(a.speak).not.toHaveBeenCalled();expect(Device.install).not.toHaveBeenCalled();
});

it("blocks old and new listen buttons throughout capture and transcript review; only Use chooses the path",async()=>{
 const a=setupSpeech("te"),network=vi.fn();vi.stubGlobal("fetch",network);mount("te");await ready();
 const stale=retained("entry-read-listen");click("intent-voice-consent");await screen.findByTestId("intent-voice-finish");
 const d=Device.last!;expect(d.processLocally).toBe(true);expect(by("entry-read-listen")).toBeDisabled();act(()=>stale());click("entry-read-listen");expect(a.speak).not.toHaveBeenCalled();
 // Device voice-list refresh is not a user action; it must not consume the take.
 act(()=>a.speech.dispatchEvent(new Event("voiceschanged")));expect(by("intent-voice-finish")).toBeVisible();
 complete(d,"naaku idea ledu");const preview=await screen.findByTestId("intent-voice-preview");expect(preview).toHaveValue("naaku idea ledu");
 expect(by("entry-read-listen")).toBeDisabled();act(()=>stale());expect(a.speak).not.toHaveBeenCalled();expect(by(path("mode-discover"))).toBeVisible();
 click("intent-voice-use");expect(q(path("mode-discover"))).toBeNull();expect(by(path("skill-cook"))).toBeVisible();expect(network).not.toHaveBeenCalled();
});

it.each(["hide","language","manual","pagehide","background","unmount"] as const)("stops current read-aloud on %s, rejects retained Listen and stale completion",async reason=>{
 const a=setupSpeech("en");const {unmount}=mount("en");await ready();const old=retained("entry-read-listen");
 click("entry-read-listen");const u=a.speak.mock.calls[0]![0] as Utterance,finish=u.onend!;
 if(reason==="hide")click(path("amounts-visibility"));
 if(reason==="language"){const menu=by(path("language-menu")) as HTMLDetailsElement;act(()=>{menu.open=true;});click(path("language-hi"));}
 if(reason==="manual")click(path("mode-critique"));
 if(reason==="pagehide")act(()=>window.dispatchEvent(new Event("pagehide")));
 if(reason==="background"){visibility="hidden";act(()=>document.dispatchEvent(new Event("visibilitychange")));}
 if(reason==="unmount")unmount();
 expect(a.cancel).toHaveBeenCalledOnce();expect(u.onend).toBeNull();act(()=>{finish();old();});expect(a.speak).toHaveBeenCalledOnce();expect(q("entry-read-stop")).toBeNull();
});

it("never reads with a remote or different-language voice after readiness and doesn't cancel unrelated audio",async()=>{
 const a=setupSpeech("en");mount("en");await ready();
 a.getVoices.mockReturnValue([a.otherLocal,a.sameRemote]);click("entry-read-listen");expect(by("entry-read-status")).toBeVisible();expect(a.speak).not.toHaveBeenCalled();
 a.getVoices.mockReturnValue([a.exact]);a.speech.speaking=true;click("entry-read-listen");expect(by("entry-read-status")).toHaveTextContent("Other audio");expect(a.speak).not.toHaveBeenCalled();expect(a.cancel).not.toHaveBeenCalled();
 a.speech.speaking=false;click("entry-read-listen");const u=a.speak.mock.calls[0]![0] as Utterance;act(()=>u.onend!());expect(by("entry-read-listen")).toBeVisible();expect(a.cancel).not.toHaveBeenCalled();
});

it("can hear choices when speech recognition is unavailable, but never starts a recognizer",async()=>{
 const a=setupSpeech("hi");Device.available.mockResolvedValue("unavailable");mount("hi");await ready();
 expect(q("intent-voice-consent")).toBeNull();click("entry-read-listen");expect(a.speak).toHaveBeenCalledOnce();expect(Device.last).toBeNull();expect(Device.install).not.toHaveBeenCalled();
});
it.each(["not-adult","gate-off"] as const)("does not expose entry audio or query speech with %s",reason=>{
 const a=setupSpeech("en");if(reason==="gate-off")vi.stubEnv("VITE_ENABLE_LOCAL_OPENING_VOICE","false");
 mount("en",reason!=="not-adult");expect(q("entry-read-listen")).toBeNull();expect(q("intent-voice-consent")).toBeNull();expect(Device.available).not.toHaveBeenCalled();expect(a.getVoices).not.toHaveBeenCalled();
});
