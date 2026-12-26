import "@testing-library/jest-dom/vitest";
import {afterEach,beforeEach,expect,test,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import type {SelectedPackOption} from "./supplierPackChoice";
import {blankLotCount,reviewLotPhysicalCount,type LotCountDraft} from "./lotPhysicalCount";
import {LotUsableCount} from "./LotUsableCount";
import type {PackLocale} from "./supplierPackEconomics";
const day="2031-06-09";
const one:SelectedPackOption={kind:"reviewed_supplier_pack_choice",option:"original",item:"cover",unit:"piece",wantedUnits:7,quotedUnits:15,packs:3,surplusUnits:8,buyOn:day,validFrom:"2031-06-01",validUntil:"2031-06-30",outlayPaise:31200,dueOnBuyDayPaise:31200,timing:"all_on_purchase",evidence:"founder_report_only",actionAuthorized:false};
const grain:SelectedPackOption={...one,item:"grain",unit:"kg",wantedUnits:1.5,quotedUnits:2,packs:2,surplusUnits:0.5,measurement:{unit:"kg",scale:1000,wantedMilli:1500,perPackMilli:1000,quotedMilli:2000,surplusMilli:500}};
const d:LotCountDraft={...blankLotCount(),site:"back shelf",sameSite:true,sameItemAndUnit:true,form:"same",countedOn:day,onHand:"8",reserved:"2",unusable:"1",piles:"separate"};
const run=(p:Partial<LotCountDraft>={},target=one,l:PackLocale="en")=>reviewLotPhysicalCount(target,{...d,...p},l,day);
test("physical count uses wanted trial quantity, not purchased lot or number of packs",()=>{
 const actual=run();expect(actual).toMatchObject({status:"reviewed",count:{target:one,neededAtoms:7,countedAtoms:8,reservedAtoms:2,unusableAtoms:1,usableAtoms:5,remainingAtoms:2,comparisonDay:"trial_day",actionAuthorized:false}});
 if(actual.status==="reviewed"){expect(actual.count.target).toBe(one);expect(Object.keys(actual.count)).not.toContain("stockDelta")}
});
test.each([["en","2.000","0.250","0.251"],["te","౨.౦౦౦","౦.౨౫౦","౦.౨౫౧"],["hi","२.०००","०.२५०","०.२५१"]] as const)("%s 0.001kg short on the exact unit, no rounding", (l,onHand,reserved,unusable)=>{
 expect(run({onHand,reserved,unusable},grain,l)).toMatchObject({status:"reviewed",count:{scale:1000,usableAtoms:1499,remainingAtoms:1}});
});
test.each([[{onHand:""},"missing"],[{reserved:""},"missing"],[{onHand:"1.2"},"invalid"],[{piles:"overlap"},"overlap"],[{piles:""},"piles"],[{reserved:"6",unusable:"3"},"overcount"],[{countedOn:"2031-06-08"},"date"],[{countedOn:"2031-06-10"},"date"],[{sameItemAndUnit:false},"same"],[{form:"different"},"form"],[{form:"unknown"},"form"],[{sameSite:false},"same"],[{site:"tel:1234567890"},"site"]] as const)("missing, ambiguous or incompatible inputs %o remain unknown",(patch,issue)=>expect(run(patch)).toEqual({status:"hold",issue}));
test("zero is an actual empty count, not no answer, and is not an order",()=>expect(run({onHand:"0",reserved:"0",unusable:"0"})).toMatchObject({status:"reviewed",count:{usableAtoms:0,remainingAtoms:7,actionAuthorized:false}}));
test("other unit and inconsistent scale excluded; later trial explicitly needs recount",()=>{
 expect(run({}, {...grain,unit:"g"})).toEqual({status:"hold",issue:"target"});
 expect(run({}, {...grain,wantedUnits:1.501})).toEqual({status:"hold",issue:"target"});
 expect(run({}, {...one,buyOn:"2031-06-08"})).toEqual({status:"hold",issue:"target"});
 expect(run({}, {...one,buyOn:"2031-06-10"})).toMatchObject({status:"reviewed",count:{comparisonDay:"before_trial_recheck",countedOn:day}});
});
const id=(k:string)=>"lot-physical-"+k,g=(k:string)=>screen.getByTestId(id(k)),clk=(k:string)=>fireEvent.click(g(k)),edit=(k:string,v:string)=>fireEvent.change(g(k),{target:{value:v}});
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date(day+"T09:00:00Z"))});afterEach(()=>{cleanup();vi.useRealTimers()});
test.each(["en","te","hi"] as const)("%s site/date scope and edit undo, stale callbacks, midnight and target switch revoke a current count",l=>{
 let canUse:()=>boolean=()=>false;
 const show=(target:SelectedPackOption)=><LotUsableCount target={target} locale={l} current={()=>true}>{(c,live)=>{canUse=live;return <output data-testid="readback">{c?c.remainingAtoms:"unknown"}</output>}}</LotUsableCount>;
 const ui=render(show(grain));clk("open");edit("site","rear shelf");edit("countedOn",day);clk("sameSite");clk("sameItemAndUnit");edit("form","same");edit("onHand","2.000");edit("reserved","0.250");edit("unusable","0.251");edit("piles","overlap");clk("review");expect(g("hold")).toHaveAttribute("data-issue","overlap");expect(canUse()).toBe(false);
 edit("piles","separate");clk("review");expect(screen.getByTestId("readback")).toHaveTextContent("1");expect(canUse()).toBe(true);
 const previous=canUse;const el=g("review") as any,old=el[Object.keys(el).find(k=>k.startsWith("__reactProps$"))!].onClick;
 edit("site","front shelf");edit("site","rear shelf");act(()=>old());expect(canUse()).toBe(false);expect(previous()).toBe(false);expect(screen.getByTestId("readback")).toHaveTextContent("unknown");expect(g("sameSite")).not.toBeChecked();clk("sameSite");clk("review");expect(canUse()).toBe(true);
 vi.setSystemTime(new Date("2031-06-10T02:00:00Z"));expect(canUse()).toBe(false);ui.rerender(show(grain));expect(g("expired")).toBeVisible();expect(screen.getByTestId("readback")).toHaveTextContent("unknown");
 ui.rerender(show(one));expect(g("open")).toBeVisible();expect(screen.queryByTestId(id("result"))).toBeNull();act(()=>old());expect(g("open")).toBeVisible();
});