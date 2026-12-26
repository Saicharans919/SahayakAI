import {describe,expect,it} from "vitest";
import {reviewLotPhysicalCount,blankLotCount} from "./lotPhysicalCount";
import {emptyResidualQuote,residualNeed,reviewResidualQuote} from "./residualSupplierNeed";
import type {SelectedPackOption} from "./supplierPackChoice";
const today="2026-12-25";
const target:SelectedPackOption={kind:"reviewed_supplier_pack_choice",option:"original",item:"Flour",unit:"kg",wantedUnits:2.5,quotedUnits:3,surplusUnits:.5,packs:2,buyOn:today,validFrom:today,validUntil:today,outlayPaise:16000,dueOnBuyDayPaise:16000,timing:"all_on_purchase",evidence:"founder_report_only",actionAuthorized:false,measurement:{unit:"kg",scale:1000,wantedMilli:2500,perPackMilli:1500,quotedMilli:3000,surplusMilli:500}};
function counted(q=target,onHand="2.001"){
 const r=reviewLotPhysicalCount(q,{...blankLotCount(),site:"Work table",sameSite:true,sameItemAndUnit:true,form:"same",countedOn:today,onHand,reserved:"0.250",unusable:"0.001",piles:"separate"},"en",today);
 if(r.status!=="reviewed")throw Error("fixture");return r.count;
}
describe("conditionally reprice need, not warehouse stock",()=>{
 it("nonexistent, stale, unrelated, or inconsistent evidence cannot force a full purchase",()=>{const c=counted();expect(residualNeed(target,null,today)).toBeNull();expect(residualNeed({...target},c,today)).toBeNull();expect(residualNeed(target,c,"2026-12-26")).toBeNull();expect(residualNeed(target,{...c,remainingAtoms:0},today)).toBeNull()});
 it("exact residual 0.750 kg is fresh quoted, not a pro rata cash saving",()=>{const n=residualNeed(target,counted(),today)!;expect(n).toMatchObject({atoms:750,scale:1000,kind:"short_today"});const blank=emptyResidualQuote(n);expect(blank).toMatchObject({wanted:"0.75",packPrice:"",buyOn:today});expect(reviewResidualQuote(n,blank,"en",today,true)).toBeNull();
 const no={basis:"no_extra" as const,amount:""},d={...blank,packUnit:"kg",perPack:"0.5",match:true,minimum:"minimum_packs" as const,minPacks:"3",packPrice:"25.25",validFrom:today,validUntil:today,complete:true,payTiming:"all_on_purchase" as const,charges:{delivery:no,tax:no,other:no}};
 expect(reviewResidualQuote(n,d,"en",today,false)).toBeNull();expect(reviewResidualQuote(n,d,"en",today,true)).toMatchObject({outlayPaise:7575,measurement:{wantedMilli:750,quotedMilli:1500,surplusMilli:750}});expect(reviewResidualQuote(n,{...d,wanted:"2.5"},"en",today,true)).toBeNull();expect(reviewResidualQuote({...n,atoms:500},{...d,wanted:"0.5"},"en",today,true)).toBeNull();expect(reviewResidualQuote({...n,scale:1},d,"en",today,true)).toBeNull();expect(reviewResidualQuote({...n,kind:"short_before_trial"},d,"en",today,true)).toBeNull()});
 it("enough on trial day differs from enough in a prior physical count",()=>{expect(residualNeed(target,counted(target,"4"),today)).toMatchObject({atoms:0,kind:"enough_today"});const later={...target,buyOn:"2026-12-26",validUntil:"2026-12-26"};expect(residualNeed(later,counted(later,"4"),today)).toMatchObject({atoms:0,kind:"enough_before_trial"})});
});
