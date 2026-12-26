import test from "node:test";
import assert from "node:assert/strict";
import { checkReviewedPurchase, confirmPurchase } from "./reviewed-cost-line.ts";
import { firstCycleComparisonMetrics, firstCycleMatches, firstCycleScenarioCost, manualRow,
  replaceNamedCycleCost, reviewFirstCycle, reviewFirstCycleDecision } from "./first-cycle-estimate.ts";

const basis = {
  reviewIdentity: {}, intent: "critique", caseRevision: 13, displayRevision: 2,
  asOf: "2031-05-04", plannedQuantity: 2, capacity: 3, resourceHold: false,
  cash: { reportedPaise: 99999, assumedTotalPaise: 99999, noSpend: false },
};
const purchase = { item: "Fictional cloth", spec: "Grade H", unit: "carton", quantity: "2", delivery: "Example supply area" };
const na = { kind: "notApplicable" };
const fee = { kind: "laterCommitment", role: "paidHelp", label: "Finishing help", amount: "35", confirmed: true };
const paid = (unitPrice = "50") => ({ unitPrice, paidUnits: "2" });
const draft = (cap = "100", availableCash = "80") => ({
  rows: { namedPurchase: na, otherInputs: na, paidWork: fee, buyerSide: na,
    otherUpfront: { kind: "wholeCycle", amount: "80", charge: { role: "utilities" } } },
  cap, availableCash, complete: true,
});
const replace = (d, field, row) => ({ ...d, rows: { ...d.rows, [field]: row } });
const review = (d, scoped = basis) => reviewFirstCycle(scoped, d, purchase, "en", null);
const outcome = (d, salesDraft) => reviewFirstCycleDecision(basis, 8, d, purchase, "en", null, undefined, null, salesDraft);

test("one same-lot later fee is not part of current upfront cash but is independently compared with the cap", () => {
  const x = outcome(draft());
  assert.equal(x.result.status, "complete");
  assert.deepEqual([x.result.totalPaise, x.result.upfrontPaise, x.result.laterPaise, x.result.allCommittedPaise], [8000,8000,3500,11500]);
  assert.deepEqual([x.result.cap, x.result.cash, x.result.capOveragePaise, x.result.cashGapPaise], ["above","within",1500,0]);
  assert.equal(x.authority.grade, "overCap");
  assert.equal(x.result.lines.find(line => line.field === "paidWork").label, "Finishing help");
  assert.equal(x.result.lines.find(line => line.field === "paidWork").when, "afterFirstPayment");
  assert.equal(firstCycleScenarioCost(x.authority), null);
  assert.equal(firstCycleComparisonMetrics(x.authority), null);
  assert.equal(firstCycleMatches(x.authority,basis,8), true);
  assert.equal(firstCycleMatches(x.authority,{...basis,displayRevision:3},8), false);
  assert.equal(firstCycleMatches(x.authority,basis,9), false);
});

test("projected ₹100 is ₹15 short on all commitments and even ₹120 does not fund or authorize later payment", () => {
  const x = outcome(draft("130"),paid());
  assert.equal(x.result.next,"laterCashNeeded");
  assert.deepEqual([x.result.cap,x.result.cash],["within","within"]);
  assert.equal(x.sales.allPaidGapPaise,1500);
  assert.equal(x.authority.grade,"fullCannotCover");
  const y = outcome(draft("130"),paid("60"));
  assert.equal(y.sales.grade,"coversProjected");
  assert.equal(y.sales.surplusOverUpfrontPaise,500); // Existing field stores surplus over its supplied reviewed cost.
  assert.equal(y.authority.grade,"laterCashNeeded");
  assert.equal(firstCycleScenarioCost(y.authority),null);
  assert.equal(firstCycleComparisonMetrics(y.authority),null);
  const unknown = outcome(draft("130",""),paid("60"));
  assert.equal(unknown.result.cash,"unknown");
  assert.equal(unknown.result.cashGapPaise,null);
  assert.equal(unknown.authority.grade,"needLimits");
});

test("legacy deferral, incomplete later fee, mixed extra basis, or a different row never produces a usable total", () => {
  for (const [row, issue] of [
    [{kind:"deferred"},"deferredRow"],
    [{...fee, confirmed:false},"laterScope"],
    [{...fee, role:"supplierFreight"},"laterScope"],
    [{...fee, label:""},"laterScope"],
    [{...fee, label:"private@invalid.test"},"laterScope"],
    [{...fee, amount:""},"laterAmount"],
    [{...fee, amount:"0"},"laterAmount"],
    [{...fee, cashAfterPayment:"35"},"wrongBasis"],
  ]) {
    const result = review(replace(draft(),"paidWork",row));
    assert.deepEqual(result,{status:"incomplete",issue,row:"paidWork"});
    assert.equal(Object.hasOwn(result,"allCommittedPaise"),false);
  }
  assert.deepEqual(review(replace(draft(),"buyerSide",fee)),{status:"incomplete",issue:"wrongBasis",row:"buyerSide"});
  assert.deepEqual(manualRow("buyerSide","laterCommitment"),{kind:"unknown"});
  assert.equal(review(draft(),{...basis,asOf:null}).issue,"scope");
});

test("structured disjoint roles couple later work to a current complete estimate without re-counting a quote", () => {
  for (const other of [
    {kind:"wholeCycle",amount:"80"},
    {kind:"wholeCycle",amount:"35",charge:{role:"paidHelp"}},
    {kind:"wholeCycle",amount:"35",charge:{role:"utilities",also:"paidHelp"}},
  ]) assert.equal(review(replace(draft(),"otherUpfront",other)).issue,"chargeScope");
  const request = confirmPurchase(basis,purchase,"en");
  const number = text => ({text,locale:"en"});
  const reader = req => ({state:"reviewed",permission:"approvedForReuse",role:"purchaseDelivery",request:req,
    sourceRef:"synthetic-source",releaseRef:"synthetic-release",recordRevision:1,asOf:basis.asOf,
    reviewedOn:"2031-05-03",reviewBy:"2031-05-10",quoteScope:req.scope,
    terms:{issued:"2031-05-01",validThrough:"2031-05-10",price:number("75"),basis:"wholeLot",
      tax:{mode:"included",amount:number("")},freight:{mode:"additional",amount:number("5")}}});
  const accepted = {request,line:checkReviewedPurchase(request,reader)};
  const quoted = replaceNamedCycleCost(basis,accepted,reader);
  assert.ok(quoted);
  const d = replace(replace(draft("130"),"namedPurchase",quoted),"otherUpfront",na);
  const result = reviewFirstCycle(basis,d,purchase,"en",accepted,reader);
  assert.deepEqual([result.upfrontPaise,result.allCommittedPaise,result.cashGapPaise],[8000,11500,0]);
  assert.equal(result.lines[0].source,"oneReviewedQuote");
  const repeated = replace(d,"otherUpfront",{kind:"wholeCycle",amount:"5",charge:{role:"supplierFreight"}});
  assert.equal(reviewFirstCycle(basis,repeated,purchase,"en",accepted,reader).issue,"chargeScope");
  assert.equal(reviewFirstCycle({...basis,displayRevision:3},d,purchase,"en",accepted,reader).issue,"quoteChanged");
  assert.equal(reviewFirstCycle(basis,d,purchase,"en",accepted,() => null).issue,"quoteChanged");
});
