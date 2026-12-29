import assert from "node:assert/strict";
import test from "node:test";
import { createFounderTurnReviewer, founderTurnRoles } from "./founderTurnReview.ts";

const mark=(raw,literal,from=0)=>{
  const start=raw.indexOf(literal,from);assert.ok(start>=0, "synthetic literal missing");
  return {start,end:start+literal.length};
};
const claim=(raw,literal,kind,role,value=null,more={})=>({
  kind,role,status:"current",span:mark(raw,literal),literal,value,replaces:null,...more,
});
const packet=claims=>({
  id:"synthetic-local-01",script:"mixed",intent:"discover",resolution:"propose_review",claims,
  clarification:null,v2:null,evidence:"noneAdmitted",action_authorized:false,
});
function prepare(raw,locale,claims,modify=x=>x,current=()=>true){
  const r=createFounderTurnReviewer();const lease=r.open(raw,locale,current);
  assert.ok(lease);const req=r.request(lease);assert.deepEqual(req,{version:1,lease,locale});
  assert.equal(r.request(lease),null);
  const result=r.check(lease,{version:1,lease,candidate:modify(packet(claims))});
  return {r,lease,result};
}
const choice=(item,more={})=>({role:item.role,meaning:"ownCurrent",affirmed:true,unit:null,
  earlierMark:null,replacementAffirmed:false,...more});
function confirm(f,item,modify={},m=item.mark){
  return f.r.confirm(f.lease,item.token,m,choice(item,modify));
}
const noClaim=(f)=>assert.ok(f.result.kind==="hold"||f.result.kind==="markWords");
const privateValue=(r,role,literal,value,replaced=false)=>assert.deepEqual(r,{kind:"readback",role,literal,value,replaced});

test("several exact own claims stay independent; candidate cannot produce readback or infer another role",()=>{
  const raw="I make products in Cedar Grove; sell at Birch Market; spending cap ₹100.01; cash ₹0; time 2 hours";
  const rows=[claim(raw,"Cedar Grove","place","work"),claim(raw,"Birch Market","place","sell"),
    claim(raw,"₹100.01","money","budget_cap",{paise:"10001"}),claim(raw,"₹0","money","available_cash",{paise:"0"}),
    claim(raw,"2 hours","time","available_time",{minutes:"120"})];
  const f=prepare(raw,"en",rows);
  assert.equal(f.result.kind,"needsReview");assert.equal(f.result.items.length,5);assert.equal(f.result.heldCount,0);
  for(const item of f.result.items){
    assert.deepEqual(Object.keys(item).sort(),["earlier","kind","literal","mark","role","token"].sort());
    assert.ok(Object.isFrozen(item)&&Object.isFrozen(item.mark));assert.equal(item.earlier,null);
  }
  const [work,sell,cap,cash,time]=f.result.items;
  assert.equal(confirm(f,work,{role:"sell"}).ask,"role");
  assert.equal(confirm(f,work).kind,"ask"); // Consumed even rejected.
  privateValue(confirm(f,sell),"sell","Birch Market",null);
  privateValue(confirm(f,cap),"budget_cap","₹100.01",{paise:10001});
  privateValue(confirm(f,cash),"available_cash","₹0",{paise:0});
  privateValue(confirm(f,time,{unit:"hours"}),"available_time","2 hours",{minutes:120});
  assert.equal(f.r.check(f.lease,{version:1,lease:f.lease,candidate:packet(rows)}).kind,"hold");
});

test("three scripts exact native money and explicit integer native/roman durations",()=>{
  for(const [locale,raw,money,time,paise,minutes,unit] of [
    ["te","నేను ఇంటి ఆహారం చేస్తాను; ఖర్చు ₹౧౨.౦౫; సమయం ౩ గంటలు","₹౧౨.౦౫","౩ గంటలు",1205,180,"hours"],
    ["hi","मैं खाना बनाती हूँ; खर्च ₹१२.०५; समय १५ मिनट","₹१२.०५","१५ मिनट",1205,15,"minutes"],
    ["en","I make paper bags; cost ₹1.01; time 3 gantalu","₹1.01","3 gantalu",101,180,"hours"],
    ["en","I sell snacks; cash ₹0; available 0 min","₹0","0 min",0,0,"minutes"],
  ]){
    const f=prepare(raw,locale,[claim(raw,money,"money","cost_quote",{paise:String(paise)}),
      claim(raw,time,"time","available_time",{minutes:String(minutes)})]);
    assert.equal(f.result.kind,"needsReview",raw);
    assert.equal(f.result.items.length,2,raw);
    privateValue(confirm(f,f.result.items[0]),"cost_quote",money,{paise});
    privateValue(confirm(f,f.result.items[1],{unit}),"available_time",time,{minutes});
  }
});

test("closed text role kinds keep literal, not evidence, conversion or action",()=>{
  const raw="I plan paper bags; skill sewing; education college; experience packing; tool scissors; material cloth; help neighbour; buyers ask for handles";
  const pairs=[["paper bags","idea","business_idea"],["sewing","skill","skill"],["college","skill","education"],["packing","skill","experience"],
    ["scissors","asset","tool"],["cloth","asset","material"],["neighbour","asset","help"],["ask for handles","customer","buyer_observation"]];
  const f=prepare(raw,"en",pairs.map(([literal,kind,role])=>claim(raw,literal,kind,role)));
  assert.equal(f.result.kind,"needsReview");assert.equal(f.result.items.length,8);
  for(const item of f.result.items)privateValue(confirm(f,item),item.role,item.literal,null);
});

test("noncurrent/unknown or contradicted claims never become reviewable facts",()=>{
  const raw="I run a kitchen; budget ₹25";
  for(const status of ["negated","quoted","hypothetical","superseded","unknown"])
    noClaim(prepare(raw,"en",[claim(raw,"₹25","money","budget_cap",{paise:"2500"},{status})]));
  noClaim(prepare(raw,"en",[claim(raw,"₹25","money","unknown",{paise:"2500"})]));
  for(const [locale,x,literal,kind,role,value] of [
    ["en","I make bread; cash is not ₹10","₹10","money","available_cash",{paise:"1000"}],
    ["hi","मेरी दुकान का पैसा ₹१० नहीं","₹१०","money","available_cash",{paise:"1000"}],
    ["te","నేను అమ్ముతాను; ఖర్చు ₹౧౦ కాదు","₹౧౦","money","budget_cap",{paise:"1000"}],
    ["en","I work in maybe Cedar Grove","Cedar Grove","place","work",null],
    ["en",'Vendor said "Cedar Grove"; I work elsewhere',"Cedar Grove","place","work",null],
  ])noClaim(prepare(x,locale,[claim(x,literal,kind,role,value)]));
});

test("Roman/native cash denial and uncertainty hold a mistaken current proposal; positive current cash is still reviewable",()=>{
  const denied=[
    ["te","Naaku ₹1200 kadhu"],["te","Naaku ₹1200 kaadhu"],["te","Naaku ₹1200 ledu"],
    ["te","Naaku ₹1200 ledhu"],["te","Naaku ₹1200,kadhu"],["te","నా దగ్గర ₹1200 లేదు"],
    ["hi","Mere paas ₹1200 nahin"],["hi","Mere paas nahi hai ₹1200"],["hi","मेरे पास ₹1200 नहीं हैं"],
    ["en","I do not have ₹1200"],["en","I don't have ₹1200"],
    ["te","Naaku ₹1200 cash ledhu"],["te","Naaku ₹1200 dabbu ledhu"],
    ["te","Naaku ₹1200 leedu"],["te","నా దగ్గర ₹1200 డబ్బు లేదు"],
    ["hi","Mere paas ₹1200 cash nahin hai"],["hi","मेरे पास ₹1200 रुपये नहीं हैं"],
    ["en","I have no cash, ₹1200"],["en","No, ₹1200"],
    ["hi","Nahi, ₹1200"],["te","Kadhu, ₹1200"],
  ];
  for(const [locale,raw] of denied)noClaim(prepare(raw,locale,[claim(raw,"₹1200","money","available_cash",{paise:"120000"})]));
  for(const [locale,raw] of [["te","Naaku ₹1200 unnayi"],["hi","Mere paas ₹1200 hain"],["en","I have ₹1200"],
    ["en","I have ₹1200 but no loan"],["en","I have ₹1200, no loan"],
    ["te","Naaku ₹1200 unnayi; loan vaddu"],["hi","Mere paas ₹1200 hain; loan nahi chahiye"]]){
    const f=prepare(raw,locale,[claim(raw,"₹1200","money","available_cash",{paise:"120000"})]);
    assert.equal(f.result.kind,"needsReview",raw);
    privateValue(confirm(f,f.result.items[0]),"available_cash","₹1200",{paise:120000});
  }
  for(const raw of ["telusu","tlusu","avunu","avnu","kadhu","nahin"]){
    noClaim(prepare(raw,"te",[claim(raw,raw,"skill","skill")]));
  }
  const raw="Naaku bag repair telusu";
  const known=prepare(raw,"te",[claim(raw,"bag repair","skill","skill")]);
  assert.equal(known.result.kind,"needsReview");
  privateValue(confirm(known,known.result.items[0]),"skill","bag repair",null);
});

test("Roman correction may review the new explicit value, never the denied old amount",()=>{
  const raw="Naaku ₹1200 kadhu; ippudu ₹2000";
  noClaim(prepare(raw,"te",[claim(raw,"₹1200","money","available_cash",{paise:"120000"})]));
  const old=claim(raw,"₹1200","money","available_cash",{paise:"120000"},{status:"superseded"});
  const next=claim(raw,"₹2000","money","available_cash",{paise:"200000"},{replaces:old.span});
  const f=prepare(raw,"te",[old,next]);
  assert.equal(f.result.kind,"needsReview");
  assert.equal(f.result.items.length,1);
  assert.equal(f.result.items[0].literal,"₹2000");
  assert.deepEqual(f.result.items[0].earlier,{mark:old.span,literal:"₹1200"});
  privateValue(confirm(f,f.result.items[0],{earlierMark:old.span,replacementAffirmed:true}),"available_cash","₹2000",{paise:200000},true);
});

test("money requires exact whole INR token and exact paise string; range/alias/prefix no review",()=>{
  for(const [raw,literal,value] of [
    ["I make bags; budget ₹100","₹100",{paise:"10001"}],
    ["I make bags; budget ₹100","₹100",{min_paise:"1000",max_paise:"2000"}],
    ["I make bags; budget ₹100","₹100",null],
    ["I make bags; budget 100 INR","100",{paise:"10000"}],
    ["I make bags; budget ₹10.005","₹10.005",{paise:"1000"}],
    ["I make bags; budget -₹10","₹10",{paise:"1000"}],
    ["I make bags; budget ₹10-₹20","₹10",{paise:"1000"}],
    ["I make bags; budget ₹12,000","₹12",{paise:"1200"}],
    ["I make bags; budget ₹10k","₹10",{paise:"1000"}],
    ["I make bags; budget ₹10.05","₹10",{paise:"1000"}],
    ["I make bags; budget about ₹10","₹10",{paise:"1000"}],
  ])noClaim(prepare(raw,"en",[claim(raw,literal,"money","budget_cap",value)]));
  const raw="నేను సంచులు చేస్తాను; ఖర్చు ₹౧2.౦౦";
  noClaim(prepare(raw,"te",[claim(raw,"₹౧2.౦౦","money","cost_quote",{paise:"1200"})]));
});

test("duration integer whole exact min/hour, explicit unit confirmation, no range/deadline/rounding",()=>{
  for(const [raw,literal,value,role="available_time"] of [
    ["I pack at home; available 1.5 hours","5 hours",{minutes:"300"}],
    ["I pack at home; available 1.5 hours","1.5 hours",{minutes:"90"}],
    ["I pack at home; available -2 hours","2 hours",{minutes:"120"}],
    ["I pack at home; available 1-2 hours","2 hours",{minutes:"120"}],
    ["I pack at home; available 2 hours to 4 hours","2 hours",{minutes:"120"}],
    ["I pack at home; available about 2 hours","2 hours",{minutes:"120"}],
    ["I pack at home; finish in 2 hours","2 hours",{minutes:"120"}],
    ["I pack at home; available 2 hours later","2 hours",{minutes:"120"}],
    ["I pack at home; available 2 hours 30 minutes","2 hours",{minutes:"120"}],
    ["I pack at home; available 2 hours and 30 minutes","2 hours",{minutes:"120"}],
    ["I pack at home; available 2 hours 30 minutes","30 minutes",{minutes:"30"}],
    ["I pack at home; available 2 hours","2 hours",{min_minutes:"60",max_minutes:"120"}],
    ["I pack at home; available 2 hours","2 hours",{minutes:"90"}],
    ["I pack at home; deadline 2 hours","2 hours",{minutes:"120"},"deadline"],
    ["I pack at home; available 169 hours","169 hours",{minutes:"10140"}],
  ])noClaim(prepare(raw,"en",[claim(raw,literal,"time",role,value)]));
  const raw="I pack at home; available 10080 minutes";
  const f=prepare(raw,"en",[claim(raw,"10080 minutes","time","available_time",{minutes:"10080"})]);
  assert.equal(f.result.kind,"needsReview");
  privateValue(confirm(f,f.result.items[0],{unit:"minutes"}),"available_time","10080 minutes",{minutes:10080});
  const g=prepare(raw,"en",[claim(raw,"10080 minutes","time","available_time",{minutes:"10080"})]);
  assert.equal(confirm(g,g.result.items[0],{unit:"hours"}).ask,"time");
});

test("wrong UTF16 offset yields only exact unique human mark suggestion, never item or auto-repair",()=>{
  const raw="😊 I make bread in Cedar Grove; I sell elsewhere";
  const right=mark(raw,"Cedar Grove");
  const row=claim(raw,"Cedar Grove","place","work",null,{span:{start:right.start-1,end:right.end-1}});
  const f=prepare(raw,"en",[row]);
  assert.deepEqual(f.result,{kind:"markWords",suggestions:[{mark:right,literal:"Cedar Grove"}]});
  assert.equal(f.r.confirm(f.lease,{},right,{role:"work",affirmed:true,meaning:"ownCurrent",unit:null,earlierMark:null,replacementAffirmed:false}).kind,"ask");
  const repeated="I make bread in Cedar Grove; sell at Cedar Grove";
  const m=mark(repeated,"Cedar Grove");
  assert.equal(prepare(repeated,"en",[claim(repeated,"Cedar Grove","place","work",null,{span:{start:m.start-1,end:m.end-1}})]).result.kind,"hold");
  const absent={...row,literal:"Missing Grove"};
  assert.equal(prepare(raw,"en",[absent]).result.kind,"hold");
  for(const span of [{start:-1,end:5},{start:0,end:999}, {start:1.5,end:4},{start:0,end:0}])
    assert.equal(prepare(raw,"en",[{...row,span}]).result.kind,"hold");
});

test("grapheme, quote, word-edge and whole source privacy gates always remain",()=>{
  const raw="I make bread in De\u0301pot Grove";
  const a=mark(raw,"De\u0301pot Grove");
  for(const literal of ["De","pot","pot Grove"]){
    noClaim(prepare(raw,"en",[claim(raw,literal,"place","work")]));
  }
  assert.equal(prepare(raw,"en",[claim(raw,"De\u0301pot Grove","place","work")]).result.kind,"needsReview");
  const r=createFounderTurnReviewer();
  for(const line of ["I sell in Cedar Grove; send to owner@example.invalid",
    "I make bags; Aadhaar 1234 5678 9012", "I sell from Cedar Grove; API key: synthetic_secret",
    "I make bread; https://example.invalid", "I make explosives", "I sell from Cedar Grove \ud800"]){
    assert.equal(r.open(line,"en",()=>true),null);
  }
  assert.equal(r.open("","en",()=>true),null);
  assert.equal(r.open(raw,"xx",()=>true),null);
  assert.equal(r.open(raw,"en",()=>false),null);
  assert.equal(r.open(raw,"en",()=>{throw Error("unavailable")}),null);
});

test("same-role correction requires exact earlier superseded mark and separate replacement affirmation",()=>{
  const raw="I make bags; old cap ₹20; new cap ₹30";
  const old=claim(raw,"₹20","money","budget_cap",{paise:"2000"},{status:"superseded"});
  const newer=claim(raw,"₹30","money","budget_cap",{paise:"3000"},{replaces:old.span});
  const f=prepare(raw,"en",[old,newer]);
  assert.equal(f.result.kind,"needsReview");assert.equal(f.result.items.length,1);
  const item=f.result.items[0];assert.deepEqual(item.earlier,{mark:old.span,literal:"₹20"});
  assert.equal(confirm(f,item).ask,"replacement");
  const g=prepare(raw,"en",[old,newer]);
  privateValue(confirm(g,g.result.items[0],{earlierMark:old.span,replacementAffirmed:true}),"budget_cap","₹30",{paise:3000},true);
  for(const [a,b] of [
    [{...old,status:"current"},newer],[{...old,role:"cost_quote"},newer],
    [old,{...newer,replaces:null}],[old,{...newer,replaces:newer.span}],
    [{...old,value:{paise:"999"}},newer],
  ])noClaim(prepare(raw,"en",[a,b]));
  const equal="I make bags; old cap ₹20; new cap ₹20.00";
  noClaim(prepare(equal,"en",[
    claim(equal,"₹20","money","budget_cap",{paise:"2000"},{status:"superseded"}),
    claim(equal,"₹20.00","money","budget_cap",{paise:"2000"},{replaces:mark(equal,"₹20")}),
  ]));
});

test("closed envelope, noncurrent lease, malformed claims, value shape, extra fields and no raw request",()=>{
  const raw="I make bags; work Cedar Grove; cash ₹25";
  const good=claim(raw,"Cedar Grove","place","work");
  const bads=[
    x=>({...x,raw}),x=>({...x,action_authorized:true}),x=>({...x,evidence:"verified"}),
    x=>({...x,id:"private string with spaces"}),x=>({...x,script:"invented"}),x=>({...x,intent:"pay"}),
    x=>({...x,claims:[{...good,hidden:"private"}]}),x=>({...x,claims:[{...good,role:"available_cash"}]}),
    x=>({...x,claims:[{...good,value:{paise:"2500"}}]}),
    x=>({...x,claims:[{...good,span:{...good.span,raw}}]}),
    x=>({...x,claims:Array(1)}),x=>({...x,claims:Array(9).fill(good)}),
    x=>({...x,claims:Object.assign([good],{extra:raw})}),x=>({...x,v2:{action:"go"}}),
  ];
  for(const mutate of bads)assert.equal(prepare(raw,"en",[good],mutate).result.kind,"hold");
  let getterRead=false;
  const malicious={...good};
  Object.defineProperty(malicious,"literal",{get(){getterRead=true;return "Cedar Grove";},enumerable:true});
  assert.equal(prepare(raw,"en",[malicious]).result.kind,"hold");assert.equal(getterRead,false);
  const money=claim(raw,"₹25","money","available_cash",{paise:"2500"});
  for(const value of [{paise:2500},{paise:"02500"},{paise:"2500",private:raw},{min_paise:"99",max_paise:"1"}])
    assert.equal(prepare(raw,"en",[{...money,value}]).result.kind,"hold");
  const r=createFounderTurnReviewer();const l=r.open(raw,"en",()=>true);const req=r.request(l);
  assert.deepEqual(Object.keys(req).sort(),["lease","locale","version"]);
  assert.ok(!JSON.stringify(req).includes("Cedar Grove"));assert.ok(Object.isFrozen(req));
  assert.equal(r.check(l,{version:1,lease:{},candidate:packet([good])}).kind,"hold");
  assert.equal(r.check(l,{version:1,lease:l,candidate:packet([good])}).kind,"hold");
  assert.equal(r.confirm(l,{},good.span,{}).kind,"ask");
  for(const values of Object.values(founderTurnRoles))assert.ok(Object.isFrozen(values));
});

test("no selection, currentness, same-role ambiguity, invalid V2 or closed clarification become authority",()=>{
  const raw="I make bags; work Cedar Grove; also work Birch Grove; ask buyer";
  const a=claim(raw,"Cedar Grove","place","work"),b=claim(raw,"Birch Grove","place","work");
  noClaim(prepare(raw,"en",[a,b]));
  noClaim(prepare(raw,"en",[a,{...a,role:"sell"}]));
  const f=prepare(raw,"en",[a]);const item=f.result.items[0];
  assert.equal(confirm(f,item,{affirmed:false}).ask,"ownMeaning");
  const g=prepare(raw,"en",[a]);assert.equal(confirm(g,g.result.items[0],{},b.span).ask,"markWords");
  const h=prepare(raw,"en",[a],x=>({...x,resolution:"clarify",clarification:"role"}));
  assert.deepEqual(h.result,{kind:"hold",ask:"role"});
  const v2={friction:"founder_reported_current",buyer_conversation:"unknown",observe_current_process:"unknown",
    friction_span:mark(raw,"ask buyer"),buyer_conversation_span:null,observe_current_process_span:null};
  const q=prepare(raw,"en",[a],x=>({...x,intent:"critique",v2}));
  assert.equal(q.result.kind,"needsReview");assert.ok(!("v2" in q.result));
  assert.equal(prepare(raw,"en",[a],x=>({...x,intent:"critique",v2:{...v2,friction_span:{start:1000,end:1001}}})).result.kind,"hold");
});

test("stale lease/foreign item or failed current closure never revives; per-item one-use",()=>{
  const raw="I make bags; work Cedar Grove";
  const row=claim(raw,"Cedar Grove","place","work");
  let active=true;
  const f=prepare(raw,"en",[row],x=>x,()=>active);
  active=false;
  assert.equal(confirm(f,f.result.items[0]).kind,"ask");
  active=true;assert.equal(confirm(f,f.result.items[0]).kind,"ask");
  const r=createFounderTurnReviewer(),l=r.open(raw,"en",()=>true);
  r.retire(l);assert.equal(r.request(l),null);
  assert.equal(r.check(l,{version:1,lease:l,candidate:packet([row])}).kind,"hold");
  const a=prepare(raw,"en",[row]),b=prepare(raw,"en",[row]);
  assert.equal(b.r.confirm(b.lease,a.result.items[0].token,row.span,choice(a.result.items[0])).kind,"ask");
  privateValue(confirm(b,b.result.items[0]),"work","Cedar Grove",null);
  assert.equal(confirm(b,b.result.items[0]).kind,"ask");
});

test("contradictory closed resolution and V2 reference pairs hold before issuing any item",()=>{
  const raw="I make bags; work Cedar Grove; buyer complained; ask one buyer; cannot watch process";
  const row=claim(raw,"Cedar Grove","place","work");
  const v2={friction:"founder_reported_current",buyer_conversation:"yes",observe_current_process:"no",
    friction_span:mark(raw,"buyer complained"),buyer_conversation_span:mark(raw,"ask one buyer"),
    observe_current_process_span:mark(raw,"cannot watch process")};
  const valid=prepare(raw,"en",[row],x=>({...x,intent:"critique",v2}));
  assert.equal(valid.result.kind,"needsReview");assert.ok(!("v2" in valid.result));
  privateValue(confirm(valid,valid.result.items[0]),"work","Cedar Grove",null);
  for(const mutate of [
    x=>({...x,clarification:"role"}),
    x=>({...x,resolution:"clarify",clarification:null}),
    x=>({...x,intent:"clarify",resolution:"propose_review"}),
    x=>({...x,intent:"discover",v2}),
    x=>({...x,intent:"critique",v2:{...v2,friction_span:null}}),
    x=>({...x,intent:"critique",v2:{...v2,buyer_conversation_span:null}}),
    x=>({...x,intent:"critique",v2:{...v2,observe_current_process_span:null}}),
    x=>({...x,intent:"critique",v2:{...v2,friction:"unknown"}}),
    x=>({...x,intent:"critique",v2:{...v2,buyer_conversation:"unknown"}}),
    x=>({...x,intent:"critique",v2:{...v2,observe_current_process:"unknown"}}),
    x=>({...x,intent:"critique",v2:{...v2,friction_span:mark(raw,"uyer")}}), // partial word
  ]){
    const f=prepare(raw,"en",[row],mutate);
    assert.equal(f.result.kind,"hold");assert.ok(!("items" in f.result));
    assert.equal(f.r.confirm(f.lease,{},row.span,
       {role:"work",meaning:"ownCurrent",affirmed:true,unit:null,earlierMark:null,replacementAffirmed:false}).kind,"ask");
  }
  const unknown={friction:"unknown",buyer_conversation:"unknown",observe_current_process:"unknown",
    friction_span:null,buyer_conversation_span:null,observe_current_process_span:null};
  assert.equal(prepare(raw,"en",[row],x=>({...x,intent:"critique",v2:unknown})).result.kind,"needsReview");
  assert.deepEqual(prepare(raw,"en",[row],x=>({...x,intent:"clarify",resolution:"clarify",clarification:"intent"})).result,{kind:"hold",ask:"intent"});
});

test("check requires a deliberate request first and consumes early attempted/foreign/repeated authority",()=>{
  const raw="I make bags; work Cedar Grove";const row=claim(raw,"Cedar Grove","place","work");
  const r=createFounderTurnReviewer(),lease=r.open(raw,"en",()=>true);
  const envelope={version:1,lease,candidate:packet([row])};
  assert.equal(r.check(lease,envelope).kind,"hold");
  assert.equal(r.request(lease),null);
  assert.equal(r.check(lease,envelope).kind,"hold");
  const fresh=r.open(raw,"en",()=>true);const req=r.request(fresh);assert.ok(req);
  assert.equal(r.request(fresh),null);
  assert.equal(r.check(fresh,{version:1,lease:fresh,candidate:packet([row])}).kind,"needsReview");
  assert.equal(r.check(fresh,{version:1,lease:fresh,candidate:packet([row])}).kind,"hold");
});
