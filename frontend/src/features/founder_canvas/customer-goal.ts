import { customerClarificationFor } from "./business-question-clarification.ts";
import type { QuestionGuide } from "./business-question-model.ts";

export const customerGoalChoices = ["ownFirstBuyer", "existingOrder", "quoteOrDescribe", "unsure"] as const;
export type CustomerGoalChoice = typeof customerGoalChoices[number];
export type CustomerGoalInvitation = "firstBuyerClue" | "customerClarification";

// Only existing safe customer scopes can invite the choice. This is not
// another interpreter: plain unrecognized/evidence/mixed stays paper-only.
export function customerGoalInvitation(guide: QuestionGuide | null): CustomerGoalInvitation | null {
  if (customerClarificationFor(guide)) return "customerClarification";
  return guide?.kind === "practice" && guide.next === "firstCustomer" ? "firstBuyerClue" : null;
}

declare const receiptBrand: unique symbol;
export type CustomerGoalReceipt = Readonly<{ [receiptBrand]: never }>;
export type CustomerGoalControl = Readonly<{
  stamp: object;
  ideaReady: boolean;
  buyerReady: boolean;
  current: () => boolean;
  issue: (choice: CustomerGoalChoice) => CustomerGoalReceipt | null;
  revoke: (receipt: CustomerGoalReceipt) => void;
}>;

// The sole host owns one capability bearing no literals. A selection alone
// cannot navigate: a separate Continue queues it once, and only the host's
// committed callback consumes a still-current queued capability.
export function createCustomerGoalAuthority() {
  const noScope = Symbol("no current customer goal");
  const admittedScopes = new WeakSet<object>();
  let scope: object | typeof noScope = noScope;
  let issued: CustomerGoalReceipt | null = null;
  let queued = false;
  function wasIssued(stamp: unknown): stamp is object {
    return typeof stamp === "object" && stamp !== null && admittedScopes.has(stamp);
  }
  function current(stamp: unknown): boolean {
    return wasIssued(stamp) && scope === stamp;
  }
  function retire() {
    if (scope !== noScope) admittedScopes.delete(scope);
    scope = noScope;
    issued = null;
    queued = false;
  }
  function same(stamp: unknown, value: unknown): value is CustomerGoalReceipt {
    return current(stamp) && issued !== null && issued === value;
  }
  return {
    createScope(): object {
      const stamp = Object.freeze({});
      admittedScopes.add(stamp);
      return stamp;
    },
    activate(stamp: unknown) {
      if (!wasIssued(stamp) || stamp === scope) return;
      retire();
      scope = stamp;
    },
    retire,
    current,
    issue(stamp: unknown, choice: CustomerGoalChoice): CustomerGoalReceipt | null {
      if (!current(stamp) || choice !== "ownFirstBuyer" || queued) return null;
      issued = Object.freeze({}) as CustomerGoalReceipt;
      return issued;
    },
    revoke(value: CustomerGoalReceipt) {
      if (issued !== null && issued === value) { issued = null; queued = false; }
    },
    queue(stamp: unknown, value: unknown): boolean {
      if (!same(stamp, value) || queued) return false;
      queued = true;
      return true;
    },
    consume(stamp: unknown, value: unknown): boolean {
      if (!same(stamp, value) || !queued) return false;
      issued = null;
      queued = false;
      return true;
    },
  };
}
