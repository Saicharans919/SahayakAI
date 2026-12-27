import assert from "node:assert/strict";
import test from "node:test";
import { projectServiceUnitEstimate } from "./serviceUnitEstimate.ts";
// Fixed observation clock; specifying a future date in the form does not move today.
const project=(d)=>projectServiceUnitEstimate(d,"2028-02-29");

function base() {
  return { route:"deliver_task",locale:"en",gross:"300",
    costs:{materials:{amount:"40",timing:"before_work"},transport:{amount:"10",timing:"before_work"},
      fee:{amount:"20",timing:"withheld"},other:{amount:"0",timing:"unknown"}},completeDistinctCosts:true,
    setupMinutes:"15",unitMinutes:"30",availableMinutes:"75",
    needOn:"2028-02-29",cashOn:"2028-02-29",heldObservedOn:"2028-02-29",heldCash:"45",confirmedHeld:true };
}
const go=(patch={})=>project({...base(),...patch});
const row=(kind,patch)=>{const d=base(); Object.assign(d.costs[kind],patch); return project(d);};
test("one quoted job has distinct gross, stated-cost margin, dated cash gap and capacity, not receipt",()=>{
  assert.deepEqual(go(),{unit:"job",grossPaise:30000,directCostPaise:7000,marginPaise:23000,
    beforeWorkSubtotalPaise:5000,withholding:"fits_quote",upfrontPaise:5000,maxUnits:2,minutesForOne:45,cashGapPaise:500,
    cashEvidence:{basis:"held_on_need_day",observedOn:"2028-02-29",needOn:"2028-02-29",assessedOn:"2028-02-29",conditionalGapPaise:null},invalidFields:[]});
  assert.deepEqual(go({route:"guide_one_step"}),{...go(),unit:"session"});
});
test("paise precision, zero price and loss are not rounded/clamped/converted to money received",()=>{
  assert.equal(go({gross:"69.99"}).marginPaise,-1); assert.equal(go({gross:"0"}).marginPaise,-7000);
  assert.equal(go({gross:"70.00"}).marginPaise,0);
  assert.equal(go({gross:"0.01"}).cashGapPaise,null); assert.equal(go({heldCash:"0"}).cashGapPaise,5000);
});
test("independent projections survive missing/invalid quotes and free time",()=>{
  let r=go({gross:"",availableMinutes:""}); assert.equal(r.marginPaise,null);assert.equal(r.grossPaise,null);
  assert.equal(r.beforeWorkSubtotalPaise,5000);assert.equal(r.upfrontPaise,null);assert.equal(r.cashGapPaise,null);assert.equal(r.directCostPaise,7000);
  assert.equal(r.maxUnits,null);assert.equal(r.minutesForOne,45);assert.deepEqual(r.invalidFields,[]);
  r=go({gross:"1,000",setupMinutes:"1.5"});assert.equal(r.maxUnits,null);assert.equal(r.marginPaise,null);
  assert.deepEqual(r.invalidFields,["gross","setupMinutes"]);assert.equal(r.cashGapPaise,null);
});
test("unattested completeness/distinctness withholds totals but not time, quote",()=>{
  const r=go({completeDistinctCosts:false});assert.equal(r.grossPaise,30000);assert.equal(r.maxUnits,2);
  for (const k of ["directCostPaise","marginPaise","upfrontPaise","cashGapPaise"]) assert.equal(r[k],null);
});
test("unpriced fee explicitly withheld cannot consume upfront cash; unknown time of a nonzero fee can",()=>{
  let r=row("fee",{amount:""});assert.equal(r.marginPaise,null);assert.equal(r.directCostPaise,null);
  assert.equal(r.beforeWorkSubtotalPaise,5000);assert.equal(r.upfrontPaise,null);assert.equal(r.cashGapPaise,null);
  r=row("fee",{timing:"unknown"});assert.equal(r.marginPaise,23000);assert.equal(r.cashGapPaise,null);assert.equal(r.upfrontPaise,null);
  r=row("fee",{timing:"after_work"});assert.equal(r.marginPaise,23000);assert.equal(r.upfrontPaise,5000);
  r=row("fee",{timing:"before_work"});assert.equal(r.marginPaise,23000);assert.equal(r.upfrontPaise,7000);assert.equal(r.cashGapPaise,2500);
});
test("unknown mandatory upfront cost blocks totals; explicit zero isn't unknown",()=>{
  const a=row("materials",{amount:""}),b=row("materials",{amount:"0"});
  assert.equal(a.marginPaise,null);assert.equal(a.upfrontPaise,null);assert.equal(a.cashGapPaise,null);assert.equal(a.maxUnits,2);
  assert.equal(b.marginPaise,27000);assert.equal(b.upfrontPaise,1000);assert.equal(b.cashGapPaise,0);
  assert.equal(row("other",{timing:"unknown",amount:"0.01"}).upfrontPaise,null);
});
test("future/previous/blank/impossible day, promised cash or blank held amount cannot cover spend",()=>{
  for (const p of [{needOn:""},{cashOn:""},{needOn:"2028-02-28"},{cashOn:"2028-03-01"},
      {cashOn:"2027-02-29",needOn:"2027-02-29"},{cashOn:"2028-02-30",needOn:"2028-02-30"},
      {needOn:"2028-03-01",cashOn:"2028-03-01"},{heldObservedOn:""},{needOn:"0000-01-01",cashOn:"0000-01-01"},{needOn:"1-1-1",cashOn:"1-1-1"},{confirmedHeld:false},{heldCash:""}]){
    const r=go(p);assert.equal(r.cashGapPaise,null);assert.equal(r.upfrontPaise,5000);assert.equal(r.marginPaise,23000);
  }
  assert.equal(go({heldCash:"50"}).cashGapPaise,0);assert.deepEqual(go({cashOn:"1900-02-29"}).invalidFields,["cashOn"]);
  assert.equal(go({needOn:"2000-02-29",cashOn:"2000-02-29",heldCash:"49.99"}).cashGapPaise,null);
});
test("time capacity floors whole units; zero free time is real; setup once independent of quantity, cash",()=>{
  for (const [availableMinutes,expected] of [["0",0],["14",0],["15",0],["44",0],["45",1],["74",1],["75",2],["1440",47]]){
    const r=go({availableMinutes});assert.equal(r.maxUnits,expected);assert.equal(r.minutesForOne,45);
  }
  for(const t of ["0","-1","2.5","1441"," 30"]){ const r=go({unitMinutes:t});assert.equal(r.maxUnits,null);
    assert.deepEqual(r.invalidFields,["unitMinutes"]);assert.equal(r.cashGapPaise,500); }
  assert.equal(go({setupMinutes:"0",availableMinutes:"1440",unitMinutes:"1"}).maxUnits,1440);
});
test("each of three numeral sets exact; mixed scripts not interpreted as a different value",()=>{
  for (const [locale,zero] of [["en",0x30],["hi",0x966],["te",0xc66]]){
    const loc=t=>t.replace(/[0-9]/g,c=>String.fromCharCode(zero+Number(c)));
    const d=base();d.locale=locale;
    for(const k of ["gross","heldCash","setupMinutes","unitMinutes","availableMinutes"]) d[k]=loc(d[k]);
    for(const line of Object.values(d.costs)) line.amount=loc(line.amount);
    assert.deepEqual(project(d),go());if(locale!=="en") assert.deepEqual(go({locale,heldCash:loc("4")+"5"}).invalidFields,["heldCash"]);
  }
});
test("input limit bound applies separately, never rounding/overflowing or hiding a signed total",()=>{
  const d=base();for(const c of Object.values(d.costs)) {c.amount="999999.99";c.timing="before_work";}
  const r=project({...d,gross:"0"});assert.equal(r.directCostPaise,399999996);assert.equal(r.marginPaise,-399999996);
  assert.equal(r.upfrontPaise,399999996);assert.equal(r.cashGapPaise,399995496);
  assert.deepEqual(go({gross:"1000000.00"}).invalidFields,["gross"]);assert.deepEqual(go({gross:"1.999"}).invalidFields,["gross"]);
});
test("only explicitly selected route and supported locale, stable function no mutation or side effects",()=>{
  assert.throws(()=>go({route:""}),RangeError);assert.throws(()=>go({locale:"ta"}),RangeError);
  const d=base();const snap=JSON.stringify(d);const r=project(d);assert.equal(JSON.stringify(d),snap);
  assert.ok(Object.isFrozen(r));assert.ok(Object.isFrozen(r.invalidFields));assert.deepEqual(project(d),r);
});

test("deductions known to exceed this one quote cannot be counted as entirely withheld",()=>{
  const d=base();d.gross="20";
  assert.equal(project(d).cashGapPaise,500); // exactly covered quoted deduction is coherent.
  d.costs.other={amount:"0.01",timing:"withheld"};
  const r=project(d);assert.deepEqual(r.invalidFields,["withheldExceedsGross"]);
  assert.equal(r.marginPaise,-5001);assert.equal(r.directCostPaise,7001);
  assert.equal(r.upfrontPaise,null);assert.equal(r.cashGapPaise,null);assert.equal(r.maxUnits,2);
  d.costs.transport.amount="";
  assert.equal(project(d).marginPaise,null);assert.deepEqual(project(d).invalidFields,["withheldExceedsGross"]);
  d.costs.other.timing="after_work";
  assert.deepEqual(project(d).invalidFields,[]);
});

test("cash authority requires known coherent deductions; categorical before-work subtotal remains independent",()=>{
  const d=base();d.gross="";
  let r=project(d);assert.equal(r.withholding,"needs_amount_or_quote");assert.equal(r.cashGapPaise,null);
  assert.equal(r.upfrontPaise,null);assert.equal(r.beforeWorkSubtotalPaise,5000);assert.equal(r.marginPaise,null);
  d.costs.fee.amount="0";r=project(d);assert.equal(r.withholding,"none");assert.equal(r.cashGapPaise,500);
  d.costs.fee={amount:"",timing:"after_work"};r=project(d);assert.equal(r.cashGapPaise,500);assert.equal(r.directCostPaise,null);
  d.costs.fee={amount:"",timing:"withheld"};r=project(d);assert.equal(r.withholding,"needs_amount_or_quote");assert.equal(r.cashGapPaise,null);
  d.gross="30";d.costs.fee={amount:"20",timing:"withheld"};d.costs.transport={amount:"15",timing:"withheld"};
  r=project(d);assert.equal(r.withholding,"exceeds_quote");assert.equal(r.cashGapPaise,null);assert.equal(r.beforeWorkSubtotalPaise,4000);
  assert.equal(r.marginPaise,-4500);assert.equal(r.maxUnits,2);
  d.costs.transport.amount="10";r=project(d);assert.equal(r.withholding,"fits_quote");assert.equal(r.cashGapPaise,0);
  d.costs.transport={amount:"100",timing:"after_work"};r=project(d);assert.equal(r.withholding,"fits_quote");assert.equal(r.cashGapPaise,0);
  d.costs.other={amount:"0",timing:"wrong"};r=project(d);assert.equal(r.beforeWorkSubtotalPaise,null);assert.equal(r.cashGapPaise,null);assert.deepEqual(r.invalidFields,["other.timing"]);
});

test("current versus future and historical cash remains distinct to the paisa",()=>{
  const d=base();d.costs.materials={amount:"690.01",timing:"before_work"};d.gross="1200";
  const today=project({...d,heldCash:"500",cashKind:"personally_held"});assert.equal(today.upfrontPaise,70001);assert.equal(today.cashGapPaise,20001);
  assert.equal(today.cashEvidence.basis,"held_on_need_day");assert.equal(today.cashEvidence.conditionalGapPaise,null);
  const future={...d,needOn:"2028-03-01",cashOn:"2028-02-29",heldCash:"699.98",cashKind:"personally_held",earmarkedForNeed:true};
  const r=project(future);assert.equal(r.cashGapPaise,null);assert.deepEqual(r.cashEvidence,{basis:"future_earmark",observedOn:"2028-02-29",needOn:"2028-03-01",assessedOn:"2028-02-29",conditionalGapPaise:3});
  assert.ok(Object.isFrozen(r.cashEvidence));
  const historic={...d,needOn:"2028-02-28",cashOn:"2028-02-28",heldCash:"500",cashKind:"personally_held",historicalHeld:true};
  const h=project(historic);assert.equal(h.cashGapPaise,null);assert.deepEqual(h.cashEvidence,{basis:"historical",observedOn:"2028-02-28",needOn:"2028-02-28",assessedOn:"2028-02-29",conditionalGapPaise:20001});
  for(const changed of [{earmarkedForNeed:false},{cashKind:"expected_or_owed"},{cashKind:"unknown"},{cashKind:undefined},{confirmedHeld:false},{heldObservedOn:"2028-02-28"},{cashOn:"2028-03-01"},{heldCash:""},{needOn:"2028-02-30"},{historicalHeld:true}]){
    const v=project({...future,...changed});assert.equal(v.cashGapPaise,null);assert.equal(v.cashEvidence.basis,"unknown");assert.equal(v.cashEvidence.conditionalGapPaise,null);
  }
  for(const changed of [{historicalHeld:false},{cashKind:"expected_or_owed"},{cashKind:undefined},{heldObservedOn:"2028-02-28"},{cashOn:"2028-02-27"},{earmarkedForNeed:true}]){
    const v=project({...historic,...changed});assert.equal(v.cashGapPaise,null);assert.equal(v.cashEvidence.basis,"unknown");assert.equal(v.cashEvidence.conditionalGapPaise,null);
  }
  for(const prior of [future,historic]){const late=projectServiceUnitEstimate(prior,"2028-03-01");assert.equal(late.cashGapPaise,null);assert.equal(late.cashEvidence.basis,"unknown");}
  const owed=project({...d,heldCash:"700.01",cashKind:"expected_or_owed"});assert.equal(owed.cashGapPaise,null);assert.equal(owed.cashEvidence.basis,"unknown");
});
