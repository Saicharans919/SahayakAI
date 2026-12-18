import { matchActionByAlias, type AppViewId } from "../app/actions";
import type { EntryKind } from "../app/taskReducer";
import type { Language } from "../i18n";
import { extractAllNumericMentions, parseCorrectedAmount, parseSpokenAmount } from "./amounts";

export interface InterpretContext {
  language: Language;
  hasActiveDraft: boolean;
  draftKind?: EntryKind;
}

export type VoiceIntent =
  | { type: "correction"; amountInr: string; item?: string }
  | { type: "confirm" }
  | { type: "stop_cancel" }
  | { type: "repeat" }
  | { type: "help" }
  | { type: "switch_language"; language: Language }
  | { type: "navigate"; view: AppViewId }
  | { type: "start_practice" }
  | { type: "create_entry"; kind: EntryKind; item: string; amountInr: string; note: string }
  | { type: "complex_draft"; transcript: string }
  | { type: "unknown"; transcript: string };

const CORRECTION_PREFIX_RE =
  /(కాదు|మార్చు|తప్పు|అది కాదు|नहीं|नहिं|गलत|बदलो|बदल|वो नहीं|no\b|not\b|change\b|make it|actually)/i;
const CONFIRM_RE =
  /(అవును|రాయి|సేవ్ చేయి|సరే|నిర్ధారించు|हाँ|हां|लिखो|सेव करो|सही है|पुष्टि|yes\b|save\b|confirm\b|write it|ok save)/i;
const STOP_CANCEL_RE =
  /(ఆపు|వద్దు|రద్దు|ఆపండి|మూసివేయి|रुको|रद्द|बंद करो|मत लिखो|stop\b|cancel\b|never mind|discard\b)/i;
const REPEAT_RE = /(మళ్లీ చెప్పు|మళ్ళీ చెప్పు|మళ్లీ విను|फिर से|दोबारा|repeat\b|say again)/i;
const HELP_RE = /(సహాయం|ఎలా|मदद|कैसे|help\b|what can i say)/i;

const SALE_RE = /(అమ్మకం|అమ్మాను|అమ్మిన|बिक्री|बेचा|बेचे|sold\b|sale\b)/i;
const UDHAAR_RE = /(ఉధార్|బాకీ|అప్పు|उधार|बाकी|credit\b|udhaar\b)/i;
const ADVANCE_RE = /(అడ్వాన్స్|एडवांस|advance\b)/i;
const OWNER_DRAW_RE = /(సొంత ఖర్చు|ఇంటి ఖర్చు|निजी खर्च|घर खर्च|owner draw|personal)/i;

function detectEntryKind(text: string): EntryKind {
  if (UDHAAR_RE.test(text)) return "udhaar_sale";
  if (ADVANCE_RE.test(text)) return "advance";
  if (OWNER_DRAW_RE.test(text)) return "owner_draw";
  if (SALE_RE.test(text)) return "sale";
  return "expense";
}

function detectLanguageSwitch(text: string): Language | null {
  const lower = text.toLowerCase();
  const hasSwitchWord =
    /(భాష|మారు|भाषा|बदलो|switch|change language|in\s+english|in\s+hindi|in\s+telugu)/i.test(text);
  if (!hasSwitchWord) return null;
  if (/(తెలుగు|telugu|तेलुगु)/i.test(lower)) return "te";
  if (/(హిందీ|हिन्दी|हिंदी|hindi)/i.test(lower)) return "hi";
  if (/(ఇంగ్లీష్|इंग्लिश|अंग्रेजी|english)/i.test(lower)) return "en";
  return null;
}

function inferItemLabel(text: string): string {
  const cleaned = text
    .replace(/[₹,।.!?;:"'()0-9\u0C66-\u0C6F\u0966-\u096F]/g, " ")
    .replace(
      /(రూపాయలు|రూపాయల|రాయి|సేవ్|చేయి|ఖర్చు|అమ్మకం|కాదు|అవును|నూట|యాభై|ఇరవై|వంద|వందలు|వందల|ఆరు|రెండు|మూడు|నాలుగు|ఐదు|పది|వెయ్యి|रुपये|रुपए|लिखो|खर्च|बिक्री|नहीं|हाँ|हां|एक|सौ|पचास|बीस|डेढ़|डेढ|ढाई|सवा|save|expense|sale|rupees|rs|for|paid|bought|no|yes|not|actually)/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.split(" ").slice(0, 3).join(" ");
}

function looksComplexMultiPart(text: string): boolean {
  const mentions = extractAllNumericMentions(text);
  if (mentions.length >= 2 && !CORRECTION_PREFIX_RE.test(text)) {
    return true;
  }
  return /(\band\b|మరియు|అలాగే|और|तथा)/i.test(text);
}

/**
 * Interprets a spoken utterance in Telugu, Hindi, or English into a deterministic VoiceIntent.
 * Check order matters: Correction ("కాదు, నూట ఇరవై" / "नहीं, एक सौ बीस" / "no, 120") MUST be
 * evaluated BEFORE Stop/Cancel so "no, 120" edits the active draft instead of cancelling it.
 */
export function interpretUtterance(raw: string, ctx: InterpretContext): VoiceIntent {
  const text = raw.trim();
  if (!text) return { type: "unknown", transcript: "" };

  // 1. Language switch
  const switchLang = detectLanguageSwitch(text);
  if (switchLang) {
    return { type: "switch_language", language: switchLang };
  }

  // 2. Help & Repeat
  if (HELP_RE.test(text)) {
    return { type: "help" };
  }
  if (REPEAT_RE.test(text)) {
    return { type: "repeat" };
  }

  // 3. Correction (checked BEFORE cancel so "no, 120" / "కాదు, నూట ఇరవై" updates amount!)
  if (CORRECTION_PREFIX_RE.test(text)) {
    const corrected = parseCorrectedAmount(text, ctx.language);
    if (corrected !== null) {
      const item = inferItemLabel(text);
      return {
        type: "correction",
        amountInr: String(corrected),
        ...(item ? { item } : {}),
      };
    }
  }

  // 4. Confirm ("అవును, రాయి", "हाँ, लिखो", "yes, save")
  if (CONFIRM_RE.test(text)) {
    // Only treat as confirm if no new amount was spoken in the same sentence
    const amt = parseSpokenAmount(text, ctx.language);
    if (amt === null || ctx.hasActiveDraft) {
      if (amt === null) {
        return { type: "confirm" };
      }
    }
  }

  // 5. Stop / Cancel
  if (STOP_CANCEL_RE.test(text)) {
    return { type: "stop_cancel" };
  }

  // 6. Bare amount correction while draft is active
  if (ctx.hasActiveDraft && !looksComplexMultiPart(text)) {
    const bareAmount = parseSpokenAmount(text, ctx.language);
    if (bareAmount !== null && text.split(/\s+/).length <= 4) {
      const item = inferItemLabel(text);
      return {
        type: "correction",
        amountInr: String(bareAmount),
        ...(item ? { item } : {}),
      };
    }
  }

  // 7. Complex multi-part utterance -> server POST /v1/compiler/draft
  if (looksComplexMultiPart(text)) {
    return { type: "complex_draft", transcript: text };
  }

  // 8. Simple single entry with spoken amount -> edit shared TaskProvider draft directly
  const parsedAmount = parseSpokenAmount(text, ctx.language);
  if (parsedAmount !== null) {
    const kind = detectEntryKind(text);
    const item = inferItemLabel(text);
    return {
      type: "create_entry",
      kind,
      item,
      amountInr: String(parsedAmount),
      note: text.slice(0, 120),
    };
  }

  // 9. Task aliases from ACTION_REGISTRY
  const matched = matchActionByAlias(text, ctx.language);
  if (matched) {
    if (matched.id === "practice_100") {
      return { type: "start_practice" };
    }
    if (matched.id !== "record_entry") {
      return { type: "navigate", view: matched.id };
    }
  }

  return { type: "unknown", transcript: text };
}

/**
 * Validates server drafts returned by POST /v1/compiler/draft.
 * Rejects the backend's silent ₹100.00 default fallback when the user never asked for ₹100!
 */
export function validateServerDraftAgainstUtterance(
  drafts: Array<Record<string, unknown>>,
  transcript: string,
  language: Language,
): { valid: boolean; reason?: "unexpected_100_fallback" | "empty_drafts" } {
  if (!drafts || drafts.length === 0) {
    return { valid: false, reason: "empty_drafts" };
  }
  const mentioned = extractAllNumericMentions(transcript);
  const parsedSingle = parseSpokenAmount(transcript, language);
  const userMentioned100 =
    mentioned.includes(100) ||
    parsedSingle === 100 ||
    /(వంద|నూరు|सौ|hundred)/i.test(transcript);

  if (drafts.length === 1) {
    const rawAmt = Number(String(drafts[0]?.amount_inr ?? "").replace(/[₹,\s]/g, ""));
    if (rawAmt === 100 && !userMentioned100) {
      return { valid: false, reason: "unexpected_100_fallback" };
    }
  }
  return { valid: true };
}
