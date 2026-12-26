import test from "node:test";
import assert from "node:assert/strict";
import { discoveryTrialSeed, emptyDiscoveryTrial, trialHypothesis } from "./discovery-trial.ts";

test("the sample needs only time and existing tools, and the conversation needs only time and one potentially willing person", () => {
  for (const time of ["yes","no","unsure",null]) {
    for (const tools of ["yes","no","unsure",null]) {
      for (const person of ["yes","no","unsure",null]) {
        const d = { ...emptyDiscoveryTrial, time, tools, person };
        const example = trialHypothesis("oneExample", d), conversation = trialHypothesis("guidedStep",d);
        assert.deepEqual(example.requirements,[{field:"time",answer:time},{field:"tools",answer:tools}]);
        assert.deepEqual(conversation.requirements,[{field:"time",answer:time},{field:"person",answer:person}]);
        assert.equal(example.notRequired,"person");
        assert.equal(conversation.notRequired,"tools");
        assert.equal(example.scope,time==="yes" && tools==="yes" ? "usingWhatYouHave" : "paper");
        assert.equal(conversation.scope,time==="yes" && person==="yes" ? "usingWhatYouHave" : "paper");
        assert.equal(example.limiting,time!=="yes" ? "time" : tools!=="yes" ? "tools" : null);
        assert.equal(conversation.limiting,time!=="yes" ? "time" : person!=="yes" ? "person" : null);
      }
    }
  }
});

test("models missing requirements as no-spend paper, and keeps the separate later-cost opt-in conservative", () => {
  const ready = { ...emptyDiscoveryTrial, time: "yes", tools: "no", person: "yes", spend: "reviewCosts" };
  assert.equal(trialHypothesis("oneExample",ready).cash,"noSpend");
  assert.equal(trialHypothesis("guidedStep",ready).cash,"unknown");
  assert.equal(trialHypothesis("guidedStep",{...ready,person:null}).cash,"noSpend");
  assert.equal(trialHypothesis("guidedStep",{...ready,spend:null}).cash,"noSpend");
  const noReceiverSample = { ...ready, tools: "yes", person: "unsure" };
  assert.equal(trialHypothesis("oneExample",noReceiverSample).scope,"usingWhatYouHave");
  assert.equal(trialHypothesis("oneExample",noReceiverSample).cash,"noSpend");
  const noTime = {...ready,time:"no",tools:"yes"};
  assert.equal(trialHypothesis("oneExample",noTime).cash,"noSpend");
  assert.equal(trialHypothesis("guidedStep",noTime).cash,"noSpend");
});

test("distinct literal, editable draft seeds contain no coordinates, financing, product assumptions, customer, quantity or receipt", () => {
  const subject="Bag ki zip  తెలుగులో ठीक करना";
  const yes = {...emptyDiscoveryTrial,time:"yes",tools:"yes",person:"yes"};
  for (const locale of ["en","te","hi"]) {
    for (const choice of ["oneExample","guidedStep"]) {
      const a = discoveryTrialSeed(choice,yes,subject,locale);
      const b = discoveryTrialSeed(choice,{...yes,time:"no"},subject,locale);
      assert.ok(a.offer.endsWith(subject));
      assert.ok(b.offer.endsWith(subject));
      assert.notEqual(a.offer,b.offer);
      assert.deepEqual(Object.keys(a).sort(),["cash","offer","unit"]);
      assert.equal(a.cash,"noSpend");
    }
  }
  assert.equal(discoveryTrialSeed("guidedStep",yes,"", "en"),null);
  assert.equal(discoveryTrialSeed("guidedStep",yes,"sample@example.invalid", "en"),null);
  assert.equal(discoveryTrialSeed("guidedStep",{...yes,subjectRejected:true},subject, "en"),null);
  assert.equal(discoveryTrialSeed("guidedStep",yes,subject, "ta"),null);
});
