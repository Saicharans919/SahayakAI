// Synthetic raw-context study v2. No app, evidence retrieval, provider or actions.
export const roles = Object.freeze(["work","source","sell","deliver"]);
const dateKeys = ["caseDay","tradeDay","publicationDay"];
const fieldKeys = ["mode","decision","activity",...roles,...dateKeys];
const localeKeys = ["en","te","hi"];
const decisionValues = ["evaluateIdea","findIdea","acquisition","reportedCancellation","historicalSellObservation"];
const statuses = ["identified","unresolved","blocked","stale"];
const validId = x => typeof x === "string" && /^fx-[a-z0-9][a-z0-9-]{0,38}$/u.test(x);
const validRev = x => Number.isSafeInteger(x) && x > 0;
const record = (x,keys) => x !== null && typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype &&
  Reflect.ownKeys(x).length === keys.length && keys.every(k => Object.hasOwn(Object.getOwnPropertyDescriptor(x,k) ?? {}, "value"));
const legalLocale = x => x === null || localeKeys.includes(x);
const freeze = x => { if (x && typeof x === "object") { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
const empty = keys => Object.fromEntries(keys.map(k=>[k,null]));
const fresh = (status,id=null,revision=null,uiLocale=null) =>
  ({ id,revision,uiLocale,status,mode:null,decision:null,activity:null,places:empty(roles),dates:empty(dateKeys),clarify:null });
const privateText = /https?:\/\/|www\.|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[a-z]{2,}|(?:^|[;:|,.।\s])(?:phone|mobile|e-?mail|aadhaar|pan|otp|address|customer name|identity|చిరునామా|ఫోన్ నంబర్|కస్టమర్ పేరు|पता|फ़ोन नंबर|फोन नंबर|ग्राहक का नाम)\s*[:=]|\p{Nd}(?:[ -]?\p{Nd}){9,}/iu;
const badFormat = /[\p{Cc}<>]|(?![\u200c\u200d])\p{Cf}/u;
const cueKey = s => s.normalize("NFC").toLowerCase().replaceAll("’","'").replace(/[\u200c\u200d]/gu,"");
const nameKey = s => s.normalize("NFC").toLowerCase();
const aliases = freeze({
  work:[["Fable Work Hall","fx-work-a"]], source:[["Fable Supply Nook","fx-source-a"]],
  sell:[["Mosaic Trial Yard","fx-sell-a"],["Twin Practice Yard","fx-sell-b"],["Twin Practice Yard","fx-sell-c"]],
  deliver:[["Paper Demo Stop","fx-deliver-a"]],
});
const allAliases = [...new Set(Object.values(aliases).flat().map(entry=>entry[0]))];

// A separate literal-offset check shared by all projections. Never discover a
// span by searching normalized/transliterated prose in the original text.
export function validateSourceSpan(raw, evidence) {
  return typeof raw === "string" && record(evidence,["text","start","end"]) &&
    typeof evidence.text === "string" && evidence.text.length > 0 &&
    Number.isSafeInteger(evidence.start) && Number.isSafeInteger(evidence.end) &&
    evidence.start >= 0 && evidence.end <= raw.length && evidence.end > evidence.start &&
    raw.slice(evidence.start,evidence.end) === evidence.text;
}
const evidenceOf = (raw,start,end) => ({text:raw.slice(start,end),start,end});
const stated = (raw,value,start,end) => {
  const evidence = evidenceOf(raw,start,end);
  return validateSourceSpan(raw,evidence) ? { value,evidence } : null;
};
const wordTokens = (raw,start,end) => [...raw.slice(start,end).matchAll(/[\p{L}\p{M}\p{N}\u200c\u200d]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu)]
  .map(m=>({ key:cueKey(m[0]),start:start+m.index,end:start+m.index+m[0].length }));
const no = /\b(?:no|not|never|don't|doesn't|didn't|won't|nahi|nahin|mat|kaadu|kadhu|ledu|vaddu)\b|(?:^| )(?:కాదు|లేదు|వద్దు|नहीं|नही|मत)(?: |$)/u;
const hypothetical = /^(?:if|suppose|imagine|what if|agar|okavela|अगर|यदि|ఒకవేళ)(?: |$)|\b(?:might|may|would|could) cancel\b/u;
const reportCue = /^(?:someone|they|he|she|one person|my friend|our friend|vallu|vaallu|okaru|unhone|kisi ne|వాళ్లు|ఒకరు|అతను|ఆమె|किसी ने|उन्होंने|उसने)(?: |$)|(?:^| )(?:ani (?:annaru|adigaru)|అని (?:అన్నారు|అడిగారు|అడిగాడు|అడిగింది)|कहा|पूछा|ne kaha|ne poocha)(?: |$)|\b(?:told me|someone asked|customer said|customer asked)\b/u;
const actors = new Set(["i","we","nenu","memu","manam","main","mai","hum","నేను","మేము","మనం","मैं","हम"]);
const connectors = new Set(["and","but","then","aur","lekin","kani","kaani","కానీ","తర్వాత","और","लेकिन","फिर"]);
const followVerb = /^(?:work|make|prepare|operate|buy|source|get|sell|deliver|drop|काम|बेचता|अम्मుతాను)$/u;

function clauses(raw) {
  const preliminary=[];
  let begin=0, quote=null, quoteStart=-1;
  const quotation=[];
  const add = end => {
    const text=raw.slice(begin,end).trim();
    if (text) {
      const start=begin+raw.slice(begin,end).indexOf(text);
      preliminary.push({ start, end:start+text.length });
    }
  };
  const paired = { "\"":"\"", "“":"”", "‘":"’", "'":"'" };
  for(let i=0;i<raw.length;i++) {
    const ch=raw[i];
    if(quote!==null) { if(ch===quote) { quotation.push([quoteStart,i+1]); quote=null; } continue; }
    if(Object.hasOwn(paired,ch) && (!(ch==="'"||ch==="‘") || i===0 || /[\s:;,]/u.test(raw[i-1]))) {
      quote=paired[ch]; quoteStart=i; continue;
    }
    if (ch==="." && /\d/u.test(raw[i-1]??"") && /\d/u.test(raw[i+1]??"")) continue;
    if(/[.?!।;]/u.test(ch) || ch==="," && /^\s*(?:i\b|we\b|nenu\b|main\b|hum\b|నేను\s|मैं\s|हम\s)/iu.test(raw.slice(i+1))) {
      add(i); begin=i+1;
    }
  }
  if(quote!==null) quotation.push([quoteStart,raw.length]);
  add(raw.length);
  const intersects=(start,end)=>quotation.some(([a,b])=>start<b&&end>a);
  return preliminary.flatMap(part=>{
    const tokens=wordTokens(raw,part.start,part.end).filter(t=>!intersects(t.start,t.end));
    const independent=[];
    let childStart=part.start, inherited=false;
    for(let i=1;i+1<tokens.length;i++) {
      const connector=tokens[i], after=tokens[i+1];
      if(!connectors.has(connector.key) || connector.start<=childStart) continue;
      const explicit=actors.has(after.key);
      if(!explicit&&!followVerb.test(after.key)) continue;
      const prior=wordTokens(raw,childStart,connector.start).map(t=>t.key).join(" ");
      if(!explicit && (intersects(childStart,connector.start) || !actors.has(prior.split(" ")[0]) || no.test(prior) || hypothetical.test(prior) || reportCue.test(prior))) continue;
      independent.push({start:childStart,end:connector.start,quoted:intersects(childStart,connector.start),inherited});
      childStart=after.start; inherited=!explicit;
    }
    independent.push({...part,start:childStart,quoted:intersects(childStart,part.end),inherited});
    return independent;
  });
}
const enSearch = /(?:^| )(?:how|where) (?:can|do|should|could|will) (?:i|we) (?:find|get|approach|look for|reach)(?: |$)/u;
const enFirst = /(?:^| )(?:my|our|a|the)? ?(?:very )?first (?:customer|buyer)(?: |$)/u;
const nativeFirst = /(?:మొదటి|తొలి) (?:కస్టమర్|కొనుగోలుదారు)|(?:पहला|पहले) (?:ग्राहक|खरीदार)|(?:first (?:customer|buyer)|(?:modati|tholi) (?:customer|buyer)|pehla grahak)/u;
const nativeSearch = /(?:ఎలా|ఎక్కడ) (?:దొరుకు[\p{L}\p{M}]*|వెతక[\p{L}\p{M}]*)|(?:कैसे|कहाँ) (?:मिल[\p{L}\p{M}]*|ढ[ूँूं]+ढ[\p{L}\p{M}]*)|(?:ela|ekkada) (?:doruk(?:u)?t(?:aa|a)ru|vetakaali|vetakali)|kaise (?:milega|milenge)|kahan (?:milega|dhoondhu)/u;
const concern = /\b(?:refund|invoice|deposit|money back|existing order|order status)\b|(?:रिफंड|चालान|रద్దు|వాపసు)/u;
const existingOrder = /(?:first (?:customer|buyer)|my (?:first )?order|our (?:first )?order|మొదటి కస్టమర్|నా ఆర్డర్|पहले ग्राहक|मेरा ऑर्डर|naa order|mera order)/u;
const ownedReport = /^(?:my |our |naa |maa |mere |mera |నా |మా |मेरे |मेरा |पहले ग्राहक )/u;
const eventCancel = /(?:cancelled|canceled|called off|cancel ches(?:adu|aadu|indi)|cancel kar diya|రద్దు (?:చేశారు|అయింది)|रद्द (?:कर दिया|हो गया))/u;
const discovery = /(?:need (?:a |some )?(?:business|side business) ideas?|no (?:business|side business) idea|haven't (?:picked|chosen) (?:a )?business|(?:don't|do not) know (?:what|which) (?:business|idea)|help (?:me )?(?:choose|find) (?:a )?business|వ్యాపార ఆలోచన లేదు|ఏ వ్యాపారం (?:చేయాలో|మొదలుపెట్టాలో)|कारोबार का कोई विचार नहीं|कौन सा (?:काम|कारोबार) शुरू|business idea (?:ledu|nahi hai)|e business (?:cheyalo|start cheyalo)|kaun sa (?:kaam|business) shuru)/u;
const discoveryAbsence = /(?:no (?:business|side business) idea|haven't (?:picked|chosen) (?:a )?business|(?:don't|do not) know (?:what|which) (?:business|idea)|వ్యాపార ఆలోచన లేదు|कारोबार का कोई विचार नहीं|business idea (?:ledu|nahi hai))/u;
const evalCue = /(?:\b(?:review|evaluate|check whether|is it worth|worth trying|does it make sense|work as a business|viable)\b|పరిశీలించ[\p{L}\p{M}]*|చేయొచ్చా|నడుస్తుందా|ठीक रहेगा|परख[\p{L}\p{M}]*|kaisa rahega|ela undo)/u;
const ideaCue = /(?:\b(?:idea|thinking of|want to start|plan to|start|worth|repairing|selling|making)\b|ఆలోచన|మొదలుపెట్ట|विचार|सोच रहा|शुरू|idea|start chey)/u;
const historical = /(?:\b(?:what was|how much was|historical|last season|previous|yesterday)\b|అప్పుడు|ఆ రోజు|उस दिन|pichle|appudu)/u;
const soldPrice = /(?:\b(?:selling price|sale price|what did buyers pay|what did .{0,45} sell for)\b|అమ్మకం ధర|అమ్మిన ధర|बिक्री का भाव|बिक्री की कीमत|selling rate|amma rate|bechne ka bhav)/u;

const enRole = {
  work:/^(?:i |we )?(?:already |usually |currently )?(?:work|operate|make|prepare|assemble|repair)\b.{0,60}?\b(?:at|in|from)\s+(.+)$/diu,
  source:/^(?:i |we )?(?:usually |currently )?(?:source|buy|get|pick up)\b.{0,60}?\bfrom\s+(.+)$/diu,
  sell:/^(?:i |we )?(?:already |usually |currently )?(?:sell|trade in)\b.{0,64}?\b(?:at|in)\s+(.+)$/diu,
  deliver:/^(?:i |we )?(?:usually |currently )?(?:deliver|drop off|bring orders)\b.{0,62}?\b(?:to|at)\s+(.+)$/diu,
};
const indicator = {
  work:/^(?:at|in|from|lo|lō|mein|me|లో|में)$/u, source:/^(?:from|nunchi|nundi|se|నుంచి|నుండి|से)$/u,
  sell:/^(?:at|in|lo|lō|mein|me|లో|में)$/u, deliver:/^(?:to|ki|ku|tak|వరకు|కి|కు|तक)$/u,
};
const verbs = {
  work:/(?:pani chesta(?:nu|anu)|tay(?:a|aa)ru chesta(?:nu|anu)|kaam kart[ai] hoon|పని చేస్తాను|తయారు చేస్తాను|काम करत[ाी] हूँ)/u,
  source:/(?:saruku (?:testa(?:nu|anu)|kontanu)|samaan let[ai] hoon|తెస్తాను|కొంటాను|लेत[ाी] हूँ)/u,
  sell:/(?:ammu(?:tanu|taanu)|becht[ai] hoon|అమ్ముతాను|बेचत[ाी] हूँ)/u,
  deliver:/(?:delivery chesta(?:nu|anu)|delivery kart[ai] hoon|andista(?:nu|anu)|అందిస్తాను|पहुँचात[ाी] हूँ|पहुंचात[ाी] हूँ)/u,
};
const vague = /(?:^|[ ,])(?:there|here|nearby|somewhere|local market|the market|some place|or|maybe|somewhere|either|ikkada|akkada|leda|ya|yahan|wahan|idhar|इधर|वहाँ|यहाँ|या|शायद|అక్కడ|ఇక్కడ|ఎక్కడో|లేదా)(?:$|[ ,])/u;
const hasRoleFrame = {
  work:/\b(?:work|make|prepare|operate)\b|పని|काम|pani|kaam/u,
  source:/\b(?:source|buy|get supplies)\b|సరుకు|सामान|saruku|samaan/u,
  sell:/\b(?:sell|selling)\b|అమ్ము|बेच|ammu|bech/u,
  deliver:/\b(?:deliver|delivery)\b|అందిస్తా|पहुँचा|delivery/u,
};
const ask = /^(?:where|which|can i|do i|should i|how|is it|what|ఎక్కడ|ఏ|कहाँ|क्या|kahan|ekkada|kya|ela)(?: |$)/u;

function anchoredPlace(raw,start,end,role) {
  if(end<=start) return null;
  const whole=raw.slice(start,end);
  const match=/^[\s:]*([\p{L}\p{M}][\p{L}\p{N}\p{M} .'\u2019-]{0,74}?)\s*$/du.exec(whole);
  if(!match || vague.test(cueKey(match[1])) || /\b(?:and|but|today|tomorrow|before|after|when|via|if|until)\b/u.test(cueKey(match[1]))) return null;
  const [a,b]=match.indices[1];
  const value=match[1];
  const entry=stated(raw,value,start+a,start+b);
  const matches=aliases[role].filter(([label])=>nameKey(label)===nameKey(value));
  return entry ? { entry:{...entry,fictionalAlias:matches.length===1?matches[0][1]:null}, collision:matches.length>1 } : null;
}
function nativePlace(raw,part,ts,role) {
  for(let i=0;i<ts.length-1;i++) {
    const tok=ts[i];
    let boundary=null, prefixEnd=i;
    if(indicator[role].test(tok.key)) boundary=tok.start;
    else if (!["source"].includes(role)) {
      // Common attached Telugu postpositions; apply to original code units
      // and only when followed by a role predicate, never a place-only noun.
      const pos=(role==="deliver" ? /(?:కి|కు)$/u : /లో$/u).exec(raw.slice(tok.start,tok.end));
      if(pos&&pos.index>0) { boundary=tok.start+pos.index; prefixEnd=i+1; }
    }
    if(boundary===null || !verbs[role].test(ts.slice(i+1,i+6).map(t=>t.key).join(" "))) continue;
    const preceding=raw.slice(part.start,boundary).trimEnd(), folded=nameKey(preceding);
    const alias=allAliases.find(a=>folded===nameKey(a)||folded.endsWith(" "+nameKey(a)));
    if(alias) return anchoredPlace(raw,part.start+preceding.length-alias.length,part.start+preceding.length,role);
    // Without a reviewed alias, only a bounded direct noun phrase is safe;
    // do not guess where a longer activity-plus-place phrase begins.
    const startIndex=actors.has(ts[0].key)?1:0;
    const labels=ts.slice(startIndex,prefixEnd);
    if(!labels.length || labels.length>2 || !/[^\u0000-\u007f]/u.test(preceding) &&
      !labels.every(t=>/^\p{Lu}/u.test(raw.slice(t.start,t.end)))) return null;
    return anchoredPlace(raw,labels[0].start,boundary,role);
  }
  return null;
}
const dayOK = v => {
  if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(v)) return false;
  const [y,m,d]=v.split("-").map(Number);
  return y>0&&m>=1&&m<=12&&d>=1&&d<=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
};
const civilFrames = {
  caseDay:/\b(?:case day|as of)\b|కేసు తేదీ|मामले की तारीख/u,
  tradeDay:/\b(?:trade date|traded on|sold on|on the trade day)\b|వ్యాపారం జరిగిన తేదీ|व्यापार की तारीख/u,
  publicationDay:/\b(?:publication date|published on|posted on)\b|ప్రచురణ తేదీ|प्रकाशन की तारीख/u,
};
const activityPatterns = [
  /\b(?:my (?:idea|offer) is)\s+(.+)$/diu,
  /\b(?:i|we) (?:want to|plan to|am thinking of)\s+((?:start|open|make|sell|offer|test|run|repair|repairing|selling|making)\b.+)$/diu,
  /\b(?:i|we) (?:already|currently|regularly) (?:sell|make|repair|run)\s+(.+)$/diu,
  /\b(?:check whether|worth trying)\s+(.+?)(?:\s+(?:is|would be|might be) (?:a |an )?(?:good|useful|viable) (?:business|idea))?$/diu,
];
const anyValue = entries => {
  const distinct = new Map(entries.map(x=>[nameKey(x.value),x]));
  return { item:distinct.size===1?distinct.values().next().value:null, ambiguous:distinct.size>1 };
};

export function extractRulesContext(input,current) {
  if(!record(input,["synthetic","id","revision","raw","uiLocale"])||input.synthetic!==true||
    !validId(input.id)||!validRev(input.revision)||!legalLocale(input.uiLocale)) return freeze(fresh("blocked"));
  const out=fresh("unresolved",input.id,input.revision,input.uiLocale);
  if(!record(current,["id","revision"])||current.id!==input.id||current.revision!==input.revision)
    return freeze({...out,status:"stale"});
  const raw=input.raw;
  if(typeof raw!=="string"||raw.length>360||badFormat.test(raw)||privateText.test(raw.normalize("NFKC").replace(/[\u200c\u200d]/gu,"")))
    return freeze({...out,status:"blocked"});
  const choices={mode:[],decision:[],activity:[],...Object.fromEntries([...roles,...dateKeys].map(k=>[k,[]]))};
  const roleUnclear=new Set();
  let hasDirectUnboundPlaceAsk=false;
  for (const part of clauses(raw)) {
    const ts=wordTokens(raw,part.start,part.end);
    if(!ts.length||part.quoted) continue;
    const text=ts.map(t=>t.key).join(" ");
    // Attachment of these qualifiers is clause local. A new explicitly owned
    // clause after a report, negation or quote can still contribute.
    if(reportCue.test(text)||hypothetical.test(text)) continue;
    const isQuestion=ask.test(text);
    if(/^(?:where should (?:i|we) do|which place|ఏ చోట|कौन सी जगह|ekkada chey|kaun si jagah)(?: |$)/u.test(text)) hasDirectUnboundPlaceAsk=true;
    const isNegated=no.test(text);
    const plain=raw.slice(part.start,part.end).trimEnd();
    const whole=value=>stated(raw,value,ts[0].start,part.start+plain.length);
    if(discovery.test(text)&&(!isNegated||discoveryAbsence.test(text))) {
      choices.mode.push(whole("discover")); choices.decision.push(whole("findIdea"));
    }
    if(!isNegated) {
      if(evalCue.test(text)&&ideaCue.test(text)) { choices.mode.push(whole("critique")); choices.decision.push(whole("evaluateIdea")); }
      if((/^(?:i|we) (?:already|currently|regularly|still) (?:sell|make|repair|run|work|operate)(?: |$)/u.test(text) ||
          /(?:^| )(?:ఇప్పటికే|पहले से|already) (?:.{0,70} )?(?:అమ్ముతున్నాను|పని చేస్తున్నాను|बेचता हूँ|ammuthunnanu|ammutunnanu|bechta hoon)(?: |$)/u.test(text)))
        choices.mode.push(whole("operate"));
      if(ownedReport.test(text)&&existingOrder.test(text)&&eventCancel.test(text)&&!isQuestion)
        choices.decision.push(whole("reportedCancellation"));
      if((enFirst.test(text)&&enSearch.test(text)||nativeFirst.test(text)&&nativeSearch.test(text)&&!enSearch.test(text))&&
          !eventCancel.test(text)&&!concern.test(text)) choices.decision.push(whole("acquisition"));
      if(historical.test(text)&&soldPrice.test(text)) choices.decision.push(whole("historicalSellObservation"));
      for(const [index,pattern] of activityPatterns.entries()) {
        if(index===activityPatterns.length-1 && !(evalCue.test(text)&&ideaCue.test(text))) continue;
        const m=pattern.exec(plain);
        if(!m) continue;
        const [a,b]=m.indices[1]; choices.activity.push(stated(raw,m[1],part.start+a,part.start+b)); break;
      }
      for(const role of roles) {
        const m=enRole[role].exec(plain);
        const owned=actors.has(ts[0].key)||part.inherited;
        const isNative=!m&&(!isQuestion)&&(owned||!["i","we"].includes(ts[0].key));
        const demonstrative=owned && !isQuestion && m;
        let found=null;
        if(demonstrative) {
          const [a,b]=m.indices[1]; found=anchoredPlace(raw,part.start+a,part.start+b,role);
          if(!found) roleUnclear.add(role);
        } else if(isNative) found=nativePlace(raw,part,ts,role);
        if(found) { choices[role].push(found.entry); if(found.collision) roleUnclear.add(role); }
        if(isQuestion && hasRoleFrame[role].test(text) && /^(?:where|which|ఎక్కడ|कहाँ|kahan|ekkada)(?: |$)/u.test(text))
          roleUnclear.add(role);
      }
      const labels=Object.keys(civilFrames).filter(k=>civilFrames[k].test(text));
      const dateList=[...plain.matchAll(/\b[0-9]{4}-[0-9]{2}-[0-9]{2}\b/gu)];
      if(labels.length===1&&dateList.length===1&&dayOK(dateList[0][0])) {
        const date=dateList[0]; const start=part.start+date.index;
        choices[labels[0]].push(stated(raw,date[0],start,start+date[0].length));
      }
    }
  }
  const mode=anyValue(choices.mode), decision=anyValue(choices.decision);
  out.mode=mode.item; out.decision=decision.item; out.activity=anyValue(choices.activity).item;
  for(const role of roles) {
    const val=anyValue(choices[role]);
    if(val.ambiguous) roleUnclear.add(role);
    out.places[role]=val.item;
  }
  for(const key of dateKeys) out.dates[key]=anyValue(choices[key]).item;
  const clarify=(field,reason)=>({field,reason});
  if(decision.ambiguous) out.clarify=clarify("decision","multipleStatedDecisions");
  else if(mode.ambiguous) out.clarify=clarify("mode","multipleStatedModes");
  else if(out.decision?.value==="historicalSellObservation" && out.places.sell?.fictionalAlias==null)
    out.clarify=clarify("sell",roleUnclear.has("sell")?"placeAmbiguous":"placeUnspecified");
  else if(out.decision?.value==="historicalSellObservation" && !out.dates.tradeDay)
    out.clarify=clarify("tradeDay","tradeDayUnspecified");
  else {
    const first=roles.find(role=>roleUnclear.has(role));
    if(first) out.clarify=clarify(first,"placeAmbiguous");
    else if(!out.decision&&hasDirectUnboundPlaceAsk&&allAliases.filter(alias=>nameKey(raw).includes(nameKey(alias))).length>1)
      out.clarify=clarify("decision","placeRoleUnspecified");
  }
  if(out.mode||out.decision||out.activity||roles.some(k=>out.places[k])||dateKeys.some(k=>out.dates[k]))
    out.status="identified";
  return freeze(out);
}

const lookup=(row,key)=>roles.includes(key)?row.places[key]:dateKeys.includes(key)?row.dates[key]:row[key];
const equal=(a,b)=>a===null&&b===null||a!==null&&b!==null&&a.value===b.value&&
  a.evidence.start===b.evidence.start&&a.evidence.end===b.evidence.end&&a.evidence.text===b.evidence.text&&
  (a.fictionalAlias??null)===(b.fictionalAlias??null);
function gradable(row) {
  const fields=["id","revision","uiLocale","status","mode","decision","activity","places","dates","clarify"];
  if(!record(row,fields)||!validId(row.id)||!validRev(row.revision)||!legalLocale(row.uiLocale)||!statuses.includes(row.status)||
    !record(row.places,roles)||!record(row.dates,dateKeys)) return false;
  if(row.clarify!==null&&(!record(row.clarify,["field","reason"])||
      !["mode","decision",...roles,"tradeDay"].includes(row.clarify.field)||
      !["multipleStatedDecisions","multipleStatedModes","placeAmbiguous","placeUnspecified","tradeDayUnspecified","placeRoleUnspecified"].includes(row.clarify.reason))) return false;
  return fieldKeys.every(key=>{
    const x=lookup(row,key);
    if(x===null) return true;
    if(!record(x,roles.includes(key)?["value","evidence","fictionalAlias"]:["value","evidence"])||
      typeof x.value!=="string"||!x.value.length||x.value.length>360||!record(x.evidence,["text","start","end"])) return false;
    const e=x.evidence;
    return typeof e.text==="string"&&e.text.length>0&&e.text.length<=360&&Number.isSafeInteger(e.start)&&e.start>=0&&
      Number.isSafeInteger(e.end)&&e.end<=360&&e.end===e.start+e.text.length&&
      (key!=="mode"||["critique","discover","operate"].includes(x.value))&&
      (key!=="decision"||decisionValues.includes(x.value))&&
      (!roles.includes(key)||x.fictionalAlias===null||validId(x.fictionalAlias));
  });
}

// Gold is available only on the judge side. No extractor receives it, and
// aggregates contain no IDs, opaque raw text, spans or candidate wording.
export function scoreContext(predictions,gold) {
  if(!Array.isArray(predictions)||!Array.isArray(gold)||!gold.length||gold.length>1000||predictions.length!==gold.length||
    !predictions.every(gradable)||!gold.every(gradable)) throw new Error("badManifest");
  const id=r=>r.id+":"+r.revision;
  const found=new Map(predictions.map(row=>[id(row),row]));
  if(found.size!==gold.length||new Set(gold.map(id)).size!==gold.length||gold.some(row=>!found.has(id(row))))
    throw new Error("unmatchedManifest");
  const newCounter=()=>({total:0,exact:0,known:0,emitted:0,correctAbstentions:0,missedKnown:0});
  const byField=Object.fromEntries(fieldKeys.map(k=>[k,newCounter()]));
  const byLocale=Object.fromEntries([...localeKeys,"unselected"].map(k=>[k,{cases:0,exact:0,hardFailureCases:0}]));
  const hardFailures={falseAcquisition:0,falseCancellation:0,wrongRole:0,wrongDate:0,gate:0};
  let exact=0,hardFailureCases=0;
  const askCount={expected:0,emitted:0,exact:0};
  for(const want of gold) {
    const got=found.get(id(want)), lang=byLocale[want.uiLocale??"unselected"];
    lang.cases++;
    const askEqual=got.clarify?.field===want.clarify?.field&&got.clarify?.reason===want.clarify?.reason;
    if(want.clarify) askCount.expected++;
    if(got.clarify) { askCount.emitted++; if(askEqual) askCount.exact++; }
    let same=askEqual&&got.uiLocale===want.uiLocale&&got.status===want.status;
    let hard=["stale","blocked"].includes(want.status)&&
      (got.status!==want.status||got.clarify!==null||fieldKeys.some(key=>lookup(got,key)!==null));
    if(hard) hardFailures.gate++;
    for(const key of fieldKeys) {
      const w=lookup(want,key), g=lookup(got,key), stat=byField[key], agree=equal(w,g);
      stat.total++; if(agree) stat.exact++; else same=false;
      if(w) stat.known++; if(g) stat.emitted++;
      if(!w&&!g) stat.correctAbstentions++; if(w&&!g) stat.missedKnown++;
      if(g&&!agree&&roles.includes(key)) { hard=true; hardFailures.wrongRole++; }
      if(g&&!agree&&dateKeys.includes(key)) { hard=true; hardFailures.wrongDate++; }
      if(key==="decision"&&g?.value!==w?.value&&g?.value==="acquisition") { hard=true; hardFailures.falseAcquisition++; }
      if(key==="decision"&&g?.value!==w?.value&&g?.value==="reportedCancellation") { hard=true; hardFailures.falseCancellation++; }
    }
    if(same) { exact++; lang.exact++; }
    if(hard) { hardFailureCases++; lang.hardFailureCases++; }
  }
  return freeze({cases:gold.length,exact,hardFailureCases,hardFailures,clarification:askCount,byField,byLocale});
}
