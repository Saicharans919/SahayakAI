import type { QuestionGuide } from "./business-question-model";

// Veto an already-admitted acquisition suggestion, never infer a new intent.
// These closed clause shapes cover explicit denials, an existing order that was
// cancelled, and a quoted/reported question; not isolated yes/no words.
const first = "first (?:customer|buyer)";
const denial = new RegExp("^" + first +
  " (?:(?:కోసం కాదు|kosam ka(?:du|dhu|adu|adhu)|వద్దు|vaddu|oddu)|(?:(?:nahi|nahin|नहीं|نہیں) (?:chahiye|चाहिए)|(?:ki baat (?:nahi|nahin) hai|की बात नहीं है)))$", "u");
// A Roman Telugu "not about/for the first customer" clause is only
// additional evidence when the separate follow-up states an order context.
const romanOrderDenial = new RegExp("^" + first + " (?:gurinchi|kosam) (?:kadhu|kaadu)$", "u");
const previousOrder = /^(?:నా ఆర్డర్ రద్దు అయింది|naa order cancel ayindi|మా ఆర్డర్ రద్దయింది|मेरा ऑर्डर रद्द हो गया|mera order cancel ho gaya|jo order tha cancel ho gaya)$/u;

const completed = [
  {
    statement: new RegExp("^(?:naa|maa|నా|మా) " + first +
      " (?:(?:tana|తన) )?(?:order|ఆర్డర్(?:ను|ని)?) (?:cancel|క్యాన్సిల్|రద్దు) (?:chesadu|chesaru|chesindi|చేశాడు|చేశారు|చేసింది)$", "u"),
    follow: /^(?:ippudu (?:nenu )?(?:em|emi) (?:cheyali|cheyyali)|ఇప్పుడు (?:నేను )?(?:ఏం|ఏమి) (?:చేయాలి|చెయ్యాలి))$/u,
  },
  {
    statement: new RegExp("^(?:mere|hamare|humare|मेरे|हमारे) " + first +
      " (?:ne|ने) (?:(?:apna|mera|अपना|मेरा) )?(?:order|ऑर्डर) " +
      "(?:(?:cancel|radd) kar diya(?: hai)?|(?:cancel|रद्द|कैंसिल) कर दिया(?: है)?)$", "u"),
    follow: /^(?:ab (?:main |hum )?kya (?:karun|karu|karein|karen)|अब (?:मैं |हम )?क्या (?:करूँ|करूं|करें))$/u,
  },
];
const neutralFollow = /^(?:what (?:should|can|do) (?:i|we) do(?: next| now)?|what now)$/u;

// Keep quote boundaries, including a question mark *inside* a pair. Requiring
// the exact quote or an attribution keeps named/quoted terms in a fresh
// request from becoming denials.
const quote = /"([^"]+)"|'([^']+)'|“([^“”]+)”|‘([^‘’]+)’/u;
const quotedQuestion = new RegExp("^" + first +
  "(?: (?:kaise milega|ela dorukutaaru|ela dorukutadu|ఎలా దొరుకుతారు|कैसे मिलेगा))?[?？]?$", "u");
const reportedAsk = /^(?:kisi ne (?:kaha|poocha)|unhone (?:kaha|poocha)|उन्होंने (?:कहा|पूछा)|someone asked(?: me)?|someone wrote)[:：,]?$/u;
const teReporter = /^(?:vallu|vaallu|వాళ్లు)$/u;
const teAttribution = /^(?:ani (?:annaru|adigaru)|అని (?:అన్నారు|అడిగారు))(?:[.;] (?:nenu (?:dani gurinchi|emi) adagaledu|నేను దాని గురించి అడగలేదు))?$/u;
const hiReporter = /^(?:unhone|usne|kisi ne|उन्होंने|किसी ने)$/u;
const hiAttribution = /^(?:kaha|poocha|कहा|पूछा)(?:[.;।] (?:maine uske baare mein nahi poocha|मैंने उसके बारे में नहीं पूछा))?$/u;

function reportsAcquisition(text: string): boolean {
  const match = quote.exec(text);
  if (!match || !quotedQuestion.test(match.slice(1).find(Boolean) ?? "")) return false;
  const leading = text.slice(0, match.index).trim();
  const trailing = text.slice(match.index + match[0].length).trim().replace(/[.।!！]$/u, "");
  return (!trailing && (!leading || reportedAsk.test(leading))) ||
    (teReporter.test(leading) && teAttribution.test(trailing)) ||
    (hiReporter.test(leading) && hiAttribution.test(trailing));
}

function isExplicitVeto(question: string): boolean {
  if (question.length > 300) return false;
  const text = question.trim().normalize("NFC").toLowerCase().replace(/[ \t]+/gu, " ");
  if (/[\r\n]/u.test(text)) return false;
  if (reportsAcquisition(text)) return true;
  // A question mark on the first clause is a question, not a report.
  const parts = /^([^.!?।;？！…]+)(?:[.!।;！…](?: *([^.!?।;？！…]+?)[.!?।？！…]?)?)?$/u.exec(text);
  if (!parts) return false;
  const statement = parts[1].trim();
  const next = parts[2]?.trim();
  const knownDenial = denial.test(statement);
  if (knownDenial && !next) return true;
  if (next && !/[?？]$/u.test(text)) {
    const romanDenial = romanOrderDenial.test(statement);
    if ((knownDenial || romanDenial) && previousOrder.test(next)) return true;
    if (romanDenial && next === "order gurinchi adugutunna") return true;
  }
  return completed.some(rule => rule.statement.test(statement) &&
    (!next || rule.follow.test(next) || neutralFollow.test(next)));
}

/** Apply only to the final validated, singleton first_customer route. */
export function guardMixedAcquisition(guide: QuestionGuide): QuestionGuide {
  if (guide.kind !== "practice" || guide.next !== "firstCustomer" || !isExplicitVeto(guide.question)) {
    return guide;
  }
  // The existing neutral response doesn't reopen the customer-choice helper.
  return { kind: "cannotAnswerOffline", reason: "otherDecision", question: guide.question };
}
