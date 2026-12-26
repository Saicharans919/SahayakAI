import test from "node:test";
import assert from "node:assert/strict";
import {catalogFingerprint,inspectReleaseCandidate,runCLI} from "./release-preview.mjs";

const fakeScope={market:"fx-petal-market",sellingSite:"fx-petal-stand",channel:"fx-wholesale",
  commodity:"fx-seed-pod",form:"fx-dried",variety:"fx-moon",grade:"fx-standard"};
const authority={ref:"fx-clearing",publisher:"fx-bulletin",reviewer:"fx-source-reviewer",scope:fakeScope,
  reuseRef:"fx-reuse-note",validFrom:"2031-01-01",validThrough:"2031-12-31"};
const catalog={version:"public-observation-fixture-authority-v1",synthetic:true,
  pin:{ref:"fx-fixture-catalog",revision:1},releaseReviewer:"fx-release-reviewer",authorities:[authority]};
const marketScope=()=>({role:"sell",kind:"historicalWholesaleObservation",currency:"INR",...fakeScope,
  tradeDay:"2031-02-03",statistic:"modal",denominator:{quantity:1,unit:"fx-standard-lot"},
  appliesTo:{quantity:20,unit:"fx-standard-lot"}});
const pinOf=(ref,revision)=>({ref,revision});
const stage=(revision)=>pinOf("fx-observation-release",revision);
function record(ref="fx-record-petal",revision=1,scope=marketScope()) {
  return {state:"reviewedCandidate",pin:pinOf(ref,revision),supersedes:revision===1?null:pinOf(ref,revision-1),
    scope,source:{publisher:authority.publisher,document:"fx-original-note",authority:authority.ref,
      locator:"https://fx-bulletin.invalid/records/fx-original-note#"+ref,publishedOn:"2031-02-04"},
    reuse:{state:"documentedFixtureUse",ref:authority.reuseRef,locator:"https://fx-bulletin.invalid/rights/fx-reuse-note",
      checkedOn:"2031-02-04",validThrough:"2031-12-15"},
    review:{ref:"fx-review-"+ref+"-"+revision,reviewer:authority.reviewer,reviewedOn:"2031-02-05",reviewBy:"2031-12-15"}};
}
const reviewed=(r,day,changes={})=>({...r,review:{...r.review,reviewedOn:day,...changes}});
const tombstone=(r,recordedOn="2031-03-10",effectiveOn=recordedOn)=>({state:"withdrawal",pin:pinOf(r.pin.ref,r.pin.revision+1),
  supersedes:r.pin,withdrawal:{ref:"fx-withdraw-"+r.pin.ref,reviewer:catalog.releaseReviewer,recordedOn,effectiveOn,reason:"originalWithdrawn"}});
function release(records,{revision=1,parent=null,publishedOn="2031-02-06",reviewedOn=publishedOn,reviewBy="2031-12-30",catalogue=catalog}={}) {
  return {version:"public-observation-fixture-release-v1",synthetic:true,state:"reviewedFixtureCandidate",pin:stage(revision),parent,
    catalog:catalogFingerprint(catalogue),publishedOn,review:{ref:"fx-release-review-"+revision,reviewer:catalogue.releaseReviewer,reviewedOn,reviewBy},
    records};
}
const request=(candidate,patch={})=>({version:"public-observation-fixture-preview-v1",synthetic:true,asOf:"2031-02-10",
  catalog,previous:null,expectedPrevious:null,candidate,...patch});
const original=record(), first=release([original]);
const firstStamp=inspectReleaseCandidate(request(first)).fixtureStamp;
const nextFor=(rows,patch={})=>release(rows,{revision:2,parent:firstStamp,publishedOn:"2031-03-12",...patch});
const transition=(candidate,patch={})=>inspectReleaseCandidate(request(candidate,{
  asOf:"2031-03-15",previous:first,expectedPrevious:firstStamp,...patch}));
const reason=(result,val)=>{assert.deepEqual(result,{status:"withheld",reason:val,requiresRealStewardAndSource:true});};

test("only synthetic metadata counts are returned, not a source, price, permission or operational reader",()=>{
  const input=request(first), before=JSON.stringify(input);
  const r=inspectReleaseCandidate(input);
  assert.equal(r.status,"syntheticMetadataOnly");
  assert.deepEqual(r.counts,{retainedEntries:1,families:1,currentMetadata:1,expiredMetadata:0,nonHistoricalMetadata:0,withdrawnFamilies:0});
  assert.equal(r.requiresRealStewardAndSource,true);
  assert.deepEqual(r.fixtureStamp.pin,first.pin);
  assert.match(r.fixtureStamp.fingerprint,/^[a-f0-9]{64}$/u);
  assert.doesNotMatch(JSON.stringify(r),/publisher|locator|reviewer|seed-pod|standard-lot|price|approved|reader|fx-record/u);
  assert.equal(JSON.stringify(input),before);
  assert.throws(()=>{r.fixtureStamp.pin.revision=99;},TypeError);
  reason(inspectReleaseCandidate({...input,synthetic:false}),"invalidFixture");
  reason(inspectReleaseCandidate({...input,rawFounderText:"not passed"}),"invalidFixture");
});

test("publisher, exact scoped authority, original locator, reuse and reviewer must be represented",()=>{
  const forged={...original,source:{...original.source,authority:"fx-no-authority"}};
  reason(inspectReleaseCandidate(request(release([forged]))),"unknownOrMismatchedAuthority");
  const differentGrade={...original,scope:{...marketScope(),grade:"fx-another-grade"}};
  reason(inspectReleaseCandidate(request(release([differentGrade]))),"unknownOrMismatchedAuthority");
  const wrongReviewer={...original,review:{...original.review,reviewer:catalog.releaseReviewer}};
  reason(inspectReleaseCandidate(request(release([wrongReviewer]))),"unknownOrMismatchedAuthority");
  const wrongLocator={...original,source:{...original.source,locator:"https://different.invalid/records/no"}};
  reason(inspectReleaseCandidate(request(release([wrongLocator]))),"invalidSourceLocator");
  const noRights={...original,reuse:{...original.reuse,state:"unknown"}};
  reason(inspectReleaseCandidate(request(release([noRights]))),"invalidReuse");
  const genericRight={...original,reuse:{...original.reuse,locator:"https://fx-bulletin.invalid/rights"}};
  reason(inspectReleaseCandidate(request(release([genericRight]))),"invalidReuse");
  const wrongReleaseReviewer={...first,review:{...first.review,reviewer:authority.reviewer}};
  reason(inspectReleaseCandidate(request(wrongReleaseReviewer)),"invalidRelease");
});

test("complete canonical fields, exact scope, no unit conversion and bounded quantities are required",()=>{
  for(const patch of [{role:"buy"},{kind:"deliveredQuote"},{currency:"USD"},{form:"unknown"},{variety:"fx-unknown"},
    {denominator:{quantity:0,unit:"fx-standard-lot"}},
    {appliesTo:{quantity:501,unit:"fx-standard-lot"}},
    {appliesTo:{quantity:20,unit:"fx-smaller-pack"}},{tradeDay:"2031-02-29"},{market:"real-looking-market"}]) {
    reason(inspectReleaseCandidate(request(release([{...original,scope:{...marketScope(),...patch}}]))),"invalidObservation");
  }
  const missing=marketScope();delete missing.grade;
  reason(inspectReleaseCandidate(request(release([{...original,scope:missing}]))),"invalidObservation");
  reason(inspectReleaseCandidate(request(release([{...original,referencePaise:10000}]))),"invalidObservation");
});

test("trade day, publication, source review, reuse and release freshness stay separate",()=>{
  const lateTrade={...original,scope:{...marketScope(),tradeDay:"2031-02-05"}};
  reason(inspectReleaseCandidate(request(release([lateTrade]))),"invalidObservationDates");
  const lateReviewed=reviewed(original,"2031-02-09");
  reason(inspectReleaseCandidate(request(release([lateReviewed]))),"invalidObservationDates");
  const invalidRights={...original,reuse:{...original.reuse,validThrough:"2031-02-04"}};
  reason(inspectReleaseCandidate(request(release([invalidRights]))),"invalidReuse");
  reason(inspectReleaseCandidate(request(first,{asOf:"2031-02-05"})),"releaseReviewNotCurrent");
  reason(inspectReleaseCandidate(request(first,{asOf:"2031-12-31"})),"releaseReviewNotCurrent");
  const lastRightsDay=inspectReleaseCandidate(request(first,{asOf:"2031-12-15"}));
  assert.equal(lastRightsDay.counts.currentMetadata,1);
  const afterRights=inspectReleaseCandidate(request(first,{asOf:"2031-12-16"}));
  assert.equal(afterRights.counts.currentMetadata,0);
  assert.equal(afterRights.counts.expiredMetadata,1);
  const sameDay={...original,scope:{...marketScope(),tradeDay:"2031-02-04"},
    review:{...original.review,reviewedOn:"2031-02-04"}};
  const notHistorical=inspectReleaseCandidate(request(release([sameDay],{publishedOn:"2031-02-04"}),{asOf:"2031-02-04"}));
  assert.equal(notHistorical.counts.currentMetadata,0);
  assert.equal(notHistorical.counts.nonHistoricalMetadata,1);
  assert.equal(notHistorical.counts.expiredMetadata,0);
});

test("same logical scope duplicated under new ref or identical revision is withheld; separately timed scope remains distinct",()=>{
  reason(inspectReleaseCandidate(request(release([original,structuredClone(original)]))),"duplicateRecordRevision");
  const copy=record("fx-record-alias");
  reason(inspectReleaseCandidate(request(release([original,copy]))),"duplicateOrRetiredObservationScope");
  const otherDate=record("fx-record-earlier",1,{...marketScope(),tradeDay:"2031-02-02"});
  const r=inspectReleaseCandidate(request(release([original,otherDate])));
  assert.equal(r.status,"syntheticMetadataOnly");
  assert.equal(r.counts.currentMetadata,2);
});

test("releases require an exact predecessor stamp and its full immutable rows",()=>{
  const newDate=reviewed(record("fx-record-early",1,{...marketScope(),tradeDay:"2031-02-02"}),"2031-03-10");
  const candidate=nextFor([original,newDate]);
  assert.equal(transition(candidate).counts.currentMetadata,2);
  reason(transition(candidate,{previous:null}),"missingPinnedPredecessor");
  reason(transition(candidate,{expectedPrevious:null}),"missingPinnedPredecessor");
  reason(transition(candidate,{expectedPrevious:{...firstStamp,fingerprint:"f".repeat(64)}}),"predecessorStampMismatch");
  const fakePrevious={...first,review:{...first.review,reviewBy:"2031-12-29"}};
  reason(transition(candidate,{previous:fakePrevious}),"predecessorStampMismatch");
  reason(transition(nextFor([newDate])),"immutableHistoryChanged");
  const changed={...original,reuse:{...original.reuse,validThrough:"2031-12-14"}};
  reason(transition(nextFor([changed,newDate])),"immutableHistoryChanged");
  const skipped={...candidate,pin:stage(3)};
  reason(transition(skipped),"invalidReleaseParent");
  const noFreshReview={...candidate,review:{...candidate.review,ref:first.review.ref}};
  reason(transition(noFreshReview),"releaseChronology");
});

test("later expired correction suppresses its predecessor without borrowing old dates",()=>{
  const correction=reviewed(record(original.pin.ref,2),"2031-03-10",{reviewBy:"2031-03-16"});
  assert.equal(transition(nextFor([original,correction])).counts.currentMetadata,1);
  const after=transition(nextFor([original,correction]),{asOf:"2031-03-17"});
  assert.deepEqual(after.counts,{retainedEntries:2,families:1,currentMetadata:0,expiredMetadata:1,nonHistoricalMetadata:0,withdrawnFamilies:0});
  const jumped=reviewed(record(original.pin.ref,3),"2031-03-10");
  reason(transition(nextFor([original,jumped])),"brokenObservationLineage");
  const adjusted={...correction,scope:{...correction.scope,statistic:"maximum"}};
  reason(transition(nextFor([original,adjusted])),"observationScopeOrOriginChanged");
  const ancient=record("fx-record-earlier-added",1,{...marketScope(),tradeDay:"2031-02-02"});
  reason(transition(nextFor([original,ancient])),"backdatedLifecycleEntry");
});

test("withdrawal survives removal, rename, new revision and expired old evidence; other trade day is not poisoned",()=>{
  const dead=tombstone(original);
  const second=nextFor([original,dead]);
  const withdrawn=transition(second);
  assert.deepEqual(withdrawn.counts,{retainedEntries:2,families:1,currentMetadata:0,expiredMetadata:0,nonHistoricalMetadata:0,withdrawnFamilies:1});
  const parent=withdrawn.fixtureStamp;
  const then={revision:3,parent,publishedOn:"2031-03-20"};
  const replay=(r)=>inspectReleaseCandidate(request(r,{asOf:"2031-03-21",previous:second,expectedPrevious:parent}));
  reason(replay(release([original],then)),"immutableHistoryChanged");
  const revived=reviewed(record(original.pin.ref,3),"2031-03-18");
  reason(replay(release([original,dead,revived],then)),"withdrawalCannotRevive");
  const alias=reviewed(record("fx-renamed-petal",1),"2031-03-18");
  reason(replay(release([original,dead,alias],then)),"duplicateOrRetiredObservationScope");
  const alteredLot=reviewed(record("fx-renamed-with-lot",1,{
    ...marketScope(),appliesTo:{quantity:21,unit:"fx-standard-lot"}}),"2031-03-18");
  reason(replay(release([original,dead,alteredLot],then)),"duplicateOrRetiredObservationScope");
  const later=reviewed(record("fx-separate-trade",1,{...marketScope(),tradeDay:"2031-02-02"}),"2031-03-18");
  assert.deepEqual(replay(release([original,dead,later],then)).counts,{
    retainedEntries:3,families:2,currentMetadata:1,expiredMetadata:0,nonHistoricalMetadata:0,withdrawnFamilies:1});
  reason(transition(nextFor([original,tombstone(original,"2031-03-10","2031-04-01")])),"invalidWithdrawal");
  reason(inspectReleaseCandidate(request(release([original,{...dead,withdrawal:{...dead.withdrawal,
    recordedOn:"2031-02-05",effectiveOn:"2031-02-05"}}]))),"bootstrapCannotImportHistory");
});

test("catalog identity cannot silently change under same reference/revision; alternative source cannot reopen retired scope",()=>{
  const changed={...catalog,authorities:[{...authority,validThrough:"2031-12-20"}]};
  reason(inspectReleaseCandidate(request(first,{catalog:changed})),"invalidRelease");
  const copiedAuthority={...catalog,authorities:[authority,{...authority,ref:"fx-copied-authority"}]};
  reason(inspectReleaseCandidate(request(first,{catalog:copiedAuthority})),"duplicateAuthorityScope");
  const replacement=release([original],{catalogue:changed});
  assert.notEqual(replacement.catalog.fingerprint,first.catalog.fingerprint);
  const twin={...catalog,authorities:[authority,{...authority,ref:"fx-second-authority",publisher:"fx-second-bulletin"}]};
  const old=release([original],{catalogue:twin});
  const oldStamp=inspectReleaseCandidate(request(old,{catalog:twin})).fixtureStamp;
  const secondPublisher=reviewed(record("fx-duplicate-second-source"),"2031-03-10");
  secondPublisher.source={...secondPublisher.source,publisher:"fx-second-bulletin",authority:"fx-second-authority",
    locator:"https://fx-second-bulletin.invalid/records/fx-original-note#fx-duplicate-second-source"};
  secondPublisher.reuse={...secondPublisher.reuse,locator:"https://fx-second-bulletin.invalid/rights/fx-reuse-note"};
  const next=release([original,tombstone(original),secondPublisher],{
    catalogue:twin,revision:2,parent:oldStamp,publishedOn:"2031-03-12"});
  reason(inspectReleaseCandidate(request(next,{asOf:"2031-03-15",catalog:twin,previous:old,expectedPrevious:oldStamp})),
    "duplicateOrRetiredObservationScope");
});

test("renamed subject cannot escape a withdrawal by changing denominator, applicability or units",()=>{
  const measureA={quantity:2,unit:"fx-standard-lot"};
  const start=record("fx-two",1,{...marketScope(),denominator:measureA});
  const origin=release([start]), originStamp=inspectReleaseCandidate(request(origin)).fixtureStamp;
  const swapQty={...start.scope,denominator:{quantity:3,unit:measureA.unit}};
  const swapUnit={...start.scope,denominator:{quantity:2,unit:"fx-other-lot"},
    appliesTo:{quantity:20,unit:"fx-other-lot"}};
  const attempt2=(rows)=>inspectReleaseCandidate(request(release(rows,{revision:2,parent:originStamp,publishedOn:"2031-03-12"}),{
    asOf:"2031-03-15",previous:origin,expectedPrevious:originStamp}));
  reason(attempt2([start,reviewed(record(start.pin.ref,2,swapQty),"2031-03-11")]),"observationScopeOrOriginChanged");
  reason(attempt2([start,reviewed(record(start.pin.ref,2,swapUnit),"2031-03-11")]),"observationScopeOrOriginChanged");
  reason(attempt2([start,reviewed(record("fx-second-measure",1,swapQty),"2031-03-11")]),"duplicateOrRetiredObservationScope");
  const dead=tombstone(start);
  const closed=release([start,dead],{revision:2,parent:originStamp,publishedOn:"2031-03-12"});
  const closedResult=inspectReleaseCandidate(request(closed,{asOf:"2031-03-15",previous:origin,expectedPrevious:originStamp}));
  assert.equal(closedResult.counts.withdrawnFamilies,1);
  const prior=closedResult.fixtureStamp;
  for(const alternate of [swapQty,swapUnit,{...swapUnit,denominator:{quantity:3,unit:"fx-other-lot"}}]) {
    const renamed=reviewed(record("fx-id-change",1,alternate),"2031-03-18");
    const newer=release([start,dead,renamed],{revision:3,parent:prior,publishedOn:"2031-03-20"});
    reason(inspectReleaseCandidate(request(newer,{asOf:"2031-03-21",previous:closed,expectedPrevious:prior})),
      "duplicateOrRetiredObservationScope");
  }
});

test("a separate trade day or an exact different market and site are independent of a withdrawn subject",()=>{
  const differentPlace={...fakeScope,market:"fx-another-market",sellingSite:"fx-another-stand"};
  const placeAuthority={...authority,ref:"fx-another-scope-authority",scope:differentPlace};
  const catalogue={...catalog,authorities:[authority,placeAuthority]};
  const firstPlace=release([original],{catalogue});
  const firstPlaceStamp=inspectReleaseCandidate(request(firstPlace,{catalog:catalogue})).fixtureStamp;
  const dead=tombstone(original), retired=release([original,dead],{
    catalogue,revision:2,parent:firstPlaceStamp,publishedOn:"2031-03-12"});
  const prior=inspectReleaseCandidate(request(retired,{catalog:catalogue,asOf:"2031-03-15",
    previous:firstPlace,expectedPrevious:firstPlaceStamp})).fixtureStamp;
  const earlier=reviewed(record("fx-earlier-event",1,{...marketScope(),tradeDay:"2031-02-02",
    denominator:{quantity:3,unit:"fx-standard-lot"}}),"2031-03-18");
  const otherPlace=reviewed(record("fx-another-event",1,{...marketScope(),...differentPlace,
    denominator:{quantity:3,unit:"fx-other-lot"},appliesTo:{quantity:20,unit:"fx-other-lot"}}),"2031-03-18");
  otherPlace.source={...otherPlace.source,authority:placeAuthority.ref};
  const candidate=release([original,dead,earlier,otherPlace],{catalogue,revision:3,parent:prior,publishedOn:"2031-03-20"});
  const r=inspectReleaseCandidate(request(candidate,{catalog:catalogue,asOf:"2031-03-21",previous:retired,expectedPrevious:prior}));
  assert.equal(r.status,"syntheticMetadataOnly");
  assert.equal(r.counts.currentMetadata,2);
  assert.equal(r.counts.withdrawnFamilies,1);
});

test("private CLI reads one explicit synthetic input, returns fixed diagnostics and has no apply mode",()=>{
  const names=[];
  const read=name=>{names.push(name);return Buffer.from(JSON.stringify(request(first)));};
  const report=runCLI(["inspect","synthetic.json"],read);
  assert.deepEqual(names,["synthetic.json"]);
  assert.equal(report.code,0);
  assert.equal(JSON.parse(report.output).status,"syntheticMetadataOnly");
  assert.equal(runCLI(["apply","synthetic.json"],()=>assert.fail()).code,2);
  const bad=runCLI(["inspect","unused"],()=>Buffer.from("{bad PRIVATE-MARKER"));
  assert.equal(bad.code,1);
  assert.doesNotMatch(bad.output,/PRIVATE-MARKER/u);
});
