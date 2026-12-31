import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";
import type {LocalRecognizer} from "../voice/openingPhraseLocal";
import {focusedDiscoveryInquiryCopy,focusedGuideCopy,skillLabel} from "../features/founder_local_journey/focused-guide-copy";

class Device {
 static available=vi.fn();static install=vi.fn();static last:Device|null=null;
 constructor(){Device.last=this;}
 private local=false;get processLocally(){return this.local;}set processLocally(v:boolean){this.local=v;}
 lang="";continuous=true;interimResults=true;start=vi.fn();stop=vi.fn();abort=vi.fn();
 onresult:LocalRecognizer["onresult"]=null;onend:LocalRecognizer["onend"]=null;onerror:LocalRecognizer["onerror"]=null;
}
type Locale="en"|"te"|"hi";
const id=(s:string)=>"local-founder-"+s,el=(s:string)=>screen.getByTestId(id(s)),q=(s:string)=>screen.queryByTestId(id(s));
const get=(s:string)=>screen.getByTestId(s),click=(s:string)=>fireEvent.click(get(s)),tap=(s:string)=>click(id(s));
const change=(s:string,value:string)=>fireEvent.change(el(s),{target:{value}});
const retained=(s:string)=>{const b=get(s);return Reflect.get(b,Object.keys(b).find(k=>k.startsWith("__reactProps$"))!).onClick as ()=>void;};
const original=Object.getOwnPropertyDescriptor(document,"permissionsPolicy");
const noPlanning=()=>{for(const x of ["quantity","availableMinutes","businessCash","review-offer","accepted","begin-practice"])expect(q(x)).toBeNull();};
beforeEach(()=>{
 vi.stubEnv("VITE_ENABLE_LOCAL_OPENING_VOICE","true");vi.stubGlobal("SpeechRecognition",Device);vi.stubGlobal("isSecureContext",true);
 Object.defineProperty(document,"permissionsPolicy",{configurable:true,value:{allowsFeature:()=>true}});
 vi.spyOn(document,"visibilityState","get").mockReturnValue("visible");Device.available.mockReset().mockResolvedValue("available");Device.install.mockReset();Device.last=null;
});
afterEach(()=>{cleanup();if(original)Object.defineProperty(document,"permissionsPolicy",original);else Reflect.deleteProperty(document,"permissionsPolicy");
 vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});
async function start(locale:Locale,dictation=true){
 const fetch=vi.fn(),write=vi.spyOn(Storage.prototype,"setItem"),owner=vi.fn(),records=vi.fn();vi.stubGlobal("fetch",fetch);
 Device.available.mockImplementation(async(opt:{quality:string})=>opt.quality==="dictation"&&!dictation?"unavailable":"available");
 render(<FounderLocalJourney initialLocale={locale} adultConfirmed presentation="focused" onExit={()=>{}} onOpenOwnerTask={owner} onOpenRecords={records}/>);
 await waitFor(()=>expect(el("voice-capability")).toHaveAttribute("data-dictation",dictation?"available":"unavailable"));tap("mode-discover");
 return ()=>{for(const spy of [fetch,write,owner,records,Device.install])expect(spy).not.toHaveBeenCalled();};
}
async function record(slot:string){
 click("guided-field-voice-open");click("guided-field-voice-"+slot);
 expect(get("guided-field-voice-target")).toHaveTextContent((el(slot) as HTMLTextAreaElement).labels![0].textContent!);
 click("field-voice-check");await screen.findByTestId("field-voice-consent");expect(Device.last).toBeNull();click("field-voice-consent");
 await screen.findByTestId("field-voice-finish");return Device.last!;
}
async function finish(d:Device,words:string){
 act(()=>{d.onresult!({resultIndex:0,results:{length:1,0:{isFinal:true,length:1,0:{transcript:words}}}});d.onend!();});
 return screen.findByTestId("field-voice-preview");
}
const cases=[
 ["en","I can grow mushrooms","I can grow oyster mushrooms","Grow oyster mushrooms to order, as a small fictional offer"],
 ["te","Nenu puttagodugulu penchagalanu","నాకు పుట్టగొడుగులు పెంచడం వచ్చు","ఊహాత్మకంగా ఆర్డరు మేరకు పుట్టగొడుగులు పెంచడం"],
 ["hi","Mujhe mushroom ugana aata hai","मुझे मशरूम उगाना आता है","काल्पनिक ऑर्डर पर मशरूम उगाना"]
] as const;
it.each(cases)("%s: no preset needed; explicit reviewed spoken skill survives and leads only to founder-authored buyer check",async(locale,words,edited,offer)=>{
 const safe=await start(locale);
 // A founder can speak before choosing one of the ordinary skill tiles.
 expect(el("skill")).toBeVisible();expect(el("skill")).toHaveAccessibleName(focusedGuideCopy(locale).otherSkill);
 expect(el("skill-other")).toHaveAttribute("aria-pressed","false");expect(el("skill")).toHaveValue("");
 const d=await record("skill"),preview=await finish(d,words);expect(d.processLocally).toBe(true);expect(d.lang).toBe(locale+"-IN");
 expect(preview).toHaveValue(words);expect(el("skill")).toHaveValue("");expect(el("offer")).toHaveValue("");
 fireEvent.change(preview,{target:{value:edited}});click("field-voice-use");
 expect(el("skill")).toHaveValue(edited);expect(el("skill")).toHaveFocus();expect(el("skill-other")).toHaveAttribute("aria-pressed","true");
 expect(q("skill-idea-0")).toBeNull();expect(el("offer")).toHaveValue("");expect(el("offer")).toHaveAccessibleDescription(focusedDiscoveryInquiryCopy(locale).authoredOfferPrompt);expect(q("early-buyer-inquiry")).toBeNull();noPlanning();
 tap("skill-observation-open");expect(el("skill-observation-words")).toHaveTextContent(edited);expect(q("offer")).toBeNull();expect(q("discovery-open")).toBeNull();
 noPlanning();tap("skill-observation-author");expect(el("skill")).toHaveValue(edited);expect(el("offer")).toHaveValue("");expect(el("offer")).toHaveAccessibleDescription(focusedDiscoveryInquiryCopy(locale).authoredOfferPrompt);
 change("offer",offer);expect(el("offer")).toHaveValue(offer);expect(q("authored-offer-prompt")).toBeNull();tap("buyer-open");tap("buyer-unknown");tap("buyer-review");
 expect(el("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");expect(el("buyer-change-criterion")).toBeVisible();
 expect(q("step-next")).toBeVisible();noPlanning();safe();
});
it.each(["en","te","hi"] as const)("%s: speaking exact preset label remains authored; no automatic category or offer",async locale=>{
 const safe=await start(locale);
 await finish(await record("skill"),skillLabel(locale,"cook"));click("field-voice-use");
 expect(el("skill")).toHaveValue(skillLabel(locale,"cook"));expect(el("skill-other")).toHaveAttribute("aria-pressed","true");
 expect(el("skill-cook")).toHaveAttribute("aria-pressed","false");expect(q("skill-idea-0")).toBeNull();expect(el("offer")).toHaveValue("");noPlanning();safe();
});
it.each(["en","te","hi"] as const)("%s: unavailable dictation preserves manual choice, typed custom path and no misleading voice slot",async locale=>{
 const safe=await start(locale,false);expect(q("skill")).toBeNull();expect(screen.queryByTestId("guided-field-voice-open")).toBeNull();
 tap("skill-other");expect(el("skill")).toBeVisible();change("skill","Fictional skill");expect(el("skill")).toHaveValue("Fictional skill");noPlanning();safe();
});
it("typed preset, Hide, and stale old speech confirmation cannot overwrite a deliberate choice",async()=>{
 const safe=await start("en");await finish(await record("skill"),"I cannot sew");const stale=retained("field-voice-use");
 tap("skill-cook");act(()=>stale());expect(q("skill")).toBeNull();expect(el("skill-cook")).toHaveAttribute("aria-pressed","true");expect(el("offer")).toHaveValue("");
 tap("skill-other");expect(el("skill")).toBeVisible();expect(el("skill")).toHaveValue("");act(()=>stale());expect(el("skill")).toHaveValue("");
 tap("amounts-visibility");act(()=>stale());expect(q("skill")).toBeNull();tap("amounts-visibility");expect(el("skill")).toHaveValue("");act(()=>stale());expect(el("skill")).toHaveValue("");noPlanning();safe();
});
it("field consent and review stay bound to the exact visible authored offer label, not the skill slot",async()=>{
 const safe=await start("en");expect(el("offer")).toHaveAccessibleName(focusedGuideCopy("en").editIdea);
 const d=await record("offer");await finish(d,"Fictional oyster mushroom offer");expect(el("skill")).toHaveValue("");expect(el("offer")).toHaveValue("");click("field-voice-use");
 expect(el("offer")).toHaveValue("Fictional oyster mushroom offer");expect(el("skill")).toHaveValue("");expect(el("early-buyer-inquiry")).toBeVisible();noPlanning();safe();
});
