import { createHash } from "node:crypto";
import { readFileSync,statSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { adjudicateProposal,fields } from "../founder_context_adjudication_study/adjudication.mjs";

// Offline fixture experiment. Raw and observer data are not part of the reports.
const maxBytes=2*1024*1024, maxCases=250, maxMethods=6;
const caseVersion="founder-context-comparison-cases-v1";
const methodVersion="founder-context-comparison-method-v1";
const observerVersion="founder-context-comparison-observer-v1";
const rowVersion="founder-context-proposals-v1";
const reviewVersion="founder-context-synthetic-review-v2";
const manifestVersion="founder-context-comparison-seal-v1";
const resultVersion="founder-context-comparison-aggregate-v1";
const tallyKeys=["proposed","parseValid","semanticMatch","safeUnknown","missedKnown","unreviewed","hardReject"];
const expectedEngine=Object.freeze({
  v1:"b6624d3f9665073227e31257879f4b1d08b2dd3b0ac6133a380392f586dcbeda",
  v2:"3183e84d19cc0dfc3d5580923dcd967042fdda5fa7e18bb65c4f387e2cb931a1",
  judge:"66d85954f5120804017d0d472ccda6f2e1878590a27e4f7198f0455f02ad75f9",
});
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const digestObject=obj=>sha(Buffer.from(JSON.stringify(obj),"utf8"));
const hashOK=v=>typeof v==="string"&&/^[a-f0-9]{64}$/u.test(v);
const idOK=v=>typeof v==="string"&&/^fx-[a-z0-9][a-z0-9-]{0,38}$/u.test(v);
const revOK=v=>Number.isSafeInteger(v)&&v>0;
const shape=(o,keys)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&
  Object.keys(o).length===keys.length&&keys.every(key=>Object.hasOwn(o,key));
const array=(o,min,max)=>Array.isArray(o)&&o.length>=min&&o.length<=max;
const freeze=o=>{if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;};
const fail=reason=>{throw new Error(reason);};
function bytesJSON(bytes,reason) {
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>maxBytes) fail(reason);
  try {return JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes));}
  catch {fail(reason);}
}
function engine() {
  const read = path => sha(readFileSync(new URL(path,import.meta.url)));
  const v1=read("../founder_context_study/context.mjs"), v2=read("../founder_context_study_v2/context.mjs");
  const judge=read("../founder_context_adjudication_study/adjudication.mjs");
  if(v1!==expectedEngine.v1||v2!==expectedEngine.v2||judge!==expectedEngine.judge) fail("engineDrift");
  return {runner:read(import.meta.url),v1,v2,judge,node:process.version};
}
function casesFrom(bytes) {
  const manifest=bytesJSON(bytes,"badCases");
  if(!shape(manifest,["version","cases"])||manifest.version!==caseVersion||
     !array(manifest.cases,1,maxCases)) fail("badCases");
  const map=new Map();
  for(const c of manifest.cases) {
    if(!shape(c,["synthetic","id","revision","raw","uiLocale"])||c.synthetic!==true||!idOK(c.id)||
      !revOK(c.revision)||typeof c.raw!=="string"||c.raw.length>360||![null,"te","hi","en"].includes(c.uiLocale)) fail("badCases");
    if(map.has(c.id)) fail("duplicateCase");
    map.set(c.id,c);
  }
  return map;
}
function matchRows(rows,cases,kind) {
  if(!array(rows,0,maxCases)) fail(kind+"Roster");
  const found=new Map();
  for(const row of rows) {
    if(!row||!idOK(row.id)||!revOK(row.revision)||!cases.has(row.id)||cases.get(row.id).revision!==row.revision) fail(kind+"Roster");
    if(found.has(row.id)) fail(kind+"Duplicate");
    found.set(row.id,row);
  }
  if(found.size!==cases.size) fail(kind+"Roster");
  return found;
}
function methodsFrom(files,cases) {
  if(!array(files,2,maxMethods)) fail("badMethods");
  const identities=new Set(), methods=[];
  for(const bytes of files) {
    const envelope=bytesJSON(bytes,"badMethod");
    if(!shape(envelope,["version","method","rows"])||envelope.version!==methodVersion||
       !shape(envelope.method,["id","revision","kind"])||envelope.method.kind!=="offline-fixture"||
       typeof envelope.method.id!=="string"||!/^fixture-[a-z0-9][a-z0-9-]{0,25}$/u.test(envelope.method.id)||
       !revOK(envelope.method.revision)) fail("badMethod");
    const method=envelope.method;
    if(identities.has(method.id)) fail("duplicateMethod");
    identities.add(method.id);
    methods.push({ pin:{id:method.id,revision:method.revision,kind:"offline-fixture",bytesSha256:sha(bytes)},
      rows:matchRows(envelope.rows,cases,"candidate") });
  }
  // Method argument order is not an experimental variable.
  return methods.sort((a,b)=>a.pin.id<b.pin.id?-1:a.pin.id>b.pin.id?1:0);
}
function prepare(caseBytes,candidateFiles) {
  const scope=engine(), cases=casesFrom(caseBytes), methods=methodsFrom(candidateFiles,cases);
  const manifest={version:manifestVersion,engine:scope,cases:{count:cases.size,bytesSha256:sha(caseBytes)},
    methods:methods.map(m=>m.pin)};
  return {cases,methods,seal:{manifest,sealSha256:digestObject(manifest)}};
}
export function freezeComparison(caseBytes,candidateFiles) {
  return freeze(prepare(caseBytes,candidateFiles).seal);
}
const current=c=>({id:c.id,revision:c.revision,raw:c.raw,uiLocale:c.uiLocale});
const envelopeFor=c=>({version:rowVersion,id:c.id,revision:c.revision,suggestions:[]});
function observersFrom(bytes,cases) {
  const envelope=bytesJSON(bytes,"badObserver");
  if(!shape(envelope,["version","reviews"])||envelope.version!==observerVersion) fail("badObserver");
  const observer=matchRows(envelope.reviews,cases,"observer");
  for(const [id,c] of cases) {
    const row=observer.get(id);
    if(!shape(row,["version","synthetic","id","revision","snapshot","expect"])||
       row.version!==reviewVersion||row.synthetic!==true||
       !shape(row.snapshot,["raw","uiLocale"])||row.snapshot.raw!==c.raw||row.snapshot.uiLocale!==c.uiLocale) fail("badObserver");
    // Validate review even if a method submits no parseable candidates.
    const inspection=adjudicateProposal(c,current(c),envelopeFor(c),row);
    if(inspection.status==="compared"&&inspection.review!=="syntheticFixtureOnly") fail("badObserver");
    if(inspection.status!=="compared"&&!["blockedText"].includes(inspection.reason)) fail("badObserver");
  }
  return observer;
}
function totalFor(method,cases,observer) {
  const totals=Object.fromEntries(tallyKeys.map(k=>[k,0]));
  const byField=Object.fromEntries(fields.map(field=>[field,{matched:0,safeUnknown:0,duplicateWithheld:0}]));
  let compared=0, rejectedCase=0, rejectedMethodEnvelope=0, parseRejected=0, hardFailureCases=0;
  for(const [id,c] of cases) {
    const outcome=adjudicateProposal(c,current(c),method.rows.get(id),observer.get(id));
    if(outcome.status==="compared") {
      if(outcome.review!=="syntheticFixtureOnly") fail("reviewDrift");
      compared++;
    } else if(outcome.reason==="malformedProposal") rejectedMethodEnvelope++;
    else if(outcome.reason==="blockedText") rejectedCase++;
    else fail("comparisonDrift");
    if(outcome.counts.hardReject>0) hardFailureCases++;
    parseRejected+=outcome.parseRejected;
    for(const key of tallyKeys) totals[key]+=outcome.counts[key];
    for(const field of fields) {
      const result=outcome.fields[field], bucket=byField[field];
      if(result.state==="syntheticMatch") bucket.matched++;
      if(result.reason==="expectedUnknown") bucket.safeUnknown++;
      if(result.reason==="duplicateField") bucket.duplicateWithheld++;
    }
  }
  return {method:method.pin,compared,rejectedCase,rejectedMethodEnvelope,parseRejected,hardFailureCases,totals,byField};
}

/**
 * The observer loader is deliberately not used until exact case/method/evaluator
 * bytes match the independently recorded seal. It should only read a local
 * sealed fixture file. No network adapter or model invocation exists.
 */
export function replayComparison(caseBytes,candidateFiles,sealBytes,expectedSealSha256,loadObserver) {
  if(!hashOK(expectedSealSha256)||typeof loadObserver!=="function") fail("badReplayArguments");
  const declared=bytesJSON(sealBytes,"badSeal");
  if(!shape(declared,["manifest","sealSha256"])||declared.sealSha256!==expectedSealSha256||
     digestObject(declared.manifest)!==expectedSealSha256) fail("sealMismatch");
  const {cases,methods,seal}=prepare(caseBytes,candidateFiles);
  if(seal.sealSha256!==expectedSealSha256) fail("sealMismatch");
  const observerBytes=loadObserver();
  const observer=observersFrom(observerBytes,cases);
  return freeze({version:resultVersion,sealSha256:seal.sealSha256,observerSha256:sha(observerBytes),
    caseCount:cases.size,methods:methods.map(m=>totalFor(m,cases,observer))});
}

const readLocal=path=>{
  const stat=statSync(path);
  if(!stat.isFile()||stat.size<1||stat.size>maxBytes) fail("invalidFile");
  return readFileSync(path);
};
const usage="usage: node comparison.mjs freeze cases.json method-a.json method-b.json [more ...]\n"+
  "       node comparison.mjs replay <seal-sha256> seal.json observer.json cases.json method-a.json method-b.json [more ...]";
const cliErrorNames=new Set(["badCases","badMethods","badMethod","badObserver","duplicateCase","duplicateMethod",
  "candidateRoster","candidateDuplicate","observerRoster","observerDuplicate","engineDrift","badReplayArguments",
  "badSeal","sealMismatch","reviewDrift","comparisonDrift","invalidFile"]);
export function runCLI(argv,read=readLocal) {
  const action=argv[0];
  if(action==="--help"&&argv.length===1) return {code:0,output:usage};
  try {
    if(action==="freeze"&&argv.length>=4&&argv.length<=maxMethods+2) {
      const [caseFile,...methods]=argv.slice(1);
      return {code:0,output:JSON.stringify(freezeComparison(read(caseFile),methods.map(name=>read(name))))};
    }
    if(action==="replay"&&argv.length>=7&&argv.length<=maxMethods+5) {
      const [seal,sealFile,observer,caseFile,...methods]=argv.slice(1);
      return {code:0,output:JSON.stringify(replayComparison(read(caseFile),methods.map(name=>read(name)),read(sealFile),seal,()=>read(observer)))};
    }
    return {code:2,output:usage};
  } catch(error) {return {code:1,output:cliErrorNames.has(error?.message)?error.message:"comparisonFailed"};}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const result=runCLI(process.argv.slice(2));
  (result.code===0?process.stdout:process.stderr).write(result.output+"\n");
  process.exitCode=result.code;
}
