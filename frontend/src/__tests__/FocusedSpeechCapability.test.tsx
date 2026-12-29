import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {deviceSpeechCapability,voiceCopy} from "../voice/focusedSpeechCapability";
import type {LocalRecognizer} from "../voice/openingPhraseLocal";
import {DecisionReadAloud} from "../voice/DecisionReadAloud";
import {focusedSpokenRationale} from "../voice/focusedSpokenRationale";
import FounderLocalJourney from "../features/founder_local_journey";

class Device {
 static available=vi.fn(); static install=vi.fn();static last:Device|null=null;
 constructor(){Device.last=this;}
 private local=false;get processLocally(){return this.local}set processLocally(v:boolean){this.local=v}
 lang="";continuous=true;interimResults=true;start=vi.fn();stop=vi.fn();abort=vi.fn();
 onresult:LocalRecognizer["onresult"]=null;onend:LocalRecognizer["onend"]=null;onerror:LocalRecognizer["onerror"]=null;
}
const prop=Object.getOwnPropertyDescriptor(document,"permissionsPolicy");
beforeEach(()=>{
 vi.stubEnv("VITE_ENABLE_LOCAL_OPENING_VOICE","true");vi.stubGlobal("SpeechRecognition",Device);vi.stubGlobal("isSecureContext",true);
 Object.defineProperty(document,"permissionsPolicy",{configurable:true,value:{allowsFeature:()=>true}});
 vi.spyOn(document,"visibilityState","get").mockReturnValue("visible");
 Device.available.mockReset();Device.install.mockReset();Device.last=null;
});
afterEach(()=>{cleanup();if(prop)Object.defineProperty(document,"permissionsPolicy",prop);else Reflect.deleteProperty(document,"permissionsPolicy");vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs()});
const mount=(locale:"en"|"te"|"hi")=>render(<FounderLocalJourney initialLocale={locale} adultConfirmed presentation="focused" onExit={()=>{}}/>);
it.each(["en","te","hi"] as const)("reports only current local command/dictation packs, never installs or starts a mic for %s",async locale=>{
 Device.available.mockImplementation(async (opt:{quality:string})=>opt.quality==="command"?"downloadable":"unavailable");
 mount(locale);const cap=screen.getByTestId("local-founder-voice-capability");
 await waitFor(()=>expect(cap).toHaveAttribute("data-command","downloadable"));
 expect(cap).toHaveAttribute("data-dictation","unavailable");expect(screen.queryByTestId("intent-voice-consent")).toBeNull();
 expect(Device.available).toHaveBeenCalledWith({langs:[locale+"-IN"],processLocally:true,quality:"command"});
 expect(Device.available).toHaveBeenCalledWith({langs:[locale+"-IN"],processLocally:true,quality:"dictation"});
 expect(Device.install).not.toHaveBeenCalled();expect(Device.last).toBeNull();
 fireEvent.click(screen.getByTestId("local-founder-mode-critique"));expect(screen.getByTestId("local-founder-offer")).toBeVisible();expect(screen.queryByTestId("guided-field-voice-open")).toBeNull();
});
it.each(["te","hi"] as const)("device-neutral local voice fallback in %s retains typing, no installation or capture",async locale=>{
 Device.available.mockResolvedValue("unavailable");
 mount(locale);const cap=screen.getByTestId("local-founder-voice-capability");
 await waitFor(()=>expect(cap).toHaveAttribute("data-command","unavailable"));
 expect(cap).toHaveTextContent(voiceCopy[locale].unavailable);expect(cap).toHaveAttribute("data-dictation","unavailable");
 for(const label of [voiceCopy[locale].checking,voiceCopy[locale].unavailable,voiceCopy[locale].downloadable,voiceCopy[locale].downloading,voiceCopy[locale].detail,voiceCopy[locale].readUnavailable]){
  expect(label).not.toMatch(/ఫోన్|फ़ोन|फोन/u);
 }
 expect(voiceCopy[locale].unavailable).toContain(locale==="te"?"టైప్":"लिखें");
 expect(screen.queryByTestId("intent-voice-consent")).toBeNull();expect(Device.last).toBeNull();expect(Device.install).not.toHaveBeenCalled();
});
it("supported local command asks actual separate consent, validates edited transcript, then chooses one path",async()=>{
 const network=vi.fn();vi.stubGlobal("fetch",network);Device.available.mockImplementation(async (opt:{quality:string})=>opt.quality==="command"?"available":"unavailable");
 mount("en");const consent=await screen.findByTestId("intent-voice-consent");expect(Device.last).toBeNull();fireEvent.click(consent);
 await screen.findByTestId("intent-voice-finish");const d=Device.last!;expect(d.processLocally).toBe(true);expect(d.lang).toBe("en-IN");
 act(()=>{d.onresult!({resultIndex:0,results:{length:1,0:{isFinal:true,length:1,0:{transcript:"Find an idea"}}}});d.onend!()});
 const preview=await screen.findByTestId("intent-voice-preview");expect(preview).toHaveValue("Find an idea");expect(screen.getByTestId("local-founder-mode-critique")).toBeVisible();
 fireEvent.change(preview,{target:{value:"I have a business idea"}});fireEvent.click(screen.getByTestId("intent-voice-use"));expect(screen.getByTestId("local-founder-offer")).toBeVisible();expect(screen.queryByTestId("local-founder-skill-cook")).toBeNull();
 expect(Device.install).not.toHaveBeenCalled();expect(network).not.toHaveBeenCalled();
});
it("only a confirmed local dictation pack offers blank field voice, with actual dictation rechecked",async()=>{
 Device.available.mockImplementation(async (opt:{quality:string})=>opt.quality==="dictation"?"available":"unavailable");mount("en");
 const cap=screen.getByTestId("local-founder-voice-capability");await waitFor(()=>expect(cap).toHaveAttribute("data-dictation","available"));
 fireEvent.click(screen.getByTestId("local-founder-mode-critique"));fireEvent.click(await screen.findByTestId("guided-field-voice-open"));fireEvent.click(screen.getByTestId("guided-field-voice-offer"));
 fireEvent.click(screen.getByTestId("field-voice-check"));const consent=await screen.findByTestId("field-voice-consent");expect(Device.last).toBeNull();fireEvent.click(consent);await screen.findByTestId("field-voice-finish");
 const d=Device.last!;expect(d.processLocally).toBe(true);expect(d.lang).toBe("en-IN");
 expect(Device.available.mock.calls.filter(([opt])=>opt.quality==="dictation").length).toBeGreaterThanOrEqual(3);
 fireEvent.click(screen.getByTestId("local-founder-amounts-visibility"));expect(d.abort).toHaveBeenCalledOnce();expect(screen.queryByTestId("field-voice-preview")).toBeNull();
});
it("policy denial never queries a host capability",async()=>{Device.available.mockResolvedValue("available");const result=await deviceSpeechCapability("te",new AbortController().signal,()=>({secure:true,foreground:true,policy:false,api:Device}));expect(result.command).toBe("unavailable");expect(Device.available).not.toHaveBeenCalled()});

it.each(["en","te","hi"] as const)("inline local read-aloud speaks exactly the visible reason and step with local exact locale then stops (%s)",locale=>{
 class U{constructor(public text:string){}lang="";voice:unknown;onend:unknown;onerror:unknown}
 const exact={lang:locale+"-IN",localService:true},remote={lang:locale+"-IN",localService:false};
 const speak=vi.fn(),cancel=vi.fn();vi.stubGlobal("SpeechSynthesisUtterance",U);vi.stubGlobal("speechSynthesis",{getVoices:()=>[remote,exact],speak,cancel,speaking:false,pending:false,paused:false});
 const {unmount}=render(<DecisionReadAloud inline locale={locale} reason="buyerUnknown" next="writeOneQuestion" basis={1} current={()=>true}/>);
 const copy=focusedSpokenRationale[locale];expect(screen.getByTestId("focused-read-reason")).toHaveTextContent(copy.reasons.buyerUnknown);expect(screen.getByTestId("focused-read-next")).toHaveTextContent(copy.steps.writeOneQuestion);
 fireEvent.click(screen.getByTestId("decision-read-listen"));expect(speak).toHaveBeenCalledTimes(1);const utterance=speak.mock.calls[0][0];expect(utterance.voice).toBe(exact);expect(utterance.lang).toBe(locale+"-IN");expect(utterance.text).toBe(copy.reasons.buyerUnknown+" "+copy.steps.writeOneQuestion);
 fireEvent.click(screen.getByTestId("decision-read-stop"));expect(cancel).toHaveBeenCalledTimes(1);unmount();
});
