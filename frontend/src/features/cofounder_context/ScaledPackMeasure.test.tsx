import "@testing-library/jest-dom/vitest";
import {afterEach,expect,test} from "vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {blankPacks,compareSupplierPacks,type PackDraft} from "./supplierPackEconomics";
import {canReviewSupplierReply,compareReviewedReplies} from "./supplierPackChoice";
import {SupplierPacks} from "./SupplierPacks";
import {SupplierPackReply} from "./SupplierPackReply";
import {blankBuyer,reviewLotBuyer} from "./lotBuyerReply";
import {displayMilli,exactPacks,readMilli,roundedExtendedPaise,type MeasureUnit} from "./scaledPackMeasure";
import {formatPaise} from "../../i18n/localNumbers";
afterEach(cleanup);
const base:PackDraft={...blankPacks("material"),measurementUnit:"kg",saleUnit:"kg",packUnit:"kg",match:true,wanted:"1.251",perPack:"0.625",minimum:"no_minimum",validFrom:"2032-02-01",validUntil:"2032-02-29",buyOn:"2032-02-29",packPrice:"11.27",charges:{delivery:{basis:"extra",amount:"3.60"},tax:{basis:"no_extra",amount:""},other:{basis:"no_extra",amount:""}},complete:true,payTiming:"all_on_purchase"};
test.each(["kg","L","m","m²"] as MeasureUnit[])("exact %s near a pack boundary; no fractional packs or unit inference",u=>{
 const d={...base,measurementUnit:u,saleUnit:u,packUnit:u};const r=compareSupplierPacks(d,"en");
 expect(r).toMatchObject({status:"ready",packs:3,surplus:0.624,outlayPaise:3741,measurement:{scale:1000,unit:u,wantedMilli:1251,quotedMilli:1875,perPackMilli:625,surplusMilli:624}});
 expect(compareSupplierPacks({...d,wanted:"1.250"},"en")).toMatchObject({packs:2,surplus:0});
 expect(compareSupplierPacks({...d,minimum:"minimum_packs",minPacks:"4"},"en")).toMatchObject({packs:4,measurement:{quotedMilli:2500,surplusMilli:1249}});
});
test("count-only labels never enable fractions; two dimension modes cannot be compared",()=>{
 expect(compareSupplierPacks({...base,measurementUnit:undefined},"en").status).toBe("invalid");
 expect(compareSupplierPacks({...base,packUnit:"g"},"en").status).toBe("unit_mismatch");
 expect(compareSupplierPacks({...base,minimum:"minimum_packs",minPacks:"1.5"},"en").status).toBe("invalid");
 const one={...base,wanted:"1",perPack:"1"};expect(compareReviewedReplies(one,"fresh_quote",{...one,measurementUnit:undefined},true,"en").status).toBe("scope_mismatch");
});
test.each(["-1","0",".5","0.0001","1.0000","500.001","1,1","1e2","0.०१","٠.١"])("rejects %s without coercion",v=>expect(readMilli(v,"hi").status).toBe("invalid"));
test("boundaries/each rate rounded at lot total, never per part",()=>{
 expect(exactPacks(500000,1,1,"kg").packs).toBe(500000);expect(exactPacks(1,500000,500,"kg").measurement.quotedMilli).toBe(250000000);
 expect(readMilli("०.००१","hi")).toEqual({status:"ok",value:1});expect(readMilli("౪౯౯.౯౯౯","te")).toEqual({status:"ok",value:499999});
 expect(roundedExtendedPaise(500,3)).toBe(2);expect(roundedExtendedPaise(499,3)).toBe(1);
 const v=compareSupplierPacks({...base,wanted:"0.600",perPack:"1",packPrice:"0.01",charges:{...base.charges,delivery:{basis:"no_extra",amount:""}},whatIf:true,salePrice:"0.01"},"en");
 expect(v).toMatchObject({targetPaidPaise:1,paidMinusOutlayPaise:0,exactTargetVsOutlay:"short"});
});
test("only the exact selected measured quote can receive a fractional buyer observation",()=>{
 const other={...base,perPack:"0.500",packPrice:"7.75",minimum:"minimum_packs" as const,minPacks:"3"};
 const c=compareReviewedReplies(base,"fresh_quote",other,true,"en");expect(c).toMatchObject({status:"comparable",secondMinusOriginalPaise:-1056,secondMinusOriginalUnits:-0.375});
 const pick=c.second!;const b=reviewLotBuyer(pick,{...blankBuyer(),response:"stated_terms",item:"material",unit:"kg",appliesOn:base.buyOn,observedOn:"2026-12-01",price:"21",units:"१.१३७",affirmed:true},"hi","2026-12-25");
 expect(b).toMatchObject({status:"ready",result:{choice:pick,requestedMilli:1137,requestedUnits:1.137,unitPricePaise:2100}});
});
const g=(k:string)=>screen.getByTestId(k),edit=(k:string,v:string)=>fireEvent.change(g(k),{target:{value:v}}),clk=(k:string)=>fireEvent.click(g(k));
test.each(["en","te","hi"] as const)("%s measured supplier path reaches the B19 capable cash child",l=>{
 const p="supplier-packs-",r="supplier-reply-";
 render(<SupplierPacks item="material" locale={l} scope={{}} current={()=>true}/>);
 clk(p+"open");edit(p+"measure","kg");expect(g(p+"packUnit")).toHaveValue("");edit(p+"packUnit","kg");
 for(const [k,v] of Object.entries({wanted:displayMilli(1251,l),perPack:displayMilli(625,l),minimum:"no_minimum",validFrom:base.validFrom,validUntil:base.validUntil,buyOn:base.buyOn,packPrice:"11.27",delivery:"extra",tax:"no_extra",other:"no_extra"}))edit(p+k,v);
 edit(p+"delivery-amount","3.60");clk(p+"match");clk(p+"complete");edit(p+"payTiming","all_on_purchase");clk(p+"review");
 expect(g(p+"packs")).toHaveTextContent("3");expect(g(p+"surplus")).toHaveTextContent(displayMilli(624,l));clk(r+"open");edit(r+"type","no_reply");clk(r+"review");
 expect(g(r+"original")).toHaveTextContent(formatPaise(3741,l));clk(r+"select-original");expect(screen.queryByTestId(r+"measured-hold")).toBeNull();
 expect(g("supplier-pack-cash-open")).toBeVisible();expect(g("lot-buyer-open")).toBeVisible();
 edit(p+"measure","m");expect(screen.queryByTestId(r+"selected")).toBeNull();expect(g(p+"wanted")).toHaveValue("");expect(g(p+"packPrice")).toHaveValue("");
});
test("supportsMeasurement is an explicit downstream capability",()=>{
 const d={...base,wanted:"1",perPack:"1"};expect(canReviewSupplierReply(d,"en")).toBe(true);
 render(<SupplierPackReply original={d} locale="en" scope={{}} current={()=>true} supportsMeasurement>{c=><output data-testid="capable">{c.measurement?.wantedMilli}</output>}</SupplierPackReply>);
 clk("supplier-reply-open");edit("supplier-reply-type","no_reply");clk("supplier-reply-review");clk("supplier-reply-select-original");
 expect(g("capable")).toHaveTextContent("1000");
});
test.each(["en","te","hi"] as const)("the non-opted-in %s consumer remains unreachable even when the app consumer is capable",locale=>{
 render(<SupplierPackReply original={base} locale={locale} scope={{}} current={()=>true}>{()=> <output data-testid="legacy-count-consumer">unsupported</output>}</SupplierPackReply>);
 clk("supplier-reply-open");edit("supplier-reply-type","no_reply");clk("supplier-reply-review");clk("supplier-reply-select-original");
 expect(g("supplier-reply-measured-hold")).toBeVisible();expect(screen.queryByTestId("legacy-count-consumer")).toBeNull();
});
