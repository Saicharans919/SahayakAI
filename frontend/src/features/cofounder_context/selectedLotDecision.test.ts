import {expect,test} from "vitest";
import {reviewSelectedLot,type CostScope} from "./selectedLotDecision";
import type {CashOutcome} from "./supplierPackCashMath";
import type {SelectedPackOption} from "./supplierPackChoice";
import type {LotBuyerEvidence} from "./lotBuyerReply";
const q:SelectedPackOption={kind:"reviewed_supplier_pack_choice",option:"original",item:"Cover",unit:"piece",wantedUnits:7,quotedUnits:15,packs:3,surplusUnits:8,buyOn:"2032-03-01",validFrom:"2032-02-28",validUntil:"2032-03-02",outlayPaise:37874,dueOnBuyDayPaise:37874,timing:"all_on_purchase",evidence:"founder_report_only",actionAuthorized:false};
const c:CashOutcome={reason:"covered",duePaise:37874,gapPaise:0};
const e:LotBuyerEvidence={kind:"reviewed_one_buyer_reply",choice:q,response:"stated_terms",observedOn:"2032-02-28",appliesOn:q.buyOn,unitPricePaise:5500,requestedUnits:4,evidence:"founder_report_only",actionAuthorized:false};
const base:CostScope={complete:false,extraLotPaise:null,paidUnitFeePaise:null};const asOf="2032-02-29";
const run=(evidence:LotBuyerEvidence|null=e,cash=c,costs=base)=>reviewSelectedLot(q,cash,evidence,costs,asOf);
test("narrow upper bound, without interpreting additional units as actual inventory or a sale",()=>{
 const a=run();expect(a.next).toBe("reduceMinimum");expect(a.actionAuthorized).toBe(false);
 expect(a.amounts).toMatchObject({basis:"supplier_only",usedUnits:4,otherUnits:11,possibleGrossPaise:22000,uncoveredPaise:15874});
});
test("complete additional lot costs counted once; per-unit fee applies only to conditional units",()=>{
 expect(run(e,c,{complete:true,extraLotPaise:1000,paidUnitFeePaise:200}).amounts).toMatchObject({basis:"stated_direct_costs",comparisonPaise:38874,possibleGrossPaise:22000,uncoveredPaise:17674});
 expect(run(e,c,{complete:true,extraLotPaise:1000,paidUnitFeePaise:null}).amounts?.basis).toBe("supplier_only");
});
test("potential sales never exceed the supplier lot or the one buyer's requested amount",()=>{
 expect(run({...e,requestedUnits:100}).amounts).toMatchObject({usedUnits:15,otherUnits:0,possibleGrossPaise:82500});
 expect(run({...e,requestedUnits:100}).next).toBe("checkCosts");
 expect(run({...e,requestedUnits:100},c,{complete:true,extraLotPaise:0,paidUnitFeePaise:0}).next).toBe("tryNoSpend");
});
test("zero quantity and declined are distinct from missing quantity and missing price",()=>{
 expect(run({...e,requestedUnits:0}).next).toBe("reviseOffer");
 expect(run({...e,response:"declined",unitPricePaise:null,requestedUnits:null})).toMatchObject({next:"reviseOffer",amounts:null});
 for(const changes of [{unitPricePaise:null},{requestedUnits:null}])expect(run({...e,...changes})).toMatchObject({next:"askPriceOrUnits",amounts:null});
});
test("unknown and held do not invent market evidence; one unanswered is not a rejection",()=>{
 expect(run(null)).toMatchObject({next:"findBuyer",amounts:null});
 expect(run({...e,response:"no_reply",observedOn:null,unitPricePaise:null,requestedUnits:null})).toMatchObject({next:"retryBuyer",amounts:null});
});
test("revocation, dates or another selected option cannot authorize reusing prior observation",()=>{
 for(const other of [{choice:{...q}},{observedOn:"2032-03-01"},{appliesOn:"2032-03-02"}])expect(run({...e,...other})).toMatchObject({next:"findBuyer",amounts:null});
});
test("conditional buyer interest is not cash against a due payment",()=>{
 expect(run(e,{reason:"short",duePaise:37874,gapPaise:1000})).toMatchObject({next:"resizeOrWait",amounts:{possibleGrossPaise:22000}});
 for(const reason of ["later_cash","unreserved","unknown_cash"] as const)expect(run(e,{reason,duePaise:37874,gapPaise:null}).next).toBe("documentCash");
 expect(run(e,{reason:"unknown_due",duePaise:null,gapPaise:null}).next).toBe("askDue");
});
test("a negative contribution increases uncovered cost, no profit assertion",()=>{
 expect(run(e,c,{complete:true,extraLotPaise:0,paidUnitFeePaise:5600}).amounts?.uncoveredPaise).toBe(38274);
});
