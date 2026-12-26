import {describe,expect,it} from "vitest";
import {blankPacks,compareSupplierPacks as project,type PackDraft} from "./supplierPackEconomics";
const d:PackDraft={...blankPacks("cloth"),saleUnit:"piece",packUnit:"piece",match:true,wanted:"7",perPack:"5",minimum:"minimum_packs",minPacks:"3",
 validFrom:"2032-02-27",validUntil:"2032-02-29",buyOn:"2032-02-29",packPrice:"12.10",
 charges:{delivery:{basis:"extra",amount:"6.21"},tax:{basis:"no_extra",amount:""},other:{basis:"no_extra",amount:""}},
 complete:true,whatIf:true,salePrice:"5.00"};
describe("supplier's minimum packs for a particular dated quote",()=>{
 it("keeps min or ceiling in whole packs and never treats the surplus as sold",()=>{
  expect(project(d,"en")).toEqual({status:"ready",field:null,packs:3,totalUnits:15,surplus:8,subtotalPaise:3630,outlayPaise:4251,dueOnBuyDayPaise:null,targetPaidPaise:3500,paidMinusOutlayPaise:-751});
  expect(project({...d,wanted:"10",minimum:"no_minimum",minPacks:"20",whatIf:false},"en")).toMatchObject({packs:2,totalUnits:10,surplus:0,targetPaidPaise:null,outlayPaise:3041});
  expect(project({...d,wanted:"11",minimum:"no_minimum"},"en")).toMatchObject({packs:3,totalUnits:15,surplus:4});
 });
 it("missing fees never become zero, actual written zero can be used",()=>{
  expect(project({...d,charges:{...d.charges,tax:{basis:"unknown",amount:"0"}}},"en")).toMatchObject({status:"missing",field:"tax",subtotalPaise:3630,outlayPaise:null,paidMinusOutlayPaise:null});
  expect(project({...d,payTiming:"all_on_purchase"},"en").dueOnBuyDayPaise).toBe(4251);
  expect(project({...d,payTiming:"split_or_later"},"en").dueOnBuyDayPaise).toBeNull();
  expect(project({...d,complete:false},"en")).toMatchObject({field:"complete",outlayPaise:null});
  expect(project({...d,charges:{...d.charges,delivery:{basis:"extra",amount:"0"}}},"en").outlayPaise).toBe(3630);
  expect(project({...d,salePrice:""},"en")).toMatchObject({field:"salePrice",outlayPaise:4251,targetPaidPaise:null});
 });
 it("refuses mixed item/unit or date arithmetic, keeps conversion and minimum unknown",()=>{
  expect(project({...d,packUnit:"box"},"en")).toMatchObject({status:"unit_mismatch",packs:null,outlayPaise:null});
  expect(project({...d,match:false},"en")).toMatchObject({field:"match",packs:null});
  expect(project({...d,minimum:"unknown"},"en")).toMatchObject({field:"minimum",packs:null});
  expect(project({...d,buyOn:"2032-03-01"},"en")).toMatchObject({status:"outside_dates",subtotalPaise:null,outlayPaise:null});
  expect(project({...d,validFrom:"2031-02-29"},"en")).toMatchObject({status:"invalid",field:"validFrom",subtotalPaise:null});
  expect(project({...d,wanted:"7.5"},"en")).toMatchObject({status:"invalid",field:"wanted"});
 });
 it("recognises native typed numerical input as rupees, not a percentage or another unit",()=>{
  expect(project({...d,wanted:"७",perPack:"५",minPacks:"३",packPrice:"१२.१०"},"hi").outlayPaise).toBe(4251);
  expect(project({...d,wanted:"౭",perPack:"౫",minPacks:"౩",packPrice:"౧౨.౧౦"},"te").outlayPaise).toBe(4251);
  expect(project({...d,minimum:"minimum_packs",minPacks:"0"},"en").outlayPaise).toBeNull();
 });
});