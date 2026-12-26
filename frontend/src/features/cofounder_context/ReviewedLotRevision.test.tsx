import "@testing-library/jest-dom/vitest";
import {afterEach,expect,test,vi} from "vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {blankPacks,type PackDraft} from "./supplierPackEconomics";
import {reviewSupplierOption} from "./supplierPackChoice";
import {reviewLotRevision,type RevisionDraft} from "./lotRevision";
import {ReviewedLotRevisionView} from "./ReviewedLotRevisionView";
import type {LotBuyerEvidence} from "./lotBuyerReply";
afterEach(cleanup);
const no={basis:"no_extra",amount:""} as const;
const terms:PackDraft={...blankPacks("cover"),wanted:"7",saleUnit:"piece",packUnit:"piece",match:true,perPack:"5",minimum:"minimum_packs",minPacks:"3",packPrice:"100",charges:{delivery:{basis:"extra",amount:"12"},tax:no,other:no},complete:true,payTiming:"all_on_purchase",buyOn:"2032-02-28",validFrom:"2032-02-01",validUntil:"2032-02-29"};
const choice=reviewSupplierOption(terms,"en","original")!;
const buyer:LotBuyerEvidence={kind:"reviewed_one_buyer_reply",choice,response:"stated_terms",unitPricePaise:4000,requestedUnits:4,appliesOn:choice.buyOn,observedOn:"2026-12-23",evidence:"founder_report_only",actionAuthorized:false};
const d:RevisionDraft={mode:"same_conditions_reconfirmed",supplierReportedOn:"2026-12-24",target:"4",buyOn:"2032-02-29",newTerms:null,fresh:true};
const check=(patch:Partial<RevisionDraft>)=>reviewLotRevision(choice,terms,{...d,...patch},"en","2026-12-25");
test("7 to 4 units with 3-pack minimum retains original outlay and increases surplus; no actual cash or buyer copied",()=>{
 const q=check({});expect(q.status).toBe("reviewed");if(q.status!=="reviewed")throw Error();
 expect(q.revision.original).toBe(choice);expect(q.revision.revised).not.toBe(choice);expect(q.revision.revised).toMatchObject({wantedUnits:4,packs:3,surplusUnits:11,outlayPaise:31200,buyOn:d.buyOn});expect(q.revision.original.surplusUnits).toBe(8);
 expect(Object.keys(q.revision).sort()).toEqual(["actionAuthorized","evidence","kind","original","revised","supplierReportedOn","termsBasis"].sort());
});
test("fresh price/minimum and one order-wide fee replace old values; later terms do not imply a payment due now",()=>{
 const n={...terms,wanted:"4",buyOn:d.buyOn,perPack:"2",minimum:"no_minimum" as const,minPacks:"",packPrice:"80",charges:{delivery:{basis:"extra" as const,amount:"13"},tax:no,other:no},payTiming:"split_or_later" as const};
 expect(check({mode:"new_terms_reported",newTerms:n})).toMatchObject({status:"reviewed",revision:{revised:{outlayPaise:17300,packs:2,dueOnBuyDayPaise:null}}});
 expect(check({mode:"new_terms_reported",newTerms:{...n,charges:{...n.charges,tax:{basis:"unknown",amount:""}}}})).toMatchObject({status:"hold",issue:"terms",field:"tax"});
});
test.each([{mode:"no_reply"},{mode:"declined"},{mode:"new_terms_reported"},{supplierReportedOn:"2033-01-01"},{buyOn:"2025-03-01"},{buyOn:"2032-03-01"},{target:"7"},{fresh:false},{target:"2.5"}] as Partial<RevisionDraft>[])("%o does not inherit a review",p=>expect(check(p).status).toBe("hold"));
test("measured 1.251 to 1.250 crosses one pack exactly, while a changed source cannot be borrowed",()=>{
 const m:PackDraft={...terms,measurementUnit:"kg",saleUnit:"kg",packUnit:"kg",wanted:"1.251",perPack:"0.625",minimum:"no_minimum"};
 const selected=reviewSupplierOption(m,"en","second")!;
 expect(reviewLotRevision(selected,m,{...d,target:"1.250"},"en","2026-12-25")).toMatchObject({status:"reviewed",revision:{original:{packs:3},revised:{measurement:{wantedMilli:1250,perPackMilli:625,surplusMilli:0},packs:2,outlayPaise:21200}}});
 expect(reviewLotRevision(selected,{...m,perPack:"0.626"},{...d,target:"1.250"},"en","2026-12-25")).toMatchObject({status:"hold",issue:"scope"});
});
const id=(k:string)=>"lot-revision-"+k,g=(k:string)=>screen.getByTestId(id(k)),clk=(k:string)=>fireEvent.click(g(k)),edit=(k:string,v:string)=>fireEvent.change(g(k),{target:{value:v}});
test.each(["en","te","hi"] as const)("%s buyer response does not auto-set the target or carry old approval; editing retires it",l=>{
 const uiFor=(b:LotBuyerEvidence|null)=><ReviewedLotRevisionView choice={choice} terms={terms} buyer={b} current={()=>true} buyerCurrent={()=>true} locale={l}>
 {(rev,live)=><output data-testid="rev-handoff">{rev&&live()?rev.revised.outlayPaise:"no"}</output>}</ReviewedLotRevisionView>;
 const ui=render(uiFor(buyer));clk("open");expect(g("target")).toHaveValue("");edit("target","4");edit("buyOn",d.buyOn);edit("mode","no_reply");clk("review");
 expect(g("hold")).toHaveAttribute("data-issue","no_reply");expect(g("previous")).toBeVisible();expect(screen.getByTestId("rev-handoff")).toHaveTextContent("no");
 edit("mode","same_conditions_reconfirmed");edit("reported",d.supplierReportedOn);clk("review");expect(g("hold")).toHaveAttribute("data-issue","fresh");
 clk("fresh");clk("review");expect(g("revised")).toBeVisible();expect(screen.getByTestId("rev-handoff")).toHaveTextContent("31200");
 const el=g("review") as any,old=el[Object.keys(el).find(k=>k.startsWith("__reactProps$"))!].onClick;
 edit("target","3");act(()=>old());expect(screen.queryByTestId(id("revised"))).toBeNull();expect(screen.getByTestId("rev-handoff")).toHaveTextContent("no");
 ui.rerender(uiFor(null));act(()=>old());expect(screen.queryByTestId(id("open"))).toBeNull();
});
test("next-day check cannot pass an expired revision even without a fresh edit",()=>{
 vi.useFakeTimers();
 try{
  vi.setSystemTime(new Date("2032-02-28T09:00:00Z"));let mayAdopt:()=>boolean=()=>false;
  const renderPath=()=> <ReviewedLotRevisionView choice={choice} terms={terms} buyer={buyer} current={()=>true} buyerCurrent={()=>true} locale="en">{(_revision,valid)=>{mayAdopt=valid;return null}}</ReviewedLotRevisionView>;
  const ui=render(renderPath());clk("open");edit("target","4");edit("buyOn","2032-02-29");edit("mode","same_conditions_reconfirmed");edit("reported","2032-02-27");clk("fresh");clk("review");expect(mayAdopt()).toBe(true);
  vi.setSystemTime(new Date("2032-03-01T09:00:00Z"));expect(mayAdopt()).toBe(false);ui.rerender(renderPath());expect(g("date-held")).toBeVisible();expect(screen.queryByTestId(id("result"))).toBeNull();
 }finally{vi.useRealTimers()}
});