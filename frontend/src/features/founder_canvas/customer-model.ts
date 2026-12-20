import { authoredText, type TextIssue } from "./model.ts";

export const customerLimits = { show: 160, buyer: 80, watch: 120, signal: 120 } as const;
export const customerFields = ["show", "buyer", "watch", "signal"] as const;
export type CustomerField = typeof customerFields[number];
type Fields = Readonly<Record<CustomerField, string>>;
type Source = Readonly<{ idea: string; trial: string; buyer: string }>;
export type CustomerDecision = "notSure" | "pause";
// A selling-area change retires confirmation, not the founder's choice to stop.
type Selection = Readonly<{ choice: CustomerDecision; source: Source; fields: Fields;
  stage: "reviewed" | "sellingAreaChanged" }>;
export type CustomerDraft = Readonly<{
  source: Source; fields: Fields; plan: Fields | null; reviewAgain: boolean; selection: Selection | null;
}>;
export type CustomerIssue = Readonly<{ field: CustomerField; reason: TextIssue }>;

// Accepted-in-practice wording, not identities, verified facts or leads.
export function openCustomerDraft(input: Source, previous: CustomerDraft | null): CustomerDraft | null {
  const idea = authoredText(input.idea, 160, true, true);
  const trial = authoredText(input.trial, customerLimits.show, true, true);
  const buyer = authoredText(input.buyer, customerLimits.buyer);
  if (!idea.ok || !trial.ok || !buyer.ok) return null;
  const source = { idea: idea.value, trial: trial.value, buyer: buyer.value };
  if (!previous || previous.source.idea !== source.idea) {
    return { source, fields: { show: source.trial, buyer: source.buyer, watch: "", signal: "" }, plan: null, reviewAgain: false, selection: null };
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
    selection: null,
  };
}

export function customerDecision(draft: CustomerDraft): CustomerDecision | null {
  const selection = draft.selection;
  if (!selection || selection.source !== draft.source ||
      (selection.choice !== "notSure" && selection.choice !== "pause")) return null;
  const current = selection.stage === "reviewed"
    ? selection.fields === draft.plan
    : selection.stage === "sellingAreaChanged" && draft.plan === null && draft.reviewAgain && selection.fields === draft.fields;
  return current ? selection.choice : null;
}

export function selectCustomerDecision(draft: CustomerDraft, choice: unknown): CustomerDraft {
  if (!draft.plan || (choice !== "notSure" && choice !== "pause") || customerDecision(draft) === choice) return draft;
  return { ...draft, selection: { choice, source: draft.source, fields: draft.plan, stage: "reviewed" } };
}

// The selling area itself isn't copied into this draft. Keep the exact
// editable wording, but don't treat a previously reviewed signal as current.
export function recheckCustomerSellingArea(draft: CustomerDraft | null): CustomerDraft | null {
  if (!draft?.plan) return draft;
  const choice = customerDecision(draft);
  return { ...draft, plan: null, reviewAgain: true,
    selection: choice ? { choice, source: draft.source, fields: draft.fields, stage: "sellingAreaChanged" } : null };
}

export function clearCustomerDecision(draft: CustomerDraft | null): CustomerDraft | null {
  return draft?.selection ? { ...draft, selection: null } : draft;
}

export function reopenCustomerPlan(draft: CustomerDraft): CustomerDraft {
  return { ...draft, plan: null, selection: null };
}

export function editCustomerField(draft: CustomerDraft, field: CustomerField, value: string): CustomerDraft {
  return { ...reopenCustomerPlan(draft), fields: { ...draft.fields, [field]: value } };
}

export function confirmCustomerPlan(draft: CustomerDraft):
  { ok: true; draft: CustomerDraft } | { ok: false; draft: CustomerDraft; issue: CustomerIssue } {
  const fields = { ...draft.fields };
  for (const field of customerFields) {
    const checked = authoredText(fields[field], customerLimits[field], true, field === "show");
    if (!checked.ok) {
      if (checked.issue === "private" || checked.issue === "unsupported") fields[field] = "";
      return { ok: false, draft: { ...reopenCustomerPlan(draft), fields }, issue: { field, reason: checked.issue } };
    }
    fields[field] = checked.value;
  }
  const retained = draft.selection?.stage === "sellingAreaChanged" ? customerDecision(draft) : null;
  return { ok: true, draft: { ...draft, fields, plan: fields, reviewAgain: false,
    selection: retained ? { choice: retained, source: draft.source, fields, stage: "reviewed" } : null } };
}
