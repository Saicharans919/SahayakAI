import { checkCaseDay, safeCaseText, type CasePlace, type FounderCasePacket } from "../founder_local_journey/case-packet";

// Accept only fields projected from the founder's currently reviewed plan.
// A source, price, buyer location or claim cannot enter this feature.
export type PreSpendInput = Readonly<{
  reviewIdentity: object;
  caseRevision: number;
  currentRevision: number;
  displayRevision: number;
  activity: string;
  work: CasePlace;
  asOf: FounderCasePacket["asOf"];
}>;

export type PaperQuestion =
  | Readonly<{ kind: "askWorkArea"; activity: string }>
  | Readonly<{ kind: "noWorkArea"; activity: string }>
  | Readonly<{ kind: "askRequirements"; activity: string; work: string; day: string | null }>;

export function preSpendQuestion(s: PreSpendInput): PaperQuestion | null {
  if (!s.reviewIdentity || typeof s.reviewIdentity !== "object" ||
      !Number.isSafeInteger(s.caseRevision) || s.caseRevision < 1 || s.caseRevision !== s.currentRevision ||
      !Number.isSafeInteger(s.displayRevision) || s.displayRevision < 0) return null;

  const activity = safeCaseText("offer", s.activity);
  if (!activity.ok || !activity.value) return null;
  // A malformed date isn't an unknown date. Refuse the malformed projection.
  const day = s.asOf?.state === "unknown" ? "" :
    s.asOf?.state === "founderStated" ? s.asOf.localDay : null;
  if (typeof day !== "string") return null;
  const date = checkCaseDay(day);
  if (date === "invalid" || date.state !== s.asOf.state) return null;
  if (s.work?.state === "unknown") return { kind: "askWorkArea", activity: activity.value };
  if (s.work?.state === "notApplicable") return { kind: "noWorkArea", activity: activity.value };
  if (s.work?.state !== "founderStated") return null;
  const work = safeCaseText("work", s.work.label);
  if (!work.ok || !work.value) return null;
  return { kind: "askRequirements", activity: activity.value, work: work.value,
    day: date.state === "founderStated" ? date.localDay : null };
}
export const reportSources = ["notice", "office", "other", "unsure"] as const;
export const reportOutcomes = ["unresolved", "preparing"] as const;
export type ReportSource = typeof reportSources[number];
export type ReportOutcome = typeof reportOutcomes[number];
export type CheckReportDraft = Readonly<{ source: ReportSource | ""; checkedOn: string; outcome: ReportOutcome | "" }>;
export const emptyCheckReport: CheckReportDraft = { source: "", checkedOn: "", outcome: "" };
export type PaperReport =
  | Readonly<{ kind: "needSource" | "needDay" | "invalidDay" | "needOutcome" }>
  | Readonly<{ kind: "selfReport"; source: "notice" | "office" | "other"; checkedOn: string; outcome: ReportOutcome }>;

// This only classifies what the founder explicitly reported. No source content,
// contact or policy text is collected. The planned day cannot populate the actual check day.
export function reviewCheckReport(draft: CheckReportDraft): PaperReport {
  if (draft.source !== "notice" && draft.source !== "office" && draft.source !== "other") return { kind: "needSource" };
  if (!draft.checkedOn) return { kind: "needDay" };
  if (typeof draft.checkedOn !== "string") return { kind: "invalidDay" };
  const day = checkCaseDay(draft.checkedOn);
  if (day === "invalid" || day.state !== "founderStated") return { kind: "invalidDay" };
  if (draft.outcome !== "preparing" && draft.outcome !== "unresolved") return { kind: "needOutcome" };
  return { kind: "selfReport", source: draft.source, checkedOn: day.localDay, outcome: draft.outcome };
}