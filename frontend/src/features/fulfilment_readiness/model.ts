import { exactNumber, isNumberLocale, type NumberDraft } from "../../i18n/localNumbers.ts";

export const handoverModes = Object.freeze(["pickup", "delivery", "visit"] as const);
export type HandoverMode = (typeof handoverModes)[number];
export const readinessAmounts = Object.freeze(["quantity", "minutesPerUnit", "handoverMinutes", "freeMinutes"] as const);
export type ReadinessAmount = (typeof readinessAmounts)[number];
type ReadinessField = "handover" | ReadinessAmount;
export type ReadinessDraft = Readonly<{ handover: HandoverMode | "" } & Record<ReadinessAmount, NumberDraft>>;

type InputIssue = Readonly<{ status: "missing" | "invalid"; field: ReadinessField }>;
export type ReadinessReview =
  | InputIssue
  | Readonly<{ status: "fits" | "short"; requiredMinutes: number; shortfallMinutes: number }>;
export const maxRehearsalMinutes = 1440;

const issue = (field: ReadinessField, status: InputIssue["status"]): InputIssue =>
  Object.freeze({ status, field });
const bad = Symbol("not own data");
function own(value: unknown, key: string): unknown {
  try {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return bad;
    const slot = Object.getOwnPropertyDescriptor(value, key);
    if (!slot) return undefined;
    return Object.hasOwn(slot, "value") ? slot.value : bad;
  } catch {
    return bad;
  }
}
function numericField(input: unknown, field: ReadinessAmount): number | InputIssue {
  if (input === undefined) return issue(field, "missing");
  const locale = own(input, "locale");
  const text = own(input, "text");
  if (!isNumberLocale(locale) || typeof text !== "string") return issue(field, "invalid");
  if (text === "") return issue(field, "missing");
  // The shared exact grammar's zero-capable branch returns 100× a whole token.
  // Here its scale is only a parsing detail: all accepted inputs are whole counts/minutes.
  if (text.includes(".")) return issue(field, "invalid");
  const parsed = exactNumber({ locale, text }, field === "quantity" ? "quantity" : "rupees");
  if (parsed.status !== "ok") return issue(field, parsed.status);
  if (field === "quantity") return parsed.value;
  const whole = parsed.value / 100;
  if (!Number.isSafeInteger(whole) || whole > maxRehearsalMinutes || (field === "minutesPerUnit" && whole === 0)) {
    return issue(field, "invalid");
  }
  return whole;
}

/** User-supplied fictional minutes only. A time fit is not approval or a confirmed handover. */
export function checkFulfilmentReadiness(draft: ReadinessDraft): ReadinessReview {
  const handover = own(draft, "handover");
  if (handover === "" || handover === undefined) return issue("handover", "missing");
  if (!handoverModes.some(mode => mode === handover)) return issue("handover", "invalid");

  const values: number[] = [];
  for (const field of readinessAmounts) {
    const n = numericField(own(draft, field), field);
    if (typeof n !== "number") return n;
    values.push(n);
  }
  const [quantity, minutesPerUnit, handoverMinutes, freeMinutes] = values;
  // Bounds above keep the total below a million minutes, exactly representable.
  const requiredMinutes = quantity * minutesPerUnit + handoverMinutes;
  const shortfallMinutes = Math.max(0, requiredMinutes - freeMinutes);
  return Object.freeze({ status: shortfallMinutes ? "short" : "fits", requiredMinutes, shortfallMinutes });
}
