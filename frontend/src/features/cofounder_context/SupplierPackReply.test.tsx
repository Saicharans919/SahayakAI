import {afterEach,expect,test} from "vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {SupplierPacks} from "./SupplierPacks";
import {SupplierPackReply} from "./SupplierPackReply";
import {blankPacks,type PackDraft} from "./supplierPackEconomics";
import {compareReviewedReplies} from "./supplierPackChoice";
import {formatPaise} from "../../i18n/localNumbers";
afterEach(cleanup);
const no={basis:"no_extra",amount:""} as const;
const original:PackDraft={...blankPacks("Tiles"),saleUnit:"piece",packUnit:"piece",match:true,wanted:"7",perPack:"5",minimum:"minimum_packs",minPacks:"3",packPrice:"120",charges:{delivery:{basis:"extra",amount:"12"},tax:no,other:{basis:"extra",amount:"3"}},validFrom:"2032-02-27",validUntil:"2032-03-01",buyOn:"2032-02-29",complete:true,payTiming:"all_on_purchase"};
const second:PackDraft={...original,perPack:"4",minimum:"no_minimum",minPacks:"",packPrice:"180",charges:{delivery:{basis:"extra",amount:"5"},tax:no,other:no},payTiming:"split_or_later"};
test("different pack sizes, minimums, whole-order fees and payment timing",()=>{
 const c=compareReviewedReplies(original,"fresh_quote",second,true,"en");expect(c.status).toBe("comparable");
 expect(c).toMatchObject({original:{packs:3,quotedUnits:15,surplusUnits:8,outlayPaise:37500,dueOnBuyDayPaise:37500},
 second:{packs:2,quotedUnits:8,surplusUnits:1,outlayPaise:36500,dueOnBuyDayPaise:null,timing:"split_or_later"},secondMinusOriginalPaise:-1000,secondMinusOriginalUnits:-7});
});
test("original/second unknowns retained independently; no ranking or imaginary quote",()=>{
 for(const k of ["declined","no_reply"] as const)expect(compareReviewedReplies(original,k,second,true,"en")).toMatchObject({status:k,original:{outlayPaise:37500},second:null,secondMinusOriginalPaise:null});
 const partial={...original,charges:{...original.charges,tax:{basis:"unknown" as const,amount:"0"}}};
 expect(compareReviewedReplies(partial,"fresh_quote",second,true,"en")).toMatchObject({status:"terms_missing",original:null,second:{outlayPaise:36500},secondMinusOriginalPaise:null});
 expect(compareReviewedReplies(original,"fresh_quote",{...second,validUntil:"2032-02-28"},true,"en")).toMatchObject({status:"terms_missing",original:{outlayPaise:37500},second:null});
});
test.each([{item:"Tile"},{buyOn:"2032-02-28"},{wanted:"9"},{saleUnit:"box",packUnit:"box"}])("%o cannot rank",patch=>{
 expect(compareReviewedReplies(original,"fresh_quote",{...second,...patch},true,"en")).toMatchObject({status:"scope_mismatch",second:null,original:{outlayPaise:37500},secondMinusOriginalPaise:null});
});
test("known zero and equal totals are kept, not missing",()=>{
 const free={...original,wanted:"15",packPrice:"0",charges:{delivery:no,tax:no,other:no}};
 expect(compareReviewedReplies(free,"fresh_quote",free,true,"en")).toMatchObject({status:"comparable",secondMinusOriginalPaise:0,secondMinusOriginalUnits:0,second:{surplusUnits:0,outlayPaise:0,dueOnBuyDayPaise:0}});
});
const g=(s:string)=>screen.getByTestId(s),clk=(s:string)=>fireEvent.click(g(s)),edit=(s:string,v:string)=>fireEvent.change(g(s),{target:{value:v}});
const p="supplier-packs-",r="supplier-reply-";
function fields(base:string,d:PackDraft,skipItem=false){
 if(!skipItem)edit(base+"item",d.item);
 for(const key of ["saleUnit","packUnit","wanted","perPack","minimum","validFrom","validUntil","buyOn","packPrice"] as const)edit(base+key,d[key]);
 if(d.minimum==="minimum_packs")edit(base+"minPacks",d.minPacks);
 clk(base+"match");
 for(const k of ["delivery","tax","other"] as const){edit(base+k,d.charges[k].basis);if(d.charges[k].basis==="extra")edit(base+k+"-amount",d.charges[k].amount)}
 clk(base+"complete");edit(base+"payTiming",d.payTiming);
}
test.each(["en","te","hi"] as const)("%s: compare actuals in existing pack flow, then edit the original",locale=>{
 render(<SupplierPacks item="Tiles" locale={locale} scope={{}} current={()=>true}/>);
 clk(p+"open");fields(p,original,true);clk(p+"review");clk(r+"open");
 edit(r+"type","no_reply");clk(r+"review");expect(g(r+"result").dataset.status).toBe("no_reply");expect(screen.queryByTestId(r+"difference")).toBeNull();
 edit(r+"type","fresh_quote");fields(r+"second-",second);clk(r+"review");expect(g(r+"result").dataset.status).toBe("scope_unknown");
 clk(r+"same");clk(r+"review");expect(g(r+"result").dataset.status).toBe("comparable");
 expect(g(r+"difference").textContent).toContain(formatPaise(1000,locale));expect(g(r+"second").textContent).toContain(formatPaise(36500,locale));
 expect(screen.queryByTestId(r+"selected")).toBeNull();clk(r+"select-second");expect(g(r+"selected").dataset.option).toBe("second");
 clk(r+"choose-neither");expect(g(r+"neither-selected")).toBeTruthy();expect(screen.queryByTestId(r+"selected")).toBeNull();
 expect(g(r+"original")).toBeTruthy();expect(g(r+"second")).toBeTruthy();clk(r+"select-original");
 expect(g(r+"selected").dataset.option).toBe("original");expect(screen.queryByTestId(r+"neither-selected")).toBeNull();
 edit(p+"perPack","8");expect(screen.queryByTestId(r+"selected")).toBeNull();
});
test("exact-fit original with unknown tax can still consider a real second answer",()=>{
 const full={...original,wanted:"15",charges:{...original.charges,tax:{basis:"unknown" as const,amount:""}}};
 render(<SupplierPacks item="Tiles" locale="en" scope={{}} current={()=>true}/>);
 clk(p+"open");fields(p,full,true);clk(p+"review");expect(screen.queryByTestId(p+"outlay")).toBeNull();clk(r+"open");edit(r+"type","fresh_quote");fields(r+"second-",{...second,wanted:"15"});clk(r+"same");clk(r+"review");
 expect(g(r+"result").dataset.status).toBe("terms_missing");expect(screen.queryByTestId(r+"select-original")).toBeNull();
 clk(r+"select-second");expect(g(r+"selected").dataset.option).toBe("second");expect(screen.queryByTestId(r+"difference")).toBeNull();
});
test("a retained select callback cannot reselect a prior quote",()=>{
 const parent={},nextParent={};let active=true;
 const renderUi=(scope:object)=><SupplierPackReply original={original} scope={scope} locale="en" current={()=>active}>
 {(c,valid)=><output data-testid="handoff">{valid()?c.outlayPaise:"stale"}</output>}</SupplierPackReply>;
 const ui=render(renderUi(parent));
 clk(r+"open");edit(r+"type","declined");clk(r+"review");const select=g(r+"select-original") as any;
 const old=select[Object.keys(select).find(k=>k.startsWith("__reactProps$"))!].onClick;
 active=false;act(()=>old());expect(screen.queryByTestId("handoff")).toBeNull();active=true;act(()=>old());expect(g("handoff").textContent).toBe("37500");
 ui.rerender(renderUi(nextParent));act(()=>old());expect(screen.queryByTestId("handoff")).toBeNull();expect(g(r+"open")).toBeTruthy();
});