'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const vm=require('node:vm');
const sandbox=vm.createContext({});
for(const file of ['vernacular-clues.js','intake.js','evidence-checklist.js']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),sandbox,{filename:file});
}
const intake=sandbox.OpenBusinessIntake;
const make=()=>sandbox.OpenBusinessEvidenceChecklist.create(intake);
const baseline={
  idea:'Fictional touring diagram rental',
  question:'What’s one sample box fetching at the market today?',
  locality:'Fictional sourcing market',
  buyer:'Fictional theatre crews',
};
const accepted={fictional:true,selected:true,context:baseline,
  scope:{sellingKey:'selling-only',operatingKey:'operating-only'}};
test('only a separate explicit founder choice may create a local reference draft from the real unknown result',()=>{
  const engine=make();
  const route=intake.intake(baseline);
  assert.equal(route.intent,'open_question');
  assert.equal(route.clarification,'desired_decision');
  assert.equal(route.matchedIntents.length,0);
  assert.equal(engine.begin(accepted).reason,'no_supported_evidence_question');
  assert.equal(engine.beginSelectedRate({...accepted,selected:'yes'}).reason,'explicit_rate_practice_required');
  assert.equal(engine.beginSelectedRate({...accepted,fictional:false}).reason,'explicit_rate_practice_required');
  const choice=engine.beginSelectedRate(accepted);
  assert.equal(choice.reason,'select_one_explicit_practice_topic');
  assert.deepEqual([...choice.topics],['rate_evidence']);
  assert.equal(choice.value,null);
  assert.equal(choice.evidenceState,'not_verified');
  assert.equal(route.facts.question,baseline.question);
  for(const word of Object.values(baseline)) assert.ok(!JSON.stringify(choice).includes(word));
  const next=engine.select({draft:choice.draft,selected:true,topic:'rate_evidence',localityRole:'delivery'});
  assert.equal(next.status,'clarify');
  assert.equal(next.clarification,'supply_selected_place_only');
  const permitted=engine.select({draft:choice.draft,selected:true,topic:'rate_evidence',localityRole:'operating'});
  assert.equal(permitted.referenceType,'dated_local_quote');
  assert.equal(permitted.value,null);
  assert.equal(permitted.evidenceState,'not_verified');
  assert.equal(engine.select({draft:choice.draft,selected:true,topic:'funding_evidence'}).reason,'topic_not_routed');
});

test('manual entry never upgrades genuinely routed, mixed, private, unsupported or unrelated questions',()=>{
  const engine=make();
  for(const question of [
    'What are the local prices?', 'What are the local prices and what should I charge?',
    'What loan can I apply for?', 'Do I need a permit?', 'May I provide a medical diagnosis?',
    'How can I find my first customer?', 'Who won the match?',
    'Can I make explosives?', 'This synthetic marker is sample@example.invalid',
  ]){
    const actual=engine.beginSelectedRate({...accepted,context:{...baseline,question}});
    assert.equal(actual.status,'unknown',question);
    assert.equal(actual.draft,null,question);
  }
  for(const idea of ['',null]) assert.equal(engine.beginSelectedRate({...accepted,context:{...baseline,idea}}).draft,null);
});

test('delivery and a new manual or routed turn invalidate older opaque receipts',()=>{
  const engine=make();
  const old=engine.beginSelectedRate(accepted);
  const fresh=engine.beginSelectedRate({...accepted,scope:{...accepted.scope,deliveryKey:'explicit-delivery'}});
  const candidate={selected:true,topic:'rate_evidence',localityRole:'delivery'};
  assert.equal(engine.select({...candidate,draft:old.draft}).reason,'stale_draft');
  const shown=engine.select({...candidate,draft:fresh.draft});
  assert.equal(shown.status,'check');
  assert.equal(shown.evidenceState,'not_verified');
  assert.doesNotMatch(JSON.stringify(shown),/explicit-delivery|Fictional sourcing market/);
  const actual=engine.begin({...accepted,context:{...baseline,question:'What are the wholesale prices?'}});
  assert.equal(actual.reason,'select_one_routed_topic');
  assert.equal(engine.select({...candidate,draft:fresh.draft}).reason,'stale_draft');
});
