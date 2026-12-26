import test from "node:test";
import assert from "node:assert/strict";
import { checkCurrentObservation } from "./current-read.ts";
import { buildFounderCase } from "../../frontend/src/features/founder_local_journey/case-packet.ts";

const missing={kind:"missingEvidence",reason:"noVerifiedSellingObservation",noPrice:true};
const matching={kind:"historicalScopeMatchOnly",noPrice:true};
const sample=()=>({
  intent:"reviewHistoricalSellingEvidence",viewEpoch:4,request:{
    caseStamp:{version:"founder-local-case-v1",caseRevision:3,caseRef:"fx-observation-case"},
    requestRevision:6,releasePin:{ref:"fx-market-release",revision:2},observationPin:{ref:"fx-market-row",revision:1},
    scope:{role:"sell",marketCode:"fx-wholesale-market",sellingSiteCode:"fx-fictional-stall",channelCode:"fx-wholesale",
      commodityCode:"fx-seed-pod",gradeCode:"fx-grade",tradeDay:"2031-04-01",statistic:"modal",
      denominator:{quantity:1,unitCode:"fx-lot"},appliesTo:{quantity:20,unitCode:"fx-lot"}}
  }});
function snapshot(selection) {
  const r=structuredClone(selection.request);
  return {asOf:"2031-04-12",currentCase:r.caseStamp,activeRequest:r,
    release:{state:"published",pin:r.releasePin,stewardReviewRef:"fx-steward",publishedOn:"2031-04-10",reviewedOn:"2031-04-11",reviewBy:"2031-04-20"},
    selection:{state:"present",record:{kind:"historicalMarketObservation",pin:r.observationPin,releasePin:r.releasePin,
      publisherRef:"fx-publisher",documentRef:"fx-document",scope:r.scope,
      publishedOn:"2031-04-02",reviewedOn:"2031-04-03",reviewBy:"2031-04-20"}}};
}
function wait() {
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}
function scenario(status="ready") {
  const choice=sample(), pending=wait(), counts={atomic:0,refresh:0,reader:0};
  let source=snapshot(choice), onRead=()=>{};
  const reader=(...args)=>{assert.equal(args.length,0);counts.reader++;onRead();return source;};
  let slot={selection:choice,viewEpoch:choice.viewEpoch,evidenceEpoch:3,state:status,reader:status==="loading"?null:reader};
  const port={
    readAtomic:(...args)=>{assert.equal(args.length,0);counts.atomic++;return slot;},
    refresh:(...args)=>{assert.equal(args.length,0);counts.refresh++;return pending.promise;}
  };
  return {choice,port,pending,counts,reader,start:()=>checkCurrentObservation(choice,port),
    slot:()=>slot,update:next=>{slot=next;},reading:fn=>{onRead=fn;},source:next=>{source=next;}};
}

test("default, invalid opt-in and already unavailable make no refresh or evidence-reader call",async()=>{
  assert.deepEqual(await checkCurrentObservation({get request(){assert.fail("no port must inspect nothing");}}),missing);
  const h=scenario();
  for(const c of [{...h.choice,intent:"automatic"},{...h.choice,request:{...h.choice.request,cash:0}},
    {...h.choice,viewEpoch:0},null]) {
    assert.deepEqual(await checkCurrentObservation(c,h.port),missing);
  }
  assert.deepEqual(h.counts,{atomic:0,refresh:0,reader:0});
  for(const state of ["missing","withdrawn","conflict"]) {
    const unavailable=scenario(state);
    assert.deepEqual(await unavailable.start(),missing);
    assert.deepEqual(unavailable.counts,{atomic:1,refresh:0,reader:0});
  }
});

test("uses a fresh ready slot, not the awaited payload; a mock match never carries prices or reference data",async()=>{
  const h=scenario("loading"), result=h.start();
  assert.deepEqual(h.counts,{atomic:1,refresh:1,reader:0});
  h.update({...h.slot(),state:"ready",reader:h.reader});
  h.pending.resolve({status:"a different payload",get price(){assert.fail("untrusted refresh payload was inspected");}});
  const actual=await result;
  assert.deepEqual(actual,matching);
  assert.equal(Object.isFrozen(actual),true);
  assert.deepEqual(h.counts,{atomic:3,refresh:1,reader:1});
  assert.doesNotMatch(JSON.stringify(actual),/market|caseRef|publisher|document|quantity|amount|cash/u);
});

test("same-value undo, revision changes, lock and owner-view changes during await cannot reuse the prior reader",async()=>{
  const changes=[
    h=>h.update({...h.slot(),selection:structuredClone(h.choice)}),
    h=>{h.choice.request.caseStamp.caseRevision++;},
    h=>{h.choice.request.requestRevision++;},
    h=>{h.choice.request.caseStamp.caseRef="fx-different-case";},
    h=>{h.choice.request.scope.appliesTo.quantity=21;},
    h=>h.update(null),
    h=>h.update({...h.slot(),viewEpoch:h.choice.viewEpoch+1})
  ];
  for(const change of changes) {
    const h=scenario(), result=h.start();
    change(h);h.pending.resolve(snapshot(h.choice));
    assert.deepEqual(await result,missing);
    assert.deepEqual(h.counts,{atomic:2,refresh:1,reader:0});
  }
});

test("explicit withdrawal or evidence rollover during await retires the check",async()=>{
  for(const patched of [{state:"withdrawn"},{evidenceEpoch:4},{state:"missing"},{state:"loading"}]) {
    const h=scenario(), result=h.start();
    h.update({...h.slot(),...patched});
    h.pending.resolve(snapshot(h.choice));
    assert.deepEqual(await result,missing);
    assert.deepEqual(h.counts,{atomic:2,refresh:1,reader:0});
  }
});

test("even if a matching synchronous read itself triggers withdrawal, no match is projected",async()=>{
  for(const change of [h=>h.update({...h.slot(),state:"withdrawn"}),h=>h.update(null),
    h=>h.update({...h.slot(),reader:()=>snapshot(h.choice)})]) {
    const h=scenario(), result=h.start();
    h.reading(()=>change(h));h.pending.resolve();
    assert.deepEqual(await result,missing);
    assert.deepEqual(h.counts,{atomic:3,refresh:1,reader:1});
  }
});

test("withdrawn, stale, mismatched or expired handoff snapshots give the same no-price result",async()=>{
  for(const events of [
    s=>{s.selection={state:"withdrawn"};},
    s=>{s.release.state="withdrawn";},
    s=>{s.activeRequest.requestRevision++;},
    s=>{s.currentCase={...s.currentCase,caseRef:"fx-different-case"};},
    s=>{s.selection.record.scope={...s.selection.record.scope,marketCode:"fx-other-market"};},
    s=>{s.asOf="2031-04-21";},
  ]) {
    const h=scenario(), result=h.start(), current=snapshot(h.choice);
    events(current);h.source(current);h.pending.resolve();
    assert.deepEqual(await result,missing);
    assert.deepEqual(h.counts,{atomic:2,refresh:1,reader:1});
  }
  const h=scenario(), result=h.start();
  h.pending.reject(new Error("opaque synthetic failure"));
  assert.deepEqual(await result,missing);
  assert.deepEqual(h.counts,{atomic:1,refresh:1,reader:0});
});

test("absence, mock match and withdrawal leave the accepted no-spend case unchanged",async()=>{
  const built=buildFounderCase({caseRevision:3,intent:"critique",offer:"Repair a sample basket",unit:"basket",
    places:{work:{state:"unknown"},sell:{state:"founderStated",label:"Fable trial area"},source:{state:"unknown"},deliver:{state:"notApplicable"}},
    asOf:"",quantity:1,cashChoice:"noSpend",costTerms:"partial"});
  assert.equal(built.ok,true);
  const before=JSON.stringify(built.packet),h=scenario(), result=h.start();
  assert.deepEqual(await checkCurrentObservation(h.choice),missing);
  h.pending.resolve();
  assert.deepEqual(await result,matching);
  h.update({...h.slot(),state:"withdrawn"});
  assert.deepEqual(await h.start(),missing);
  assert.equal(JSON.stringify(built.packet),before);
  assert.deepEqual(built.packet.terms,{state:"noSpendRehearsal"});
  assert.equal(built.packet.evidence,"noneAdmitted");
});
