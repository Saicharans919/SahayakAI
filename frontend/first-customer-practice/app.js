/* Standalone, memory-only first-customer practice host. No app/provider/storage integration. */
'use strict';
(() => {
  const locales = ['te','hi','en'];
  const C = {
    language: ['భాష','भाषा','Language'], stop: ['ఆపి, వివరాలు తుడిచేయండి','रोकें और साफ़ करें','Stop and clear'],
    kicker: ['చిన్న వ్యాపార సాధన','छोटे कारोबार का अभ्यास','Small business practice'],
    heading: ['తొలి కొనుగోలుదారుతో ఎలా మొదలుపెట్టాలి?','पहले ग्राहक से कैसे शुरू करें?','How might you reach your first customer?'],
    simulation: ['ఇది కల్పిత సాధన. నిజంగా ఎవరూ కొనలేదు. దీనితో గిరాకీ ఉందని తేలదు.','यह काल्पनिक अभ्यास है। कोई बिक्री नहीं हुई, और इससे माँग साबित नहीं होती।','This is fictional practice. No sale happened and it is not evidence of demand.'],
    progress: ['దశలు','चरण','Steps'], stepIdea: ['ఆలోచన','आइडिया','Idea'], stepContext: ['ఎవరు, ఎక్కడ?','कौन, कहाँ?','Buyer and place'], stepCompare: ['రెండు ఎంపికలు','दो विकल्प','Two options'], stepResponse: ['సాధన ఫలితం','अभ्यास का नतीजा','Practice result'],
    local: ['ఆఫ్‌లైన్','बिना इंटरनेट','Offline'],
    ideaLabel: ['మీ తొలి కొనుగోలుదారుతో ఏం ప్రయత్నించాలి అనుకుంటున్నారు?','पहले ग्राहक के साथ आप क्या आज़माना चाहते हैं?','What would you like to try with a first customer?'],
    ideaHelp: ['ఏ వ్యాపారమైనా సరే. మీ ఆలోచన లేదా ప్రశ్న ఒక్క వాక్యంలో చెప్పండి.','कोई भी कारोबार हो सकता है। एक वाक्य में अपना आइडिया या सवाल लिखें।','Use any business idea or a question of your own. One sentence is enough.'],
    ideaHint: ['ఉదా: ఒక సైకిల్ పంక్చర్ పని ఎప్పుడు తీసుకుంటాను?','जैसे: साइकिल का एक पंक्चर ठीक करने का काम कब ले सकता हूँ?','For example: When could I take on one bicycle puncture repair?'],
    start: ['నా ఆలోచనతో మొదలుపెట్టు','मेरे आइडिया से शुरू करें','Start with my idea'],
    sample: ['కల్పిత ఉదాహరణ చూడండి','काल्पनिक उदाहरण देखें','Try a fictional example'],
    contextTitle: ['ఎవరు కొనవచ్చు?','कौन खरीद सकता है?','Who might buy?'],
    contextHelp: ['సాధన కోసం మాత్రమే చెప్పండి. తెలియనిది ఖాళీగా వదిలేయవచ్చు.','सिर्फ़ अभ्यास की बात लिखें। जो पता नहीं, उसे खाली छोड़ दें।','Use fictional details only. Unknowns can stay blank.'],
    sellingLocality: ['ఎక్కడ అమ్మాలని అనుకుంటున్నారు?','आप कहाँ बेचने की सोच रहे हैं?','Where would you sell?'],
    buyer: ['ఎవరు కొనవచ్చు?','कौन खरीद सकता है?','Who might buy?'],
    buyerNeed: ['పోయినసారి వాళ్లకు ఏం అవసరమైంది?','पिछली बार उन्हें क्या चाहिए था?','What did they need last time?'],
    usualWay: ['వాళ్లు మామూలుగా ఏం చేస్తారు?','वे आम तौर पर क्या करते हैं?','What do they usually do?'],
    back: ['వెనక్కి','पीछे','Back'],
    continueKnown: ['తెలిసినంతతో కొనసాగించండి','जितना पता है, उतने से आगे बढ़ें','Continue with what I know'],
    variantsTitle: ['రెండు ఎంపికల్లో ఒక్కటే మార్చండి','दो विकल्पों में सिर्फ़ एक बात बदलें','Change one thing between the two options'],
    variantsHelp: ['ఒకే చిన్న పని లేదా వస్తువు. ఒక అంశం మాత్రమే మార్చండి. తెలియనిది ఖాళీగా వదిలేయండి.','वही छोटा काम या सामान रखें। एक ही बात बदलें। जो पता नहीं, उसे खाली रखें।','Keep the same small offer. Change one factor. It’s fine to leave unknowns blank.'],
    offerUnit: ['ఒక్క చిన్న కొనుగోలులో ఏముంటుంది?','एक छोटी खरीद में क्या होगा?','What is one small offer?'],
    channel: ['ఎలా అందిస్తారు?','आप इसे कैसे देंगे?','How would they get it?'],
    capacity: ['మీ సమయం లేదా పనిముట్ల పరిమితి ఏంటి?','आपके समय या औज़ार की सीमा क्या है?','What time or tools can you actually use?'],
    variable: ['ఏ ఒక్క అంశాన్ని మార్చాలి?','कौन-सी एक बात बदलें?','What single factor changes?'],
    unknown: ['తెలియదు','पता नहीं','Not sure'],
    time: ['సమయం','समय','Time'], handover: ['అందించే చోటు','देने की जगह','Handover place'],
    quantity: ['పరిమాణం','मात्रा','Quantity'], how: ['ఎలా అందిస్తారు','देने का तरीका','How they get it'],
    optionA: ['ఎంపిక A','विकल्प A','Option A'], optionB: ['ఎంపిక B','विकल्प B','Option B'],
    fitTitle: ['ఈ కల్పిత ఎంపికలు సరిపోతాయా? (ఐచ్ఛికం)','क्या ये काल्पनिक विकल्प ठीक बैठते हैं? (ज़रूरी नहीं)','Check fictional fit (optional)'],
    fitHelp: ['సరిపోతుందని ముందే అనుకోకండి. తెలియకపోతే అలాగే ఉంచండి.','पहले से न मानें कि सब ठीक है। पता नहीं तो वही रहने दें।','Don’t assume an option fits. Leave unknowns as they are.'],
    aBuyer: ['A: కొనేవాళ్ల అవసరానికి సరిపోతుందా?','A: क्या यह ग्राहक की ज़रूरत से मेल खाता है?','A: fits the buyer’s need?'],
    aCapacity: ['A: మీ సమయం, పనిముట్లతో చేయగలరా?','A: क्या यह आपके समय और औज़ार से हो सकता है?','A: fits your time and tools?'],
    bBuyer: ['B: కొనేవాళ్ల అవసరానికి సరిపోతుందా?','B: क्या यह ग्राहक की ज़रूरत से मेल खाता है?','B: fits the buyer’s need?'],
    bCapacity: ['B: మీ సమయం, పనిముట్లతో చేయగలరా?','B: क्या यह आपके समय और औज़ार से हो सकता है?','B: fits your time and tools?'],
    fits: ['సరిపోతుంది','मेल खाता है','Fits'], mismatch: ['సరిపోదు','मेल नहीं खाता','Does not fit'],
    repairable: ['సరిపోకపోతే, ఖర్చు లేకుండా ఒక్క విషయం మార్చగలను.','मेल न खाए तो मैं बिना खर्च एक बात बदल सकता हूँ।','If it doesn’t fit, I can revise one term without spending.'],
    sampleLoaded: ['ఇవి కల్పిత ఉదాహరణ వివరాలు. కావాలంటే మార్చుకోవచ్చు.','ये काल्पनिक उदाहरण की जानकारी है। बदलना चाहें तो बदलें।','These are fictional example details. You can edit them.'],
    compare: ['రెండింటినీ పోల్చండి','दोनों की तुलना करें','Compare the two options'],
    outcomeTitle: ['సాధనలో ఏ ఎంపిక సరిపోతుంది?','अभ्यास में कौन-सा विकल्प ठीक बैठता है?','What works in this practice run?'],
    only: ['కల్పిత సాధన మాత్రమే','सिर्फ़ काल्पनिक अभ्यास','Fictional practice only'],
    usualChoice: ['మామూలు పద్ధతి','सामान्य तरीका','Their usual way'],
    sharedOffer: ['రెండింట్లో ఒకే ఆఫర్:','दोनों में वही छोटा ऑफ़र:','Same offer in both:'],
    changedOne: ['మార్చిన ఒక్క విషయం:','सिर्फ़ यह बदला:','The only factor changed:'],
    mockNeed: ['కల్పిత అవసరం:','काल्पनिक ज़रूरत:','Mock buyer need:'],
    mockCapacity: ['సాధనలో మీ పరిమితి:','अभ्यास में आपकी सीमा:','Practice capacity limit:'],
    nextStep: ['ఖర్చు పెట్టకుండా చేయగల పని','बिना खर्च एक अगला कदम','One next step without spending'],
    edit: ['సాధన వివరాలు మార్చండి','अभ्यास की जानकारी बदलें','Edit the practice details'],
    privacy: ['పేర్లు, ఫోన్ నంబర్లు, పూర్తి చిరునామాలు, నిజమైన ఆర్డర్లు రాయొద్దు. ఈ పేజీ వివరాలు దాచదు, పంపదు.','नाम, फ़ोन नंबर, पूरा पता या असली ऑर्डर न लिखें। यह पेज जानकारी न सहेजता है, न भेजता है।','Don’t enter names, phone numbers, exact addresses or real orders. This page neither saves nor sends what you type.'],
    scope: ['ఇక్కడ కొనుగోలు, డబ్బు చెల్లింపు, దరఖాస్తు లేదా అసలు కొనుగోలుదారుని సంప్రదించడం ఏదీ జరగదు.','इस पेज से कोई खरीदारी, भुगतान, आवेदन या असली ग्राहक से संपर्क नहीं होगा।','This page cannot buy, pay, apply or contact a real customer.'],
    cleared: ['సాధన వివరాలు తుడిచేశాం. ఏదీ దాచలేదు.','अभ्यास साफ़ कर दिया गया। कुछ नहीं सहेजा गया।','Practice cleared. Nothing was saved.'],
    notReady: ['సాధన ఫైళ్లు ఒకే ఫోల్డర్‌లో ఉన్నాయో చూసి మళ్లీ తెరవండి.','अभ्यास की सभी फ़ाइलें एक फ़ोल्डर में रखकर पेज दोबारा खोलें।','Keep the practice files together and reopen this page.'],
    writeIdea: ['మీ ఆలోచన లేదా ప్రశ్న రాయండి, లేదా ఉదాహరణ చూడండి.','अपना आइडिया या सवाल लिखें, या उदाहरण आज़माएँ।','Enter an idea or question, or try the optional example.'],
    timeHint: ['ఒక్క సమయం మాత్రమే. ఉదా: 17:00','सिर्फ़ एक समय, जैसे 17:00','One time only, e.g. 17:00'],
    quantityHint: ['ఒక్క సంఖ్య మాత్రమే. ఉదా: 3','सिर्फ़ एक संख्या, जैसे 3','One whole number only, e.g. 3'],
    timeExample: ['24 గంటల సమయం: 17:00 లేదా ౧౭:౦౦. ఒకే రకం అంకెలు వాడండి.', '24 घंटे का समय: 17:00 या १७:००। एक ही तरह के अंक रखें।', '24-hour time, for example 17:00. Use digits 0–9.'],
    quantityExample: ['1 నుంచి 999 వరకు ఒక పూర్ణ సంఖ్య: 3 లేదా ౩. ఒకే రకం అంకెలు వాడండి.', '1 से 999 तक एक पूरी संख्या: 3 या ३। एक ही तरह के अंक रखें।', 'One whole number from 1 to 999. Use digits 0–9.'],
    asciiTime: ['24 గంటల సమయం రాయండి. 0–9 అంకెలతో, ఉదా: 17:00.', '24 घंटे का समय लिखें। 0–9 वाले अंक, जैसे 17:00।', '24-hour time. Use 0–9, for example 17:00.'],
    asciiQuantity: ['1 నుంచి 999 వరకు ఒక పూర్ణ సంఖ్య. 0–9 అంకెలు మాత్రమే.', '1 से 999 तक एक पूरी संख्या। सिर्फ़ 0–9 वाले अंक।', 'One whole number from 1 to 999. Use digits 0–9 only.'],
    mixedDigits: ['ఒక ఎంపికలో ఒకే రకం అంకెలు వాడండి. తెలుగు, 0–9 అంకెలు కలపొద్దు.', 'एक विकल्प में एक ही तरह के अंक रखें। देवनागरी और 0–9 न मिलाएँ।', 'Use one digit script in an option. Don’t mix digit scripts.'],
    unsupportedDigits: ['తెలుగు లేదా 0–9 అంకెలు వాడండి. ఖాళీలు కలపొద్దు.', 'देवनागरी या 0–9 वाले अंक रखें। बीच में खाली जगह न दें।', 'Use digits 0–9 with no spaces.'],
    editNumber: ['భాష మార్చినా ఈ తప్పు అలాగే ఉంది. కొనసాగాలంటే ఈ ఎంపిక మార్చండి.', 'भाषा बदलने से यह ठीक नहीं हुआ। आगे बढ़ने के लिए इस विकल्प में बदलाव करें।', 'Changing language didn’t fix this entry. Edit it before comparing.'],
    oneTerm: ['మార్చే ఒక విషయం మాత్రమే రాయండి.','सिर्फ़ वह एक बात लिखें जो बदलेगी।','Enter only the one factor that changes.'],
    badTime: ['ప్రతి ఎంపికలో ఒక్క సమయం మాత్రమే రాయండి. ఉదా: 17:00.','हर विकल्प में एक समय लिखें, जैसे 17:00।','Give one time per option in 24-hour HH:mm format, for example 17:00.'],
    badQuantity: ['ప్రతి ఎంపికలో 1 నుంచి 999 వరకు ఒక్క పూర్ణ సంఖ్య రాయండి.','हर विकल्प में 1 से 999 तक एक पूरी संख्या लिखें।','Give one whole number from 1 to 999 for each option.'],
    omitted: ['వ్యక్తిగత వివరాలు లేదా పనికిరాని అక్షరాలు ఉన్నాయి. ఆ వివరాలు తుడిచేశాం. కల్పిత మాటలతో మళ్లీ రాయండి.','निजी जानकारी या अनुपयोगी अक्षर मिले। जानकारी हटा दी गई है। काल्पनिक उदाहरण से फिर शुरू करें।','Some input could not be safely used and was cleared. Try again with a fictional example and no personal details.'],
    missingAxis: ['మార్చాలనుకునే ఒక్క అంశాన్ని ఎంచుకోండి.','बदलने के लिए एक ही बात चुनें।','Choose one factor to change.'],
    missingOptions: ['ఎంపిక A, B రెండింటికీ వేర్వేరు విలువలు రాయండి.','A और B के लिए दो अलग मान लिखें।','Give A and B two different values.'],
    missingUsual: ['మామూలు పద్ధతిని A, B ఎంపికల నుంచి వేరుగా రాయండి.','सामान्य तरीका A और B से अलग लिखें।','Describe a usual way that is distinct from A and B.'],
    unknownStep: ['ఏ సమాచారం తెలియదో ఒకటి రాసుకోండి. గిరాకీ ఉందని అనుకోకండి.','जो एक बात नहीं पता, उसे लिखें। इसे माँग न समझें।','Write down the one unknown. Don’t count it as interest.'],
    pauseStep: ['ఇక్కడే ఆపండి. ఏదీ బుక్ చేయొద్దు, కొనొద్దు.','यहीं रुकें। कुछ बुक या ख़रीदें नहीं।','Stop here. Don’t book or buy anything.'],
    reviseStep: ['మార్చే ఒక్క అంశాన్ని కాగితంపై రాసి, మళ్లీ పోల్చండి.','एक बदलाव काग़ज़ पर लिखकर फिर तुलना करें।','Write one change on paper, then compare again.'],
    practiseStep: ['కొత్తగా ఏమీ కొనకుండా, పనిని మొదటి నుంచి చివరి వరకు ఒక్కసారి ఊహించి చూడండి.','कुछ ख़रीदे बिना, काम को शुरू से आखिर तक एक बार कल्पना में करें।','Walk through the imaginary handover once with what you already have.'],
    recheck: ['మీ దగ్గరున్న కాగితంపై ఒక్కసారి పని దశలు చూసుకోండి.','पहले से मौजूद काग़ज़ पर काम के कदम एक बार जाँचें।','Check the steps once on paper you already have.'],
    dry: ['బయటకు వెళ్లకుండా, ఇంట్లోనే అందించే పనికి ఎంత సమయం పడుతుందో ఊహించి చూడండి.','बाहर जाए बिना, सामान देने की कल्पना करके समय देखें।','Time a pretend handover at home, without making a trip.'],
    role: ['ఎవరికీ పంపకుండా, మీరు చెప్పే ఒక్క వాక్యాన్ని మీరే ప్రాక్టీస్ చేయండి.','किसी को भेजे बिना, बोलने वाला एक वाक्य ख़ुद बोलकर देखें।','Rehearse one sentence without contacting anyone.'],
    draw: ['మీ దగ్గరున్న కాగితంపై తీసుకోవడం నుంచి అందించే వరకు దశలు గీయండి.','पहले से मौजूद काग़ज़ पर लेने से देने तक के कदम बनाएँ।','Sketch the handover steps on paper you already have.'],
  };
  const samples = {
    te:['ఒక్క సైకిల్ పంక్చర్ పని','ఊహలోని మార్కెట్ ప్రాంతం','సాయంత్రం పని నుంచి తిరిగేవాళ్లు','సాయంత్రం ఆరు దాటాక మాత్రమే రావచ్చు','వాళ్ల మామూలు దుకాణానికి వెళ్తారు','ఒక్క సైకిల్ పంక్చర్ పని','అదే నమూనా చోటు దగ్గర ఇచ్చి తీసుకోవడం','రెండు సమయాల్లోనూ ఒక పని చేయగలను'],
    hi:['साइकिल का एक पंक्चर ठीक करना','एक काल्पनिक बाज़ार','शाम के काम से लौटने वाले लोग','शाम छह बजे के बाद ही आ सकते हैं','वे अपनी पुरानी दुकान जाते हैं','साइकिल का एक पंक्चर','उसी काल्पनिक जगह पर लेना और देना','दोनों समय में एक काम कर सकता हूँ'],
    en:['One bicycle puncture repair','A fictional market area','People coming back from work','They can come only after 18:00','They go to their usual repair shop','One bicycle puncture repair','Handover at the same mock point','One job in either fictional time window'],
  };
  const id = key => document.getElementById(key);
  const ctx = ['sellingLocality','buyer','buyerNeed','usualWay'];
  const shared = ['offerUnit','channel','capacity'];
  const facts = ['idea', ...ctx, ...shared];
  const fitIds = [['a-buyer','aBuyer'],['a-capacity','aCapacity'],['b-buyer','bBuyer'],['b-capacity','bCapacity']];
  const allowedAxes = {time:'time',handover:'handover',quantity:'quantity',channel:'how'};
  const fallback = {recheck_on_paper:'recheck',time_dry_run:'dry',roleplay:'role',sketch:'draw'};
  const panes = ['entry','context','variants','outcome'];
  const headings = {entry:'entry-heading',context:'context-heading',variants:'variants-heading',outcome:'outcome-heading'};
  // One-time UI preference only. Consume the exact token on this file, and
  // never copy query text, founder context, or a handoff receipt.
  function initialUiLocale(){
    const clean=location.href.split(/[?#]/u,1)[0];
    const suffix=location.href.slice(clean.length);
    if(!suffix)return 'te';
    const match=locales.find(code=>suffix==='#ui='+code);
    try {history.replaceState(null,'',clean);}
    catch {return 'te';}
    return match || 'te';
  }
  let lang = initialUiLocale(), stage = 'entry', mount = null, validation = null, usedFallback = '', sample = false;
  const numberRoles = ['a','b'];
  const numericFields = {a:'option-a',b:'option-b'};
  const numberDraft = Object.create(null);
  const shownNumberErrors = new Set();
  const structuredAxis = axis => axis==='time' || axis==='quantity';
  const numberAdapter = (() => {
    try {
      const helper=globalThis.LocalNumbers;
      if (typeof helper?.parseQuantity!=='function' ||
          !locales.every(code=>Object.hasOwn(helper.localeDigits||{},code))) return null;
      const adapter=globalThis.FirstCustomerLocalHandoverNumbers?.create(helper);
      return typeof adapter?.parseOption==='function' ? adapter : null;
    } catch { return null; }
  })();
  const T = key => C[key]?.[locales.indexOf(lang)] ?? '';
  const present = value => typeof value === 'string' && value.trim().length > 0;
  const announce = key => { id('status').textContent = key ? T(key) : ''; };
  function fill(node, text) { node.textContent = text; node.hidden = !text; }

  function addFitFields() {
    const fieldsBox = id('fit-fields');
    for (const [field, labelKey] of fitIds) {
      const div = document.createElement('div'); div.className = 'field';
      const label = document.createElement('label'); label.htmlFor = field; label.dataset.t = labelKey;
      const select = document.createElement('select'); select.id = field;
      for (const key of ['unknown','fits','mismatch']) {
        const option = document.createElement('option'); option.value = key; option.dataset.t = key;
        select.append(option);
      }
      div.append(label,select); fieldsBox.append(div);
    }
    const field = document.createElement('label'); field.className = 'choice wide';
    const check = document.createElement('input'); check.id = 'repairable'; check.type = 'checkbox';
    const copy = document.createElement('span'); copy.dataset.t = 'repairable';
    field.append(check,copy); fieldsBox.append(field);
    const error = document.createElement('p'); error.id = 'variant-error'; error.className = 'error';
    error.setAttribute('role','alert'); error.hidden = true;
    id('variants-form').insertBefore(error,id('variants-form').lastElementChild);
  }
  function localize() {
    document.documentElement.lang = lang;
    document.title = 'SahayakAI | '+T('stepResponse');
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = T(el.dataset.t); });
    document.querySelectorAll('[data-aria-t]').forEach(el => { el.setAttribute('aria-label', T(el.dataset.ariaT)); });
    id('idea').placeholder = T('ideaHint');
    axisPlaceholders();
    renderNumberErrors();
  }
  function axisPlaceholders() {
    const axis = id('variable').value;
    const key = axis === 'time' ? 'timeHint' : axis === 'quantity' ? 'quantityHint' : 'oneTerm';
    for (const option of ['option-a','option-b']) {
      id(option).placeholder = T(key);
      id(option).inputMode = axis === 'quantity' ? 'numeric' : 'text';
    }
    const hint=id('option-format');
    hint.dataset.numericMode=numberAdapter?'local':'ascii';
    fill(hint,!structuredAxis(axis)?'':T(axis==='time'
      ? numberAdapter?'timeExample':'asciiTime'
      : numberAdapter?'quantityExample':'asciiQuantity'));
  }
  function switchStage(next, focus = true) {
    stage = next;
    for (const pane of panes) id(pane).hidden = pane !== next;
    document.querySelectorAll('[data-progress]').forEach(node => {
      if (node.dataset.progress === next) node.setAttribute('aria-current','step');
      else node.removeAttribute('aria-current');
    });
    if (focus) id(headings[next]).focus();
  }
  function clearResult() {
    mount?.destroy();
    mount = null;
    validation = null;
    usedFallback = '';
    id('practice-view').replaceChildren();
    id('outcome').removeAttribute('data-decision');
    id('outcome').removeAttribute('data-reason');
    id('comparison').hidden = true;
    id('axis-label').textContent = '';
    id('shared-offer').textContent = '';
    fill(id('mock-need'),'');
    fill(id('mock-capacity'),'');
    document.querySelectorAll('[data-term]').forEach(el => { el.textContent = ''; });
    fill(id('first-missing'),'');
    id('next-step').hidden = true;
    id('next-step-text').textContent = '';
  }
  function clearFit() {
    for (const [key] of fitIds) id(key).value = 'unknown';
    id('repairable').checked = false;
  }
  function reset(sendNotice = true, focus = true) {
    clearResult();
    for (const field of [...facts,'variable','option-a','option-b']) id(field).value = '';
    clearFit();
    id('fit-details').open = false;
    id('sample-marker').hidden = true;
    sample = false;
    fill(id('idea-error'),'');
    fill(id('variant-error'),'');
    clearNumberDraft();
    axisPlaceholders();
    switchStage('entry',false);
    announce(sendNotice ? 'cleared' : '');
    if (focus) id('idea').focus();
  }
  function asciiOption(raw,axis){
    if (raw==='') return {status:'missing',value:null};
    if (axis==='time' && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(raw))
      return {status:'ok',value:raw};
    if (axis==='quantity' && /^[0-9]{1,3}$/.test(raw) && Number(raw)>0)
      return {status:'ok',value:String(Number(raw))};
    return {status:'invalid',value:null,reason:'ascii_format'};
  }
  function numberFor(role,axis,{edited=false}={}){
    const raw=id(numericFields[role]).value;
    const previous=numberDraft[role];
    // A locale flip alone is neither a new edit nor a correction. Retain
    // canonical committed values and also hold rejected input until edited.
    if (!edited && previous?.axis===axis && previous.raw===raw) return previous;
    let result;
    try {
      result=numberAdapter ? numberAdapter.parseOption(raw,{role,axis,locale:lang}) : asciiOption(raw,axis);
    } catch { result={status:'invalid',value:null,reason:'parser_unavailable'}; }
    const receipt={axis,raw,locale:lang,result};
    numberDraft[role]=receipt;
    return receipt;
  }
  function renderNumberErrors(){
    for (const role of numberRoles) {
      const field=id(numericFields[role]), message=id(numericFields[role]+'-error');
      const receipt=numberDraft[role];
      const invalid=shownNumberErrors.has(role) && receipt?.result.status==='invalid';
      if (!invalid) {
        field.removeAttribute('aria-invalid');
        fill(message,'');
        continue;
      }
      const reason=receipt.result.reason;
      const kind=reason==='mixed_digit_scripts'?'mixedDigits':reason==='character_not_allowed'?'unsupportedDigits'
        : receipt.axis==='time'?'badTime':'badQuantity';
      field.setAttribute('aria-invalid','true');
      fill(message,T(kind)+(receipt.locale!==lang?' '+T('editNumber'):''));
    }
  }
  function clearNumberDraft(){
    for (const role of numberRoles) delete numberDraft[role];
    shownNumberErrors.clear();
    renderNumberErrors();
  }
  function getInput() {
    const context = Object.fromEntries(facts.map(key => [key,id(key).value]));
    const variable = id('variable').value;
    const values = numberRoles.map(role=>{
      if (!structuredAxis(variable)) return id(numericFields[role]).value;
      const parsed=numberFor(role,variable).result;
      return parsed.status==='ok'?parsed.value:'';
    });
    const options = Object.hasOwn(allowedAxes,variable) ?
      { a:{[variable]:values[0]}, b:{[variable]:values[1]} } : undefined;
    return { ...context, fictional:true, variable, options,
      repairable:id('repairable').checked,
      fit:{a:{buyer:id('a-buyer').value,capacity:id('a-capacity').value},
           b:{buyer:id('b-buyer').value,capacity:id('b-capacity').value}} };
  }
  function plan(input) {
    try { return globalThis.FirstCustomerPractice?.plan(input) ?? null; }
    catch { return null; }
  }
  function isRejected(result) {
    return ['personal_detail_not_used','invalid_text'].includes(result?.reason);
  }
  function privacyReset() {
    reset(false,false);
    fill(id('idea-error'),T('omitted'));
    id('idea').focus();
  }
  function missingPrompt(key) {
    if (ctx.includes(key) || shared.includes(key)) return T(key);
    if (key === 'idea_or_question') return T('writeIdea');
    if (['variable','selected_variable','change_only_one_term'].includes(key)) return T('missingAxis');
    if (['two_options','two_option_values','different_option_values'].includes(key)) return T('missingOptions');
    if (key === 'distinct_usual_way') return T('missingUsual');
    return '';
  }
  function updateOutcome() {
    const outcome = mount?.snapshot();
    if (!outcome) return;
    id('outcome').dataset.decision = outcome.decision;
    if (outcome.reason) id('outcome').dataset.reason = outcome.reason;
    else id('outcome').removeAttribute('data-reason');
    const nextKey = outcome.decision === 'practise' ? (fallback[usedFallback] || 'practiseStep')
      : outcome.decision === 'pause' ? 'pauseStep'
      : outcome.decision === 'revise' ? 'reviseStep' : 'unknownStep';
    const comparing = outcome.hasComparison && outcome.reason === 'no_mock_response';
    id('next-step').hidden = comparing;
    id('next-step-text').textContent = comparing ? '' : T(nextKey);
  }
  function allowedComparison(result) {
    const c = result?.comparison;
    return result?.fictional === true && result.evidence === 'none' && c && Object.hasOwn(allowedAxes,c.variable) &&
      [c.a,c.b,c.usualWay].every(present) ? c : null;
  }
  function renderEvidence() {
    const c = allowedComparison(validation);
    id('comparison').hidden = !c;
    id('axis-label').textContent = c ? T('changedOne')+' '+T(allowedAxes[c.variable]) : '';
    id('shared-offer').textContent = c && present(validation.facts?.offerUnit) ?
      T('sharedOffer')+' '+validation.facts.offerUnit : '';
    fill(id('mock-need'),c && present(validation.facts?.buyerNeed) ? T('mockNeed')+' '+validation.facts.buyerNeed : '');
    fill(id('mock-capacity'),c && present(validation.facts?.capacity) ? T('mockCapacity')+' '+validation.facts.capacity : '');
    for (const key of ['a','b','usual']) {
      document.querySelector('[data-term="'+key+'"]').textContent = c ? c[key === 'usual' ? 'usualWay' : key] : '';
    }
    fill(id('first-missing'),c ? '' : missingPrompt(validation?.clarification));
  }
  function openComparison() {
    clearResult();
    const input = getInput(), result = plan(input);
    if (!result || typeof globalThis.FirstCustomerPracticeView?.mount !== 'function') {
      fill(id('variant-error'),T('notReady'));
      return;
    }
    if (isRejected(result)) return privacyReset();
    const invalid=structuredAxis(input.variable)
      ? numberRoles.filter(role=>numberDraft[role]?.result.status==='invalid') : [];
    shownNumberErrors.clear();
    for (const role of invalid) shownNumberErrors.add(role);
    renderNumberErrors();
    fill(id('variant-error'),'');
    if (invalid.length) {
      id(numericFields[invalid[0]]).focus();
      return;
    }
    validation = result;
    switchStage('outcome');
    renderEvidence();
    mount = globalThis.FirstCustomerPracticeView.mount(id('practice-view'),{input,lang});
    updateOutcome();
  }
  function loadSample() {
    reset(false,false);
    const sampleValues = samples[lang];
    facts.forEach((key,index) => { id(key).value = sampleValues[index]; });
    id('variable').value = 'time';
    id('option-a').value = '17:00';
    id('option-b').value = '18:30';
    id('a-buyer').value = 'mismatch';
    id('a-capacity').value = 'fits';
    id('b-buyer').value = 'fits';
    id('b-capacity').value = 'fits';
    id('repairable').checked = true;
    sample = true;
    id('sample-marker').hidden = false;
    axisPlaceholders();
    switchStage('variants');
  }

  addFitFields();
  id('idea-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!present(id('idea').value)) {
      fill(id('idea-error'),T('writeIdea'));
      id('idea').focus();
      return;
    }
    if (isRejected(plan(getInput()))) return privacyReset();
    fill(id('idea-error'),'');
    switchStage('context');
  });
  id('context-form').addEventListener('submit', event => {
    event.preventDefault();
    if (isRejected(plan(getInput()))) return privacyReset();
    switchStage('variants');
  });
  id('variants-form').addEventListener('submit', event => { event.preventDefault(); openComparison(); });
  id('back-to-idea').addEventListener('click', () => switchStage('entry'));
  id('back-to-context').addEventListener('click', () => switchStage('context'));
  id('edit-comparison').addEventListener('click', () => {
    const key = validation?.clarification;
    clearResult();
    if (key === 'idea_or_question') switchStage('entry');
    else switchStage(ctx.includes(key) ? 'context':'variants');
  });
  for (const action of ['load-example','context-example','variants-example']) id(action).addEventListener('click', loadSample);
  id('stop').addEventListener('click', () => reset());
  id('practice-view').addEventListener('first-customer-practice-clear', () => reset());
  id('practice-view').addEventListener('click', event => {
    const action = event.target.closest('[data-practice-action]')?.dataset.practiceAction;
    if (!action) return;
    if (action === 'try_example') {
      event.preventDefault(); event.stopImmediatePropagation(); loadSample(); return;
    }
    if (Object.hasOwn(fallback,action)) usedFallback = action;
    if (action === 'compare_again') usedFallback = '';
  }, true);
  // A browser may run a queued microtask between capture and the target.
  // Refresh after the embedded view has handled the button instead.
  id('practice-view').addEventListener('click', updateOutcome);

  id('language').addEventListener('change', event => {
    if (!locales.includes(event.target.value)) event.target.value = 'te';
    lang = event.target.value;
    localize();
    if (stage === 'outcome' && mount) {
      mount.setLocale(lang);
      renderEvidence();
      updateOutcome();
    }
  });
  id('variable').addEventListener('change', () => {
    id('option-a').value = id('option-b').value = '';
    clearNumberDraft();
    fill(id('variant-error'),'');
    clearFit();
    clearResult();
    axisPlaceholders();
  });
  for (const role of numberRoles) id(numericFields[role]).addEventListener('input', () => {
    const axis=id('variable').value;
    if (!structuredAxis(axis)) return;
    const previous=numberDraft[role];
    // A dispatched event without an actual text edit cannot release a hold.
    if (previous?.axis===axis && previous.raw===id(numericFields[role]).value) return;
    const receipt=numberFor(role,axis,{edited:true});
    if (receipt.result.status!=='invalid') shownNumberErrors.delete(role);
    renderNumberErrors();
  });
  for (const key of [...facts,'option-a','option-b']) id(key).addEventListener('input', () => {
    if (stage === 'entry') fill(id('idea-error'),'');
    if (stage === 'variants') fill(id('variant-error'),'');
    if (sample) { id('sample-marker').hidden = true; sample = false; }
    clearFit();
    clearResult();
  });
  window.addEventListener('pagehide', () => reset(false,false));
  window.addEventListener('pageshow', event => { if (event.persisted) reset(false,false); });
  id('language').value = lang;
  reset(false,false);
  localize();
})();
