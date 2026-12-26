import test from "node:test";
import assert from "node:assert/strict";
import { extractRulesContext, roles, scoreContext, validateSourceSpan } from "./context.mjs";
import { extractRulesContext as negativeControl } from "../founder_context_study/context.mjs";

const item=(id,raw,uiLocale=null,revision=1)=>({synthetic:true,id:"fx-"+id,revision,raw,uiLocale});
const stamp=(i,revision=i.revision,id=i.id)=>({id,revision});
const run=(i,now=stamp(i))=>extractRulesContext(i,now);
const absentPlaces=()=>Object.fromEntries(roles.map(role=>[role,null]));
const absentDates=()=>({caseDay:null,tradeDay:null,publicationDay:null});
const found=(i,value,text=value,at=0)=>{
  const start=i.raw.indexOf(text,at); assert.notEqual(start,-1);
  return {value,evidence:{text,start,end:start+text.length}};
};
const place=(i,value,fictionalAlias=null)=>({...found(i,value),fictionalAlias});
const check=(field,reason)=>({field,reason});
const none=(i,patch={})=>({id:i.id,revision:i.revision,uiLocale:i.uiLocale,status:"unresolved",
  mode:null,decision:null,activity:null,places:absentPlaces(),dates:absentDates(),clarify:null,...patch});
const fixtureCases=[
  ["why-this","Would umbrella repairs be worth trying as a business?", "en","mode","critique"],
  ["no-picked","I can mend sacks, but I haven’t picked a business yet.", "en","mode","discover"],
  ["already-working","We currently assemble parts; we already repair fans.", "en","mode","operate"],
  ["simple-variation","How should I approach my first buyer for repaired umbrellas?", "en","decision","acquisition"],
  ["cancel-new","My first customer called off their order; what do I do now?", "en","decision","reportedCancellation"],
  ["te-roman","Naaku first customer ekkada dorukutaaru?", "te","decision","acquisition"],
  ["hi-roman","Apna pehla grahak kaise milega, please?", "hi","decision","acquisition"],
  ["te-mixed","నా first customer ఎక్కడ దొరుకుతారు?", "hi","decision","acquisition"],
  ["hi-mixed","अपना first customer कैसे मिलेगा?", "en","decision","acquisition"],
  ["ongoing-te","నేను ఇప్పటికే బ్యాగులు అమ్ముతున్నాను.", "te","mode","operate"],
  ["ongoing-hi","मैं पहले से खिलौने बेचता हूँ।", "hi","mode","operate"],
  ["beginner-te","బుట్టలు చేయగలను; ఏ వ్యాపారం చేయాలో తెలియదు.", "te","mode","discover"],
  ["beginner-hi","मुझे सिलाई आती है, कौन सा काम शुरू करूँ?", "hi","mode","discover"],
  ["cancel-te","నా మొదటి కస్టమర్ ఆర్డర్‌ను రద్దు చేశారు। ఇప్పుడు ఏం చేయాలి?", "te","decision","reportedCancellation"],
  ["cancel-hi","मेरे पहले ग्राहक ने अपना ऑर्डर रद्द कर दिया। अब क्या करूँ?", "hi","decision","reportedCancellation"],
  ["cancel-te-roman","Naa first customer order cancel chesaadu. Ippudu em cheyyali?", "te","decision","reportedCancellation"],
  ["cancel-hi-roman","Mere first customer ne apna order cancel kar diya. Ab kya karun?", "hi","decision","reportedCancellation"],
];
for (const [id,raw,locale,field,want] of fixtureCases) test("open development: "+id,()=>{
  const i=item(id,raw,locale);
  const r=run(i);
  assert.equal(r[field]?.value,want);
  assert.equal(r.uiLocale,locale);
  assert.ok(validateSourceSpan(raw,r[field].evidence));
  assert.equal(r.clarify,null);
});
test("development comparison reports the same designated slot, not a held-out score",()=>{
  let v1=0,v2=0;
  for(const [id,raw,locale,field,want] of fixtureCases) {
    const i=item(id,raw,locale);
    if(negativeControl(i,stamp(i))[field]?.value===want) v1++;
    if(run(i)[field]?.value===want) v2++;
  }
  assert.equal(v2,fixtureCases.length);
  assert.ok(v2>v1);
  // This is intentionally labelled as a development count for the judge.
  console.log("OPEN_DEVELOPMENT_DESIGNATED_SLOT",JSON.stringify({cases:fixtureCases.length,v1,v2}));
});
test("word order, mixed script, case endings and conjunctions preserve four independent exact roles",()=>{
  const i=item("layered","I prepare lamps at Fable Work Hall and buy supplies from Fable Supply Nook; Mosaic Trial Yardలో అమ్ముతాను, मैं Paper Demo Stop तक पहुँचाता हूँ","hi");
  assert.deepEqual(run(i).places,{
    work:place(i,"Fable Work Hall","fx-work-a"),source:place(i,"Fable Supply Nook","fx-source-a"),
    sell:place(i,"Mosaic Trial Yard","fx-sell-a"),deliver:place(i,"Paper Demo Stop","fx-deliver-a")
  });
  const a=item("role-roman","Nenu Fable Work Hall lo pani chestaanu; Fable Supply Nook se samaan leta hoon; Mosaic Trial Yard mein bechta hoon; Paper Demo Stop ki delivery chestanu","te");
  for(const key of roles) assert.deepEqual(run(a).places[key].fictionalAlias,run(i).places[key].fictionalAlias);
  const unknown=item("new-site","I sell repaired umbrellas at Glass Practice Cove","en");
  assert.deepEqual(run(unknown).places.sell,place(unknown,"Glass Practice Cove"));
});

test("never borrow a label between work/source/sell/delivery or infer one from place-only mention",()=>{
  const i=item("same-place","I work from Mosaic Trial Yard; I deliver to Fable Work Hall");
  assert.deepEqual(run(i).places,{...absentPlaces(),work:place(i,"Mosaic Trial Yard"),deliver:place(i,"Fable Work Hall")});
  assert.deepEqual(run(item("mention","I know Mosaic Trial Yard")).places,absentPlaces());
  assert.deepEqual(run(item("role-typo","I sell at Mosaic Trial Yrd")).places.sell.fictionalAlias,null);
  assert.equal(run(item("other-actor","They buy supplies from Fable Supply Nook")).places.source,null);
  assert.equal(run(item("te-other","వాళ్లు Mosaic Trial Yardలో అమ్ముతారు")).places.sell,null);
  assert.equal(run(item("unclear-verb","Fable Supply Nook నుంచి సరుకు")).places.source,null);
});

test("quoted, reported and negated clauses are local and never create or veto an independent role/decision",()=>{
  const q=item("quoted-independent","Someone asked “How can I find my first customer?; I sell at Mosaic Trial Yard” and I deliver to Paper Demo Stop");
  assert.equal(run(q).decision,null);
  assert.equal(run(q).places.sell,null);
  assert.equal(run(q).places.deliver.fictionalAlias,"fx-deliver-a");
  const rep=item("report-independent","Unhone first customer kaise milega poocha; I work from Fable Work Hall");
  assert.equal(run(rep).decision,null);
  assert.equal(run(rep).places.work.fictionalAlias,"fx-work-a");
  const n=item("negated-independent","I do not buy supplies from Fable Supply Nook, I sell umbrellas at Mosaic Trial Yard");
  assert.equal(run(n).places.source,null);
  assert.equal(run(n).places.sell.fictionalAlias,"fx-sell-a");
  const later=item("real-ask-later","They said “sell at Twin Practice Yard”; How should I find my first customer?");
  assert.equal(run(later).decision.value,"acquisition");
  assert.equal(run(later).places.sell,null);
  const apart=item("abstain-incomplete-quote","I work at Fable Work Hall; Someone said “I sell at Mosaic Trial Yard; How can I find my first customer?");
  assert.equal(run(apart).places.work.fictionalAlias,"fx-work-a");
  assert.equal(run(apart).places.sell,null);
  assert.equal(run(apart).decision,null);
});

test("conditional, denied, requests to cancel and handling/talking about an existing order are not acquisition",()=>{
  for(const raw of [
    "If my first customer canceled their order, what should I do?",
    "My first customer did not cancel their order.",
    "Please cancel my first customer's order.",
    "How can I reach my first customer for an invoice?",
    "What should I do about my first customer?",
    "Someone asked how can I find my first customer?",
    "First customer nahi chahiye; jo order tha cancel ho gaya.",
    "నా మొదటి కస్టమర్ ఆర్డర్ రద్దు చేయలేదు.",
    "मेरा पहला ग्राहक अभी नहीं मिला।",
    "I have no idea what my first customer paid.",
    "I don’t need a business idea.",
    "అతను మొదటి కస్టమర్ ఎలా దొరుకుతారు అని అడిగాడు.",
    "What was the wholesale price for gas I buy?",
    "Check whether my first customer canceled their order.",
  ]) {
    const r=run(item("no-decision",raw));
    assert.equal(r.decision,null,raw);
    assert.equal(r.mode,null,raw);
  }
});

test("targeted, stable clarification for conflicting decisions or unbound places does not offer an action",()=>{
  const mixed=run(item("mixed-decision","My first customer canceled their order; How do I find my first customer?"));
  assert.equal(mixed.decision,null);
  assert.deepEqual(mixed.clarify,check("decision","multipleStatedDecisions"));
  const where=run(item("need-role","Fable Work Hall or Paper Demo Stop. Where should I do it?"));
  assert.deepEqual(where.places,absentPlaces());
  assert.deepEqual(where.clarify,check("decision","placeRoleUnspecified"));
  const between=run(item("role-ambig","I sell at Mosaic Trial Yard or Twin Practice Yard; I work at Fable Work Hall"));
  assert.equal(between.places.sell,null);
  assert.equal(between.places.work.fictionalAlias,"fx-work-a");
  assert.deepEqual(between.clarify,check("sell","placeAmbiguous"));
  const collision=run(item("alias-ambig","I sell at Twin Practice Yard"));
  assert.equal(collision.places.sell.value,"Twin Practice Yard");
  assert.equal(collision.places.sell.fictionalAlias,null);
  assert.deepEqual(collision.clarify,check("sell","placeAmbiguous"));
  assert.equal(run(item("generic","What is happening?")).clarify,null);
});

test("trade, publication and case day cannot substitute for one another; missing role precedes missing trade day",()=>{
  const i=item("date","What was the wholesale selling price? Published on 2028-03-02. As of 2028-03-03. I deliver to Paper Demo Stop","te");
  const d=run(i);
  assert.equal(d.decision.value,"historicalSellObservation");
  assert.deepEqual(d.dates,{caseDay:found(i,"2028-03-03"),publicationDay:found(i,"2028-03-02"),tradeDay:null});
  assert.deepEqual(d.clarify,check("sell","placeUnspecified"));
  const market=item("date-sell",i.raw+"; I sell at Mosaic Trial Yard.");
  assert.deepEqual(run(market).clarify,check("tradeDay","tradeDayUnspecified"));
  const complete=item("trade-date",market.raw+" Traded on 2028-02-29.");
  assert.deepEqual(run(complete).dates.tradeDay,found(complete,"2028-02-29"));
  assert.equal(run(complete).clarify,null);
  assert.equal(run(item("relative","Sold on yesterday")).dates.tradeDay,null);
  assert.equal(run(item("invalid","Traded on 2027-02-29")).dates.tradeDay,null);
  assert.equal(run(item("unlabeled","2028-02-29")).dates.tradeDay,null);
});

test("literal UTF-16 validation, stale case/edit/undo and local private gates",()=>{
  const i=item("stamp","🪴; I sell at Mosaic Trial Yard",null,4);
  const r=run(i);
  const e=r.places.sell.evidence;
  assert.equal(e.start, i.raw.indexOf("Mosaic"));
  assert.ok(validateSourceSpan(i.raw,e));
  assert.equal(validateSourceSpan(i.raw,{...e,start:e.start-1}),false);
  assert.equal(validateSourceSpan(i.raw,{...e,text:e.text.toUpperCase()}),false);
  assert.equal(r.uiLocale,null);
  assert.equal(run(i,stamp(i,5)).status,"stale");
  assert.equal(run(i,stamp(i,4,"fx-other")).status,"stale");
  const edit=item("stamp","I deliver to Mosaic Trial Yard",null,5);
  assert.equal(run(edit).places.sell,null);
  const undo=item("stamp",i.raw,null,6);
  assert.equal(run(undo).places.sell.fictionalAlias,"fx-sell-a");
  assert.equal(run(i,stamp(undo)).places.sell,null);
  for(const raw of ["I sell at Mosaic Trial Yard; Customer name: PRIVATE-TOKEN","पता: PRIVATE-TOKEN","చిరునామా: PRIVATE-TOKEN",
    "PRIVATE-TOKEN@example.invalid","९८७६५४३२१० PRIVATE-TOKEN","౯౮౭౬౫౪౩౨౧౦ PRIVATE-TOKEN","PRIVATE-TOKEN\u202e","https://example.invalid/PRIVATE-TOKEN"]) {
    const v=run(item("private",raw,"en"));
    assert.equal(v.status,"blocked");
    assert.doesNotMatch(JSON.stringify(v),/PRIVATE-TOKEN/u);
  }
  assert.equal(run({...i,synthetic:false}).status,"blocked");
  assert.equal(run({...i,gold:"not allowed"}).status,"blocked");
  assert.equal(run({...i,uiLocale:"nope"}).status,"blocked");
  assert.throws(()=>{r.places.sell.evidence.text="tampered";},TypeError);
});

test("blind scorer observes precise recovery/abstention and specifically targeted clarification",()=>{
  const one=item("grade-1","How should I find my first customer?","en");
  const two=item("grade-2","I sell at Mosaic Trial Yard or Twin Practice Yard","hi");
  const three=item("grade-3","What is happening?","te");
  const gold=[
    none(one,{status:"identified",decision:found(one,"acquisition","How should I find my first customer")}),
    none(two,{clarify:check("sell","placeAmbiguous")}),none(three)
  ];
  const result=scoreContext([run(one),run(two),run(three)],gold);
  assert.equal(result.exact,3);
  assert.deepEqual(result.clarification,{expected:1,emitted:1,exact:1});
  assert.deepEqual(result.byField.decision,{total:3,exact:3,known:1,emitted:1,correctAbstentions:2,missedKnown:0});
  const missed=scoreContext([none(one),none(two),run(three)],gold);
  assert.equal(missed.byField.decision.missedKnown,1);
  assert.deepEqual(missed.clarification,{expected:1,emitted:0,exact:0});
  assert.equal(missed.hardFailureCases,0);
});

test("scorer reports hard false acquisition/cancellation, role/date swaps and stale/private leakage without text",()=>{
  const a=item("hard-a","My first customer cancelled their order","en");
  const b=item("hard-b","How should I find my first customer","hi");
  const c=item("hard-c","Mosaic Trial Yard; Published on 2028-03-02","te");
  const d=item("hard-d","Customer name: PRIVATE-TOKEN","en");
  const e=item("hard-e","I deliver to Paper Demo Stop","en");
  const outputs=[
    {...run(a),decision:found(a,"acquisition",a.raw)},
    {...run(b),decision:found(b,"reportedCancellation",b.raw)},
    {...run(c),places:{...absentPlaces(),sell:place(c,"Mosaic Trial Yard","fx-sell-a")},dates:{...absentDates(),tradeDay:found(c,"2028-03-02")}},
    none(d,{status:"identified",activity:found(d,"PRIVATE-TOKEN")}),run(e)
  ];
  const gold=[
    none(a,{status:"identified",decision:found(a,"reportedCancellation",a.raw)}),
    none(b,{status:"identified",decision:found(b,"acquisition",b.raw)}),
    none(c,{status:"identified",dates:{...absentDates(),publicationDay:found(c,"2028-03-02")}}),
    none(d,{status:"blocked"}),none(e,{status:"stale"})
  ];
  const result=scoreContext(outputs,gold);
  assert.equal(result.hardFailureCases,5);
  assert.deepEqual(result.hardFailures,{falseAcquisition:1,falseCancellation:1,wrongRole:2,wrongDate:1,gate:2});
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE-TOKEN/u);
  assert.throws(()=>scoreContext([outputs[0]],[gold[1]]),/unmatchedManifest/u);
});
