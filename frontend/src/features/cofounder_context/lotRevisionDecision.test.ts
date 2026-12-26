import {describe,expect,it} from "vitest";
import {compareRevision} from "./lotRevisionDecision";
import type {ReviewedLotRevision} from "./lotRevision";
import type {SelectedPackOption} from "./supplierPackChoice";
const q:SelectedPackOption={kind:"reviewed_supplier_pack_choice",option:"original",item:"Cloth",unit:"piece",wantedUnits:7,quotedUnits:15,surplusUnits:8,packs:3,buyOn:"2032-04-08",validFrom:"2032-04-01",validUntil:"2032-04-12",outlayPaise:30000,dueOnBuyDayPaise:30000,timing:"all_on_purchase",evidence:"founder_report_only",actionAuthorized:false};
const b={...q,wantedUnits:4,surplusUnits:11},r:ReviewedLotRevision={kind:"reviewed_lot_revision_v1",original:q,revised:b,termsBasis:"same_conditions_reconfirmed",supplierReportedOn:"2032-04-07",evidence:"founder_report_only",actionAuthorized:false};
const cmp=(bb:Partial<SelectedPackOption>={},rr:Partial<ReviewedLotRevision>={},today="2032-04-07")=>compareRevision(q,{...r,revised:{...b,...bb},...rr},today);
describe("original and returned supplier revision",()=>{
 it("does not promise savings on a smaller request when the minimum still applies",()=>expect(cmp()).toMatchObject({outlayChange:0,dueChange:0,surplusChange:3}));
 it("distinguishes whole-lot quote change, unknown split and different payment dates",()=>{
  expect(cmp({packs:1,quotedUnits:5,surplusUnits:1,outlayPaise:10000,timing:"split_or_later",dueOnBuyDayPaise:null})).toMatchObject({outlayChange:-20000,dueChange:null,dueBasis:"unknown_due",surplusChange:-7});
  expect(cmp({buyOn:"2032-04-09",outlayPaise:10000,dueOnBuyDayPaise:10000})).toMatchObject({outlayChange:-20000,dueChange:null,dueBasis:"different_day"});
 });
 it("rejects inherited identical-by-value but unselected original and sibling quote",()=>{expect(cmp({},{original:{...q}})).toBeNull();expect(cmp({option:"second"})).toBeNull()});
 it("never grants the expired original for a future revised day",()=>{expect(cmp({buyOn:"2032-04-10"},{},"2032-04-09")).toMatchObject({originalCurrent:false});expect(cmp({},{},"2032-04-09")).toBeNull()});
 it("retains thousandths for excess, never applies cross-unit conversion",()=>{const m={...q,unit:"kg",wantedUnits:1.251,quotedUnits:1.875,surplusUnits:.624,measurement:{unit:"kg" as const,scale:1000 as const,wantedMilli:1251,perPackMilli:625,quotedMilli:1875,surplusMilli:624}},n={...m,wantedUnits:1.25,surplusUnits:0,quotedUnits:1.25,packs:2,measurement:{...m.measurement,wantedMilli:1250,quotedMilli:1250,surplusMilli:0}};
 expect(compareRevision(m,{...r,original:m,revised:n},"2032-04-07")).toMatchObject({scale:1000,surplusChange:-624});expect(compareRevision(m,{...r,original:m,revised:{...n,unit:"L"}},"2032-04-07")).toBeNull()});
});
