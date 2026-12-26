import {expect,test} from "vitest";
import {businessDay,blankFunds,comparePackCash,type SelectedTerms,type Funds} from "./supplierPackCashMath";
import type {PackLocale} from "./supplierPackEconomics";
const q:SelectedTerms={kind:"reviewed_supplier_pack_choice",option:"original",item:"sample sleeve",unit:"piece",wantedUnits:7,quotedUnits:15,packs:3,surplusUnits:8,
 buyOn:"2032-03-01",validFrom:"2032-02-28",validUntil:"2032-03-02",outlayPaise:37874,dueOnBuyDayPaise:37874,timing:"all_on_purchase",evidence:"founder_report_only",actionAuthorized:false};
const funds:Funds={heldOn:"2032-02-27",amount:"300.01",reserved:true},asOf="2032-02-29";
const run=(quote:Partial<SelectedTerms>={},d:Partial<Funds>={},day=asOf)=>comparePackCash({...q,...quote},{...funds,...d},"en",day);
test.each([["en","300.01"],["te","౩౦౦.౦౧"],["hi","३००.०१"]] as [PackLocale,string][])("use the selected option's dated amount and exact %s cash", (locale,amount)=>{
 expect(comparePackCash(q,{...funds,amount},locale,asOf)).toEqual({reason:"short",duePaise:37874,gapPaise:7873});
});
test("zero actually held is distinct from missing or promised",()=>{
 expect(run({},{amount:"0"}).gapPaise).toBe(37874);expect(comparePackCash(q,blankFunds(),"en",asOf)).toMatchObject({reason:"unknown_cash",gapPaise:null});
 expect(run({},{heldOn:"2032-03-01"})).toMatchObject({reason:"later_cash",gapPaise:null});expect(run({},{heldOn:"2032-02-28",reserved:false})).toMatchObject({reason:"unreserved",gapPaise:null});
});
test("excess cash is not shown as earnings/headroom; nothing moves between terms",()=>{
 expect(run({},{amount:"999.99"})).toEqual({reason:"covered",duePaise:37874,gapPaise:0});
 expect(run({option:"second",outlayPaise:1502,dueOnBuyDayPaise:1502},{amount:"15.01"})).toEqual({reason:"short",duePaise:1502,gapPaise:1});
 expect(run({outlayPaise:0,dueOnBuyDayPaise:0},{amount:"0.00"})).toEqual({reason:"covered",duePaise:0,gapPaise:0});
});
test.each(["split_or_later","unknown"] as const)("hold full outlay for %s timing, even if a numeric total is present",(timing)=>{
 expect(run({timing,dueOnBuyDayPaise:null})).toEqual({reason:"unknown_due",duePaise:null,gapPaise:null});
 expect(run({timing})).toEqual({reason:"unknown_due",duePaise:null,gapPaise:null});
});
test.each([{validUntil:"2032-02-28"},{buyOn:"2032-02-30"},{quotedUnits:3},{outlayPaise:-1}])("wrong dated scope or totals never supply gap",patch=>expect(run(patch)).toMatchObject({reason:"outside_quote",gapPaise:null}));
test("hold on stale purchase day or supposedly held amount after pay day",()=>{
 expect(run({},{},"2032-03-03")).toMatchObject({reason:"outside_quote",gapPaise:null});
 expect(run({},{heldOn:"2032-03-02"})).toMatchObject({reason:"later_cash",gapPaise:null});
});
test("phase-1 date boundary uses India civil day rather than UTC midnight",()=>expect(businessDay(new Date("2032-02-28T18:31:00Z"))).toBe("2032-02-29"));
