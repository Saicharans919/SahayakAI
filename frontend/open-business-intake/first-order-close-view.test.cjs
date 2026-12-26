"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");
const core = fs.readFileSync(path.join(__dirname,"first-order-close.js"),"utf8");
const view = fs.readFileSync(path.join(__dirname,"first-order-close-view.js"),"utf8");

function boot(t,{language="en",fictional=true,withCore=true,alter}={}){
  const dom = new JSDOM('<main id="host"></main><button id="elsewhere">Elsewhere</button>',{
    url:"file:///first-order-practice.html",runScripts:"outside-only",pretendToBeVisual:true,
  });
  t.after(()=>dom.window.close());
  const win=dom.window, doc=win.document;
  const reject=(key)=>()=>assert.fail("Unexpected service call: "+key);
  for (const key of ["localStorage","sessionStorage","indexedDB","fetch","XMLHttpRequest","WebSocket","Audio"])
    Object.defineProperty(win,key,{configurable:true,get:reject(key)});
  Object.defineProperty(win.navigator,"mediaDevices",{get:reject("media devices")});
  win.navigator.sendBeacon=reject("sendBeacon");
  const calls=[];
  if(withCore){
    win.eval(core);
    const api=win.OpenBusinessFirstOrderClose;
    win.OpenBusinessFirstOrderClose=Object.freeze({
      fixtureIds:api.fixtureIds,
      review(request){
        calls.push(JSON.parse(JSON.stringify(request)));
        const real=api.review(request);
        return alter?alter(real):real;
      },
    });
  }
  win.eval(view);
  const host=doc.getElementById("host");
  const mount=(opts)=>win.OpenBusinessFirstOrderCloseView.mount(host,opts);
  const api=mount({fictional,language});
  const q=css=>host.querySelector(css);
  const field=id=>q('[data-first-order-field="'+id+'"]');
  const button=id=>q('[data-first-order-action="'+id+'"]');
  const amount=id=>q('[data-first-order-amount="'+id+'"]');
  const current=()=>q('article[data-first-order-result]:not([hidden])');
  const next=()=>q('[data-first-order-next]');
  const pick=(id,val,type="change")=>{
    const input=field(id);
    input.value=val;
    input.dispatchEvent(new win.Event(type,{bubbles:true}));
  };
  const begin=()=>{
    pick("sample","sample_order");
    button("use").click();
  };
  const split=(count="")=>{
    begin();
    pick("handover","fulfilled");
    pick("split","split_valid");
    if(count)pick("count",count);
    button("review").click();
  };
  return {win,doc,host,q,mount,api,field,button,amount,current,next,pick,begin,split,calls};
}

test("blank start is required; no result, review or core call before explicit use and review",t=>{
  const {doc,q,field,button,pick,current,calls}=boot(t);
  assert.equal(field("sample").value,"");
  assert.equal(button("use").disabled,true);
  assert.equal(button("review"),null);
  assert.equal(current(),null);
  pick("sample","sample_order");
  assert.equal(calls.length,0);
  button("use").click();
  assert.equal(doc.activeElement,q('[data-first-order-focus=scenario]'));
  assert.equal(field("handover").value,"");
  assert.equal(button("review").disabled,true);
  assert.equal(calls.length,0);
  pick("handover","pending");
  assert.equal(calls.length,0);
  assert.equal(current(),null);
  button("review").click();
  assert.equal(doc.activeElement,q('[data-first-order-focus=result]'));
  assert.deepEqual(calls,[{fictional:true,selected:true,fixtureId:"pending_unpaid"}]);
});

test("pending and prepayment cancellation show no sale, receipt, cash comparison or recorded order",t=>{
  const {begin,pick,button,current,amount,next,calls}=boot(t);
  begin();
  for(const state of ["pending","cancelled"]){
    pick("handover",state);
    assert.equal(current(),null);
    button("review").click();
    assert.equal(current().dataset.firstOrderResult,"not_verified");
    assert.equal(current().dataset.firstOrderStatus,"unknown");
    assert.match(current().textContent,/no sale or receipt shown/);
    assert.equal(next().dataset.firstOrderNext,"leave_unrecorded");
    for(const row of ["sale","cash","digital","received","unpaid","expected","counted","difference"]){
      assert.equal(amount(row),null,row);
    }
  }
  assert.deepEqual(calls.map(row=>row.fixtureId),["pending_unpaid","cancelled_unpaid"]);
});

test("handed-over amount is exact whole order, with separate receipt, unpaid and expected cash rows",t=>{
  const {q,amount,current,next,split,calls}=boot(t);
  split();
  assert.equal(current().dataset.firstOrderResult,"not_verified");
  assert.match(q("[data-first-order-view]").textContent,/₹100 is for all 10 items, not for each item/);
  for(const [k,value] of Object.entries({sale:"₹100",received:"₹70",cash:"₹40",digital:"₹30",unpaid:"₹30",
    expected:"₹40",counted:"Unknown",difference:"Unknown"})) assert.equal(amount(k).textContent,value,k);
  assert.equal(amount("counted").dataset.amountState,"unknown");
  assert.equal(amount("difference").dataset.amountState,"unknown");
  assert.equal(next().dataset.firstOrderNext,"count_physical_cash");
  assert.equal(calls[0].fixtureId,"split_count_unknown");
});

test("blank, explicit zero, short count and matching count are distinct exact physical-cash observations",t=>{
  const {split,pick,button,amount,next,current,calls}=boot(t);
  split();
  for(const [choice,counted,difference,status] of [
    ["count_zero","₹0","−₹40","discrepancy"],
    ["count_short","₹35","−₹5","discrepancy"],
    ["count_matches","₹40","₹0","match"],
    ["","Unknown","Unknown","unknown"],
  ]){
    pick("count",choice);
    assert.equal(current(),null);
    button("review").click();
    assert.equal(current().dataset.firstOrderStatus,status);
    assert.equal(amount("expected").textContent,"₹40");
    assert.equal(amount("counted").textContent,counted);
    assert.equal(amount("difference").textContent,difference);
    if(status==="discrepancy"){
      assert.equal(next().dataset.firstOrderNext,"recount_physical_cash");
      assert.match(next().textContent,/Don’t add a sale/);
    }else if(status==="match"){
      assert.equal(next(),null);
      assert.match(current().textContent,/Nothing was recorded/);
    }else assert.equal(next().dataset.firstOrderNext,"count_physical_cash");
  }
  assert.equal(calls.length,5);
});

test("mismatched written parts do not produce receipt amounts or count differences",t=>{
  const {begin,pick,button,field,current,next,amount,calls}=boot(t);
  begin();
  pick("handover","fulfilled");
  assert.equal(button("review").disabled,true,"do not assume a payment split");
  pick("split","split_mismatch");
  assert.equal(field("count").closest("p").hidden,true);
  button("review").click();
  assert.equal(current().dataset.firstOrderStatus,"unknown");
  assert.match(current().textContent,/do not match the order total/);
  assert.equal(next().dataset.firstOrderNext,"review_fictional_tender");
  for (const key of ["sale","received","cash","digital","unpaid","expected","counted","difference"])
    assert.equal(amount(key),null);
  assert.equal(calls[0].fixtureId,"split_terms_mismatch");
});

test("editing any upstream choice clears the old result and dependent selections; undo never revives it",t=>{
  const {doc,split,pick,button,field,current,q,calls}=boot(t);
  split("count_short");
  field("handover").focus();
  pick("handover","pending","input");
  assert.equal(current(),null);
  assert.equal(doc.activeElement,field("handover"));
  assert.equal(q("[data-first-order-amount]"),null);
  assert.match(q("[role=status]").textContent,/choice changed/);
  pick("handover","fulfilled");
  assert.equal(field("split").value,"");
  assert.equal(field("count").value,"");
  assert.equal(button("review").disabled,true);
  pick("split","split_valid");
  pick("count","count_short");
  assert.equal(current(),null);
  assert.equal(calls.length,1);
  button("review").click();
  assert.ok(current());
});

test("Back, Clear and a fresh mount return to blank choice and focus without old controls",t=>{
  const {doc,q,api,host,mount,split,current,button,field}=boot(t);
  split("count_matches");
  const oldBack=button("back");
  oldBack.click();
  assert.equal(current(),null);
  assert.equal(field("sample").value,"");
  assert.equal(doc.activeElement,field("sample"));
  split("count_zero");
  oldBack.click();
  assert.ok(current(),"detached stale action must not mutate new result");
  button("clear").click();
  assert.equal(current(),null);
  assert.equal(doc.activeElement,field("sample"));
  split();
  mount({fictional:true,language:"hi"});
  assert.equal(current(),null);
  assert.equal(q("section").lang,"hi");
  api.clear();api.destroy();api.setLanguage("en");
  assert.equal(host.hidden,false);
  assert.equal(q("section").lang,"hi");
});

test("only an externally changed locale translates the same result without taking it as new evidence",t=>{
  const {doc,q,api,split,field,current,amount,calls}=boot(t);
  split("count_short");
  assert.equal(doc.activeElement,q("[data-first-order-focus=result]"));
  api.setLanguage("te-IN");
  assert.equal(q("section").lang,"te");
  assert.match(current().textContent,/\p{Script=Telugu}/u);
  assert.equal(doc.activeElement,q("[data-first-order-focus=result]"));
  assert.equal(field("count").value,"count_short");
  api.setLanguage("hi");
  assert.match(current().textContent,/\p{Script=Devanagari}/u);
  assert.equal(amount("difference").textContent,"−₹5");
  assert.equal(calls.length,1);
  doc.getElementById("elsewhere").focus();
  api.setLanguage("en");
  assert.equal(doc.activeElement.id,"elsewhere");
});

test("visibility hidden, popstate, pagehide and bfcache restoration drop all past results",t=>{
  const {doc,win,field,split,current}=boot(t);
  split("count_matches");
  doc.dispatchEvent(new win.Event("visibilitychange"));
  assert.ok(current(),"a visible document need not discard the sample");
  Object.defineProperty(doc,"hidden",{value:true,configurable:true});
  doc.dispatchEvent(new win.Event("visibilitychange"));
  assert.equal(current(),null);
  assert.equal(field("sample").value,"");
  Object.defineProperty(doc,"hidden",{value:false,configurable:true});
  for(const event of [
    new win.PopStateEvent("popstate"),
    new win.PageTransitionEvent("pagehide"),
    new win.PageTransitionEvent("pageshow",{persisted:true}),
  ]){
    split("count_matches");
    win.dispatchEvent(event);
    assert.equal(current(),null,event.type);
    assert.equal(field("sample").value,"",event.type);
  }
});

test("missing core, non-fictional request, arbitrary input and malformed output fail without transferring data",t=>{
  const a=boot(t,{withCore:false}), b=boot(t,{fictional:false});
  for(const x of [a,b]){
    assert.equal(x.host.hidden,true);
    assert.equal(x.host.children.length,0);
    assert.equal(x.calls.length,0);
  }
  const c=boot(t,{alter:result=>({...result,expectedCashPaise:99999})});
  const opts={fictional:true,language:"en"};
  Object.defineProperty(opts,"founderDraft",{get(){assert.fail("No founder draft read");}});
  c.mount(opts);
  const fake=c.doc.createElement("option");
  fake.value="supplier address or amount";
  c.field("sample").append(fake);
  c.pick("sample",fake.value);
  c.button("use").click();
  assert.equal(c.calls.length,0);
  c.split("count_short");
  assert.equal(c.current(),null);
  assert.match(c.q("[role=status]").textContent,/Nothing was recorded/);
  assert.equal(c.host.querySelector("a, input, textarea, img, iframe, audio, video, form[action]"),null);
  assert.deepEqual(c.calls,[{fictional:true,selected:true,fixtureId:"split_count_short"}]);
});
