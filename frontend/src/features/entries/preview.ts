import { apiClient, type BoundPreviewResponse } from "../../api/client";
import type { BoundReviewState, EntryDraft } from "../../app/taskReducer";
import type { Language } from "../../i18n";
import { pickLocalized } from "../../i18n/localize";
import { amountsMatch, buildActionId, buildPreviewRequest } from "./draft";

export function isPreviewExpired(preview: BoundPreviewResponse, nowMs = Date.now()): boolean {
  const expMs = Date.parse(preview.expires_at);
  if (!Number.isFinite(expMs)) return true;
  return expMs <= nowMs;
}

export function isReviewValidForDraft(
  review: BoundReviewState | null,
  draft: EntryDraft | null,
  generation: number,
  nowMs = Date.now(),
): boolean {
  if (!review || !draft) return false;
  if (review.draftId !== draft.draftId) return false;
  if (review.revision !== draft.revision) return false;
  if (review.generation !== generation) return false;
  if (review.preview.action_type !== draft.kind) return false;
  if (review.preview.action_id !== buildActionId(draft)) return false;
  if (!amountsMatch(review.preview.amount_inr, draft.amountInr)) return false;
  if (isPreviewExpired(review.preview, nowMs)) return false;
  return true;
}

export async function requestBoundPreview(params: {
  draft: EntryDraft;
  token: string;
  generation: number;
  practiceMode: boolean;
  signal?: AbortSignal;
}): Promise<BoundReviewState | null> {
  const body = buildPreviewRequest(params.draft, params.practiceMode);
  if (!body) return null;
  const preview = await apiClient.previewAction(body, params.token, params.signal);
  return {
    draftId: params.draft.draftId,
    revision: params.draft.revision,
    generation: params.generation,
    preview,
  };
}

export function getLocalizedReadback(preview: BoundPreviewResponse, language: Language): string {
  return pickLocalized(language, {
    te: preview.readback_te,
    hi: preview.readback_hi,
    en: preview.readback_en,
  });
}

export function getLocalizedWarning(
  preview: BoundPreviewResponse,
  language: Language,
): string | null {
  if (!preview.capital_reserve_warning) return null;
  return pickLocalized(language, {
    te: preview.warning_te,
    hi: preview.warning_hi,
    en: preview.warning_en ?? "Exceeds business budget limit.",
  });
}
