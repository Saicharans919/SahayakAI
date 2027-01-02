import { matchActionByAlias, type AppViewId } from "../app/actions";
import type { EntryKind } from "../app/taskReducer";
import type { Language } from "../i18n";
import { hasAmbiguousDigitScript, toPaise } from "../features/entries/draft";
import { extractAllNumericMentions, hasAmbiguousNumericToken, normalizeDigits, parseCorrectedAmount, parseSpokenAmount, parseWholeCorrectionWords } from "./amounts";

export interface InterpretContext {
  language: Language;
  hasActiveDraft: boolean;
  draftKind?: EntryKind;
}

export type VoiceIntent =
  | { type: "correction"; amountInr: string; item?: string }
  | { type: "confirm" }
  | { type: "review_required" }
  | { type: "stop_cancel" }
  | { type: "repeat" }
  | { type: "help" }
  | { type: "switch_language"; language: Language }
  | { type: "navigate"; view: AppViewId }
  | { type: "start_practice" }
  | { type: "create_entry"; kind: EntryKind; item: string; amountInr: string; note: string }
  | { type: "complex_draft"; transcript: string }
  | { type: "unknown"; transcript: string };

// Explicit hard cancellations ALWAYS abort and NEVER commit, even if confirm verbs or numbers appear.
const HARD_CANCEL_RE =
  /(don'?t\s+(?:save|write|record|add)|do\s+not\s+(?:save|write|record|add)|never\s*mind|discard\b|cancel\b|stop\b|abort\b|मत\s*लिखो|मत\s*सेव|नहीं\s*लिखना|नहीं\s*चाहिए|रुको|रद्द|बंद\s*करो|రాయి\s*వద్దు|సేవ్\s*వద్దు|సేవ్\s*చేయొద్దు|వద్దు|ఆపు|ఆపండి|మూసివేయి|రద్దు)/i;

const CORRECTION_PREFIX_RE =
  /(కాదు|మార్చు|తప్పు|అది కాదు|नहीं|नहिं|गलत|बदलो|बदल|वो नहीं|no\b|not\b|change\b|make it|set it|update\b|actually)/i;

// These are whole explicit phrases for opening a review, not authority to save.
// No substring, quoted prose, question mark, or amount-bearing command can match.
const AFFIRM_WORD = "(?:yes|ok(?:ay)?|అవును|సరే|avunu|sare|हाँ|हां|सही है|haan|han|ha|sahi hai)";
const SAVE_WORD = "(?:save(?: it| this(?: entry)?)?|confirm(?: this entry)?|write it|record(?: it| this(?: entry)?)?|రాయి|(?:దీన్ని |దీనిని )?(?:సేవ్ చేయి|సేవ్ చేయండి|నమోదు చేయి|నమోదు చేయండి)|నిర్ధారించు|rayi|raayi|save cheyi|save cheyandi|(?:इसे )?(?:लिखो|लिख दो|सेव करो|सेव करें|सेव कर दो|दर्ज करो|दर्ज कर दो)|पुष्टि|likho|save karo|save karein|confirm karo)";
const CONFIRM_RE = new RegExp(
  "^(?:" + AFFIRM_WORD + "(?:[\\s,]+" + SAVE_WORD + ")?|" + SAVE_WORD + ")[.!।]?$",
  "iu",
);
const CONFIRM_MENTION_RE =
  /(?:\b(?:yes|save|confirm|record|write it|avunu|sare|haan|han|ha|rayi|raayi|likho|sahi hai)\b|అవును|రాయి|సేవ్|నమోదు|సరే|నిర్ధారించు|हाँ|हां|लिखो|लिख दो|सेव|दर्ज|सही है|पुष्टि)/iu;
// Only used alongside a confirmation/recording mention, never as a general
// number parser. The Hindi imperative "कर दो" contains a number homonym.
const CONFIRM_QUESTION_OR_IMPERATIVE_RE =
  /(?:^(?:can|could|should|would|may|what|how|when|why|do|does|did|is|are|will)\b|क्या|कैसे|क्यों|ఎలా|ఎందుకు|చేయాలా|చేయవచ్చా|\b(?:kya|kaise|karu|karun|karoon|cheyala|cheyyala)\b|(?:सेव|दर्ज) कर दो|लिख दो)/iu;
const EXPLICIT_STOP_RE = /^(?:stop|cancel|abort|discard|never mind|ఆపు|ఆపండి|రద్దు|మూసివేయి|रुको|रद्द|बंद करो)[.!।]?$/iu;
// Roman forms are checked only as whole controls for the active local draft.
// A bare "no" is a held review, not an instruction to discard or save.
const ROMAN_EXPLICIT_STOP_RE = /^(?:aapu|aapandi|apu|raddu|raddhu|ruko|band karo)[.!।]?$/iu;
const ROMAN_STOP_MENTION_RE = /\b(?:aapu|aapandi|apu|raddu|raddhu|ruko|band karo)\b/iu;
const NEGATIVE_CUE_RE = /(?:\b(?:no|not|never|nahi|nahin|kadu|kadhu|kaadu|kaadhu|vaddu|vaddhu|oddu|ledu|ledhu|leedu|don't|don’t|didn't|didn’t|cannot|can't|can’t)\b|కాదు|లేదు|नहीं|नहिं)/iu;
// ASR may omit a separator at a negative/digit boundary. Never let a
// compact denial ("not150,120", "120kadhu") become a grouped amount.
const COMPACT_NEGATIVE_DIGIT_RE = /(?:(?:^|[^\p{L}\p{M}\p{N}])(?:no|not|never|don't|don’t|didn't|didn’t|cannot|can't|can’t|nahi|nahin|kadu|kadhu|kaadu|kaadhu|vaddu|vaddhu|oddu|ledu|ledhu|leedu|aapu|aapandi|apu|raddu|raddhu|ruko|band karo|stop|cancel|abort|discard|mat likho|save mat karo|cheyoddu|cheyyoddu|cheyoddhu|cheyyoddhu)(?=[\p{Nd}₹])|[\p{Nd}](?:no|not|never|don't|don’t|didn't|didn’t|cannot|can't|can’t|nahi|nahin|kadu|kadhu|kaadu|kaadhu|vaddu|vaddhu|oddu|ledu|ledhu|leedu|aapu|aapandi|apu|raddu|raddhu|ruko|band karo|stop|cancel|abort|discard|mat likho|save mat karo|cheyoddu|cheyyoddu|cheyoddhu|cheyyoddhu)(?![\p{L}\p{M}]))/iu;
const ROMAN_NEGATIVE_WRITE_RE = /\b(?:(?:save|rayi|raayi|record|likho)\s+(?:cheyoddu|cheyyoddu|cheyoddhu|cheyyoddhu|vaddu|vaddhu|oddu|mat karo|nahi karo|nahin karo)|mat\s+(?:likho|(?:save|record)(?:\s+karo)?)|(?:nahi|nahin)\s+(?:likho|(?:save|record)(?:\s+karo)?)|cheyoddu|cheyyoddu|cheyoddhu|cheyyoddhu)\b/iu;
const BARE_NEGATIVE_RE = /^(?:no|not|kadu|kadhu|kaadu|kaadhu|vaddu|vaddhu|oddu|ledu|ledhu|leedu|nahi|nahin|కాదు|లేదు|नहीं|नहिं)[.!।]?$/iu;
// Exact replacement syntax only: a negative prefix with an isolated new
// amount, or old-number + negative + new-number. Arbitrary denial prose
// must never enter the permissive first-number or item parser.
const CORRECTION_NEGATION = "(?:no|not|kadu|kadhu|kaadu|kaadhu|nahi|nahin|కాదు|नहीं|नहिं)";
const WHOLE_DIGIT_AMOUNT = "(?:(?:₹|rs\\.?|inr)\\s*)?(?:\\d+|[1-9]\\d{0,2}(?:,\\d{3})+|[1-9]\\d?(?:,\\d{2})+,\\d{3})(?:\\.\\d{1,2})?(?:\\s+(?:rupees?|rupaye|rupayalu|రూపాయి|రూపాయలు|रुपया|रुपये|रुपए))?";
const NEGATIVE_PREFIX_CORRECTION_RE = new RegExp("^"+CORRECTION_NEGATION+"(?:\\s*[,;:]\\s*|\\s+)(.+)$","iu");
const NEGATIVE_INLINE_CORRECTION_RE = new RegExp("^(?:"+WHOLE_DIGIT_AMOUNT+")\\s+"+CORRECTION_NEGATION+"(?:\\s*[,;:]\\s*|\\s+)("+WHOLE_DIGIT_AMOUNT+")[.!।]?$","iu");
const WHOLE_DIGIT_AMOUNT_RE = new RegExp("^"+WHOLE_DIGIT_AMOUNT+"[.!।]?$","iu");
// English "not 150, 120" explicitly identifies both old and new values.
const NEGATIVE_OLD_NEW_RE = new RegExp("^"+CORRECTION_NEGATION+"\\s+("+WHOLE_DIGIT_AMOUNT+")\\s*[,;:]\\s*("+WHOLE_DIGIT_AMOUNT+")[.!।]?$","iu");

export function isExplicitVoiceStopCommand(raw: string): boolean {
  const whole=raw.trim().replace(/\s+/gu, " ");
  return EXPLICIT_STOP_RE.test(whole)||ROMAN_EXPLICIT_STOP_RE.test(whole);
}

// Bare negations evaluated strictly BEFORE CONFIRM_RE so "నहीं" / "no" / "వద్దు" NEVER confirm.
const STOP_CANCEL_RE =
  /(ఆపు|వద్దు|రద్దు|ఆపండి|మూసివేయి|కాదు|रुको|रद्द|बंद करो|मत लिखो|मत|नहीं|नहिं|stop\b|cancel\b|never mind|discard\b|\bno\b)/i;

const REPEAT_RE = /(మళ్లీ చెప్పు|మళ్ళీ చెప్పు|మళ్లీ విను|फिर से|दोबारा|repeat\b|say again)/i;
const HELP_RE = /(సహాయం|ఎలా|मदद|कैसे|help\b|what can i say)/i;

const SALE_RE = /(అమ్మకం|అమ్మకాలు|అమ్మాను|అమ్మాము|అమ్మిన|అమ్మి(?=.{0,60}(?:₹|రూపాయలు|రూ\.?).{0,30}(?:వచ్చాయి|వచ్చింది|సంపాదించాను))|बिक्री|बेचा|बेचे|sold\b|sale\b|\b(?:ammanu|ammaanu|ammamu|ammaamu|ammakalu)\b|\bammi\b(?=.{0,60}(?:₹|rupayalu|rupees|rs).{0,30}(?:vachayi|vacchayi|vachindi|vacchindi)))/i;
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

const FILLER_WORDS_RE =
  /(రూపాయలు|రూపాయల|రూ\.?|రాయి|సేవ్|చేయి|మార్చు|పెట్టు|అది|ఇది|ఖర్చు|అమ్మకం|కాదు|అవును|వద్దు|నూట|యాభై|ఇరవై|వంద|వందలు|వందల|ఆరు|రెండు|మూడు|నాలుగు|ఐదు|పది|వెయ్యి|रुपये|रुपए|रु\.?|लिखो|खर्च|बिक्री|बदलो|बदल|करो|कर|दो|वो|यह|इसे|मत|नहीं|नहिं|गलत|हाँ|हां|एक|सौ|पचास|बीस|डेढ़|डेढ|ढाई|सवा|\b(?:make|it|change|set|update|to|amount|the|is|was|please|save|write|record|expense|sale|rupees|rs|inr|for|paid|bought|no|yes|not|actually|don't|dont)\b)/gi;

function inferItemLabel(text: string): string {
  const cleaned = text
    .replace(/[₹,।.!?;:"'()0-9\u0C66-\u0C6F\u0966-\u096F]/g, " ")
    .replace(FILLER_WORDS_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.split(" ").slice(0, 3).join(" ");
}

// The existing amount extractor is deliberately not a fractional speech
// grammar. It can stop at the first rupee phrase, or accept a valid prefix of
// a malformed digit token. Hold these explicit unsupported signals before
// either local draft edits or provider projections. Never invent/round paise.
const SPOKEN_PRECISION_MARKER =
  /(?:\b(?:paisa|paise|paisas|paisalu|paisal|paisey|cents?|point|decimal|fraction|half|quarter|aadha|adha|dedh|derh|dhai|dhaai|sava|sawa|saadhe|sade|pauna|paune|ara|pavu|sagam|dashamlav)\b|పైస|పైస|పాయింట్|పాయింటు|దశాంశ|पैस|दशमलव|पॉइंट|प्वाइंट|पॉइण्ट|(?<![\p{L}\p{M}])(?:అర|సగం|పావు|ముప్పావు)(?![\p{L}\p{M}]))/iu;
// These closed scale forms are already explicitly resolved to whole rupees
// by parseHindiWords; do not classify their number morphology as a subunit.
// Other fraction words remain unsupported. This is a guard, not a converter.
const KNOWN_HINDI_WHOLE_SCALE =
  /(?<![\p{L}\p{M}])(?:(?:डेढ़|डेढ|ढाई|ढाइ|सवा)\s+(?:सौ|हजार|हज़ार)|साढ़े\s+(?:दो|तीन|चार|पा[ँं]च|छ[हः]?)\s+सौ)(?![\p{L}\p{M}])/gu;
const HINDI_FRACTION_WORD =
  /(?<![\p{L}\p{M}])(?:आधा|आधी|आधे|पौना|पौनी|पौने|डेढ़|डेढ|ढाई|ढाइ|सवा|साढ़े|साढे)(?![\p{L}\p{M}])/u;
const EXACT_DIGIT_TOKEN = /^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d?(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/u;
const DIGIT_RANGE = /\d\s*(?:[-–—−/]|(?:to|through|se|tak|nundi|nunchi|varaku)\b|से|तक|నుంచి|నుండి|వరకు)\s*(?:₹\s*)?\d/iu;
const SPOKEN_RANGE = /(?:\b(?:between|range|ranging)\b|(?:నుంచి|నుండి).{0,50}వరకు|से.{0,50}तक|\b(?:nundi|nunchi)\b.{0,50}\bvaraku\b|\bse\b.{0,50}\btak\b)/iu;

function digitTokens(text: string): string[] {
  return normalizeDigits(text).match(/\d+(?:[.,]\d+)*/gu) ?? [];
}

// A sign is not permission to strip it and create a positive rupee draft.
// Numeric signs, monetary accounting parentheses, and clearly amount-bound
// spoken sign words are unsupported by the existing positive amount parser.
const SIGNED_DIGIT = /[+\p{Dash_Punctuation}−＋﹢±∓⁺⁻₊₋]\s*(?:(?:₹|rs\.?|inr)\s*)?\d/iu;
const TRAILING_AMOUNT_SIGN = /\d\s*[+\p{Dash_Punctuation}−＋﹢±∓⁺⁻₊₋](?=\s*(?:$|[.,;!?।)]|₹|(?:rs\.?|inr)\b))/iu;
const ACCOUNTING_AMOUNT =
  /[(（]\s*(?:(?:₹|rs\.?|inr)\s*)?\d+(?:[.,]\d+)*(?:\s*(?:₹|rupees?|रुपया|रुपये|రూపాయి|రూపాయలు))?\s*[)）]/iu;
const SPOKEN_SIGN_WORD =
  /(?<![\p{L}\p{M}])(?:minus|negative|plus|mainas|maynas|negativ|మైన్‌?స్|మైనస్|మైనసు|నెగెటివ్|ప్లస్|माइनस|मायनस|नेगेटिव|ऋणात्मक|नकारात्मक|प्लस)(?![\p{L}\p{M}])/giu;
const SYMBOL_BEFORE_SPOKEN_AMOUNT =
  /(?<![\p{L}\p{M}\p{Nd}])[+\p{Dash_Punctuation}−＋﹢±∓⁺⁻₊₋](?=\s*[\p{L}\p{M}])/gu;

function amountFollowsSign(rest: string): boolean {
  const tail = rest.trimStart()
    .replace(/^(?:amount(?:\s+(?:of|to))?|रकम|राशि|మొత్తం)\s*[:=]?\s*/iu, "")
    .replace(/^[:=]\s*/u, "");
  if (/^(?:\d|₹|(?:rs\.?|inr)\b)/iu.test(tail)) return true;
  const firstWord = tail.match(/^[\p{L}\p{M}]+/u)?.[0];
  // Recognize the immediate already-supported number token, not arbitrary
  // prose later in the transcript. For Roman forms without such a token,
  // require an explicit rupee unit within the short following phrase.
  if (firstWord && parseSpokenAmount(firstWord) !== null) return true;
  return /^(?:[\p{L}\p{M}]+\s+){1,3}(?:rupees?|rupaye|rupayalu|rupaya|रुपया|रुपये|रुपयों|రూపాయి|రూపాయలు|₹)(?=$|[^\p{L}\p{M}])/iu.test(tail);
}

function hasExplicitAmountSign(normalized: string): boolean {
  if (SIGNED_DIGIT.test(normalized) || TRAILING_AMOUNT_SIGN.test(normalized) ||
      ACCOUNTING_AMOUNT.test(normalized)) return true;
  for (const pattern of [SPOKEN_SIGN_WORD, SYMBOL_BEFORE_SPOKEN_AMOUNT]) {
    for (const match of normalized.matchAll(pattern)) {
      if (amountFollowsSign(normalized.slice(match.index + match[0].length))) return true;
    }
  }
  return false;
}

export function needsManualAmountReview(text: string): boolean {
  if (hasAmbiguousNumericToken(text)) return true;
  if (SPOKEN_PRECISION_MARKER.test(text) ||
      HINDI_FRACTION_WORD.test(text.replace(KNOWN_HINDI_WHOLE_SCALE, " "))) return true;
  const normalized = normalizeDigits(text);
  if (hasExplicitAmountSign(normalized)) return true;
  // Unrecognized digit scripts, malformed decimal syntax and fraction/range
  // notation must never be reduced to a first positive numeric substring.
  if (Array.from(normalized).some(ch => /\p{Nd}/u.test(ch) && !/[0-9]/u.test(ch))) return true;
  if (/[\u00bc-\u00be\u2150-\u215e]|(?:^|[^\d])\.\d|\d[.,]{2,}\d|\d\s+\.\s*\d|\d\.\s+\d|\d(?:\.\d+)?[eE][+-]?\d|\d\s*[%٪]|\d[\u066b\u066c\uff0e\uff0c]\d/u.test(normalized) ||
      DIGIT_RANGE.test(normalized) ||
      (SPOKEN_RANGE.test(text) && parseSpokenAmount(text) !== null)) return true;
  for (const token of digitTokens(text)) {
    if (!EXACT_DIGIT_TOKEN.test(token)) return true;
    const exact = toPaise(token);
    const parsed = parseSpokenAmount(token);
    // Use the existing strict paise helper only for validation; return no
    // replacement amount here, and never silently coerce a lossy JS number.
    if (exact === null || parsed === null || toPaise(parsed) !== exact) return true;
  }
  return false;
}

function preservesDigitAmount(text: string, amount: number, correction: boolean): boolean {
  const tokens = digitTokens(text);
  if (!tokens.length) return true; // supported whole native/English words
  // An explicit correction is documented to take the last amount. Check the
  // result rather than trusting a comma-split prefix or partial precision.
  const intended = toPaise(correction ? tokens[tokens.length - 1]! : tokens[0]!);
  return intended !== null && toPaise(amount) === intended;
}

function looksComplexMultiPart(text: string): boolean {
  const mentions = extractAllNumericMentions(text);
  if (mentions.length >= 2 && !CORRECTION_PREFIX_RE.test(text)) {
    return true;
  }
  // A comma-separated named expense list may use spoken rather than digit
  // numerals. Let the canonical compiler bind each item to its amount.
  if(/,(?![\p{Nd}])|;/u.test(text)&&/(ఖర్చు|కొన్నాను|\b(?:kharchu|kharcu|konnanu|konnaanu|spent|bought)\b|खर्च|खरीदा)/iu.test(text))return true;
  return /(\band\b|మరియు|అలాగే|और|तथा)/i.test(text);
}

/**
 * Interprets a spoken utterance in Telugu, Hindi, or English into a deterministic VoiceIntent.
 * Safety order:
 * 1. Explicit hard cancel ("मत लिखो", "రాయి వద్దు", "don't save", "stop", "cancel") FIRST.
 * 2. Whole explicit confirmation/review question (never a write), then language switch, help, repeat.
 * 3. Numeric correction ("no, 120", "కాదు, నూట ఇరవై", "make it 120").
 * 4. Bare stop/cancel ("no", "नहीं", "వద్దు", "కాదు") strictly BEFORE confirm!
 * 5. Whole confirm phrase opens a review only ("అవును, రాయి", "हाँ, लिखो", "yes, save").
 */
export function interpretUtterance(raw: string, ctx: InterpretContext): VoiceIntent {
  const text = raw.trim();
  if (!text) return { type: "unknown", transcript: "" };
  // 1. Hard cancel ALWAYS wins (never commit on negative confirmations!)
  if (HARD_CANCEL_RE.test(text)) {
    return { type: "stop_cancel" };
  }
  const whole=text.replace(/\s+/gu," ");
  if(COMPACT_NEGATIVE_DIGIT_RE.test(whole))return {type:"review_required"};
  if(ROMAN_EXPLICIT_STOP_RE.test(whole))return ctx.hasActiveDraft?{type:"stop_cancel"}:{type:"review_required"};
  if(ROMAN_STOP_MENTION_RE.test(whole))return {type:"review_required"};
  const negativeWrite=ROMAN_NEGATIVE_WRITE_RE.exec(whole);
  if(negativeWrite){
    const exact=whole.replace(/^please /iu,"").replace(/[.!।]$/u,"");
    return ctx.hasActiveDraft&&negativeWrite[0].toLowerCase()===exact.toLowerCase()?{type:"stop_cancel"}:{type:"review_required"};
  }
  if(NEGATIVE_CUE_RE.test(whole)){
    // Keep the existing conservative review boundary for grouped fractional
    // replacement commands; a precise numeric decoder is not write authority.
    if(/\d+(?:,\d+)+\.\d+/u.test(normalizeDigits(whole)))return {type:"review_required"};
    if(ctx.hasActiveDraft){
      if(BARE_NEGATIVE_RE.test(whole))return {type:"stop_cancel"};
      if(!needsManualAmountReview(text)){
        const numeric=normalizeDigits(whole);
        const oldNew=NEGATIVE_OLD_NEW_RE.exec(numeric);
        const inline=NEGATIVE_INLINE_CORRECTION_RE.exec(numeric);
        const prefix=NEGATIVE_PREFIX_CORRECTION_RE.exec(whole);
        const tail=oldNew?.[2]??inline?.[1]??(/^not(?:\s|[,;:])/iu.test(whole)?undefined:prefix?.[1]);
        if(tail){
          const normalized=normalizeDigits(tail);
          const corrected=WHOLE_DIGIT_AMOUNT_RE.test(normalized)?parseSpokenAmount(normalized,ctx.language):
            parseWholeCorrectionWords(tail,ctx.language);
          if(corrected!==null&&(!/\d/u.test(normalized)||parseCorrectedAmount(text,ctx.language)===corrected)&&preservesDigitAmount(text,corrected,true))return {type:"correction",amountInr:String(corrected)};
        }
      }
      // Contextual denial is not a replacement, cancellation write or
      // confirmation. Leave the amount and item alone for manual review.
      return {type:"review_required"};
    }
    // No active draft means no target for any correction/cancellation.
    // Never return unknown: that would delegate contradictory controls to
    // the provider's field/draft projections.
    return {type:"review_required"};
  }


  const explicitConfirmation = CONFIRM_RE.test(text.replace(/\s+/gu, " "));
  // The closed whole-phrase grammar, not the generic amount extractor,
  // decides this control. In "सेव कर दो", दो is not a transaction amount.
  if (explicitConfirmation) {
    return { type: "confirm" };
  }
  if (
    CONFIRM_MENTION_RE.test(text) &&
    (STOP_CANCEL_RE.test(text) || /[?？"'“”‘’«»]/u.test(text) ||
      CONFIRM_QUESTION_OR_IMPERATIVE_RE.test(text) || parseSpokenAmount(text, ctx.language) === null)
  ) {
    if (STOP_CANCEL_RE.test(text)) return { type: "stop_cancel" };
    return { type: "review_required" };
  }

  // An unsupported precision/range signal only produces a local review.
  // Keep cancellation/confirmation control priority above amount extraction.
  if (needsManualAmountReview(text)) return { type: "review_required" };

  // 2. Language switch
  const switchLang = detectLanguageSwitch(text);
  if (switchLang) {
    return { type: "switch_language", language: switchLang };
  }

  // 3. Help & Repeat
  if (HELP_RE.test(text)) {
    return { type: "help" };
  }
  if (REPEAT_RE.test(text)) {
    return { type: "repeat" };
  }

  // 4. Correction with explicit numeric value ("no, 120", "కాదు, నూట ఇరవై", "make it 120")
  if (CORRECTION_PREFIX_RE.test(text)) {
    const corrected = parseCorrectedAmount(text, ctx.language);
    if (corrected !== null) {
      if (!preservesDigitAmount(text, corrected, true)) return { type: "review_required" };
      const item = inferItemLabel(text);
      return {
        type: "correction",
        amountInr: String(corrected),
        ...(item ? { item } : {}),
      };
    }
  }

  // 5. Bare Stop / Cancel strictly BEFORE Confirm so "नहीं" / "no" / "వద్దు" NEVER save!
  if (STOP_CANCEL_RE.test(text)) {
    return { type: "stop_cancel" };
  }

  // 7. Bare amount correction while draft is active
  if (ctx.hasActiveDraft && !looksComplexMultiPart(text)) {
    const bareAmount = parseSpokenAmount(text, ctx.language);
    if (bareAmount !== null && text.split(/\s+/).length <= 4) {
      if (!preservesDigitAmount(text, bareAmount, false)) return { type: "review_required" };
      const item = inferItemLabel(text);
      return {
        type: "correction",
        amountInr: String(bareAmount),
        ...(item ? { item } : {}),
      };
    }
  }

  // 8. Complex multi-part utterance -> server POST /v1/compiler/draft
  if (looksComplexMultiPart(text)) {
    return { type: "complex_draft", transcript: text };
  }

  // 9. Simple single entry with spoken amount -> edit shared TaskProvider draft directly
  const parsedAmount = parseSpokenAmount(text, ctx.language);
  if (parsedAmount !== null) {
    if (!preservesDigitAmount(text, parsedAmount, false)) return { type: "review_required" };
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

  // 10. Task aliases from ACTION_REGISTRY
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
): { valid: boolean; reason?: "unexpected_100_fallback" | "empty_drafts" | "ambiguous_digit_script" } {
  if (!drafts || drafts.length === 0) {
    return { valid: false, reason: "empty_drafts" };
  }
  if (hasAmbiguousNumericToken(transcript) ||
      drafts.some(draft => hasAmbiguousDigitScript(String(draft.amount_inr ?? "")))) {
    return { valid: false, reason: "ambiguous_digit_script" };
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
