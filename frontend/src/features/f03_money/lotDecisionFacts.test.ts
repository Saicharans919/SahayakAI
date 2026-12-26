import {describe,it,expect} from "vitest";
import {inspectLotDecisionFacts as review,newLotDecisionDraft,type LotDecisionDraft} from "./lotDecisionFacts";
const base={mode:"actual" as const,upfrontPaise:125010},d:LotDecisionDraft={...newLotDecisionDraft("actual"),source:"quote_not_paid",originalDue:"2032-07-19",smaller:"new_quote",originalUnits:"10",smallUnits:"6",smallAmount:"730.35",smallDue:"2032-07-21",sameScope:true,freshQuote:true,cash:"set_aside",cashFor:"either",reserved:true,heldAmount:"800",heldOn:"2032-07-21"};
describe("first-lot recommendation facts before a voluntary disclosure",()=>{
 it("compares freshly quoted fewer units without proration and scopes cash to the matching option",()=>{
  expect(review(base,d,"en")).toMatchObject({kind:"reviewed",original:{source:"quote_not_paid",paise:125010},alternative:{units:6,paise:73035},setAside:{forOriginal:false,forSmaller:true,paise:80000}});
  expect(review(base,{...d,originalDue:d.smallDue,cashFor:"original"},"en")).toMatchObject({setAside:{forOriginal:true,forSmaller:false}});
  expect(review(base,{...d,heldOn:"2032-07-22"},"en")).toMatchObject({kind:"reviewed",cashBasis:"different_or_unknown_day",setAside:null});
  expect(review(base,{...d,heldAmount:"0",heldOn:d.originalDue},"en")).toMatchObject({setAside:{paise:0,forOriginal:true,forSmaller:false}});
 });
 it("never turns estimates, paid amounts or a missing quotation into prospective permission",()=>{
  expect(review({...base,mode:"hypothetical"},d,"en")).toEqual({kind:"check",field:"source",reason:"hypothetical"});
  expect(review(base,{...d,source:"already_paid"},"en")).toMatchObject({kind:"check",reason:"already_paid"});
  expect(review(base,{...d,source:"already_paid",smaller:"no_quote",cashFor:"original"},"en")).toMatchObject({kind:"reviewed",original:{due:null},alternative:null,setAside:null});
  expect(review(base,{...d,source:"unsure",smaller:"no_quote",cash:"unconfirmed"},"en")).toMatchObject({original:{due:null},setAside:null,alternative:null});
 });
 it("does not upgrade a cheaper same amount of goods, an equal price, or an unconfirmed price",()=>{
  for(const change of [{sameScope:false},{freshQuote:false},{smallUnits:"10"},{smallAmount:"1250.10"},{smallAmount:""},{smallDue:"2032-02-31"}])
   expect(review(base,{...d,...change},"en")).toMatchObject({kind:"check"});
  expect(review(base,{...d,smallAmount:"७३०.३५",heldAmount:"८००",smallUnits:"६"},"hi")).toMatchObject({kind:"reviewed",alternative:{paise:73035}});
 });
});