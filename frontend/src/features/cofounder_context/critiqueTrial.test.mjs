import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {chooseCritiqueTrial as choose,reviewCritiqueFinding as review,reviewCritiqueDifference as revise} from "./critiqueTrial.ts";
const fixture=JSON.parse(readFileSync(new URL("./synthetic-reviewed-critique-wire-v2.json",import.meta.url),"utf8"));
const cases=Object.fromEntries(fixture.cases.map(c=>{
  const bytes=Buffer.from(c.sseBase64,"base64");assert.equal(createHash("sha256").update(bytes).digest("hex"),c.sha256);
  const event=JSON.parse(bytes.toString("utf8").split("\n").find(l=>l.startsWith("data: ")).slice(6));
  return [c.name,event.payload.reviewed_intent_result];
}));
const buyer="ask_buyer_current_alternative",workflow="observe_current_process_without_contact";
const both=cases["en-two"], talk=cases["te-talk"], watch=cases["hi-watch"];
test("actual registered bilingual/English V2 results retain only their returned routes",()=>{
  for(const route of [buyer,workflow]) assert.ok(choose(both,route));
  assert.ok(choose(talk,buyer));assert.equal(choose(talk,workflow),null);
  assert.ok(choose(watch,workflow));assert.equal(choose(watch,buyer),null);
  for(const name of ["en-hypothesis","te-unknown","hi-neither"]){
    for(const route of [buyer,workflow]) assert.equal(choose(cases[name],route),null);
  }
});
const expected=[
  [buyer,"buyer_reports_alternative_works","reconsider_differentiator","compare_switching_costs"],
  [buyer,"buyer_reports_unmet_need","limited_retest","ask_if_small_change_would_help"],
  [workflow,"workflow_observed_works","reconsider_differentiator","identify_different_step"],
  [workflow,"workflow_friction_observed","limited_retest","test_one_changed_step"],
  [buyer,"inconclusive","clarify","clarify_buyer_report"],
  [workflow,"inconclusive","clarify","clarify_observation"],
  [buyer,"not_tried","pause","wait_no_spend"],
  [workflow,"not_tried","pause","wait_no_spend"],
];
test("counterevidence, limited retest, uncertainty, and no attempt yield materially different next checks",()=>{
  for(const [route,finding,decision,next] of expected){
    const r=review(both,route,finding);
    assert.deepEqual(r,{route,finding,provenance:"founder_report_only",action_authorized:false,
      limitation: route===buyer?"reported_words_not_observed_behavior":"observed_workflow_not_buyer_preference",
      decision,next});
  }
});
test("reported words never masquerade as observed workflow; no route substitution or unsupported fact",()=>{
  for(const [route,finding] of [[buyer,"workflow_observed_works"],[buyer,"workflow_friction_observed"],
      [workflow,"buyer_reports_unmet_need"],[workflow,"buyer_reports_alternative_works"],[buyer,"paid_for_it"],
      [workflow,"demand_proven"],["another_route","not_tried"]]) assert.equal(review(both,route,finding),null);
  assert.equal(review(talk,workflow,"workflow_observed_works"),null);
  assert.equal(review(watch,buyer,"buyer_reports_unmet_need"),null);
});
test("relevant findings enable explicitly reviewed private changed hypothesis, not tested revised arm",()=>{
  for(const [route,finding] of expected.slice(0,4)){
    for(const difference of ["  Try a clearly named change  ","ఒక చిన్న మార్పు","एक छोटा बदलाव"]){
      const old=review(both,route,finding), r=revise(both,route,finding,difference,true);
      assert.deepEqual(r,{...old,difference,stage:"proposed_not_tested",
        next:route===buyer?"recheck_one_change_with_buyer":"observe_same_step_again"});
      assert.ok(Object.isFrozen(r));
    }
  }
});
test("unclear / untried / unrelated route / unreviewed or blank literal cannot certify a new trial",()=>{
  for(const [route,finding] of expected.slice(4)) assert.equal(revise(both,route,finding,"one change",true),null);
  for(const text of [""," ","x".repeat(241),"a\nb","\u0000value"]) assert.equal(revise(both,buyer,"buyer_reports_unmet_need",text,true),null);
  assert.equal(revise(watch,buyer,"buyer_reports_unmet_need","change",true),null);
  for(const confirm of [undefined,false,1,"true"])assert.equal(revise(both,buyer,"buyer_reports_unmet_need","one change",confirm),null);
  assert.equal(revise(both,buyer,"buyer_reports_unmet_need","x".repeat(240),true).stage,"proposed_not_tested");
});
test("unknown version, unrelated reply, duplicate/contradictory routes and invented capability do not adopt",()=>{
  const o=both.options;
  const altered=[
    {...both,version:3},{...both,action_authorized:true},{...both,evidence:"verified"},
    {...both,options:[o[0],o[0]]},{...both,options:[o[0]]},{...both,options:[...o,o[0]]},
    {...both,options:[{...o[0],limitation:"proof"},o[1]]},
    {...both,question:"new question"},{...both,option:o[0]},
    {...talk,option:watch.option},{...watch,held_prerequisite:"observation_reported_unavailable"},
    null,{}, {...cases["en-hypothesis"],options:o}];
  for(const result of altered) for(const route of [buyer,workflow]){
    assert.equal(choose(result,route),null);assert.equal(review(result,route,"not_tried"),null);
  }
});
test("immutable report retains original choice and nothing changes prior wire bytes",()=>{
  const before=JSON.stringify(both);
  const a=choose(both,buyer);const old=review(both,buyer,"buyer_reports_alternative_works");
  const proposed=revise(both,buyer,old.finding,"Lower friction",true);
  assert.ok(Object.isFrozen(a)&&Object.isFrozen(a.findings)&&Object.isFrozen(old)&&Object.isFrozen(proposed));
  assert.equal(proposed.finding,old.finding);assert.equal(proposed.provenance,old.provenance);
  assert.equal(old.next,"compare_switching_costs");assert.equal(JSON.stringify(both),before);
});
