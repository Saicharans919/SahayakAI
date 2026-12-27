import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OpeningPhraseReview } from "./OpeningPhraseReview";
import { acceptedOpening, beginLocalPhrase, localPhraseAvailable, type VoiceHost, type LocalRecognizer } from "./openingPhraseLocal";
class Device {
 static available=vi.fn(); static install=vi.fn(); static last:Device|null=null;
 constructor(){Device.last=this;}
 private local=false;get processLocally(){return this.local;}set processLocally(v:boolean){this.local=v;}
 lang="";continuous=true;interimResults=true;
 start=vi.fn();stop=vi.fn();abort=vi.fn();
 onresult:LocalRecognizer["onresult"]=null;onend:LocalRecognizer["onend"]=null;onerror:LocalRecognizer["onerror"]=null;
 result(s:string,final=true){this.onresult?.({resultIndex:0,results:{length:1,0:{length:1,isFinal:final,0:{transcript:s}}}});}
}
const valid:VoiceHost=()=>({secure:true,foreground:true,policy:true,api:Device});
const ctx=()=>({audience:"adult",consent:"granted",policy:"allowed",locale:"en-IN",signal:new AbortController().signal} as const);
const click=(v:string)=>fireEvent.click(screen.getByTestId("opening-voice-"+v)), find=(s:string)=>screen.findByTestId("opening-voice-"+s);
const setup=(o:Partial<React.ComponentProps<typeof OpeningPhraseReview>>={})=>{
 const props={locale:"en" as const,audience:"adult" as const,allowed:true,basis:{},onUse:vi.fn(),host:valid,...o};
 return {...render(<OpeningPhraseReview {...props}/>),props};
};
beforeEach(()=>{vi.spyOn(document,"visibilityState","get").mockReturnValue("visible");Device.available.mockReset().mockResolvedValue("available");Device.install.mockClear();Device.last=null;});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it.each(["unavailable","downloadable","downloading","unknown",null])("cannot start for a noninstalled or unknown status: %s",async status=>{
 Device.available.mockResolvedValue(status);expect(await beginLocalPhrase(ctx(),vi.fn(),valid)).toBeNull();
 expect(Device.last).toBeNull();expect(Device.install).not.toHaveBeenCalled();
});
it.each(["secure","foreground","policy"] as const)("fails closed without %s",async k=>{
 const host=()=>({...valid(),[k]:false});expect(await localPhraseAvailable(ctx(),host)).toBe(false);expect(Device.available).not.toHaveBeenCalled();
});
it.each(["child","unknown"] as const)("does not expose speech or probe capabilities for %s",async audience=>{
 const {container}=setup({audience});expect(container).toBeEmptyDOMElement();expect(await beginLocalPhrase({...ctx(),audience},vi.fn(),valid)).toBeNull();expect(Device.available).not.toHaveBeenCalled();
});
it("won’t create a recognizer without native local-only support, or after a pending availability check is cancelled",async()=>{
 class Legacy {static available=vi.fn();}
 expect(await localPhraseAvailable(ctx(),()=>({...valid(),api:Legacy as unknown as typeof Device}))).toBe(false);expect(Legacy.available).not.toHaveBeenCalled();
 let resolve!:(s:string)=>void;Device.available.mockImplementation(()=>new Promise(r=>{resolve=r;}));
 const ctl=new AbortController(),pending=beginLocalPhrase({...ctx(),signal:ctl.signal},vi.fn(),valid);ctl.abort();resolve("available");
 expect(await pending).toBeNull();expect(Device.last).toBeNull();
});
it("requires actual local-only property and rejects an implementation which silently ignores the setter",async()=>{
 class Silent extends Device {override get processLocally(){return false;} override set processLocally(_:boolean){}}
 expect(await beginLocalPhrase(ctx(),vi.fn(),()=>({...valid(),api:Silent}))).toBeNull();
 expect(Device.last?.start).not.toHaveBeenCalled();
});
it.each(["en","te","hi"] as const)("one explicit %s take is editable, discardable, and does not apply until Use",async locale=>{
 const {props}=setup({locale});const fetch=vi.fn();vi.stubGlobal("fetch",fetch);const write=vi.spyOn(Storage.prototype,"setItem");
 click("open");expect(Device.available).not.toHaveBeenCalled();click("check");await find("consent");expect(Device.last).toBeNull();
 click("consent");await find("finish");const device=Device.last!;expect(device.processLocally).toBe(true);expect(device.lang).toBe(locale+"-IN");expect(device.start).toHaveBeenCalledOnce();
 act(()=>device.result("Mend a bag"));expect(screen.queryByTestId("opening-voice-preview")).toBeNull();click("finish");expect(device.stop).toHaveBeenCalledOnce();act(()=>device.onend?.());
 const box=await find("preview");expect(box).toHaveValue("Mend a bag");fireEvent.change(box,{target:{value:"Mend a shoe"}});expect(props.onUse).not.toHaveBeenCalled();
 click("use");expect(props.onUse).toHaveBeenCalledWith("Mend a shoe");expect(screen.queryByTestId("opening-voice-preview")).toBeNull();
 expect(fetch).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();expect(Device.install).not.toHaveBeenCalled();
});
it.each(["capturing","preview"] as const)("revoking the current predicate clears the %s immediately, even with unchanged basis",async stage=>{
 let active=true;const valid=()=>active;const {props,rerender,container}=setup({isCurrent:valid});
 click("open");click("check");await find("consent");click("consent");await find("finish");const d=Device.last!;
 if(stage==="preview"){act(()=>{d.result("Mend a bag");d.onend?.();});expect(await find("preview")).toHaveValue("Mend a bag");}
 active=false;rerender(<OpeningPhraseReview {...props}/>);expect(container).toBeEmptyDOMElement();if(stage==="capturing")expect(d.abort).toHaveBeenCalledOnce();
 active=true;rerender(<OpeningPhraseReview {...props}/>);expect(await find("open")).toBeVisible();expect(screen.queryByTestId("opening-voice-preview")).toBeNull();
});
it("aborts at the eight-second bound without using the phrase",async()=>{
 vi.useFakeTimers();
 try{const done=vi.fn(),session=await beginLocalPhrase(ctx(),done,valid);expect(session).not.toBeNull();
 vi.advanceTimersByTime(7999);expect(done).not.toHaveBeenCalled();vi.advanceTimersByTime(1);
 expect(Device.last?.abort).toHaveBeenCalledOnce();expect(done).toHaveBeenCalledWith(null);
 }finally{vi.useRealTimers();}
});
it("a queued exit before the start check finishes does not open the mic",async()=>{
 let safe=true;setup({isCurrent:()=>safe});click("open");click("check");await find("consent");
 let resolve!:(v:string)=>void;Device.available.mockImplementation(()=>new Promise(r=>{resolve=r;}));click("consent");safe=false;
 await act(async()=>{resolve("available");await Promise.resolve();});expect(Device.last).toBeNull();
});
it("changed scope aborts a capture and retained final callbacks cannot expose stale or rejected words",async()=>{
 const {props,rerender}=setup();click("open");click("check");await find("consent");click("consent");await find("finish");
 const d=Device.last!,late=d.onend!,result=d.onresult!;rerender(<OpeningPhraseReview {...props} basis={{}}/>);
 expect(d.abort).toHaveBeenCalledOnce();act(()=>{result({resultIndex:0,results:{length:1,0:{isFinal:true,length:1,0:{transcript:"Stale offer"}}}});late();});
 expect(screen.queryByTestId("opening-voice-preview")).toBeNull();expect(props.onUse).not.toHaveBeenCalled();
 expect(acceptedOpening("phone: 9999999999")).toBeNull();
});
it("rechecks availability at the consent tap, and permits returning to typing without starting",async()=>{
 const {props}=setup();click("open");click("check");await find("consent");Device.available.mockResolvedValue("downloading");click("consent");
 await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("isn’t available"));expect(Device.last).toBeNull();
 click("discard");expect(await find("open")).toBeVisible();expect(props.onUse).not.toHaveBeenCalled();
});
