const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const {createRequire} = require("node:module");
const fromFrontend = createRequire(path.resolve(__dirname, "../package.json"));
const {JSDOM} = fromFrontend("jsdom");
const operative = fs.readFileSync(path.join(__dirname, "operations.js"), "utf8");
const view = fs.readFileSync(path.join(__dirname, "operations-view.js"), "utf8");
const engineBox = {exports:{}}, viewBox = {exports:{}};
vm.compileFunction(operative, ["module"])(engineBox);
vm.compileFunction(view, ["module","require"])(viewBox, req => {
  assert.equal(req,"./operations.js");
  return engineBox.exports;
});
const {mount} = viewBox.exports;
const sample = {
  idea:"Tactile stage-diagram rentals", sellingLocality:"Fictional Riverside market",
  operatingLocality:"Sample Quarry workshop", buyer:"Touring theatre crews",
  question:"  Can we rehearse the pickup without a sign-in?\n",
};
function fixture({context=sample,language="en",fictional=true,classic=true}={}) {
  const dom = new JSDOM("<main id=mount></main>", {
    url:"https://rehearsal.example.invalid/", runScripts:"outside-only",
  });
  const win = dom.window, c = win.document.getElementById("mount");
  const forbidden = [];
  // A test address gives JSDOM an origin; no requests are sent and no resource loader is installed.
  for (const api of ["localStorage","sessionStorage","indexedDB","caches"]) {
    Object.defineProperty(win, api, {configurable:true, get() {
      forbidden.push(api); throw Error("unexpected " + api);
    }});
  }
  win.fetch = () => {forbidden.push("fetch"); throw Error("unexpected fetch");};
  win.XMLHttpRequest.prototype.open = () => {forbidden.push("xhr"); throw Error("unexpected xhr");};
  win.navigator.sendBeacon = () => {forbidden.push("beacon"); throw Error("unexpected beacon");};
  Object.defineProperty(win.navigator, "mediaDevices", {value:{getUserMedia() {
    forbidden.push("mic"); throw Error("unexpected microphone");
  }}});
  if (classic) {
    win.eval(operative);
    win.eval(view);
  }
  const api = (classic ? win.OpenBusinessOperationsView.mount : mount)(c,{fictional,context,language});
  const q = s => c.querySelector(s);
  const a = s => Array.from(c.querySelectorAll(s));
  const text = s => q(s).textContent;
  const input = (s,v) => {q(s).value=v;};
  const action = op => q('[data-op-action="'+op+'"]').click();
  const submit = op => {
    const event = new win.Event("submit", {bubbles:true,cancelable:true});
    assert.equal(q('[data-op-form="'+op+'"]').dispatchEvent(event), false, "local form default was not prevented");
  };
  const status = () => Object.fromEntries(a("[data-op-stage]").map(n => [n.dataset.opStage,n.dataset.opStatus]));
  const chooseException = (type, detail="") => {
    input("[data-op-exception-choice]",type);
    input("[data-op-exception-detail]",detail);
    submit("exception");
  };
  return {dom,c,win,api,q,a,text,input,action,submit,status,chooseException,forbidden};
}
test("classic-script view renders independent authored context, a question and unverified proposals", () => {
  const x=fixture();
  try {
    assert.deepEqual(Object.keys(x.api).sort(),["clear","destroy","setLanguage","updateContext"]);
    assert.match(x.c.textContent,/What you told us \(not checked\)/);
    assert.match(x.c.textContent,/Steps to rehearse/);
    for (const [k,v] of Object.entries(sample)) {
      assert.equal(x.text('[data-op-value="'+k+'"]'),v);
      assert.equal(x.q('[data-op-value="'+k+'"]').dataset.opSource,"authored");
    }
    assert.deepEqual(x.status(),{request:"proposed",prepare:"proposed",finish:"proposed"});
    assert.equal(x.a('[data-op-step-source="proposal"]').length,3);
    assert.match(x.text("[data-op-evidence]"),/Actual buyer requirements are not verified/);
    assert.deepEqual(x.forbidden,[]);
  } finally {x.dom.window.close();}
});
test("unknown locality is distinct and only one clarification is primary", () => {
  const x=fixture({context:{idea:"Batches of tactile maps",question:"A first pickup?",sellingLocality:"Sample selling area"}});
  try {
    assert.equal(x.text('[data-op-value="operatingLocality"]'),"Not known yet");
    assert.equal(x.q('[data-op-value="operatingLocality"]').dataset.opSource,"unknown");
    assert.deepEqual(x.a("[data-op-unknown]").map(e=>e.dataset.opUnknown),["operatingLocality","buyer"]);
    assert.match(x.text("[data-op-unknowns]"),/Clarify this first: Operating locality/);
    assert.doesNotMatch(x.text("[data-op-unknowns]"),/Clarify this first: Likely buyer group/);
    assert.deepEqual(x.status(),{request:"needs_context",prepare:"needs_context",finish:"needs_context"});
  } finally {x.dom.window.close();}
});
test("correction highlights only affected proposals, offers the next review, and keeps unaffected authored work", () => {
  const x=fixture();
  try {
    x.input('[data-op-title="request"]',"Ask for one test diagram");
    x.input('[data-op-note="request"]',"Rehearse the request on paper");
    x.submit("stage-request");
    assert.equal(x.q('[data-op-stage="request"]').dataset.opStepSource,"authored");
    x.chooseException("delivery","A fictional pickup time is unclear.");
    assert.equal(x.q("[data-op-exception]").dataset.opExceptionStatus,"rehearse_only");
    x.input('[data-op-field="operatingLocality"]',"Sample Greenfield workshop"); x.submit("context");
    assert.deepEqual(x.status(),{request:"proposed",prepare:"needs_review",finish:"needs_review"});
    assert.match(x.text('[data-op-stage="request"]'),/Rehearse the request on paper/);
    assert.equal(x.text('[data-op-value="sellingLocality"]'),sample.sellingLocality);
    assert.equal(x.q("[data-op-next-review]").dataset.opNextReview,"prepare");
    assert.equal(x.win.document.activeElement.dataset.opFocus,"review-next");
    x.action("go-review");
    assert.equal(x.win.document.activeElement.dataset.opFocus,"stage-prepare");
    x.action("review-prepare");
    assert.equal(x.q("[data-op-next-review]").dataset.opNextReview,"finish");
    assert.equal(x.q("[data-op-exception]").dataset.opExceptionStatus,"needs_review");
    assert.equal(x.api.updateContext({question:"Same rehearsal, a different question."}),true);
    assert.deepEqual(x.status(),{request:"proposed",prepare:"proposed",finish:"needs_review"});
    assert.equal(x.api.updateContext({buyer:"Local museum teams"}),true);
    assert.deepEqual(x.status(),{request:"needs_review",prepare:"proposed",finish:"needs_review"});
    assert.match(x.text('[data-op-stage="request"]'),/Ask for one test diagram/);
    assert.equal(x.q("[data-op-next-review]").dataset.opNextReview,"request");
  } finally {x.dom.window.close();}
});
test("local exception previews keep order, delivery and payment unconfirmed", () => {
  const x=fixture();
  const prompts=[/Don’t count it as an order/,/Leave handover unconfirmed/,/Leave payment as unconfirmed/];
  try {
    for (const [i,type] of ["order","delivery","payment"].entries()) {
      x.chooseException(type,"Fictional exception detail");
      assert.match(x.text('[data-op-exception="'+type+'"]'),prompts[i]);
      assert.equal(x.text("[data-op-exception-readback]"),"Fictional exception detail");
      assert.equal(x.q("[data-op-exception]").dataset.opExceptionStatus,"rehearse_only");
      assert.equal(x.win.document.activeElement.dataset.opFocus,"exception-result");
    }
    // No action anchors, outbound form targets, payment controls, or network/storage usage.
    assert.equal(x.a("a[href], form[action], form[target], input[type=file]").length,0);
    assert.deepEqual(x.forbidden,[]);
  } finally {x.dom.window.close();}
});
test("ordinary Telugu defaults and language switching preserves authored edits", () => {
  const x=fixture({language:null, classic:false, context:{...sample,idea:"సైకిల్ అద్దె"}});
  try {
    assert.equal(x.q("[data-operations-view]").lang,"te");
    assert.match(x.text("h2"),/[\u0c00-\u0c7f]/u);
    x.input('[data-op-title="request"]',"ముందు సమయం అడగండి");
    x.submit("stage-request");
    x.api.setLanguage("hi"); assert.match(x.text("h2"),/[\u0900-\u097f]/u);
    assert.match(x.text('[data-op-stage="request"]'),/ముందు సమయం అడగండి/u);
    x.api.setLanguage("en");
    assert.equal(x.text('[data-op-value="idea"]'),"సైకిల్ అద్దె");
    x.action("restore-request");
    assert.equal(x.q('[data-op-stage="request"]').dataset.opStepSource,"proposal");
    assert.match(x.text('[data-op-stage="request"]'),/Clarify what is being requested/);
  } finally {x.dom.window.close();}
});
test("input is literal text, and rejected private details do not replace good context", () => {
  const item='<img src=x onerror=oops()> sample idea';
  const x=fixture({context:{...sample,idea:item}});
  try {
    assert.equal(x.text('[data-op-value="idea"]'),item);
    assert.equal(x.a("img, script").length,0);
    const sensitive="person@example.invalid";
    x.input('[data-op-note="request"]',sensitive); x.submit("stage-request");
    assert.match(x.text('[role="alert"]'),/Personal details were not used/);
    assert.doesNotMatch(x.c.outerHTML,/person@example\.invalid/);
    assert.equal(x.q('[data-op-note="request"]').value,"");
    assert.equal(x.text('[data-op-value="idea"]'),item);
    assert.equal(x.api.updateContext({buyer:sensitive}),false);
    assert.equal(x.text('[data-op-value="buyer"]'),sample.buyer);
  } finally {x.dom.window.close();}
});
test("no consent, stop, BFCache restoration and destroy never keep or redisplay the intake", () => {
  const x=fixture({fictional:false,language:"te-IN"});
  try {
    assert.equal(x.q("[data-operations-view]").lang,"te");
    assert.equal(x.q("[data-op-context]"),null);
    assert.equal(x.api.updateContext(sample),false);
    assert(!x.c.textContent.includes(sample.idea));
    x.action("start");
    assert.equal(x.api.updateContext(sample),true);
    x.chooseException("payment","Fictional payment detail");
    x.action("stop");
    assert.equal(x.q("[data-operations-view]").dataset.operationsView,"cleared");
    assert(!x.c.textContent.includes(sample.idea));
    assert.equal(x.a("input,textarea,[data-op-stage],[data-op-exception]").length,0);
    assert.equal(x.api.updateContext(sample),false);
    x.action("start");
    assert.equal(x.q('[data-op-value="idea"]').dataset.opSource,"unknown");
    assert.equal(x.api.updateContext(sample),true);
    const event = new x.win.Event("pageshow");
    Object.defineProperty(event,"persisted",{value:true});
    x.win.dispatchEvent(event);
    assert.equal(x.q("[data-operations-view]").dataset.operationsView,"cleared");
    assert(!x.c.textContent.includes(sample.idea));
    x.api.destroy(); assert.equal(x.c.childNodes.length,0);
    assert.equal(x.api.updateContext(sample),false);
    assert.deepEqual(x.forbidden,[]);
  } finally {x.dom.window.close();}
});

test("host accessory stays in accepted Finish only and does not receive plan or reset data",()=>{
  const x=fixture();
  const {win,c}=x;
  try {
    const accessory=win.document.createElement("div");
    accessory.id="finish-accessory";
    accessory.append(win.document.createElement("button"));
    const mounted=win.OpenBusinessOperationsView.mount(c,{fictional:true,context:sample,finishAccessory:accessory});
    assert.equal(c.querySelector('[data-op-stage=finish] #finish-accessory'),accessory);
    assert.equal(c.querySelectorAll("#finish-accessory").length,1);
    assert.doesNotMatch(accessory.textContent,/Tactile|Quarry|Touring/);
    mounted.setLanguage("hi");
    assert.equal(c.querySelector('[data-op-stage=finish] #finish-accessory'),accessory);
    const contextForm=c.querySelector("[data-op-form=context]");
    contextForm.querySelector("[data-op-field=buyer]").value="Private contact: sample@example.invalid";
    contextForm.dispatchEvent(new win.Event("submit",{bubbles:true,cancelable:true}));
    assert.equal(c.querySelector("#finish-accessory"),null);
    assert.equal(mounted.updateContext({buyer:"Fictional stage crews"}),true);
    assert.equal(c.querySelector('[data-op-stage=finish] #finish-accessory'),accessory);
    mounted.clear();
    assert.equal(c.querySelector("#finish-accessory"),null);
    mounted.destroy();
    assert.equal(c.children.length,0);
  } finally {win.close();}
});
