import {describe,it,expect} from "vitest";
import {blankWindow,compareBorrowedWindow as run,type SlotInput} from "./borrowedWindow";
const base:SlotInput={...blankWindow(),ownDay:"2028-02-29",borrowDay:"2028-02-29",ownStart:"09:00",ownEnd:"12:00",borrowStart:"10:00",borrowEnd:"11:00",minutes:"45"};
describe("private founder & resource slot",()=>{
 it("takes one uninterrupted intersection, not total minutes or a booking",()=>{
 expect(run(base,"en")).toEqual({state:"fits",day:base.ownDay,start:"10:00",end:"11:00",slotEnd:"10:45",available:60,required:45});
 expect(run({...base,minutes:"61"},"en")).toMatchObject({state:"too_short",available:60,short:1});
 expect(run({...base,ownEnd:"10:00"},"en")).toMatchObject({state:"no_overlap"});
 expect(run({...base,borrowDay:"2028-03-01",minutes:""},"en")).toEqual({state:"different_days"});
 });
 it("asks for one missing or malformed report and never infers zero/corrected dates",()=>{
 expect(run(blankWindow(),"en")).toEqual({state:"clarify",field:"ownDay"});
 expect(run({...base,ownDay:"2027-02-29"},"en")).toEqual({state:"invalid",field:"ownDay"});
 for(const txt of ["0","2.5","4e1","60 min","1441","٠٤٥"])expect(run({...base,minutes:txt},"en")).toEqual({state:"invalid",field:"minutes"});
 expect(run({...base,minutes:"४५"},"hi")).toMatchObject({state:"fits",required:45});
 expect(run({...base,minutes:"౪౫"},"te")).toMatchObject({state:"fits",required:45});
 expect(run({...base,borrowStart:"23:45",borrowEnd:"01:45"},"en")).toEqual({state:"invalid",field:"borrowEnd"});
 });
 it("requires actual overlap among all three for tool + helper",()=>{
 const both={...base,helperDay:base.ownDay,helperStart:"10:15",helperEnd:"11:30"};
 expect(run(base,"en",true)).toEqual({state:"clarify",field:"helperDay"});
 expect(run(both,"en",true)).toMatchObject({state:"fits",available:45,start:"10:15",slotEnd:"11:00"});
 expect(run({...both,minutes:"46"},"en",true)).toMatchObject({state:"too_short",available:45,short:1});
 expect(run({...both,helperStart:"11:00"},"en",true)).toMatchObject({state:"no_overlap"});
 expect(run({...both,helperDay:"2028-03-01"},"en",true)).toEqual({state:"different_days"});
 });
});