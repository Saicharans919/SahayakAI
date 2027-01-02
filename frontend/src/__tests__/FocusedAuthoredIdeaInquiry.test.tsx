import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";
import { buyerCopy } from "../features/founder_local_journey/copy";
import { focusedDiscoveryInquiryCopy, skillLabel, skillOptions } from "../features/founder_local_journey/focused-guide-copy";
import { advanceJourney, emptyJourney } from "../features/founder_local_journey/model";
import { skillObservationCopy } from "../features/founder_local_journey/skill-observation-copy";

const id = (s:string) => "local-founder-" + s;
const el = (s:string) => screen.getByTestId(id(s));
const find = (s:string) => screen.queryByTestId(id(s));
const absent = (s:string) => expect(find(s)).toBeNull();
const click = (s:string) => fireEvent.click(el(s));
const write = (s:string,value:string) => fireEvent.change(el(s),{target:{value}});
const retain = (s:string) => {
 const button=el(s),key=Object.keys(button).find(k=>k.startsWith("__reactProps$"))!;
 return (button as unknown as Record<string,{onClick:()=>void}>)[key].onClick;
};
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()});
const examples=[
 ["en","A fictional mushroom-growing business","How do you handle this need now","If the difficulty repeats","A fictional stationery shop"],
 ["te","ఊహాత్మక పుట్టగొడుగుల పెంపకం వ్యాపారం","ఈ అవసరాన్ని ఇప్పుడెలా తీర్చుకుంటున్నారు","అదే ఇబ్బంది మళ్లీ","ఊహాత్మక స్టేషనరీ దుకాణం"],
 ["hi","काल्पनिक मशरूम उगाने का कारोबार","अभी यह ज़रूरत कैसे पूरी करते हैं","वही दिक्कत फिर आए","काल्पनिक स्टेशनरी की दुकान"]
] as const;
function mount(locale:"en"|"te"|"hi"){
 const fetch=vi.fn(), storage=vi.spyOn(Storage.prototype,"setItem"), owner=vi.fn(), records=vi.fn(), exit=vi.fn();
 vi.stubGlobal("fetch",fetch);
 render(<FounderLocalJourney initialLocale={locale} adultConfirmed presentation="focused" onExit={exit} onOpenOwnerTask={owner} onOpenRecords={records}/>);
 return (left=false)=>{for(const mocked of [fetch,storage,owner,records])expect(mocked).not.toHaveBeenCalled();expect(exit).toHaveBeenCalledTimes(left?1:0)};
}
const noEarlyNumbers=()=>{for(const field of ["unit","quantity","availableMinutes","minutesPerUnit","businessCash","review-offer"])absent(field)};
test.each(examples)("%s: own valid idea offers a directly visible no-spend customer task before optional planning", (locale,offer,question,criterion)=>{
 const safe=mount(locale), copy=focusedDiscoveryInquiryCopy(locale);
 click("mode-critique");absent("early-buyer-inquiry");absent("skill-cook");
 write("offer","Customer name: fictional placeholder");absent("early-buyer-inquiry");
 write("offer",offer); expect(el("early-buyer-inquiry")).toBeVisible();
 expect(el("buyer-open")).toBeVisible();expect(el("buyer-open").closest("details")).toBeNull();
 expect(el("buyer-open")).toHaveTextContent(copy.open);expect(el("step-next")).toHaveTextContent(copy.next);
 expect(el("buyer-open").compareDocumentPosition(el("step-next"))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 noEarlyNumbers();absent("skill-cook");click("buyer-open");click("buyer-unknown");click("buyer-review");
 expect(el("buyer-result")).toHaveTextContent(question);expect(el("buyer-change-criterion")).toHaveTextContent(criterion);
 expect(el("buyer-basis-next")).toHaveTextContent(buyerCopy[locale].checks.noticeCurrentAlternative);
 expect(el("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
 expect(el("early-buyer-inquiry")).toHaveTextContent(copy.stop);
 expect(el("route")).toHaveAttribute("data-stage","offer");noEarlyNumbers();absent("accepted");
 click("buyer-hypothesis");click("buyer-review");expect(el("buyer-basis-next")).toHaveTextContent(buyerCopy[locale].checks.sketchBeforeAfterWithoutSpending);
 click("buyer-observed");click("buyer-directFeedback");click("buyer-review");expect(el("buyer-basis-next")).toHaveTextContent(buyerCopy[locale].checks.sketchResponseToOneObservedConcern);
 // Declining this optional inquiry does not move to quantity or approve a spend.
 click("buyer-close");absent("buyer-result");noEarlyNumbers();expect(el("buyer-open")).toBeVisible();
 click("step-next");expect(el("quantity")).toBeVisible();safe();
});
test.each(examples)("%s: authored edit or deletion retires reviewed answers; Hide and Leave never enable old actions", (locale,offer,question,_criterion,other)=>{
 const safe=mount(locale);click("mode-critique");write("offer",offer);click("buyer-open");click("buyer-hypothesis");click("buyer-review");
 expect(el("buyer-result")).toHaveTextContent(question);
 const stale=retain("buyer-review");write("offer",other);stale();absent("buyer-result");
 click("buyer-review");expect(el("buyer-result")).toHaveTextContent(question);
 write("offer","");stale();absent("early-buyer-inquiry");absent("buyer-result");noEarlyNumbers();
 write("offer",offer);expect(el("early-buyer-inquiry")).toBeVisible();
 const beforeHide=retain("buyer-review");click("amounts-visibility");beforeHide();absent("offer");absent("buyer-result");
 expect(el("route").outerHTML).not.toContain(offer);
 click("amounts-visibility");beforeHide();absent("buyer-result");
 click("buyer-review");expect(el("buyer-result")).toHaveTextContent(question);
 const beforeLeave=retain("buyer-review");click("exit");beforeLeave();absent("buyer-result");absent("early-buyer-inquiry");safe(true);
});
test.each(["en","te","hi"] as const)("%s: unknown discovery and existing-business paths stay distinct",locale=>{
 const safe=mount(locale);click("mode-discover");absent("early-buyer-inquiry");expect(el("no-skill-observation-open")).toBeVisible();noEarlyNumbers();
 click("skill-cook");click("skill-idea-0");expect(el("early-buyer-inquiry")).toBeVisible();
 click("clear");click("adult");click("mode-operate");expect(el("private-one-order")).toBeVisible();click("private-one-order");
 write("offer","A fictional repair job");absent("early-buyer-inquiry");click("step-next");expect(el("quantity")).toBeVisible();safe();
});

const customCases = [
 ["en",["I can sew","I cannot sew","Not sure what I can do","Nenu sew cheyyalenu","Cooking"]],
 ["te",["నాకు కుట్టడం వచ్చు","నాకు కుట్టడం రాదు","నాకు ఏ పని వచ్చో తెలియదు","Nenu kuttalenu","వంట"]],
 ["hi",["मुझे सिलाई आती है","मुझे सिलाई नहीं आती","पता नहीं क्या कर सकती हूँ","Mujhe silai nahi aati","खाना बनाना"]],
] as const;
test.each(customCases.flatMap(([locale,words])=>words.map(word=>[locale,word] as const)))("%s authored skill %s remains literal with no generated offer or premature batch", (locale,word)=>{
 const safe=mount(locale), obs=skillObservationCopy[locale],c=focusedDiscoveryInquiryCopy(locale);
 click("mode-discover");click("skill-other");write("skill",word);
 expect(el("skill")).toHaveValue(word);expect(el("offer")).toHaveValue("");
 expect(el("choose-before-batch")).toHaveTextContent(c.authorOrObserve);
 absent("skill-idea-0");absent("skill-idea-1");absent("step-next");noEarlyNumbers();
 expect(skillOptions(locale,"other",word)).toEqual([]);
 click("skill-observation-open");expect(el("skill-observation-words")).toHaveTextContent(word);
 expect(el("skill-observation-step")).toHaveTextContent(obs.steps.noNamedSkill);
 absent("discovery-open");absent("offer");noEarlyNumbers();
 click("skill-observation-author");expect(el("skill")).toHaveValue(word);expect(el("offer")).toHaveValue("");
 write("offer",locale==="te"?"ఊహాత్మక చిన్న వ్యాపారం":locale==="hi"?"काल्पनिक छोटा कारोबार":"A fictional small business");
 expect(el("early-buyer-inquiry")).toBeVisible();absent("skill-idea-0");noEarlyNumbers();safe();
});
test.each(["en","te","hi"] as const)("%s: known preset requires explicit click and stale suggestion cannot promote typed matching label after Hide",locale=>{
 const safe=mount(locale);click("mode-discover");click("skill-cook");
 const oldPreset=retain("skill-cook"), oldIdea=retain("skill-idea-0");
 click("skill-idea-0");expect(el("offer")).not.toHaveValue("");
 (el("change-skills") as HTMLDetailsElement).open=true;click("skill-other");expect(el("offer")).toHaveValue("");
 write("skill",skillLabel(locale,"cook"));expect(el("offer")).toHaveValue("");
 oldPreset();oldIdea();absent("skill-idea-0");expect(el("offer")).toHaveValue("");
 click("amounts-visibility");oldIdea();absent("offer");
 click("amounts-visibility");oldPreset();oldIdea();absent("skill-idea-0");expect(el("offer")).toHaveValue("");
 click("skill-cook");expect(el("skill-idea-0")).toBeVisible();click("skill-idea-0");expect(el("offer")).not.toHaveValue("");
 safe();
});
test("a current reducer command cannot admit a suggestion just because authored text equals a preset label", ()=>{
 const run=(state:ReturnType<typeof emptyJourney>,action:Parameters<typeof advanceJourney>[1])=>advanceJourney(state,action);
 let state=run(emptyJourney(),{type:"adult"});
 state=run(state,{type:"mode",mode:"discover",caseRevision:state.revision,outcomeRevision:state.outcomeRevision,displayRevision:state.displayRevision});
 state=run(state,{type:"editFocusedSkill",value:"Cooking",caseRevision:state.revision,outcomeRevision:state.outcomeRevision,displayRevision:state.displayRevision});
 const rejected=run(state,{type:"chooseFocusedSuggestion",suggestion:{skill:"cook",option:0},locale:"en",caseRevision:state.revision,outcomeRevision:state.outcomeRevision,displayRevision:state.displayRevision});
 expect(rejected).toBe(state);expect(rejected.fields.offer).toBe("");
});
