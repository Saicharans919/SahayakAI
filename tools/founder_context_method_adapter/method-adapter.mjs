import {createHash} from "node:crypto";
import {readFileSync,statSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {extractRulesContext,roles,validateSourceSpan} from "../founder_context_study_v2/context.mjs";

// Turns existing synthetic V2 outputs into comparable *proposals*, not facts.
// No fallback extractor, observer input, provider adapter, or runtime import.
export const sourcePin="3183e84d19cc0dfc3d5580923dcd967042fdda5fa7e18bb65c4f387e2cb931a1";
export const baselineMethod=Object.freeze({id:"fixture-deterministic-v2",revision:1,kind:"offline-fixture"});
const dates=["caseDay","tradeDay","publicationDay"];
const fields=["mode","decision","activity",...roles,...dates,"clarification"];
const maxBytes=2*1024*1024, maxRows=250;
const sha=b=>createHash("sha256").update(b).digest("hex");
const known=(o,k)=>Object.hasOwn(o,k);
const shape=(o,keys)=>o!==null&&typeof o==="object"&&Object.getPrototypeOf(o)===Object.prototype&&
  Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(o,k)??{},"value"));
const fail=why=>{throw new Error(why);};
const steady=x=>{if(x&&typeof x==="object"){Object.values(x).forEach(steady);Object.freeze(x);}return x;};
const same=(a,b)=>a?.start===b?.start&&a?.end===b?.end;
const onlyRange=e=>({start:e.start,end:e.end});
const currentOf=f=>({id:f.id,revision:f.revision,raw:f.raw,uiLocale:f.uiLocale});
const idOK=x=>typeof x==="string"&&/^fx-[a-z0-9][a-z0-9-]{0,38}$/u.test(x);
const revOK=x=>Number.isSafeInteger(x)&&x>0;
const hexOK=x=>typeof x==="string"&&/^[a-f0-9]{64}$/u.test(x);
const fixtureOK=f=>shape(f,["synthetic","id","revision","raw","uiLocale"])&&f.synthetic===true&&idOK(f.id)&&revOK(f.revision)&&
  typeof f.raw==="string"&&f.raw.length<=360&&[null,"en","te","hi"].includes(f.uiLocale);
const rowFor=(f,suggestions)=>({version:"founder-context-proposals-v1",id:f.id,revision:f.revision,suggestions});

// Reconstruct only exact offsets of an independently recognizable clause.
// Quotes are intentionally withheld, including unsupported mixed attribution.
function clauses(raw) {
  const out=[]; let from=0, quote=null, hadQuote=false;
  const pairs={"\"":"\"","“":"”","‘":"’","'":"'"};
  const finish=end=>{
    const piece=raw.slice(from,end), trimmed=piece.trim();
    if(trimmed&&!hadQuote) {
      const start=from+piece.indexOf(trimmed);
      out.push({start,end:start+trimmed.length,text:trimmed});
    }
    hadQuote=false;
  };
  for(let i=0;i<raw.length;i++) {
    const ch=raw[i];
    if(quote!==null){if(ch===quote)quote=null;continue;}
    if(known(pairs,ch)&&(!["'","‘"].includes(ch)||i===0||/[\s:;,]/u.test(raw[i-1]))){quote=pairs[ch];hadQuote=true;continue;}
    if(ch==="."&&/\d/u.test(raw[i-1]??"")&&/\d/u.test(raw[i+1]??"")) continue;
    if(/[.?!।;]/u.test(ch)){finish(i);from=i+1;}
  }
  finish(raw.length);return out;
}
const caps=(clause,m,key)=>{
  const p=m.indices.groups?.[key]; return p?{start:clause.start+p[0],end:clause.start+p[1]}:null;
};
const a=(kind,value,span)=>({kind,value,span});
const member=(outer,inner)=>outer.start<=inner.start&&inner.end<=outer.end;
const proposal=(field,label,span,clause,cue,assertions=[])=>({field,label,span,clause:onlyRange(clause),cue,assertions});
const enVerb={
  work:/^(?<owner>I|We) (?<cue>work) (?:at|in|from) (?<value>.+)$/diu,
  source:/^(?<owner>I|We) (?<cue>buy supplies|get supplies|source materials) from (?<value>.+)$/diu,
  sell:/^(?<owner>I|We) (?<cue>sell)(?: [\p{L}\p{M}'’ -]{1,32})? (?:at|in) (?<value>.+)$/diu,
  deliver:/^(?<owner>I|We) (?<cue>deliver) to (?<value>.+)$/diu,
};
const localRole=[
  ["work",/^(?<owner>నేను|మేము) (?<value>.+?)\s*లో (?<cue>పని చేస్తాను)$/du],
  ["source",/^(?<owner>నేను|మేము) (?<value>.+?) నుంచి (?<cue>సరుకు తెస్తాను)$/du],
  ["sell",/^(?<owner>నేను|మేము) (?<value>.+?)\s*లో (?<cue>అమ్ముతాను)$/du],
  ["deliver",/^(?<owner>నేను|మేము) (?<value>.+?) కి (?<cue>సరుకు అందిస్తాను)$/du],
  ["work",/^(?<owner>मैं|हम) (?<value>.+?) में (?<cue>काम करता हूँ|काम करती हूँ)$/du],
  ["source",/^(?<owner>मैं|हम) (?<value>.+?) से (?<cue>सामान लेता हूँ|सामान लेती हूँ)$/du],
  ["sell",/^(?<owner>मैं|हम) (?<value>.+?) में (?<cue>बेचता हूँ|बेचती हूँ)$/du],
  ["deliver",/^(?<owner>मैं|हम) (?<value>.+?) तक (?<cue>पहुँचाता हूँ|पहुँचाती हूँ)$/du],
  ["work",/^(?<owner>Nenu|Memu) (?<value>.+?) lo (?<cue>pani chesta(?:nu|anu))$/diu],
  ["source",/^(?<owner>Main|Mai) (?<value>.+?) se (?<cue>samaan leta hoon|samaan leti hoon)$/diu],
  ["sell",/^(?<owner>Nenu|Memu) (?<value>.+?) lo (?<cue>ammu(?:tanu|taanu))$/diu],
  ["deliver",/^(?<owner>Main|Mai) (?<value>.+?) tak (?<cue>delivery karta hoon|delivery karti hoon)$/diu],
];
const directAcquire=[
  /^(?<speech>How|Where) (?:can|do|should|could|will) (?<actor>I|we) (?<cue>find|get|approach|look for) (?<owner>my|our) (?:first customer|first buyer)$/diu,
  /^(?<owner>నా|మా) మొదటి (?:కస్టమర్|కొనుగోలుదారు) (?<speech>ఎలా|ఎక్కడ) (?<cue>దొరుకుతారు|వెతకాలి)$/du,
  /^(?<owner>मेरा|हमारा) पहला (?:ग्राहक|खरीदार) (?<speech>कैसे|कहाँ) (?<cue>मिलेगा)$/du,
  /^(?<owner>Naa|Maa) (?:modati customer|first customer) (?<speech>ela|ekkada) (?<cue>doruku(?:taru|taaru)|vetakaali)$/diu,
  /^(?<owner>Mera|Hamara) (?:pehla grahak|first customer) (?<speech>kaise|kahan) (?<cue>milega)$/diu,
];
const directCancel=[
  /^(?<owner>My|Our) (?<actor>first (?:customer|buyer)) (?<cue>cancelled|canceled|called off) (?:their|our|my|the) order$/diu,
  /^(?<owner>నా|మా) (?<actor>మొదటి కస్టమర్) (?:తన )?ఆర్డర్(?:‌ను|ను)? (?<cue>రద్దు చేశారు)$/du,
  /^(?<owner>मेरे) (?<actor>पहले ग्राहक) ने (?:अपना )?ऑर्डर (?<cue>रद्द कर दिया)$/du,
  /^(?<owner>Naa|Maa) (?<actor>first customer) (?:tana )?order (?<cue>cancel chesadu|cancel chesaadu)$/diu,
  /^(?<owner>Mere) (?<actor>first customer) ne (?:apna )?order (?<cue>cancel kar diya)$/diu,
];
const modeCue={
  critique:/^(?=.*(?:business|idea))(?<first>.*?)(?<cue>worth trying|check whether|evaluate|review)(?: .+)$/diu,
  discover:/^(?:I |We )?(?<cue>need a business idea|haven['’]t (?:picked|chosen) a business(?: yet)?|no business idea)$/diu,
  operate:/^(?:I|We) (?<cue>already|currently|regularly|still) (?:sell|make|repair|run|work|operate)(?: .+)?$/diu,
};
const dayCue={
  caseDay:/^(?<cue>Case day|As of|కేసు తేదీ|मामले की तारीख):?\s+(?<value>[0-9]{4}-[0-9]{2}-[0-9]{2})$/diu,
  tradeDay:/^(?<cue>Trade date|Traded on|Sold on|వ్యాపారం జరిగిన తేదీ|व्यापार की तारीख):?\s+(?<value>[0-9]{4}-[0-9]{2}-[0-9]{2})$/diu,
  publicationDay:/^(?<cue>Publication date|Published on|Posted on|ప్రచురణ తేదీ|प्रकाशन की तारीख):?\s+(?<value>[0-9]{4}-[0-9]{2}-[0-9]{2})$/diu,
};
const activityCue=/^(?<cue>My (?:idea|offer) is|(?:I|We) (?:already|currently|regularly) (?:sell|make|repair|run)|(?:I|We) (?:want to|plan to)) (?<value>.+)$/diu;
const optionalFound=(rule,clause)=>rule?.exec(clause.text)??null;

function sensitive(label,field,clause,span) {
  if(label!=="acquisition"&&label!=="reportedCancellation") return null;
  const acquire=label==="acquisition";
  for(const pattern of acquire?directAcquire:directCancel) {
    const m=pattern.exec(clause.text);if(!m) continue;
    const cue=caps(clause,m,"cue"), owner=caps(clause,m,"owner"), actor=caps(clause,m,"actor")??owner;
    return proposal(field,label,span,clause,cue,[
      a("actor",acquire?"founder":"firstCustomer",actor),a("polarity","affirmative",onlyRange(clause)),
      a("speech",acquire?"request":"eventReport",acquire?caps(clause,m,"speech"):onlyRange(clause)),
      a("actuality",acquire?"intent":"occurred",cue),a("ownership","founderCase",owner)]);
  }
  return null;
}
function traceField(raw,all,field,original) {
  if(!validateSourceSpan(raw,original.evidence)) return null;
  const span=onlyRange(original.evidence);
  const clause=all.find(c=>member(c,span));
  if(!clause) return null;
  if(roles.includes(field)) {
    for(const rule of [enVerb[field],...localRole.filter(([role])=>role===field).map(([,p])=>p)]) {
      const m=rule.exec(clause.text);
      if(!m||!same(caps(clause,m,"value"),span)||raw.slice(span.start,span.end)!==original.value) continue;
      const cue=caps(clause,m,"cue"), owner=caps(clause,m,"owner");
      return proposal(field,null,span,clause,cue,[
        a("actor","founder",owner),a("polarity","affirmative",onlyRange(clause)),
        a("speech","statement",onlyRange(clause)),a("actuality","current",cue),a("ownership","founderCase",owner)]);
    }
    return null;
  }
  if(field==="activity"||dates.includes(field)) {
    const m=optionalFound(field==="activity"?activityCue:dayCue[field],clause);
    return m&&same(caps(clause,m,"value"),span)&&raw.slice(span.start,span.end)===original.value
      ?proposal(field,null,span,clause,caps(clause,m,"cue")):null;
  }
  if(!same(clause,span)) return null;
  if(field==="decision"&&!["evaluateIdea","findIdea"].includes(original.value))
    return sensitive(original.value,field,clause,span);
  const code=field==="mode"?original.value:original.value==="evaluateIdea"?"critique":"discover";
  const m=known(modeCue,code)?optionalFound(modeCue[code],clause):null;
  return m?proposal(field,original.value,span,clause,caps(clause,m,"cue")):null;
}
function traceAsk(all,label) {
  // V2 does not provide clarification spans. The adapter supports only an
  // explicit single lexical alternative in the same stated role, not an
  // alias collision or arbitrary inferred place/decision need.
  if(label.reason!=="placeAmbiguous"||!roles.includes(label.field)) return null;
  const found=[];
  for(const clause of all) {
    const mode=enVerb[label.field].exec(clause.text);if(!mode) continue;
    const choices=[...mode.groups.value.matchAll(/(?<= )or(?= )/giu)];
    if(choices.length!==1) continue;
    const value=caps(clause,mode,"value"), start=value.start+choices[0].index;
    if(!clause.text.slice(start-clause.start+2).trim()) continue;
    found.push(proposal("clarification",{field:label.field,reason:label.reason},onlyRange(clause),
      clause,{start,end:start+2}));
  }
  return found.length===1?found[0]:null;
}

export function adaptDeterministicV2(fixture,current) {
  if(!fixtureOK(fixture)) fail("badFixture");
  const found=[], withheld=[];
  const result=(status,v2Count)=>steady({status,method:rowFor(fixture,found),coverage:{v2Count,proposed:found.length,withheld}});
  const own=currentOf(fixture);
  if(!shape(current,Object.keys(own))||Object.keys(own).some(k=>current[k]!==own[k])) return result("stale",0);
  const parsed=extractRulesContext(fixture,{id:fixture.id,revision:fixture.revision});
  if(parsed.status==="blocked"||parsed.status==="stale") return result(parsed.status,0);
  const all=clauses(fixture.raw);
  const inputs={mode:parsed.mode,decision:parsed.decision,activity:parsed.activity,...parsed.places,...parsed.dates,clarification:parsed.clarify};
  let count=0;
  for(const field of fields) {
    const original=inputs[field]; if(original===null) continue;
    count++;
    const converted=field==="clarification"?traceAsk(all,original):traceField(fixture.raw,all,field,original);
    if(converted) found.push(converted);
    else withheld.push({field,reason:field==="decision"&&original.value==="historicalSellObservation"
      ?"unsupportedDecisionGrounding":"missingExactClauseGrounding"});
  }
  return result("checked",count);
}
function json(bytes,why) {
  if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>maxBytes) fail(why);
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes));}catch{fail(why);}
}
function caseRows(bytes) {
  const parsed=json(bytes,"badCases");
  if(!shape(parsed,["version","cases"])||parsed.version!=="founder-context-comparison-cases-v1"||
     !Array.isArray(parsed.cases)||parsed.cases.length<1||parsed.cases.length>maxRows) fail("badCases");
  const rows=new Map();
  for(const f of parsed.cases) {
    if(!fixtureOK(f)||rows.has(f.id)) fail("badCases");
    rows.set(f.id,f);
  }
  return rows;
}
export function buildV2Method(caseBytes) {
  if(sha(readFileSync(new URL("../founder_context_study_v2/context.mjs",import.meta.url)))!==sourcePin) fail("sourceDrift");
  const rows=caseRows(caseBytes);
  const reports=[...rows.values()].map(f=>adaptDeterministicV2(f,currentOf(f)));
  const coverage={caseCount:reports.length,blocked:0,v2Fields:0,proposed:0,withheld:0,byField:Object.fromEntries(fields.map(f=>[f,0]))};
  for(const r of reports) {
    if(r.status==="blocked") coverage.blocked++;
    coverage.v2Fields+=r.coverage.v2Count;
    coverage.proposed+=r.coverage.proposed;
    coverage.withheld+=r.coverage.withheld.length;
    for(const p of r.method.suggestions) coverage.byField[p.field]++;
  }
  return steady({method:{version:"founder-context-comparison-method-v1",method:baselineMethod,rows:reports.map(r=>r.method)},
    coverage:{sourceSha256:sourcePin,...coverage}});
}

// Operator opts into an already supplied offline file. This never selects or
// executes a command, provider, model, URL, or a network/local endpoint.
export function checkOperatorSelection(caseBytes,candidateBytes,selectionBytes) {
  const cases=caseRows(caseBytes);
  const selection=json(selectionBytes,"badSelection"), candidate=json(candidateBytes,"badCandidate");
  if(!shape(selection,["version","caseBytesSha256","candidateBytesSha256","method"])||
     selection.version!=="founder-context-operator-selection-v1"||!hexOK(selection.caseBytesSha256)||
     !hexOK(selection.candidateBytesSha256)||!shape(selection.method,["id","revision","kind"])||
     selection.method.kind!=="offline-fixture"||typeof selection.method.id!=="string"||
     !/^fixture-[a-z0-9][a-z0-9-]{0,25}$/u.test(selection.method.id)||selection.method.id===baselineMethod.id||
     !revOK(selection.method.revision)) fail("badSelection");
  if(sha(caseBytes)!==selection.caseBytesSha256||sha(candidateBytes)!==selection.candidateBytesSha256) fail("selectionDrift");
  if(!shape(candidate,["version","method","rows"])||candidate.version!=="founder-context-comparison-method-v1"||
     !shape(candidate.method,["id","revision","kind"])||Object.keys(selection.method).some(k=>candidate.method[k]!==selection.method[k])||
     !Array.isArray(candidate.rows)||candidate.rows.length!==cases.size) fail("badCandidate");
  const seen=new Set();
  for(const row of candidate.rows) {
    if(!shape(row,["version","id","revision","suggestions"])||row.version!=="founder-context-proposals-v1"||
       !cases.has(row.id)||seen.has(row.id)||row.revision!==cases.get(row.id).revision||!Array.isArray(row.suggestions)||
       row.suggestions.length>fields.length) fail("badRoster");
    seen.add(row.id);
  }
  return steady({status:"offlineFileBound",method:selection.method,caseCount:seen.size,
    caseBytesSha256:selection.caseBytesSha256,candidateBytesSha256:selection.candidateBytesSha256});
}

const usage="usage: node method-adapter.mjs produce cases.json | coverage cases.json | check-selection cases.json candidate.json selection.json";
const readLocal=path=>{const stat=statSync(path);if(!stat.isFile()||stat.size<1||stat.size>maxBytes) fail("badFile");return readFileSync(path);};
const knownErrors=new Set(["badCases","badFixture","sourceDrift","badSelection","badCandidate","selectionDrift","badRoster","badFile"]);
export function runCLI(argv,read=readLocal) {
  const [action,...args]=argv;
  if(action==="--help"&&!args.length) return {code:0,output:usage};
  try {
    if(["produce","coverage"].includes(action)&&args.length===1) {
      const r=buildV2Method(read(args[0]));
      return {code:0,output:JSON.stringify(action==="produce"?r.method:r.coverage)};
    }
    if(action==="check-selection"&&args.length===3)
      return {code:0,output:JSON.stringify(checkOperatorSelection(...args.map(name=>read(name))))};
    return {code:2,output:usage};
  } catch(error) {return {code:1,output:knownErrors.has(error?.message)?error.message:"adapterFailed"};}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const r=runCLI(process.argv.slice(2));(r.code===0?process.stdout:process.stderr).write(r.output+"\n");process.exitCode=r.code;
}
