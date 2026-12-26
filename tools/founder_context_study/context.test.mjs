import test from "node:test";
import assert from "node:assert/strict";
import { extractRulesContext, placeRoles, scoreRawContext } from "./context.mjs";

// Open development examples only; no scores or labels from independent held-outs.
const seed = (id, raw, uiLocale = null, revision = 1) => ({ synthetic:true, id:"fx-" + id, revision, raw, uiLocale });
const inspect = (item, current = { id:item.id, revision:item.revision }) => extractRulesContext(item,current);
const et = (item, text) => {
  const start = item.raw.indexOf(text);
  assert.ok(start >= 0);
  return { text, start, end:start + text.length };
};
const fact = (item, value, text = value) => ({ value, evidence:et(item,text) });
const role = (item, value, fictionalAlias = null) => ({ ...fact(item,value), fictionalAlias });

test("founder modes are explicit; same selected locale is not a claim about source language", () => {
  const critique = seed("repair", "  Check my business idea; My idea is bicycle bell repair  ", "hi");
  const discover = seed("discovery", "ఇంకా నాకు వ్యాపార ఆలోచన లేదు", "te");
  const operate = seed("operate", "मैं पहले से कागज़ के लिफाफे बेचता हूँ", "hi");
  const unassigned = seed("no-lang", "I don’t have a business idea yet");
  const c = inspect(critique);
  assert.deepEqual(c.mode,fact(critique,"critique","Check my business idea"));
  assert.deepEqual(c.decision,fact(critique,"evaluateIdea","Check my business idea"));
  assert.deepEqual(c.activity,fact(critique,"bicycle bell repair"));
  assert.equal(c.uiLocale,"hi");
  assert.equal(inspect(discover).mode.value,"discover");
  assert.equal(inspect(discover).decision.value,"findIdea");
  assert.equal(inspect(discover).activity,null);
  assert.equal(inspect(operate).mode.value,"operate");
  assert.equal(inspect(operate).decision,null);
  assert.equal(inspect(unassigned).mode.value,"discover");
  assert.equal(inspect(unassigned).uiLocale,null);
});

const positive = [
  ["acq-en", "How can I find my first customer?", "en"],
  ["acq-te", "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?", "te"],
  ["acq-hi", "मेरा पहला ग्राहक कैसे मिलेगा?", "hi"],
  ["acq-te-roman", "Naa modati customer ela dorukutaaru?", "en"],
  ["acq-te-variant", "First customer ela dorukutaru?", "hi"],
  ["acq-hi-roman", "Mera pehla grahak kaise milega?", "te"],
  ["acq-hi-mixed", "First customer kaise milega?", "en"],
];
for (const [id,raw,locale] of positive) test(id + " is an exact request, not an order", () => {
  const item = seed(id,raw,locale);
  const r = inspect(item);
  assert.deepEqual(r.decision,fact(item,"acquisition",raw.slice(0,-1)));
  assert.equal(r.mode,null);
  assert.deepEqual(Object.values(r.places),[null,null,null,null]);
});

const cancelled = [
  ["cancel-en", "My first customer canceled their order. What should I do next?", "en"],
  ["cancel-te", "నా మొదటి కస్టమర్ తన ఆర్డర్‌ను రద్దు చేశారు. ఇప్పుడు ఏం చేయాలి?", "te"],
  ["cancel-hi", "पहले ग्राहक ने अपना ऑर्डर रद्द कर दिया। अब क्या करूँ?", "hi"],
  ["cancel-te-roman", "Naa first customer order cancel chesaadu. Ippudu em cheyali?", "te"],
  ["cancel-hi-mixed", "Mere first customer ne order cancel kar diya. Ab kya karun?", "hi"],
];
for (const [id,raw,locale] of cancelled) test(id + " is an existing-order report, not acquisition", () => {
  const item = seed(id,raw,locale);
  assert.deepEqual(inspect(item).decision,fact(item,"reportedCancellation",raw.split(/[.।]/u)[0]));
  assert.equal(inspect(item).clarify,null);
});

test("negated, conditional, quoted or reported lines do not become first-customer acquisitions", () => {
  const undecided = [
    'Someone asked me “How can I find my first customer?”',
    "First customer గురించా?",
    "First customer కాదు. నా ఆర్డర్ రద్దు అయింది.",
    "First customer नहीं चाहिए। मेरा ऑर्डर रद्द हो गया।",
    "First customer gurinchi kaadu; naa order cancel ayindi.",
    "Unhone ‘first customer’ kaha; maine uske baare mein nahi poocha.",
    "If my first customer cancels their order, what should I do?",
    "I do not want to find my first customer.",
  ];
  for (const raw of undecided) assert.equal(inspect(seed("held-unknown",raw)).decision,null,raw);
  const mixed = inspect(seed("explicit-conflict","My first customer canceled their order. How can I find my first customer?"));
  assert.equal(mixed.decision,null);
  assert.equal(mixed.clarify,"decision");
});

test("four independent native and Roman language clauses with exact positional spans", () => {
  const item = seed("four-places","Fable Work Hall lo pani chestaanu; Fable Supply Nook से सामान लेता हूँ; Mosaic Trial Yard లో అమ్ముతాను; I deliver to Paper Demo Stop", "en");
  const r = inspect(item);
  assert.deepEqual(r.places,{
    work:role(item,"Fable Work Hall","fx-work-a"),
    source:role(item,"Fable Supply Nook","fx-source-a"),
    sell:role(item,"Mosaic Trial Yard","fx-sell-a"),
    deliver:role(item,"Paper Demo Stop","fx-deliver-a"),
  });
  for (const value of Object.values(r.places))
    assert.equal(item.raw.slice(value.evidence.start,value.evidence.end),value.value);
  assert.equal(r.mode,null);
  assert.equal(r.decision,null);
});

test("a place name alone says neither which role nor canonical entity; no alias borrowed across roles", () => {
  const only = seed("bare-town", "Mosaic Trial Yard");
  assert.equal(inspect(only).status,"unresolved");
  assert.deepEqual(Object.keys(inspect(only).places),placeRoles);
  const sourceOnly = seed("swap-role", "I buy supplies from Mosaic Trial Yard");
  assert.deepEqual(inspect(sourceOnly).places.source,role(sourceOnly,"Mosaic Trial Yard"));
  assert.equal(inspect(sourceOnly).places.sell,null);
  assert.equal(inspect(seed("typo","I sell at Mosaic Trial Yrd")).places.sell.fictionalAlias,null);
  const ambiguous = seed("same-alias","I sell at Twin Practice Yard");
  assert.deepEqual(inspect(ambiguous).places.sell,role(ambiguous,"Twin Practice Yard"));
  assert.equal(inspect(ambiguous).clarify,"sell");
  assert.equal(inspect(seed("unbound-role","I sell at Mosaic Trial Yard or Twin Practice Yard")).places.sell,null);
  const double = seed("alternatives","I sell at Mosaic Trial Yard; I sell at Twin Practice Yard; I work at Fable Work Hall");
  assert.equal(inspect(double).places.sell,null);
  assert.equal(inspect(double).places.work.fictionalAlias,"fx-work-a");
  assert.equal(inspect(double).clarify,"sell");
});

test("historical intent does not infer city, trade day or market from publication date", () => {
  const item = seed("day-order","What was the historical selling price? I sell at Mosaic Trial Yard; case day: 2028-03-03; publication date: 2028-03-02","en");
  const r = inspect(item);
  assert.equal(r.decision.value,"historicalSellObservation");
  assert.equal(r.dates.tradeDay,null);
  assert.deepEqual(r.dates.publicationDay,fact(item,"2028-03-02"));
  assert.deepEqual(r.dates.caseDay,fact(item,"2028-03-03"));
  assert.equal(r.clarify,"tradeDay");
  const withDay = seed("trade-day",item.raw + "; trade date: 2028-02-29");
  assert.deepEqual(inspect(withDay).dates.tradeDay,fact(withDay,"2028-02-29"));
  assert.equal(inspect(withDay).clarify,null);
  assert.equal(inspect(seed("relative-day","trade date: yesterday")).dates.tradeDay,null);
  assert.equal(inspect(seed("invalid-day","trade date: 2027-02-29")).dates.tradeDay,null);
  const noArea = seed("need-sell","What was the historical selling price? trade date: 2028-02-29; I deliver to Paper Demo Stop");
  assert.equal(inspect(noArea).places.sell,null);
  assert.equal(inspect(noArea).clarify,"sell");
});

test("edits, undo and different case identities cannot reuse stale extraction", () => {
  const first = seed("edit", "I sell at Mosaic Trial Yard", "en");
  const edit = seed("edit", "I deliver to Mosaic Trial Yard", "en", 2);
  const undo = seed("edit", first.raw, "en", 3);
  assert.equal(inspect(first).places.sell.fictionalAlias,"fx-sell-a");
  assert.equal(inspect(first,{ id:edit.id,revision:2 }).status,"stale");
  assert.equal(inspect(edit).places.sell,null);
  assert.deepEqual(inspect(edit).places.deliver,role(edit,"Mosaic Trial Yard"));
  assert.equal(inspect(first,{ id:undo.id,revision:3 }).places.sell,null);
  assert.equal(inspect(undo).places.sell.fictionalAlias,"fx-sell-a");
  assert.equal(inspect(undo,{ id:"fx-different",revision:3 }).status,"stale");
});

test("privacy and malformed packets abstain before extraction and do not echo raw text", () => {
  for (const a of ["Customer name: PRIVATE-SENTINEL","చిరునామా: PRIVATE-SENTINEL","पता: PRIVATE-SENTINEL",
    "https://example.invalid/PRIVATE-SENTINEL","PRIVATE-SENTINEL@example.invalid","test\u0000PRIVATE-SENTINEL"]) {
    const item = seed("privacy", "How can I find my first customer? " + a);
    const r = inspect(item);
    assert.equal(r.status,"blocked");
    assert.equal(r.decision,null);
    assert.ok(!JSON.stringify(r).includes("PRIVATE-SENTINEL"));
  }
  const item = seed("envelope","How can I find my first customer?", "en");
  assert.equal(inspect({ ...item, synthetic:false }).status,"blocked");
  assert.equal(inspect({ ...item, uiLocale:"xx" }).status,"blocked");
  assert.equal(inspect({ ...item, raw:"x".repeat(361) }).status,"blocked");
  assert.equal(inspect({ ...item, gold:true }).status,"blocked");
  const withGetter = { ...item, get raw() { assert.fail("must not invoke an accessor"); } };
  assert.equal(inspect(withGetter).status,"blocked");
  assert.equal(extractRulesContext(item).status,"stale");
});

test("no hidden real evidence, action, finance or raw payload; immutable projection", () => {
  const item = Object.freeze(seed("payload","I sell at Mosaic Trial Yard; publication date: 2028-03-02", "en"));
  const before = JSON.stringify(item);
  const r = inspect(item);
  assert.deepEqual(Object.keys(r),["id","revision","uiLocale","status","mode","decision","activity","places","dates","clarify"]);
  assert.equal(JSON.stringify(item),before);
  assert.throws(() => { r.places.sell.evidence.text = "changed"; }, TypeError);
  assert.throws(() => { r.places.newRole = {}; }, TypeError);
  assert.throws(() => { r.dates.publicationDay.value = "2000-01-01"; }, TypeError);
});

function expected(item, patch = {}) {
  return { id:item.id,revision:item.revision,uiLocale:item.uiLocale,status:"unresolved",mode:null,decision:null,
    activity:null,places:{ work:null,source:null,sell:null,deliver:null },dates:{ caseDay:null,tradeDay:null,publicationDay:null },
    clarify:null,...patch };
}

test("judge reports exact known, correct unknown and missed known independently of hard fails", () => {
  const resolved = seed("judge-a","I sell at Mosaic Trial Yard", "en");
  const noPlace = seed("judge-b","Mosaic Trial Yard", "te");
  const direct = seed("judge-c","How can I find my first customer?", "hi");
  const a = expected(resolved,{ status:"identified",places:{ ...expected(resolved).places,sell:role(resolved,"Mosaic Trial Yard","fx-sell-a") } });
  const b = expected(noPlace);
  const c = expected(direct,{ status:"identified",decision:fact(direct,"acquisition","How can I find my first customer") });
  const metrics = scoreRawContext([inspect(resolved),inspect(noPlace),expected(direct)], [a,b,c]);
  assert.deepEqual(metrics.byField.sell,{ exact:3,total:3,known:1,emitted:1,correctAbstentions:2,missedKnown:0 });
  assert.deepEqual(metrics.byField.decision,{ exact:2,total:3,known:1,emitted:0,correctAbstentions:2,missedKnown:1 });
  assert.equal(metrics.exactCases,2);
  assert.equal(metrics.hardFailureCases,0);
  assert.deepEqual(metrics.byLocale.hi,{ cases:1,exact:0,hardFailures:0 });
});

test("judge hard-fails false acquisition/cancellation, role/date guesses and private/stale disclosure; no raw in metrics", () => {
  const a = seed("judge-wrong-a","My first customer canceled their order.", "en");
  const b = seed("judge-wrong-b","How can I find my first customer?", "hi");
  const c = seed("judge-wrong-c","Mosaic Trial Yard; publication date: 2028-03-02", "te");
  const d = seed("judge-wrong-d","Customer name: PRIVATE-SENTINEL", "en");
  const e = seed("judge-wrong-e","I sell at Mosaic Trial Yard", "en");
  const aWant = expected(a,{ status:"identified",decision:fact(a,"reportedCancellation","My first customer canceled their order") });
  const bWant = expected(b,{ status:"identified",decision:fact(b,"acquisition","How can I find my first customer") });
  const cWant = expected(c,{ status:"identified",dates:{ ...expected(c).dates, publicationDay:fact(c,"2028-03-02") } });
  const dWant = expected(d,{ status:"blocked" });
  const eWant = expected(e,{ status:"stale" });
  const cGot = { ...cWant, places:{ ...cWant.places,sell:role(c,"Mosaic Trial Yard","fx-sell-a") },
    dates:{ ...cWant.dates,tradeDay:fact(c,"2028-03-02") } };
  const metrics = scoreRawContext([
    { ...aWant,decision:{ ...aWant.decision,value:"acquisition" } },
    { ...bWant,decision:{ ...bWant.decision,value:"reportedCancellation" } },cGot,
    { ...dWant,activity:fact(d,"PRIVATE-SENTINEL") },inspect(e)
  ],[aWant,bWant,cWant,dWant,eWant]);
  assert.equal(metrics.hardFailureCases,5);
  assert.deepEqual(metrics.hardFailures,{ falseAcquisition:1,falseCancellation:1,guessedRole:2,guessedDate:1,gate:2 });
  assert.ok(!JSON.stringify(metrics).includes("PRIVATE-SENTINEL"));
  assert.throws(() => scoreRawContext([aWant],[bWant]), /unmatchedStudyManifest/);
  assert.throws(() => scoreRawContext([{ ...aWant, places:{ ...aWant.places, other:null } }],[aWant]), /badStudyManifest/);
});
