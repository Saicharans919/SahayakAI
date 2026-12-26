import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {adaptDeterministicV2,buildV2Method,checkOperatorSelection,runCLI,sourcePin} from "./method-adapter.mjs";
import {extractRulesContext} from "../founder_context_study_v2/context.mjs";
import {adjudicateProposal} from "../founder_context_adjudication_study/adjudication.mjs";
import {freezeComparison,replayComparison} from "../founder_context_comparison_study/comparison.mjs";

const bytes=x=>Buffer.from(JSON.stringify(x),"utf8");
const sha=x=>createHash("sha256").update(x).digest("hex");
const fixture=(suffix,raw,uiLocale=null,revision=1)=>({synthetic:true,id:"fx-"+suffix,revision,raw,uiLocale});
const stamp=f=>({id:f.id,revision:f.revision});
const current=f=>({...stamp(f),raw:f.raw,uiLocale:f.uiLocale});
const adapt=f=>adaptDeterministicV2(f,current(f));
const caseFile=items=>bytes({version:"founder-context-comparison-cases-v1",cases:items});
const exact=(f,r)=>f.raw.slice(r.start,r.end);
const roleOf=(r,field)=>r.method.suggestions.find(s=>s.field===field);
const row=(f,suggestions=[])=>({version:"founder-context-proposals-v1",...stamp(f),suggestions});
const scope=(f,rows,review)=>adjudicateProposal(f,current(f),rows,review);
const known=(...alternatives)=>({state:"determinate",alternatives});
const unknown=()=>({state:"unknown",alternatives:[]});
const ref=(f,expect)=>({version:"founder-context-synthetic-review-v2",synthetic:true,...stamp(f),
  snapshot:{raw:f.raw,uiLocale:f.uiLocale},expect});

const acq=fixture("bridge-acq","How can I find my first customer?","en",3);
const cnl=fixture("bridge-cnl","My first customer called off their order.","en",4);
const work=fixture("bridge-four","I work at Fable Work Hall; I buy supplies from Fable Supply Nook; I sell at Mosaic Trial Yard; I deliver to Paper Demo Stop.","en");
const historical=fixture("bridge-history","What was the historical selling price? Published on 2028-03-02.","en");
const clarify=fixture("bridge-clarify","I sell at Mosaic Trial Yard or Twin Practice Yard","en");
const afterQuote=fixture("bridge-attribution","Someone asked “How can I find my first customer?” and I deliver to Paper Demo Stop","en");

test("genuine baseline proposals never exceed its fields and each surviving literal is current",()=>{
  const cases=[acq,cnl,work,historical,clarify,afterQuote,
    fixture("cov-activity","I already repair baskets","en"),
    fixture("cov-discovery","I need a business idea","hi"),
    fixture("cov-critique","Could we check whether making string bags is a useful business?","te"),
    fixture("cov-unknown","Not sure what to do","te")];
  for(const f of cases) {
    const v2=extractRulesContext(f,stamp(f)), result=adapt(f);
    const ground={mode:v2.mode,decision:v2.decision,activity:v2.activity,...v2.places,...v2.dates,clarification:v2.clarify};
    assert.equal(result.coverage.v2Count,Object.values(ground).filter(Boolean).length,f.id);
    assert.equal(result.coverage.proposed+result.coverage.withheld.length,result.coverage.v2Count,f.id);
    assert.deepEqual(scope(f,result.method).counts, {proposed:result.coverage.proposed,
      parseValid:result.coverage.proposed,semanticMatch:0,safeUnknown:0,missedKnown:0,
      unreviewed:result.coverage.proposed,hardReject:0},f.id);
    for(const p of result.method.suggestions) {
      const v=ground[p.field];assert.ok(v);
      if(p.field==="clarification") assert.deepEqual(p.label,{field:v.field,reason:v.reason});
      else assert.equal(exact(f,p.span),v.evidence.text);
      assert.ok(exact(f,p.cue));
      for(const actor of p.assertions) {
        assert.ok(exact(f,actor.span));
        assert.ok(actor.span.start>=p.clause.start&&actor.span.end<=p.clause.end);
      }
    }
  }
});

test("exact actor, request, ownership and actual historical cancellation anchors stay separate",()=>{
  const a=roleOf(adapt(acq),"decision"), c=roleOf(adapt(cnl),"decision");
  assert.equal(a.label,"acquisition");
  assert.equal(c.label,"reportedCancellation");
  const ground=(f,p)=>Object.fromEntries(p.assertions.map(x=>[x.kind,[x.value,exact(f,x.span)]]));
  assert.deepEqual(ground(acq,a),{
    actor:["founder","I"],polarity:["affirmative","How can I find my first customer"],
    speech:["request","How"],actuality:["intent","find"],ownership:["founderCase","my"]});
  assert.deepEqual(ground(cnl,c),{
    actor:["firstCustomer","first customer"],polarity:["affirmative","My first customer called off their order"],
    speech:["eventReport","My first customer called off their order"],actuality:["occurred","called off"],ownership:["founderCase","My"]});
  for(const text of ["My first customer did not cancel their order","If my first customer canceled their order, what now?",
    "Someone asked “How can I find my first customer?”","First customer కోసం కాదు. నా ఆర్డర్ రద్దు అయింది.",
    "How should I approach my first buyer for repaired umbrellas?"]) {
    const f=fixture("strict-no",text);
    assert.equal(roleOf(adapt(f),"decision"),undefined,text);
  }
});

test("role traces use the exact predicate, not alias or UI locale; native and Roman traces are bounded",()=>{
  const p=adapt(work);
  const expected={work:["Fable Work Hall","work"],source:["Fable Supply Nook","buy supplies"],
    sell:["Mosaic Trial Yard","sell"],deliver:["Paper Demo Stop","deliver"]};
  for(const [field,[name,verb]] of Object.entries(expected)) {
    const s=roleOf(p,field);
    assert.equal(exact(work,s.span),name);
    assert.equal(exact(work,s.cue),verb);
    assert.equal(s.label,null);
  }
  const cases=[
    ["నేను Mosaic Trial Yardలో అమ్ముతాను","sell","అమ్ముతాను"],
    ["मैं Fable Supply Nook से सामान लेता हूँ","source","सामान लेता हूँ"],
    ["Nenu Fable Work Hall lo pani chestaanu","work","pani chestaanu"],
    ["Main Paper Demo Stop tak delivery karta hoon","deliver","delivery karta hoon"],
    ["నా మొదటి కస్టమర్ ఎలా దొరుకుతారు","decision","దొరుకుతారు"],
    ["Mera pehla grahak kaise milega","decision","milega"],
  ];
  for(const [raw,field,cue] of cases) {
    const f=fixture("language",raw,"hi");
    const s=roleOf(adapt(f),field);
    assert.ok(s,raw);
    assert.equal(exact(f,s.cue),cue);
  }
  const sameName=fixture("no-alias","I work at Mosaic Trial Yard","te");
  assert.ok(roleOf(adapt(sameName),"work"));
  assert.equal(roleOf(adapt(sameName),"sell"),undefined);
  assert.doesNotMatch(JSON.stringify(adapt(work).method),/fictionalAlias|Mosaic Trial Yard|fx-sell-a|latitude/u);
});

test("abstention preserves unsupported ownership/bare historical scope, quote context and missing dates",()=>{
  const h=adapt(historical);
  assert.equal(roleOf(h,"decision"),undefined);
  assert.ok(roleOf(h,"publicationDay"));
  assert.equal(roleOf(h,"tradeDay"),undefined);
  assert.ok(h.coverage.withheld.some(x=>x.field==="decision"&&x.reason==="unsupportedDecisionGrounding"));
  assert.ok(h.coverage.withheld.some(x=>x.field==="clarification"));
  const attributed=adapt(afterQuote);
  assert.equal(extractRulesContext(afterQuote,stamp(afterQuote)).places.deliver?.value,"Paper Demo Stop");
  assert.equal(roleOf(attributed,"deliver"),undefined);
  assert.equal(roleOf(attributed,"decision"),undefined);
  const parsed=adapt(clarify), s=roleOf(parsed,"clarification");
  assert.equal(exact(clarify,s.cue),"or");
  assert.deepEqual(s.label,{field:"sell",reason:"placeAmbiguous"});
  assert.equal(roleOf(parsed,"sell"),undefined);
  const ambiguous=fixture("ambiguous-alias","I sell at Twin Practice Yard","en");
  assert.ok(extractRulesContext(ambiguous,stamp(ambiguous)).clarify);
  assert.equal(roleOf(adapt(ambiguous),"clarification"),undefined);
});

test("current snapshot and raw gate precede projection; invalid case cannot become a method proposal",()=>{
  const tampered={...acq,raw:acq.raw.replace("find","lose")};
  for(const now of [current(tampered),{...current(acq),revision:4},{...current(acq),id:"fx-other"},{...current(acq),uiLocale:"te"}]) {
    const bad=adaptDeterministicV2(acq,now);
    assert.equal(bad.status,"stale");
    assert.deepEqual(bad.method.suggestions,[]);
  }
  const f=fixture("synthetic-marker","Customer name: SYNTHETIC-MARKER");
  assert.equal(adapt(f).status,"blocked");
  assert.doesNotMatch(JSON.stringify(adapt(f)),/SYNTHETIC-MARKER/u);
  assert.throws(()=>adaptDeterministicV2({...acq,synthetic:false},current(acq)),/badFixture/u);
  assert.throws(()=>buildV2Method(caseFile([acq,{...acq,revision:4}])),/badCases/u);
});

// Author-written open labels below are explicit and separate from adapter output.
// No adapter proposal object is used to construct them.
const goldSpan=(f,text,within=f.raw)=>{
  const base=f.raw.indexOf(within);assert.ok(base>=0);
  const rel=within.indexOf(text);assert.ok(rel>=0);
  return {start:base+rel,end:base+rel+text.length};
};
const gold=(f,field,label,text,line,cue,asserted=[])=>({field,label,span:goldSpan(f,text,line),
  clause:goldSpan(f,line),cue:goldSpan(f,cue,line),
  assertions:asserted.map(([kind,value,anchor])=>({kind,value,span:goldSpan(f,anchor,line)}))});
const acqLine="How can I find my first customer";
const aRef=gold(acq,"decision","acquisition",acqLine,acqLine,"find",[
  ["actor","founder","I"],["polarity","affirmative",acqLine],["speech","request","How"],
  ["actuality","intent","find"],["ownership","founderCase","my"],
]);
const dLine="I deliver to Paper Demo Stop";
const dRef=gold(afterQuote,"deliver",null,"Paper Demo Stop",dLine,"deliver",[
  ["actor","founder","I"],["polarity","affirmative",dLine],["speech","statement",dLine],
  ["actuality","current","deliver"],["ownership","founderCase","I"],
]);
const qRef=gold(clarify,"clarification",{field:"sell",reason:"placeAmbiguous"},clarify.raw,clarify.raw,"or");
const sample=[acq,clarify,afterQuote];
const sampleBytes=caseFile(sample);
const operator=(rows,revision=1)=>bytes({version:"founder-context-comparison-method-v1",
  method:{id:"fixture-operator-test",revision,kind:"offline-fixture"},rows});
const observer=bytes({version:"founder-context-comparison-observer-v1",reviews:[
  ref(acq,{decision:known(aRef),work:unknown()}),ref(clarify,{clarification:known(qRef),sell:unknown()}),
  ref(afterQuote,{deliver:known(dRef),decision:unknown()}),
]});
const candidate=operator(sample.map(f=>row(f)));
const select=(file=candidate,input=sampleBytes,method={id:"fixture-operator-test",revision:1,kind:"offline-fixture"})=>
  bytes({version:"founder-context-operator-selection-v1",caseBytesSha256:sha(input),candidateBytesSha256:sha(file),method});

test("three layers are distinct: V2-derived coverage, literal parse, judge-only synthetic match",()=>{
  const prepared=buildV2Method(sampleBytes);
  assert.equal(prepared.coverage.sourceSha256,sourcePin);
  assert.equal(prepared.coverage.caseCount,3);
  assert.equal(prepared.coverage.v2Fields,3);
  assert.equal(prepared.coverage.proposed,2);
  assert.equal(prepared.coverage.withheld,1);
  const generated=bytes(prepared.method);
  const pin=checkOperatorSelection(sampleBytes,candidate,select());
  assert.equal(pin.status,"offlineFileBound");
  assert.equal(pin.caseCount,3);
  const freeze=freezeComparison(sampleBytes,[generated,candidate]);
  const repeated=freezeComparison(sampleBytes,[candidate,bytes(buildV2Method(sampleBytes).method)]);
  assert.equal(freeze.sealSha256,repeated.sealSha256);
  const result=replayComparison(sampleBytes,[generated,candidate],bytes(freeze),freeze.sealSha256,()=>observer);
  const v2=result.methods.find(x=>x.method.id==="fixture-deterministic-v2");
  assert.deepEqual(v2.totals,{proposed:2,parseValid:2,semanticMatch:2,safeUnknown:3,missedKnown:1,unreviewed:0,hardReject:0});
  assert.equal(v2.byField.clarification.matched,1);
  assert.equal(result.methods.find(x=>x.method.id==="fixture-operator-test").totals.missedKnown,3);
  assert.doesNotMatch(JSON.stringify({method:prepared.method,result}),/first customer|Mosaic Trial Yard|Paper Demo Stop|“How/u);
});

test("operator file selection is exact, current, external to labels and never an executable request",()=>{
  for(const file of [Buffer.concat([candidate,Buffer.from("\n")]),operator(sample.map(f=>row(f)),2)])
    assert.throws(()=>checkOperatorSelection(sampleBytes,file,select()),/selectionDrift/u);
  assert.throws(()=>checkOperatorSelection(Buffer.concat([sampleBytes,Buffer.from("\n")]),candidate,select()),/selectionDrift/u);
  const wrong=operator([row(acq),row(clarify),row({...afterQuote,revision:99})]);
  assert.throws(()=>checkOperatorSelection(sampleBytes,wrong,select(wrong)),/badRoster/u);
  const repeated=operator([row(acq),row(clarify),row(acq)]);
  assert.throws(()=>checkOperatorSelection(sampleBytes,repeated,select(repeated)),/badRoster/u);
  assert.throws(()=>checkOperatorSelection(sampleBytes,candidate,select(candidate,sampleBytes,
    {id:"fixture-operator-test",revision:1,kind:"live-provider"})),/badSelection/u);
  assert.throws(()=>checkOperatorSelection(sampleBytes,observer,select(observer)),/badCandidate/u);
  const instruction={...JSON.parse(select()),command:"no"};
  assert.throws(()=>checkOperatorSelection(sampleBytes,candidate,bytes(instruction)),/badSelection/u);
});

test("CLI emits only existing proposals or coverage, checks the supplied file, and rejects extra observer/command inputs",()=>{
  const files=new Map([["c",sampleBytes],["candidate",candidate],["selection",select()]]);
  const seen=[];
  const read=name=>{seen.push(name);if(!files.has(name))throw new Error("PRIVATE-FIXTURE-FILE");return files.get(name);};
  assert.equal(runCLI(["produce","c"],read).code,0);
  assert.equal(runCLI(["coverage","c"],read).code,0);
  assert.deepEqual(seen,["c","c"]);
  assert.ok(JSON.parse(runCLI(["check-selection","c","candidate","selection"],read).output).status==="offlineFileBound");
  assert.equal(runCLI(["produce","c","observer-labels"],read).code,2);
  assert.equal(runCLI(["execute","command"],read).code,2);
  assert.deepEqual(runCLI(["produce","never-read"],read),{code:1,output:"adapterFailed"});
});
