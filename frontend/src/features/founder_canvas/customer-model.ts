import { authoredText, type TextIssue } from "./model.ts";

export const customerLimits = { show: 160, buyer: 80, watch: 120, signal: 120 } as const;
export const customerFields = ["show", "buyer", "watch", "signal"] as const;
export type CustomerField = typeof customerFields[number];
type Fields = Readonly<Record<CustomerField, string>>;
type Source = Readonly<{ idea: string; trial: string; buyer: string }>;
export type CustomerDraft = Readonly<{ source: Source; fields: Fields; plan: Fields | null; reviewAgain: boolean }>;
export type CustomerIssue = Readonly<{ field: CustomerField; reason: TextIssue }>;

// Accepted-in-practice wording, not identities, verified facts or leads.
export function openCustomerDraft(input: Source, previous: CustomerDraft | null): CustomerDraft | null {
  const idea = authoredText(input.idea, 160, true, true);
  const trial = authoredText(input.trial, customerLimits.show, true, true);
  const buyer = authoredText(input.buyer, customerLimits.buyer);
  if (!idea.ok || !trial.ok || !buyer.ok) return null;
  const source = { idea: idea.value, trial: trial.value, buyer: buyer.value };
  if (!previous || previous.source.idea !== source.idea) {
    return { source, fields: { show: source.trial, buyer: source.buyer, watch: "", signal: "" }, plan: null, reviewAgain: false };
  }
  const trialChanged = previous.source.trial !== source.trial;
  const buyerChanged = previous.source.buyer !== source.buyer;
  if (!trialChanged && !buyerChanged) return previous;
  return {
    source,
    fields: {
      ...previous.fields,
      show: trialChanged ? source.trial : previous.fields.show,
      buyer: buyerChanged ? source.buyer : previous.fields.buyer,
    },
    plan: null,
    reviewAgain: true,
  };
}

export function editCustomerField(draft: CustomerDraft, field: CustomerField, value: string): CustomerDraft {
  return { ...draft, fields: { ...draft.fields, [field]: value }, plan: null };
}

export function confirmCustomerPlan(draft: CustomerDraft):
  { ok: true; draft: CustomerDraft } | { ok: false; draft: CustomerDraft; issue: CustomerIssue } {
  const fields = { ...draft.fields };
  for (const field of customerFields) {
    const checked = authoredText(fields[field], customerLimits[field], true, field === "show");
    if (!checked.ok) {
      if (checked.issue === "private" || checked.issue === "unsupported") fields[field] = "";
      return { ok: false, draft: { ...draft, fields, plan: null }, issue: { field, reason: checked.issue } };
    }
    fields[field] = checked.value;
  }
  return { ok: true, draft: { ...draft, fields, plan: fields, reviewAgain: false } };
}
