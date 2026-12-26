import assert from "node:assert/strict";
import test from "node:test";
import { createCustomerGoalAuthority, customerGoalInvitation } from "./customer-goal.ts";

test("only the current owner may queue one explicitly chosen first-buyer capability, then consume it once", () => {
  const left = createCustomerGoalAuthority(), right = createCustomerGoalAuthority();
  const a = left.createScope(), b = right.createScope();
  left.activate(a); right.activate(a);
  assert.equal(right.current(a), false);
  right.activate(b);
  for (const choice of ["existingOrder", "quoteOrDescribe", "unsure", "guessed", null]) {
    assert.equal(left.issue(a, choice), null);
  }
  const receipt = left.issue(a, "ownFirstBuyer");
  assert.ok(Object.isFrozen(receipt));
  assert.deepEqual(Reflect.ownKeys(receipt), []);
  assert.equal(left.consume(a, receipt), false);
  assert.equal(left.queue(a, { ...receipt }), false);
  assert.equal(right.queue(a, receipt), false);
  assert.equal(left.queue(b, receipt), false);
  assert.equal(left.queue(a, receipt), true);
  assert.equal(left.queue(a, receipt), false);
  assert.equal(left.issue(a, "ownFirstBuyer"), null);
  assert.equal(left.consume(a, receipt), true);
  assert.equal(left.consume(a, receipt), false);
});

test("retirement and replacement never restore stale choices, yet a genuine current choice can proceed", () => {
  const owner = createCustomerGoalAuthority(), exact = owner.createScope(), newer = owner.createScope();
  owner.activate(exact);
  const retired = owner.issue(exact, "ownFirstBuyer");
  const replacement = owner.issue(exact, "ownFirstBuyer");
  owner.revoke(retired); // Retained old local dismissal cannot suppress a newer selection.
  assert.equal(owner.queue(exact, retired), false);
  assert.equal(owner.queue(exact, replacement), true);
  owner.retire();
  assert.equal(owner.consume(exact, replacement), false);
  owner.activate(newer);
  assert.equal(owner.current(exact), false);
  assert.equal(owner.queue(newer, replacement), false);
  const current = owner.issue(newer, "ownFirstBuyer");
  assert.equal(owner.queue(newer, current), true);
  owner.revoke(current);
  assert.equal(owner.consume(newer, current), false);
  const fresh = owner.issue(newer, "ownFirstBuyer");
  assert.equal(owner.queue(newer, fresh), true);
  assert.equal(owner.consume(newer, fresh), true);
});

test("absent, primitive, unissued, copied and permanently retired scopes cannot open a capability", () => {
  const owner = createCustomerGoalAuthority(), other = createCustomerGoalAuthority();
  const foreign = other.createScope(), local = owner.createScope();
  for (const wrong of [null, undefined, "", 0, true, Symbol("absent"), () => {}, {}, [],
    { ...local }, foreign]) {
    owner.activate(wrong);
    assert.equal(owner.current(wrong), false);
    const leaked = owner.issue(wrong, "ownFirstBuyer");
    assert.equal(leaked, null);
    assert.equal(owner.queue(wrong, leaked), false);
    assert.equal(owner.consume(wrong, leaked), false);
  }
  assert.equal(owner.current(local), false);
  assert.equal(owner.issue(local, "ownFirstBuyer"), null);
  owner.activate(local);
  assert.equal(owner.current(local), true);
  const accepted = owner.issue(local, "ownFirstBuyer");
  assert.ok(accepted);
  owner.activate(null);
  owner.activate(foreign);
  assert.equal(owner.current(local), true);
  assert.equal(owner.queue(local, accepted), true);
  owner.retire();

  for (const wrong of [null, foreign, local]) {
    owner.activate(wrong);
    assert.equal(owner.current(wrong), false);
    const leaked = owner.issue(wrong, "ownFirstBuyer");
    assert.equal(leaked, null);
    assert.equal(owner.queue(wrong, accepted), false);
    assert.equal(owner.consume(wrong, accepted), false);
    assert.equal(owner.queue(wrong, leaked), false);
    assert.equal(owner.consume(wrong, leaked), false);
  }
  const fresh = owner.createScope();
  owner.activate(fresh);
  const exact = owner.issue(fresh, "ownFirstBuyer");
  assert.ok(exact);
  assert.equal(owner.queue(fresh, { ...exact }), false);
  assert.equal(owner.queue(fresh, exact), true);
  assert.equal(owner.consume(fresh, exact), true);
  assert.equal(owner.consume(fresh, exact), false);
  assert.equal(owner.queue(fresh, exact), false);
  const next = owner.createScope();
  owner.activate(next);
  owner.activate(fresh);
  assert.equal(owner.current(next), true);
  assert.equal(owner.current(fresh), false);
});

test("chooser eligibility uses only known existing customer clues, not blank, blocked, or generic outcomes", () => {
  assert.equal(customerGoalInvitation({ kind: "practice", next: "firstCustomer", buyerMissing: false,
    question: "How can I find my first customer?" }), "firstBuyerClue");
  assert.equal(customerGoalInvitation({ kind: "cannotAnswerOffline", reason: "unrecognized",
    question: "Please help me with my first customer." }), "customerClarification");
  for (const guide of [null, { kind: "empty" }, { kind: "blocked", issue: "private" },
    { kind: "localPriceUnavailable", next: "writtenQuoteTerms", question: "Local maize price?" },
    { kind: "practice", next: "assumptionEstimate", question: "What will setup cost?", buyerMissing: false },
    ...["mixed", "evidence", "unrelated", "otherDecision", "unavailable"].map(reason => ({
      kind: "cannotAnswerOffline", reason, question: "Please help me with my first customer.",
    })),
    { kind: "cannotAnswerOffline", reason: "unrecognized", question: "An earlier buyer canceled." }]) {
    assert.equal(customerGoalInvitation(guide), null);
  }
});
