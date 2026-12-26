import test from "node:test";
import assert from "node:assert/strict";
import { createLocalDecisionBasis } from "./decision-basis.ts";
import { buildFounderCase } from "./case-packet.ts";
import { projectCustomerResult } from "./buyer-basis.ts";

function source(intent = "critique", extra = {}) {
  const unknown = {state:"unknown"};
  const c = buildFounderCase({ caseRevision: 5, intent, offer:"Private fixture 821", unit:"item", quantity:3,
    asOf:"2032-05-03", cashChoice:"estimate", costTerms:"noOther", sellingChannel:"direct",
    places:{work:unknown,sell:unknown,source:unknown,deliver:unknown} });
  assert.equal(c.ok,true);
  return {casePacket:c.packet,reviewIdentity:{},caseRevision:5,displayRevision:1,estimateRevision:3,customerRevision:2,
    handoverRevision:1,timingRevision:3,outcomeRevision:1,intent,capacityKnown:true,resourceHold:false,
    legacyBinding:"neither",legacyCost:"assumption",legacyFundsKnown:true,salesSelected:false,cycle:"notSelected",
    handover:"notSelected",customer:null,outcome:null,...extra};
}
const proposal = (context, check, evidence="noneAdmitted") =>
  ({context, proposal:{kind:"select_next_check", check, evidence}});
const current = (s, select) => {
  const api=createLocalDecisionBasis(x=>x,select);
  const r=api.resolve(s,api.issue(s));assert.equal(r.status,"current");return r.basis;
};

test("intent-specific no-spend checks require a current clear review, never a new evidence grade",()=>{
  for(const [intent,want] of [["critique","askBuyerAlternative"],["discover","compareNoSpendTasks"],["operate","rehearseBuyerHandover"]]){
    const b=current(source(intent));assert.deepEqual([b.condition,b.nextCheck,b.evidence],["buyerNeed",want,"noneAdmitted"]);
    let count=0;const chosen=current(source(intent),ctx=>{
      ++count;assert.deepEqual(Object.keys(ctx).sort(),["buyerCheckReviewed","condition","evidence","intent","phase"]);
      assert.ok(Object.isFrozen(ctx));assert.ok(!JSON.stringify(ctx).includes("821"));
      return proposal(ctx,want);
    });
    assert.equal(count,1);assert.equal(chosen.nextCheck,want);
  }
});

test("priority conditions and a reviewed buyer result cannot be promoted to a generic ready check",()=>{
  for(const [extra,want] of [[{handover:"short"},"firstHandoverShort"],[{resourceHold:true},"resource"],
    [{outcome:{identity:{}, status:"cancelled", needsDatedReview:true}},"freshPractice"],
    [{outcome:{identity:{}, status:"unsettled", needsDatedReview:true}},"nextSpendDay"],
    [{outcome:{identity:{}, status:"paidInPractice", needsDatedReview:false}},"payment"]]){
    const s=source("operate",extra);const b=current(s),bad=current(s,c=>proposal(c,"rehearseBuyerHandover"));
    assert.deepEqual([b.condition,b.nextCheck,bad.condition,bad.nextCheck],[want,"followCondition",want,"reviewCurrent"]);
  }
  const s=source("critique",{customer:projectCustomerResult("observedUnclear",true)});
  const b=current(s);assert.ok(b.customer);assert.equal(b.nextCheck,"followCondition");
});

test("malformed, uncertain, unsupported, wrong-intent and differently issued proposals cannot supply display data",()=>{
  let prior;current(source(),ctx=>{prior=ctx;return proposal(ctx,"askBuyerAlternative");});
  const field=Symbol("extra");
  for(const fn of [()=>undefined,()=>{throw Error("unavailable");},c=>proposal(c,"compareNoSpendTasks"),
    c=>proposal({...c},"askBuyerAlternative"),()=>proposal(prior,"askBuyerAlternative"),
    c=>proposal(c,"askBuyerAlternative","outsideVerified"),c=>({...proposal(c,"askBuyerAlternative"), authorization:true}),
    c=>({context:c,proposal:{...proposal(c,"askBuyerAlternative").proposal,references:["private market"]}}),
    c=>({context:c,proposal:{...proposal(c,"askBuyerAlternative").proposal,[field]:"extra"}}),
    c=>({context:c,proposal:{kind:"ask_one_paper_question",check:"reviewCurrent",evidence:"noneAdmitted"}}),
    c=>({context:c,proposal:{kind:"select_next_check",get check(){throw Error("accessor not read");},evidence:"noneAdmitted"}})]){
    const b=current(source(),fn);
    assert.deepEqual([b.nextCheck,b.condition,b.evidence],["reviewCurrent","buyerNeed","noneAdmitted"]);
    assert.ok(!JSON.stringify(b).includes("private market"));
  }
});

test("retired or forged packet skips adapter; a change during adapter dispatch also retires the entire readout",()=>{
  let owner=source(),calls=0;
  const local=createLocalDecisionBasis(()=>owner,c=>{calls++;owner={...owner,displayRevision:owner.displayRevision+1};return proposal(c,"askBuyerAlternative");});
  const p=local.issue(null);const held={status:"abstain",next:"reviewCurrent"};
  assert.deepEqual(local.resolve(null,{...p}),held);assert.equal(calls,0);
  assert.deepEqual(local.resolve(null,p),held);assert.equal(calls,1);
  assert.deepEqual(local.resolve(null,p),held);assert.equal(calls,1);
});
