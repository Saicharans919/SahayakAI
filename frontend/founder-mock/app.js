/* Standalone founder exercise. In-memory only; no service adapters. */
'use strict';
(() => {
const lines = {
  hero:'ముందు చిన్నగా ప్రయత్నిద్దాం|पहले छोटा-सा करके देखें|Start with a small test',
  lab:'స్థానిక సాధన మాత్రమే|सिर्फ़ अभ्यास|Local practice only',
  intro:'ఎవరు కొనొచ్చు, ఒకసారి చేసి చూడటానికి ఏం కావాలి అన్నది ముందుగా చూద్దాం.|पहले देखें कौन खरीद सकता है और एक बार आज़माने में क्या लगेगा।|Start with who might buy, then work out what one small trial would take.',
  privacy:'ఉదాహరణలే వాడండి. పేర్లు, ఫోన్ నంబర్లు, నిజమైన డబ్బు వివరాలు అవసరం లేదు. ఈ పేజీ మూస్తే ఈ సాధన ముగుస్తుంది.|सिर्फ़ उदाहरण इस्तेमाल करें। नाम, फ़ोन या असली पैसों की जानकारी न डालें। पेज बंद करते ही अभ्यास मिट जाएगा।|Use examples only. No names, phone numbers, or real money details. Closing or refreshing clears this practice.',
  language:'భాష|भाषा|Language',
  place:'అమ్మే చోటు|बेचने की जगह|Selling place', idea:'పని ఆలోచన|काम का आइडिया|Business idea',
  operations:'చిన్న ప్రయత్నం|छोटा ट्रायल|Trial plan', costs:'ఖర్చులు|खर्च|Costs', funding:'వ్యాపార డబ్బు|काम के पैसे|Business funds',
  localPrompt:'మీరు ఎక్కడ అమ్మాలనుకుంటున్నారు?|आप कहाँ बेचने की सोच रहे हैं?|Where do you plan to sell?',
  localIntro:'మీరు అమ్మే చోటు ఎంచుకోండి. ఇది మీ ఇంటి చిరునామా కాదు. ఎవరు కొనొచ్చో ఊహగా రాయండి.|जहाँ आप बेचेंगे, वह जगह चुनें। यह आपके घर का पता नहीं है। कौन खरीद सकता है, अपना अंदाज़ा लिखें।|Choose where you will sell, not where you live. Describe a likely buyer as a hypothesis.',
  locality:'అమ్మబోయే ప్రాంతం|बेचने का इलाका|Selling locality',
  gachibowli:'గచ్చిబౌలి, హైదరాబాద్|गच्चीबौली, हैदराबाद|Gachibowli, Hyderabad',
  markapur:'మార్కాపురం, ఆంధ్రప్రదేశ్|मार्कापुर, आंध्र प्रदेश|Markapur, Andhra Pradesh',
  another:'వేరే ఊరు లేదా ప్రాంతం|कोई और इलाका|Another locality',
  otherPlace:'అమ్మబోయే ఊరు లేదా ప్రాంతం (ఇంటి చిరునామా కాదు)|बेचने का कस्बा या इलाका (घर का पता नहीं)|Other selling town or neighbourhood (not an address)',
  otherOperation:'పని చేసే ఊరు లేదా ప్రాంతం (ఇంటి చిరునామా కాదు)|काम का कस्बा या इलाका (घर का पता नहीं)|Other operating town or neighbourhood (not an address)',
  unknown:'ఇంకా తెలియదు|अभी पता नहीं|Not sure yet',
  operate:'మీరు పని చేసే ప్రాంతం|काम करने का इलाका|Operating locality',
  same:'అమ్మే ప్రాంతంలోనే|बेचने वाले इलाके में ही|Same as the selling locality',
  currentWay:'ఇప్పుడు వాళ్లు ఎక్కడ, ఎప్పుడు కొంటారు? (కావాలంటే)|वे अभी कहाँ और कब खरीदते हैं? (वैकल्पिक)|Where and when do they buy now? (optional)',
  currentWayHint:'ఉదా: పక్క వీధిలో ఉదయం|जैसे: सुबह पास की गली में|E.g. on the next street in the morning',
  buyer:'ఎవరు కొనొచ్చు?|कौन खरीद सकता है?|Who might buy?',
  buyerHint:'ఉదా: ఉదయం పనికి వెళ్లేవాళ్లు|जैसे: सुबह काम पर जाने वाले लोग|E.g. people leaving for work early',
  need:'వాళ్లకు ఏం కావాలి?|उन्हें क्या चाहिए?|What do they need?',
  needHint:'ఉదా: త్వరగా తీసుకెళ్లే అల్పాహారం|जैसे: झटपट साथ ले जाने वाला नाश्ता|E.g. a breakfast they can pick up quickly',
  channel:'వాళ్లకు ఎలా ఇస్తారు?|उन तक कैसे पहुँचाएँगे?|How would they get it?',
  pickup:'ముందుగా అడిగి వచ్చి తీసుకోవడం|पहले बोलकर तय जगह से लेना|Pre-order and pick up',
  nearby:'దగ్గర్లో నేరుగా|पास में, आमने-सामने|In person nearby',
  delivery:'దగ్గర్లో అందించడం|पास में पहुँचाना|Nearby delivery',
  next:'ముందుకు|आगे|Continue', back:'వెనక్కి|वापस|Back', restart:'మళ్లీ మొదలు|फिर से शुरू|Start over',
  ideaPrompt:'ఏదైనా ఆలోచన ఉందా?|कोई काम सोचा है?|Have an idea?',
  ideaIntro:'ఇంకా రాకపోయినా పర్లేదు. ఒక ఉదాహరణ ఎంచుకుని, అది వాళ్ల అవసరానికి సరిపోతుందో చూడండి.|नहीं सोचा तो भी ठीक है। एक उदाहरण चुनें और देखें क्या वह उनकी ज़रूरत से मेल खाता है।|It’s fine if you don’t yet. Pick an example and check whether it fits the need you described.',
  help:'ఇంకా నిర్ణయించలేదు; ఎంచుకోవడానికి సహాయం కావాలి|अभी तय नहीं; चुनने में मदद चाहिए|Help me choose',
  ability:'మొదటి ప్రయత్నానికి ఇప్పుడు ఏది వాడగలరు? (కావాలంటే)|पहले ट्रायल में अभी क्या इस्तेमाल कर सकते हैं? (वैकल्पिक)|What can you use for the first test? (optional)',
  tools:'దగ్గరలో చిన్న పనిముట్లు|पास में छोटे औज़ार|Basic tools I can use',
  kitchen:'వంట చేసుకునే చోటు|खाना बनाने की जगह|A kitchen I can use',
  travel:'దగ్గర్లో వెళ్లి రావడానికి వీలు|पास में आ-जा सकता/सकती हूँ|A way to make a short local trip',
  skip:'చెప్పాల్సిన అవసరం లేదు|बताने की ज़रूरत नहीं|Skip',
  ideaExamples:'ఖర్చు చేయకుండానే ఈ మూడు పనుల్లో ఏదో ఒకటి చేసి చూడొచ్చు.|इनमें से किसी एक को बिना खर्च किए परख सकते हैं।|Try one of these three checks without spending.',
  tryIdli:'వండేముందు ముగ్గురు అల్పాహారం ఎప్పుడు తీసుకుంటారో అడగండి.|पकाने से पहले तीन लोगों से नाश्ता लेने का समय पूछें।|Before cooking, ask three people when they would pick up breakfast.',
  tryAlteration:'బట్ట కొనకుండా పాత బట్ట మీద ఒక చిన్న మార్పు చూపించండి.|कपड़ा खरीदे बिना पुराने कपड़े में एक छोटा बदलाव दिखाएँ।|Show one alteration on a scrap or old garment instead of buying material.',
  tryErrands:'ఆర్డర్ తీసుకోకుండా ఒక దుకాణం దాకా వెళ్లి రావడానికి సమయం చూడండి.|ऑर्डर लिए बिना एक दुकान तक आने-जाने का समय देखें।|Time one shop-and-back route without taking an order.',
  chooseRecorded:'ఒక ఆలోచన ఎంచుకోండి.|एक आइडिया चुनें।|Choose an example or add your own idea.',
  tryAngle:'మీరు చెప్పినదాన్ని బట్టి ముందుగా ఈ ఉదాహరణ చూడండి. ఇది సిఫార్సు లేదా మార్కెట్ ఆధారం కాదు.|आपने जो बताया, उसके हिसाब से पहले यह उदाहरण देखें। यह सिफ़ारिश या बाज़ार का सबूत नहीं है।|Based on what you could use, consider this example first. It’s a starting point, not a market recommendation.',
  idli:'ఇంట్లో చేసిన ఇడ్లీలు|घर की बनी इडली|Home-made idlis',
  alteration:'బట్టలకు చిన్న మార్పులు|कपड़ों की छोटी-मोटी सिलाई|Small clothes alterations',
  errands:'దగ్గర్లో సరుకులు తీసుకొచ్చే పని|पास की दुकान से सामान लाना|Neighbourhood pickup service',
  own:'నా ఆలోచన|मेरा आइडिया|My own idea',
  ownLabel:'మీ ఆలోచన (చిన్న పేరు)|आपका आइडिया (छोटा नाम)|Your idea (short name)',
  time:'మొదటి ప్రయత్నానికి మీకు ఎంత సమయం ఉంది?|पहले ट्रायल के लिए कितना समय है?|How much time can you spare for the first trial?',
  thirty:'అర గంట|आधा घंटा|30 minutes', sixty:'ఒక గంట|एक घंटा|1 hour', later:'ఇంకా నిర్ణయించలేదు|अभी तय नहीं|I haven’t decided',
  planPrompt:'డబ్బు పెట్టేముందు ఒకసారి చేసి చూద్దాం|पैसे लगाने से पहले एक बार आज़माएँ|Test it before spending',
  hypothesis:'ఇది ఒక ఊహ. కొనేవాళ్లు ఉన్నారని ఇంకా తెలియదు.|यह सिर्फ़ अंदाज़ा है। खरीदार हैं या नहीं, अभी पता नहीं।|This is a hypothesis, not evidence of demand.',
  units:'మొదటి చక్రంలో ఎన్ని?|पहले दौर में कितने?|Units in the first trial',
  unitsHint:'చిన్నగా మొదలుపెట్టండి. ఈ సంఖ్య మారితే ఒక్కో యూనిట్ ఖర్చు మొత్తం మారుతుంది.|छोटे से शुरू करें। गिनती बदलने पर प्रति इकाई वाला कुल खर्च बदलेगा।|Keep it small. Changing this number changes per-unit estimates.',
  whoAsk:'ఎవరిని, ఏం అడగాలి?|किससे, क्या पूछें?|Who to ask, and what to ask',
  ask:'“మీకు ఇది ఉపయోగపడుతుందా? ఏ రోజు, ఏ సమయానికి తీసుకుంటారు? ఎంత ధర అయితే ఆలోచిస్తారు?”|“क्या यह आपके काम आएगा? किस दिन, किस समय लेंगे? किस दाम पर सोचेंगे?”|“Would this help? On which day and at what time would you try it? What price would you consider?”',
  pickupAction:'ఒక తీసుకునే చోటు, సమయం సూచించండి. వాళ్లు ఇప్పటి పద్ధతి వదిలి అక్కడికి వస్తారో అడగండి.|लेने की एक जगह और समय सुझाएँ। पूछें क्या वे अपने मौजूदा तरीके की जगह वहाँ आएँगे।|Suggest one pickup point and time. Ask whether they would switch from what they use today.',
  nearbyAction:'వాళ్లు సాధారణంగా కొనేచోట చిన్న నమూనా చూపించడానికి అనుమతి అడగండి. ఏది బాగుంది, ఇప్పుడు దొరికేదానికంటే ఏం మారాలో అడగండి.|जहाँ वे आम तौर पर खरीदते हैं, वहाँ छोटा नमूना दिखाने की इजाज़त माँगें। पूछें आज जो मिलता है उससे क्या अलग होना चाहिए।|Ask permission to show one sample where they already buy. Find out what it must do better than their current option.',
  deliveryAction:'దగ్గరలో ఒక చోటు, ఒక సమయం మాత్రమే చెప్పండి. ఇచ్చే ఖర్చుతో కూడిన ధర వాళ్లకు సరిపోతుందో అడగండి.|पास की एक जगह और एक समय ही सुझाएँ। पूछें पहुँचाने का खर्च जोड़ने के बाद भी दाम ठीक है या नहीं।|Propose just one nearby handover area and time. Ask if the price still works with delivery included.',
  compareNow:'వాళ్లు ఇప్పుడెక్కడ కొంటున్నారో అడగండి. అక్కడ దొరికే దానితో పోల్చి మీ ఆలోచనలో ఏమి ఉపయోగమో చూడండి.|पूछें वे अभी कहाँ से लेते हैं। उनके मौजूदा विकल्प से तुलना करके देखें आपके आइडिया में क्या काम आएगा।|Ask what they use today, then compare your idea with that alternative.',
  buyerAsk:'ఈ గుంపులో ముగ్గురిని అడగండి|इस समूह के तीन लोगों से पूछें|Ask three people in this group',
  needAsk:'ఈ అవసరం వాళ్లకు నిజంగా ఉందా చూడండి|परखें कि यह ज़रूरत सच में है|Test whether this need is real',
  planAction:'ఇలాంటి ముగ్గురితో మాట్లాడండి. ఇద్దరు ఒక సమయం, ధర చెబితేనే చిన్న ప్రయత్నం గురించి ఆలోచించండి. ఇప్పుడే డబ్బు తీసుకోవద్దు.|ऐसे तीन लोगों से बात करें। दो लोग समय और दाम बताएँ तभी छोटे ट्रायल पर सोचें। अभी पैसे न लें।|Ask three likely buyers. If two name a time and price, consider a small trial. Don’t take money now.',
  failure:'స్పష్టమైన ఆసక్తి లేకపోతే కొనొద్దు. ఏమి మార్చాలో అడిగి మళ్లీ ప్రయత్నించండి.|साफ़ दिलचस्पी न मिले तो खरीदारी न करें। पूछें क्या बदलना चाहिए, फिर दोबारा देखें।|If interest is vague, don’t buy anything. Ask what would make it useful, then try again.',
  howRun:'ఒక్కసారి ఎలా నడుస్తుంది?|एक बार कैसे चलेगा?|How one trial would run',
  idliRun:'ముందు ఎంతమందికి కావాలో అడగండి. చిన్న బ్యాచ్ చేయడానికి కావాల్సినవి రాయండి. తీసుకునే సమయం చెప్పి, రుచి-పరిమాణంపై అభిప్రాయం అడగండి.|पहले पूछें कितने लोगों को चाहिए। छोटे बैच का सामान लिखें। लेने का समय तय करें, फिर स्वाद और मात्रा पर राय लें।|Ask how many people want a portion. List supplies for a small batch. Agree on pickup time, then ask about taste and portion size.',
  alterationRun:'ముందు ఒక బట్టకు ఏ మార్పు కావాలో అడగండి. దారం, పనిముట్టు చూడండి. ఒక నమూనా చూపించి సమయం, ఫిట్‌పై అభిప్రాయం తీసుకోండి.|पहले पूछें एक कपड़े में क्या बदलना है। धागा और औज़ार देखें। एक नमूना दिखाएँ, फिर समय और फिट पर राय लें।|Ask about one garment. Check the thread and tools needed. Show a sample and ask about fit and timing.',
  errandsRun:'ముందు ఒక దుకాణం, ఒక వస్తువు, ఒక దూరం ఎంచుకోండి. వెళ్లి రావడానికి పట్టే సమయం, పడే ఖర్చు రాయండి. సరుకు కోసం ముందుగా డబ్బు తీసుకోవద్దు.|एक दुकान, एक सामान और एक दूरी चुनें। आने-जाने का समय और खर्च लिखें। सामान के लिए पहले पैसे न लें।|Choose one shop, one item, and one route. Note the time and travel cost. Don’t take money for goods upfront.',
  ownRun:'ఒక వస్తువు లేదా పనిని చిన్నగా చూపించండి. కావాల్సినవి, ఇచ్చే పద్ధతి, పట్టే సమయం రాసుకుని తీసుకునేవాళ్ల అభిప్రాయం అడగండి.|एक सामान या सेवा का छोटा नमूना दिखाएँ। ज़रूरत का सामान, देने का तरीका और समय लिखें, फिर राय लें।|Show a small sample of one product or service. List supplies, handover, and time, then ask a likely buyer for feedback.',
  costsPrompt:'ఒకసారి ప్రయత్నించడానికి ఎంత ఖర్చు?|एक बार आज़माने में कितना खर्च होगा?|What would one trial cost?',
  costsIntro:'ఇవి మార్కెట్ ధరలు కావు. మీరు పని చేసే ప్రాంతానికి ధర ఉదాహరణ ఉన్న వరుసలే లెక్కలో వస్తాయి. మిగిలినవి అడిగి తెలుసుకోవాలి.|ये बाज़ार के दाम नहीं हैं। सिर्फ़ काम करने वाले इलाके के काल्पनिक दाम जोड़ते हैं। बाकी दाम पूछने होंगे।|These are not market prices. Totals use only dated example quotes for your operating locality. Get quotes for the other rows.',
  sample:'కల్పిత ధరలు వేసి చూడండి|काल्पनिक दाम लगाकर देखें|Load fictional quotes', clearSample:'కల్పిత ధరలు తీసేయండి|काल्पनिक दाम हटाएँ|Remove fictional quotes',
  missingLocal:'ఈ పని చేసే ప్రాంతానికి మా కల్పిత ధరలు లేవు. ఖర్చుల జాబితా మాత్రం చూడొచ్చు.|इस काम के इलाके के लिए काल्पनिक दाम नहीं हैं। खर्च की सूची फिर भी देख सकते हैं।|There are no sample quotes for this operating locality. You can still use the unpriced checklist.',
  validDate:'ఈ కల్పిత ధర చివరి తేదీ|काल्पनिक दाम की आख़िरी तारीख|Example valid through',
  practiceDate:'కల్పిత లెక్క తేదీ|अभ्यास की तारीख|Practice as-of date',
  noFunds:'ఖర్చులు చూసి ఒక చిన్న ప్రయత్నం ఎంచుకోండి. ముందు ఎవరూ డబ్బు ఇవ్వనవసరం లేదు.|खर्च देखकर छोटा ट्रायल चुनें। अभी किसी को पैसे देने की ज़रूरत नहीं है।|Pick a tiny test that costs nothing to try now. Nobody needs to pay today.',
  demoDate:'ఉదాహరణ ధర తేదీ|उदाहरण के दाम की तारीख|Example quote date', demoSource:'ఉదాహరణ కోసం పెట్టిన స్థానిక దుకాణం ధర|उदाहरण के लिए रखा गया स्थानीय दुकान का दाम|Fictional local shop quote',
  sourceDetails:'ఉదాహరణ గుర్తింపు సంఖ్య|उदाहरण की पहचान|Example reference',
  askSupplier:'ఇదే ప్రాంతంలో సరఫరాదారిని అడగండి: ఒక్కటికి ధర ఎంత? ఏవి కలిసొస్తాయి? ఎప్పటివరకు ఆ ధర ఉంటుంది?|इसी इलाके के सप्लायर से पूछें: एक का दाम क्या है? क्या-क्या शामिल है? दाम कब तक चलेगा?|Ask a supplier in the same area: What is the price per unit, what does it include, and how long is it valid?',
  startup:'మొదటి ఏర్పాటు|शुरुआती सेटअप|One-time setup', recurring:'ఒక ప్రయత్నానికి|एक ट्रायल का|Per trial cycle',
  fixed:'ఒక్కసారి మొత్తం|एक बार का कुल|Flat amount', each:'ఒక్క యూనిట్‌కు|प्रति इकाई|Per unit',
  assumptions:'మీ ఊహ ధర (₹), కావాలంటే|अपना अनुमान (₹), वैकल्पिक|Your assumption (₹), optional',
  altAmount:'ఊహ ప్రకారం|अनुमान के हिसाब से|If using your assumption',
  assumptionHint:'ఊహ ధర తెలిసిన ఖర్చులో చేరదు.|अनुमान को ज्ञात खर्च में नहीं जोड़ते।|Assumptions don’t count as quoted costs.',
  apply:'లెక్క మళ్లీ చూడండి|फिर से जोड़ें|Recalculate',
  quoteNeeded:'ధర అడగాలి|दाम पूछना बाकी|Quote needed',
  subtotal:'ధర తెలిసిన వాటి మొత్తం|जिनके दाम मिले उनका जोड़|Known quoted subtotal',
  noSubtotal:'ధర లేని వరుసలు ఉన్నాయి. పూర్తి మొత్తం చెప్పలేం.|कुछ दाम बाकी हैं। पूरा खर्च नहीं बता सकते।|Some quotes are missing. No complete total is available.',
  firstCycle:'ఏర్పాటు + మొదటి ప్రయత్నం|सेटअप + पहला ट्रायल|Setup + first trial',
  setupIdli:'పాత్ర / పనిముట్టు|बर्तन या औज़ार|Utensil or tool',
  materialsIdli:'ఒక్క భాగానికి సరుకులు|एक हिस्से की सामग्री|Ingredients per portion',
  packIdli:'ప్యాకింగ్ / తీసుకెళ్లే ఖర్చు|पैकिंग या पहुँचाने का खर्च|Packing or handover',
  setupAlteration:'పనిముట్టు ఏర్పాటు|औज़ार का सेटअप|Tool setup',
  materialsAlteration:'ఒక్క బట్టకు దారం, సామాను|एक कपड़े का धागा और सामान|Thread and supplies per item',
  packAlteration:'తీసుకోవడం / ఇవ్వడం|लेने या देने का खर्च|Collection or handover',
  setupErrands:'సంచి / మొదటి ఏర్పాటు|बैग या शुरुआती सेटअप|Bag or basic setup',
  materialsErrands:'ఒక్క పనికి ప్రయాణం|एक काम का आने-जाने का खर्च|Travel per trip',
  packErrands:'చిన్న అదనపు ఖర్చు|छोटा अतिरिक्त खर्च|Incidental costs',
  setupOwn:'మొదటి పనిముట్టు / ఏర్పాటు|पहला औज़ार या सेटअप|Initial tool or setup',
  materialsOwn:'ఒక్కదానికి సామాను / సమయం ఖర్చు|एक काम की सामग्री या समय का खर्च|Supplies or direct labor per unit',
  packOwn:'ఒక్క ప్రయత్నానికి ఇవ్వడం / ప్రయాణం|एक ट्रायल में देना या यात्रा|Handover or travel per trial',
  fundingPrompt:'ఈ ప్రయత్నానికి మీ దగ్గర నుంచి ఎంత పెట్టగలరు?|इस ट्रायल में अपने पास से कितना लगा सकते हैं?|How much can you put into the trial?',
  fundingIntro:'సున్నా అయినా పర్లేదు. తెలియకపోతే తర్వాత చూద్దాం. ఇంటి ఖర్చు డబ్బు ఇందులో కలపొద్దు.|शून्य भी ठीक है। पता नहीं तो बाद में देखेंगे। घर के खर्च के पैसे इसमें न जोड़ें।|Zero or “not sure” is okay. Leave household money out.',
  cashUnknown:'ఇంకా తెలియదు / తర్వాత|पता नहीं / बाद में|Not sure / skip', cashZero:'₹0 పెట్టగలను|₹0 लगा सकता/सकती हूँ|I can put in ₹0', cashPositive:'ఒక మొత్తం రాస్తాను|एक रकम बताऊँगा/बताऊँगी|I’ll enter an amount',
  cashLabel:'వ్యాపారానికి మాత్రమే పెట్టగల మొత్తం (₹)|सिर्फ़ काम के लिए उपलब्ध रकम (₹)|Business-only amount (₹)',
  compare:'ఈ ఉదాహరణతో పోల్చండి|इस उदाहरण से तुलना करें|Compare with the practice total',
  noCompare:'మీ మొత్తం తెలియనప్పుడు డబ్బు లోటు లెక్కించం.|आपकी रकम पता न हो तो कमी नहीं निकालेंगे।|No funding gap is calculated without an amount.',
  gap:'ఈ కల్పిత ఉదాహరణలో ఇంకా కావాల్సింది|इस काल्पनिक उदाहरण में बाकी रकम|Still needed in this practice scenario',
  notAdvice:'ఇది అప్పు తీసుకోమన్న మాట కాదు. ముందుగా తక్కువ ఖర్చు మార్గం ఉందో చూడండి.|यह उधार लेने की सलाह नहीं है। पहले कम खर्च वाला रास्ता देखें।|This is not borrowing advice. First look for a smaller, cheaper test.',
  skipNext:'ధర తెలియని వాటికి మీరు పని చేసే ప్రాంతంలో అడగండి. అప్పటివరకు కొనాల్సిన అవసరం లేదు.|जिनके दाम नहीं मिले, अपने काम के इलाके में पूछें। तब तक खरीदना ज़रूरी नहीं।|Get quotes for missing items in your operating locality. Wait before buying.',
  editPlace:'ప్రాంతం / కొనేవాళ్లు మార్చండి|इलाका या खरीदार बदलें|Edit place and buyer',
  scope:'అమ్మే లేదా పని చేసే ప్రాంతం, లేదా పని ఆలోచన మారితే ధరలు, డబ్బు పోలిక తొలగుతాయి.|बेचने की जगह, काम की जगह या आइडिया बदलने पर दाम और पैसों की तुलना हट जाएगी।|Changing either locality or the business idea clears quotes and the funding comparison.',
  empty:'ఉదాహరణ కోసం కొన్ని మాటలు రాయండి.|उदाहरण के लिए कुछ शब्द लिखें।|Enter a short fictional example.',
  invalid:'₹ మొత్తాన్ని సరిగ్గా రాయండి (ఉదా: 150 లేదా 150.50).|रकम सही लिखें (जैसे 150 या 150.50)।|Enter a valid rupee amount, like 150 or 150.50.',
  unavailable:'ఖర్చు లెక్క పనిచేయడం లేదు. ఫైళ్లు ఒకే ఫోల్డర్‌లో ఉన్నాయో చూడండి.|खर्च की गणना अभी नहीं चल रही। देखें सभी फ़ाइलें एक ही फ़ोल्डर में हैं।|Cost calculation is unavailable. Check that all release files are in the same folder.',
  dated:'ఇది కల్పిత సాధన. నిజమైన స్థానిక ధరలకు ఈ ఉదాహరణ వాడొద్దు.|यह काल्पनिक अभ्यास है। इसे असली स्थानीय दाम न समझें।|This is a fictional practice scenario, not a source of local prices.',
};
const locales=['te','hi','en'], names={te:'తెలుగు',hi:'हिन्दी',en:'English'};
const T=k=>lines[k]?.split('|')[locales.indexOf(s.lang)]??k;
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
const sampleDay='2026-12-18', estimateDay='2026-12-20';
const areas=['gachibowli','markapur','another','unknown'];
const ideas=['help','idli','alteration','errands','own'];
const abilities=['skip','kitchen','tools','travel'];
const stages=['place','idea','operations','costs','funding'];
const fields={
  idli:['setupIdli','materialsIdli','packIdli'],
  alteration:['setupAlteration','materialsAlteration','packAlteration'],
  errands:['setupErrands','materialsErrands','packErrands'],
  own:['setupOwn','materialsOwn','packOwn'],
};
// Separate expressly fictional, exact-locality fixture amounts; never market or fetched data.
const samplePrices={
  gachibowli:{idli:[68000,1700,3500],alteration:[46000,2600,0],errands:[35000,3100,8500],own:[60000,1500,null]},
  markapur:{idli:[50000,1300,2500],alteration:[34000,1900,0],errands:[27000,2200,6500],own:[45000,1200,null]},
};
function initial(lang='te') {
  return {lang,step:0,locality:'unknown',opArea:'same',otherPlace:'',otherOperation:'',buyer:'',need:'',currentWay:'',channel:'pickup',
    idea:'help',ownIdea:'',ability:'skip',time:'later',units:3,sample:false,edits:{},
    cashMode:'',cashAmount:'',compare:false,error:''};
}
let s=initial();
const money=p=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:p%100?2:0,maximumFractionDigits:2}).format(p/100);
const paise=v=>{
  const q=v.trim().replace(/[\u0966-\u096F\u0C66-\u0C6F]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)<0x0C66?0x0966:0x0C66)));
  if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(q))return null;
  const [a,b='']=q.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));
};
const makeOpts=(keys,current)=>keys.map(k=>'<option value="'+E(k)+'" '+(k===current?'selected':'')+'>'+E(T(k))+'</option>').join('');
const label=(id,key,child,extra='')=>'<div class="field '+extra+'"><label for="'+id+'">'+E(T(key))+'</label>'+child+'</div>';
const select=(id,key,keys,current)=>label(id,key,'<select id="'+id+'">'+makeOpts(keys,current)+'</select>');
const input=(id,key,val,placeholder='',attrs='')=>label(id,key,'<input id="'+id+'" value="'+E(val)+'" placeholder="'+E(placeholder)+'" autocomplete="off" '+attrs+'>');
const note=(key,cls='callout')=>'<p class="'+cls+'">'+E(T(key))+'</p>';
const button=(action,key,primary=false)=>'<button type="button" data-action="'+action+'"'+(primary?' class="primary"':'')+'>'+E(T(key))+'</button>';
const submit=key=>'<button class="primary" type="submit" data-action="next">'+E(T(key))+'</button>';
const actions=(...els)=>'<div class="actions">'+els.join('')+'</div>';
const head=(title,help)=>'<h2 id="step-title" tabindex="-1">'+E(T(title))+'</h2><p class="hint">'+E(T(help))+'</p>';
const ideaName=()=>s.idea==='own'&&s.ownIdea?s.ownIdea:T(s.idea);
const record=(key,val)=>'<div><dt>'+E(T(key))+':</dt> <dd>'+E(val)+'</dd></div>';
const effectiveArea=()=>s.opArea==='same'?s.locality:s.opArea;
const namedArea=(which)=>which==='selling'?(s.locality==='another'&&s.otherPlace?s.otherPlace:T(s.locality)):
  (effectiveArea()==='another'?(s.opArea==='same'?s.otherPlace:s.otherOperation)||T('another'):T(effectiveArea()));
const hasSampleArea=()=>Object.hasOwn(samplePrices,effectiveArea());
const setCleanCash=()=>{s.cashMode='';s.cashAmount='';s.compare=false;};
const resetCosts=()=>{s.edits={};s.sample=false;setCleanCash();};
function discover() {
 return head('localPrompt','localIntro')+'<form id="discovery"><div class="fields">'+select('locality','locality',areas,s.locality)+
 select('opArea','operate',['same',...areas],s.opArea)+
 '<div id="other-place-row" '+(s.locality==='another'?'':'hidden')+'>'+input('otherPlace','otherPlace',s.otherPlace,'','maxlength="70"')+'</div>'+
 '<div id="other-operation-row" '+(s.opArea==='another'?'':'hidden')+'>'+input('otherOperation','otherOperation',s.otherOperation,'','maxlength="70"')+'</div>'+
 input('buyer','buyer',s.buyer,T('buyerHint'),'required maxlength="80"')+input('need','need',s.need,T('needHint'),'required maxlength="100"')+
 input('currentWay','currentWay',s.currentWay,T('currentWayHint'),'maxlength="80"')+select('channel','channel',['pickup','nearby','delivery'],s.channel)+
 '</div>'+note('scope','small hint')+actions(submit('next'))+'</form>';
}
function idea() {
 const lead={kitchen:'idli',tools:'alteration',travel:'errands'}[s.ability];
 const picks=['idli','alteration','errands'].sort((a,b)=>Number(b===lead)-Number(a===lead));
 const helper='<section id="idea-helper" '+(s.idea==='help'?'':'hidden')+'>'+note('ideaExamples','hint small')+
 (lead?'<p class="callout">'+E(T('tryAngle'))+' <strong>'+E(T(lead))+'</strong></p>':'')+
 '<div class="cost-rows">'+picks.map(k=>'<div class="mini"><h3>'+E(T(k))+'</h3><p>'+E(T({idli:'tryIdli',alteration:'tryAlteration',errands:'tryErrands'}[k]))+'</p>'+button('choose-'+k,k)+'</div>').join('')+'</div></section>';
 return head('ideaPrompt','ideaIntro')+'<form id="ideaForm"><div class="fields">'+select('idea','idea',ideas,s.idea)+
 select('time','time',['thirty','sixty','later'],s.time)+select('ability','ability',abilities,s.ability)+
 '<div id="own-idea-row" '+(s.idea==='own'?'':'hidden')+'>'+input('ownIdea','ownLabel',s.ownIdea,'','maxlength="60"')+'</div>'+
 '</div>'+helper+actions(button('back','back'),submit('next'))+'</form>';
}
function operations() {
 return head('planPrompt','hypothesis')+'<div class="two"><section class="mini"><h3>'+E(T('idea'))+'</h3><dl class="record">'+
 record('idea',ideaName())+record('locality',namedArea('selling'))+record('operate',namedArea('operating'))+record('channel',T(s.channel))+record('time',T(s.time))+(s.ability!=='skip'?record('ability',T(s.ability)):'')+
 '</dl></section><section class="mini"><h3>'+E(T('howRun'))+'</h3><p>'+E(T(s.idea+'Run'))+'</p></section></div>'+
 '<div class="callout" data-first-customer><h3>'+E(T('whoAsk'))+'</h3><dl class="record">'+record('buyerAsk',s.buyer)+record('needAsk',s.need)+
 (s.currentWay?record('currentWay',s.currentWay):'')+'</dl><p>'+E(T(s.channel+'Action'))+'</p><p>'+E(T('compareNow'))+
 '</p><p>'+E(T('ask'))+'</p><p>'+E(T('planAction'))+'</p><p>'+E(T('failure'))+'</p></div>'+
 '<form id="operations">'+input('units','units',s.units,'','type="number" min="1" max="30" step="1" required aria-describedby="units-hint"')+
 '<p id="units-hint" class="hint small">'+E(T('unitsHint'))+'</p>'+actions(button('back','back'),'<button class="primary" type="submit" data-action="costs">'+E(T('costs'))+'</button>')+'</form>';
}
function rows() {
 const area=effectiveArea(), prices=s.sample?samplePrices[area]?.[s.idea]:null;
 return ['setup','materials','handover'].map((id,i)=>{
   const local=prices?.[i],basis=i===1?'per_unit':'fixed';
   return {id,phase:i===0?'startup':'recurring',basis,manualUnitPaise:s.edits[id]??null,
      quotes:local==null?[]:[{localityId:area,asOf:sampleDay,validThrough:estimateDay,basis,
        unitPaise:local,synthetic:true,sourceType:'primary_quote',sourceRef:'fixture-'+area+'-'+s.idea+'-'+id}]};
 });
}
function getEstimate() {
 const engine=globalThis.FounderEstimate;
 if(typeof engine?.estimate!=='function') return null;
 try {return engine.estimate({localityId:effectiveArea(),units:s.units,asOf:estimateDay,rows:rows()});}
 catch{return null;}
}
function costs() {
 const estimate=getEstimate();
 const items=rows().map((r,i)=>{
   const item=estimate?.rows.find(x=>x.id===r.id),q=r.quotes[0],tag=r.basis==='fixed'?'fixed':'each';
   const quote=q? '<div data-quote data-evidence-kind="fictional" data-evidence-place="'+E(q.localityId)+'" data-evidence-as-of="'+E(q.asOf)+'" data-evidence-ref="'+E(q.sourceRef)+'"><strong>'+E(T('demoSource'))+'</strong><dl class="record">'+record('operate',T(q.localityId))+record('demoDate',q.asOf)+record('validDate',q.validThrough)+record(tag,money(q.unitPaise))+'</dl><details><summary>'+E(T('sourceDetails'))+'</summary><span class="small hint">'+E(q.sourceRef)+'</span></details></div>':'';
   const quoted=item?.status==='priced'&&item.knownPaise!=null;
   const val=r.manualUnitPaise==null?'':String(r.manualUnitPaise/100);
   return '<section class="mini" data-row="'+r.id+'"><h3>'+E(T(fields[s.idea][i]))+'</h3><span class="unit">'+E(T(r.phase)+' · '+T(tag))+'</span>'+
    quote+'<p class="row-total">'+(quoted?E(money(item.knownPaise)):E(T('quoteNeeded')))+
    '</p>'+label('edit-'+r.id,'assumptions','<input id="edit-'+r.id+'" data-manual="'+r.id+'" inputmode="decimal" autocomplete="off" maxlength="9" value="'+E(val)+'">')+
    (item?.scenarioPaise!=null?'<p class="small hint" data-evidence-kind="assumption">'+E(T('altAmount')+': '+money(item.scenarioPaise))+'</p>':'')+'</section>';
 }).join('');
 const total=(name,amount)=>'<section class="mini" data-known="'+name+'"><h3>'+E(T(name))+'</h3><p class="small hint">'+E(T('subtotal'))+'</p><strong>'+E(amount==null?T('quoteNeeded'):money(amount))+'</strong></section>';
 return head('costsPrompt','costsIntro')+'<p><strong>'+E(T('operate')+': '+namedArea('operating'))+'</strong> · '+E(ideaName())+' · '+E(T('units'))+' '+E(s.units)+' · '+E(T('practiceDate')+': '+estimateDay)+'</p>'+
 (!hasSampleArea()?note('missingLocal'):actions(button(s.sample?'clear-sample':'sample',s.sample?'clearSample':'sample')))+
 '<form id="costForm"><div class="cost-rows">'+items+'</div>'+note('assumptionHint','small hint')+
 '<div class="two">'+total('startup',estimate?.startupKnownPaise)+total('recurring',estimate?.recurringKnownPaise)+'</div>'+
 (estimate?.status==='complete'&&estimate.firstCyclePaise!=null?'<p class="callout" data-status="complete" data-estimate-status="complete">'+E(T('firstCycle')+': '+money(estimate.firstCyclePaise))+'</p>':
 '<p class="callout warn" data-status="incomplete" data-estimate-status="'+(estimate?.startupKnownPaise!=null||estimate?.recurringKnownPaise!=null?'partial':'unknown')+'">'+E(T(estimate?'noSubtotal':'unavailable'))+'</p>')+
 note('askSupplier','small hint')+actions(button('back','back'),'<button type="submit" name="recalculate" data-action="apply">'+E(T('apply'))+'</button>',button('funding','funding',true))+'</form>';
}
function funding() {
 const e=getEstimate(), complete=e?.status==='complete'&&e.firstCyclePaise!=null;
 const amount=s.cashMode==='zero'?0:s.cashMode==='positive'?paise(s.cashAmount):null;
 const gap=s.compare&&complete?globalThis.FounderEstimate.fundingGap({estimate:e,optedIn:true,cashPaise:amount}):null;
 return head('fundingPrompt','fundingIntro')+
 '<section data-funding-state="'+E(s.cashMode||'none')+'">'+
 (complete?'<p class="callout">'+E(T('firstCycle')+': '+money(e.firstCyclePaise))+'</p>':note('noSubtotal','callout warn'))+
 actions(button('cash-unknown','cashUnknown'),button('cash-zero','cashZero'),button('cash-positive','cashPositive'))+
 ((s.cashMode==='positive'||s.cashMode==='zero')?'<form id="cashForm">'+
 (s.cashMode==='positive'?input('cashAmount','cashLabel',s.cashAmount,'','inputmode="decimal" autocomplete="off" maxlength="9" required'):
 '<p class="small" data-funds="zero">'+E(T('cashZero'))+'</p>')+
 actions('<button class="primary" type="submit" data-action="compare">'+E(T('compare'))+'</button>')+'</form>':'')+
 (s.cashMode==='unknown'?note('noCompare'):Number.isSafeInteger(gap)?
 '<div class="callout" data-gap><strong>'+E(T('gap')+': '+money(gap))+'</strong><p>'+E(T('notAdvice'))+'</p></div>':'')+
 note('skipNext','small hint')+note('noFunds','small hint')+'</section>'+actions(button('back','back'),button('restart','restart'));
}
const renderStep=[discover,idea,operations,costs,funding];
function render(focus=false) {
 document.documentElement.lang=s.lang;document.title='SahayakAI | '+T('hero');
 $('app').innerHTML='<header class="top"><div class="wrap top-inner"><p class="brand"><span class="brand-mark" aria-hidden="true">S</span>SahayakAI</p>'+
 '<label class="locale" for="language">'+E(T('language'))+' <select id="language">'+locales.map(k=>'<option value="'+k+'" lang="'+k+'" '+(s.lang===k?'selected':'')+'>'+E(names[k])+'</option>').join('')+'</select></label></div></header>'+
 '<section class="hero"><div class="wrap"><p class="kicker">'+E(T('lab'))+'</p><h1>'+E(T('hero'))+'</h1><p>'+E(T('intro'))+'</p></div></section>'+
 '<main class="wrap"><ol class="steps" aria-label="'+E(T('operations'))+'">'+stages.map((k,i)=>'<li'+(s.step===i?' aria-current="step"':'')+
 '><span class="dot" aria-hidden="true">'+(i+1)+'</span>'+E(T(k))+'</li>').join('')+'</ol><article class="card'+(s.step===3?'':' narrow')+'" data-step="'+stages[s.step]+'">'+
 renderStep[s.step]()+ (s.error?'<p id="inline-error" class="callout warn" role="alert" tabindex="-1">'+E(T('invalid'))+'</p>':'')+'</article>'+
 '<footer class="footer small"><p>'+E(T('privacy'))+'</p>'+ (s.step>0?button('place','editPlace'):'')+'</footer></main>';
 if(focus)($('inline-error')||$('step-title'))?.focus();
}
function readDiscover() {
  const newPlace=$('locality').value,newOperating=$('opArea').value;
  const placeText=newPlace==='another'?$('otherPlace').value.trim():'';
  const workText=newOperating==='another'?$('otherOperation').value.trim():'';
  if(newPlace!==s.locality||newOperating!==s.opArea||placeText!==s.otherPlace||workText!==s.otherOperation)resetCosts();
  s.locality=newPlace;s.opArea=newOperating;s.otherPlace=placeText;s.otherOperation=workText;s.buyer=$('buyer').value.trim();s.need=$('need').value.trim();s.currentWay=$('currentWay').value.trim();s.channel=$('channel').value;
}
function readIdea() {
  const next=$('idea').value,own=$('ownIdea').value.trim();
  if(next!==s.idea||(next==='own'&&own!==s.ownIdea))resetCosts();
  s.idea=next;s.ownIdea=own;s.time=$('time').value;s.ability=$('ability').value;
}
function readCosts() {
  const edits={};
  for(const e of document.querySelectorAll('[data-manual]')){
    const v=e.value.trim();
    if(!v) continue;
    const cost=paise(v);
    if(cost===null){s.error='invalid';$('announcement').textContent=T('invalid');e.setCustomValidity(T('invalid'));e.reportValidity();return false;}
    edits[e.dataset.manual]=cost;
  }
  if(JSON.stringify(edits)!==JSON.stringify(s.edits))setCleanCash();
  s.edits=edits;s.error='';
  return true;
}
document.addEventListener('input',e=>{if(e.target.matches('[data-manual],#cashAmount,#buyer,#need,#ownIdea,#otherPlace,#otherOperation')) e.target.setCustomValidity('');});
document.addEventListener('change',e=>{
 if(e.target.id==='locality'){$('other-place-row').hidden=e.target.value!=='another';return;}
 if(e.target.id==='opArea'){$('other-operation-row').hidden=e.target.value!=='another';return;}
 if(e.target.id==='idea'){
   e.target.setCustomValidity('');
   $('own-idea-row').hidden=e.target.value!=='own';$('idea-helper').hidden=e.target.value!=='help';return;
 }
 if(e.target.id==='ability'&&$('idea').value==='help'){readIdea();render();$('ability').focus();return;}
 if(e.target.id!=='language')return;
 if(s.step===0)readDiscover();
 if(s.step===1)readIdea();
 if(s.step===2&&$('units').checkValidity()){const n=Number($('units').value);if(n!==s.units)setCleanCash();s.units=n;}
 if(s.step===3&&!readCosts())return;
 if(s.step===4&&$('cashAmount'))s.cashAmount=$('cashAmount').value;
 s.lang=locales.includes(e.target.value)?e.target.value:'te'; render(); $('language').focus();
});
document.addEventListener('submit',e=>{
  e.preventDefault();
  if(e.target.id==='discovery'){
    const used=[$('buyer'),$('need')];
    if($('locality').value==='another')used.push($('otherPlace'));
    if($('opArea').value==='another')used.push($('otherOperation'));
    const empty=used.find(el=>!el.value.trim());
    if(empty){empty.setCustomValidity(T('empty'));empty.reportValidity();return;}
    readDiscover();s.step=1;
  }
  else if(e.target.id==='ideaForm'){
    const picker=$('idea');
    if(picker.value==='help'){picker.setCustomValidity(T('chooseRecorded'));picker.reportValidity();return;}
    if(picker.value==='own'&&!$('ownIdea').value.trim()){
      $('ownIdea').setCustomValidity(T('empty'));$('ownIdea').reportValidity();return;
    }
    readIdea();s.step=2;
  }
  else if(e.target.id==='operations'){const n=Number($('units').value);if(n!==s.units)setCleanCash();s.units=n;s.step=3;}
  else if(e.target.id==='costForm'){if(!readCosts())return;}
  else if(e.target.id==='cashForm'){
    if(s.cashMode==='positive'){
      const el=$('cashAmount'), c=paise(el.value);
      if(c===null||c<=0){el.setCustomValidity(T('invalid'));el.reportValidity();return;}
      s.cashAmount=el.value;
    }
    s.compare=true;
  }else return;
  s.error='';render(true);
});
document.addEventListener('click',e=>{
 const btn=e.target.closest('button[type=button][data-action]');if(!btn)return;
 const a=btn.dataset.action;
 if(a==='place'){s.step=0;}
 else if(a==='back'){s.step=Math.max(0,s.step-1);}
 else if(a==='restart'){s=initial(s.lang);}
 else if(a.startsWith('choose-')&&s.step===1){
   const key=a.slice(7); if(!['idli','alteration','errands'].includes(key))return;
   $('idea').value=key;readIdea();render();$('idea').focus();return;
 }
 else if(a==='sample'||a==='clear-sample'){
   if(!hasSampleArea()||!readCosts())return;
   s.sample=a==='sample';setCleanCash();
 }else if(a==='funding'){
   if(!readCosts())return;
   s.step=4;
 }else if(a.startsWith('cash-')){
   s.cashMode=a.slice(5);s.cashAmount='';s.compare=false;
 }else return;
 s.error='';render(true);
 if(a==='cash-positive')$('cashAmount')?.focus();
});
window.addEventListener('pageshow',e=>{if(e.persisted){s=initial(s.lang);render(true);}});
render();
})();
