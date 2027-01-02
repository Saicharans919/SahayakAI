import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";
import { focusedDiscoveryInquiryCopy, focusedExistingTasksCopy, focusedGuideCopy } from "../features/founder_local_journey/focused-guide-copy";
import { skillObservationCopy } from "../features/founder_local_journey/skill-observation-copy";
import { hideAmountsCopy } from "../features/founder_local_journey/hide-amounts-copy";
import { AuthTestTaskMenu, authTestTaskCopy, authTestTaskKeys } from "../app/authTestTasks";
const id=(s:string)=>"local-founder-"+s;
const el=(s:string)=>screen.getByTestId(id(s));
const click=(s:string)=>fireEvent.click(el(s));
const write=(s:string,value:string)=>fireEvent.change(el(s),{target:{value}});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()});
function mount(locale:"en"|"te"|"hi"="en"){const task=vi.fn(), records=vi.fn(),exit=vi.fn(),fetcher=vi.fn().mockRejectedValue(new Error("Unexpected private network"));vi.stubGlobal("fetch",fetcher);render(<FounderLocalJourney initialLocale={locale} adultConfirmed presentation="focused" onExit={exit} onOpenOwnerTask={task} onOpenRecords={records}/>);return {task,records,fetcher,exit}}
const retainedClick=(item:HTMLElement)=>{const key=Object.keys(item).find(k=>k.startsWith("__reactProps$"))!;return (item as unknown as Record<string,{onClick:()=>void}>)[key].onClick};
test.each(["en","te","hi"] as const)("a focused existing owner sees private practice first and can explicitly open all six signed-in tasks (%s)",locale=>{
 const {task,records,fetcher}=mount(locale),copy=focusedExistingTasksCopy(locale);
 expect(screen.queryByTestId(id("opening-line"))).toBeNull();click("mode-operate");
 const practice=el("private-one-order"),toggle=el("existing-owner-tasks-toggle");
 expect(practice).toBeVisible();expect(practice.compareDocumentPosition(toggle)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(toggle).toHaveTextContent(copy.show);expect(toggle).toHaveAttribute("aria-expanded","false");
 expect(screen.queryByTestId("private-owner-task-menu")).toBeNull();expect(screen.queryByTestId(id("offer"))).toBeNull();
 click("existing-owner-tasks-toggle");expect(toggle).toHaveTextContent(copy.hide);expect(toggle).toHaveAttribute("aria-expanded","true");
 const menu=screen.getByTestId("private-owner-task-menu");expect(menu).toBeVisible();
 expect(within(menu).getAllByRole("button").map(b=>b.getAttribute("data-testid"))).toEqual(authTestTaskKeys.map(k=>"auth-task-"+k));
 fireEvent.click(screen.getByTestId("auth-task-stock"));expect(task).toHaveBeenCalledTimes(1);expect(task).toHaveBeenCalledWith("stock");expect(records).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
});
test.each(["en","te","hi"] as const)("retired secondary task clicks cannot leave private practice after close, Hide or practice start (%s)",locale=>{
 const {task,records,fetcher}=mount(locale),writes=vi.spyOn(Storage.prototype,"setItem");
 click("mode-operate");click("existing-owner-tasks-toggle");
 const old=retainedClick(screen.getByTestId("auth-task-stock"));
 click("existing-owner-tasks-toggle");expect(screen.queryByTestId("private-owner-task-menu")).toBeNull();old();expect(task).not.toHaveBeenCalled();
 click("existing-owner-tasks-toggle");old();expect(task).not.toHaveBeenCalled();
 const beforeHide=retainedClick(screen.getByTestId("auth-task-cash"));click("amounts-visibility");
 beforeHide();expect(task).not.toHaveBeenCalled();expect(screen.queryByTestId("private-owner-task-menu")).toBeNull();
 click("amounts-visibility");expect(el("existing-owner-tasks-toggle")).toHaveAttribute("aria-expanded","false");
 click("existing-owner-tasks-toggle");const beforePractice=retainedClick(screen.getByTestId("auth-task-orders"));
 click("private-one-order");beforePractice();currentHeading(focusedGuideCopy(locale).operator);
 expect(screen.queryByTestId("private-owner-task-menu")).toBeNull();expect(el("offer")).toBeVisible();
 expect(task).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});
test("reset and Leave retire the guest secondary task disclosure",()=>{
 const {task,records,fetcher,exit}=mount();
 click("mode-operate");click("existing-owner-tasks-toggle");const beforeReset=retainedClick(screen.getByTestId("auth-task-plan"));
 click("clear");beforeReset();expect(task).not.toHaveBeenCalled();expect(screen.queryByTestId("private-owner-task-menu")).toBeNull();
 click("adult");click("mode-operate");expect(el("existing-owner-tasks-toggle")).toHaveAttribute("aria-expanded","false");click("existing-owner-tasks-toggle");
 const beforeLeave=retainedClick(screen.getByTestId("auth-task-schemes"));click("exit");beforeLeave();
 expect(exit).toHaveBeenCalledTimes(1);expect(task).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
});
test.each(["en","te","hi"] as const)("a focused discovery begins with skill-based concrete ideas, not demand claims (%s)",locale=>{
 const {fetcher}=mount(locale);click("mode-discover");click("skill-cook");click("skill-idea-0");expect((el("offer") as HTMLTextAreaElement).value.length).toBeGreaterThan(10);expect(screen.queryByTestId(id("resource-available"))).toBeNull();click("step-next");write("unit","meal");click("step-next");(el("resource-section") as HTMLDetailsElement).open=true;click("resource-available");expect(el("work")).toBeVisible();expect(el("sell")).not.toBeVisible();click("cash-noSpend");click("review-offer");expect(el("focused-decision")).toBeVisible();expect(el("review-details").closest("details")).not.toHaveAttribute("open");expect(fetcher).not.toHaveBeenCalled();
});
test.each(["en","te","hi"] as const)("skill-only discovery cannot skip into blank batch inputs and offers a direct no-spend observation (%s)",locale=>{
 const {task,records,fetcher}=mount(locale),writes=vi.spyOn(Storage.prototype,"setItem");
 const copy=focusedDiscoveryInquiryCopy(locale),observation=skillObservationCopy[locale],c=focusedGuideCopy(locale);
 const noBatch=()=>{for(const name of ["step-next","jump-0","jump-1","jump-2","unit","quantity","availableMinutes","review-offer","resource-available"])expect(screen.queryByTestId(id(name))).toBeNull();};
 click("mode-discover");noBatch();expect(el("no-skill-observation-open")).toHaveTextContent(observation.noSkillOpen);
 expect(el("no-skill-observation-open")).toBeVisible();
 click("no-skill-observation-open");expect(el("skill-observation")).toBeVisible();
 expect(el("skill-observation-basis")).toHaveTextContent(observation.basis.noNamedSkill);
 expect(el("skill-observation-step")).toHaveTextContent(observation.steps.noNamedSkill);
 click("no-skill-observation-back");currentHeading(c.skill);
 click("skill-repair");expect(el("skill-idea-0")).toBeVisible();expect(el("skill-idea-1")).toBeVisible();
 expect(el("choose-before-batch")).toHaveTextContent(copy.chooseFirst);
 const observe=el("skill-observation-open"),retiredObserve=retainedClick(observe);
 expect(observe).toHaveTextContent(copy.observeFirst);expect(observe).toBeVisible();noBatch();
 fireEvent.submit(el("offer").closest("form")!);currentHeading(c.skill,false);expect(screen.getByRole("heading",{name:c.chooseOption})).toHaveFocus();noBatch();
 click("skill-observation-open");expect(el("skill-observation")).toHaveTextContent(observation.boundary);
 expect(el("skill-observation-basis")).toHaveTextContent(observation.basis.unknown);
 expect(el("skill-observation-step")).toHaveTextContent(observation.steps.unknown);
 expect(screen.queryByTestId(id("quantity"))).toBeNull();expect(screen.queryByTestId(id("accepted"))).toBeNull();
 click("skill-observation-author");currentHeading(c.skill);click("skill-idea-1");
 expect(el("buyer-open")).toHaveTextContent(copy.open);expect(el("step-next")).toHaveTextContent(copy.next);
 retiredObserve();expect(screen.queryByTestId(id("skill-observation"))).toBeNull();
 click("buyer-open");click("buyer-unknown");click("buyer-review");
 expect(el("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
 expect(task).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});
test.each(["en","te","hi"] as const)("own idea enables optional batch; deleting it retires old Continue, progress and observation callbacks (%s)",locale=>{
 const {task,records,fetcher}=mount(locale),writes=vi.spyOn(Storage.prototype,"setItem");
 const c=focusedGuideCopy(locale),copy=focusedDiscoveryInquiryCopy(locale);
 click("mode-discover");click("skill-repair");
 const offer=locale==="te"?"బ్యాగు మరమ్మత్తు":locale==="hi"?"बैग की मरम्मत":"Bag repairs";
 write("offer",offer);expect(el("buyer-open")).toHaveTextContent(copy.open);
 expect(el("step-next")).toHaveTextContent(copy.next);
 expect(screen.queryByTestId(id("jump-2"))).toBeNull();
 click("step-next");click("step-back");
 const next=retainedClick(el("step-next")) as unknown as (e:{preventDefault:()=>void})=>void;
 const jump=retainedClick(el("jump-2"));
 write("offer","");next({preventDefault:()=>{}});jump();fireEvent.submit(el("offer").closest("form")!);
 currentHeading(c.skill,false);expect(screen.queryByTestId(id("quantity"))).toBeNull();expect(screen.queryByTestId(id("jump-2"))).toBeNull();
 expect(el("skill-observation-open")).toBeVisible();
 write("offer",offer);click("step-next");currentHeading(c.time);write("quantity","2");click("step-back");
 currentHeading(c.skill);expect(el("offer")).toHaveValue(offer);click("jump-2");currentHeading(c.cost);
 expect(task).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});
test.each(["en","te","hi"] as const)("an authored interview offer has an immediate private no-spend check and optional batch planning (%s)",locale=>{
 const storage=vi.spyOn(Storage.prototype,"setItem"),{task,records,fetcher}=mount(locale),copy=focusedDiscoveryInquiryCopy(locale);
 click("mode-discover");click("skill-sell");click("skill-idea-0");
 const early=el("early-buyer-inquiry"),start=el("buyer-open"),tools=el("optional-batch-tools");
 expect(start).toHaveTextContent(copy.open);expect(start).toBeVisible();
 expect(start.compareDocumentPosition(tools)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(el("step-next")).toHaveTextContent(copy.next);
 for(const name of ["unit","quantity","availableMinutes","minutesPerUnit","unitCost","businessCash","review-offer"])expect(screen.queryByTestId(id(name))).toBeNull();
 click("buyer-open");expect(el("buyer-panel")).toBeVisible();click("buyer-unknown");
 const review=el("buyer-review"),prop=Object.keys(review).find(key=>key.startsWith("__reactProps$"))!;
 const retained=(review as unknown as Record<string,{onClick:()=>void}>)[prop].onClick;
 click("buyer-review");expect(el("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
 expect(el("buyer-result")).toHaveAttribute("data-check","noticeOneRepeatedTask");expect(early).toHaveTextContent(copy.stop);
 expect(el("route")).toHaveAttribute("data-stage","offer");expect(screen.queryByTestId(id("accepted"))).toBeNull();
 write("offer",locale==="te"?"కొత్త ఊహాత్మక పని":locale==="hi"?"दूसरा काल्पनिक काम":"A different fictional offer");
 expect(screen.queryByTestId(id("buyer-result"))).toBeNull();retained();
 expect(screen.queryByTestId(id("buyer-result"))).toBeNull();
 click("buyer-review");expect(el("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
 click("step-next");expect(el("quantity")).toBeVisible();
 expect(task).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();
});
test("quantity reduction preserves reviewed inputs but takes a direct fresh cost review",()=>{
 const {fetcher}=mount();click("mode-critique");write("offer","repair shoes");click("step-next");write("unit","repair");write("quantity","10");write("availableMinutes","60");write("minutesPerUnit","10");click("step-next");write("work","Kurnool");expect(el("sell")).toHaveValue("");click("cash-estimate");click("sell-same-as-work");write("unitCost","80");write("fixedCost","100");write("businessCash","600");click("terms-complete");click("review-offer");expect(el("focused-decision")).toHaveTextContent("₹300.00");click("reduce");expect(el("reduced-review")).toBeVisible();expect(el("unitCost")).toHaveValue("80");expect(el("terms-partial")).toHaveAttribute("aria-pressed","true");expect(screen.queryByTestId(id("offer"))).toBeNull();click("terms-complete");click("review-offer");expect(el("focused-decision")).toHaveTextContent("₹580.00");expect(fetcher).not.toHaveBeenCalled();
});

test("a fitting trial still checks one buyer, with a fresh question after the offer changes",()=>{
 const {fetcher}=mount();click("mode-critique");write("offer","Stitch shirts");click("step-next");write("unit","shirt");write("quantity","3");write("availableMinutes","120");write("minutesPerUnit","20");click("step-next");write("work","Kurnool");click("cash-estimate");click("sell-same-as-work");write("unitCost","50");write("fixedCost","25");write("businessCash","500");click("terms-complete");click("review-offer");
 expect(el("customer-open")).toBeVisible();
 click("seller-check-open");expect(el("seller-check-question")).toHaveTextContent("same job or item");expect(el("seller-check-panel")).not.toHaveTextContent("trading day");click("seller-check-close");
 click("customer-open");click("customer-hypothesis-repeatNeed");write("customer-price","100");click("customer-review-question");click("customer-finding-observedWouldConsider");click("customer-review-finding");
 expect(el("customer-result")).toHaveAttribute("data-evidence","noneAdmitted");
 click("edit");click("jump-0");write("offer","Stitch trousers");click("jump-2");click("review-offer");
 expect(screen.queryByTestId(id("customer-result"))).toBeNull();expect(fetcher).not.toHaveBeenCalled();
});


function currentHeading(title:string, focus=true) {
  const route=el("route"), all=within(route).getAllByRole("heading",{level:1});
  expect(all).toHaveLength(1);
  expect(all[0]).toHaveTextContent(title);
  expect(all[0]).not.toHaveClass("sr-only");
  expect(all[0]).toBeVisible();
  expect(within(route).getAllByRole("heading",{name:title})).toEqual(all);
  if(focus) expect(all[0]).toHaveFocus();
}
const focusedIntakeModes=(["en","te","hi"] as const).flatMap(locale=>
  (["discover","critique","operate"] as const).map(mode=>[locale,mode] as const));
test.each(focusedIntakeModes)("%s %s shows and focuses only the current private intake heading, including Back", (locale,mode)=>{
  const writes=vi.spyOn(Storage.prototype,"setItem");
  const {task,records,fetcher}=mount(locale);
  const c=focusedGuideCopy(locale);
  currentHeading(c.modeTitle);
  click("mode-"+mode);
  if(mode==="operate") {
    currentHeading(c.existing);
    expect(screen.queryByTestId("private-owner-task-menu")).toBeNull();
    expect(el("existing-owner-tasks-toggle")).toHaveAttribute("aria-expanded","false");
    expect(screen.queryByTestId(id("offer"))).toBeNull();
    click("private-one-order");
  }
  const first=mode==="discover"?c.skill:mode==="operate"?c.operator:c.offer;
  currentHeading(first);
  if(mode==="discover"){
    expect(screen.queryByTestId(id("jump-0"))).toBeNull();
    click("skill-cook");click("skill-idea-0");
  }else write("offer","Fictional bag repair");
  expect(screen.queryByTestId(id("jump-0"))).toBeNull();
  const offerText=(el("offer") as HTMLTextAreaElement).value;
  expect(offerText).not.toBe("");
  click("step-next");
  currentHeading(c.time);
  expect(el("jump-1")).toHaveAttribute("aria-current","step");
  write("unit","bag");write("quantity","2");
  click("step-next");
  currentHeading(c.cost);
  expect(el("jump-2")).toHaveAttribute("aria-current","step");
  click("step-back");
  currentHeading(c.time);
  expect(el("quantity")).toHaveValue("2");
  click("step-back");
  currentHeading(first);
  expect(el("offer")).toHaveValue(offerText);
  click("jump-2");
  currentHeading(c.cost);
  expect(el("review-offer")).toBeVisible();
  expect(el("route")).toHaveAttribute("data-stage","offer");
  expect(screen.queryByTestId(id("accepted"))).toBeNull();
  expect(task).not.toHaveBeenCalled();
  expect(records).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
  expect(writes).not.toHaveBeenCalled();
});
test("focused invalid final review returns to the relevant heading and focuses the invalid field",()=>{
  const {fetcher}=mount();
  const c=focusedGuideCopy("en");
  click("mode-critique");write("offer","Fictional bag repair");click("step-next");
  write("quantity","abc");click("jump-2");currentHeading(c.cost);
  click("review-offer");
  currentHeading(c.time,false);
  expect(el("quantity")).toHaveFocus();
  expect(el("neutral-issue")).toBeVisible();
  expect(fetcher).not.toHaveBeenCalled();
});

test("focused optional comparison and privacy mask have a single contextual heading",()=>{
  const {fetcher}=mount();
  const c=focusedGuideCopy("en");
  click("mode-discover");
  expect(el("families-open")).toBeVisible();
  expect(el("families-open")).toHaveAccessibleName(c.moreIdeas);
  click("families-open");
  currentHeading(c.moreIdeas,false);
  expect(el("families-panel")).toBeVisible();
  click("families-close");
  currentHeading(c.skill);
  expect(screen.queryByTestId(id("step-next"))).toBeNull();
  write("offer","Fictional bag repair");
  click("step-next");currentHeading(c.time);
  click("amounts-visibility");
  currentHeading(hideAmountsCopy.en.hidden,false);
  expect(screen.queryByTestId(id("quantity"))).toBeNull();
  click("amounts-visibility");
  currentHeading(c.skill);
  expect(fetcher).not.toHaveBeenCalled();
});
test("standalone authenticated task menu retains its own heading and the existing task action",()=>{
  const choose=vi.fn();
  render(<AuthTestTaskMenu locale="en" onChoose={choose}/>);
  const menu=screen.getByTestId("auth-test-task-menu");
  expect(within(menu).getAllByRole("heading",{level:1})).toHaveLength(1);
  expect(within(menu).getByRole("heading",{level:1,name:authTestTaskCopy("en").title})).toBeVisible();
  fireEvent.click(screen.getByTestId("auth-task-stock"));
  expect(choose).toHaveBeenCalledWith("stock");
});

test.each(["en","te","hi"] as const)("a founder can get to setup from an idea without entering any figures, and a fresh separate order remains paper-only (%s)",locale=>{
  const {task,records,fetcher}=mount(locale),writes=vi.spyOn(Storage.prototype,"setItem");
  click("mode-critique");
  expect(el("offer")).toBeVisible();
  for(const name of ["buyer-open","step-next","jump-0","quantity","no-spend-next"])expect(screen.queryByTestId(id(name))).toBeNull();
  write("offer","Fictional home snack service");
  expect(el("buyer-open")).toHaveClass("trial-primary");
  expect(screen.queryByTestId(id("jump-0"))).toBeNull();
  click("buyer-open");click("buyer-unknown");click("buyer-review");
  expect(el("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
  const old=retainedClick(el("no-spend-next"));
  write("offer","Fictional bag repair");old();
  expect(el("route")).toHaveAttribute("data-stage","offer");
  expect(screen.queryByTestId(id("no-spend-next"))).toBeNull();
  click("buyer-review");click("no-spend-next");
  expect(el("route")).toHaveAttribute("data-stage","review");
  expect(el("focused-decision")).toHaveTextContent(focusedGuideCopy(locale).noSpend);
  expect(el("guided-continuation")).toBeVisible();
  expect(screen.queryByTestId(id("quantity"))).toBeNull();
  expect(screen.queryByTestId(id("begin-practice"))).toBeVisible();
  click("daily-open");click("daily-confirm");click("private-one-order");
  expect(el("offer")).toHaveValue("");
  write("offer","New fictional order");
  click("no-spend-next");click("begin-practice");click("handover-handedOver");click("payment-unpaid");click("next-receipt");
  expect(el("receipt")).toHaveAttribute("data-reason","collectionOpen");
  expect(task).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});
test.each(["en","te","hi"] as const)("skill choices collapse after selection and buyer help takes precedence over financial forms (%s)",locale=>{
  const {fetcher}=mount(locale);
  click("mode-discover");
  expect(el("skill-cook")).toBeVisible();
  expect(el("own-idea-disclosure")).not.toHaveAttribute("open");
  expect(el("offer")).not.toBeVisible();
  click("skill-cook");
  expect(el("choose-different-skill")).not.toHaveAttribute("open");
  expect(el("skill-cook")).not.toBeVisible();
  expect(el("skill-idea-0")).toBeVisible();expect(el("skill-idea-1")).toBeVisible();
  click("skill-idea-0");
  expect(el("change-skills")).not.toHaveAttribute("open");
  expect(el("skill-cook")).not.toBeVisible();
  expect(el("offer")).toBeVisible();expect(el("buyer-open")).toBeVisible();
  expect(el("buyer-open")).toHaveFocus();
  for(const name of ["jump-0","quantity","resource-available","no-spend-next"])expect(screen.queryByTestId(id(name))).toBeNull();
  click("buyer-open");click("buyer-unknown");click("buyer-review");click("no-spend-next");
  expect(el("route")).toHaveAttribute("data-stage","review");
  expect(el("guided-continuation")).toBeVisible();
  expect(fetcher).not.toHaveBeenCalled();
});
test("an old direct no-spend action cannot enter review after Hide or after cost planning opens",()=>{
  const {fetcher}=mount();
  click("mode-critique");write("offer","Fictional work");click("buyer-open");click("buyer-unknown");click("buyer-review");
  const masked=retainedClick(el("no-spend-next"));click("amounts-visibility");masked();click("amounts-visibility");masked();
  expect(el("route")).toHaveAttribute("data-stage","offer");
  click("buyer-review");const old=retainedClick(el("no-spend-next"));
  click("step-next");old();expect(el("quantity")).toBeVisible();
  click("step-back");old();expect(screen.queryByTestId(id("no-spend-next"))).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

test("the disclosed own-idea editor stays editable when correcting all its text",()=>{
  mount();click("mode-discover");
  (el("own-idea-disclosure") as HTMLDetailsElement).open=true;
  write("offer","Fictional idea");
  expect(el("offer")).toBeVisible();expect(el("buyer-open")).toBeVisible();
  write("offer","");
  expect(el("offer")).toBeVisible();
  expect(screen.queryByTestId(id("buyer-open"))).toBeNull();
  expect(screen.queryByTestId(id("step-next"))).toBeNull();
});

test.each(["en","te","hi"] as const)("Hide reprojects the unchanged reviewed buyer note but not old commands; an offer edit needs a fresh review before a paper-only next step (%s)",locale=>{
  const {task,records,fetcher}=mount(locale),writes=vi.spyOn(Storage.prototype,"setItem");
  click("mode-critique");write("offer","Fictional repair service");click("buyer-open");click("buyer-hypothesis");click("buyer-review");
  const prior=getBuyerNote();
  const old=retainedClick(el("no-spend-next"));click("amounts-visibility");old();
  expect(screen.queryByTestId(id("buyer-result"))).toBeNull();
  expect(screen.queryByTestId(id("no-spend-next"))).toBeNull();
  click("amounts-visibility");old();expect(el("route")).toHaveAttribute("data-stage","offer");
  expect(getBuyerNote()).toEqual(prior);expect(el("no-spend-next")).toBeVisible();
  const beforeEdit=retainedClick(el("no-spend-next"));
  write("offer","A different fictional repair service");beforeEdit();old();
  expect(el("route")).toHaveAttribute("data-stage","offer");
  expect(screen.queryByTestId(id("buyer-result"))).toBeNull();
  expect(screen.queryByTestId(id("no-spend-next"))).toBeNull();
  click("buyer-review");expect(el("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
  click("no-spend-next");expect(el("route")).toHaveAttribute("data-stage","review");
  expect(el("focused-decision")).toHaveTextContent(focusedGuideCopy(locale).noSpend);
  expect(screen.queryByTestId(id("businessCash"))).toBeNull();
  for(const spy of [task,records,fetcher,writes])expect(spy).not.toHaveBeenCalled();
  function getBuyerNote(){
    const result=el("buyer-result");
    return [result.getAttribute("data-basis"),result.getAttribute("data-check"),result.getAttribute("data-source-status"),result.textContent];
  }
});

test("opening and closing a new idea comparison retires the earlier buyer revision, even when the original offer returns",()=>{
  const {fetcher}=mount();
  click("mode-discover");click("skill-cook");click("skill-idea-0");
  click("buyer-open");click("buyer-hypothesis");click("buyer-review");
  const previousOffer=(el("offer") as HTMLTextAreaElement).value;
  const old=retainedClick(el("no-spend-next"));
  (el("change-skills") as HTMLDetailsElement).open=true;
  click("families-open");click("families-close");old();
  expect(el("offer")).toHaveValue(previousOffer);expect(el("route")).toHaveAttribute("data-stage","offer");
  expect(screen.queryByTestId(id("buyer-result"))).toBeNull();
  expect(screen.queryByTestId(id("no-spend-next"))).toBeNull();
  click("buyer-review");expect(el("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
  click("no-spend-next");expect(el("route")).toHaveAttribute("data-stage","review");
  expect(el("focused-decision")).toHaveTextContent(focusedGuideCopy("en").noSpend);
  expect(fetcher).not.toHaveBeenCalled();
});
