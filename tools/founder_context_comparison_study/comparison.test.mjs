import test from "node:test";
import assert from "node:assert/strict";
import { freezeComparison,replayComparison,runCLI } from "./comparison.mjs";

const pack=x=>Buffer.from(JSON.stringify(x),"utf8");
const unpack=b=>JSON.parse(b.toString("utf8"));
const fixture=(id,raw,revision,uiLocale)=>({synthetic:true,id:"fx-"+id,revision,raw,uiLocale});
const a=fixture("local-a","How do I find my first customer?",7,"en");
const b=fixture("local-b","I can work at Paper Trial Hall or Glass Demo Nook",2,"te");
const c=fixture("local-c","I sell at Fable Practice Board",4,"hi");
const id=f=>({id:f.id,revision:f.revision});
const range=(f,text)=>{const start=f.raw.indexOf(text);assert.ok(start>=0);return {start,end:start+text.length};};
const suggestion=(f,field,label,text,cue,props={})=>({field,label,span:range(f,text),clause:range(f,f.raw),cue:range(f,cue),
  assertions:Object.entries(props).map(([kind,[value,token]])=>({kind,value,span:range(f,token)}))});
const aGood=suggestion(a,"decision","acquisition",a.raw,"find",{
  actor:["founder","I"],polarity:["affirmative","find"],speech:["request","How"],actuality:["intent","How do I find"],
  ownership:["founderCase","my"]});
const aBad={...aGood,assertions:aGood.assertions.map(q=>q.kind==="ownership"?{...q,value:"other"}:q)};
const bAsk=suggestion(b,"clarification",{field:"work",reason:"placeAmbiguous"},b.raw,"or");
const cPlace=suggestion(c,"sell",null,"Fable Practice Board","sell",{
  actor:["founder","I"],polarity:["affirmative","sell"],speech:["statement",c.raw],actuality:["current","sell"],
  ownership:["founderCase","I"]});
const cases=values=>pack({version:"founder-context-comparison-cases-v1",cases:values});
const cFile=cases([a,b,c]);
const row=(f,suggestions)=>({version:"founder-context-proposals-v1",...id(f),suggestions});
const methods=(name,rows,revision=1,kind="offline-fixture")=>
  pack({version:"founder-context-comparison-method-v1",method:{id:"fixture-"+name,revision,kind},rows});
const alpha=methods("alpha",[row(a,[aGood]),row(b,[]),row(c,[cPlace])],2);
const beta=methods("beta",[row(c,[cPlace]),row(a,[aBad,aGood]),row(b,[bAsk])],1);
const unknown=()=>({state:"unknown",alternatives:[]});
const known=(...alternatives)=>({state:"determinate",alternatives});
const review=(f,expect)=>({version:"founder-context-synthetic-review-v2",synthetic:true,...id(f),
  snapshot:{raw:f.raw,uiLocale:f.uiLocale},expect});
const rA=review(a,{decision:known(structuredClone(aGood)),work:unknown()});
const rB=review(b,{work:unknown(),clarification:known(structuredClone(bAsk))});
const rC=review(c,{sell:known(structuredClone(cPlace)),source:unknown()});
const observers=list=>pack({version:"founder-context-comparison-observer-v1",reviews:list});
const oFile=observers([rB,rC,rA]);

test("freeze accepts candidate files and no labels; exact replay emits aggregates only",()=>{
  const frozen=freezeComparison(cFile,[alpha,beta]);
  assert.match(frozen.sealSha256,/^[a-f0-9]{64}$/u);
  assert.equal(frozen.manifest.cases.count,3);
  assert.deepEqual(frozen.manifest.methods.map(m=>[m.id,m.revision,m.kind]),[
    ["fixture-alpha",2,"offline-fixture"],["fixture-beta",1,"offline-fixture"]]);
  assert.ok(frozen.manifest.methods.every(m=>/^[a-f0-9]{64}$/u.test(m.bytesSha256)));
  assert.notEqual(frozen.manifest.methods[0].bytesSha256,frozen.manifest.methods[1].bytesSha256);
  assert.equal(frozen.manifest.engine.judge,"66d85954f5120804017d0d472ccda6f2e1878590a27e4f7198f0455f02ad75f9");
  assert.deepEqual(frozen,freezeComparison(cFile,[beta,alpha]));
  let read=0;
  const result=replayComparison(cFile,[beta,alpha],pack(frozen),frozen.sealSha256,()=>{read++;return oFile;});
  assert.equal(read,1);
  assert.equal(result.caseCount,3);
  assert.equal(result.sealSha256,frozen.sealSha256);
  assert.deepEqual(result.methods[0].totals,{
    proposed:2,parseValid:2,semanticMatch:2,safeUnknown:3,missedKnown:1,unreviewed:0,hardReject:0});
  assert.deepEqual(result.methods[1].totals,{
    proposed:4,parseValid:4,semanticMatch:2,safeUnknown:3,missedKnown:1,unreviewed:0,hardReject:1});
  assert.equal(result.methods[1].hardFailureCases,1);
  assert.equal(result.methods[1].byField.decision.duplicateWithheld,1);
  assert.equal(result.methods[1].byField.clarification.matched,1);
  assert.equal(result.methods[0].byField.clarification.matched,0);
  assert.equal(result.methods[0].compared,3);
  assert.match(result.observerSha256,/^[a-f0-9]{64}$/u);
  for(const output of [frozen,result]) assert.doesNotMatch(JSON.stringify(output),
    /Paper Trial Hall|Fable Practice Board|first customer|fx-local|uiLocale|suggestions|snapshot|actor|candidateReasons/u);
  assert.throws(()=>{result.methods[0].totals.proposed=99;},TypeError);
});

test("changed raw file bytes, candidate identities or tampered seal stop before observer reads",()=>{
  const frozen=freezeComparison(cFile,[alpha,beta]);
  const noRead=()=>assert.fail("must not read observer for rejected freeze");
  for(const [input,files,seal,pin] of [
    [Buffer.concat([cFile,Buffer.from("\n")]),[alpha,beta],pack(frozen),frozen.sealSha256],
    [cFile,[Buffer.concat([alpha,Buffer.from("\n")]),beta],pack(frozen),frozen.sealSha256],
    [cFile,[methods("alpha",[row(a,[aGood]),row(b,[]),row(c,[cPlace])],99),beta],pack(frozen),frozen.sealSha256],
    [cFile,[alpha,beta],pack({...frozen,manifest:{...frozen.manifest,version:"wrong"}}),frozen.sealSha256],
    [cFile,[alpha,beta],pack(frozen),"0".repeat(64)],
  ]) assert.throws(()=>replayComparison(input,files,seal,pin,noRead),/sealMismatch/u);
  const changed=methods("alpha",[row(a,[]),row(b,[]),row(c,[cPlace])],2);
  const revised=freezeComparison(cFile,[changed,beta]);
  assert.notEqual(revised.sealSha256,frozen.sealSha256);
  assert.throws(()=>replayComparison(cFile,[changed,beta],pack(revised),frozen.sealSha256,noRead),/sealMismatch/u);
});

test("missing, duplicate or misaligned cases and candidate IDs fail closed",()=>{
  assert.throws(()=>freezeComparison(cases([a,{...a,revision:8},c]),[alpha,beta]),/duplicateCase/u);
  const duplicate=methods("repeat",[row(a,[]),row(a,[]),row(c,[])]);
  assert.throws(()=>freezeComparison(cFile,[alpha,duplicate]),/candidateDuplicate/u);
  for(const rows of [[row(a,[]),row(c,[])],[row(a,[]),row(b,[]),row({...c,id:"fx-outsider"},[])],
    [row(a,[]),row(b,[]),row({...c,revision:5},[])]]) {
    assert.throws(()=>freezeComparison(cFile,[alpha,methods("wrong",rows)]),/candidateRoster/u);
  }
  assert.throws(()=>freezeComparison(cFile,[alpha,alpha]),/duplicateMethod/u);
  assert.throws(()=>freezeComparison(cFile,[alpha,methods("claim-model",[row(a,[]),row(b,[]),row(c,[])],1,"live-model")]),/badMethod/u);
  assert.throws(()=>freezeComparison(cFile,[alpha,oFile]),/badMethod/u);
});

test("observer IDs, revision, annotations and content/locale binding are checked independently",()=>{
  const frozen=freezeComparison(cFile,[alpha,beta]);
  const replay=bytes=>replayComparison(cFile,[alpha,beta],pack(frozen),frozen.sealSha256,()=>bytes);
  assert.throws(()=>replay(observers([rB,rC])),/observerRoster/u);
  assert.throws(()=>replay(observers([rA,rA,rC])),/observerDuplicate/u);
  assert.throws(()=>replay(observers([rA,{...rB,revision:8},rC])),/observerRoster/u);
  assert.throws(()=>replay(observers([rA,{...rB,snapshot:{raw:b.raw,uiLocale:"en"}},rC])),/badObserver/u);
  assert.throws(()=>replay(observers([rA,{...rB,snapshot:{raw:b.raw.replace("Paper","Maple"),uiLocale:b.uiLocale}},rC])),/badObserver/u);
  assert.throws(()=>replay(observers([rA,{...rB,expect:{work:{state:"determinate",alternatives:[]}}},rC])),/badObserver/u);
  assert.throws(()=>replay(alpha),/badObserver/u);
});

test("invalid method envelope is not credited as safe abstention or a valid parse",()=>{
  const malformed=methods("bad",[row(a,[]),{...row(b,[]),claimedAuthority:true},row(c,[])]);
  const frozen=freezeComparison(cFile,[alpha,malformed]);
  const result=replayComparison(cFile,[alpha,malformed],pack(frozen),frozen.sealSha256,()=>oFile);
  const bad=result.methods[1];
  assert.equal(bad.rejectedMethodEnvelope,1);
  assert.equal(bad.compared,2);
  assert.equal(bad.totals.safeUnknown,2);
  assert.equal(bad.totals.semanticMatch,0);
  assert.equal(bad.totals.parseValid,0);
  assert.equal(bad.totals.missedKnown,2);
});

test("the CLI path loads separate fixture files, rejects mismatches before observer and keeps fixed errors",()=>{
  const files=new Map([["case.json",cFile],["alpha.json",alpha],["beta.json",beta],["observer.json",oFile]]);
  const reads=[];
  const read=name=>{reads.push(name);if(!files.has(name)) throw new Error("LOCAL FILE NAME");return files.get(name);};
  const frozen=runCLI(["freeze","case.json","alpha.json","beta.json"],read);
  assert.equal(frozen.code,0);
  assert.deepEqual(reads,["case.json","alpha.json","beta.json"]);
  const seal=JSON.parse(frozen.output);
  files.set("seal.json",Buffer.from(frozen.output));
  const args=["replay",seal.sealSha256,"seal.json","observer.json","case.json","alpha.json","beta.json"];
  reads.length=0;
  const done=runCLI(args,read);
  assert.equal(done.code,0);
  assert.deepEqual(reads,["case.json","alpha.json","beta.json","seal.json","observer.json"]);
  assert.equal(JSON.parse(done.output).methods.length,2);
  reads.length=0;
  files.set("beta.json",Buffer.concat([beta,Buffer.from("\n")]));
  assert.deepEqual(runCLI(args,read),{code:1,output:"sealMismatch"});
  assert.ok(!reads.includes("observer.json"));
  assert.deepEqual(runCLI(["freeze","NOT-PUBLIC","alpha.json","beta.json"],read),{code:1,output:"comparisonFailed"});
  assert.equal(runCLI(["--help"],()=>assert.fail("help is pure")).code,0);
});
