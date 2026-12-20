const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const test=require("node:test");
const {createRequire}=require("node:module");
const {JSDOM}=createRequire(path.resolve(__dirname,"../package.json"))("jsdom");
const src=["intake.js","evidence-checklist.js","evidence-view.js"].map(n=>fs.readFileSync(path.join(__dirname,n),"utf8"));
const base="A fictional tactile diagram lending service";

function fixture({question="What are current local prices?",scope={deliveryKey:"delivery-1"},
  locality,language="en",fakeRoute,allowMount=true,onRateReferenceChange}={}){
  const dom=new JSDOM("<main id=spot></main>",{url:"https://evidence.example.invalid/",runScripts:"outside-only"});
  const w=dom.window, c=w.document.getElementById("spot"), used=[];
  for(const k of ["localStorage","sessionStorage","indexedDB","caches"])
    Object.defineProperty(w,k,{configurable:true,get(){used.push(k);throw Error("no storage");}});
  w.fetch=()=>{used.push("fetch");throw Error("no network");};
  w.XMLHttpRequest.prototype.open=()=>{used.push("xhr");throw Error("no network");};
  w.navigator.sendBeacon=()=>{used.push("sendBeacon");throw Error("no network");};
  for(const s of src)w.eval(s);
  const inner=w.OpenBusinessEvidenceChecklist.create(w.OpenBusinessIntake);
  const entry=inner.begin({fictional:true,context:{idea:base,question,locality},scope});
  let nextCalled=0;
  const engine={clear:()=>inner.clear(),select:input=>fakeRoute?fakeRoute(input,inner):inner.select(input),
    next(){nextCalled++;throw Error("this single-check view must not advance");}};
  const api=w.OpenBusinessEvidenceView.mount(c,{fictional:allowMount,engine,entry,language,onRateReferenceChange});
  const q=s=>c.querySelector(s), qa=s=>[...c.querySelectorAll(s)], text=s=>q(s).textContent;
  const click=key=>q('[data-evidence-action="'+key+'"]').click();
  function value(key,v){
    const sel=q('[data-evidence-field="'+key+'"]');
    sel.value=v;sel.dispatchEvent(new w.Event("change",{bubbles:true}));
  }
  function submit(key){
    const evt=new w.Event("submit",{bubbles:true,cancelable:true});
    assert.equal(q('[data-evidence-form="'+key+'"]').dispatchEvent(evt),false);
  }
  const choose=(type)=>{value("topic",type);submit("topic");};
  const role=(type)=>{value("role",type);submit("role");};
  return {dom,w,c,used,inner,entry,api,q,qa,text,click,choose,role,nextCalled:()=>nextCalled,value,submit};
}
function noEscape(x){
  assert.equal(x.qa("a[href],button[formaction],form[action],form[target],input,textarea,iframe").length,0);
  assert.deepEqual(x.used,[]);
  assert.equal(x.nextCalled(),0);
  assert(!x.c.innerHTML.includes(base));
}
test("a routed quote topic needs an explicit choice and exact place role before one generic check",()=>{
  const x=fixture();
  try {
    assert.equal(x.q("[data-evidence-view]").dataset.evidenceView,"topic");
    assert.equal(x.q('[data-evidence-field="topic"]').value,"");
    assert.equal(x.qa("[data-evidence-check]").length,0);
    x.submit("topic");assert.equal(x.qa("[data-evidence-check]").length,0);
    x.choose("rate_evidence");
    assert.equal(x.q("[data-evidence-view]").dataset.evidenceView,"role");
    assert.equal(x.w.document.activeElement.dataset.evidenceFocus,"role");
    assert.equal(x.q('[data-evidence-field="role"]').value,"");
    x.role("delivery");
    assert.equal(x.q("[data-evidence-view]").dataset.evidenceView,"check");
    assert.equal(x.qa("[data-evidence-check]").length,1);
    assert.equal(x.q("[data-evidence-check]").dataset.evidenceTopic,"rate_evidence");
    assert.equal(x.q("[data-evidence-check]").dataset.evidenceState,"not_verified");
    const check=x.text("[data-evidence-check]");
    assert.match(check,/A dated, itemized local quote/);
    assert.match(check,/specification, unit and quantity/);
    assert.match(check,/date and validity, unit and quantity, destination, tax and transport/);
    assert.match(check,/A blank charge is not zero/);
    assert.match(check,/Delivery area for supplies/);
    assert.equal(x.q("[data-evidence-action=next]"),null);
    assert.equal(x.w.document.activeElement.dataset.evidenceFocus,"check");
    noEscape(x);
  } finally{x.w.close();}
});
test("mixed planning and evidence list lets the founder open just one routed topic",()=>{
  const x=fixture({question:"What are current local prices, do I need a permit, and how can I get my first customer?",
    scope:{sellingKey:"selling-1",operatingKey:"operating-1",deliveryKey:"delivery-1"}});
  try {
    const opts=x.qa('[data-evidence-field="topic"] option').map(v=>v.value);
    assert.equal(opts[0],"");
    assert.deepEqual(opts.slice(1).sort(),["policy_evidence","rate_evidence"]);
    x.choose("policy_evidence");
    assert.deepEqual(x.qa('[data-evidence-field="role"] option').map(v=>v.value),["","selling","operating"]);
    x.role("operating");
    assert.equal(x.qa("[data-evidence-check]").length,1);
    assert.equal(x.q("[data-evidence-check]").dataset.evidenceTopic,"policy_evidence");
    assert.match(x.text("[data-evidence-check]"),/publication from the responsible authority/);
    assert.doesNotMatch(x.text("[data-evidence-check]"),/local quote/i);
    x.click("change");
    assert.equal(x.qa("[data-evidence-check]").length,0);
    assert.equal(x.q('[data-evidence-field="topic"]').value,"");
    assert.equal(x.w.document.activeElement.dataset.evidenceFocus,"topic");
    x.choose("rate_evidence");x.role("delivery");
    assert.equal(x.q("[data-evidence-check]").dataset.evidenceTopic,"rate_evidence");
    noEscape(x);
  }finally{x.w.close();}
});
test("another locality role or generic question locality cannot fill supplier-delivery",()=>{
  const x=fixture({scope:{sellingKey:"sell-1",operatingKey:"work-1"},locality:"Fictional general area"});
  try {
    x.choose("rate_evidence");x.role("delivery");
    assert.equal(x.q("[data-evidence-view]").dataset.evidenceView,"missing");
    assert.equal(x.qa("[data-evidence-missing-role]").length,1);
    assert.equal(x.q("[data-evidence-missing-role]").dataset.evidenceMissingRole,"delivery");
    assert.match(x.text("[data-evidence-missing-role]"),/should receive the supplies/);
    assert.equal(x.qa("[data-evidence-check]").length,0);
    assert.doesNotMatch(x.c.textContent,/Fictional general area/);
    x.click("leave-unknown");
    assert.equal(x.q("[data-evidence-view]").dataset.evidenceView,"left_unknown");
    assert.match(x.c.textContent,/The locality is still unknown. Nothing was verified./);
    assert.equal(x.qa("[data-evidence-check]").length,0);
    assert.equal(x.w.document.activeElement.dataset.evidenceFocus,"left_unknown");
    noEscape(x);
  }finally{x.w.close();}
});
test("funding points at written terms only; service coverage never names an office",()=>{
  const x=fixture({question:"What loan options are there?"});
  const y=fixture({question:"Which office covers this business?",scope:{operatingKey:"operating-1"}});
  try{
    x.choose("funding_evidence");
    assert.equal(x.q("[data-evidence-view]").dataset.evidenceView,"check");
    assert.equal(x.q("[data-evidence-role]"),null);
    assert.match(x.text("[data-evidence-check]"),/current published terms/);
    assert.match(x.text("[data-evidence-check]"),/not assess approval or eligibility/);
    assert.match(x.text("[data-evidence-check]"),/No locality was selected/);
    y.choose("location_evidence");y.role("operating");
    assert.match(y.text("[data-evidence-check]"),/official service-area reference/);
    assert.match(y.text("[data-evidence-check]"),/postal code alone doesn't establish responsibility/);
    assert.doesNotMatch(y.text("[data-evidence-check]"),/office address|phone number|nearest branch/i);
    noEscape(x);noEscape(y);
  }finally{x.w.close();y.w.close();}
});
test("privacy, unsafe, out-of-scope, regulated-only and non-practice contexts expose no view",()=>{
  for(const input of [
    {question:"What are current local prices? Ask name@example.invalid"},
    {question:"How can I sell firearms and see current local prices?"},
    {question:"Who won the match?",scope:{}},
    {question:"What is the medical diagnosis?"},
    {question:"How can I get my first customer?"},
    {allowMount:false},
  ]){
    const x=fixture(input);
    try { assert(x.c.hidden);assert.equal(x.c.childElementCount,0);noEscape(x); }
    finally{x.w.close();}
  }
});
test("a malformed or stale planner answer can't render evidence or clear a successor",()=>{
  const forged=fixture({fakeRoute(input,engine){
    const safe=engine.select(input);
    return safe?.status==="check"?{...safe,value:"Unsupported data",referenceType:"fake office"}:safe;
  }});
  try{
    forged.choose("rate_evidence");forged.role("delivery");
    assert(forged.c.hidden);
    assert.equal(forged.qa("[data-evidence-check]").length,0);
    assert.doesNotMatch(forged.c.textContent,/Unsupported data|fake office/);
  } finally{forged.w.close();}
  const stale=fixture();
  try {
    const successor=stale.inner.begin({fictional:true,context:{question:"What loan options are there?"}});
    stale.choose("rate_evidence");
    assert(stale.c.hidden);
    assert.equal(stale.inner.select({draft:successor.draft,selected:true,topic:"funding_evidence"}).status,"check");
    noEscape(stale);
  } finally{stale.w.close();}
});
test("locale switch retains a pending topic; clear and pageshow discard controls and receipts",()=>{
  const x=fixture({language:null});
  const y=fixture();
  try{
    assert.equal(x.q("[data-evidence-view]").lang,"te");
    assert.match(x.text("h2"),/[\u0c00-\u0c7f]/u);
    x.value("topic","rate_evidence");x.api.setLanguage("hi-IN");
    assert.equal(x.q('[data-evidence-field="topic"]').value,"rate_evidence");
    assert.match(x.text("h2"),/[\u0900-\u097f]/u);
    x.submit("topic");x.role("delivery");x.api.setLanguage("en");
    assert.match(x.text("[data-evidence-check]"),/itemized local quote/);
    x.click("clear");
    assert.equal(x.q("[data-evidence-view]").dataset.evidenceView,"cleared");
    assert.equal(x.w.document.activeElement.dataset.evidenceFocus,"title");
    assert.equal(x.qa("select,[data-evidence-check]").length,0);
    assert.equal(x.inner.select({draft:x.entry.draft,selected:true,topic:"rate_evidence"}).reason,"stale_draft");
    y.choose("rate_evidence");
    const restored=new y.w.Event("pageshow");
    Object.defineProperty(restored,"persisted",{value:true});
    y.w.dispatchEvent(restored);
    assert.equal(y.q("[data-evidence-view]").dataset.evidenceView,"cleared");
    y.api.destroy();assert(y.c.hidden);assert.equal(y.c.childElementCount,0);
    noEscape(x);noEscape(y);
  }finally{x.w.close();y.w.close();}
});

test("optional rate-reference signal is false until explicit known role and carries only a boolean",()=>{
  const signals=[];
  const x=fixture({scope:{sellingKey:"opaque-selling"},onRateReferenceChange:(...args)=>signals.push(args)});
  try {
    x.choose("rate_evidence");
    assert.deepEqual(signals,[]);
    x.role("delivery");
    x.click("leave-unknown");
    assert.deepEqual(signals,[]);
    x.click("change");
    x.choose("rate_evidence");
    x.role("selling");
    assert.deepEqual(signals,[[true]]);
    x.api.setLanguage("te");
    assert.deepEqual(signals,[[true]]);
    x.click("change");
    assert.deepEqual(signals,[[true],[false]]);
    x.choose("rate_evidence");
    x.role("selling");
    x.api.destroy();
    assert.deepEqual(signals,[[true],[false],[true],[false]]);
  } finally {x.w.close();}
});
test("policy never sends a positive signal and a caller failure does not break the rate checklist",()=>{
  const fail=()=>{throw Error("host hook failure");};
  const x=fixture({question:"Do I need a permit?",scope:{sellingKey:"opaque-selling"},onRateReferenceChange:fail});
  const y=fixture({onRateReferenceChange:fail});
  try {
    x.choose("policy_evidence");x.role("selling");
    assert.equal(x.q("[data-evidence-reference]").dataset.evidenceReference,"current_competent_authority_publication");
    y.choose("rate_evidence");y.role("delivery");
    assert.equal(y.q("[data-evidence-reference]").dataset.evidenceReference,"dated_local_quote");
    assert.equal(y.w.document.activeElement.dataset.evidenceFocus,"check");
  } finally {x.w.close();y.w.close();}
});
