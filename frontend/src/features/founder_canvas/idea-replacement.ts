import { authoredText, type TextIssue } from "./model.ts";

export type IdeaReplacement = Readonly<{ text: string; issue: TextIssue | null }>;

export function protectAuthoredTrial(trial: string, limit: number): boolean {
  return authoredText(trial, limit, true, true).ok;
}

export function stageIdeaReplacement(raw: string, limit: number): IdeaReplacement {
  const result = authoredText(raw, limit, false, true);
  return result.ok ? { text: result.value, issue: null } : { text: "", issue: result.issue };
}

export function replacementToApply(staged: IdeaReplacement | null, current: string, limit: number): string | null {
  if (!staged || staged.issue !== null) return null;
  const checked = authoredText(staged.text, limit, true, true);
  return checked.ok && checked.value !== current ? checked.value : null;
}
