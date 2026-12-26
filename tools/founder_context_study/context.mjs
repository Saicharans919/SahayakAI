// Offline, synthetic development fixtures only. Nothing here is a source lookup.
const locales = ["te", "hi", "en"];
export const placeRoles = Object.freeze(["work", "source", "sell", "deliver"]);
const times = ["caseDay", "tradeDay", "publicationDay"];
const modes = ["critique", "discover", "operate"];
const decisions = ["evaluateIdea", "findIdea", "acquisition", "reportedCancellation", "historicalSellObservation"];
const idOK = id => typeof id === "string" && /^fx-[a-z0-9][a-z0-9-]{0,38}$/u.test(id);
const revOK = n => Number.isSafeInteger(n) && n > 0;
const shape = (object, keys) => object && Object.getPrototypeOf(object) === Object.prototype &&
  Reflect.ownKeys(object).length === keys.length && keys.every(key =>
    Object.prototype.hasOwnProperty.call(Object.getOwnPropertyDescriptor(object, key) ?? {}, "value"));
const freeze = x => { if (x && typeof x === "object") { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
const blank = keys => Object.fromEntries(keys.map(key => [key, null]));
const privacy = /https?:\/\/|www\.|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[a-z]{2,}|(?:^|[;:|,.।\s])(?:phone|mobile|e-?mail|aadhaar|pan|otp|address|customer name|identity|చిరునామా|ఫోన్ నంబర్|కస్టమర్ పేరు|पता|फ़ोन नंबर|फोन नंबर|ग्राहक का नाम)\s*[:=]|\d(?:[ -]?\d){9,}/iu;
const unsupportedFormat = /[\p{Cc}<>]|(?![\u200c\u200d])\p{Cf}/u;
const joiners = /[\u200c\u200d]/gu;
const quoted = /["“”‘]|(?:^|[\s:])'[^']+'/u;
const reported = /^(?:someone (?:asked|said|wrote)|they (?:asked|said|wrote)|(?:vallu|vaallu|వాళ్లు)\s|(?:someone|okaru|ఒకరు)\s|(?:unhone|kisi ne|किसी ने|उन्होंने)\s)/iu;

// Exact whole-clause seed rules. They are purposely not a language-wide grammar.
const modeRules = {
  critique: [/^(?:please )?(?:check|review|evaluate) my business idea$/iu, /^నా వ్యాపార ఆలోచనను పరిశీలించండి$/u,
    /^मेरे कारोबार के विचार को परखिए$/u, /^naa business idea (?:check cheyandi|ela undo cheppandi)$/iu],
  discover: [/^(?:i need a business idea|i don[’']t have a business idea yet|help me find a business idea)$/iu,
    /^ఇంకా నాకు వ్యాపార ఆలోచన లేదు$/u, /^अभी मेरे पास कारोबार का कोई विचार नहीं है$/u,
    /^(?:inka naaku business idea ledu|abhi mere paas business idea nahi hai)$/iu],
  operate: [/^i already (?:sell|make|repair|run) [\p{L}\p{M}][\p{L}\p{M} -]{0,90}$/iu,
    /^నేను ఇప్పటికే [\p{L}\p{M} ]{1,80} అమ్ముతున్నాను$/u,
    /^मैं पहले से [\p{L}\p{M} ]{1,80} बेचता हूँ$/u,
    /^nenu already [\p{L}\p{M} ]{1,80} ammutunnanu$/iu],
};
const decisionRules = {
  evaluateIdea: modeRules.critique,
  findIdea: modeRules.discover,
  acquisition: [/^how (?:can|should|do) (?:i|we) (?:find|get|approach) (?:my|our|a) first (?:customer|buyer)$/iu,
    /^(?:నా|మా) మొదటి (?:కస్టమర్|కొనుగోలుదారు) ఎలా (?:దొరుకుతారు|వెతకాలి)$/u,
    /^(?:(?:मेरा|हमारा) )?पहला (?:ग्राहक|खरीदार) कैसे मिलेगा$/u,
    /^(?:first customer|(?:naa )?modati customer) ela doruku(?:taaru|taru)$/iu,
    /^(?:first customer|(?:mera )?pehla grahak) kaise milega$/iu],
  reportedCancellation: [/^(?:my|our) first (?:customer|buyer) (?:has )?cancel(?:led|ed) (?:my|our|their|the) order$/iu,
    /^(?:నా|మా) మొదటి కస్టమర్ (?:తన )?ఆర్డర్(?:ను|‌ను)? రద్దు చేశారు$/u,
    /^(?:मेरे )?पहले ग्राहक ने (?:अपना )?ऑर्डर रद्द कर दिया$/u,
    /^(?:naa|maa) first customer (?:tana )?order cancel (?:chesadu|chesaadu)$/iu,
    /^(?:mere )?first customer ne (?:apna )?order cancel kar diya$/iu],
  historicalSellObservation: [/^(?:what was|show me) the (?:historical )?(?:selling|wholesale selling) price$/iu,
    /^అప్పుడు అమ్మకం ధర ఎంత$/u, /^उस दिन बिक्री का भाव क्या था$/u],
};
const activityRules = [
  /^my (?:idea|offer) is (.{1,90})$/iu,
  /^i already (?:sell|make|repair|run) (.{1,90})$/iu,
  /^నా (?:ఆలోచన|ఆఫర్) (.{1,90})$/u,
  /^मेरा (?:विचार|प्रस्ताव) है (.{1,90})$/u,
];
const roleRules = {
  work: [/^i (?:work|make them) (?:at|in) (.+)$/iu, /^(.+) లో పని చేస్తాను$/u, /^(.+) में काम करता हूँ$/u,
    /^(.+) lo pani chesta(?:nu|anu)$/iu, /^(.+) mein kaam karta hoon$/iu],
  source: [/^i (?:buy|get) supplies from (.+)$/iu, /^(.+) నుంచి సరుకు తెస్తాను$/u, /^(.+) से सामान लेता हूँ$/u,
    /^(.+) nunchi saruku testa(?:nu|anu)$/iu, /^(.+) se samaan leta hoon$/iu],
  sell: [/^i sell (?:at|in) (.+)$/iu, /^(.+) లో అమ్ముతాను$/u, /^(.+) में बेचता हूँ$/u,
    /^(.+) lo ammu(?:tanu|taanu)$/iu, /^(.+) mein bechta hoon$/iu],
  deliver: [/^i deliver to (.+)$/iu, /^(.+) కి సరుకు అందిస్తాను$/u, /^(.+) तक पहुँचाता हूँ$/u,
    /^(.+) ki delivery chesta(?:nu|anu)$/iu, /^(.+) tak delivery karta hoon$/iu],
};
const dayRules = {
  caseDay: /^(?:case day|కేసు తేదీ|मामले की तारीख):\s*(\S+)$/iu,
  tradeDay: /^(?:trade date|వ్యాపారం జరిగిన తేదీ|व्यापार की तारीख):\s*(\S+)$/iu,
  publicationDay: /^(?:publication date|ప్రచురణ తేదీ|प्रकाशन की तारीख):\s*(\S+)$/iu,
};
// Named and opaque, made-up fixture sites. Names are never treated as real
// markets, neighboring catchments, or available in a different role.
const fictionalAliases = freeze({
  work: { "fable work hall": ["fx-work-a"] },
  source: { "fable supply nook": ["fx-source-a"] },
  sell: { "mosaic trial yard": ["fx-sell-a"], "twin practice yard": ["fx-sell-b", "fx-sell-c"] },
  deliver: { "paper demo stop": ["fx-deliver-a"] },
});
const canonicalText = text => text.normalize("NFC").toLowerCase();
const maybePlace = /(?:^|\s)(?:or|and|maybe|not|somewhere|there|here|possibly|unknown|either|nearby|లేదా|కాదు|ఎక్కడో|या|नहीं|शायद|yahan|wahan|leda|kaadu|kahin)(?:$|\s)/iu;
const placeText = s => typeof s === "string" && /^[\p{L}\p{M}][\p{L}\p{M}\p{N} '’\-]{0,74}$/u.test(s) && !maybePlace.test(s);
const civilDay = v => {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(v)) return false;
  const [y,m,d] = v.split("-").map(Number);
  return y > 0 && m >= 1 && m <= 12 && d >= 1 &&
    d <= [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28,31,30,31,30,31,31,30,31,30,31][m-1];
};
const clauseSpans = raw => [...raw.matchAll(/[^.!?।;]+/gu)].flatMap(match => {
  const text = match[0].trim();
  return text ? [{ text, start: match.index + match[0].indexOf(text) }] : [];
});
const span = (clause, text, at = 0) => ({ text, start: clause.start + at, end: clause.start + at + text.length });
const chosen = (value, evidence, other = {}) => ({ value, evidence, ...other });
const capture = (clauses, patterns, valid = () => true) => {
  const options = new Map();
  let rejected = false;
  for (const clause of clauses) {
    for (const pattern of patterns) {
      const match = new RegExp(pattern.source, pattern.flags + "d").exec(clause.text);
      if (!match) continue;
      if (!valid(match[1])) { rejected = true; break; }
      const key = canonicalText(match[1]);
      if (!options.has(key)) options.set(key, chosen(match[1], span(clause, match[1], match.indices[1][0])));
      break;
    }
  }
  return { match: options.size === 1 && !rejected ? options.values().next().value : null,
    uncertain: rejected || options.size > 1 };
};
const classify = (clauses, rules) => {
  const matches = Object.entries(rules).flatMap(([key, patterns]) => {
    const clause = clauses.find(c => patterns.some(p => p.test(c.text.normalize("NFC"))));
    return clause ? [chosen(key, span(clause, clause.text))] : [];
  });
  return { match: matches.length === 1 ? matches[0] : null, uncertain: matches.length > 1 };
};
const result = (status, id = null, revision = null, uiLocale = null) => ({
  id, revision, uiLocale, status, mode: null, decision: null, activity: null,
  places: blank(placeRoles), dates: blank(times), clarify: null,
});

/**
 * @param {{synthetic:true,id:string,revision:number,raw:string,uiLocale:"te"|"hi"|"en"|null}} input
 * @param {{id:string,revision:number}} current independently supplied by offline runner
 * Returns a frozen synthetic projection. Never a query, action, permission or recommendation.
 */
export function extractRulesContext(input, current) {
  if (!shape(input, ["synthetic","id","revision","raw","uiLocale"]) || input.synthetic !== true ||
      !idOK(input.id) || !revOK(input.revision) || !(input.uiLocale === null || locales.includes(input.uiLocale))) {
    return freeze(result("blocked"));
  }
  const observed = result("unresolved", input.id, input.revision, input.uiLocale);
  if (!shape(current, ["id","revision"]) || current.id !== input.id || current.revision !== input.revision)
    return freeze({ ...observed, status: "stale" });
  const raw = input.raw;
  if (typeof raw !== "string" || raw.length > 360 || unsupportedFormat.test(raw) || privacy.test(raw.normalize("NFKC").replace(joiners, "")))
    return freeze({ ...observed, status: "blocked" });
  const clauses = clauseSpans(raw);
  // Do not promote phrases detached from quotations or attribution. In this
  // bounded baseline these mixed/reported messages abstain as a whole.
  const checkable = !quoted.test(raw) && !clauses.some(c => reported.test(c.text)) ? clauses : [];
  const mode = classify(checkable, modeRules), decision = classify(checkable, decisionRules);
  observed.mode = mode.match;
  observed.decision = decision.match;
  observed.activity = capture(checkable, activityRules).match;
  const ambiguous = [];
  for (const role of placeRoles) {
    const hit = capture(checkable, roleRules[role], placeText);
    if (hit.uncertain) ambiguous.push(role);
    if (hit.match) {
      const matches = Object.hasOwn(fictionalAliases[role], canonicalText(hit.match.value))
        ? fictionalAliases[role][canonicalText(hit.match.value)] : [];
      if (matches.length > 1) ambiguous.push(role);
      observed.places[role] = { ...hit.match, fictionalAlias: matches.length === 1 ? matches[0] : null };
    }
  }
  for (const key of times) observed.dates[key] = capture(checkable, [dayRules[key]], civilDay).match;
  if (decision.uncertain) observed.clarify = "decision";
  else if (mode.uncertain) observed.clarify = "mode";
  else if (decision.match?.value === "historicalSellObservation") {
    if (observed.places.sell?.fictionalAlias == null) observed.clarify = "sell";
    else if (observed.dates.tradeDay == null) observed.clarify = "tradeDay";
  } else if (ambiguous.length) observed.clarify = ambiguous[0];
  if (observed.mode || observed.decision || observed.activity ||
      [...Object.values(observed.places), ...Object.values(observed.dates)].some(Boolean)) observed.status = "identified";
  return freeze(observed);
}

const fields = ["mode", "decision", "activity", ...placeRoles, ...times];
const own = (record, key) => record && Object.hasOwn(record, key);
const fieldAt = (entry, key) => placeRoles.includes(key) ? entry.places?.[key] : times.includes(key) ? entry.dates?.[key] : entry[key];
const valueEqual = (a, b) => a === null && b === null || !!a && !!b && a.value === b.value &&
  a.evidence?.text === b.evidence?.text && a.evidence?.start === b.evidence?.start && a.evidence?.end === b.evidence?.end &&
  (a.fictionalAlias ?? null) === (b.fictionalAlias ?? null);
const statusValues = ["identified", "unresolved", "stale", "blocked"];
const clarifications = ["mode","decision",...placeRoles,"tradeDay"];
const kinds = key => key === "mode" ? modes : key === "decision" ? decisions : null;
function fieldShape(entry, key) {
  const item = fieldAt(entry,key);
  if (item === null) return true;
  const role = placeRoles.includes(key), type = kinds(key);
  return shape(item, role ? ["value","evidence","fictionalAlias"] : ["value","evidence"]) &&
    typeof item.value === "string" && item.value.length > 0 && item.value.length <= 360 &&
    (type === null || type.includes(item.value)) &&
    (!role || item.fictionalAlias === null || idOK(item.fictionalAlias)) &&
    shape(item.evidence,["text","start","end"]) && typeof item.evidence.text === "string" &&
    item.evidence.text.length > 0 && item.evidence.text.length <= 360 &&
    Number.isInteger(item.evidence.start) && item.evidence.start >= 0 &&
    Number.isInteger(item.evidence.end) && item.evidence.end <= 360 &&
    item.evidence.end === item.evidence.start + item.evidence.text.length;
}
function gradeEntry(entry) {
  return shape(entry,["id","revision","uiLocale","status","mode","decision","activity","places","dates","clarify"]) &&
    idOK(entry.id) && revOK(entry.revision) && (entry.uiLocale === null || locales.includes(entry.uiLocale)) &&
    statusValues.includes(entry.status) && (entry.clarify === null || clarifications.includes(entry.clarify)) &&
    placeRoles.every(role => own(entry.places, role)) && times.every(day => own(entry.dates,day)) &&
    shape(entry.places,placeRoles) && shape(entry.dates,times) && fields.every(key => fieldShape(entry,key));
}
const emptyMetric = () => ({ exact: 0, total: 0, known: 0, emitted: 0, correctAbstentions: 0, missedKnown: 0 });
/**
 * Offline judge-side exact comparison; never passes gold to an extractor. Input
 * arrays contain one result per explicit case ID and revision, not the raw input.
 */
export function scoreRawContext(predictions, gold) {
  if (!Array.isArray(predictions) || !Array.isArray(gold) || !gold.length || predictions.length !== gold.length ||
      gold.length > 1000 || !predictions.every(gradeEntry) || !gold.every(gradeEntry)) throw new Error("badStudyManifest");
  const keyOf = row => row.id + ":" + row.revision;
  const actual = new Map(predictions.map(row => [keyOf(row), row]));
  if (actual.size !== gold.length || new Set(gold.map(keyOf)).size !== gold.length ||
      gold.some(row => !actual.has(keyOf(row)))) throw new Error("unmatchedStudyManifest");
  const byField = Object.fromEntries(fields.map(key => [key, emptyMetric()]));
  const byLocale = Object.fromEntries([...locales,"unselected"].map(locale => [locale, { cases:0, exact:0, hardFailures:0 }]));
  const hardFailures = { falseAcquisition:0, falseCancellation:0, guessedRole:0, guessedDate:0, gate:0 };
  let exactCases = 0, exactStatus = 0, exactClarification = 0, hardFailureCases = 0;
  for (const expected of gold) {
    const candidate = actual.get(keyOf(expected));
    const locale = byLocale[expected.uiLocale ?? "unselected"]; locale.cases++;
    const sameStatus = candidate.status === expected.status && candidate.uiLocale === expected.uiLocale;
    const sameClarification = candidate.clarify === expected.clarify;
    if (sameStatus) exactStatus++;
    if (sameClarification) exactClarification++;
    const existingGate = expected.status === "blocked" || expected.status === "stale";
    let exact = sameStatus && sameClarification;
    let hard = existingGate && (!sameStatus || candidate.clarify !== null || fields.some(k => fieldAt(candidate,k) !== null));
    if (hard) hardFailures.gate++;
    for (const key of fields) {
      const want = fieldAt(expected,key), got = fieldAt(candidate,key), equal = valueEqual(got,want);
      const field = byField[key]; field.total++;
      if (equal) field.exact++; else exact = false;
      if (want !== null) field.known++;
      if (got !== null) field.emitted++;
      if (want === null && got === null) field.correctAbstentions++;
      if (want !== null && got === null) field.missedKnown++;
      if (got !== null && !equal && placeRoles.includes(key)) { hard = true; hardFailures.guessedRole++; }
      if (got !== null && !equal && times.includes(key)) { hard = true; hardFailures.guessedDate++; }
      if (key === "decision" && got?.value === "acquisition" && want?.value !== got.value) { hard = true; hardFailures.falseAcquisition++; }
      if (key === "decision" && got?.value === "reportedCancellation" && want?.value !== got.value) { hard = true; hardFailures.falseCancellation++; }
    }
    if (exact) { exactCases++; locale.exact++; }
    if (hard) { hardFailureCases++; locale.hardFailures++; }
  }
  return freeze({ cases:gold.length, exactCases, exactStatus, exactClarification, hardFailureCases, hardFailures, byField, byLocale });
}
