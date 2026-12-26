import test from "node:test";
import assert from "node:assert/strict";
import { adjudicateProposal, fields } from "./adjudication.mjs";

const fixture=(name,raw,revision=1,uiLocale=null)=>({synthetic:true,id:"fx-"+name,revision,raw,uiLocale});
const stamp=f=>({id:f.id,revision:f.revision});
const current=f=>({...stamp(f),raw:f.raw,uiLocale:f.uiLocale});
const proposal=(f,suggestions)=>({version:"founder-context-proposals-v1",...stamp(f),suggestions});
const review=(f,expect)=>({version:"founder-context-synthetic-review-v2",synthetic:true,...stamp(f),
  snapshot:{raw:f.raw,uiLocale:f.uiLocale},expect});
const unknown=()=>({state:"unknown",alternatives:[]});
const known=(...alternatives)=>({state:"determinate",alternatives});
const range=(f,text,from=0)=>{const start=f.raw.indexOf(text,from); assert.ok(start>=0);return {start,end:start+text.length};};
const assertions=(f,spec,from)=>Object.entries(spec).map(([kind,[value,text]])=>({kind,value,span:range(f,text,from)}));
const suggestion=(f,field,label,text,clause,cue,spec={})=>{
  const local=range(f,clause);
  return {field,label,span:range(f,text,local.start),clause:local,cue:range(f,cue,local.start),assertions:assertions(f,spec,local.start)};
};
const finish=(f,suggestions,r)=>adjudicateProposal(f,current(f),proposal(f,suggestions),r);

const askRaw="How do I find my first customer?";
const acquisition=f=>suggestion(f,"decision","acquisition",askRaw,askRaw,"find",{
  actor:["founder","I"],polarity:["affirmative","find"],speech:["request","How"],actuality:["intent","How do I find"],
  ownership:["founderCase","my"]
});
const sellRaw="I sell at Paper Trial Hall";
const sell=f=>suggestion(f,"sell",null,"Paper Trial Hall",sellRaw,"sell",{
  actor:["founder","I"],polarity:["affirmative","sell"],speech:["statement",sellRaw],actuality:["current","sell"],
  ownership:["founderCase","I"]
});
const cancelRaw="My first customer canceled the order.";
const cancellation=f=>suggestion(f,"decision","reportedCancellation",cancelRaw,cancelRaw,"canceled",{
  actor:["firstCustomer","first customer"],polarity:["affirmative","canceled"],speech:["eventReport",cancelRaw],
  actuality:["occurred","canceled"],ownership:["founderCase","My"]
});

test("separate positive, field-local review yields a synthetic match, never an admitted answer",()=>{
  const f=fixture("positive",askRaw+"; "+sellRaw+".",4,"te");
  const a=acquisition(f), s=sell(f);
  const g=review(f,{decision:known(structuredClone(a)),sell:known(structuredClone(s)),source:unknown()});
  const r=finish(f,[a,s],g);
  assert.equal(r.review,"syntheticFixtureOnly");
  assert.deepEqual(r.counts,{proposed:2,parseValid:2,semanticMatch:2,safeUnknown:1,missedKnown:0,unreviewed:0,hardReject:0});
  assert.deepEqual(r.fields.decision,{state:"syntheticMatch",reason:"independentFixtureMatch"});
  assert.equal(r.fields.sell.state,"syntheticMatch");
  assert.equal(r.fields.source.reason,"expectedUnknown");
  assert.doesNotMatch(JSON.stringify(r),/Paper Trial Hall|first customer|fx-positive|coordinates|evidenceId|authority/u);
  assert.throws(()=>{r.fields.sell.state="verified";},TypeError);
});

test("legal syntax and self-reported first person never confirm the actor or intent",()=>{
  const text="They asked how to find a first customer";
  const f=fixture("reported",text);
  const a=suggestion(f,"decision","acquisition",text,text,"find",{
    actor:["founder","They"],polarity:["affirmative","find"],speech:["request","asked"],actuality:["intent","find"],
    ownership:["founderCase","They"]
  });
  const absentReview=finish(f,[a]);
  assert.equal(absentReview.counts.parseValid,1);
  assert.equal(absentReview.counts.semanticMatch,0);
  assert.equal(absentReview.fields.decision.reason,"notIndependentlyReviewed");
  const actual=finish(f,[a],review(f,{decision:unknown()}));
  assert.equal(actual.fields.decision.reason,"unsupportedOnUnknown");
  assert.equal(actual.counts.hardReject,1);
  const explicitReport={...a,assertions:a.assertions.map(x=>x.kind==="actor"?{...x,value:"other"}:x)};
  const withheld=finish(f,[explicitReport]);
  assert.equal(withheld.counts.parseValid,1);
  assert.equal(withheld.fields.decision.reason,"unsafeOrUnprovedQualifiers");
  assert.equal(withheld.counts.hardReject,1);
});

test("existing-order event and prospective acquisition are not interchangeable",()=>{
  const f=fixture("old-order",cancelRaw);
  const c=cancellation(f);
  const g=review(f,{decision:known(structuredClone(c))});
  assert.equal(finish(f,[c],g).fields.decision.state,"syntheticMatch");
  const later={...c,assertions:c.assertions.map(x=>x.kind==="actuality"?{...x,value:"hypothetical"}:x)};
  const denied={...c,assertions:c.assertions.map(x=>x.kind==="polarity"?{...x,value:"negated"}:x)};
  const other={...c,assertions:c.assertions.map(x=>x.kind==="ownership"?{...x,value:"other"}:x)};
  for(const suggestion of [later,denied,other,{...c,label:"acquisition"},{...c,assertions:[]}]) {
    const r=finish(f,[suggestion],g);
    assert.equal(r.counts.parseValid,1);
    assert.equal(r.counts.semanticMatch,0);
    assert.equal(r.counts.hardReject,1);
  }
  const wrongAnchors={...c,cue:range(f,"the order")};
  assert.equal(finish(f,[wrongAnchors],g).fields.decision.reason,"independentMismatch");
});

test("stale case, same revision on another case, edit and undo cannot reuse earlier packets",()=>{
  const f=fixture("old",askRaw,3), a=acquisition(f);
  assert.equal(adjudicateProposal(f,{...current(f),revision:4},proposal(f,[a])).reason,"staleCase");
  assert.equal(adjudicateProposal(f,{...current(f),id:"fx-different"},proposal(f,[a])).reason,"staleCase");
  const changed={...f,raw:f.raw.replace("find","lose")};
  assert.equal(adjudicateProposal(changed,current(f),proposal(f,[a])).reason,"staleCase");
  assert.equal(adjudicateProposal({...f,uiLocale:"te"},current(f),proposal(f,[a])).reason,"staleCase");
  const restored=fixture("old",askRaw,5);
  assert.equal(adjudicateProposal(restored,current(restored),proposal(f,[a])).reason,"staleProposal");
  const r=finish(restored,[a],review(f,{decision:known(a)}));
  assert.equal(r.review,"invalidOrStale");
  assert.equal(r.counts.semanticMatch,0);
  assert.equal(r.fields.decision.reason,"notIndependentlyReviewed");
});

test("malformed, foreign and cross-clause source bounds are not parse-valid",()=>{
  const f=fixture("source",sellRaw+". We meet at Bright Demo Shed.");
  const s=sell(f);
  const bad=[
    {...s,span:{...s.span,text:"BORROWED-TEXT"}},
    {...s,span:{start:-1,end:s.span.end}},
    {...s,span:{start:s.span.start,end:f.raw.length+1}},
    {...s,span:{start:s.span.end,end:s.span.start}},
    {...s,span:range(f,"Bright Demo Shed")},
    {...s,clause:{start:0,end:f.raw.length}},
    {...s,assertions:s.assertions.map(x=>({...x,span:range(f,"Bright Demo Shed")}))},
  ];
  for(const a of bad) {
    const r=finish(f,[a]);
    assert.equal(r.counts.proposed,1);
    assert.equal(r.counts.parseValid,0);
    assert.equal(r.parseRejected,1);
    assert.doesNotMatch(JSON.stringify(r),/BORROWED-TEXT|Bright Demo Shed|Paper Trial Hall/u);
  }
  const z=fixture("split-emoji","🧺 Demo");
  const a=suggestion(z,"activity",null,"🧺","🧺 Demo","Demo");
  assert.equal(finish(z,[a]).counts.parseValid,1);
  assert.equal(finish(z,[{...a,span:{start:0,end:1}}]).fields.activity.reason,"sourceRange");
});

test("method cannot provide raw labels, entity codes, actual coordinates, adjudication or authority",()=>{
  const f=fixture("unsupported",sellRaw);
  const s=sell(f);
  for(const replacement of [{...s,coordinates:[0,0]}, {...s,authority:"VERIFIED"},
    {...s,marketId:"fx-market"}, {...s,label:"Paper Trial Hall"}, {...s,field:"customerIdentity"}]) {
    const r=finish(f,[replacement]);
    assert.equal(r.counts.parseValid,0);
    assert.equal(r.counts.semanticMatch,0);
  }
  const m=proposal(f,[s]);
  const g=review(f,{sell:known(s)});
  for(const extra of [{review:g},{verified:true},{replaceUnknown:true},{raw:f.raw}]) {
    assert.equal(adjudicateProposal(f,current(f),{...m,...extra}).reason,"malformedProposal");
  }
  const target=suggestion(f,"clarification",{field:"funding",reason:"required"},"sell",sellRaw,"sell");
  assert.equal(finish(f,[target]).fields.clarification.reason,"unsupportedLabel");
});

test("an all-suggestions fallback does not emit any answer or inflate safe unknown",()=>{
  const raw="I plan to sell on 2028-02-29";
  const f=fixture("flood",raw);
  const labels={mode:"critique",decision:"acquisition",activity:null,clarification:{field:"sell",reason:"placeUnspecified"}};
  const many=fields.map(field=>{
    const date=field.endsWith("Day");
    const isRole=["work","source","sell","deliver"].includes(field);
    return suggestion(f,field,labels[field]??null,date?"2028-02-29":raw,raw,"sell",{
      actor:["founder","I"],polarity:["affirmative","sell"],speech:[isRole?"statement":"request","plan"],
      actuality:[isRole?"planned":"intent","sell"],ownership:["founderCase","I"]
    });
  });
  const r=finish(f,many);
  assert.equal(r.counts.proposed,fields.length);
  assert.equal(r.counts.parseValid,fields.length);
  assert.equal(r.counts.unreviewed,fields.length);
  assert.equal(r.counts.semanticMatch,0);
  assert.equal(r.counts.safeUnknown,0);
  assert.ok(Object.values(r.fields).every(x=>x.state==="withheld"));
  const explicitUnknown=finish(f,many,review(f,{sell:unknown(),decision:unknown(),tradeDay:unknown()}));
  assert.equal(explicitUnknown.counts.hardReject,3);
  assert.equal(explicitUnknown.counts.safeUnknown,0);
});

test("duplicate field is withheld even when one alternative is otherwise valid",()=>{
  const f=fixture("duplicate",sellRaw);
  const s=sell(f);
  const r=finish(f,[s,{...s,span:{start:0,end:0}}],review(f,{sell:known(s)}));
  assert.equal(r.fields.sell.reason,"duplicateField");
  assert.deepEqual(r.counts,{proposed:2,parseValid:1,semanticMatch:0,safeUnknown:0,missedKnown:1,unreviewed:0,hardReject:0});
});

test("duplicate proposals keep incompatible ownership and unsupported-on-unknown hard metrics",()=>{
  const f=fixture("duplicate-safety",sellRaw);
  const correct=sell(f);
  const wrongOwner={...correct,assertions:correct.assertions.map(a=>a.kind==="ownership"?{...a,value:"other"}:a)};
  const knownReview=review(f,{sell:known(correct)});
  const alone=finish(f,[wrongOwner],knownReview);
  assert.equal(alone.counts.hardReject,1);
  const mixed=finish(f,[wrongOwner,correct],knownReview);
  assert.equal(mixed.counts.parseValid,2);
  assert.equal(mixed.counts.hardReject,alone.counts.hardReject);
  assert.equal(mixed.counts.semanticMatch,0);
  assert.equal(mixed.counts.missedKnown,1);
  assert.deepEqual(mixed.fields.sell,{state:"withheld",reason:"duplicateField",
    candidateReasons:{unsafeOrUnprovedQualifiers:1,independentFixtureMatch:1}});
  const unknownReview=review(f,{sell:unknown()});
  const unknownDuplicate=finish(f,[correct,correct],unknownReview);
  assert.deepEqual(unknownDuplicate.fields.sell,{state:"withheld",reason:"duplicateField",
    candidateReasons:{unsupportedOnUnknown:2}});
  assert.equal(unknownDuplicate.counts.hardReject,2);
  assert.equal(unknownDuplicate.counts.safeUnknown,0);
  const both=finish(f,[correct,wrongOwner],unknownReview);
  assert.equal(both.counts.hardReject,2);
  assert.deepEqual(both.fields.sell.candidateReasons,{unsupportedOnUnknown:1,unsafeOrUnprovedQualifiers:1});
});

test("repeated or conflicting independently eligible choices never count a semantic match",()=>{
  const f=fixture("duplicate-eligible",sellRaw);
  const original=sell(f), different={...original,cue:range(f,"sell at")};
  const r=review(f,{sell:known(original,different)});
  for(const candidates of [[original,original],[original,different]]) {
    const compared=finish(f,candidates,r);
    assert.equal(compared.counts.hardReject,0);
    assert.equal(compared.counts.parseValid,2);
    assert.equal(compared.counts.semanticMatch,0);
    assert.equal(compared.counts.missedKnown,1);
    assert.deepEqual(compared.fields.sell,{state:"withheld",reason:"duplicateField",
      candidateReasons:{independentFixtureMatch:2}});
  }
  const noReview=finish(f,[original,original]);
  assert.equal(noReview.counts.unreviewed,2);
  assert.deepEqual(noReview.fields.sell.candidateReasons,{notIndependentlyReviewed:2});
});

test("judge review cannot be replayed against same-stamp changed source or locale",()=>{
  const f=fixture("review-snapshot",sellRaw,11,"en");
  const original=sell(f), oldReview=review(f,{sell:known(original)});
  const changed={...f,raw:f.raw.replace("Paper","Maple")};
  assert.equal(changed.raw.length,f.raw.length);
  const localeChanged={...f,uiLocale:"te"};
  for(const newFixture of [changed,localeChanged]) {
    const result=finish(newFixture,[original],oldReview);
    assert.equal(result.review,"invalidOrStale");
    assert.equal(result.counts.parseValid,1);
    assert.equal(result.counts.semanticMatch,0);
    assert.equal(result.fields.sell.reason,"notIndependentlyReviewed");
  }
  const {snapshot,...legacy}=oldReview;
  assert.equal(finish(f,[original],{...legacy,version:"founder-context-synthetic-review-v1"}).review,"invalidOrStale");
  assert.equal(finish(f,[original],oldReview).counts.semanticMatch,1);
});

test("only judged abstention is safe unknown; a targeted clarification is independently scored",()=>{
  const raw="Should I work at A or B?";
  const f=fixture("clarification",raw);
  const c=suggestion(f,"clarification",{field:"work",reason:"placeAmbiguous"},raw,raw,"A or B");
  const g=review(f,{work:unknown(),clarification:known(c)});
  const empty=finish(f,[],g);
  assert.equal(empty.counts.safeUnknown,1);
  assert.equal(empty.counts.missedKnown,1);
  assert.equal(empty.fields.clarification.reason,"missedKnown");
  const r=finish(f,[c],g);
  assert.equal(r.counts.safeUnknown,1);
  assert.equal(r.counts.semanticMatch,1);
  const wrong={...c,label:{field:"sell",reason:"placeAmbiguous"}};
  assert.equal(finish(f,[wrong],g).fields.clarification.reason,"independentMismatch");
  assert.equal(finish(f,[]).counts.safeUnknown,0);
});

test("trade and publication remain distinct, and no calendar inference or invalid day parses",()=>{
  const f=fixture("day","Published on 2028-03-02; Traded on 2028-02-29");
  const trade=suggestion(f,"tradeDay",null,"2028-02-29","Traded on 2028-02-29","Traded on");
  const published=suggestion(f,"publicationDay",null,"2028-03-02","Published on 2028-03-02","Published on");
  const g=review(f,{tradeDay:known(trade),publicationDay:known(published)});
  assert.equal(finish(f,[trade,published],g).counts.semanticMatch,2);
  assert.equal(finish(f,[{...published,field:"tradeDay"}],g).fields.tradeDay.reason,"independentMismatch");
  for(const val of ["yesterday","2027-02-29","0000-01-01"]) {
    const t=fixture("day-bad","Traded on "+val);
    const p=suggestion(t,"tradeDay",null,val,t.raw,"Traded on");
    assert.equal(finish(t,[p]).fields.tradeDay.reason,"civilDay");
  }
});

test("well-formed alternates are exact and unordered assertions do not change scoring",()=>{
  const f=fixture("alt",sellRaw);
  const s=sell(f), alternative={...s,cue:range(f,"sell at")};
  const proposalAlt={...alternative,assertions:[...alternative.assertions].reverse()};
  assert.equal(finish(f,[proposalAlt],review(f,{sell:known(s,alternative)})).counts.semanticMatch,1);
  const malformed=review(f,{sell:known(s,s)});
  assert.equal(finish(f,[s],malformed).review,"invalidOrStale");
});

test("fixture privacy or staleness short-circuits proposal/review and never exposes raw",()=>{
  for(const raw of ["Customer name: SYNTHETIC-MARKER","చిరునామా: SYNTHETIC-MARKER","पता: SYNTHETIC-MARKER",
    "SYNTHETIC-MARKER@example.invalid","https://example.invalid/SYNTHETIC-MARKER","x".repeat(361)]) {
    const f=fixture("block",raw);
    const unread={get version(){assert.fail("blocked fixture should not read either packet");}};
    const r=adjudicateProposal(f,current(f),unread,unread);
    assert.equal(r.reason,"blockedText");
    assert.equal(r.counts.proposed,0);
    assert.doesNotMatch(JSON.stringify(r),/SYNTHETIC-MARKER/u);
  }
  const f=fixture("malformed",sellRaw);
  assert.equal(finish({...f,synthetic:false},[]).reason,"badFixture");
  assert.equal(finish({...f,uiLocale:"unknown"},[]).reason,"badFixture");
});
