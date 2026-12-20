/* Narrow, optional offline clues for the te/hi/en intake.
 * Run only after intake's existing privacy, format and safety checks. These
 * flags do not resolve locality, answer questions or verify facts. The caller
 * keeps the original input and existing intents unchanged except for an
 * explicitly negated loan mention, if proven with its legacy funding test.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessVernacularClues = api;
})(globalThis, function createVernacularClues() {
  "use strict";

  const none = Object.freeze({ firstCustomer: false, rateEvidence: false, suppressFunding: false });
  const invalidControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u;
  const ignoredLead = /^(?:if\b|what if\b|suppose\b|imagine\b|hypothetically\b|pretend\b|(?:please\s+)?(?:don't|do not)\b|i(?:'m| am) not asking\b|अगर(?:\s|$)|मान लीजिए|कल्पना कीजिए|मत बताइए|ఒకవేళ|ఊహించండి|చెప్పొద్దు)/iu;

  const customer = [
    /\b(?:where\s+(?:do|can|should)\s+(?:i|we)\s+(?:find|look for|meet)\s+(?:people\s+(?:who|that)\s+(?:would|might|could|will)\s+pay|(?:my\s+)?(?:first|potential)\s+(?:buyers?|paying customers?))|how\s+(?:do|can|should)\s+(?:i|we)\s+(?:make|get|land|find)\s+(?:(?:my|our|a|the)\s+)?first\s+(?:sale|buyer|(?:paying\s+)?customer|paid\s+(?:order|job)))\b/iu,
    /(?:पहली\s+बिक्री\s+(?:कैसे|कहाँ|कहां)\s+(?:करूँ|करूं|करें|करूँगा|होगी|होगा)|पहले\s+खरीदार\s+(?:कहाँ|कहां|कैसे)\s+(?:मिलेंगे|मिलें|मिलते|ढूँढ|ढूंढ|खोज)|पहला\s+(?:ग्राहक|खरीदार)\s+(?:कहाँ|कहां|कैसे)\s+(?:मिल|ढूँढ|ढूंढ|खोज|पाऊँ|पाऊं))/u,
    /(?:(?:మొదటి|తొలి)\s+అమ్మకం\s+(?:ఎలా|ఎక్కడ)\s+(?:చేయ|మొదలుపెట్ట|జరుగు)|మొదట\s+కొనే\s*వాళ్లు\s+(?:ఎక్కడ|ఎలా)\s+(?:దొరుకు|కనిపిస్త)|(?:మొదటి|తొలి)\s+(?:కస్టమర్(?:‌?ను)?|కొనేవాళ్లను|కొనేవారిని)\s+(?:ఎలా|ఎక్కడ)\s+(?:వెతక|కనుక్కో|దొరుకు))/u,
  ];

  const enLocal = /\b(?:around here|round here|here|near me|nearby|locally|in (?:my|our|this) (?:area|market|town|neighbou?rhood)|(?:at|in) (?:the|our|my|this) local market)\b/iu;
  const enCurrent = /\b(?:today|right now|currently|at the moment)\b/iu;
  const enAsksGoingRate = /\b(?:(?:(?:how much|what)\s+(?:is|are|do|does)|what's)\s+[^.!?;,]{1,90}?\s+(?:(?:going|selling|go|sell)\s+for|costing)|what(?:'s| is)\s+the\s+going\s+(?:rate|price))\b/iu;
  const enAsksCost = /\bhow much\s+(?:do|does)\s+[^.!?;,]{1,70}?\s+cost\b/iu;
  const hiScope = /(?:आज|अभी|इस समय|यहाँ|यहां|आसपास|इलाके में|बाज़?ार में)/u;
  const hiAcquiring = /(?:कितने\s+(?:के|रुपये में)|किस\s+भाव(?:\s+पर)?)\s+(?:मिल\s+रह[ेाी]|मिलत[ेाी])|(?:भाव|दाम|कीमत)\s+(?:क्या|कितन[ाेी])\s+चल\s+रह[ाेी]/u;
  const teScope = /(?:ఈ\s*రోజు|ఇవాళ|నేడు|ఇప్పుడు|ప్రస్తుతం|ఇక్కడ|దగ్గర్లో|మా\s+ప్రాంతంలో|మార్కెట్లో)/u;
  const teAcquiring = /(?:ఎంత(?:కు|కి)|ఎన్ని\s+రూపాయల(?:కు|కి)|ఏ\s+ధరకు)\s+(?:దొరుకుతున్న|అమ్ముతున్న|లభిస్తున్న)|(?:ధర|రేటు)\s+ఎంత\s+ఉంది/u;
  const rate = (part) => ((enLocal.test(part) || enCurrent.test(part)) && enAsksGoingRate.test(part))
    || (enLocal.test(part) && enCurrent.test(part) && enAsksCost.test(part))
    || (hiScope.test(part) && hiAcquiring.test(part))
    || (teScope.test(part) && teAcquiring.test(part));

  // Match a whole direct opt-out, not a negation word beside a financing
  // noun, and never suppress for a question-form opt-out or quotation.
  const loanOptOut = [
    /^(?:(?:i|we)\s+(?:don'?t|do not)\s+(?:(?:want|need)\s+(?:(?:a|any)\s+)?loans?|(?:want|need|plan)\s+to\s+borrow(?: money)?)|no\s+(?:loans?|borrowing)|without\s+(?:a\s+loan|borrowing))$/iu,
    /^(?:(?:मुझे|हमें|मैं)\s+)?(?:लोन|कर्ज़?|ऋण)\s+(?:नहीं\s+चाहिए|नहीं\s+लेना(?:\s+है)?|की\s+ज़रूरत\s+नहीं(?:\s+है)?)$/u,
    /^(?:నాకు\s+|మాకు\s+)?(?:అప్పు|లోన్|రుణం)\s+(?:వద్దు|అక్కర్లేదు|అవసరం\s+లేదు|తీసుకోవాలనుకోవడం\s+లేదు)$/u,
  ];
  // Do not infer what "one", a change of mind or an unknown connected
  // request means. A residual clause must be knowably about a first buyer
  // or a direct rate question. Other mixed contexts keep legacy funding.
  const buyerLead = /^(?:(?:and|then|so)\s+)?(?:how|where)\b|^(?:पहली बिक्री|पहले खरीदार|पहला (?:ग्राहक|खरीदार)|(?:మొదటి|తొలి)\s+(?:అమ్మకం|కస్టమర్|కొనేవాళ్లను|కొనేవారిని)|మొదట\s+కొనే)/iu;
  const rateLead = /^(?:(?:and|then|so)\s+)?(?:how much|what)\b|^(?:आज|अभी|यहाँ|यहां|इस समय|ఈ\s*రోజు|ఇవాళ|ఇప్పుడు|ఇక్కడ)/iu;
  const unresolved = /\b(?:but|however|unless|instead|although|otherwise|which ones?|what about|what if|on second thought|(?:get|take|need|want|use|apply for)\s+(?:one|another|it|that)|qualify)\b|(?:लेकिन|मगर|फिर भी|वरना|कौन\s*सा|अगर|(?:वह|वो|एक)\s+(?:ले\s*सक|मिल\s*सक)|కానీ|అయితే|లేకపోతే|మరి\s+ఏది|(?:అది|ఒకటి)\s+(?:తీసుకోవచ్చా|దొరుకుతుందా))/iu;
  const joinedIntent = /\s+(?:and|or|और|या|మరియు|లేదా)\s+/iu;
  const quotes = /["“”‘«»„]/u;
  const hasCustomer = (part) => customer.some((pattern) => pattern.test(part));

  function inspect(question, legacyFundingMatches) {
    if (typeof question !== "string" || question.length > 600 || invalidControls.test(question)) return none;
    const clauses = [...question.matchAll(/([^.!?;,\n।？！]+)([.!?;,\n।？！]*)/gu)]
      .map((part) => ({
        raw: part[1],
        text: part[1].normalize("NFC").replace(/\u2019/gu, "'").trim().replace(/\s+/gu, " "),
        asks: /[?？]/u.test(part[2]),
      })).filter((part) => part.text !== "");
    const ordinary = clauses.filter((part) => !quotes.test(part.raw) && !ignoredLead.test(part.text));
    const firstCustomer = ordinary.some((part) => hasCustomer(part.text));
    const rateEvidence = ordinary.some((part) => rate(part.text));
    let suppressFunding = false;
    if (typeof legacyFundingMatches === "function" && !quotes.test(question) && !unresolved.test(question)) {
      const residual = clauses.filter((part) => part.asks || !loanOptOut.some((pattern) => pattern.test(part.text)));
      if (residual.length < clauses.length && residual.every((part) =>
        !ignoredLead.test(part.text) && !joinedIntent.test(part.text)
        && ((buyerLead.test(part.text) && hasCustomer(part.text))
          || (rateLead.test(part.text) && rate(part.text))))) {
        try {
          suppressFunding = legacyFundingMatches(question) === true
            && legacyFundingMatches(residual.map((part) => part.raw).join(" ")) === false;
        } catch { /* An unavailable legacy test must not hide any intent. */ }
      }
    }
    return firstCustomer || rateEvidence || suppressFunding
      ? Object.freeze({ firstCustomer, rateEvidence, suppressFunding }) : none;
  }

  return Object.freeze({ inspect });
});
