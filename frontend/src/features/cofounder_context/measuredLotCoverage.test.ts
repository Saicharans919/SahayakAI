import {expect,test} from "vitest";
import {safeSelectedDimensions,measuredCoverage} from "./measuredLotCoverage";
import type {SelectedPackOption} from "./supplierPackChoice";
import type {LotBuyerEvidence} from "./lotBuyerReply";
const q:SelectedPackOption={kind:"reviewed_supplier_pack_choice",option:"original",item:"Test oil",unit:"L",measurement:{unit:"L",scale:1000,wantedMilli:10,perPackMilli:10,quotedMilli:10,surplusMilli:0},wantedUnits:0.01,quotedUnits:0.01,packs:1,surplusUnits:0,buyOn:"2032-03-01",validFrom:"2032-02-28",validUntil:"2032-03-02",outlayPaise:13,dueOnBuyDayPaise:13,timing:"all_on_purchase",evidence:"founder_report_only",actionAuthorized:false};
const e:LotBuyerEvidence={kind:"reviewed_one_buyer_reply",choice:q,response:"stated_terms",appliesOn:q.buyOn,observedOn:"2032-02-28",unitPricePaise:1250,requestedUnits:0.01,requestedMilli:10,evidence:"founder_report_only",actionAuthorized:false};
test("half a paisa beneath supplier outlay is not cost recovery",()=>{expect(measuredCoverage(q,e,13,0)).toMatchObject({gross:13,roundedGross:true,uncovered:1,roundedShortfall:true});});
test("a later per-litre fee acts on exact sold volume, not a whole unit or fractional amount rounded early",()=>{expect(measuredCoverage(q,e,13,51)).toMatchObject({gross:13,uncovered:2,roundedShortfall:true});});
test("whole piece and named measured records cannot be mixed",()=>{
 expect(safeSelectedDimensions({...q,unit:"kg"})).toBe(false);
 expect(safeSelectedDimensions({...q,measurement:undefined})).toBe(false);
 expect(safeSelectedDimensions({...q,measurement:{...q.measurement!,quotedMilli:11}})).toBe(false);
 expect(measuredCoverage(q,{...e,requestedMilli:undefined},13,0)).toBeNull();expect(measuredCoverage(q,{...e,requestedUnits:0.02},13,0)).toBeNull();
 expect(measuredCoverage(q,{...e,choice:{...q}},13,0)).toBeNull();
});
test("conditional buyer quantity cannot exceed the selected quoted volume",()=>{
 expect(measuredCoverage(q,{...e,requestedMilli:500000,requestedUnits:500},13,0)).toMatchObject({usedMilli:10,otherMilli:0,gross:13});
 expect(measuredCoverage(q,{...e,requestedMilli:0,requestedUnits:0},13,0)).toMatchObject({usedMilli:0,otherMilli:10,gross:0});
});
