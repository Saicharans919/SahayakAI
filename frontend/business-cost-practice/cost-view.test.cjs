const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const test=require("node:test");
const {createRequire}=require("node:module");
const {JSDOM}=createRequire(path.resolve(__dirname,"../package.json"))("jsdom");
const scripts=[
  path.join(__dirname,"../local-quote-preview/quote.js"),
  path.join(__dirname,"cost-handoff.js"),
  path.join(__dirname,"../locale-readiness/local-numbers.js"),
  path.join(__dirname,"cost-view.js"),
].map(f=>fs.readFileSync(f,"utf8"));
function setup({example=false,fictional=true,language="en",context,planner}={}){
  const dom=new JSDOM("<main id=target></main>",{url:"https://cost.example.invalid/",runScripts:"outside-only"});
  const w=dom.window,c=w.document.getElementById("target"), forbidden=[];
  for(const k of ["localStorage","sessionStorage","indexedDB","caches"])Object.defineProperty(w,k,{get(){
    forbidden.push(k);throw Error("unexpected " + k);
  }});
  w.fetch=()=>{forbidden.push("fetch");throw Error("unexpected fetch");};
  w.XMLHttpRequest.prototype.open=()=>{forbidden.push("xhr");throw Error("unexpected xhr");};
  w.navigator.sendBeacon=()=>{forbidden.push("beacon");throw Error("unexpected beacon");};
  for(const script of scripts)w.eval(script);
  const api=w.BusinessCostPracticeView.mount(c,{fictional,language,context,example,planner});
  const q=sel=>c.querySelector(sel);
  const text=sel=>q(sel).textContent;
  const field=(f,k)=>q('[data-cost-form="'+f+'"] [data-row-input="'+k+'"]');
  const fieldQ=(r,k)=>q('[data-cost-form="quote-'+r+'"] [data-quote-input="'+k+'"]');
  function fill(el,v){
    el.value=v;el.dispatchEvent(new w.Event("input",{bubbles:true}));
    el.dispatchEvent(new w.Event("change",{bubbles:true}));
  }
  const action=a=>q('[data-cost-action="'+a+'"]').click();
  const submit=f=>{
    const event=new w.Event("submit",{bubbles:true,cancelable:true});
    assert.equal(q('[data-cost-form="'+f+'"]').dispatchEvent(event),false);
  };
  const select=r=>{submit("quote-"+r);action("select-"+r);};
  return {dom,w,q,c,api,text,field,fieldQ,fill,action,submit,select,forbidden};
}
test("fictional ₹370 requires two explicit selections; removes and zero never silently mean unknown",()=>{
  const x=setup({example:true});
  try{
    assert.equal(x.q('[data-cost-total]').dataset.costTotal,"incomplete");
    assert.equal(x.q("[data-cost-selected]"),null);
    assert.equal(x.q("[data-cost-first-cycle]"),null);
    assert.equal(x.q('[data-cost-action="open-funds"]'),null);
    x.submit("quote-r1");
    assert.equal(x.q("[data-cost-selected]"),null);
    assert.equal(x.q('[data-cost-assessment]').dataset.costAssessment,"match_for_selection");
    x.action("select-r1");
    assert.match(x.text('[data-cost-subtotal="startup"]'),/₹300/);
    assert.match(x.text('[data-cost-subtotal="recurring"]'),/Not known yet/);
    assert.equal(x.q("[data-cost-first-cycle]"),null);
    x.select("r2");
    assert.match(x.text("[data-cost-first-cycle]"),/₹370/);
    assert.match(x.text("[data-cost-row=r1]"),/Extra ₹25/);
    assert.match(x.text("[data-cost-row=r2]"),/Extra ₹10/);
    assert.match(x.c.textContent,/not an actual expense or proof of demand/);
    x.action("unselect-r2");
    assert.equal(x.q("[data-cost-first-cycle]"),null);
    assert.equal(x.q('[data-cost-action="open-funds"]'),null);
    x.action("remove-r2");
    assert.equal(x.q("[data-cost-row=r2]"),null);
    assert.equal(x.q("[data-cost-first-cycle]"),null);
    assert.match(x.text('[data-cost-subtotal="startup"]'),/₹300/);
    assert.deepEqual(x.forbidden,[]);
  } finally {x.w.close();}
});
test("unknown and mismatched delivered charges and an expired or wrong-area quote stay unpriced",()=>{
  const x=setup({example:true});
  try {
    x.fill(x.fieldQ("r1","taxExtra"),"");x.submit("quote-r1");
    assert.match(x.text("[data-cost-assessment]"),/Tax or transport is still unknown/);
    assert.equal(x.q('[data-cost-action="select-r1"]'),null);
    x.fill(x.fieldQ("r1","taxExtra"),"0");x.submit("quote-r1");x.action("select-r1");
    assert.match(x.text('[data-cost-subtotal="startup"]'),/₹275/);
    x.fill(x.fieldQ("r2","validThrough"),"2026-12-19");x.submit("quote-r2");
    assert.match(x.text("[data-cost-assessment]"),/expired/);
    x.fill(x.fieldQ("r2","validThrough"),"2026-12-20");
    x.fill(x.fieldQ("r2","destinationId"),"workshop-b");x.submit("quote-r2");
    assert.match(x.text("[data-cost-assessment]"),/don’t match/);
    assert.equal(x.q("[data-cost-first-cycle]"),null);
    x.fill(x.fieldQ("r2","destinationId"),"market-a");
    x.fill(x.fieldQ("r2","specMatch"),"different");x.submit("quote-r2");
    assert.match(x.text("[data-cost-assessment]"),/don’t match/);
    assert.equal(x.q("[data-cost-first-cycle]"),null);
  } finally {x.w.close();}
});
test("an unseen job, arbitrary authored spec and a separate assumption are not a fictional quote",()=>{
  const x=setup({context:{idea:"Tactile map surface repairs",destinationId:"market-a",asOf:"2026-12-20"}});
  try {
    x.fill(x.field("add","label"),"  Fix a tactile map corner  ");
    x.fill(x.field("add","specification"),"Repair one mock exhibit corner");
    x.fill(x.field("add","quantity"),"2");
    x.fill(x.field("add","hypothetical"),"12.50");
    x.submit("add");
    assert.equal(x.text("[data-cost-row=r1] h3"),"  Fix a tactile map corner  ");
    assert.match(x.text("[data-cost-row=r1]"),/One item or job/);
    assert.match(x.text("[data-cost-hypothetical=r1]"),/Assumption only: ₹25/);
    assert.equal(x.q("[data-cost-row=r1]").dataset.costRowStatus,"unpriced");
    assert.match(x.text('[data-cost-subtotal="startup"]'),/Not known yet/);
    assert.equal(x.q("[data-cost-selected]"),null);
  } finally {x.w.close();}
});
test("business-only cash is opt-in after completion, zero and unknown differ, stale inputs withdraw its displayed result",()=>{
  const x=setup({example:true});
  try {
    x.select("r1");x.select("r2");x.action("open-funds");
    assert.match(x.text("[data-cost-funds]"),/not household money/);
    x.action("cash-unknown");assert.equal(x.q("[data-cost-gap]"),null);
    x.action("cash-zero");assert.equal(x.q("[data-cost-gap]"),null);
    x.submit("cash");assert.match(x.text("[data-cost-gap]"),/₹370/);
    x.action("cash-positive");x.fill(x.q("[data-cost-cash]"),"120");x.submit("cash");
    assert.match(x.text("[data-cost-gap]"),/₹250/);
    x.fill(x.field("edit-r2","quantity"),"4");
    assert.equal(x.q("[data-cost-gap]"),null);
    assert.equal(x.q("[data-cost-first-cycle]"),null);
    x.submit("edit-r2");
    assert.equal(x.q("[data-cost-row=r2]").dataset.costRowStatus,"needs_review");
    assert.match(x.text('[data-cost-subtotal="startup"]'),/₹300/);
    assert.match(x.text('[data-cost-subtotal="recurring"]'),/Not known yet/);
    assert.equal(x.q('[data-cost-action="open-funds"]'),null);
  } finally {x.w.close();}
});
test("quantity, scope and draft replacement cannot reuse an unchecked assessment; clear empties all state",()=>{
  const x=setup({example:true});
  try {
    x.submit("quote-r1");assert(x.q('[data-cost-action="select-r1"]'));
    x.fill(x.q('[data-cost-context="destinationId"]'),"workshop-b");
    assert.equal(x.q('[data-cost-action="select-r1"]'),null);
    x.submit("scope");
    x.submit("quote-r1");
    assert.equal(x.q('[data-cost-action="select-r1"]'),null);
    x.action("clear");
    assert.equal(x.q("[data-cost-view]").dataset.costView,"cleared");
    assert.equal(x.q("[data-cost-row], [data-cost-context], [data-cost-gap]"),null);
    x.action("start");
    assert.equal(x.q('[data-cost-context="idea"]').value,"");
    assert.equal(x.q("[data-cost-row]"),null);
  } finally {x.w.close();}
});
test("default Telugu, Hindi switch with pending edit, plain literal intake text and no private sources",()=>{
  const x=setup({language:null,context:{idea:"<img src=x onerror=test()> practice only"}});
  try {
    assert.equal(x.q("[data-cost-view]").lang,"te");
    assert.match(x.text("h2"),/[\u0c00-\u0c7f]/u);
    assert.equal(x.q("img"),null);
    x.fill(x.field("add","label"),"నమూనా");
    x.api.setLanguage("hi");
    assert.match(x.text("h2"),/[\u0900-\u097f]/u);
    assert.equal(x.field("add","label").value,"నమూనా");
    x.fill(x.field("add","label"),"account number: MOCK-PRIVATE");
    x.fill(x.field("add","specification"),"A fictional part");
    x.submit("add");
    assert.equal(x.q("[data-cost-row]"),null);
    assert.equal(x.field("add","label").value,"");
    assert(x.q('[role="alert"]'));
    x.api.destroy();
    assert.equal(x.c.childElementCount,0);
    assert.deepEqual(x.forbidden,[]);
  } finally {x.w.close();}
});
test("native quote and cash entry preserve exact paise through locale changes",()=>{
  const x=setup({example:true,language:"te"});
  try {
    x.fill(x.fieldQ("r1","quantity"),"౧");
    x.fill(x.fieldQ("r1","unitPrice"),"౨౭౫.౦౧");
    x.fill(x.fieldQ("r1","taxExtra"),"౨౫");
    x.select("r1");
    assert.match(x.text('[data-cost-subtotal="startup"]'),/₹300\.01/);
    x.api.setLanguage("hi");
    assert.equal(x.fieldQ("r1","unitPrice").value,"275.01");
    assert.match(x.text('[data-cost-subtotal="startup"]'),/₹300\.01/);
    x.fill(x.fieldQ("r2","quantity"),"३");
    x.fill(x.fieldQ("r2","unitPrice"),"२०.०३");
    x.fill(x.fieldQ("r2","transportExtra"),"१०");
    x.select("r2");
    assert.match(x.text("[data-cost-first-cycle]"),/₹370\.10/);
    x.action("open-funds");x.action("cash-positive");
    x.fill(x.q("[data-cost-cash]"),"१००.०१");
    x.submit("cash");
    assert.match(x.text("[data-cost-gap]"),/₹270\.09/);
    x.api.setLanguage("en");
    assert.equal(x.q("[data-cost-cash]").value,"100.01");
    assert.match(x.text("[data-cost-gap]"),/₹270\.09/);
    assert.match(x.text("[data-cost-first-cycle]"),/₹370\.10/);
    assert.deepEqual(x.forbidden,[]);
  } finally {x.w.close();}
});
test("a language change never applies an unchanged formerly invalid or mixed token",()=>{
  const x=setup({example:true,language:"te"});
  try {
    x.fill(x.field("add","label"),"Fictional display sleeve");
    x.fill(x.field("add","specification"),"A single plain sleeve");
    x.fill(x.field("add","quantity"),"१");
    x.api.setLanguage("hi");
    assert.equal(x.field("add","quantity").value,"१");
    assert.equal(x.field("add","quantity").getAttribute("aria-invalid"),"true");
    x.submit("add");
    assert.equal(x.q("[data-cost-row=r3]"),null);
    x.fill(x.field("add","quantity"),"०१");
    x.fill(x.field("add","hypothetical"),"1२.50");
    x.submit("add");
    assert.equal(x.field("add","hypothetical").value,"1२.50");
    assert.equal(x.q("[data-cost-row=r3]"),null);
    x.fill(x.field("add","hypothetical"),"१२.५०");
    x.submit("add");
    assert.match(x.text("[data-cost-hypothetical=r3]"),/₹12\.50/);
    assert.equal(x.q("[data-cost-row=r3]").dataset.costRowStatus,"unpriced");
    assert.equal(x.q("[data-cost-first-cycle]"),null);
  } finally {x.w.close();}
});
test("defensive display preserves the last paise even for a high safe-integer snapshot",()=>{
  const largest=Number.MAX_SAFE_INTEGER;
  const planner={
    clear(){},
    draft(input){
      return {...input,rows:[],status:"complete",startupKnownPaise:largest,recurringKnownPaise:0,firstCyclePaise:largest};
    },
  };
  // This injected result is not an accepted numeric input or a real price.
  const x=setup({planner,context:{idea:"Fictional formatting fixture",destinationId:"market-a"}});
  try {
    const shown=x.text("[data-cost-first-cycle]");
    assert.match(shown,/₹9,00,71,99,25,47,409\.91$/);
  } finally {x.w.close();}
});
