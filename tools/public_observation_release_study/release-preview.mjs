import {createHash} from "node:crypto";
import {readFileSync,statSync} from "node:fs";
import {pathToFileURL} from "node:url";

// Private local synthetic preview only. These are not approvals, real
// observations, a trusted reader, or a promotion/projection implementation.
const scopeKeys=["market","sellingSite","channel","commodity","form","variety","grade"];
const maxRows=240,maxBytes=1024*1024;
const releaseVersion="public-observation-fixture-release-v1";
const catalogVersion="public-observation-fixture-authority-v1";
const candidateVersion="public-observation-fixture-preview-v1";
const reserved=/\b(?:unknown|unresolved|unspecified|pending|default|none|any)\b/u;
const code=v=>typeof v==="string"&&v.length<=52&&/^fx-[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(v)&&!reserved.test(v);
const positive=(x,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=1&&x<=max;
const shape=(o,keys)=>o!==null&&typeof o==="object"&&Object.getPrototypeOf(o)===Object.prototype&&
  Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(o,k)??{},"value"));
const own=(o,k)=>Object.hasOwn(o,k);
const list=(a,min,max)=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&a.length>=min&&a.length<=max&&
  Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>own(Object.getOwnPropertyDescriptor(a,String(i))??{},"value")).every(Boolean);
const immutable=o=>{if(o&&typeof o==="object"){Object.values(o).forEach(immutable);Object.freeze(o);}return o;};
const fail=why=>{throw new Error(why);};
const pin=p=>shape(p,["ref","revision"])&&code(p.ref)&&positive(p.revision);
const samePin=(a,b)=>a.ref===b.ref&&a.revision===b.revision;
const sameNullablePin=(a,b)=>a===null&&b===null||a!==null&&b!==null&&samePin(a,b);
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/u.test(v);
const stamp=s=>shape(s,["pin","fingerprint"])&&pin(s.pin)&&hex(s.fingerprint);
const sameStamp=(a,b)=>samePin(a.pin,b.pin)&&a.fingerprint===b.fingerprint;
const pinKey=p=>p.ref+":"+p.revision;
// Canonical semantic bytes of these bounded JSON fixtures. Object-key order
// alone is not content drift; full inventories and exact row metadata are.
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":
  x!==null&&typeof x==="object"?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":
  JSON.stringify(x);
const digest=x=>createHash("sha256").update(canonical(x),"utf8").digest("hex");
const scopeIdentity=x=>canonical(x);
const subjectIdentity=({denominator,appliesTo,...observed})=>canonical(observed);
const st=(value)=>({pin:{ref:value.pin.ref,revision:value.pin.revision},fingerprint:digest(value)});

function day(v) {
  if(typeof v!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(v)) return false;
  const [y,m,d]=v.split("-").map(Number);
  return y>0&&m>=1&&m<=12&&d>=1&&d<=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
}
const measures=m=>shape(m,["quantity","unit"])&&positive(m.quantity,500)&&code(m.unit);
const window=w=>shape(w,["ref","reviewer","reviewedOn","reviewBy"])&&code(w.ref)&&code(w.reviewer)&&
  day(w.reviewedOn)&&day(w.reviewBy)&&w.reviewedOn<=w.reviewBy;
const scopeHead=s=>scopeKeys.every(k=>code(s[k]));
function scopeValid(s) {
  return shape(s,["role","kind","currency",...scopeKeys,"tradeDay","statistic","denominator","appliesTo"])&&
    s.role==="sell"&&s.kind==="historicalWholesaleObservation"&&s.currency==="INR"&&scopeHead(s)&&day(s.tradeDay)&&
    ["minimum","maximum","modal"].includes(s.statistic)&&measures(s.denominator)&&measures(s.appliesTo)&&
    s.denominator.unit===s.appliesTo.unit;
}
function catalog(input) {
  if(!shape(input,["version","synthetic","pin","releaseReviewer","authorities"])||input.version!==catalogVersion||
     input.synthetic!==true||!pin(input.pin)||!code(input.releaseReviewer)||!list(input.authorities,1,32)) fail("invalidCatalog");
  const entries=new Map(), scopes=new Set();
  for(const row of input.authorities) {
    if(!shape(row,["ref","publisher","reviewer","scope","reuseRef","validFrom","validThrough"])||
       ![row.ref,row.publisher,row.reviewer,row.reuseRef].every(code)||row.reviewer===input.releaseReviewer||
       !shape(row.scope,scopeKeys)||!scopeHead(row.scope)||!day(row.validFrom)||!day(row.validThrough)||
       row.validFrom>row.validThrough||entries.has(row.ref)) fail("invalidCatalog");
    const publisherScope=canonical([row.publisher,row.scope]);
    if(scopes.has(publisherScope)) fail("duplicateAuthorityScope");
    scopes.add(publisherScope);
    entries.set(row.ref,row);
  }
  return {entries,catalogStamp:st(input),releaseReviewer:input.releaseReviewer};
}
export const catalogFingerprint=input=>immutable(catalog(input).catalogStamp);

function recorded(row,release,catalogue) {
  if(!shape(row,["state","pin","supersedes","scope","source","reuse","review"])||
     !scopeValid(row.scope)||!window(row.review)) fail("invalidObservation");
  const {source,reuse,scope,review}=row;
  if(!shape(source,["publisher","document","authority","locator","publishedOn"])||
     ![source.publisher,source.document,source.authority].every(code)||!day(source.publishedOn)||
     source.locator!=="https://"+source.publisher+".invalid/records/"+source.document+"#"+row.pin.ref) fail("invalidSourceLocator");
  const authority=catalogue.entries.get(source.authority);
  if(!authority||authority.publisher!==source.publisher||authority.reviewer!==review.reviewer||
     scopeKeys.some(k=>authority.scope[k]!==scope[k])) fail("unknownOrMismatchedAuthority");
  if(!shape(reuse,["state","ref","locator","checkedOn","validThrough"])||reuse.state!=="documentedFixtureUse"||
     reuse.ref!==authority.reuseRef||reuse.locator!=="https://"+source.publisher+".invalid/rights/"+reuse.ref||
     !day(reuse.checkedOn)||!day(reuse.validThrough)||reuse.checkedOn>review.reviewedOn||
     reuse.validThrough<review.reviewedOn) fail("invalidReuse");
  if(scope.tradeDay>source.publishedOn||source.publishedOn>review.reviewedOn||review.reviewedOn>release.publishedOn||
     reuse.checkedOn<authority.validFrom||review.reviewedOn>authority.validThrough) fail("invalidObservationDates");
  return {key:scopeIdentity(scope),subjectKey:subjectIdentity(scope),date:review.reviewedOn,
    ends:[review.reviewBy,reuse.validThrough,authority.validThrough]};
}
function withdrawal(row,release,catalogue) {
  if(!shape(row,["state","pin","supersedes","withdrawal"])) fail("invalidWithdrawal");
  const w=row.withdrawal;
  if(!shape(w,["ref","reviewer","recordedOn","effectiveOn","reason"])||!code(w.ref)||w.reviewer!==catalogue.releaseReviewer||
     !day(w.recordedOn)||!day(w.effectiveOn)||w.recordedOn>w.effectiveOn||w.effectiveOn>release.publishedOn||
     !["originalWithdrawn","reuseEnded","scopeInvalid","correctionUnavailable"].includes(w.reason)) fail("invalidWithdrawal");
  return w.effectiveOn;
}
function inventory(release,catalogue) {
  if(!shape(release,["version","synthetic","state","pin","parent","catalog","publishedOn","review","records"])||
     release.version!==releaseVersion||release.synthetic!==true||release.state!=="reviewedFixtureCandidate"||!pin(release.pin)||
     !(release.parent===null||stamp(release.parent))||!stamp(release.catalog)||!sameStamp(release.catalog,catalogue.catalogStamp)||
     !day(release.publishedOn)||!window(release.review)||release.review.reviewer!==catalogue.releaseReviewer||
     release.publishedOn>release.review.reviewedOn||!list(release.records,1,maxRows)) fail("invalidRelease");
  if((release.pin.revision===1)!==(release.parent===null) || release.parent&&
     (release.parent.pin.ref!==release.pin.ref||release.parent.pin.revision+1!==release.pin.revision)) fail("invalidReleaseParent");
  const exact=new Map(), families=new Map(), reviewRefs=new Set([release.review.ref]);
  for(const row of release.records) {
    if(row===null||typeof row!=="object"||!own(Object.getOwnPropertyDescriptor(row,"pin")??{},"value")||
       !own(Object.getOwnPropertyDescriptor(row,"state")??{},"value")||!pin(row.pin)) fail("invalidRecord");
    const key=pinKey(row.pin);
    if(exact.has(key)) fail("duplicateRecordRevision");
    const meta=row.state==="reviewedCandidate"?recorded(row,release,catalogue):
      row.state==="withdrawal"?{date:withdrawal(row,release,catalogue)}:fail("invalidRecordState");
    const reviewRef=row.state==="reviewedCandidate"?row.review.ref:row.withdrawal.ref;
    if(reviewRefs.has(reviewRef)) fail("duplicateReviewReference");
    reviewRefs.add(reviewRef);
    const entry={row,meta};
    exact.set(key,entry);
    if(!families.has(row.pin.ref)) families.set(row.pin.ref,[]);
    families.get(row.pin.ref).push(entry);
  }
  const subjects=new Map(), latest=[];
  for(const [ref,group] of families) {
    group.sort((a,b)=>a.row.pin.revision-b.row.pin.revision);
    let previous=null, subject=null,subjectKey=null,publisher=null,authority=null;
    for(const entry of group) {
      const {row,meta}=entry;
      if(row.pin.revision!==(previous===null?1:previous.row.pin.revision+1)||
         (row.supersedes!==null&&!pin(row.supersedes))||
         !sameNullablePin(row.supersedes,previous?.row.pin??null)) fail("brokenObservationLineage");
      if(previous&&previous.row.state==="withdrawal") fail("withdrawalCannotRevive");
      if(previous&&meta.date<previous.meta.date) fail("observationDateRegression");
      if(row.state==="withdrawal") {
        if(previous===null||row.withdrawal.recordedOn<previous.meta.date) fail("withdrawalWithoutObservation");
      } else {
        if(subject!==null&&(subject!==meta.key||publisher!==row.source.publisher||authority!==row.source.authority))
          fail("observationScopeOrOriginChanged");
        subject=meta.key;subjectKey=meta.subjectKey;publisher=row.source.publisher;authority=row.source.authority;
      }
      previous=entry;
    }
    // The input has no independently verified original row identity. Editing
    // either measure cannot establish a second subject or reopen a retired
    // one. Full measures still remain exact in scope checks; no conversion.
    if(subjects.has(subjectKey)&&subjects.get(subjectKey)!==ref) fail("duplicateOrRetiredObservationScope");
    subjects.set(subjectKey,ref);
    latest.push(previous);
  }
  return {exact,latest,releaseStamp:st(release)};
}

const held=reason=>immutable({status:"withheld",reason,requiresRealStewardAndSource:true});
export function inspectReleaseCandidate(input) {
  try {
    if(!shape(input,["version","synthetic","asOf","catalog","previous","expectedPrevious","candidate"])||
       input.version!==candidateVersion||input.synthetic!==true||!day(input.asOf)) fail("invalidFixture");
    const c=catalog(input.catalog);
    const next=inventory(input.candidate,c), release=input.candidate, today=input.asOf;
    if(release.review.reviewedOn>today||today>release.review.reviewBy) fail("releaseReviewNotCurrent");
    if(input.previous===null) {
      if(input.expectedPrevious!==null||release.pin.revision!==1||release.parent!==null) fail("missingPinnedPredecessor");
      // Bootstrap may propose one start per family, not fabricate an earlier
      // release's lifecycle, withdrawal or revised audit history.
      if([...next.exact.values()].some(({row})=>row.pin.revision!==1)) fail("bootstrapCannotImportHistory");
    } else {
      if(!stamp(input.expectedPrevious)||release.parent===null) fail("missingPinnedPredecessor");
      const old=inventory(input.previous,c);
      if(!sameStamp(old.releaseStamp,input.expectedPrevious)||!sameStamp(release.parent,input.expectedPrevious))
        fail("predecessorStampMismatch");
      if(release.publishedOn<input.previous.publishedOn||release.review.reviewedOn<input.previous.review.reviewedOn||
         release.review.ref===input.previous.review.ref) fail("releaseChronology");
      for(const [key,entry] of old.exact) {
        const retained=next.exact.get(key);
        if(!retained||canonical(entry.row)!==canonical(retained.row)) fail("immutableHistoryChanged");
      }
      // A newly introduced lifecycle entry cannot be backdated into an
      // already reviewed predecessor snapshot.
      for(const [key,entry] of next.exact) if(!old.exact.has(key)) {
        const event=entry.row.state==="withdrawal"?entry.row.withdrawal.recordedOn:entry.meta.date;
        if(event<input.previous.review.reviewedOn) fail("backdatedLifecycleEntry");
      }
    }
    const counts={retainedEntries:next.exact.size,families:next.latest.length,currentMetadata:0,expiredMetadata:0,nonHistoricalMetadata:0,withdrawnFamilies:0};
    for(const last of next.latest) {
      if(last.row.state==="withdrawal"){counts.withdrawnFamilies++;continue;}
      if(last.row.scope.tradeDay>=today){counts.nonHistoricalMetadata++;continue;}
      if(last.meta.ends.some(end=>end<today)){counts.expiredMetadata++;continue;}
      counts.currentMetadata++;
    }
    return immutable({status:"syntheticMetadataOnly",reason:null,counts,fixtureStamp:next.releaseStamp,
      requiresRealStewardAndSource:true});
  } catch(error) {
    return held(error instanceof Error&&reasonCodes.has(error.message)?error.message:"invalidFixture");
  }
}
const reasonCodes=new Set(["invalidCatalog","duplicateAuthorityScope","invalidObservation","invalidSourceLocator","unknownOrMismatchedAuthority",
  "invalidReuse","invalidObservationDates","invalidWithdrawal","invalidRelease","invalidReleaseParent","invalidRecord",
  "duplicateRecordRevision","invalidRecordState","duplicateReviewReference","brokenObservationLineage",
  "withdrawalCannotRevive","observationDateRegression","withdrawalWithoutObservation","observationScopeOrOriginChanged",
  "duplicateOrRetiredObservationScope","invalidFixture","releaseReviewNotCurrent","missingPinnedPredecessor",
  "bootstrapCannotImportHistory","predecessorStampMismatch","releaseChronology","immutableHistoryChanged","backdatedLifecycleEntry"]);
const usage="usage: node release-preview.mjs inspect synthetic-review-request.json";
const readLocal=path=>{const stat=statSync(path);if(!stat.isFile()||stat.size<1||stat.size>maxBytes)fail("invalidFixture");return readFileSync(path);};
export function runCLI(argv,read=readLocal) {
  if(argv.length===1&&argv[0]==="--help") return {code:0,output:usage};
  if(argv.length!==2||argv[0]!=="inspect") return {code:2,output:usage};
  try {
    const bytes=read(argv[1]);
    if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>maxBytes) fail("invalidFixture");
    const raw=JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes));
    const result=inspectReleaseCandidate(raw);
    return {code:result.status==="syntheticMetadataOnly"?0:1,output:JSON.stringify(result)};
  } catch {return {code:1,output:JSON.stringify(held("invalidFixture"))};}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const result=runCLI(process.argv.slice(2));(result.code===0?process.stdout:process.stderr).write(result.output+"\n");
  process.exitCode=result.code;
}
