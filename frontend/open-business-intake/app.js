/* Offline practice skin for a replaceable intake adapter. User text never enters HTML. */
'use strict';
(() => {
  const locales = ['te', 'hi', 'en'];
  const copy = {
    language: ['భాష', 'भाषा', 'Language'],
    kicker: ['వ్యాపార సాధన', 'कारोबार का अभ्यास', 'Business practice'],
    hero: ['మీ ఆలోచనతో మొదలుపెట్టండి.', 'अपने आइडिया से शुरू करें।', 'Start with your idea.'],
    heroText: ['పెద్ద ప్రణాళిక అవసరం లేదు. మీరు అనుకుంటున్న పని గురించి మీ మాటల్లో చెప్పండి.', 'बड़ा प्लान ज़रूरी नहीं है। जो काम सोच रहे हैं, अपने शब्दों में बताइए।', 'You don’t need a full plan. Tell us what you have in mind, in your own words.'],
    demo: ['ఆఫ్‌లైన్ సాధన', 'बिना इंटरनेट का अभ्यास', 'Offline practice'],
    businessTitle: ['ఏ వ్యాపారం చేయాలని అనుకుంటున్నారు?', 'आप कौन-सा कारोबार सोच रहे हैं?', 'What business are you thinking about?'],
    businessHelp: ['ఒక వాక్యం చాలు. జాబితాలో ఏదీ ఎంచుకోవాల్సిన పని లేదు.', 'एक वाक्य काफ़ी है। किसी सूची से चुनना ज़रूरी नहीं।', 'One sentence is enough. You don’t need to select an example.'],
    businessPlaceholder: ['ఉదా: మా ఊరిలో టీ బండి పెట్టాలనుకుంటున్నాను', 'जैसे: मैं अपने इलाके में चाय की दुकान शुरू करना चाहता हूँ', 'For example: I want to start a small tea stall'],
    askBusiness: ['మీ వ్యాపారం గురించి అడగండి', 'अपने कारोबार के बारे में पूछें', 'Ask about your business'],
    optionalDetails: ['మీ ప్రశ్న, ప్రాంతం లేదా కొనేవాళ్ల గురించి చెప్పండి (ఐచ్ఛికం)', 'अपना सवाल, इलाका या ग्राहक बताएँ (ज़रूरी नहीं)', 'Add your own question, area or buyer group (optional)'],
    locality: ['ఏ ప్రాంతంలో?', 'किस इलाके में?', 'Which area?'],
    localityPlaceholder: ['ఊరు లేదా మార్కెట్ చాలు', 'सिर्फ़ कस्बा या बाज़ार', 'Town or market only'],
    sellingLocality: ['అమ్మే లేదా ఇచ్చే ప్రాంతం (తెలిస్తే)', 'बेचने या सौंपने का इलाका (पता हो तो)', 'Selling or handover locality (if known)'],
    operatingLocality: ['మీరు పని చేసే ప్రాంతం (తెలిస్తే)', 'काम करने का इलाका (पता हो तो)', 'Operating locality (if known)'],
    operationsOpen: ['పని ఎలా నడుస్తుందో సాధన చూడండి', 'देखें काम कैसे चलेगा', 'Rehearse how the business would work'],
    operationsHint: ['ఇది సాధన మాత్రమే. ఆర్డర్, డెలివరీ లేదా చెల్లింపు పూర్తయినట్టు కాదు.', 'यह सिर्फ़ अभ्यास है। कोई ऑर्डर, डिलीवरी या भुगतान पूरा नहीं माना जाता।', 'A rehearsal only. Nothing is ordered, handed over, or paid.'],
    customerPractice: ['మొదటి కొనేవాళ్లతో సాధన చూడండి', 'पहले खरीदार का अभ्यास खोलें', 'Open the first-customer practice'],
    buyer: ['ఎవరు కొనవచ్చు?', 'कौन खरीद सकता है?', 'Who might buy?'],
    buyerPlaceholder: ['ఒక వర్గం, పేరు కాదు', 'ग्राहकों का समूह, नाम नहीं', 'A group, not a person’s name'],
    initialQuestion: ['మీకు ఇప్పుడేం తెలుసుకోవాలి?', 'अभी आप क्या जानना चाहते हैं?', 'What would you like to ask?'],
    examples: ['ఉదాహరణలు చూడండి', 'उदाहरण देखें', 'See examples'],
    yourWords: ['మీరు చెప్పింది', 'आपने लिखा', 'Your words'],
    yourQuestion: ['మీ ప్రశ్న', 'आपका सवाल', 'Your question'],
    practiceReply: ['సాధన కోసం', 'अभ्यास के लिए', 'For practice'],
    nextAction: ['ఇప్పుడు చేయగల చిన్న పని', 'अभी करने लायक छोटा काम', 'One thing to try next'],
    useAnswer: ['ఈ జవాబు వాడండి', 'यह जवाब इस्तेमाल करें', 'Use this answer'],
    askFollowup: ['మీ ప్రశ్న అడగండి', 'अपना सवाल पूछें', 'Ask your question'],
    skip: ['ఇప్పటికి వదిలేయండి', 'अभी छोड़ें', 'Skip for now'],
    reset: ['మళ్లీ మొదలుపెట్టండి', 'फिर से शुरू करें', 'Start over'],
    privacy: ['సాధనకు కల్పిత ఉదాహరణలే వాడండి. పేర్లు, ఫోన్ నంబర్లు, పూర్తి చిరునామాలు పెట్టొద్దు.', 'अभ्यास के लिए काल्पनिक उदाहरण इस्तेमाल करें। नाम, फ़ोन नंबर या पूरा पता न लिखें।', 'Use fictional examples only. Leave out names, phone numbers and exact addresses.'],
    boundary: ['ఈ పేజీ ఇంటర్నెట్‌కి ఏమీ పంపదు. ఇది ప్రత్యక్ష సలహా కాదు. పేజీని మూసినా, మళ్లీ తెరిచినా వివరాలు పోతాయి.', 'यह पेज कुछ भी इंटरनेट पर नहीं भेजता। यह असली सलाह नहीं है। पेज बंद या रीफ़्रेश करने पर जानकारी मिट जाती है।', 'This page sends nothing online. It is not live advice. Closing or refreshing clears what you enter.'],
    typeIdea: ['మీ వ్యాపార ఆలోచన లేదా ప్రశ్న రాయండి.', 'अपना कारोबारी आइडिया या सवाल लिखें।', 'Enter a business idea or question.'],
    typeFollowup: ['మీ జవాబు లేదా ప్రశ్న రాయండి.', 'अपना जवाब या सवाल लिखें।', 'Enter an answer or your own question.'],
    alreadyTyped: ['మీ ఆలోచన అక్కడే ఉంది. మార్చాలంటే ఆ పెట్టెలో మార్చండి.', 'आपने अपना आइडिया लिखा है। बदलना हो तो उसी जगह लिखें।', 'Your idea is already there. Edit it in the box if you want to change it.'],
    idleReady: ['మొదట ఒక పని ప్రయత్నించండి', 'पहले एक छोटा कदम आज़माएँ', 'Try one small next step'],
    clarifyTitle: ['ముందు ఒక విషయం తెలుసుకుందాం', 'पहले एक बात साफ़ करें', 'One thing to clarify'],
    evidenceTitle: ['ఇక్కడ ఆ విషయం నిర్ధారించలేం', 'यह बात यहाँ पक्की नहीं कर सकते', 'This needs evidence outside the demo'],
    scopeTitle: ['ఈ సాధన ఇక్కడ ఆగుతుంది', 'इस सवाल पर अभ्यास यहीं रुकता है', 'This practice can’t help with that'],
    unavailableTitle: ['సాధన తెరవలేకపోయాం', 'अभ्यास नहीं खुल पाया', 'This practice could not load'],
    unavailableBody: ['ఫైళ్లన్నీ ఒకే ఫోల్డర్‌లో ఉన్నాయో చూసి మళ్లీ తెరవండి.', 'सारी फ़ाइलें एक ही फ़ोल्डर में रखकर पेज दोबारा खोलें।', 'Keep the demo files together in the extracted folder and reopen this page.'],
    planningNote: ['ఇది ఆన్‌లైన్ సమాధానం కాదు. కొనేవాళ్లు ఉన్నారన్న నిర్ధారణ కూడా కాదు.', 'यह ऑनलाइन जवाब या ग्राहकों की माँग का प्रमाण नहीं है।', 'This is an offline practice step, not evidence of customer demand.'],
    evidenceNote: ['ఈ పేజీలో తాజా రేట్లు, కార్యాలయాలు, నిబంధనలు లేదా అర్హతను చూసే సదుపాయం లేదు.', 'इस पेज पर ताज़ा दाम, दफ़्तर, नियम या पात्रता जाँचने की सुविधा नहीं है।', 'This page cannot check current prices, offices, rules or eligibility.'],
    scopeNote: ['రోజువారీ, సురక్షితమైన వ్యాపార ప్రశ్నతో మళ్లీ ప్రయత్నించండి.', 'किसी साधारण और सुरक्षित कारोबारी सवाल से दोबारा कोशिश करें।', 'Try an ordinary, safe business question instead.'],
    privacyNote: ['వ్యక్తిగత వివరాలున్న పెట్టెను ఖాళీ చేశాం. పేరు లేకుండా ఒక వర్గం లేదా ప్రాంతం చాలు.', 'निजी जानकारी वाला हिस्सा हटा दिया है। सिर्फ़ ग्राहक का प्रकार या इलाका लिखें।', 'The field with personal details was cleared. A general buyer group or area is enough.'],
    clarifyFollowup: ['జవాబు రాయండి లేదా మీకున్న ప్రశ్న అడగండి', 'जवाब लिखें या अपना सवाल पूछें', 'Answer here or ask your own question'],
    askMore: ['ఇంకేం తెలుసుకోవాలనుకుంటున్నారు?', 'और क्या जानना चाहते हैं?', 'What else would you like to ask?'],
    skipped: ['ఆ వివరాన్ని ఇప్పటికి వదిలేశాం. తెలిసినట్టు ఊహించం.', 'अभी यह जानकारी छोड़ दी है। हम इसे मानकर नहीं चलेंगे।', 'We’ll leave that detail open rather than guess.'],
    brainstorm: ['డబ్బు పెట్టకముందు, కొనేవాళ్లలో ఒక వర్గాన్ని ఎంచుకుని వాళ్లు ఇప్పుడు ఏది వాడుతున్నారో అడగండి.', 'पैसा लगाने से पहले, एक तरह के ग्राहक से पूछिए कि वे आज किस विकल्प का इस्तेमाल करते हैं।', 'Before spending, choose a buyer group and ask what they use today.'],
    noInfo: ['ఈసారి మీ మాటలు చూపించడం లేదు.', 'इस बार आपका लिखा नहीं दिखाया जा रहा।', 'Your input is not shown for this turn.'],
    cueAskBuyer: ['కొనొచ్చని మీరు అనుకునే ఒక గుంపు చెప్పండి. ఎవరి పేరూ అవసరం లేదు.', 'एक ऐसा समूह बताइए जो खरीद सकता है। किसी का नाम ज़रूरी नहीं।', 'Name one group that might buy. No one’s name is needed.'],
    cueNoSpend: ['డబ్బు పెట్టకుండా, ఒక కల్పిత కొనేవారికి ఏం ఇస్తారో కాగితం మీద సాధన చేయండి.', 'बिना खर्च किए, कागज़ पर एक काल्पनिक खरीदार के लिए अपना काम आज़माएँ।', 'Try one paper rehearsal for an imaginary buyer. Don’t spend anything for it.'],
    cueMissingCost: ['ఒక్క ఖర్చు ఎంచుకోండి. ఎన్ని, ఏ యూనిట్, ఎక్కడికి, పన్ను–రవాణాతో ఎంత అన్నది తెలుసుకోవాలి. ఇక్కడ ఏ కోట్‌నూ నిర్ధారించలేదు.', 'एक खर्च चुनें और उसकी मात्रा, इकाई, पहुँचाने की जगह और कर-ढुलाई समेत दाम पता करें। यहाँ किसी कोटेशन की पुष्टि नहीं हुई है।', 'Check one cost for the exact unit, quantity, and delivery area, including tax and transport. No quote has been verified here.'],
    cueReview: ['సాధన కొనసాగించే ముందు ఈ మార్పు చూడండి:', 'अभ्यास आगे बढ़ाने से पहले ये बदलाव देखें:', 'Review what changed before continuing the rehearsal:'],
    cueReviewed: ['మార్పు చూసాను', 'बदलाव देख लिए', 'I reviewed the change'],
    cue_offerKey: ['మీ వ్యాపార ఆలోచన', 'आपके काम का आइडिया', 'business idea'],
    cue_buyerKey: ['కొనేవాళ్ల గుంపు', 'खरीदारों का समूह', 'likely buyers'],
    cue_sellingKey: ['అమ్మే లేదా ఇచ్చే ప్రాంతం', 'बेचने या सौंपने का इलाका', 'selling or handover locality'],
    cue_operatingKey: ['మీరు పని చేసే ప్రాంతం', 'काम करने का इलाका', 'operating locality'],
    estimatePractice: ['ఖర్చు అంచనా వేసి చూడండి', 'खर्च का अनुमान लगाकर देखें', 'Rehearse an estimate'],
    estimateHint: ['ఇదే భాషలో కొత్త ట్యాబ్‌లో సాధన మొదలవుతుంది. మీరు రాసినవి అక్కడికి వెళ్లవు.', 'नए टैब में अभ्यास इसी भाषा में शुरू होगा। आपका लिखा कुछ भी वहाँ नहीं जाएगा।', 'Starts a fresh practice in a new tab in this language. None of your entries carry over.'],
    quoteTools: ['రెండు కల్పిత ధరల్ని పోల్చడం', 'दो काल्पनिक दामों की तुलना', 'Compare two fictional quotes'],
    quotePractice: ['ధర వివరాల సాధన తెరవండి', 'कोटेशन का अभ्यास खोलें', 'Open the quote practice'],
    quoteNewTab: ['ఇదే భాషలో కొత్త ట్యాబ్ తెరుచుకుంటుంది. మీరు రాసినవి అక్కడికి వెళ్లవు.', 'नया टैब इसी भाषा में खुलेगा। आपका लिखा कुछ भी वहाँ नहीं जाएगा।', 'Opens in a new tab in this language. None of your entries carry over.'],
    useAsNewQuestion: ['కొత్త ప్రశ్నగా అడగండి', 'इसे नए सवाल की तरह पूछें', 'Use as a new question'],
    clarificationPracticeHint: ['కావాలంటే ఒక సాధన ఎంచుకోండి. లేదా మీ మాటల్లో చెప్పండి.', 'चाहें तो एक अभ्यास चुनें। या अपनी बात अपने शब्दों में बताएँ।', 'Choose a practice if it helps, or tell me in your own words.'],
    clarificationBuyer: ['మొదటి కొనుగోలుదారు', 'पहला ग्राहक', 'Find a first buyer'],
    clarificationRate: ['స్థానిక ధర గురించి ఏం చూడాలి?', 'इलाके के दाम के लिए क्या देखें?', 'What to check for a local price'],
    clarificationBuyerChosen: ['మీరు ఎంచుకున్న సాధన: మొదటి కొనుగోలుదారు.', 'आपका चुना अभ्यास: पहला ग्राहक।', 'Your choice: first-buyer practice.'],
    clarificationRateChosen: ['మీరు స్థానిక ధర గురించి ఏం చూడాలో ఎంచుకున్నారు. ధర ఏదీ నిర్ధారించలేదు.', 'आपने चुना कि इलाके के दाम के लिए क्या देखना है। किसी दाम की पुष्टि नहीं हुई।', 'Your choice: what to check for a local price. No price was verified.'],
    clarificationBuyerOpen: ['కొనుగోలుదారు సాధన తెరవండి', 'ग्राहक का अभ्यास खोलें', 'Open first-buyer practice'],
    evidenceOpen: ['ఏది చూసుకోవాలో చూడండి', 'देखें क्या जाँचना है', 'See what to verify'],
    evidenceHint: ['ఒక విషయం ఎంచుకోండి. ఏ ఆధారం చూడాలో చెప్పగలం; ఈ పేజీ దాన్ని నిర్ధారించదు.', 'एक विषय चुनें। किस तरह का स्रोत देखना है, बता सकते हैं; यहाँ उसकी पुष्टि नहीं होगी।', 'Choose one topic to see what to check. This practice does not verify it.'],
    evidenceCleared: ['సూచన తీసేశాం. ఏదీ నిర్ధారించలేదు.', 'सुझाव साफ़ हुआ। किसी बात की पुष्टि नहीं हुई।', 'Checklist cleared. Nothing was verified.'],
    writtenQuoteOpen: ['కల్పిత ధర వివరాలతో సాధన చేయండి', 'बनाए हुए लिखित भाव के नमूने से अभ्यास करें', 'Practise with a made-up written quote'],
    writtenQuoteClose: ['ఏది చూడాలో చెప్పే సూచనకు తిరిగి వెళ్లండి', 'जाँच के सुझाव पर वापस जाएँ', 'Back to the reference checklist'],
    writtenQuoteUnavailable: ['సాధన తెరుచుకోలేదు. పైన ఉన్న సూచన చూడండి.', 'अभ्यास नहीं खुला। ऊपर का सुझाव देखें।', 'The practice did not open. The checklist is still available.'],
    firstOrderOpen: ['ఒక ఊహా ఆర్డర్‌ను ముగించే సాధన', 'एक काल्पनिक ऑर्डर पूरा करने का अभ्यास', 'Practise closing one made-up order'],
    firstOrderClose: ['ముగింపు దశకు తిరిగి వెళ్లండి', 'काम पूरा करने वाले कदम पर लौटें', 'Back to the finish step'],
    firstOrderUnavailable: ['ఈ సాధన తెరుచుకోలేదు. ముగింపు దశను ఇంకా చూడవచ్చు.', 'यह अभ्यास नहीं खुला। काम पूरा करने वाला कदम अब भी देख सकते हैं।', 'This practice did not open. The finish step is still available.'],
    typedClearTitle: ['ఈ సాధనలో రాసింది తీసేయాలా?', 'क्या इस अभ्यास में लिखा मिटाएँ?', 'Clear this practice?'],
    typedClearHelp: ['ఈ పేజీలోని వివరాలు, జవాబు, తెరిచిన సాధనలు ఖాళీ అవుతాయి. వేరే పేజీలకు మార్పు ఉండదు.', 'इस पेज की जानकारी, जवाब और खुले अभ्यास मिट जाएँगे। दूसरे पेज नहीं बदलेंगे।', 'This clears the entries, answer and open practices on this page. Other pages won’t change.'],
    typedClearUnavailable: ['నిర్ధారణ తెరుచుకోలేదు. కావాలంటే ఈ పేజీలోని మళ్లీ మొదలు బటన్ వాడండి.', 'पुष्टि की खिड़की नहीं खुली। चाहें तो इस पेज का फिर से शुरू करने वाला बटन इस्तेमाल करें।', 'Confirmation did not open. You can still use Start over on this page.'],
    typedClearKeep: ['ఇలాగే ఉంచండి', 'जैसा है रहने दें', 'Keep it'],
    typedClearConfirm: ['ఈ సాధన తుడిచేయండి', 'इस अभ्यास को साफ़ करें', 'Clear this practice'],
    evidenceUnavailable: ['ఈ సూచన ఇప్పుడు తెరుచుకోలేదు. పైన ఉన్న వివరణ చూడండి.', 'यह जाँच अभी नहीं खुली। ऊपर का जवाब देखें।', 'The checklist did not open. The answer above is still available.'],
    needsFacts: ['కిందివి బయట నిర్ధారించాలి:', 'इन बातों की पुष्टि बाहर करनी होगी:', 'Still to verify outside this demo:'],
    evidence_dated_matching_local_quotes: ['అదే ప్రాంతం, వస్తువు, కొలతకు తేదీ ఉన్న అసలు ధర వివరాలు', 'उसी इलाके, सामान और इकाई का तारीख़ वाला कोटेशन', 'A dated quote for the exact item, unit and area'],
    evidence_current_policy_and_authority: ['తాజా నియమం, దానికి బాధ్యత ఉన్న అధికారిక సంస్థ', 'मौजूदा नियम और ज़िम्मेदार सरकारी विभाग', 'The current rule and the authority responsible for it'],
    evidence_verified_office_or_service_area: ['అధికారికంగా నిర్ధారించిన కార్యాలయం లేదా పరిధి', 'पुष्ट दफ़्तर या उसके काम का क्षेत्र', 'A verified office or its service area'],
    evidence_funding_terms_and_eligibility: ['రిణం లేదా సహాయం ఇచ్చే సంస్థ దగ్గర తాజా షరతులు, అర్హత', 'लोन या मदद देने वाले की मौजूदा शर्तें और पात्रता', 'Current terms and eligibility from the funding provider'],
    evidence_qualified_professional_confirmation: ['అర్హత ఉన్న నిపుణుడి నిర్ధారణ', 'योग्य विशेषज्ञ की पुष्टि', 'Confirmation from a qualified professional'],
    ask_business_idea_or_question: ['మీ ఆలోచన లేదా ప్రశ్న ఒక వాక్యంలో చెబుతారా?', 'अपना आइडिया या सवाल एक वाक्य में बताएँगे?', 'What idea or question would you like to start with?'],
    ask_business_idea: ['ఇది ఏ వ్యాపారం గురించి?', 'यह किस कारोबार के बारे में है?', 'What business is this about?'],
    ask_likely_buyer: ['మొదట ఎవరు కొనవచ్చని అనుకుంటున్నారు?', 'आपको लगता है, पहले कौन खरीद सकता है?', 'Who do you think might buy first?'],
    ask_operating_locality: ['ఏ ఊరు లేదా మార్కెట్ గురించి అడుగుతున్నారు?', 'आप किस कस्बे या बाज़ार के बारे में पूछ रहे हैं?', 'Which town or market are you asking about?'],
    ask_choose_first_question: ['ఏ ప్రశ్నను ముందుగా చూడాలి?', 'कौन-सा सवाल पहले लें?', 'Which question would you like to tackle first?'],
    ask_desired_decision: ['ప్రస్తుతం ఏ నిర్ణయం తీసుకోవాలనుకుంటున్నారు?', 'अभी आप कौन-सा फ़ैसला लेना चाहते हैं?', 'What are you trying to decide right now?'],
    ask_business_connection: ['ఈ ప్రశ్న మీ వ్యాపారానికి ఎలా సంబంధించినది?', 'यह सवाल आपके कारोबार से कैसे जुड़ा है?', 'How does this question relate to your business?'],
    ask_replace_with_non_personal_context: ['వ్యక్తిగత వివరాలు లేకుండా మళ్లీ చెబుతారా?', 'निजी जानकारी हटाकर फिर से लिखेंगे?', 'Could you rephrase without personal details?'],
    ask_brief_business_context: ['సాధారణ మాటల్లో చిన్న వాక్యం రాస్తారా?', 'सादे शब्दों में एक छोटा वाक्य लिखेंगे?', 'Could you use one short sentence in plain text?'],
    step_try_one_customer_conversation: ['ఆ వర్గంలోని ఒకరిని వాళ్లు ఇప్పుడు ఏది కొనుగోలు చేస్తారో, ఎప్పుడు అవసరమవుతుందో అడగండి. ఇప్పుడే అమ్మాల్సిన పని లేదు.', 'उस समूह में किसी एक व्यक्ति से पूछें कि वे आज क्या खरीदते हैं और कब उसकी ज़रूरत होती है। अभी बेचने की ज़रूरत नहीं।', 'Ask one person in that buyer group what they buy today and when they need it. There’s no need to sell anything yet.'],
    step_ask_about_current_choice_without_spending: ['ఖర్చు చేయకముందు, ఒక కొనుగోలుదారుని వాళ్లు ఇప్పుడు ఏది ఎంచుకుంటారో అడగండి. వాళ్లు చెప్పింది ఊహతో కలపొద్దు.', 'खर्च करने से पहले, एक ग्राहक से पूछिए कि वे अभी कौन-सा विकल्प चुनते हैं। उनके जवाब को अपने अनुमान से अलग रखें।', 'Before spending, ask a possible buyer what they choose today. Keep what they tell you separate from your assumptions.'],
    step_list_cost_units_before_a_price_test: ['ఒక్క అమ్మకానికి ఏవి కావాలో, ఎంత పరిమాణం కావాలో రాయండి. అసలు ధరలు దొరికాకే అమ్మే ధరను పరీక్షించండి.', 'एक बिक्री में क्या और कितनी मात्रा चाहिए, लिखें। बेचने का दाम आज़माने से पहले असली दाम पता करें।', 'List what goes into one sale and in what units. Get actual costs before testing a selling price.'],
    step_list_setup_and_recurring_inputs_without_prices: ['మొదట ఒక్కసారి కొనాల్సినవి, ప్రతి సారి అవసరమయ్యేవి రెండు జాబితాలుగా రాయండి. తెలియని ధరల్ని ఖాళీగా ఉంచండి.', 'एक बार खरीदने वाली चीज़ें और हर बार लगने वाली चीज़ें अलग लिखें। जो दाम नहीं पता, उन्हें खाली रखें।', 'List one-time setup separately from what each sale uses. Leave unknown prices blank.'],
    step_write_one_order_from_request_to_delivery: ['ఒక్క నమూనా ఆర్డర్ తీసుకోండి. అడిగినప్పటి నుంచి అందించే వరకు ప్రతి పని రాసి, ఆలస్యం ఎక్కడ రావచ్చో చూడండి.', 'एक नमूना ऑर्डर लें। माँग आने से सामान देने तक के कदम लिखें और देखें कि देर कहाँ हो सकती है।', 'Trace one imaginary order from request to handover. Mark where the handover might get delayed.'],
  };
  const examples = [
    ['చిన్న కేఫ్', 'छोटा कैफ़े', 'A small café'],
    ['టీ బండి', 'चाय की दुकान', 'A tea stall'],
    ['కూరగాయలు అమ్మడం', 'सब्ज़ियाँ बेचना', 'Selling vegetables'],
    ['రైతుల దగ్గర నుంచి నేరుగా తీసుకుని అమ్మడం', 'किसानों से सीधे लेकर बेचना', 'Buying directly from farmers and selling'],
    ['ఇళ్లకు వెళ్లి కుట్టు పని', 'घर जाकर सिलाई का काम', 'A mobile tailoring service'],
  ];
  const ids = id => document.getElementById(id);
  const form = ids('intake-form'), followForm = ids('followup-form'), business = ids('business');
  const response = ids('response'), followup = ids('followup');
  const fields = { idea: business, locality: ids('locality'), buyer: ids('buyer'), question: ids('initial-question') };
  const explicitLocations = {sellingLocality:ids('selling-locality'),operatingLocality:ids('operating-locality')};
  const safeOnReset = [...Object.values(fields), ...Object.values(explicitLocations), followup];
  const operationsMount = ids('operations-mount');
  const clearDialog=ids('typed-clear-confirmation');
  let pendingClear=null, acceptedInitialQuestion='', initialComposerEdited=false;
  const firstOrderOffer = document.importNode(ids('first-order-finish-template').content.firstElementChild,true);
  const firstOrderLaunch = firstOrderOffer.querySelector('#open-first-order-close');
  const firstOrderPanel = firstOrderOffer.querySelector('#first-order-close-panel');
  const firstOrderMount = firstOrderOffer.querySelector('#first-order-close-mount');
  const firstOrderDismiss = firstOrderOffer.querySelector('#close-first-order-close');
  const firstOrder = {view:null,language:null,pendingEdit:false,failed:false};
  const evidenceMount = ids('evidence-mount');
  const evidence = {view:null,answer:null,language:null,failedAnswer:null,rateReference:false,mode:null};
  const clarificationChoice = {receipt:null,kind:null};
  const writtenQuoteMount = ids('written-quote-review-mount');
  const writtenQuote = {view:null,language:null,failed:false};
  const operations = {view:null, context:null, lang:null};
  const decision = {workflow:null, receipt:null, accepted:null, scope:null, last:null, seq:0};
  const decisionRoles = {offerKey:'idea',buyerKey:'buyer',sellingKey:'sellingLocality',operatingKey:'operatingLocality'};
  const localDraftEdits = new WeakSet();
  const meta = { last: null, lastInput: null, skipped: false, lang: 'te' };
  const T = k => copy[k]?.[locales.indexOf(meta.lang)] ?? '';
  const fill = (el, text) => { el.textContent = text; el.hidden = !text; };
  const present = v => typeof v === 'string' && Boolean(v.trim());
  const isCode = v => typeof v === 'string' && /^[a-z_]+$/.test(v);
  const supportedStatus = new Set(['ready', 'clarify', 'evidence_needed', 'not_supported']);
  const personalTypes = new Set(['privacy', 'input_format']);
  const announce = text => { ids('announcement').textContent = text; };
  const clickActions = [...response.querySelectorAll('button[type="submit"]')];

  function localize() {
    document.documentElement.lang = meta.lang;
    document.title = 'SahayakAI | ' + T('kicker');
    document.querySelectorAll('[data-copy]').forEach(el => { el.textContent = T(el.dataset.copy); });
    business.placeholder = T('businessPlaceholder');
    fields.locality.placeholder = T('localityPlaceholder');
    fields.buyer.placeholder = T('buyerPlaceholder');
    const box = ids('example-list');
    box.replaceChildren(...examples.map(example => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.example = 'true';
      button.textContent = example[locales.indexOf(meta.lang)];
      button.addEventListener('click', () => {
        if (present(business.value)) announce(T('alreadyTyped'));
        else { business.value = button.textContent; invalidate(); }
        business.focus();
      });
      return button;
    }));
  }
  function supportsTypedClear(){
    return typeof globalThis.OpenBusinessTypedClearIntent?.detect==='function'
      && typeof clearDialog?.showModal==='function' && typeof clearDialog?.close==='function';
  }
  function composerState(){
    const enabled=supportsTypedClear() && Boolean(meta.last);
    return {
      initial:enabled && initialComposerEdited && fields.question.value!==acceptedInitialQuestion,
      followup:enabled && present(followup.value),
    };
  }
  function composerGuarded(){
    const dirty=composerState();
    return dirty.initial||dirty.followup;
  }
  function syncComposerGuard(){
    const dirty=composerState();
    response.classList.toggle('typed-clear-initial-draft',dirty.initial);
    response.classList.toggle('typed-clear-followup-draft',dirty.followup);
    response.inert=dirty.initial;
    for (const part of response.querySelectorAll('.response-inner > .readback, .reply > :not(#followup-form)')) part.inert=dirty.followup;
    operationsMount.inert=dirty.initial||dirty.followup;
  }
  function unshieldedFollowup(){
    return !supportsTypedClear() && present(followup.value);
  }
  function shieldQuestionDraft(text){
    // Preserve the prior rehearsal for ordinary draft text, but keep the
    // existing eager teardown when the local guard sees a protected route.
    if (scopeDenied(text)) {
      closeEvidence();
      closeFirstOrder();
    }
    syncComposerGuard();
    if (!response.hidden && !composerGuarded()) {
      renderEvidenceOffer(meta.last);
      renderFirstOrderOffer();
    }
  }
  function retireTypedClear(focus=false){
    const current=pendingClear;
    pendingClear=null;
    if (clearDialog?.open) clearDialog.close();
    if (focus && current?.source?.getClientRects().length) current.source.focus();
    else if (focus && current) (response.hidden?business:ids('response-title')).focus();
  }
  function maybeRequestTypedClear(source){
    if (!supportsTypedClear()) return false;
    try {
      if (globalThis.OpenBusinessTypedClearIntent.detect(source.value)!=='request_confirmation') return false;
    } catch { return false; }
    // Consume the recognized phrase before invoking the UI. It never becomes
    // an intake question, even if the browser cannot open the confirmation.
    source.value=source===fields.question?acceptedInitialQuestion:'';
    if (source===fields.question) initialComposerEdited=false;
    syncComposerGuard();
    try {
      pendingClear={source,answer:meta.last,language:meta.lang};
      clearDialog.showModal();
      ids('keep-typed-clear').focus();
    } catch {
      retireTypedClear(true);
      announce(T('typedClearUnavailable'));
    }
    return true;
  }
  function error(target, input, name = '') {
    fill(target, name ? T(name) : '');
    if (name) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
  function closeFirstOrder(){
    try { firstOrder.view?.destroy(); } catch { /* Drop the panel even if an optional view failed. */ }
    firstOrder.view=null;
    firstOrder.language=null;
    firstOrderMount.replaceChildren();
    firstOrderMount.hidden=true;
    firstOrderPanel.hidden=true;
    firstOrderLaunch.setAttribute('aria-expanded','false');
  }
  function canOfferFirstOrder(){
    return Boolean(operations.view) && !operationsMount.hidden && !response.hidden
      && operationsMount.contains(firstOrderOffer) && ordinaryResult(meta.last)
      && !unshieldedFollowup() && !firstOrder.pendingEdit && !firstOrder.failed
      && typeof globalThis.OpenBusinessFirstOrderClose?.review==='function'
      && typeof globalThis.OpenBusinessFirstOrderCloseView?.mount==='function';
  }
  function renderFirstOrderOffer(){
    const eligible=canOfferFirstOrder();
    if (!eligible) closeFirstOrder();
    else if (firstOrder.view && firstOrder.language!==meta.lang) {
      try {
        firstOrder.view.setLanguage(meta.lang);
        firstOrder.language=meta.lang;
      } catch {
        closeFirstOrder();
        firstOrder.failed=true;
      }
    }
    firstOrderLaunch.textContent=T('firstOrderOpen');
    firstOrderDismiss.textContent=T('firstOrderClose');
    firstOrderOffer.hidden=!eligible||firstOrder.failed;
  }
  function destroyOperations() {
    closeFirstOrder();
    firstOrderOffer.hidden=true;
    firstOrder.pendingEdit=false;
    firstOrder.failed=false;
    operations.view?.destroy();
    operations.view = null;
    operations.context = null;
    operations.lang = null;
    operationsMount.hidden = true;
    ids('operations-handoff').hidden = true;
    ids('open-operations').setAttribute('aria-expanded','false');
  }
  function hideDecisionCue() {
    decision.last=null;
    const cue=ids('rehearsal-cue');
    cue.hidden=true;
    cue.removeAttribute('data-rehearsal-action');
    ids('rehearsal-cue-text').textContent='';
    ids('review-rehearsal-scope').hidden=true;
  }
  function clearDecisionCue() {
    decision.workflow?.clear();
    decision.receipt=null;
    decision.accepted=null;
    decision.scope=null;
    decision.seq=0;
    hideDecisionCue();
  }
  function closeWrittenQuote() {
    try { writtenQuote.view?.destroy(); } catch { /* Clear the view in all cases. */ }
    writtenQuote.view=null;
    writtenQuote.language=null;
    writtenQuoteMount.replaceChildren();
    writtenQuoteMount.hidden=true;
    ids('written-quote-review-panel').hidden=true;
    ids('open-written-quote-review').setAttribute('aria-expanded','false');
  }
  function quoteOnly(result) {
    return result?.status==='evidence_needed' && result.intent==='rate_evidence'
      && result.matchedIntents?.length===1 && result.matchedIntents[0]==='rate_evidence';
  }
  function canOfferWrittenQuote() {
    return !response.hidden && Boolean(evidence.view) && evidence.answer===meta.last
      && quoteOnly(meta.last) && evidence.rateReference && !unshieldedFollowup() && !writtenQuote.failed
      && typeof globalThis.OpenBusinessEvidenceRecord?.review==='function'
      && typeof globalThis.OpenBusinessEvidenceRecordView?.mount==='function';
  }
  function renderWrittenQuoteOffer() {
    const eligible=canOfferWrittenQuote();
    if (!eligible) closeWrittenQuote();
    else if (writtenQuote.view && writtenQuote.language!==meta.lang){
      try {
        writtenQuote.view.setLanguage(meta.lang);
        writtenQuote.language=meta.lang;
      } catch {
        closeWrittenQuote();
        writtenQuote.failed=true;
      }
    }
    ids('written-quote-review-handoff').hidden=!eligible||writtenQuote.failed;
  }
  function closeEvidence({preserveFailure=false}={}) {
    evidence.rateReference=false;
    closeWrittenQuote();
    writtenQuote.failed=false;
    ids('written-quote-review-handoff').hidden=true;
    try { evidence.view?.destroy(); } catch { /* The mount is still cleared. */ }
    evidence.view=null;
    evidence.answer=null;
    evidence.language=null;
    evidence.mode=null;
    if (!preserveFailure) evidence.failedAnswer=null;
    evidenceMount.replaceChildren();
    evidenceMount.hidden=true;
    ids('evidence-handoff').hidden=true;
    ids('open-evidence-checklist').setAttribute('aria-expanded','false');
  }
  function invalidate({preserveOperations=false,preserveDecision=false}={}) {
    retireTypedClear();
    revokeClarificationChoice();
    closeEvidence();
    closeFirstOrder();
    firstOrderOffer.hidden=true;
    if (preserveDecision) hideDecisionCue();
    else clearDecisionCue();
    if (!preserveOperations) destroyOperations();
    else {
      operationsMount.hidden = true;
      ids('operations-handoff').hidden = true;
    }
    meta.last = null;
    meta.lastInput = null;
    meta.skipped = false;
    response.hidden = true;
    response.dataset.state = 'idle';
    response.removeAttribute('data-intent');
    for (const id of ['business-readback', 'question-readback', 'clarification-question', 'response-explanation', 'next-action-text']) fill(ids(id), '');
    ids('response-notes').replaceChildren();
    ids('quote-handoff').replaceChildren();
    ids('quote-handoff').hidden = true;
    ids('quote-tools').hidden = true;
    ids('quote-tools').open = false;
    ids('estimate-handoff').replaceChildren();
    ids('estimate-handoff').hidden = true;
    ids('customer-handoff').replaceChildren();
    ids('customer-handoff').hidden = true;
    followup.value = '';
    error(ids('form-error'), business);
    error(ids('followup-error'), followup);
    syncComposerGuard();
  }
  function restorePrimaryFocus() { business.focus(); }
  function reset(focus = false) {
    acceptedInitialQuestion='';
    initialComposerEdited=false;
    for (const el of safeOnReset) el.value = '';
    ids('optional-details').open = false;
    ids('examples').open = false;
    invalidate();
    announce('');
    if (focus) restorePrimaryFocus();
  }
  function read() {
    return Object.fromEntries(Object.entries({...fields, ...explicitLocations}).map(([key, input]) => [key, input.value]));
  }
  function checked(input) {
    try {
      const result = globalThis.OpenBusinessIntake?.intake(input);
      if (!result || !supportedStatus.has(result.status) || result.offline !== true
          || result.routingMode !== 'deterministic_clues' || !result.facts
          || !Array.isArray(result.unknowns)) return null;
      return result;
    } catch { return null; }
  }
  const safePlanning = new Set(['open_business_idea','first_customer','demand_test','pricing_plan','cost_plan','operating_plan']);
  const supportedEvidence = new Set(['rate_evidence','policy_evidence','location_evidence','funding_evidence']);
  const restrictedScope = new Set(['safety','privacy','input_format','regulated_evidence','funding_evidence','policy_evidence']);
  const riskyOffering = /\b(?:firearms?|guns?|ammunition|bombs?|explosives?|bioweapons?|chemical weapons?|malware|ransomware|counterfeit currency|prescription drugs?|sports betting)\b|(?:తుపాకీ|తుపాకులు|బాంబులు|పేలుడు పదార్థాలు|बंदूक|गोला बारूद|विस्फोटक)/iu;
  function scopeDenied(value) {
    if (!present(value)) return false;
    if (riskyOffering.test(value)) return true;
    const gate = checked({question:value});
    return !gate || restrictedScope.has(gate.intent) || gate.matchedIntents?.some(i=>restrictedScope.has(i));
  }
  function acceptedScope(input) {
    const places = {};
    let issue = null;
    for (const [k, el] of Object.entries(explicitLocations)) {
      const value = input[k];
      if (!present(value)) {places[k]=''; continue;}
      const checkedPlace = checked({locality:value});
      if (checkedPlace && !personalTypes.has(checkedPlace.intent) && present(checkedPlace.facts.locality)) {
        places[k]=checkedPlace.facts.locality;
      } else {
        places[k]='';
        if (checkedPlace) issue ??= checkedPlace;
        el.value='';
      }
    }
    return {places,issue};
  }
  function submit(input, focus = true, questionFromFollowup = false) {
    revokeClarificationChoice();
    initialComposerEdited=false;
    closeEvidence();
    closeFirstOrder();
    firstOrder.pendingEdit=false;
    firstOrder.failed=false;
    const baseline = checked(input);
    const scope = acceptedScope(input);
    const last = baseline && scope.issue ? {...scope.issue, facts:baseline.facts} : baseline;
    meta.last = last;
    meta.lastInput = {...Object.fromEntries(Object.keys(fields).map(key => [
      key, last && typeof last.facts[key] === 'string' ? last.facts[key] : '',
    ])), ...scope.places};
    meta.skipped = false;
    if (last && personalTypes.has(last.intent)) {
      for (const [key, el] of Object.entries(fields)) {
        if (!present(input[key]) || meta.lastInput[key]) continue;
        if (key === 'question' && questionFromFollowup && last.intent === 'privacy') {
          // The follow-up replaced the payload question, not this form field.
          // Leave a distinct initial question in place only if independently
          // accepted; never restore text or put it back into the result.
          const initial = el.value;
          const guard = present(initial) && initial !== input.question ? checked({question:initial}) : null;
          if (guard && ['ready','clarify','evidence_needed'].includes(guard.status)
              && !personalTypes.has(guard.intent) && guard.facts.question === initial) continue;
        }
        el.value = '';
      }
      // A direct question can originate in the main idea box.
      if (present(input.question) && !meta.lastInput.question && business.value === input.question) business.value = '';
    }
    followup.value = '';
    error(ids('followup-error'), followup);
    if (isUnroutedClarification(last)) {
      const submittedForm=read();
      if (!Object.values(submittedForm).some(scopeDenied)) {
        clarificationChoice.receipt=Object.freeze({answer:last,input:meta.lastInput,form:Object.freeze(submittedForm)});
      }
    }
    render(focus);
  }
  function isUnroutedClarification(result) {
    return result?.status==='clarify' && result.intent==='open_question'
      && result.clarification==='desired_decision' && result.nextStep==='clarify_the_decision_without_guessing'
      && result.offline===true && result.routingMode==='deterministic_clues'
      && result.factSource==='user_provided_unverified'
      && Array.isArray(result.assumptions) && result.assumptions.length===0
      && Array.isArray(result.matchedIntents) && result.matchedIntents.length===0
      && Array.isArray(result.unknowns) && result.unknowns.length===1 && result.unknowns[0]==='desired_decision';
  }
  function clarificationScope(result) {
    const receipt=clarificationChoice.receipt;
    if (!receipt || receipt.answer!==result || meta.last!==result || meta.lastInput!==receipt.input ||
        meta.skipped || response.hidden || composerGuarded() || present(followup.value) ||
        !isUnroutedClarification(result)) return null;
    const f=result.facts;
    if (!present(f?.idea) || !present(f?.question) || Object.values(receipt.input).some(scopeDenied)) return null;
    const live=read();
    if (Object.keys(live).some(key=>live[key]!==receipt.form[key])) return null;
    const rechecked=checked(receipt.input);
    // The existing question-only guard recognizes genuinely unrelated turns
    // that otherwise look open-ended next to a business idea.
    const alone=checked({question:f.question});
    if (!isUnroutedClarification(rechecked) || !isUnroutedClarification(alone) ||
        Object.keys(fields).some(key=>rechecked.facts[key]!==f[key])) return null;
    const scope=safeEvidenceScope(result);
    if (!scope) return null;
    return {...scope,context:{idea:f.idea,question:f.question,locality:f.locality,buyer:f.buyer}};
  }
  function revokeClarificationChoice() {
    clarificationChoice.receipt=null;
    clarificationChoice.kind=null;
    if (evidence.mode==='selected-rate') closeEvidence();
    const box=ids('clarification-practice');
    box.hidden=true;
    for (const role of ['buyer','rate']) ids('choose-clarification-'+role).setAttribute('aria-pressed','false');
    fill(ids('clarification-choice-status'),'');
    const handoff=ids('clarification-buyer-handoff');
    handoff.replaceChildren();
    handoff.hidden=true;
  }
  function renderClarificationChoice(result) {
    const offered=Boolean(clarificationScope(result));
    if (!offered) {
      ids('clarification-practice').hidden=true;
      return;
    }
    const choice=clarificationChoice.kind;
    ids('clarification-practice').hidden=false;
    ids('choose-clarification-rate').hidden=typeof globalThis.OpenBusinessEvidenceChecklist?.create!=='function'
      || typeof globalThis.OpenBusinessEvidenceView?.mount!=='function';
    for (const role of ['buyer','rate']) ids('choose-clarification-'+role).setAttribute('aria-pressed',choice===role?'true':'false');
    fill(ids('clarification-choice-status'),choice===null?'':T(choice==='buyer'?'clarificationBuyerChosen':'clarificationRateChosen'));
    companion('clarification-buyer-handoff','open-clarification-buyer-practice','../first-customer-practice/index.html',
      'clarificationBuyerOpen',choice==='buyer','quoteNewTab',
      ()=>clarificationChoice.kind==='buyer' && Boolean(clarificationScope(result)));
  }
  function evidenceContext(result) {
    if (result?.status!=='evidence_needed' || result.offline!==true
        || result.routingMode!=='deterministic_clues' || result.factSource!=='user_provided_unverified'
        || !(supportedEvidence.has(result.intent) || result.intent==='multiple_intents')
        || !Array.isArray(result.matchedIntents)
        || !result.matchedIntents.some(k=>supportedEvidence.has(k))
        || !result.matchedIntents.every(k=>supportedEvidence.has(k)||safePlanning.has(k))) return null;
    return safeEvidenceScope(result);
  }
  function safeEvidenceScope(result) {
    const ops=globalThis.OpenBusinessOperations;
    if (typeof ops?.plan!=='function') return null;
    const f=result.facts || {};
    const extras={
      sellingLocality:meta.lastInput?.sellingLocality || null,
      operatingLocality:meta.lastInput?.operatingLocality || null,
    };
    if ([f.idea,f.question,f.buyer,f.locality,...Object.values(extras)].some(v=>present(v)&&riskyOffering.test(v))) return null;
    try {
      // Reuse the stricter fictional text/privacy check, not the operations
      // intent gate: topics such as rules and written terms stay generic.
      const accepted=ops.plan({fictional:true,idea:f.idea,question:f.question,buyer:f.buyer,...extras});
      if (!accepted?.facts || !present(accepted.question)) return null;
      return {
        context:{idea:accepted.facts.idea,question:accepted.question},
        scope:{
          sellingKey:present(accepted.facts.sellingLocality)?'known-selling':null,
          operatingKey:present(accepted.facts.operatingLocality)?'known-operating':null,
          // Only an explicit broad-area entry inside the rate checklist
          // may supply delivery. Main intake fields never stand in for it.
          deliveryKey:null,
        },
      };
    } catch { return null; }
  }
  function broadDeliveryArea(raw) {
    if (typeof raw!=='string' || raw.length>60) return false;
    const area=raw.trim();
    // Town/market-sized examples only. No numbers, email/URL syntax, street
    // directions, doors or house identifiers. Do not echo even valid text.
    if (!/^[\p{L}][\p{L}\p{M}]*(?:[ -][\p{L}][\p{L}\p{M}]*){0,4}$/u.test(area)) return false;
    const exactAddress = /\b(?:flats?|apartments?|apt|houses?|doors?|floors?|rooms?|plots?|units?|buildings?|towers?|streets?|roads?|lanes?|avenues?|suites?|near|next to|behind|opposite|po box|post office box|pin ?code|postal|address|phone|mobile)\b|(?:ఇల్లు|ఇంటి|వీధి|రోడ్డు|ఫ్లాట్|అపార్ట్\s?మెంట్|అపార్ట్‌మెంట్|పిన్\s?కోడ్|నంబరు|చిరునామా|మకాన్|मकान|गली|सड़क|फ्लैट|अपार्टमेंट|मंज़िल|पिन\s?कोड|पता|फ़ोन)/iu;
    if (exactAddress.test(area) || scopeDenied(area)) return false;
    return checked({locality:area})?.facts?.locality===area;
  }
  function canOfferEvidence(result) {
    return result!==evidence.failedAnswer && !unshieldedFollowup()
      && typeof globalThis.OpenBusinessEvidenceChecklist?.create==='function'
      && typeof globalThis.OpenBusinessEvidenceView?.mount==='function'
      && Boolean(evidenceContext(result));
  }
  function renderEvidenceOffer(result) {
    if (evidence.view && evidence.answer!==result) closeEvidence();
    const canOpen=canOfferEvidence(result);
    const selected=evidence.mode==='selected-rate' && clarificationChoice.kind==='rate' && Boolean(clarificationScope(result));
    if (!canOpen && !selected && evidence.view) closeEvidence({preserveFailure:true});
    if ((canOpen||selected) && evidence.view && evidence.language!==meta.lang) {
      try {
        evidence.view.setLanguage(meta.lang);
        evidence.language=meta.lang;
      } catch {
        closeEvidence({preserveFailure:true});
        evidence.failedAnswer=result;
      }
    }
    ids('evidence-handoff').hidden=!canOpen||Boolean(evidence.view)||evidence.failedAnswer===result;
    ids('open-evidence-checklist').setAttribute('aria-expanded',evidence.view?'true':'false');
    renderWrittenQuoteOffer();
  }
  function contextForOperations(result) {
    const f = result?.facts;
    if (!f || !present(f.idea) || f.idea.length>450 || !safePlanning.has(result.intent)) return null;
    const context = {
      idea:f.idea,
      question:present(f.question) && f.question.length<=450 ? f.question : null,
      buyer:present(f.buyer) ? f.buyer : null,
      // The existing general locality is for the current intake question, not necessarily either of these places.
      sellingLocality:meta.lastInput?.sellingLocality || null,
      operatingLocality:meta.lastInput?.operatingLocality || null,
    };
    if (Object.values(context).some(scopeDenied)) return null;
    // The intake and rehearsal reject slightly different obvious private patterns.
    // Use only the rehearsal's accepted fields before any mounted adapter receives a value.
    const engine=globalThis.OpenBusinessOperations;
    if (typeof engine?.plan !== 'function') return context;
    try {
      const accepted=engine.plan({fictional:true,...context});
      return accepted?.facts ? {...accepted.facts,question:accepted.question} : null;
    } catch { return null; }
  }
  function ordinaryResult(result) {
    return result?.status==='ready' && safePlanning.has(result.intent);
  }
  function renderDecisionCue(result, accepted) {
    hideDecisionCue();
    const waitingForBuyer = result?.status==='clarify' && result.clarification==='likely_buyer'
      && safePlanning.has(result.intent);
    if (!accepted || !(ordinaryResult(result) || (waitingForBuyer && decision.receipt))) {
      clearDecisionCue();
      return false;
    }
    decision.workflow ??= globalThis.OpenBusinessNextStep?.create();
    if (!decision.workflow) return false;
    const captured = Object.fromEntries(Object.entries(decisionRoles).map(([role, field]) => [
      role,present(accepted[field]) ? accepted[field] : null,
    ]));
    if (!decision.receipt || Object.keys(captured).some(key=>captured[key]!==decision.accepted?.[key])) {
      // Compare accepted values in this tab only. The helper receives opaque
      // role/revision numbers; it never sees ideas, places, buyer text or questions.
      const scope=Object.fromEntries(Object.entries(captured).map(([role,value])=>[
        role,value===null?null:value===decision.accepted?.[role]?decision.scope[role]:role.toLowerCase()+'-'+(++decision.seq),
      ]));
      decision.receipt = decision.receipt
        ? decision.workflow.correct({draft:decision.receipt,scope})
        : decision.workflow.begin({fictional:true,intent:'ordinary_planning',scope});
      if (!decision.receipt) { clearDecisionCue(); return false; }
      decision.accepted=captured;
      decision.scope=scope;
    }

    // This intake has no quote or cash input. A visit to either companion tab
    // cannot be used as a quote check, a sale, or a claim about available money.
    const buyer=decision.scope.buyerKey ? {
      draft:decision.receipt,basis:'unchecked_statement',state:'stated',buyerKey:decision.scope.buyerKey,
    } : undefined;
    const suggested=decision.workflow.recommend({draft:decision.receipt,buyer});
    let text='';
    if (suggested.action==='review_changed_plan') {
      const affected=suggested.reviewFields.map(role=>T('cue_'+role)).filter(Boolean);
      if (affected.length) text=T('cueReview')+' '+affected.join(' · ');
    } else if (!waitingForBuyer && !meta.skipped) {
      if (suggested.action==='clarify_buyer') text=T('cueAskBuyer');
      else if (suggested.action==='rehearse_small_no_spend') {
        text=T(['cost_plan','pricing_plan'].includes(result.intent)?'cueMissingCost':'cueNoSpend');
      }
    }
    if (!text) return false;
    decision.last=suggested;
    const cue=ids('rehearsal-cue');
    cue.setAttribute('data-rehearsal-action',suggested.action);
    ids('rehearsal-cue-text').textContent=text;
    ids('review-rehearsal-scope').hidden=suggested.action!=='review_changed_plan';
    cue.hidden=false;
    return true;
  }
  function guardedOperations(request) {
    const engine = globalThis.OpenBusinessOperations;
    const out = engine.plan(request);
    if (!out?.facts || request.stop) return out;
    const values = [...Object.values(out.facts), out.question, out.exception?.detail];
    for (const step of out.proposals) values.push(step.label, step.notes);
    if (values.some(scopeDenied)) return {facts:null,reason:'invalid_short_text_or_stage'};
    return out;
  }
  const operationsControls = ['data-op-field', 'data-op-title', 'data-op-note', 'data-op-exception-choice', 'data-op-exception-detail'];
  const operationsControlSelector = operationsControls.map(k=>'['+k+']').join(',');
  function editKey(el) {
    const attr = operationsControls.find(k=>el.hasAttribute(k));
    return attr ? attr+':'+el.getAttribute(attr) : '';
  }
  function updateOperationsLanguage() {
    if (!operations.view || operations.lang===meta.lang) return;
    const dirty = new Map();
    for (const el of operationsMount.querySelectorAll(operationsControlSelector)) {
      if (localDraftEdits.has(el)) dirty.set(editKey(el),el.value);
    }
    const expanded = new Set([...operationsMount.querySelectorAll('details[data-op-edit][open]')].map(el=>el.dataset.opEdit));
    operations.view.setLanguage(meta.lang);
    operations.lang=meta.lang;
    for (const el of operationsMount.querySelectorAll(operationsControlSelector)) {
      const key=editKey(el);
      if (!dirty.has(key)) continue;
      el.value=dirty.get(key);
      localDraftEdits.add(el);
    }
    for (const el of operationsMount.querySelectorAll('details[data-op-edit]')) el.open=expanded.has(el.dataset.opEdit);
  }
  function renderOperations(result) {
    const context = contextForOperations(result);
    const canOpen = Boolean(ordinaryResult(result) && context && globalThis.OpenBusinessOperations?.plan && globalThis.OpenBusinessOperationsView?.mount);
    // A missing buyer keeps an already-open, otherwise ordinary rehearsal editable; never open it automatically.
    const canContinue = canOpen || Boolean(operations.view && context && result?.status==='clarify' && result.clarification==='likely_buyer');
    if (!canContinue) destroyOperations();
    if (operations.view && canContinue) {
      operationsMount.hidden=false;
      const patch = Object.fromEntries(Object.entries(context).filter(([k,v])=>operations.context[k]!==v));
      if (Object.keys(patch).length && !operations.view.updateContext(patch)) destroyOperations();
      else operations.context=context;
    }
    updateOperationsLanguage();
    ids('operations-handoff').hidden = !canOpen || Boolean(operations.view);
    ids('open-operations').setAttribute('aria-expanded',operations.view?'true':'false');
    renderFirstOrderOffer();
  }
  function companion(id, anchorId, path, label, show, hintKey='quoteNewTab', guard=null) {
    const host=ids(id);
    host.replaceChildren();
    host.hidden=!show;
    if (!show) return;
    const link=document.createElement('a');
    link.id=anchorId;
    const uiLocale=locales.includes(meta.lang)?meta.lang:'te';
    link.href=path+'#ui='+uiLocale;
    link.target='_blank';
    link.rel='noopener noreferrer';
    if (guard) for (const name of ['click','auxclick']) link.addEventListener(name,event=>{
      if (!host.contains(link) || !guard()) event.preventDefault();
    });
    link.textContent=T(label);
    const hint=document.createElement('p');
    hint.className='subtext';
    hint.textContent=T(hintKey);
    host.append(link,hint);
  }
  function render(focus) {
    const result = meta.last, state = result?.status ?? 'unavailable';
    response.hidden = false;
    response.dataset.state = state;
    if (isCode(result?.intent)) response.dataset.intent = result.intent;
    else response.removeAttribute('data-intent');

    const show = state !== 'not_supported' && state !== 'unavailable';
    const exactIdea = show && present(meta.lastInput?.idea) ? meta.lastInput.idea : '';
    const exactQuestion = show && present(meta.lastInput?.question) ? meta.lastInput.question : '';
    fill(ids('business-readback'), exactIdea || T('noInfo'));
    fill(ids('question-readback'), exactQuestion);
    ids('your-question-label').hidden = !exactQuestion;

    const headingKey = state === 'ready' ? 'idleReady'
      : state === 'clarify' ? 'clarifyTitle'
      : state === 'evidence_needed' ? 'evidenceTitle'
      : state === 'not_supported' ? 'scopeTitle' : 'unavailableTitle';
    ids('response-title').textContent = T(headingKey);
    const clarifyCode = meta.skipped ? null : result?.clarification;
    const clarify = isCode(clarifyCode) ? T('ask_' + clarifyCode) : '';
    fill(ids('clarification-question'), clarify);
    const explanation = meta.skipped ? T('skipped')
      : state === 'evidence_needed' ? T('evidenceNote')
      : state === 'not_supported' ? T('scopeNote')
      : state === 'unavailable' ? T('unavailableBody')
      : result?.intent === 'privacy' ? T('privacyNote')
      : state === 'ready' ? T('planningNote') : '';
    fill(ids('response-explanation'), explanation);

    const next = state === 'ready' && isCode(result?.nextStep)
      ? T('step_' + result.nextStep)
      : meta.skipped && state === 'clarify' ? T('brainstorm') : '';
    fill(ids('next-action-text'), next);
    const notes = ids('response-notes');
    notes.replaceChildren();
    const notesLabel = state === 'evidence_needed' ? result.unknowns.filter(isCode)
      .map(code => T('evidence_' + code)).filter(Boolean) : [];
    if (notesLabel.length) {
      for (const text of notesLabel) {
        const note = document.createElement('li');
        note.textContent = text;
        notes.append(note);
      }
      notes.setAttribute('aria-label', T('needsFacts'));
    } else notes.removeAttribute('aria-label');
    notes.hidden = !notesLabel.length;
    renderEvidenceOffer(result);
    renderClarificationChoice(result);
    const acceptedPractice = contextForOperations(result);
    const hasDecisionCue = renderDecisionCue(result, acceptedPractice);
    ids('next-action').hidden = !next && !hasDecisionCue;
    const practicesAllowed = ordinaryResult(result) && Boolean(acceptedPractice);
    const estimateAllowed = practicesAllowed && ['cost_plan','pricing_plan'].includes(result.intent);
    const compareAllowed = practicesAllowed && result.intent==='cost_plan';
    companion('estimate-handoff','cost-practice','../business-cost-practice/index.html','estimatePractice',
      estimateAllowed,'estimateHint');
    const quoteTools=ids('quote-tools');
    quoteTools.hidden=!compareAllowed;
    if (!compareAllowed) quoteTools.open=false;
    companion('quote-handoff','quote-practice','../local-quote-preview/index.html','quotePractice',compareAllowed);
    companion('customer-handoff','first-customer-practice','../first-customer-practice/index.html','customerPractice',
      practicesAllowed && ['first_customer','demand_test'].includes(result.intent));
    renderOperations(result);

    followForm.hidden = state === 'unavailable';
    ids('followup-label').textContent = T(clarify ? 'clarifyFollowup' : 'askMore');
    const answerHere = Boolean(clarify) && !personalTypes.has(result?.intent);
    ids('answer-clarification').hidden = !answerHere;
    const retainsQuestion = ['likely_buyer', 'operating_locality', 'business_idea', 'business_idea_or_question'].includes(clarifyCode);
    ids('answer-clarification').textContent = T(retainsQuestion ? 'useAnswer' : 'useAsNewQuestion');
    ids('skip-clarification').hidden = !Boolean(clarify) || personalTypes.has(result?.intent);
    ids('ask-followup').classList.toggle('primary', !answerHere);
    for (const el of clickActions) el.disabled = false;
    syncComposerGuard();
    if (focus && !composerGuarded()) ids('response-title').focus();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    retireTypedClear();
    if (maybeRequestTypedClear(fields.question)) return;
    const submittedQuestion=fields.question.value;
    const input = read();
    if (!present(input.idea) && !present(input.question)) {
      error(ids('form-error'), business, 'typeIdea');
      restorePrimaryFocus();
      return;
    }
    if (!present(input.question) && /[?？]\s*$/u.test(input.idea)) {
      input.question = input.idea;
      input.idea = '';
    }
    error(ids('form-error'), business);
    submit(input);
    const accepted=meta.lastInput?.question;
    acceptedInitialQuestion=present(submittedQuestion) && present(accepted)
      ? submittedQuestion.trim()===accepted?submittedQuestion:accepted : '';
    syncComposerGuard();
  });
  followForm.addEventListener('submit', event => {
    event.preventDefault();
    retireTypedClear();
    const text = followup.value;
    if (!present(text)) {
      error(ids('followup-error'), followup, 'typeFollowup');
      followup.focus();
      return;
    }
    const input = { ...(meta.lastInput ?? read()) };
    const answer = event.submitter?.value === 'answer';
    let field = 'question';
    if (answer && !meta.skipped) {
      const expected = meta.last?.clarification;
      if (expected === 'likely_buyer') field = 'buyer';
      else if (expected === 'operating_locality') field = 'locality';
      else if (expected === 'business_idea' || expected === 'business_idea_or_question') field = 'idea';
    }
    if (field==='question' && maybeRequestTypedClear(followup)) return;
    input[field] = text;
    submit(input, true, field === 'question');
  });
  ids('skip-clarification').addEventListener('click', () => {
    revokeClarificationChoice();
    meta.skipped = true;
    followup.value = '';
    error(ids('followup-error'), followup);
    render(true);
  });
  ids('language').addEventListener('change', event => {
    const visible = !response.hidden;
    meta.lang = locales.includes(event.target.value) ? event.target.value : 'te';
    localize();
    error(ids('form-error'), business);
    error(ids('followup-error'), followup);
    if (visible) render(false);
  });
  ids('reset').addEventListener('click', () => reset(true));
  ids('keep-typed-clear').addEventListener('click',()=>retireTypedClear(true));
  ids('confirm-typed-clear').addEventListener('click',()=>{
    const current=pendingClear;
    if (!clearDialog.open || !current) return;
    if (current.answer!==meta.last || current.language!==meta.lang) {
      retireTypedClear(true);
      return;
    }
    reset(true);
  });
  clearDialog.addEventListener('cancel',event=>{
    event.preventDefault();
    retireTypedClear(true);
  });
  clearDialog.addEventListener('close',()=>{
    if (!clearDialog.open) pendingClear=null;
  });
  for (const name of ['input','change']) document.addEventListener(name,()=>retireTypedClear(),true);
  ids('open-evidence-checklist').addEventListener('click',()=>{
    const answer=meta.last;
    if (composerGuarded() || evidence.view || response.hidden || ids('evidence-handoff').hidden || !canOfferEvidence(answer)) return;
    const scope=evidenceContext(answer);
    if (scope) mountEvidence(answer,scope,false);
  });
  ids('choose-clarification-buyer').addEventListener('click',()=>{
    const answer=meta.last;
    if (!clarificationScope(answer) || ids('clarification-practice').hidden) return;
    if (evidence.mode==='selected-rate') closeEvidence();
    clarificationChoice.kind='buyer';
    renderClarificationChoice(answer);
    ids('open-clarification-buyer-practice')?.focus();
  });
  ids('choose-clarification-rate').addEventListener('click',()=>{
    const answer=meta.last, scope=clarificationScope(answer);
    if (!scope || ids('clarification-practice').hidden || ids('choose-clarification-rate').hidden) return;
    if (evidence.mode==='selected-rate' && evidence.view) {
      evidenceMount.querySelector('h2')?.focus();
      return;
    }
    clarificationChoice.kind='rate';
    renderClarificationChoice(answer);
    mountEvidence(answer,scope,true);
  });
  function mountEvidence(answer,scope,selectedRate) {
    let engine;
    try {
      engine=globalThis.OpenBusinessEvidenceChecklist.create(globalThis.OpenBusinessIntake);
      const begin=input=>selectedRate?engine.beginSelectedRate({...input,selected:true}):engine.begin(input);
      const entry=begin({fictional:true,...scope});
      if (entry?.status!=='choose_topic' || !entry.topics?.length) throw new Error('checklist not routed');
      evidence.view=globalThis.OpenBusinessEvidenceView.mount(evidenceMount,{
        fictional:true,language:meta.lang,engine,entry,selectedRatePractice:selectedRate,
        reviseDeliveryScope: raw=>{
          if (!evidence.view || evidence.answer!==answer || meta.last!==answer ||
              composerGuarded() || response.hidden || !entry.topics.includes('rate_evidence') ||
              (selectedRate && (clarificationChoice.kind!=='rate' || !clarificationScope(answer))))
            return {status:'unavailable'};
          if (raw!==null && !broadDeliveryArea(raw)) return {status:'invalid'};
          // begin invalidates the former receipt. Carry an opaque indication
          // of broad-area entry only; never the entered text or an inferred role.
          const receipt=begin({
            fictional:true,context:scope.context,
            scope:{...scope.scope,deliveryKey:raw===null?null:'entered-delivery-area'},
          });
          return {status:'accepted',entry:receipt};
        },
        onRateReferenceChange: quoteOnly(answer) ? selected=>{
          if (evidence.answer!==answer || meta.last!==answer) return;
          evidence.rateReference=selected===true;
          renderWrittenQuoteOffer();
        } : undefined,
      });
      if (evidenceMount.hidden) throw new Error('checklist not mounted');
      evidence.answer=answer;
      evidence.language=meta.lang;
      evidence.mode=selectedRate?'selected-rate':'routed';
      renderEvidenceOffer(answer);
      evidenceMount.querySelector(selectedRate?'[data-evidence-focus="role"]':'h2')?.focus();
    } catch {
      try { engine?.clear(); } catch { /* No alternate provider or fallback. */ }
      closeEvidence();
      if (selectedRate) {
        clarificationChoice.kind=null;
        renderClarificationChoice(answer);
      } else evidence.failedAnswer=answer;
      renderEvidenceOffer(answer);
      announce(T('evidenceUnavailable'));
      ids('response-title').focus();
    }
  }
  function returnToQuoteReference(){
    closeWrittenQuote();
    renderWrittenQuoteOffer();
    (ids('written-quote-review-handoff').hidden
      ? evidenceMount.querySelector('[data-evidence-focus="check"]')||ids('response-title')
      : ids('open-written-quote-review')).focus();
  }
  ids('open-written-quote-review').addEventListener('click',()=>{
    if (composerGuarded() || !canOfferWrittenQuote() || ids('written-quote-review-handoff').hidden) return;
    if (writtenQuote.view) { returnToQuoteReference(); return; }
    try {
      // This is a different, script-known practice scenario. Do not pass the
      // founder's selected reference, role, text, localities, or draft.
      writtenQuote.view=globalThis.OpenBusinessEvidenceRecordView.mount(writtenQuoteMount,{
        fictional:true,language:meta.lang,
      });
      if (writtenQuoteMount.hidden) throw new Error('written quote practice not mounted');
      writtenQuote.language=meta.lang;
      ids('written-quote-review-panel').hidden=false;
      ids('open-written-quote-review').setAttribute('aria-expanded','true');
      writtenQuoteMount.querySelector('[data-written-quote-focus="title"]')?.focus();
    } catch {
      closeWrittenQuote();
      writtenQuote.failed=true;
      renderWrittenQuoteOffer();
      announce(T('writtenQuoteUnavailable'));
      (evidenceMount.querySelector('[data-evidence-focus="check"]')||ids('response-title')).focus();
    }
  });
  ids('close-written-quote-review').addEventListener('click',()=>{
    if (writtenQuote.view) returnToQuoteReference();
  });
  evidenceMount.addEventListener('click',event=>{
    if (!event.target.closest('[data-evidence-action="clear"]')||!evidence.view) return;
    event.preventDefault();
    event.stopPropagation();
    const selectedRate=evidence.mode==='selected-rate';
    closeEvidence();
    if (selectedRate) clarificationChoice.kind=null;
    renderEvidenceOffer(meta.last);
    if (selectedRate) renderClarificationChoice(meta.last);
    announce(T('evidenceCleared'));
    (selectedRate&&!ids('clarification-practice').hidden?ids('choose-clarification-rate'):
      ids('evidence-handoff').hidden?ids('response-title'):ids('open-evidence-checklist')).focus();
  },true);
  ids('review-rehearsal-scope').addEventListener('click', () => {
    if (composerGuarded() || response.hidden || ids('rehearsal-cue').hidden || decision.last?.action!=='review_changed_plan') return;
    const reviewed=decision.workflow?.acknowledge({draft:decision.receipt,reviewed:true});
    if (!reviewed) return;
    decision.receipt=reviewed;
    render(false);
    (ids('rehearsal-cue').hidden ? ids('response-title') : ids('rehearsal-cue-text')).focus();
  });
  for (const [key, el] of Object.entries({...fields,...explicitLocations})) {
    el.addEventListener('input',()=>{
      revokeClarificationChoice();
      // A question composer can contain a clear request in progress. Do not
      // destroy the accepted turn before classifying the submitted question.
      if (key==='question' && supportsTypedClear()) {
        initialComposerEdited=true;
        shieldQuestionDraft(el.value);
        return;
      }
      invalidate({
        preserveOperations:['buyer','locality','sellingLocality','operatingLocality'].includes(key),
        preserveDecision:true,
      });
    });
  }
  ids('open-operations').addEventListener('click', () => {
    if (composerGuarded() || operations.view || !ordinaryResult(meta.last) || !globalThis.OpenBusinessOperations?.plan || !globalThis.OpenBusinessOperationsView?.mount) return;
    const context=contextForOperations(meta.last);
    if (!context) return;
    operationsMount.hidden=false;
    operations.view=globalThis.OpenBusinessOperationsView.mount(operationsMount,{
      fictional:true,language:meta.lang,context,engine:{plan:guardedOperations},
      finishAccessory:firstOrderOffer,
    });
    operations.context=context;
    operations.lang=meta.lang;
    ids('operations-handoff').hidden=true;
    ids('open-operations').setAttribute('aria-expanded','true');
    renderFirstOrderOffer();
  });
  function returnToFinish(){
    closeFirstOrder();
    renderFirstOrderOffer();
    (firstOrderOffer.hidden
      ? operationsMount.querySelector('[data-op-focus="stage-finish"]')||ids('response-title')
      : firstOrderLaunch).focus();
  }
  firstOrderLaunch.addEventListener('click',()=>{
    if (composerGuarded() || !canOfferFirstOrder() || firstOrderOffer.hidden) return;
    if (firstOrder.view) { returnToFinish(); return; }
    try {
      // The fictional sample never receives the founder's order, plan, terms or records.
      firstOrder.view=globalThis.OpenBusinessFirstOrderCloseView.mount(firstOrderMount,{
        fictional:true,language:meta.lang,
      });
      if (firstOrderMount.hidden) throw new Error('first-order practice not mounted');
      firstOrder.language=meta.lang;
      firstOrderPanel.hidden=false;
      firstOrderLaunch.setAttribute('aria-expanded','true');
      firstOrderMount.querySelector('[data-first-order-focus="title"]')?.focus();
    } catch {
      closeFirstOrder();
      firstOrder.failed=true;
      renderFirstOrderOffer();
      announce(T('firstOrderUnavailable'));
      (operationsMount.querySelector('[data-op-focus="stage-finish"]')||ids('response-title')).focus();
    }
  });
  firstOrderDismiss.addEventListener('click',()=>{
    if (firstOrder.view) returnToFinish();
  });
  for (const name of ['input','change']) operationsMount.addEventListener(name, e=>{
    if (!e.target.matches(operationsControlSelector)) return;
    localDraftEdits.add(e.target);
    firstOrder.pendingEdit=true;
    renderFirstOrderOffer();
  });
  // The operations editor keeps its own context. Retire the exercise before
  // any revision and reoffer a blank one only after the editor is accepted.
  for (const [eventName,selector] of [['submit','[data-op-form]'],['click','[data-op-action^="restore-"]']]){
    operationsMount.addEventListener(eventName,event=>{
      if(event.target.closest(selector)) closeFirstOrder();
    },true);
    operationsMount.addEventListener(eventName,event=>{
      if(!event.target.closest(selector)) return;
      firstOrder.pendingEdit=false;
      renderFirstOrderOffer();
    });
  }
  operationsMount.addEventListener('click',e=>{
    if (!e.target.closest('[data-op-action="stop"]')) return;
    e.preventDefault();
    e.stopPropagation();
    reset(true);
  },true);
  followup.addEventListener('input', () => {
    revokeClarificationChoice();
    error(ids('followup-error'), followup);
    if (supportsTypedClear()) {
      shieldQuestionDraft(followup.value);
      return;
    }
    if (evidence.view) closeEvidence();
    if (!response.hidden) renderEvidenceOffer(meta.last);
    renderFirstOrderOffer();
  });
  window.addEventListener('pagehide',()=>retireTypedClear());
  window.addEventListener('popstate',event=>{
    if (!pendingClear || !clearDialog.open) return;
    // A same-document Back while confirming dismisses only the prompt.
    // Ordinary history and BFCache behavior stays unchanged otherwise.
    retireTypedClear(true);
    event.stopImmediatePropagation();
  },true);
  window.addEventListener('pagehide', revokeClarificationChoice);
  window.addEventListener('pagehide', closeWrittenQuote);
  window.addEventListener('pagehide', closeFirstOrder);
  window.addEventListener('popstate', closeFirstOrder);
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) closeFirstOrder(); });
  window.addEventListener('pageshow', event => { if (event.persisted) reset(false); });
  form.noValidate = true;
  ids('language').value = meta.lang;
  reset(false);
  localize();
})();
