import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,test,vi} from "vitest";
import {ChosenUnitEstimate} from "./ChosenUnitEstimate";
import {projectServiceUnitEstimate,type ServiceUnitEstimateDraft,type ServiceUnitLanguage} from "./serviceUnitEstimate";
import {blankFundingDraft,reviewUnitFundingOptions,prepareUnitFundingInquiry,type UnitFundingDraft} from "./unitFundingOptions";
const q=(id:string)=>screen.getByTestId(id), f=(id:string)=>"unit-funding-"+id,u=(id:string)=>"chosen-unit-"+id;
const click=(id:string)=>fireEvent.click(q(id)),set=(id:string,value:string)=>fireEvent.change(q(id),{target:{value}});
const retained=(id:string)=>{const node=q(id),k=Object.keys(node).find(k=>k.startsWith("__reactProps$"));const cb=k&&Reflect.get(node,k).onClick;
  if(typeof cb!=="function")throw Error("not retained");return ()=>cb();};
const loc=(s:string,l:ServiceUnitLanguage)=>s.replace(/[0-9]/g,c=>String.fromCharCode(Number(c)+(l==="hi"?0x966:l==="te"?0xc66:48)));
const date="2032-04-14",later="2032-04-15";
const base=(locale:ServiceUnitLanguage="en"):ServiceUnitEstimateDraft=>({
  route:"deliver_task",locale,gross:loc("300",locale),
  costs:{materials:{amount:loc("40",locale),timing:"before_work"},transport:{amount:loc("10",locale),timing:"before_work"},
    fee:{amount:loc("20",locale),timing:"withheld"},other:{amount:"0",timing:"unknown"}},
  completeDistinctCosts:true,setupMinutes:"15",unitMinutes:"30",availableMinutes:"75",needOn:date,cashOn:date,heldCash:loc("45",locale),confirmedHeld:true,heldObservedOn:date
});
function readyTerms(amount="8",timing:UnitFundingDraft["terms"]["timing"]="before_work"):UnitFundingDraft {
  return {...blankFundingDraft(),terms:{kind:"transport",amount,timing,confirmedNewTerms:true,confirmedDistinct:true}};
}
function mounted(locale:ServiceUnitLanguage="en",available="75",gross="300") {
  const fetch=vi.fn(()=>Promise.reject(new Error("No external call permitted")));vi.stubGlobal("fetch",fetch);
  const storage=vi.spyOn(Storage.prototype,"setItem");let active=true;
  render(<ChosenUnitEstimate route="deliver_task" locale={locale} task="fictional task" hypothetical={false} current={()=>active}/>);
  click(u("open"));set(u("gross"),loc(gross,locale));
  for(const [k,v,timing] of [["materials","40","before_work"],["transport","10","before_work"],["fee","20","withheld"],["other","0","unknown"]]){
    set(u(k),loc(v,locale));set(u(k+"-timing"),timing);
  }
  click(u("complete"));for(const [k,v] of [["setupMinutes","15"],["unitMinutes","30"],["availableMinutes",available]])set(u(k),loc(v,locale));
  set(u("needOn"),date);set(u("cashOn"),date);set(u("heldCash"),loc("45",locale));click(u("held"));click(u("review"));
  return {fetch,storage,revoke:()=>{active=false;}};
}
beforeEach(()=>{vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2032-04-14T06:00:00Z"));});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
test.each(["en","te","hi"] as const)("reviewed signed-unit handoff compares exact %s terms and an independently confirmed later date",locale=>{
  const spies=mounted(locale);
  expect(q(u("cashGapPaise")).textContent).toContain(loc("5.00",locale));click(f("open"));
  expect(q(f("base-gap")).textContent).toContain(loc("5.00",locale));expect(screen.queryByTestId(f("inquiry-original"))).toBeNull();
  set(f("terms-kind"),"transport");set(f("terms-amount"),loc("8",locale));set(f("terms-timing"),"before_work");click(f("terms-confirmed"));click(f("terms-distinct"));
  set(f("wait-day"),later);set(f("wait-cashOn"),date);set(f("wait-heldCash"),loc("50",locale));click(f("wait-reschedule"));
  click(f("review"));expect(q(f("revised-result"))).toHaveAttribute("data-status","reduced");expect(q(f("revised-gap")).textContent).toContain(loc("3.00",locale));
  expect(q(f("wait-result"))).toHaveAttribute("data-status","unknown");expect(screen.queryByTestId(f("wait-gap"))).toBeNull();
  click(f("wait-held"));expect(screen.queryByTestId(f("comparison"))).toBeNull();click(f("review"));
  expect(q(f("wait-result"))).toHaveAttribute("data-status","conditional");expect(q(f("wait-gap")).textContent).toContain(loc("0.00",locale));expect(q(f("wait-observed-on"))).toHaveTextContent(date);
  expect(screen.queryByTestId(f("inquiry-wait"))).toBeNull();expect(screen.queryByTestId("f05-scheme-preparation")).toBeNull();
  click(f("inquiry-revised"));expect(q(f("inquiry-day"))).toHaveTextContent(date);expect(q(f("inquiry-gap")).textContent).toContain(loc("3.00",locale));
  expect(q("f05-scheme-preparation")).toBeVisible();set("f05-scheme-topic","finance");
  expect(q(u("cashGapPaise")).textContent).toContain(loc("5.00",locale));
  click(f("return"));expect(screen.queryByTestId("f05-scheme-preparation")).toBeNull();expect(screen.queryByTestId(f("comparison"))).toBeNull();
  expect(spies.fetch).not.toHaveBeenCalled();expect(spies.storage).not.toHaveBeenCalled();
});
test("new quote or wait draft invalidates old inquiry; parent date edit and close retire all funding actions",()=>{
  const spies=mounted();click(f("open"));click(f("review"));
  const before=retained(f("inquiry-original"));set(f("terms-kind"),"transport");act(()=>before());
  expect(screen.queryByTestId(f("inquiry"))).toBeNull();
  click(f("review"));const stale=retained(f("inquiry-original"));set(u("cashOn"),later);act(()=>stale());
  expect(screen.queryByTestId(f("panel"))).toBeNull();click(u("held"));click(u("review"));
  expect(screen.queryByTestId(f("open"))).toBeNull();
  set(u("cashOn"),date);click(u("held"));click(u("review"));click(f("open"));click(f("review"));
  const revoked=retained(f("inquiry-original"));spies.revoke();act(()=>revoked());expect(screen.queryByTestId("f05-scheme-preparation")).toBeNull();
  expect(spies.fetch).not.toHaveBeenCalled();
});
test("matching future dates, editing back, an old callback and India midnight cannot revive current cash",()=>{
 mounted();expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","true");const stale=retained(u("review"));
 set(u("needOn"),later);set(u("cashOn"),later);expect(q(u("held"))).toBeDisabled();
 act(()=>stale());click(u("review"));expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","false");
 set(u("needOn"),date);set(u("cashOn"),date);expect(q(u("held"))).not.toBeChecked();click(u("review"));
 expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","false");click(u("held"));click(u("review"));
 expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","true");vi.setSystemTime(new Date("2032-04-14T18:30:00Z"));
 act(()=>window.dispatchEvent(new Event("focus")));expect(screen.queryByTestId(u("result"))).toBeNull();
 expect(q(u("held"))).not.toBeChecked();click(u("review"));expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","false");
});
test("insufficient time or known negative margin never frames financing as solving other constraints; pause remains",()=>{
  mounted("en","29","40");click(f("open"));click(f("review"));
  expect(q(f("finance-hold-original"))).toBeVisible();expect(screen.queryByTestId(f("inquiry-original"))).toBeNull();
  click(f("pause"));expect(q(f("paused"))).toBeVisible();expect(screen.queryByTestId(f("comparison"))).toBeNull();
  click(f("return"));expect(screen.queryByTestId(f("comparison"))).toBeNull();
});
test("pure alternatives don't accept an old or fabricated review, unknown cash date or previously covered gap",()=>{
  const b=base(),r=projectServiceUnitEstimate(b),d=readyTerms();
  expect(reviewUnitFundingOptions(b,{...r,cashGapPaise:0},d)).toBeNull();
  expect(reviewUnitFundingOptions({...b,heldCash:"44"},r,d)).toBeNull();
  for(const change of [{cashOn:later},{confirmedHeld:false},{heldCash:"50"}]){
    const b2={...b,...change};expect(reviewUnitFundingOptions(b2,projectServiceUnitEstimate(b2),d)).toBeNull();
  }
  const result=reviewUnitFundingOptions(b,r,d)!;
  expect(result.original.gapPaise).toBe(500);expect(result.revised.scenario?.gapPaise).toBe(300);
  expect(prepareUnitFundingInquiry(b,r,d,"revised",false)).toBeNull();
  expect(prepareUnitFundingInquiry(b,r,d,"revised",true)).toEqual({basis:"revised",day:date,gapPaise:300,provenance:"founder_report_only",action_authorized:false});
  expect(prepareUnitFundingInquiry(b,r,d,"wait",true)).toBeNull();
});
test("unknown or impossible changed fees withhold alternative, actual changed timing can reduce upfront without lowering total",()=>{
  const b=base(),r=projectServiceUnitEstimate(b);
  for(const t of [readyTerms("8","unknown"),readyTerms("400","withheld"),readyTerms("bad","after_work")]){
    expect(reviewUnitFundingOptions(b,r,t)?.revised).toEqual({status:"unknown",scenario:null});
  }
  const a=reviewUnitFundingOptions(b,r,readyTerms("10","after_work"))!;
  expect(a.revised.scenario?.gapPaise).toBe(0);expect(a.revised.scenario?.marginPaise).toBe(r.marginPaise);
  expect(prepareUnitFundingInquiry(b,r,readyTerms("10","after_work"),"revised",true)).toBeNull();
  const w={...blankFundingDraft(),wait:{day:later,cashOn:date,heldCash:"47",confirmedHeld:true,confirmedReschedule:true}};
  expect(reviewUnitFundingOptions(b,r,w)?.wait.scenario?.gapPaise).toBe(300);
  expect(prepareUnitFundingInquiry(b,r,w,"wait",true)).toBeNull();
  for(const change of [{cashOn:later},{day:date},{confirmedReschedule:false},{confirmedHeld:false},{heldCash:""}]){
    expect(reviewUnitFundingOptions(b,r,{...w,wait:{...w.wait,...change}})?.wait.status).toBe("unknown");
  }
});

test("a reduced upfront gap can still destroy the projected margin; display both and never offer a loan",()=>{
  mounted();click(f("open"));set(f("terms-kind"),"transport");set(f("terms-amount"),"500");set(f("terms-timing"),"after_work");
  click(f("terms-confirmed"));click(f("terms-distinct"));click(f("review"));
  expect(q(f("revised-gap")).textContent).toContain("0.00");expect(q(f("revised-margin")).textContent).toContain("-\u20b9260.00");
  expect(screen.queryByTestId(f("inquiry-revised"))).toBeNull();
});

test.each(["en","te","hi"] as const)("%s date-specific own cash requires explicit earmark or historical review and never authorizes current spend",locale=>{
  const spies=mounted(locale);
  set(u("needOn"),later);set(u("cashOn"),date);set(u("heldCash"),loc("49.98",locale));
  expect(q(u("held"))).not.toBeChecked();click(u("held"));expect(q(u("cash-kind"))).toHaveValue("personally_held");
  click(u("review"));expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","false");expect(screen.queryByTestId(u("dated-cash-comparison"))).toBeNull();
  click(u("future-earmark"));click(u("review"));expect(q(u("dated-cash-comparison"))).toHaveAttribute("data-basis","future_earmark");
  expect(q(u("conditional-gap"))).toHaveTextContent(loc("0.02",locale));expect(q(u("observed-on"))).toHaveTextContent(date);expect(q(u("conditional-need-on"))).toHaveTextContent(later);
  expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","false");expect(screen.queryByTestId(f("open"))).toBeNull();
  const old=retained(u("review"));set(u("needOn"),date);set(u("needOn"),later);act(()=>old());expect(screen.queryByTestId(u("result"))).toBeNull();expect(q(u("held"))).not.toBeChecked();
  click(u("held"));click(u("review"));expect(screen.queryByTestId(u("dated-cash-comparison"))).toBeNull();click(u("future-earmark"));click(u("review"));
  vi.setSystemTime(new Date("2032-04-14T18:30:00Z"));act(()=>window.dispatchEvent(new Event("focus")));expect(screen.queryByTestId(u("result"))).toBeNull();expect(q(u("held"))).not.toBeChecked();
  act(()=>old());expect(screen.queryByTestId(u("result"))).toBeNull();
  set(u("needOn"),date);set(u("cashOn"),date);set(u("heldCash"),loc("45",locale));click(u("held"));click(u("review"));
  expect(q(u("dated-cash-comparison"))).toHaveAttribute("data-basis","historical");expect(q(u("conditional-gap"))).toHaveTextContent(loc("5.00",locale));
  expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","false");expect(screen.queryByTestId(f("open"))).toBeNull();
  set(u("cash-kind"),"expected_or_owed");expect(q(u("held"))).toBeDisabled();click(u("review"));expect(screen.queryByTestId(u("dated-cash-comparison"))).toBeNull();expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","false");
  expect(spies.fetch).not.toHaveBeenCalled();expect(spies.storage).not.toHaveBeenCalled();
});
test("conditional or fabricated provenance cannot prepare finance; review recomputes India clock",()=>{
  const b=base(),r=projectServiceUnitEstimate(b),d=blankFundingDraft();
  expect(reviewUnitFundingOptions(b,{...r,cashEvidence:{...r.cashEvidence,observedOn:later}},d)).toBeNull();
  const future={...b,needOn:later,cashKind:"personally_held" as const,earmarkedForNeed:true};
  const fr=projectServiceUnitEstimate(future);expect(fr.cashEvidence.basis).toBe("future_earmark");expect(prepareUnitFundingInquiry(future,fr,d,"original",true)).toBeNull();
  vi.setSystemTime(new Date("2032-04-14T18:30:00Z"));expect(reviewUnitFundingOptions(b,r,d)).toBeNull();expect(prepareUnitFundingInquiry(b,r,d,"original",true)).toBeNull();
});
