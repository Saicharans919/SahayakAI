import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { CanvasLocale } from "../founder_canvas/model";
import FounderLocalJourney from "./index";
import {BlueprintApp} from "../../BlueprintApp";
import { privateTrialCopy } from "./private-trial-rationale-copy";

afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const locales: CanvasLocale[] = ["te", "hi", "en"];

function disclose(part: string) {
  const details = get(part) as HTMLDetailsElement;
  if (!details.open) fireEvent.click(details.querySelector("summary")!);
}

function enterOffer(tool: "available" | "unavailable" | "unsure" | null, withBuyer = true,
  offer = "Fictional backpack strap repair marker 821") {
  click("adult");
  click("mode-operate");
  write("offer", offer);
  write("unit", "strap");
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "15");
  for (const key of ["work", "sell", "deliver"]) write(key, "Fictional " + key + " marker 571");
  click("source-not-applicable");
  click("cash-estimate");
  write("unitCost", "73.25");
  write("businessCash", "151.57");
  click("terms-noOther");
  if (tool) {
    disclose("resource-section");
    click("resource-" + tool);
  }
  if (withBuyer) {
    click("buyer-open");
    click("buyer-observed");
    click("buyer-existingWorkaround");
    click("buyer-review");
  }
}

function fakeSpeech(locale:CanvasLocale){
 const tag=locale+"-IN",right={lang:tag,localService:true},remote={lang:tag,localService:false},other={lang:"en-GB",localService:true};
 class FakeUtterance{voice:unknown=null;lang="";onend:(()=>void)|null=null;onerror:(()=>void)|null=null;constructor(public text:string){}}
 const getVoices=vi.fn(()=>[remote,other,right]),speak=vi.fn((_u:FakeUtterance)=>{}),cancel=vi.fn();
 vi.stubGlobal("speechSynthesis",{getVoices,speak,cancel,speaking:false,pending:false,paused:false});
 vi.stubGlobal("SpeechSynthesisUtterance",FakeUtterance);vi.stubGlobal("isSecureContext",true);return {right,remote,other,getVoices,speak,cancel};
}
function reviewForRead(locale:CanvasLocale){render(<FounderLocalJourney initialLocale={locale} onExit={()=>{}}/>);enterOffer("available");click("review-offer");disclose("private-trial-rationale");}
const voiceButton=(k:string)=>screen.getByTestId("decision-read-"+k);
test.each(locales)("%s: an explicit Listen speaks only the exact two visible static captions with the matching local voice; Stop never changes the plan",locale=>{
 vi.stubEnv("VITE_ENABLE_LOCAL_DECISION_READ_ALOUD","true");const a=fakeSpeech(locale),net=vi.fn(),storage=vi.spyOn(Storage.prototype,"setItem");vi.stubGlobal("fetch",net);reviewForRead(locale);
 expect(a.getVoices).not.toHaveBeenCalled();expect(a.speak).not.toHaveBeenCalled();fireEvent.click(voiceButton("listen"));expect(a.speak).toHaveBeenCalledTimes(1);
 const u=a.speak.mock.calls[0]![0];expect(u.text).toBe(get("private-trial-reason").textContent+" "+get("private-trial-next").textContent);expect(u.text).not.toMatch(/821|571|73.25|151.57/);expect(u.voice).toBe(a.right);expect(u.lang).toBe(locale+"-IN");
 const late=u.onend!;fireEvent.click(voiceButton("stop"));expect(a.cancel).toHaveBeenCalledOnce();act(()=>late());expect(voiceButton("listen")).toBeInTheDocument();expect(net).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();expect(find("begin-practice")).toBeVisible();
});
test("actual guided adult reaches read-aloud after an explicit practice review and never from the starting screen",async()=>{
 vi.stubEnv("VITE_ENABLE_LOCAL_DECISION_READ_ALOUD","true");const a=fakeSpeech("te");render(<BlueprintApp/>);
 expect(screen.queryByTestId("decision-read-listen")).toBeNull();fireEvent.click(screen.getByTestId("start-select-te"));fireEvent.click(screen.getByTestId("audience-adult"));await screen.findByTestId("local-founder-route",{}, {timeout:8000});
 click("mode-critique");write("offer","Fictional repair");click("jump-2");disclose("resource-section");click("resource-unsure");click("cash-noSpend");click("review-offer");
 disclose("private-trial-rationale");fireEvent.click(voiceButton("listen"));expect(a.speak).toHaveBeenCalledOnce();const job=a.speak.mock.calls[0]![0],priorCancels=a.cancel.mock.calls.length;expect(job.text).not.toContain("Fictional repair");click("exit");expect(a.cancel.mock.calls.length).toBeGreaterThan(priorCancels);expect(job.onend).toBeNull();expect(screen.queryByTestId("decision-read-stop")).toBeNull();
});
test.each(["off","remote-or-other-region","insecure","busy"] as const)("read-aloud fails closed for %s without automatic speech, transport or cancellation of other audio",which=>{
 vi.stubEnv("VITE_ENABLE_LOCAL_DECISION_READ_ALOUD",String(which!=="off"));const a=fakeSpeech("en");
 if(which==="remote-or-other-region")a.getVoices.mockReturnValue([a.remote,a.other]);if(which==="insecure")vi.stubGlobal("isSecureContext",false);if(which==="busy")Object.defineProperty(window.speechSynthesis,"pending",{value:true});
 reviewForRead("en");if(which==="off"){expect(screen.queryByTestId("decision-read-listen")).toBeNull();expect(a.getVoices).not.toHaveBeenCalled();}
 else {fireEvent.click(voiceButton("listen"));expect(voiceButton("status")).toBeInTheDocument();}
 expect(a.speak).not.toHaveBeenCalled();expect(a.cancel).not.toHaveBeenCalled();expect(get("private-trial-next")).toBeVisible();
});
test.each(["hide","edit","language","pagehide","collapse"] as const)("stops the current disclosure on %s; an old callback cannot start speech again",event=>{
 vi.stubEnv("VITE_ENABLE_LOCAL_DECISION_READ_ALOUD","true");const a=fakeSpeech("en");reviewForRead("en");
 const b=voiceButton("listen"),key=Object.keys(b).find(k=>k.startsWith("__reactProps$"))!,old=Reflect.get(b,key).onClick as ()=>void;
 fireEvent.click(b);const late=a.speak.mock.calls[0]![0].onend!;
 if(event==="hide")click("amounts-visibility");if(event==="edit")click("edit");if(event==="language")click("language-te");if(event==="pagehide")act(()=>window.dispatchEvent(new Event("pagehide")));
 if(event==="collapse"){const el=get("private-trial-rationale") as HTMLDetailsElement;el.open=false;fireEvent(el,new Event("toggle"));}
 expect(a.cancel).toHaveBeenCalledOnce();act(()=>{late();old();});expect(a.speak).toHaveBeenCalledTimes(1);
});

test.each(locales)("%s: paper rationale changes with reported tool readiness, not the buyer source or money", locale => {
  const outbound = vi.fn();
  vi.stubGlobal("fetch", outbound);
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  enterOffer("available");
  const c = privateTrialCopy[locale];
  expect(find("private-trial-rationale")).not.toBeInTheDocument();
  click("review-offer");
  disclose("private-trial-rationale");
  expect(get("private-trial-rationale").querySelector("summary")).toHaveTextContent(c.open);
  expect(get("private-trial-reason")).toHaveTextContent(c.reasons.availableWithWorkaround);
  expect(get("private-trial-next")).toHaveTextContent(c.steps.compareWorkaround);
  expect(get("private-trial-rationale").outerHTML).not.toMatch(/821|571|73.25|151.57/);
  expect(get("private-trial-rationale").querySelector("input,textarea,button,a")).toBeNull();
  expect(get("buyer-result")).toHaveAttribute("data-source-status", "notDemandEvidence");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
  expect(get("begin-practice")).toBeVisible();

  click("edit");
  expect(find("private-trial-rationale")).not.toBeInTheDocument();
  disclose("resource-section");
  click("resource-unavailable");
  click("buyer-review");
  click("review-offer");
  disclose("private-trial-rationale");
  expect(get("private-trial-reason")).toHaveTextContent(c.reasons.toolUnavailable);
  expect(get("private-trial-next")).toHaveTextContent(c.steps.planWithoutTool);
  expect(get("buyer-result")).toHaveAttribute("data-source-status", "notDemandEvidence");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(outbound).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
});

test("Hide unmounts private rationale and edit/undo never restores the old open disclosure", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer("unsure");
  click("review-offer");
  disclose("private-trial-rationale");
  const previous = get("private-trial-rationale");
  expect(previous).toHaveAttribute("open");
  expect(get("private-trial-reason")).toHaveTextContent(privateTrialCopy.en.reasons.toolUnsure);
  click("amounts-visibility");
  expect(find("private-trial-rationale")).not.toBeInTheDocument();
  expect(get("route").outerHTML).not.toContain("Fictional backpack strap repair marker 821");
  expect(get("route").outerHTML).not.toContain(privateTrialCopy.en.steps.planWithoutTool);
  click("amounts-visibility");
  const refreshed = get("private-trial-rationale");
  expect(refreshed).not.toBe(previous);
  expect(refreshed).not.toHaveAttribute("open");
  click("edit");
  disclose("resource-section");
  click("resource-available");
  click("resource-unsure");
  click("buyer-review");
  click("review-offer");
  expect(get("private-trial-rationale")).not.toHaveAttribute("open");
  disclose("private-trial-rationale");
  expect(get("private-trial-next")).toHaveTextContent(privateTrialCopy.en.steps.planWithoutTool);
});

test("skipping the optional tool and buyer basis leaves the existing reviewed workflow alone", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer(null, false);
  click("review-offer");
  expect(find("private-trial-rationale")).not.toBeInTheDocument();
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
  click("begin-practice");
  expect(get("handover-handedOver")).toBeVisible();
});

test.each(locales)("%s: a helper-only exercise is not recast as trouble with a specific tool", locale => {
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  const helperOnly = "Fictional basket carry with help from one person";
  const helpWord = { en: "help", te: "సాయం", hi: "मदद" }[locale];
  enterOffer("unavailable", false, helperOnly);
  click("review-offer");
  disclose("private-trial-rationale");
  expect(get("private-trial-reason")).toHaveTextContent(helpWord);
  expect(get("private-trial-next")).toHaveTextContent(helpWord);
  expect(get("private-trial-rationale")).not.toHaveTextContent(helperOnly);
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("edit");
  disclose("resource-section");
  click("resource-unsure");
  click("review-offer");
  disclose("private-trial-rationale");
  expect(get("private-trial-reason")).toHaveTextContent(helpWord);
  expect(get("private-trial-next")).toHaveTextContent(helpWord);
});
