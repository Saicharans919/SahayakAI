import type { Intent } from "./case-packet.ts";
import type { CanonicalDecisionBasis, ChangeCondition } from "./decision-basis.ts";

// An adapter proposes a presentation choice, never the condition, facts, or text.
// The object identity belongs to this synchronous call. It is not a wire token.
export type NextCheckInput = Readonly<{
  intent: Intent; phase: "review" | "receipt"; condition: ChangeCondition;
  buyerCheckReviewed: boolean; evidence: "noneAdmitted";
}>;
export type NextCheck = "followCondition" | "askBuyerAlternative" | "compareNoSpendTasks" |
  "rehearseBuyerHandover" | "reviewCurrent";
export type NextCheckSelector = (context: NextCheckInput) => unknown;

const whenReady = {
  critique: "askBuyerAlternative", discover: "compareNoSpendTasks", operate: "rehearseBuyerHandover",
} as const satisfies Record<Intent, NextCheck>;

function permitted(context: NextCheckInput): NextCheck {
  if (context.phase !== "review" || context.condition !== "buyerNeed" || context.buyerCheckReviewed)
    return "followCondition";
  return whenReady[context.intent];
}

const referenceSelector: NextCheckSelector = context => ({
  context, proposal: { kind: "select_next_check", check: permitted(context), evidence: "noneAdmitted" },
});

// Reject extra / symbol / accessor properties. Only read plain own data fields.
// No adapter string is displayed, even when it happens to match a known label.
function dataFields(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Object.getPrototypeOf(value) !== Object.prototype ||
      Reflect.ownKeys(value).length !== keys.length) return null;
  const fields: Record<string, unknown> = Object.create(null);
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || !("value" in d) || !d.enumerable) return null;
    fields[k] = d.value;
  }
  return fields;
}

export function resolveNextCheck(intent: Intent, basis: CanonicalDecisionBasis, select = referenceSelector): NextCheck {
  const ctx = Object.freeze({ intent, phase: basis.phase, condition: basis.condition,
    buyerCheckReviewed: basis.phase === "review" && !!basis.customer, evidence: basis.evidence });
  try {
    const envelope = dataFields(select(ctx), ["context", "proposal"]);
    if (!envelope || envelope.context !== ctx) return "reviewCurrent";
    const proposal = dataFields(envelope.proposal, ["kind", "check", "evidence"]);
    if (!proposal || proposal.evidence !== ctx.evidence) return "reviewCurrent";
    if (proposal.kind === "ask_one_paper_question" && proposal.check === "reviewCurrent") return "reviewCurrent";
    const allowed = permitted(ctx);
    return proposal.kind === "select_next_check" && proposal.check === allowed ? allowed : "reviewCurrent";
  } catch {
    return "reviewCurrent";
  }
}
