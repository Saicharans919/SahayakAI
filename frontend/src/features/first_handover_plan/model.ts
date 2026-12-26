import { isNumberLocale, type NumberDraft } from "../../i18n/localNumbers.ts";
import { checkFulfilmentReadiness, handoverModes, maxRehearsalMinutes, type HandoverMode } from "../fulfilment_readiness/model.ts";

export type FirstHandoverBasis = Readonly<{
  caseRevision: number;
  displayRevision: number;
  estimateRevision: number;
  quantity: number | null;
  minutesPerUnit: number | null;
}>;
export const overheadModes = ["separate", "included", "none"] as const;
export type OverheadMode = typeof overheadModes[number];
export type FirstHandoverDraft = Readonly<{
  handover: HandoverMode | null;
  overhead: OverheadMode | null;
  extraMinutes: NumberDraft | null;
  sameDayFreeMinutes: NumberDraft | null;
  confirmsSameDay: boolean;
}>;
export const blankHandoverDraft: FirstHandoverDraft = Object.freeze({
  handover: null, overhead: null, extraMinutes: null, sameDayFreeMinutes: null, confirmsSameDay: false,
});
type HandoverIssue = "reviewedProduction" | "handover" | "overhead" | "extraMinutes" | "sameDayFreeMinutes" | "confirmSameDay";
type HandoverResult = Readonly<{ status: "missing" | "invalid"; field: HandoverIssue }> |
  Readonly<{ status: "fits" | "short"; method: HandoverMode; productionMinutes: number; addedMinutes: number;
    requiredMinutes: number; shortfallMinutes: number }>;

const issue = (status: "missing" | "invalid", field: HandoverIssue): HandoverResult => ({ status, field });
const blank = Object.freeze({ text: "", locale: "en" } as const);
const en = (text: string): NumberDraft => ({ text, locale: "en" });

export function firstHandoverScope(basis: FirstHandoverBasis): string {
  return [basis.caseRevision, basis.displayRevision, basis.estimateRevision, basis.quantity ?? "", basis.minutesPerUnit ?? ""].join(":");
}

/** Same-day time only. No price, actual appointment, order or serviceability enters or leaves this check. */
export function reviewFirstHandover(basis: FirstHandoverBasis, draft: FirstHandoverDraft): HandoverResult {
  const { quantity, minutesPerUnit } = basis;
  if (quantity === null || minutesPerUnit === null) return issue("missing", "reviewedProduction");
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 500 ||
      !Number.isSafeInteger(minutesPerUnit) || minutesPerUnit < 1 || minutesPerUnit > maxRehearsalMinutes)
    return issue("invalid", "reviewedProduction");
  if (!draft.handover) return issue("missing", "handover");
  if (!handoverModes.includes(draft.handover)) return issue("invalid", "handover");
  if (!draft.overhead) return issue("missing", "overhead");
  if (!overheadModes.includes(draft.overhead)) return issue("invalid", "overhead");
  if (draft.overhead !== "separate" && draft.extraMinutes !== null) return issue("invalid", "extraMinutes");
  if (draft.overhead === "separate" && !draft.extraMinutes?.text) return issue("missing", "extraMinutes");
  if (!draft.sameDayFreeMinutes?.text) return issue("missing", "sameDayFreeMinutes");
  if (draft.confirmsSameDay !== true) return issue("missing", "confirmSameDay");

  const result = checkFulfilmentReadiness({
    handover: draft.handover, quantity: en(String(quantity)), minutesPerUnit: en(String(minutesPerUnit)),
    handoverMinutes: draft.overhead === "separate" ? draft.extraMinutes ?? blank : en("0"),
    freeMinutes: draft.sameDayFreeMinutes,
  });
  if ("field" in result) return issue(result.status,
    result.field === "freeMinutes" ? "sameDayFreeMinutes" : result.field === "handoverMinutes" ? "extraMinutes" :
      result.field === "handover" ? "handover" : "reviewedProduction");
  const productionMinutes = quantity * minutesPerUnit, addedMinutes = result.requiredMinutes - productionMinutes;
  // Zero needs its own 'no additional time' selection, not a blank or silently
  // treated as an attested value from the 'add extra minutes' path.
  if (draft.overhead === "separate" && addedMinutes === 0) return issue("invalid", "extraMinutes");
  return Object.freeze({ status: result.status, method: draft.handover, productionMinutes, addedMinutes,
    requiredMinutes: result.requiredMinutes, shortfallMinutes: result.shortfallMinutes });
}

export type FirstHandoverFrame = Readonly<{ open: boolean; draft: FirstHandoverDraft; result: HandoverResult | null }>;
export const closedHandoverFrame = (): FirstHandoverFrame => ({ open: false, draft: blankHandoverDraft, result: null });
export type FirstHandoverCommand =
  | { type: "toggle" | "review" }
  | { type: "method"; value: HandoverMode }
  | { type: "overhead"; value: OverheadMode }
  | { type: "number"; field: "extraMinutes" | "sameDayFreeMinutes"; value: NumberDraft }
  | { type: "confirmDay"; value: boolean };

// Shared by the standalone check and the accepted trial's reducer. A command
// carries authored inputs, never an asserted fit or a calculated amount.
export function advanceFirstHandover(frame: FirstHandoverFrame, basis: FirstHandoverBasis,
    command: FirstHandoverCommand): FirstHandoverFrame {
  const d = frame.draft;
  const update = (patch: Partial<FirstHandoverDraft>): FirstHandoverFrame =>
    ({ ...frame, draft: { ...d, ...patch }, result: null });
  if (command.type === "toggle") return frame.open ? closedHandoverFrame() : { ...closedHandoverFrame(), open: true };
  if (!frame.open) return frame;
  if (command.type === "method") return handoverModes.includes(command.value) && d.handover !== command.value
    ? update({ handover: command.value, overhead: null, extraMinutes: null, confirmsSameDay: false }) : frame;
  if (command.type === "overhead") return d.handover && overheadModes.includes(command.value) && d.overhead !== command.value
    ? update({ overhead: command.value, extraMinutes: null }) : frame;
  if (command.type === "number") {
    const { field, value } = command;
    if (field !== "sameDayFreeMinutes" && !(field === "extraMinutes" && d.overhead === "separate")) return frame;
    if (!value || !isNumberLocale(value.locale) || typeof value.text !== "string" ||
        !/^[0-9\u0966-\u096f\u0c66-\u0c6f]{0,4}$/u.test(value.text))
      return { ...frame, draft: { ...d, [field]: null, confirmsSameDay: false }, result: { status: "invalid", field } };
    return update({ [field]: { text: value.text, locale: value.locale },
      ...(field === "sameDayFreeMinutes" ? { confirmsSameDay: false } : {}) });
  }
  if (command.type === "confirmDay") return typeof command.value === "boolean" && command.value !== d.confirmsSameDay
    ? update({ confirmsSameDay: command.value }) : frame;
  return command.type === "review" ? { ...frame, result: reviewFirstHandover(basis, d) } : frame;
}
