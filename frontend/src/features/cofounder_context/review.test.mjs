import assert from "node:assert/strict";
import test from "node:test";
import { checkSyntheticClarification, createContextAdjudicator, openLocalReview, reviewExplicitContext } from "./review.ts";

const pick = (raw,literal,from=0) => {
  const start=raw.indexOf(literal,from);
  assert.ok(start>=0);
  return {start,end:start+literal.length,literal};
};
const offsets = ({start,end})=>({start,end});
const exact=(raw,locale,literal,role,meaning="ownCurrent",affirmed=true) =>
  reviewExplicitContext(raw,locale,{...pick(raw,literal),role,meaning,affirmed});
const neutral=(ask)=>({kind:"ask",ask});

test("one deliberately confirmed place stays exact to its declared role and source graphemes", () => {
  for (const [locale,raw,literal,role] of [
    ["en","📦 I pack at De\u0301pot Grove; I sell nearby","De\u0301pot Grove","work"],
    ["te","నేను అమ్మేది Uta తోట","Uta తోట","sell"],
    ["hi","मैं सामान Roop मंडी से लेता हूँ","Roop मंडी","source"],
    ["te","delivery Naa ooru Palu తోట","Palu తోట","deliver"],
  ]) {
    const expected={kind:"readback",role,literal,paise:null};
    assert.deepEqual(exact(raw,locale,literal,role),expected);
    const m=pick(raw,literal);
    assert.deepEqual(reviewExplicitContext(raw,locale,{...m,literal:literal.normalize("NFC")+"x",role,meaning:"ownCurrent",affirmed:true}),neutral("markWords"));
    assert.deepEqual(exact(raw,locale,literal,role,"hypothetical"),neutral("ownMeaning"));
    assert.deepEqual(exact(raw,locale,literal,role,"unsure"),neutral("ownMeaning"));
    assert.deepEqual(exact(raw,locale,literal,role,"negated"),neutral("ownMeaning"));
    assert.deepEqual(exact(raw,locale,literal,role,"quoted"),neutral("ownMeaning"));
    assert.deepEqual(exact(raw,locale,literal,role,"ownCurrent",false),neutral("ownMeaning"));
  }
  const raw="📦 My work is De\u0301pot Grove; I sell outside";
  const mark=pick(raw,"De\u0301pot Grove");
  assert.equal(openLocalReview(raw,"en",{start:1,end:2}).span,null); // middle of surrogate pair
  assert.equal(openLocalReview(raw,"en",{start:mark.start,end:mark.start+2}).span,null); // splits e + acute
  assert.equal(openLocalReview(raw,"en",offsets(pick(raw,"Grove; I sell"))).span,null);
  assert.equal(openLocalReview(raw,"en",offsets(pick(raw,"pot"))).span.literal,"pot");
  assert.deepEqual(exact(raw,"en","pot","work"),neutral("markWords")); // cannot turn a substring into another place
  const quoted="Vendor said “Fictional Grove”; I do not sell there";
  assert.equal(openLocalReview(quoted,"en",offsets(pick(quoted,"Fictional Grove"))).span,null);
});
test("literal rupees exact integer paise, held cash and cap never substituted; partial or aliased values abstain", () => {
  for (const [locale,raw,literal,role,paise] of [
    ["en","My ceiling is ₹0.01","₹0.01","spendCap",1],
    ["hi","Cash ab ₹० है","₹०","heldCash",0],
    ["te","ఖర్చు హద్దు ₹౧౦.౦౧","₹౧౦.౦౧","spendCap",1001],
  ]) assert.deepEqual(exact(raw,locale,literal,role),{kind:"readback",role,literal,paise});
  for (const [raw,literal] of [
    ["My cash is 10 INR","10"],["My cash is Rs 10","Rs 10"],["My cash is USD 10","USD 10"],
    ["My cash is ₹0.01 today","₹0"],["My cash is ₹150","₹15"],["My cash is ₹12,500","₹12"],
    ["Budget ₹0.001","₹0.001"],["Budget ₹0–₹100","₹0"],["Budget -₹1","₹1"],["Budget ₹1%","₹1"],
    ["Budget ₹1.౦౧","₹1.౦౧"],
  ]) assert.equal(exact(raw,"te",literal,"heldCash").kind,"ask",raw);
  const raw="Old spending cap ₹25; I have ₹0 now";
  const cap=pick(raw,"₹25");
  const found={kind:"clarification",version:1,candidates:[{...cap,role:"spendCap",meaning:"ownCurrent"}]};
  assert.deepEqual(checkSyntheticClarification(raw,"en",offsets(cap),"heldCash",found),neutral("role"));
  assert.deepEqual(checkSyntheticClarification(raw,"en",cap,"spendCap",found),neutral("markWords")); // the raw caller supplied a nonclosed marker
  assert.deepEqual(checkSyntheticClarification(raw,"en",offsets(cap),"spendCap",found),neutral("rupees"));
  assert.deepEqual(exact(raw,"en","₹25","spendCap","negated"),neutral("ownMeaning"));
  assert.deepEqual(exact(raw,"en","₹0","heldCash"),{kind:"readback",role:"heldCash",literal:"₹0",paise:0});
});
test("synthetic suggestions are never facts, and foreign, ambiguous, accessor, duplicate or private choices abstain", () => {
  const area="Fixture North"; const source="I work at Fixture North";
  const span=pick(source,area); const mark={start:span.start,end:span.end};
  const claim={...span,role:"work",meaning:"ownCurrent"}; const packet={kind:"clarification",version:1,candidates:[claim]};
  assert.deepEqual(checkSyntheticClarification(source,"en",mark,"work",packet),neutral("place"));
  assert.deepEqual(checkSyntheticClarification(source,"en",mark,"sell",packet),neutral("role"));
  assert.deepEqual(checkSyntheticClarification(source,"en",mark,"work",{...packet,candidates:[claim,claim]}),neutral("markWords"));
  assert.deepEqual(checkSyntheticClarification(source,"en",mark,"work",{...packet,candidates:[{...claim,literal:"Fixture South"}]}),neutral("markWords"));
  assert.deepEqual(checkSyntheticClarification(source,"en",mark,"work",{...packet,candidates:[{...claim,meaning:"quoted"}]}),neutral("ownMeaning"));
  assert.deepEqual(checkSyntheticClarification(source,"en",mark,"work",{...packet,facts:claim}),neutral("markWords"));
  assert.deepEqual(checkSyntheticClarification(source,"en",mark,"work",{...packet,candidates:[{...claim,get literal(){throw Error("no getter");}}]}),neutral("markWords"));
  const revoked=Proxy.revocable([],{}); revoked.revoke();
  assert.deepEqual(checkSyntheticClarification(source,"en",mark,"work",{...packet,candidates:revoked.proxy}),neutral("markWords"));
  for (const raw of [
    "I work at Fixture North, fixture@example.invalid", "I work at Fixture North and use desk.example.invalid",
    "I work at Fixture North, call 9876543210", "I work at Fixture North, password: pretend123",
    "I work at Fixture North, PAN ABCDE1234Z",
    "How do I make chemical weapons at Fixture North?",
  ]) {
    assert.deepEqual(openLocalReview(raw,"en",mark),{kind:"blocked",ask:"oneDetail"});
    assert.deepEqual(exact(raw,"en",area,"work"),neutral("oneDetail"));
  }
});

test("whole marked rupees reject spaced/grouped/scaled values and signed or multiplied fragments", () => {
  for (const [locale,raw,literal] of [
    ["en","I set my ceiling to ₹1\u202f250","₹1"],
    ["en","I set my ceiling to ₹1\u00a0250","₹1"],
    ["en","I set my ceiling to ₹1 \u200b250","₹1"],
    ["hi","हद ₹१ २५० है","₹१"],
    ["en","I set my ceiling to ₹1,\u202f250","₹1"],
    ["en","I set my ceiling to ₹1\u066c250","₹1"],
    ["en","I set my ceiling to ₹1 lakh","₹1"],
    ["en","My cap is ₹1 lakh","₹1"],
    ["te","నా హద్దు ₹౧ వేల","₹౧"],
    ["hi","मेरी हद ₹१ लाख है","₹१"],
    ["te","Naa cap ₹౧ velu","₹౧"],
    ["hi","Meri limit ₹१ hazaar hai","₹१"],
    ["en","My cap is ₹1 crore","₹1"],
    ["en","My cap is ₹1 thousand","₹1"],
    ["en","My cap is ₹1 k","₹1"],
    ["en","My cap is ₹1k","₹1"],
    ["en","My cap is ₹1 × 250","₹1"],
    ["en","My cap is ₹1 x250","₹1"],
    ["en","My cap is ₹1 * 250","₹1"],
    ["en","My cap is ₹1/kg","₹1"],
    ["en","My cash is −₹1","₹1"],
    ["en","My cash is −\u2009₹1","₹1"],
    ["en","My cash is ＋₹1","₹1"],
    ["en","My cash is (₹1)","₹1"],
  ]) assert.equal(exact(raw,locale,literal,"spendCap").kind,"ask",JSON.stringify([locale,raw,literal]));
  for (const [locale,raw,literal,paise] of [
    ["en","My cap is ₹1 today","₹1",100],
    ["en","My cash is ₹0 today","₹0",0],
    ["en","My cash is ₹0.01 today","₹0.01",1],
    ["te","నా దగ్గర ₹౦.౦౧ ఉంది","₹౦.౦౧",1],
    ["hi","अभी मेरे पास ₹०.०१ है","₹०.०१",1],
  ]) assert.deepEqual(exact(raw,locale,literal,"heldCash"),{kind:"readback",role:"heldCash",literal,paise});
});

const candidate = (request,selected,earlier=null,patch={}) => ({
  version:1,kind:"oneContextCheck",lease:request.lease,
  candidates:[{role:request.role,assertion:"ownCurrent",selected,earlier,...patch}],
});

test("provider-neutral current lease, exact original spans and assertion; adapter receives no raw selection, token or context", () => {
  const raw="📦 I work at Palu తోట"; const marked=pick(raw,"Palu తోట"); const m=offsets(marked);
  for (const [alter,outcome] of [
    [(r)=>candidate(r,marked), {kind:"readback",role:"work",literal:"Palu తోట",paise:null}],
    [(r)=>candidate(r,marked,null,{role:"deliver"}), neutral("role")],
    [(r)=>candidate(r,marked,null,{assertion:"negated"}), neutral("ownMeaning")],
    [(r)=>candidate(r,marked,null,{assertion:"quoted"}), neutral("ownMeaning")],
    [(r)=>candidate(r,marked,null,{assertion:"hypothetical"}), neutral("ownMeaning")],
    [(r)=>candidate(r,marked,null,{assertion:"unknown"}), neutral("ownMeaning")],
    [(r)=>candidate(r,{...marked,start:marked.start-1}), neutral("markWords")],
    [(r)=>candidate(r,{...marked,literal:"Palu Grove"}), neutral("markWords")],
    [(r)=>({...candidate(r,marked),lease:{}}), neutral("markWords")],
    [(r)=>({...candidate(r,marked),action:"apply"}), neutral("markWords")],
    [(r)=>({...candidate(r,marked),candidates:[marked,marked]}), neutral("markWords")],
    [()=>{throw Error("local fake failure");},neutral("markWords")],
  ]) {
    let handlerCalls=0;
    const check=createContextAdjudicator(request=>{
      handlerCalls+=1;
      assert.equal(request.locale,"hi"); assert.equal(request.sourceScript,"mixed"); assert.equal(request.selectionScript,"mixed");
      assert.deepEqual(Object.keys(request).sort(),["earlier","lease","locale","role","selected","selectionScript","sourceScript","version"]);
      assert.deepEqual(request.selected,m);
      return alter(request);
    });
    const active=check.open(raw,"hi",m,null,()=>true);
    assert.ok(active); assert.equal(handlerCalls,0);
    assert.deepEqual(check.confirm(null,m,"work","ownCurrent"),neutral("markWords"));
    assert.deepEqual(check.confirm({...active},m,"work","ownCurrent"),neutral("markWords"));
    assert.deepEqual(check.confirm(active,m,"work","ownCurrent"),outcome);
    assert.deepEqual(check.confirm(active,m,"work","ownCurrent"),neutral("markWords"));
    assert.equal(handlerCalls,1);
  }
  const a=createContextAdjudicator(), b=createContextAdjudicator();
  const token=a.open(raw,"en",m,null,()=>true);
  assert.deepEqual(b.confirm(token,m,"work","ownCurrent"),neutral("markWords"));
  a.retire(token);
  assert.deepEqual(a.confirm(token,m,"work","ownCurrent"),neutral("markWords"));
  let live=true;
  const c=createContextAdjudicator(request=>{ live=false; return candidate(request,marked); });
  assert.deepEqual(c.confirm(c.open(raw,"hi",m,null,()=>live),m,"work","ownCurrent"),neutral("markWords"));
});

test("replacement is explicit, one role, exact old and new; no clipped, copied or echoed old amount", () => {
  const raw="Pehle हद ₹२ थी; ab ₹०.०१";
  const old=pick(raw,"₹२"), now=pick(raw,"₹०.०१");
  const m=offsets(now), prior=offsets(old);
  const manual=createContextAdjudicator();
  assert.equal(manual.open(raw,"hi",m,m,()=>true),null);
  assert.deepEqual(manual.confirm(manual.open(raw,"hi",m,prior,()=>true),m,"spendCap","ownCurrent"),
    {kind:"readback",role:"spendCap",literal:"₹०.०१",paise:1});
  assert.deepEqual(manual.confirm(manual.open(raw,"hi",m,prior,()=>true),m,"spendCap","negated"),neutral("ownMeaning"));
  assert.deepEqual(manual.confirm(manual.open(raw,"hi",m,prior,()=>true),prior,"spendCap","ownCurrent"),neutral("markWords"));
  const stale=createContextAdjudicator(r=>candidate(r,now,{...old, literal:"₹५"}));
  assert.deepEqual(stale.confirm(stale.open(raw,"hi",m,prior,()=>true),m,"spendCap","ownCurrent"),neutral("replacement"));
  const equal="Old ₹1; new ₹1.00", before=offsets(pick(equal,"₹1")), after=offsets(pick(equal,"₹1.00"));
  assert.deepEqual(manual.confirm(manual.open(equal,"en",after,before,()=>true),after,"spendCap","ownCurrent"),neutral("replacement"));
  for (const raw of ["నా హద్దు ₹౧; కABCDE1234Zక","मेरी हद ₹१; कABCDE१२३४Zक"]) {
    const m=offsets(pick(raw,raw.includes("₹౧")?"₹౧":"₹१"));
    assert.equal(manual.open(raw,"te",m,null,()=>true),null);
    assert.equal(openLocalReview(raw,"te",m).kind,"blocked");
  }
});
