// Active main-app factory promoted from the historical Wave15 offline preview. Only maintain intent rules here.
export function createVernacularClues() {
  "use strict";

  const none = Object.freeze({ firstCustomer: false, rateEvidence: false, suppressFunding: false,
    operatingPlan: false, setupPlan: false, locationEvidence: false });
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
  // BEGIN active Telugu market-offer cue
  // A local market, a separate present-time token, and a direct per-item
  // offer have to be in the same clause. The text remains unverified.
  const teOfferMarket = /^(?:మా|మన|ఈ|ఇక్కడి) (?:సంతలో|మార్కెట్\u200c?లో|మండీలో) /u;
  const teOfferNow = /(?:^| )(?:ఇప్పుడు|ఇవాళ|ఈ ?రోజు|నేడు|ప్రస్తుతం)(?= |$)/u;
  const teOtherTime = /(?:^| )(?:నిన్న|రేపు|ఎల్లుండి|వచ్చే వారం|గత వారం)(?= |$)/u;
  const teOfferAsk = /^([\p{Script=Telugu}\u200c]+(?: [\p{Script=Telugu}\u200c]+){0,4}) (ఎంత|ఎన్ని రూపాయలు) (ఇస్తున్నారు|చెల్లిస్తున్నారు)$/u;
  // Positive counted/measured trading units only, including a single ear
  // (కంకి). Do not infer a unit from a dative ending on a described person.
  const teOfferUnit = / (?:కిలో|క్వింటాలు|లీటరు|లీటర్|డజను|బస్తా|సంచి|పెట్టె|ప్యాకెట్|కట్ట|కంకి)\u200c?(?:కి|కు)$/u;
  function teMarketOffer(part) {
    if (!teOfferNow.test(part) || teOtherTime.test(part)) return false;
    const rest = part.replace(teOfferNow, "").trim();
    const market = teOfferMarket.exec(rest);
    if (!market) return false;
    const asking = teOfferAsk.exec(rest.slice(market[0].length).trim());
    // A monetary phrase alone can describe wages or a payment to people.
    return asking !== null && teOfferUnit.test(asking[1]);
  }
  // END active Telugu market-offer cue
  const rate = (part) => ((enLocal.test(part) || enCurrent.test(part)) && enAsksGoingRate.test(part))
    || (enLocal.test(part) && enCurrent.test(part) && enAsksCost.test(part))
    || (hiScope.test(part) && hiAcquiring.test(part))
    || (teScope.test(part) && teAcquiring.test(part))
    || teMarketOffer(part);

  // A request-to-handover sequence and an estimate of what it takes to
  // start are separate planning routes. Neither asks for observed facts.
  const workflow = [
    /\b(?:how\s+(?:do|can|should|would)\s+(?:i|we)\s+(?:handle|plan|manage|organi[sz]e|work through)|what\s+steps\s+(?:do|can|should)\s+(?:i|we)\s+(?:take|follow|use)|what\s+are\s+the\s+steps)\b(?<object>[^.!?;,]{0,70})\bfrom\s+(?:booking|(?:taking|getting|receiving)\s+(?:an?|the)\s+(?:request|order)|(?:the\s+)?(?:first\s+)?(?:request|order))\s+(?:to|through)\s+(?:handover|handing\s+(?:it|the order)\s+over|(?:the\s+)?delivery)\b/iu,
    /(?:काम\s+(?:माँगने|मांगने)|माँग\s+आने|ऑर्डर\s+(?:मिलने|आने|लेने))\s+से\s+(?<object>[^.!?;,]{0,35}?)(?<handover>देने|सौंपने|पहुँचाने|पहुंचाने|काम\s+पूरा\s+करने)\s+तक\s+(?:कौन-कौन\s+से\s+कदम|कौन\s+से\s+कदम|क्या-क्या|क्या\s+कर|कैसे|किस\s+क्रम)/u,
    /(?:పని\s+అడిగిన|ఆర్డర్\s+(?:అడిగిన|వచ్చిన|తీసుకున్న))(?:\s+దగ్గర|ప్పటి)?\s+(?:నుంచి|నుండి)\s+(?<object>[^.!?;,]{0,35}?)(?:ఇచ్చే|అందించే|అప్పగించే)\s+వరకు\s+(?:ఏం\s+చేయ|ఏమి\s+చేయ|ఎలా\s+చేయ|ఏయే\s+దశ|ఏ\s+దశ)/u,
  ];
  // BEGIN active direct first-order question proof
  // The broad legacy tuple, and even a substring workflow match, can occur
  // inside a quote or a conditional. A practice link needs a whole direct
  // question about one order, with the same existing request/handover clues.
  const singleQuestion = /^([^.!?;,\n\r।？！"'“”‘’«»„()[\]{}:…]+)[?？]$/u;
  const enSingleOrder = /\b(?:first|one) (?:booking|order|request)\b/iu;
  const enOrderObject = /^(?:(?:my |our |the )?(?:first|one) (?:booking|order|request)|(?:the )?(?:steps|process|workflow)(?: for (?:my |our |the )?(?:first|one) (?:booking|order|request))?)?$/iu;
  const hiSingleOrder = /^(?:(?:मेरे|हमारे|अपने|अपना|मैं) )?(?:पहला|पहले|पहली|एक)$/u;
  const hiTransferObject = /^(?:(?:उसे|इसे|उन्हें|सामान|ऑर्डर|काम|नमूना)(?: |$))?(?:(?:ग्राहक|खरीदार) को)?$/u;
  const hiHandover = /^(?:देने|सौंपने|पहुँचाने|पहुंचाने)$/u;
  const hiDirectEnd = /^(?:(?:कौन(?:-कौन)? से कदम|क्या-क्या) (?:उठाऊँ|उठाऊं|उठाएँ|उठाएं|लूँ|लूं|लें|करूँ|करूं|करें)|क्या (?:करूँ|करूं|करें|करना चाहिए)|कैसे (?:करूँ|करूं|करें|करना चाहिए|आगे बढ़ूँ|आगे बढ़ें)|किस क्रम में (?:चलूँ|चलूं|चलें|करूँ|करूं|करें|काम करूँ|काम करें))$/u;
  const teSingleOrder = /^(?:(?:నా|మా|మన) )?(?:మొదటి|తొలి|ఒక|ఒక్క)$/u;
  const teTransferObject = /^(?:(?:అది|దాన్ని|దానిని|ఆర్డర్‌?ని|ఆర్డరును|వస్తువును|నమూనాను)(?: |$))?(?:కస్టమర్‌?(?:కి|కు)|కొనేవారికి|వాళ్లకి|వారికి)?$/u;
  const teDirectEnd = /^(?:(?:ఏం|ఏమి|ఎలా) (?:చేయాలి|చెయ్యాలి|చేయడం మంచిది)|ఏ(?:యే)? దశలు (?:ఉంటాయి|ఉండాలి|పాటించాలి|వేయాలి|తీసుకోవాలి))$/u;

  function directQuestionText(question) {
    if (typeof question !== "string" || question.length > 600 || invalidControls.test(question)) return null;
    const direct = singleQuestion.exec(question.trim().normalize("NFC"));
    if (!direct) return null;
    const text = direct[1].trim().replace(/\s+/gu, " ");
    return ignoredLead.test(text) || quotes.test(text) ? null : text;
  }

  function provesTeluguOrder(text) {
    const te = workflow[2].exec(text);
    const teEnd = text.lastIndexOf(" వరకు ");
    return !!te && teEnd >= 0 && teSingleOrder.test(text.slice(0, te.index).trim()) &&
      teTransferObject.test(te.groups.object.trim()) && teDirectEnd.test(text.slice(teEnd + " వరకు ".length));
  }

  const teEndpointAlias = / (?:వరకూ|దాకా)(?= )/gu;
  function provesTeluguEndpointAlias(text) {
    const [alias, extra] = [...text.matchAll(teEndpointAlias)];
    if (!alias || extra) return false;
    // Normalize a proof-only copy. Never broaden the legacy substring clue or rewrite founder text.
    return provesTeluguOrder(text.slice(0, alias.index) + " వరకు" + text.slice(alias.index + alias[0].length));
  }

  function hasTeluguEndpointAliasQuestion(question) {
    // A plain sequence of separately asked questions can contribute a real co-intent.
    // Don't reconstruct an affirmative question from an embedded quote, a fragment, or lost punctuation.
    const trimmed = question.trim();
    if (quotes.test(trimmed) || /(?<!\p{L})['’]|['’](?!\p{L})/u.test(trimmed)) return false;
    const parts = trimmed.match(/[^?？]+[?？]/gu);
    return !!parts && parts.join("") === trimmed &&
      parts.some(part => provesTeluguEndpointAlias(directQuestionText(part) ?? ""));
  }

  function isDirectFirstOrderQuestion(question) {
    const text = directQuestionText(question);
    if (!text) return false;

    // Constrain the previously open-ended slots to an order object or a
    // plain recipient. Don't try to list every way to negate a request.
    const en = workflow[0].exec(text);
    if (en?.[0] === text && enSingleOrder.test(text) && enOrderObject.test(en.groups.object.trim())) return true;

    const hi = workflow[1].exec(text);
    const hiEnd = text.lastIndexOf(" तक ");
    if (hi && hiEnd >= 0 && hiSingleOrder.test(text.slice(0, hi.index).trim()) &&
        hiHandover.test(hi.groups.handover) && hiTransferObject.test(hi.groups.object.trim()) &&
        hiDirectEnd.test(text.slice(hiEnd + " तक ".length))) return true;

    return provesTeluguOrder(text) || provesTeluguEndpointAlias(text);
  }
  // END active direct first-order question proof
  const setup = [
    /\b(?:how much\s+money\s+(?:will|would|do|should)\s+(?:i|we)\s+(?:need|set aside)|how much\s+(?:will|would|does)\s+it\s+cost(?:\s+(?:me|us))?)\s+to\s+(?:(?:start|begin|launch|open)\s+(?:this|it|(?:my|our|a|the)\s+[\p{L}\p{M}][\p{L}\p{M}\s-]{0,28})|get\s+(?:this|it|things|(?:my|our|the)\s+(?:shop|workshop|business))\s+(?:going|started))\b/iu,
    /(?:शुरू\s+करने|खोलने)\s+(?:में|के\s+लिए)\s+(?:कितने\s+(?:पैसे|रुपये)|कितना\s+(?:पैसा|खर्च))\s+(?:लगेंगे|लगेगा|लगता|लगे|आएगा|चाहिए)/u,
    /(?:మొదలు\s*పెట్టడానికి|మొదలు\s*పెట్టాలంటే|ప్రారంభించడానికి|ప్రారంభించాలంటే|తెరవడానికి|తెరవాలంటే)\s+(?:ఎంత\s+(?:డబ్బు|ఖర్చు)|ఎన్ని\s+రూపాయలు)\s+(?:పడుతుంద|కావాల|అవసర|అవుతుంద)/u,
  ];

  const setupPaperwork = /\b(?:start|open|launch)\s+(?:(?:this|that|the|an?|my|our)\s+)?(?:application|form|account|permit|registration)\b|(?:आवेदन|पंजीकरण|फ़ॉर्म|फॉर्म|खाता)\s+(?:शुरू|खोलने)|(?:దరఖాస్తు|ఖాతా|రిజిస్ట్రేషన్)\s+(?:మొదలు\s*పెట్ట|తెరవ|ప్రారంభించ)/iu;

  // Keep this narrower than a generic "where" or "office": official
  // filing / application forms or an expressly official local office.
  // Existing office clues are still handled by the caller's legacy rows.
  const office = [
    /\b(?:which\s+office\s+(?:should|do|can)\s+(?:i|we)\s+(?:take|bring|send)\s+(?:the|this|my|our)\s+(?:form|application)\s+to|where\s+(?:should|do|can)\s+(?:i|we)\s+(?:file|submit)\s+(?:the|this|my|our)\s+(?:(?:local council|municipal|government)\s+(?:form|application)|(?:form|application)\s+for\s+(?:this|my|our)\s+business)|where\s+(?:is|can\s+(?:i|we)\s+find)\s+(?:the\s+)?(?:nearest\s+|local\s+)?(?:municipal|government|local council)\s+office)\b/iu,
    /(?:(?:इस\s+काम\s+(?:का|के\s+लिए)|नगरपालिका\s+का|पंचायत\s+का|सरकारी)\s+(?:फ़ॉर्म|फॉर्म|आवेदन)\s+(?:कहाँ|कहां|किस\s+(?:दफ़्तर|दफ्तर|कार्यालय)\s+में)\s+जमा|(?:नगरपालिका|पंचायत|सरकारी)\s+(?:का\s+)?(?:दफ़्तर|दफ्तर|कार्यालय)\s+(?:कहाँ|कहां))/u,
    /(?:(?:ఈ\s+పని\s+కోసం|ఈ\s+వ్యాపారం\s+కోసం|(?:మున్సిపాలిటీ|పంచాయతీ|ప్రభుత్వ)\s+(?:కోసం\s+)?)\s*దరఖాస్తు\s+(?:ఎక్కడ|ఏ\s+(?:కార్యాలయంలో|ఆఫీసులో))\s+(?:ఇవ్వ|పెట్ట|సమర్పించ)|(?:మున్సిపల్|మున్సిపాలిటీ|పంచాయతీ|ప్రభుత్వ)\s+(?:కార్యాలయం|ఆఫీసు)\s+ఎక్కడ)/u,
  ];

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
    const operatingPlan = ordinary.some((part) => workflow.some((pattern) => pattern.test(part.text)))
      || hasTeluguEndpointAliasQuestion(question);
    const setupPlan = ordinary.some((part) => !setupPaperwork.test(part.text)
      && setup.some((pattern) => pattern.test(part.text)));
    const locationEvidence = ordinary.some((part) => office.some((pattern) => pattern.test(part.text)));
    let suppressFunding = false;
    if (typeof legacyFundingMatches === "function" && !quotes.test(question) && !unresolved.test(question)) {
      const residual = clauses.filter((part) => part.asks || !loanOptOut.some((pattern) => pattern.test(part.text)));
      if (residual.length < clauses.length && residual.every((part) =>
        !ignoredLead.test(part.text) && !joinedIntent.test(part.text)
        && ((buyerLead.test(part.text) && hasCustomer(part.text))
          || ((rateLead.test(part.text) || teMarketOffer(part.text)) && rate(part.text))))) {
        try {
          suppressFunding = legacyFundingMatches(question) === true
            && legacyFundingMatches(residual.map((part) => part.raw).join(" ")) === false;
        } catch { /* An unavailable legacy test must not hide any intent. */ }
      }
    }
    return firstCustomer || rateEvidence || suppressFunding || operatingPlan || setupPlan || locationEvidence
      ? Object.freeze({ firstCustomer, rateEvidence, suppressFunding, operatingPlan, setupPlan, locationEvidence }) : none;
  }

  return Object.freeze({ inspect, isDirectFirstOrderQuestion });
}

export const founderVernacularClues = createVernacularClues();
