import test from "node:test";
import assert from "node:assert/strict";
import { buildFounderCase } from "./case-packet.ts";
import { ideaDifferenceContext, ideaFrictions, initialIdeaDifference, reviewIdeaDifference, sameIdeaDifferenceScope } from "./idea-difference.ts";

const id = {};
const markapur = { state: "founderStated", label: "Example selling area" };
const no = { state: "unknown" };
const params = {
  caseRevision: 2, intent: "critique", offer: "Repair bag zip — मरम्मत", unit: "bag", quantity: 2,
  places: { sell: markapur, work: { state: "founderStated", label: "Example work area" },
    source: { state: "founderStated", label: "Example supply area" }, deliver: { state: "founderStated", label: "Example delivery area" } },
  sellingChannel: "direct", asOf: "2032-02-29", cashChoice: "noSpend", costTerms: "partial",
};
const packet = (change = {}) => {
  const built = buildFounderCase({ ...params, ...change });
  assert.equal(built.ok,true);
  return built.packet;
};
const scope = ideaDifferenceContext(packet(), 2, 3, id).scope;
const current = { ...initialIdeaDifference(scope), friction: "wait", observation: "seen", observedScope: "same", proposal: "yes" };

test("only exact reviewed selling context, not other place roles, missing channel, or implied date", () => {
  assert.deepEqual(scope,{caseRevision:2,displayRevision:3,reviewIdentity:id,offer:params.offer,sellArea:markapur.label,channel:"direct",day:params.asOf});
  assert.deepEqual(ideaDifferenceContext(packet({places:{...params.places,sell:no}}),2,3,id),{missing:"sellingArea"});
  assert.deepEqual(ideaDifferenceContext(packet({places:{...params.places,sell:{state:"notApplicable"}}}),2,3,id),{missing:"sellingArea"});
  for (const sellingChannel of ["unsure",null]) assert.deepEqual(ideaDifferenceContext(packet({sellingChannel}),2,3,id),{missing:"channel"});
  assert.deepEqual(ideaDifferenceContext(packet({asOf:""}),2,3,id),{missing:"day"});
  assert.deepEqual(ideaDifferenceContext({...packet(),asOf:{state:"founderStated",localDay:"2031-02-29"}},2,3,id),{missing:"day"});
  assert.deepEqual(ideaDifferenceContext(packet({intent:"operate"}),2,3,id),{missing:"review"});
  assert.deepEqual(ideaDifferenceContext(packet(),3,3,id),{missing:"review"});
  assert.deepEqual(ideaDifferenceContext(packet(),2,3),{missing:"review"});
});

test("each deliberate observed same-scope match produces only its paper question; contradictions or uncertainty ask to observe/revise", () => {
  for (const friction of ideaFrictions) {
    assert.deepEqual(reviewIdeaDifference(scope,{...current,friction}),{kind:"paperCheck",friction});
  }
  for (const [change, expected] of [
    [{ friction:null }, {kind:"observe",reason:"chooseFriction"}],
    [{ friction:"definitelyDemand" }, {kind:"observe",reason:"chooseFriction"}],
    [{ observation:"notSeen" }, {kind:"observe",reason:"notSeen"}],
    [{ observation:"unsure" }, {kind:"observe",reason:"notKnown"}],
    [{ observedScope:"different" }, {kind:"observe",reason:"differentScope"}],
    [{ observedScope:"unsure" }, {kind:"observe",reason:"scopeUnknown"}],
    [{ proposal:"no" }, {kind:"revise",reason:"notAddressed"}],
    [{ proposal:"unsure" }, {kind:"revise",reason:"proposalUnknown"}],
    [{ proposal:null }, {kind:"revise",reason:"proposalUnknown"}],
  ]) assert.deepEqual(reviewIdeaDifference(scope,{...current,...change}),expected);
});

test("offer, selling role, channel, day, display, case and opaque review changes each retire the old local comparison", () => {
  for (const change of [{offer:"Different offer"},{sellArea:"Different area"},{channel:"marketplace"},{day:"2032-03-01"},
    {caseRevision:3},{displayRevision:4},{reviewIdentity:{}}]) {
    const fresh={...scope,...change};
    assert.equal(sameIdeaDifferenceScope(scope,fresh),false);
    assert.deepEqual(reviewIdeaDifference(fresh,current),{kind:"observe",reason:"stale"});
  }
  assert.equal(sameIdeaDifferenceScope(scope,{...scope}),true);
});
