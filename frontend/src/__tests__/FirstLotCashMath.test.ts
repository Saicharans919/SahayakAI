import { expect, test } from "vitest";
import { reviewLotCash, type LotCashDraft } from "../features/f03_money/first-lot-cash-check";
const batch:LotCashDraft={amount:"12.34",paymentDay:"2028-02-29",reservedFor:"2028-02-29",attested:true};
test.each([["en","0"],["te","౦"],["hi","०"]] as const)("explicit native zero is not unknown, %s", (locale,zero)=>{
 expect(reviewLotCash(1,{...batch,amount:zero},locale)).toEqual({kind:"short",shortfall:1,day:batch.paymentDay,upfront:1,reserved:0});
 expect(reviewLotCash(0,{...batch,amount:zero},locale)).toEqual({kind:"covers",shortfall:0,day:batch.paymentDay,upfront:0,reserved:0});
 expect(reviewLotCash(0,{...batch,amount:""},locale)).toEqual({kind:"needAmount"});
});
test.each(["2025-02-29","1900-02-29","2028-02-30","2027-04-31","0000-01-03","2026-02-00","2026-13-20","1/3/2026",""])("invalid blank or impossible day: %s",d=>{
 expect(reviewLotCash(1234,{...batch,paymentDay:d,reservedFor:d},"en").kind).toBe("needDate");
});
test.each(["-1","1.007","12e2"," ","0x11","1000000","१2"])("no rounding or coercion: %s",v=>{
 expect(reviewLotCash(1,{...batch,amount:v},"hi").kind).toBe("badAmount");
});
test.each([NaN,-1,Infinity,0.1,100000000])("no missing parent upfront %s",u=>{
 expect(reviewLotCash(u,batch,"en").kind).toBe("unavailable");
});
test("date mismatch or missing parent-batch attestation never yields a coverage claim",()=>{
 expect(reviewLotCash(1000,{...batch,reservedFor:"2028-03-01"},"en")).toEqual({kind:"differentDate"});
 expect(reviewLotCash(1000,{...batch,attested:false},"en")).toEqual({kind:"needAttestation"});
});
test("exact hard amount bound and surplus are not returned as a new spending balance",()=>{
 expect(reviewLotCash(1235,batch,"en")).toEqual({kind:"short",shortfall:1,upfront:1235,reserved:1234,day:"2028-02-29"});
 expect(reviewLotCash(125,{...batch,amount:"999999.99"},"en")).toEqual({kind:"covers",shortfall:0,upfront:125,reserved:99999999,day:"2028-02-29"});
});
