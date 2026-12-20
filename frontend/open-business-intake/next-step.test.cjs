const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const filename=path.join(__dirname,"next-step.js");
const source=fs.readFileSync(filename,"utf8");
const common={exports:{}};
vm.compileFunction(source,["module"],{filename})(common);
const {create}=common.exports;

const scope={
  offerKey:"offer-one",buyerKey:"buyer-group-a",sellingKey:"handover-a",
  operatingKey:"workshop-a",deliveryKey:"supplies-destination-a",asOf:"2026-12-20",
};
const start=(workflow,changes={})=>workflow.begin({fictional:true,intent:"ordinary_planning",scope:{...scope,...changes}});
const buyer=(draft,params={})=>({draft,basis:"unchecked_statement",state:"stated",buyerKey:scope.buyerKey,...params});
const costs=(draft,params={})=>({draft,basis:"fictional_rehearsal",state:"incomplete",deliveryKey:scope.deliveryKey,
  asOf:scope.asOf,validThrough:"2026-12-27",rows:["selected_fictional_quote","unpriced","needs_review"],...params});
const cash=(draft,state,paise,params={})=>({draft,basis:"fictional_rehearsal",scope:"business_only",state,paise,...params});
const exception=(draft,state,fallback)=>({draft,basis:"fictional_rehearsal",state,fallback});

test("arbitrary lawful founder ideas use the same one-step outcome without retaining their wording",()=>{
  for(const [i,idea] of ["Tactile display board repairs","Direct farm pickup","Temporary sound blanket hire",
    "సైకిల్ రిపేర్","कोयले के रेखाचित्रों की मरम्मत"].entries()){
    const w=create();
    const d=w.begin({fictional:true,intent:"ordinary_planning",scope:{...scope,offerKey:"offer-"+i},idea});
    const result=w.recommend({draft:d,buyer:buyer(d),idea});
    assert.equal(result.action,"rehearse_small_no_spend");
    assert.equal(result.reason,"one_small_trial");
    assert.equal(result.intentBasis.buyer,"unchecked_statement");
    assert.equal(result.intentBasis.externalEvidence,"not_supported_in_demo");
    assert(!JSON.stringify([d,result]).includes(idea));
    assert(!JSON.stringify([d,result]).includes(scope.sellingKey));
  }
});

test("a missing or explicitly unknown buyer is one clarification, never a market inference",()=>{
  const w=create(),d=start(w,{buyerKey:null});
  for(const packet of [undefined,buyer(d,{state:"unknown",buyerKey:null})]){
    const next=w.recommend({draft:d,buyer:packet,costs:costs(d)});
    assert.equal(next.action,"clarify_buyer");
    assert.equal(next.reason,"buyer_not_yet_stated");
    assert.equal(next.intentBasis.buyer,"unknown");
    assert.equal(next.rowIndex,null);
    assert.equal(next.requiresSpend,false);
  }
  assert.equal(w.recommend({draft:d,buyer:buyer(d)}).reason,"wrong_buyer_scope");
});

test("known scoped rows nominate exactly one missing row, with no amounts or presumed quote",()=>{
  const w=create(),d=start(w);
  const result=w.recommend({draft:d,buyer:buyer(d),costs:costs(d,{actualAmount:9_999,realDemand:12})});
  assert.equal(result.action,"verify_one_scoped_local_cost");
  assert.equal(result.rowIndex,1);
  assert.equal(result.intentBasis.costs,"fictional_rehearsal");
  assert.equal(result.requiresSpend,false);
  assert.equal(result.contactAuthorized,false);
  assert.equal(result.paymentAuthorized,false);
  assert(!JSON.stringify(result).includes("9999"));
  assert(!Object.hasOwn(result,"demand"));
});

test("unknown, explicitly zero, and positive business cash do not choose the action or imply eligibility",()=>{
  const w=create(),d=start(w);
  const examples=[
    [undefined,"unknown"],
    [cash(d,"unknown",0),"unknown"],
    [cash(d,"zero",undefined),"unknown"],
    [cash(d,"zero",0),"zero"],
    [cash(d,"positive",500),"positive"],
    [cash(d,"positive",0),"unknown"],
    [cash(d,"positive",100,{scope:"household"}),"unknown"],
    [cash(d,"positive",-10),"unknown"],
  ];
  for(const [packet,kind] of examples){
    const next=w.recommend({draft:d,buyer:buyer(d),costs:costs(d),cash:packet});
    assert.equal(next.action,"verify_one_scoped_local_cost");
    assert.equal(next.rowIndex,1);
    assert.equal(next.intentBasis.cash,kind);
    assert(!Object.hasOwn(next,"cashPaise"));
    assert(!Object.hasOwn(next,"eligibility"));
  }
});

test("a complete fictional estimate does not become spending, store, demand, or debt advice",()=>{
  const w=create(),d=start(w);
  const next=w.recommend({draft:d,buyer:buyer(d),
    costs:costs(d,{state:"complete",rows:["selected_fictional_quote","selected_fictional_quote"]}),cash:cash(d,"zero",0)});
  assert.equal(next.action,"rehearse_small_no_spend");
  assert.equal(next.reason,"fictional_estimate_only");
  assert.equal(next.rowIndex,null);
  for(const field of ["requiresSpend","contactAuthorized","paymentAuthorized"])assert.equal(next[field],false);
  for(const field of ["recommendDebt","suggestLender","marketDemand","availability","approvedLoan","paid"])assert(!Object.hasOwn(next,field));
});

test("an unresolved fictional exception prevents moving on without a no-spend fallback",()=>{
  const w=create(),d=start(w);
  const common={draft:d,buyer:buyer(d),costs:costs(d)};
  const stop=w.recommend({...common,exception:exception(d,"unresolved")});
  assert.deepEqual([stop.action,stop.reason],["pause","exception_unresolved"]);
  const practise=w.recommend({...common,exception:exception(d,"unresolved","no_spend")});
  assert.deepEqual([practise.action,practise.reason],["rehearse_small_no_spend","rehearse_exception_only"]);
  assert.equal(practise.intentBasis.exception,"fictional_rehearsal");
  assert.equal(practise.rowIndex,null);
  const different=w.recommend({...common,exception:exception(d,"rehearsed")});
  assert.equal(different.action,"verify_one_scoped_local_cost");
});

test("stale, foreign, cloned, and wrong-scope evidence stays paused",()=>{
  const w=create(),d=start(w), foreign=start(create());
  assert.equal(w.recommend({draft:{...d},buyer:buyer(d)}).reason,"stale_draft");
  for(const fields of [{buyer:buyer(foreign)},{costs:costs(foreign)},{exception:exception(foreign,"rehearsed")},
    {cash:cash(foreign,"positive",600)}])assert.equal(w.recommend({draft:d,...fields}).reason,"stale_context");
  assert.equal(w.recommend({draft:d,buyer:buyer(d,{buyerKey:"other-buyer"})}).reason,"wrong_buyer_scope");
  assert.equal(w.recommend({draft:d,buyer:buyer(d),costs:costs(d,{deliveryKey:scope.sellingKey})}).reason,"wrong_quote_scope");
  assert.equal(w.recommend({draft:d,buyer:buyer(d),costs:costs(d,{asOf:"2026-12-19"})}).reason,"wrong_quote_date");
  for(const validThrough of [null,"2026-12-19","2026-11-31"]){
    const got=w.recommend({draft:d,buyer:buyer(d),costs:costs(d,{validThrough})});
    assert.equal(got.action,"pause");
    assert.equal(got.reason,"stale_quote_terms");
  }
  assert.equal(w.recommend({draft:d,buyer:buyer(d),costs:costs(d,{validThrough:scope.asOf})}).action,
    "verify_one_scoped_local_cost");
});

test("a correction names the affected roles and needs explicit review before fresh inputs can advance",()=>{
  const w=create(),base=start(w);
  assert.equal(w.correct({draft:base,scope:{...scope}}),base);
  const d=w.correct({draft:base,scope:{...scope,operatingKey:"prep-c"}});
  assert.notEqual(d,base);
  assert.equal(w.recommend({draft:base,buyer:buyer(base)}).reason,"stale_draft");
  assert.equal(w.recommend({draft:d,buyer:buyer(base)}).reason,"stale_context");
  assert.equal(w.recommend({draft:d,buyer:buyer(d)}).action,"review_changed_plan");
  assert.deepEqual(w.recommend({draft:d}).reviewFields,["operatingKey"]);
  const d2=w.correct({draft:d,scope:{...scope,operatingKey:"prep-c",asOf:"2026-12-22"}});
  assert.deepEqual(w.recommend({draft:d2}).reviewFields,["operatingKey","asOf"]);
  assert.equal(w.acknowledge({draft:d2,reviewed:false}),null);
  assert.equal(w.recommend({draft:d2}).action,"review_changed_plan");
  const reviewed=w.acknowledge({draft:d2,reviewed:true});
  assert.equal(w.recommend({draft:d2,stop:true}).reason,"stale_draft");
  assert.equal(w.recommend({draft:reviewed,buyer:buyer(reviewed)}).action,"rehearse_small_no_spend");
  assert.equal(w.recommend({draft:reviewed,costs:costs(reviewed)}).reason,"wrong_quote_date");
});

test("missing delivery scope and missing rows never borrow from another place",()=>{
  const w=create(),d=start(w,{deliveryKey:null,asOf:null});
  const next=w.recommend({draft:d,buyer:buyer(d),costs:costs(d,{deliveryKey:null,asOf:null,rows:["unpriced"]})});
  assert.equal(next.action,"rehearse_small_no_spend");
  assert.equal(next.reason,"cost_scope_or_rows_missing");
  assert.equal(next.rowIndex,null);
  assert.equal(w.recommend({draft:d,buyer:buyer(d),costs:costs(d,{deliveryKey:null,asOf:null})}).reason,"wrong_quote_scope");
});

test("claimed outside verification and invalid packets do not progress even inside the same receipt",()=>{
  const w=create(),d=start(w);
  for(const key of ["buyer","costs","cash","exception"]){
    const next=w.recommend({draft:d,[key]:{draft:d,basis:"externally_verified",state:"complete"}});
    assert.equal(next.action,"pause");
    assert.equal(next.reason,"unsupported_evidence");
  }
  assert.equal(w.recommend({draft:d,costs:costs(d,{rows:Array(1)})}).reason,"invalid_context");
  assert.equal(w.recommend({draft:d,costs:costs(d,{state:"complete",rows:["unpriced"]})}).reason,"invalid_context");
  assert.equal(w.begin({fictional:false,intent:"ordinary_planning",scope}),null);
  assert.equal(w.recommend({draft:d}).reason,"stale_draft");
  assert.equal(w.begin({fictional:true,intent:"regulated",scope}),null);
  assert.equal(start(w,{asOf:"2026-02-30"}),null);
});

test("results and receipts are immutable, clear removes the receipt, and browser classic script agrees",()=>{
  const w=create(),d=start(w);
  const next=w.recommend({draft:d,buyer:buyer(d),costs:costs(d),cash:cash(d,"zero",0)});
  assert(Object.isFrozen(next)&&Object.isFrozen(next.intentBasis)&&Object.isFrozen(next.reviewFields)&&Object.isFrozen(d));
  const sandbox=vm.createContext({});
  vm.runInContext(source,sandbox);
  const same=vm.runInContext("OpenBusinessNextStep.create()",sandbox), other=start(same);
  const copied=same.recommend({draft:other,buyer:buyer(other),costs:costs(other),cash:cash(other,"zero",0)});
  assert.equal(JSON.stringify(copied),JSON.stringify(next));
  for(const k of ["localStorage","fetch","navigator","indexedDB"])assert.equal(sandbox[k],undefined);
  assert.equal(w.recommend({draft:d,stop:true}).reason,"cleared");
  assert.equal(w.recommend({draft:d,buyer:buyer(d)}).reason,"stale_draft");
  assert.equal(w.clear().action,"pause");
});
