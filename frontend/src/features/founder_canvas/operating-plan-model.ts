/* One optional in-memory trial rehearsal. Nothing here writes, sends,
 * prices, records or marks an actual operation complete. “Self-reviewed”
 * only means the founder reviewed their own practice wording.
 */
import { authoredText, type TextIssue } from "./model.ts";

export const operatingFields = Object.freeze([
  "prepare", "do", "handover", "workArea", "handoverArea", "interruption", "response",
] as const);
export type OperatingField = typeof operatingFields[number];
export const operatingLimits = Object.freeze({
  prepare: 120, do: 120, handover: 120, workArea: 70, handoverArea: 70, interruption: 120, response: 120,
});

export const operatingCapacityLimit = 120;
export function readOperatingCapacity(raw: unknown): ReturnType<typeof authoredText> {
  return typeof raw === "string" ? authoredText(raw, operatingCapacityLimit, false, true) : { ok: false, issue: "format" };
}

export type OperatingScope = Readonly<{ idea: string; trial: string; revision: number; capacityNote?: string }>;
type OperatingFields = Readonly<Record<OperatingField, string>>;
type FieldIssue = Readonly<{ field: OperatingField; reason: TextIssue | "missing_step" | "interruption_needed" }>;
type ScopeIssue = Readonly<{ field: null; reason: "scope_unavailable" | "scope_changed" | "skipped" | "unknown_field" }>;
export type OperatingIssue = FieldIssue | ScopeIssue;

type PracticeSnapshot = Readonly<{
  scope: OperatingScope;
  steps: Readonly<{ prepare: string | null; do: string | null; handover: string | null }>;
  areas: Readonly<{ work: string | null; handover: string | null }>;
  interruption: Readonly<{ what: string; response: string | null }> | null;
}>;

type Common = Readonly<{ scope: OperatingScope; fields: OperatingFields }>;
export type OperatingDraft = Common & (
  | Readonly<{ status: "unchecked" | "skipped"; review: null }>
  | Readonly<{ status: "self_reviewed"; review: PracticeSnapshot }>
);

type EditResult = Readonly<{ draft: OperatingDraft; issue: OperatingIssue | null }>;
type ReviewResult =
  | Readonly<{ ok: true; draft: OperatingDraft & { status: "self_reviewed" } }>
  | Readonly<{ ok: false; draft: OperatingDraft | null; issue: OperatingIssue }>;

const blankFields: OperatingFields = Object.freeze({
  prepare: "", do: "", handover: "", workArea: "", handoverArea: "", interruption: "", response: "",
});
const steps = ["prepare", "do", "handover"] as const;
// Only a broad, plain invented area label; no PIN, house number, or multi-line
// detail. This is a shape check, not an identity or geographic verification.
const broadArea = /^[\p{L}\p{M}](?:[\p{L}\p{M} ’'-]*[\p{L}\p{M}])?$/u;

function scopeOf(input: OperatingScope): OperatingScope | null {
  if (!input || typeof input.idea !== "string" || typeof input.trial !== "string" ||
      !Number.isSafeInteger(input.revision) || input.revision < 0) return null;
  const idea = authoredText(input.idea, 160, true, true);
  const trial = authoredText(input.trial, 160, true, true);
  if (!idea.ok || !trial.ok) return null;
  const capacity = readOperatingCapacity(input.capacityNote);
  // Optional context cannot block an otherwise valid trial or carry rejected text.
  return Object.freeze({ idea: idea.value, trial: trial.value, revision: input.revision,
    ...(capacity.ok && capacity.value ? { capacityNote: capacity.value } : {}),
  });
}

function makeDraft(scope: OperatingScope, fields = blankFields, status: "unchecked" | "skipped" = "unchecked"): OperatingDraft {
  return Object.freeze({ status, scope, fields, review: null });
}

/**
 * Pass only the current accepted idea/trial and optional practice note.
 * Bump revision on every source edit (including undo); discard this draft on
 * whole-Canvas reset. No buyer, place, cost or other context is read or copied.
 */
export function openOperatingPlan(input: OperatingScope, previous: OperatingDraft | null = null): OperatingDraft | null {
  const scope = scopeOf(input);
  if (!scope || (previous && scope.revision < previous.scope.revision)) return null;
  if (previous && scope.idea === previous.scope.idea && scope.trial === previous.scope.trial) {
    if (scope.revision === previous.scope.revision && scope.capacityNote === previous.scope.capacityNote) return previous;
    // The founder can keep their own steps for the same trial, but a changed
    // note/revision always makes them unchecked again, even after an undo.
    return makeDraft(scope, previous.fields);
  }
  return makeDraft(scope);
}

function checkField(field: OperatingField, raw: string): ReturnType<typeof authoredText> {
  if (typeof raw !== "string") return { ok: false, issue: "format" };
  const isArea = field === "workArea" || field === "handoverArea";
  const answer = authoredText(raw, operatingLimits[field], false, !isArea);
  if (answer.ok && isArea && answer.value !== "" && !broadArea.test(answer.value.trim())) {
    return { ok: false, issue: "format" };
  }
  return answer;
}

export function editOperatingField(draft: OperatingDraft, field: OperatingField, raw: string): EditResult {
  if (!Object.hasOwn(operatingLimits, field)) {
    return Object.freeze({ draft, issue: Object.freeze({ field: null, reason: "unknown_field" as const }) });
  }
  const accepted = checkField(field, raw);
  if (accepted.ok && accepted.value === draft.fields[field] && draft.status !== "skipped") {
    return Object.freeze({ draft, issue: null });
  }
  // Never return the rejected text, even while a form is being edited.
  const fields = Object.freeze({ ...draft.fields, [field]: accepted.ok ? accepted.value : "" });
  return Object.freeze({
    draft: makeDraft(draft.scope, fields),
    issue: accepted.ok ? null : Object.freeze({ field, reason: accepted.issue }),
  });
}

export function skipOperatingPlan(draft: OperatingDraft): OperatingDraft {
  return makeDraft(draft.scope, blankFields, "skipped");
}

export function clearOperatingPlan(draft: OperatingDraft): OperatingDraft {
  return makeDraft(draft.scope);
}

/** Bind explicit review to the latest source, not a stale event's plan. */
export function reviewOperatingPlan(current: OperatingScope, draft: OperatingDraft): ReviewResult {
  function blocked(next: OperatingDraft | null, issue: OperatingIssue): ReviewResult {
    return Object.freeze({ ok: false, draft: next, issue: Object.freeze(issue) });
  }

  const latest = openOperatingPlan(current, draft);
  if (!latest) return blocked(null, { field: null, reason: "scope_unavailable" });
  if (latest !== draft) return blocked(latest, { field: null, reason: "scope_changed" });
  if (draft.status === "skipped") return blocked(draft, { field: null, reason: "skipped" });

  const accepted = { ...blankFields };
  let firstIssue: FieldIssue | null = null;
  for (const field of operatingFields) {
    const value = checkField(field, draft.fields[field]);
    if (value.ok) accepted[field] = value.value;
    else if (!firstIssue) firstIssue = { field, reason: value.issue };
  }
  const fields = Object.freeze(accepted);
  const unchecked = () => makeDraft(draft.scope, fields);
  if (firstIssue) return blocked(unchecked(), firstIssue);
  if (fields.response && !fields.interruption) {
    return blocked(unchecked(), { field: "interruption", reason: "interruption_needed" });
  }
  // A founder may know one fallback before they can describe the main flow.
  // Review that explicit pair in place; no Prepare/Do/Handover step is inferred.
  const hasFallback = fields.interruption !== "" && fields.response !== "";
  if (!hasFallback && !steps.some(field => fields[field])) {
    return blocked(unchecked(), { field: "prepare", reason: "missing_step" });
  }
  const review: PracticeSnapshot = Object.freeze({
    scope: draft.scope,
    steps: Object.freeze({ prepare: fields.prepare || null, do: fields.do || null, handover: fields.handover || null }),
    areas: Object.freeze({ work: fields.workArea || null, handover: fields.handoverArea || null }),
    interruption: fields.interruption
      ? Object.freeze({ what: fields.interruption, response: fields.response || null }) : null,
  });
  return Object.freeze({
    ok: true,
    draft: Object.freeze({ status: "self_reviewed", scope: draft.scope, fields, review }),
  });
}
