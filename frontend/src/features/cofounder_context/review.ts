import { exactNumber } from "../../i18n/localNumbers.ts";
import { authoredText } from "../founder_canvas/model.ts";
import { founderQuestionIntake } from "../founder_canvas/question-engine/intake.js";

export const reviewLanguages = ["en", "te", "hi"] as const;
export type ReviewLanguage = typeof reviewLanguages[number];
export const roles = ["work", "sell", "source", "deliver", "spendCap", "heldCash"] as const;
export type ContextRole = typeof roles[number];
export const meanings = ["ownCurrent", "quoted", "negated", "hypothetical", "unsure"] as const;
export type ContextMeaning = typeof meanings[number];
export type Mark = Readonly<{ start: number; end: number }>;
export type Prompt = "oneDetail" | "businessLink" | "markWords" | "role" | "ownMeaning" | "place" | "rupees" | "replacement";
type Span = Readonly<Mark & { literal: string }>;
type Ready = Readonly<{ kind: "ready"; ask: Prompt; span: Span | null }>;
type Gate = Ready | Readonly<{ kind: "blocked" | "empty"; ask: "oneDetail" }>;
type Readback = Readonly<{ kind: "readback"; role: ContextRole; literal: string; paise: number | null }>;
export type LocalReview = Readback | Readonly<{ kind: "ask"; ask: Prompt }>;

const is = <T extends readonly string[]>(values: T, value: unknown): value is T[number] =>
  typeof value === "string" && values.some(entry => entry === value);
export function isReviewLanguage(value: unknown): value is ReviewLanguage {
  return is(reviewLanguages, value);
}
const moneyRole = (role: ContextRole) => role === "spendCap" || role === "heldCash";
const ask = (prompt: Prompt): LocalReview => ({ kind: "ask", ask: prompt });

// Closed own-data envelope: no ignored extra fields, arrays, inherited values,
// or accessors. This is a local shape check, not a source/authentication proof.
function record(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null) return null;
  try {
    if (Array.isArray(value)) return null;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const own = Reflect.ownKeys(value);
    if (own.length !== keys.length || own.some(k => typeof k !== "string" || !keys.includes(k))) return null;
    const copy: Record<string, unknown> = Object.create(null);
    for (const k of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, k);
      if (!descriptor || !Object.hasOwn(descriptor, "value")) return null;
      copy[k] = descriptor.value;
    }
    return copy;
  } catch { return null; }
}

function safeSource(raw: unknown, locale: unknown): Gate {
  if (typeof raw !== "string" || !isReviewLanguage(locale)) return { kind: "blocked", ask: "oneDetail" };
  if (!raw.trim()) return { kind: "empty", ask: "oneDetail" };
  // Reuse the checked-letter privacy and unsupported-task boundary on the
  // whole exact input, before slicing/returning even an innocuous substring.
  if (!authoredText(raw, 300, true).ok ||
      /(?<![A-Z\p{Nd}])[A-Z]{5}[\p{Nd}]{4}[A-Z](?![A-Z\p{Nd}])/iu.test(raw.normalize("NFKC")) ||
      /(?:^|[^\p{Nd}])\+\p{Nd}(?:[ ().-]*\p{Nd}){7,}(?!\p{Nd})/u.test(raw) ||
      Array.from(raw).some(c => c.length === 1 && /[\uD800-\uDFFF]/u.test(c)) ||
      /(?:[a-z][a-z0-9+.-]*:\/\/|www\.|(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,}(?=[^\p{L}\p{N}]|$))/iu.test(raw)) {
    return { kind: "blocked", ask: "oneDetail" };
  }
  try {
    const clue: unknown = founderQuestionIntake({ question: raw });
    if (typeof clue !== "object" || clue === null) return { kind: "blocked", ask: "oneDetail" };
    const r = clue as Record<string, unknown>;
    if (r.offline !== true || r.routingMode !== "deterministic_clues" || typeof r.intent !== "string" ||
        ["safety", "privacy", "input_format"].includes(r.intent)) return { kind: "blocked", ask: "oneDetail" };
    // Wording only: neither matched intent nor supplied facts are passed
    // through. The clue may change just one neutral clarification.
    return { kind: "ready", ask: r.intent === "scope" ? "businessLink" : "oneDetail", span: null };
  } catch { return { kind: "blocked", ask: "oneDetail" }; }
}

const digit = (s: string | undefined) => !!s && /\p{Nd}/u.test(s);
function separator(raw: string, i: number): boolean {
  return /[!?。！？।॥;；:,，]/u.test(raw[i] ?? "") ||
    (raw[i] === "." && !(digit(raw[i-1]) && digit(raw[i+1])));
}
const quote = (c: string, raw: string, i: number) => /["“”„«»‘’\x60]/u.test(c) ||
  (c === "'" && !(/\p{L}/u.test(raw[i-1] || "") && /\p{L}/u.test(raw[i+1] || "")));

// Literal punctuation is not semantic or language analysis. Require a
// contiguous piece within one visible clause; withhold syntactically quoted
// selections and do not split native/script combining clusters.
function spanFor(raw: string, marker: unknown): Span | null {
  const m = record(marker, ["start", "end"]);
  if (!m || typeof m.start !== "number" || typeof m.end !== "number" ||
      !Number.isSafeInteger(m.start) || !Number.isSafeInteger(m.end)) return null;
  const { start, end } = m;
  if (start < 0 || end <= start || end > raw.length || end-start > 80) return null;
  const literal = raw.slice(start,end);
  if (!literal.trim() || literal !== literal.trim() || typeof Intl.Segmenter !== "function") return null;
  const boundaries = new Set([raw.length, ...Array.from(
    new Intl.Segmenter("und", { granularity:"grapheme" }).segment(raw), g => g.index)]);
  if (!boundaries.has(start) || !boundaries.has(end)) return null;
  let quoted = false;
  for (let i=0; i<end; i++) {
    if (i>=start && (quoted || separator(raw,i) || quote(raw[i]!,raw,i))) return null;
    if (quote(raw[i]!,raw,i)) quoted=!quoted;
  }
  return Object.freeze({ start, end, literal });
}

export function openLocalReview(raw: string, locale: ReviewLanguage, marker: unknown): Gate {
  const gate = safeSource(raw, locale);
  if (gate.kind !== "ready") return gate;
  // Unrelated text may receive only its neutral business-scope question.
  if (gate.ask === "businessLink") return gate;
  return Object.freeze({ ...gate, span:spanFor(raw,marker) });
}

const placeLiteral = /^[\p{L}\p{M}]+(?:[ \u200c\u200d'-]+[\p{L}\p{M}]+)*$/u;
const wordEdge = (c: string) => /[\p{L}\p{M}\p{Nd}₹$€£]/u.test(c);


const beforeMoney = /(?:[\p{N}\p{Sc}\p{Dash_Punctuation}+\u2212\u00b1\u2213\u207a\u207b\u208a\u208b×*][\p{White_Space}\p{Cf}]*|[\p{N}](?:[\p{White_Space}\p{Cf}]*[.,٫٬'’ʼ_:])[\p{White_Space}\p{Cf}]*)$/u;
const afterMoneyContinuation = /^[\p{White_Space}\p{Cf}]*(?:[\p{N}\p{Sc}\p{Dash_Punctuation}+\u2212\u00b1\u2213\u207a\u207b\u208a\u208b×*%‰‱✕✖/@]|(?:[.,٫٬'’ʼ_:/][\p{White_Space}\p{Cf}]*)+[\p{N}]|[xXeE][\p{White_Space}\p{Cf}]*[\p{N}+\u2212-])/u;
const afterMoneyScale = /^[\p{White_Space}\p{Cf}]*(?:hundreds?|thousands?|lakhs?|lacs?|laksh(?:a|alu)?|crores?|millions?|billions?|trillions?|k|m|b|cr|mn|bn|tn|x|sau|hazaars?|hazars?|hajaars?|hajars?|vela|velu|veyyi|veyi|kotlu|koti|लाख(?:ों)?|करोड़(?:ों)?|करोड़(?:ों)?|करोड(?:ों)?|हज़ार(?:ों)?|हजार(?:ों)?|हज़ार(?:ों)?|सौ|వేల|వేలు|వేలాది|వెయ్యి|లక్ష|లక్షలు|కోటి|కోట్లు|వంద|వందలు|inr|rs|usd|eur|gbp|rupees?)(?![\p{L}\p{M}\p{N}\p{Cf}])/iu;

// Only inspect, never normalize an admitted literal. Signs, continuation
// digits, grouping gaps and explicit scale/multiplier tokens make the marked
// prefix ambiguous; this lexical denial list is not a language interpreter.
function wholeRupeeToken(raw: string, s: Span): boolean {
  if (!s.literal.startsWith("₹")) return false;
  const left=raw.slice(0,s.start).normalize("NFKC");
  const right=raw.slice(s.end).normalize("NFKC");
  if (beforeMoney.test(left) || afterMoneyContinuation.test(right) || afterMoneyScale.test(right)) return false;
  // Don't drop accounting negatives by taking a positive-looking interior.
  if (/\([\p{White_Space}\p{Cf}]*$/u.test(left) && /^[\p{White_Space}\p{Cf}]*\)/u.test(right)) return false;
  return true;
}

// A proposal must never manufacture a founder affirmation in order to reuse
// the lexical checks. These helpers expose only exact safe local spans/values.
export const readClosedReviewRecord = record;
export type LocalLexicalReview =
  | Readonly<{ kind: "lexical"; span: Span; paise: number | null }>
  | Readonly<{ kind: "ask"; ask: Prompt }>;

function lexicalValue(raw: string, locale: ReviewLanguage, s: Span, kind: "rupees" | "place" | "text"): LocalLexicalReview {
  const hold = (ask: Prompt): LocalLexicalReview => ({kind:"ask",ask});
  if (wordEdge(raw.slice(s.start-1,s.start)) || wordEdge(raw.slice(s.end,s.end+1))) return hold("markWords");
  if (kind === "rupees") {
    if (!wholeRupeeToken(raw,s)) return hold("rupees");
    const value = exactNumber({locale,text:s.literal.slice(1)},"rupees");
    if (value.status!=="ok") return hold("rupees");
    return Object.freeze({kind:"lexical",span:s,paise:value.value});
  }
  if (kind === "place" && !placeLiteral.test(s.literal)) return hold("place");
  if (kind === "text" && !/\p{L}/u.test(s.literal)) return hold("oneDetail");
  return Object.freeze({kind:"lexical",span:s,paise:null});
}

/** Separate lexical gate for a founder deliberately naming a discovery candidate.
 * Unlike a request to read back a current fact, the founder's chosen discovery purpose
 * can name a phrase even when offline clues do not recognize a business topic.
 * The original whole-source privacy, unsupported-task, span and word-edge rules stay intact. */
export function inspectExplicitEarningCandidate(raw:string,locale:ReviewLanguage,marker:unknown):LocalLexicalReview {
  const gate=safeSource(raw,locale);
  if(gate.kind!=="ready")return {kind:"ask",ask:gate.ask};
  const span=spanFor(raw,marker);
  return span?lexicalValue(raw,locale,span,"text"):{kind:"ask",ask:"markWords"};
}

export function inspectLocalMarkedValue(
  raw: string, locale: ReviewLanguage, marker: unknown, literal: unknown, kind: "rupees" | "place" | "text",
): LocalLexicalReview {
  const gate = openLocalReview(raw,locale,marker);
  if (gate.kind !== "ready" || gate.ask === "businessLink") return {kind:"ask",ask:gate.ask};
  if (!gate.span || gate.span.literal !== literal) return {kind:"ask",ask:"markWords"};
  if (kind !== "rupees" && kind !== "place" && kind !== "text") return {kind:"ask",ask:"oneDetail"};
  return lexicalValue(raw,locale,gate.span,kind);
}

export function reviewExplicitContext(raw: string, locale: ReviewLanguage, selected: unknown): LocalReview {
  const x = record(selected, ["start","end","literal","role","meaning","affirmed"]);
  if (!x) return ask("markWords");
  const gate = openLocalReview(raw,locale,{ start:x.start,end:x.end });
  if (gate.kind !== "ready") return ask(gate.ask);
  if (gate.ask === "businessLink") return ask(gate.ask);
  const s = gate.span;
  if (!s || s.literal !== x.literal) return ask("markWords");
  if (!is(roles,x.role)) return ask("role");
  if (x.meaning !== "ownCurrent" || x.affirmed !== true) return ask("ownMeaning");
  const lexical = lexicalValue(raw,locale,s,moneyRole(x.role) ? "rupees" : "place");
  if (lexical.kind !== "lexical") return ask(lexical.ask);
  return Object.freeze({kind:"readback",role:x.role,literal:s.literal,paise:lexical.paise});
}

function soleCandidate(value: unknown): unknown {
  try {
    if (!Array.isArray(value) || Object.getPrototypeOf(value)!==Array.prototype ||
        Reflect.ownKeys(value).length!==2 || Object.getOwnPropertyDescriptor(value,"length")?.value!==1) return null;
    return Object.getOwnPropertyDescriptor(value,"0")?.value ?? null;
  } catch { return null; }
}

// Fixture-facing provider-neutral proposal boundary. Even a matching,
// well-formed synthetic proposal is just one question, never a readback.
export function checkSyntheticClarification(
  raw: string, locale: ReviewLanguage, marked: unknown, founderRole: unknown, proposal: unknown
): LocalReview {
  const checked=openLocalReview(raw,locale,marked);
  if (checked.kind!=="ready" || checked.ask==="businessLink") return ask(checked.ask);
  const m=checked.span;
  const p=record(proposal,["version","kind","candidates"]);
  if (!m || !p || p.version!==1 || p.kind!=="clarification") return ask("markWords");
  const one=record(soleCandidate(p.candidates),["start","end","literal","role","meaning"]);
  if (!one || one.start!==m.start || one.end!==m.end || one.literal!==m.literal) return ask("markWords");
  if (!is(roles,founderRole) || one.role!==founderRole) return ask("role");
  if (!is(meanings,one.meaning) || one.meaning!=="ownCurrent") return ask("ownMeaning");
  // At most a role-specific question, not a claim that the proposal found it.
  return ask(moneyRole(founderRole) ? "rupees" : "place");
}

export type ObservedScript = "latin" | "telugu" | "devanagari" | "other" | "mixed" | "none";

function observeScript(text: string): ObservedScript {
  const found = new Set<ObservedScript>();
  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue;
    found.add(/\p{Script=Latin}/u.test(ch) ? "latin"
      : /\p{Script=Telugu}/u.test(ch) ? "telugu"
      : /\p{Script=Devanagari}/u.test(ch) ? "devanagari" : "other");
  }
  return found.size > 1 ? "mixed" : found.values().next().value ?? "none";
}

type Lease = Readonly<object>;
type CandidateRequest = Readonly<{
  version: 1; lease: Lease; locale: ReviewLanguage; sourceScript: ObservedScript;
  selectionScript: ObservedScript; selected: Mark; earlier: Mark | null; role: ContextRole;
}>;
type TestCandidate = (claim: CandidateRequest) => unknown;
type Reading = Readonly<{
  raw: string; locale: ReviewLanguage; selected: Span; earlier: Span | null; current: () => boolean;
}>;
const markOnly = (s: Mark): Mark => Object.freeze({start:s.start,end:s.end});
function exactSpan(value: unknown, expected: Span): boolean {
  const data = record(value, ["start","end","literal"]);
  return !!data && data.start===expected.start && data.end===expected.end && data.literal===expected.literal;
}

// One deliberately selected piece of this exact private message. No network,
// logging, storage, language detection, geography mapping or execution seam.
// The production instance has no adapter; the optional function is used by
// synthetic tests to exercise the closed proposal boundary at the mounted UI.
export function createContextAdjudicator(testCandidate?: TestCandidate) {
  const issued = new WeakMap<Lease,Reading>();
  function open(raw: string, locale: ReviewLanguage, marked: unknown, earlier: Mark | null, current: () => boolean): Lease|null {
    const currentGate = openLocalReview(raw,locale,marked);
    if (!current() || currentGate.kind!=="ready" || !currentGate.span) return null;
    const selected=currentGate.span;
    let old: Span | null=null;
    if (earlier) {
      const oldGate = openLocalReview(raw,locale,earlier);
      if (oldGate.kind!=="ready" || !oldGate.span) return null;
      old=oldGate.span;
      if (old.literal===selected.literal || (old.start<selected.end && selected.start<old.end)) return null;
    }
    const lease=Object.freeze({});
    issued.set(lease,{raw,locale,selected,earlier:old,current});
    return lease;
  }
  function retire(lease: unknown) {
    if (typeof lease==="object" && lease!==null) issued.delete(lease);
  }
  function confirm(lease: unknown, liveMark: unknown, founderRole: unknown, assertion: unknown): LocalReview {
    if (typeof lease!=="object" || lease===null) return ask("markWords");
    const review=issued.get(lease);
    if (!review) return ask("markWords");
    retire(lease); // Each deliberate choice is checked once, even when it asks.
    const chosen=record(liveMark,["start","end"]);
    if (!review.current() || !chosen || chosen.start!==review.selected.start || chosen.end!==review.selected.end) return ask("markWords");
    if (!is(roles,founderRole)) return ask("role");
    if (assertion!=="ownCurrent") return ask("ownMeaning");
    const {raw,locale,selected,earlier}=review;
    const explicit = (s: Span) => reviewExplicitContext(raw,locale,{...s,role:founderRole,meaning:"ownCurrent",affirmed:true});
    const newest=explicit(selected);
    if (newest.kind!=="readback") return newest;
    if (earlier) {
      // Validate the previous literal against the same field, without
      // promoting it or carrying it into the readback. Equivalent numeric
      // forms are not a changed amount.
      const old=explicit(earlier);
      if (old.kind!=="readback" || (old.paise!==null && old.paise===newest.paise)) return ask("replacement");
    }
    if (testCandidate) {
      try {
        const proposed=testCandidate(Object.freeze({
          version:1,lease,locale,sourceScript:observeScript(raw),selectionScript:observeScript(selected.literal),
          selected:markOnly(selected), earlier:earlier ? markOnly(earlier) : null, role:founderRole,
        }));
        if (!review.current()) return ask("markWords");
        const packet=record(proposed,["version","kind","lease","candidates"]);
        if (!packet || packet.version!==1 || packet.kind!=="oneContextCheck" || packet.lease!==lease) return ask("markWords");
        const one=record(soleCandidate(packet.candidates),["role","assertion","selected","earlier"]);
        if (!one || !exactSpan(one.selected,selected) ||
            (earlier ? !exactSpan(one.earlier,earlier) : one.earlier!==null)) return ask(earlier ? "replacement" : "markWords");
        if (one.role!==founderRole) return ask("role");
        if (one.assertion!=="ownCurrent") return ask("ownMeaning");
      } catch { return ask("markWords"); }
    }
    // A matching candidate merely failed to object. Only the explicit
    // review of the founder's exact current selection can produce this note.
    return review.current() ? newest : ask("markWords");
  }
  return Object.freeze({open,retire,confirm});
}

export const localContextAdjudicator = createContextAdjudicator();
