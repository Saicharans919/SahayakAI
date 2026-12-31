import type { CanvasLocale } from "../founder_canvas/model";
import type { CustomerFinding, CustomerHypothesis, CustomerNext } from "./buyer-basis";

type Copy = Readonly<{
  open: string; title: string; guard: string; offer: string; unit: string; price: string; hypothesis: string;
  check: string; question: string; result: string; review: string; close: string; amountIssue: string; decision: string;
  hypotheses: Readonly<Record<CustomerHypothesis, string>>;
  prompts: Readonly<Record<CustomerHypothesis, string>>;
  findings: Readonly<Record<CustomerFinding, string>>;
  next: Readonly<Record<CustomerNext, string>>;
  act: Readonly<Record<CustomerNext, string>>;
}>;

export const customerCheckCopy: Readonly<Record<CanvasLocale, Copy>> = {
  en: {
    open: "Check one buyer assumption without spending", title: "A no-spend buyer check",
    guard: "Prepare one question or record what you already noticed. No names, orders, messages or payments. One answer is not proof of demand and does not clear a cost hold.",
    offer: "Current offer", unit: "One selling unit", price: "Price to ask about for one selling unit (₹)",
    hypothesis: "What do you want to find out?", check: "Review this question", question: "Question to consider for this exact offer and price",
    result: "What do you actually know about this offer and price?", review: "Review this observation", close: "Close this check",
    amountIssue: "Use a valid price per unit, including zero only if you mean free.", decision: "Buyer check (not verified demand)",
    hypotheses: { repeatNeed: "People have this need repeatedly", easierThanCurrent: "This might be easier than what buyers use now",
      needsSmallerOffer: "A smaller version might be more useful" },
    prompts: { repeatNeed: "When did you last need something like this? At this price, what would you do next?",
      easierThanCurrent: "What do you use now? At this price, what would have to be easier for you to consider this?",
      needsSmallerOffer: "At this price and size, would you consider this, or would a smaller version suit you better? Why?" },
    findings: { unknown: "I don’t know yet", hypothetical: "This is only something I imagined", observedNotAtPrice: "I heard that this exact price was too high",
      observedWrongOffer: "I saw or heard that this offer didn’t meet the need", observedSmaller: "I heard a preference for a smaller version",
      observedWouldConsider: "Someone said they would consider this offer at this price", observedUnclear: "I checked, but the answer wasn’t clear" },
    next: {
      nextNoSpendCheck: "No clear response yet. Keep this as a question and check another detail without spending.",
      revisePrice: "Check a different price for the same selling unit. Don’t change your cost or cash figures from this answer.",
      reviseOffer: "Revise what one unit gives the buyer, then review the new offer from scratch.",
      reviewSmaller: "Consider a genuinely smaller version. Enter its actual scope, time and costs and review them again; don’t scale the old quote.",
      continueEvaluation: "That is one reported sign of interest, not an order. Check whether the same need recurs before relying on it.",
    },
    act: { nextNoSpendCheck: "Prepare another no-spend question", revisePrice: "Try a different question price",
      reviseOffer: "Edit the offer", reviewSmaller: "Edit a smaller version", continueEvaluation: "Check another assumption" },
  },
  te: {
    open: "ఖర్చు లేకుండా కొనేవారి గురించి ఒక విషయం చూడండి", title: "ఖర్చు లేని కొనుగోలుదారు పరిశీలన",
    guard: "ఒక ప్రశ్న సిద్ధం చేసుకోండి లేదా ఇప్పటికే గమనించినది నమోదు చేయండి. పేర్లు, ఆర్డర్లు, సందేశాలు, చెల్లింపులు వద్దు. ఒక జవాబు డిమాండ్‌కి రుజువు కాదు; ఖర్చు ఆపిన కారణాన్ని మార్చదు.",
    offer: "ఇప్పటి ఆఫర్", unit: "అమ్మే ఒక్క యూనిట్", price: "అమ్మే ఒక్క యూనిట్‌కి అడగాలనుకున్న ధర (₹)",
    hypothesis: "ఏ విషయం తెలుసుకోవాలనుకుంటున్నారు?", check: "ఈ ప్రశ్నను చూడండి", question: "ఈ ఆఫర్‌కి, ఈ ధరకి ఆలోచించాల్సిన ప్రశ్న",
    result: "ఈ ఆఫర్‌, ఈ ధర గురించి నిజంగా ఏమి తెలుసు?", review: "గమనించినది చూడండి", close: "ఈ పరిశీలన మూసేయండి",
    amountIssue: "ఒక్క యూనిట్‌కి సరైన ధర రాయండి. ఉచితమైతేనే సున్నా రాయండి.", decision: "కొనేవారి గురించి పరిశీలన (డిమాండ్‌కి రుజువు కాదు)",
    hypotheses: { repeatNeed: "ఈ అవసరం మళ్లీ మళ్లీ వస్తుంది", easierThanCurrent: "ఇప్పుడు వాడేదానికంటే ఇది సులభంగా ఉండొచ్చు",
      needsSmallerOffer: "చిన్న రూపం ఎక్కువ ఉపయోగపడొచ్చు" },
    prompts: { repeatNeed: "ఇలాంటిది చివరిసారి ఎప్పుడు అవసరమైంది? ఈ ధరకి మీరు ఏం చేస్తారు?",
      easierThanCurrent: "ఇప్పుడు ఏది వాడుతున్నారు? ఈ ధరకి ఇది ఆలోచించాలంటే ఏ పని సులభం కావాలి?",
      needsSmallerOffer: "ఈ ధరకి, ఈ పరిమాణంలో ఇది చూస్తారా? లేక చిన్న రూపం మీకు సరిపోతుందా? ఎందుకు?" },
    findings: { unknown: "ఇంకా తెలియదు", hypothetical: "ఇది నేను ఊహించినది మాత్రమే", observedNotAtPrice: "ఈ ధర ఎక్కువని విన్నాను",
      observedWrongOffer: "ఈ ఆఫర్ అవసరానికి సరిపోలేదని చూశాను లేదా విన్నాను", observedSmaller: "చిన్న రూపం కావాలని విన్నాను",
      observedWouldConsider: "ఈ ధరకి ఈ ఆఫర్‌ని ఆలోచిస్తామని ఒకరు చెప్పారు", observedUnclear: "చూశాను కానీ జవాబు స్పష్టంగా లేదు" },
    next: {
      nextNoSpendCheck: "స్పష్టమైన జవాబు లేదు. ప్రశ్నగా ఉంచి ఇంకొక విషయం ఖర్చు లేకుండా చూడండి.",
      revisePrice: "అదే యూనిట్‌కి ఇంకో ధర గురించి చూడండి. ఈ జవాబుతో ఖర్చు లేదా చేతిలో డబ్బు లెక్క మార్చకండి.",
      reviseOffer: "ఒక్క యూనిట్‌లో కొనేవారికి ఏమి ఇస్తారో మార్చి, కొత్త ఆఫర్‌ను మళ్లీ చూడండి.",
      reviewSmaller: "నిజంగా చిన్న రూపాన్ని ఆలోచించండి. దాని పరిమాణం, సమయం, ఖర్చులు కొత్తగా చూసుకోండి; పాత కోట్‌ని అనుపాతంలో మార్చకండి.",
      continueEvaluation: "ఇది ఒకరు తెలిపిన ఆసక్తి మాత్రమే, ఆర్డర్ కాదు. ఇదే అవసరం మళ్లీ వస్తుందో చూడండి.",
    },
    act: { nextNoSpendCheck: "ఖర్చు లేని ఇంకో ప్రశ్న సిద్ధం చేయండి", revisePrice: "ప్రశ్నలో మరో ధర చూడండి",
      reviseOffer: "ఆఫర్ మార్చండి", reviewSmaller: "చిన్న రూపాన్ని మార్చి చూడండి", continueEvaluation: "ఇంకో ఊహను పరిశీలించండి" },
  },
  hi: {
    open: "बिना खर्च खरीदार से जुड़ी एक बात जाँचें", title: "बिना खर्च खरीदार की ज़रूरत जाँचें",
    guard: "एक सवाल तैयार करें या जो पहले देखा है वही दर्ज करें। नाम, ऑर्डर, संदेश या भुगतान नहीं। एक जवाब माँग का सबूत नहीं है और खर्च की रोक नहीं हटाता।",
    offer: "मौजूदा ऑफ़र", unit: "बिक्री की एक इकाई", price: "बिक्री की एक इकाई की पूछने वाली कीमत (₹)",
    hypothesis: "आप क्या जानना चाहते हैं?", check: "यह सवाल देखें", question: "इसी ऑफ़र और कीमत पर सोचने का सवाल",
    result: "इस ऑफ़र और कीमत के बारे में आपको वास्तव में क्या पता है?", review: "इसे देखकर अगला कदम चुनें",
    close: "यह जाँच बंद करें", amountIssue: "एक इकाई की सही कीमत भरें। शून्य तभी भरें जब मुफ़्त हो।",
    decision: "खरीदार की जाँच (पक्की माँग नहीं)",
    hypotheses: { repeatNeed: "यह ज़रूरत बार-बार आती है", easierThanCurrent: "यह मौजूदा तरीके से आसान हो सकता है",
      needsSmallerOffer: "एक छोटा रूप ज़्यादा काम आ सकता है" },
    prompts: { repeatNeed: "ऐसी चीज़ की पिछली बार कब ज़रूरत पड़ी? इस कीमत पर आप क्या करेंगे?",
      easierThanCurrent: "अभी आप क्या इस्तेमाल करते हैं? इस कीमत पर सोचने के लिए क्या आसान होना चाहिए?",
      needsSmallerOffer: "इस कीमत और आकार पर आप इसे सोचेंगे, या छोटा रूप बेहतर लगेगा? क्यों?" },
    findings: { unknown: "अभी नहीं पता", hypothetical: "यह सिर्फ़ मेरी कल्पना है", observedNotAtPrice: "सुना कि यही कीमत ज़्यादा थी",
      observedWrongOffer: "देखा या सुना कि यह ऑफ़र ज़रूरत के मुताबिक नहीं था", observedSmaller: "सुना कि छोटा रूप बेहतर रहेगा",
      observedWouldConsider: "किसी ने कहा कि इस कीमत पर इस ऑफ़र के बारे में सोचेंगे", observedUnclear: "जाँचा, पर जवाब साफ़ नहीं था" },
    next: {
      nextNoSpendCheck: "साफ़ जवाब नहीं मिला। सवाल खुला रखें और एक और बात बिना खर्च जाँचें।",
      revisePrice: "उसी बिक्री इकाई की दूसरी कीमत जाँचें। इस जवाब से खर्च या हाथ की रकम न बदलें।",
      reviseOffer: "बदलें कि एक इकाई में खरीदार को क्या मिलेगा। नया ऑफ़र फिर से जाँचें।",
      reviewSmaller: "वाकई छोटे रूप पर सोचें। उसकी मात्रा, समय और लागत फिर से दर्ज करें; पुराने कोटेशन को अनुपात में न बदलें।",
      continueEvaluation: "एक व्यक्ति ने दिलचस्पी बताई है, यह ऑर्डर नहीं है। इस पर भरोसा करने से पहले देखें कि ऐसी ज़रूरत फिर आती है या नहीं।",
    },
    act: { nextNoSpendCheck: "बिना खर्च अगला सवाल तैयार करें", revisePrice: "सवाल में दूसरी कीमत रखें",
      reviseOffer: "ऑफ़र बदलें", reviewSmaller: "छोटा रूप बदलकर देखें", continueEvaluation: "एक और अनुमान जाँचें" },
  },
};

type RevisionCopy = Readonly<{
  title: string; intro: string; offer: string; quantity: string; price: string; create: string; back: string;
  prepare: string; history: string; boundary: string; authoredPrice: string;
  issues: Readonly<Record<"offer" | "quantity" | "price" | "sameOffer" | "samePrice" | "notSmaller", string>>;
}>;

export const revisedTrialCopy: Readonly<Record<CanvasLocale, RevisionCopy>> = {
  en: {
    title: "Create a revised trial", intro: "Enter the exact revised offer, quantity and price for the same selling unit. You’ll review costs, cash, spending limit and paid sales from scratch.",
    offer: "Revised offer", quantity: "Quantity for the revised trial", price: "Revised selling price per unit (₹)",
    create: "Create the revised trial", back: "Back to the buyer check", prepare: "Prepare a revised trial",
    history: "Earlier buyer response", boundary: "This is history, not evidence for the revised trial. It does not approve spending.",
    authoredPrice: "Price you entered for the revised trial (₹)",
    issues: { offer: "Describe the revised offer without names or contact details.", quantity: "Enter a positive whole quantity.",
      price: "Enter a valid per-unit price. Use zero only if you mean free.", sameOffer: "Change what the buyer gets in this offer.",
      samePrice: "Enter a different price from the earlier question.", notSmaller: "Enter fewer units than the earlier trial." },
  },
  te: {
    title: "మార్చిన ప్రయత్నం సిద్ధం చేయండి", intro: "అదే అమ్మే యూనిట్‌కి కొత్త ఆఫర్, పరిమాణం, ధర రాయండి. ఖర్చు, చేతిలో డబ్బు, ఖర్చు పరిమితి, అమ్మకాల లెక్క మళ్లీ చూడాలి.",
    offer: "మార్చిన ఆఫర్", quantity: "మార్చిన ప్రయత్నంలో పరిమాణం", price: "ఒక్క యూనిట్‌కి మార్చిన అమ్మకం ధర (₹)",
    create: "మార్చిన ప్రయత్నం సిద్ధం చేయండి", back: "కొనేవారి పరిశీలనకు వెనక్కి", prepare: "ప్రయత్నాన్ని మార్చి చూడండి",
    history: "కొనేవారు ముందు చెప్పింది", boundary: "ఇది పాత సమాచారం మాత్రమే. కొత్త ప్రయత్నానికి రుజువు కాదు; ఖర్చు చేయడానికి అనుమతి కాదు.",
    authoredPrice: "మార్చిన ప్రయత్నానికి మీరు రాసిన ధర (₹)",
    issues: { offer: "పేర్లు, సంప్రదింపు వివరాలు లేకుండా మార్చిన ఆఫర్ రాయండి.", quantity: "సున్నా కంటే ఎక్కువ పూర్తి సంఖ్య రాయండి.",
      price: "ఒక్క యూనిట్ ధర రాయండి. ఉచితమైతేనే సున్నా రాయండి.", sameOffer: "కొనేవారికి ఏమి ఇస్తారో మార్చండి.",
      samePrice: "ముందు అడిగిన ధర కాకుండా మరో ధర రాయండి.", notSmaller: "పాత ప్రయత్నం కంటే తక్కువ యూనిట్లు రాయండి." },
  },
  hi: {
    title: "बदला हुआ परीक्षण तैयार करें", intro: "उसी बिक्री इकाई के लिए नया ऑफ़र, मात्रा और कीमत भरें। लागत, हाथ के पैसे, खर्च की सीमा और भुगतान वाली बिक्री नए सिरे से जाँची जाएगी।",
    offer: "बदला हुआ ऑफ़र", quantity: "बदले हुए परीक्षण की मात्रा", price: "बदली हुई बिक्री कीमत प्रति इकाई (₹)",
    create: "बदला हुआ परीक्षण बनाएँ", back: "खरीदार की जाँच पर वापस", prepare: "बदला हुआ परीक्षण तैयार करें",
    history: "खरीदार का पहले का जवाब", boundary: "यह सिर्फ़ पहले की बात है, नए परीक्षण का सबूत नहीं। इससे खर्च की अनुमति नहीं मिलती।",
    authoredPrice: "बदले हुए परीक्षण के लिए आपकी दर्ज कीमत (₹)",
    issues: { offer: "नाम या संपर्क के बिना बदला हुआ ऑफ़र बताएँ।", quantity: "शून्य से बड़ी पूरी संख्या दर्ज करें।",
      price: "एक इकाई की सही कीमत दें। मुफ़्त होने पर ही शून्य भरें।", sameOffer: "बदलें कि इस ऑफ़र में खरीदार को क्या मिलेगा।",
      samePrice: "पहले पूछी गई कीमत से अलग कीमत दर्ज करें।", notSmaller: "पहले के परीक्षण से कम इकाइयाँ भरें।" },
  },
};

export const reportedBuyerPriceCopy = {
  en: {
    open: "They said an exact amount", skip: "Skip the amount",
    private: "Enter only the amount they actually said for one unit. Leave it out if you don't know. No name or contact details.",
    amount: "Amount they said for one unit (₹)", day: "Day you heard that amount",
    confirm: "I heard this exact amount on that date for the same offer, one selling unit, and the selling area and route in my current review.",
    title: "What this reported price could cover", cost: "Reviewed costs for this lot", upper: "Most this lot would bring in if every unit sold and was paid for",
    gap: "Short even if every unit is paid for",
    shortEvenAllPaid: "Even if every unit sold and was paid for, this price would not cover these costs. Revise the trial or use a no-spend paper step.",
    couldCover: "This price could cover these reviewed costs if every unit sold and was paid for. Keep testing without spending.",
    boundary: "One answer, not demand, a sale, money received, or approval to spend.",
    amountQuestion: "What exact amount did they say for one unit? If they didn't give one, skip the amount.",
    dayQuestion: "Did you hear it on the date shown in the current review? Enter the day you actually heard it to compare.",
    scopeQuestion: "Can you confirm this was for the same offer, unit, selling area and route as the current review?",
    costQuestion: "Can you review a complete, comparable cost for this exact lot? This check cannot use old or mixed-timing costs.",
    use: "Use this price as a trial scenario",
  },
  te: {
    open: "వాళ్లు ఒక ఖచ్చితమైన మొత్తం చెప్పారు", skip: "మొత్తం రాయకుండా వదలండి",
    private: "ఒక యూనిట్‌కి వాళ్లు నిజంగా చెప్పిన మొత్తమే రాయండి. తెలియకపోతే వదలండి. పేరు, సంప్రదింపు వివరాలు వద్దు.",
    amount: "ఒక యూనిట్‌కి వాళ్లు చెప్పిన మొత్తం (₹)", day: "ఆ మొత్తం మీరు విన్న రోజు",
    confirm: "ఆ రోజున, ఇప్పుడు చూసుకున్న అదే ఆఫర్‌, ఒక యూనిట్‌, అమ్మే ప్రాంతం, అమ్మే విధానానికి ఈ మొత్తమే విన్నాను.",
    title: "వాళ్లు చెప్పిన ఈ ధరతో ఎంత ఖర్చు తిరిగి రావచ్చు", cost: "ఈ బ్యాచ్‌కి చూసుకున్న ఖర్చు",
    upper: "అన్నీ అమ్ముడై, అన్నింటికీ డబ్బు అందితే గరిష్ఠంగా వచ్చే మొత్తం",
    gap: "అన్నింటికీ డబ్బు అందినా తక్కువ పడే మొత్తం",
    shortEvenAllPaid: "అన్నీ అమ్ముడై డబ్బు అందినా ఈ ధరతో ఈ ఖర్చు తిరిగి రాదు. పరీక్షను మార్చండి లేదా ఖర్చు లేని కాగితం సాధన ఎంచుకోండి.",
    couldCover: "అన్నీ అమ్ముడై డబ్బు అందితే ఈ ధరతో చూసుకున్న ఖర్చు తిరిగి రావచ్చు. ఖర్చు చేయకుండా ఇంకా తెలుసుకోండి.",
    boundary: "ఇది ఒక్కరి మాట మాత్రమే. డిమాండ్‌, అమ్మకం, అందిన డబ్బు లేదా ఖర్చు చేయడానికి అనుమతి కాదు.",
    amountQuestion: "ఒక యూనిట్‌కి వాళ్లు ఎంత చెప్పారు? మొత్తం చెప్పకపోతే వదిలేయండి.",
    dayQuestion: "ఇప్పుడు చూసుకున్న తేదీనే విన్నారా? పోల్చాలంటే నిజంగా విన్న రోజు రాయండి.",
    scopeQuestion: "ఇది ఇప్పుడు చూసుకున్న అదే ఆఫర్‌, యూనిట్‌, అమ్మే ప్రాంతం, అమ్మే విధానానికి అని చెప్పగలరా?",
    costQuestion: "ఈ బ్యాచ్ మొత్తం ఖర్చును పోల్చగలిగేలా మళ్లీ చూసుకోగలరా? పాత ఖర్చులు లేదా వేర్వేరు సమయాల్లో చెల్లించే ఖర్చులను ఇక్కడ కలపలేం.",
    use: "ఈ ధరను ఒక పరీక్షలో వాడి చూడండి",
  },
  hi: {
    open: "उन्होंने ठीक-ठीक रकम बताई", skip: "रकम छोड़ें",
    private: "सिर्फ वह रकम लिखें जो उन्होंने एक इकाई के लिए सच में बताई। पता न हो तो छोड़ दें। नाम या संपर्क की जानकारी न दें।",
    amount: "एक इकाई के लिए उनकी बताई रकम (₹)", day: "जिस दिन यह रकम सुनी",
    confirm: "उस दिन मैंने यही रकम सुनी थी, उसी पेशकश, एक इकाई, और बिक्री के उसी इलाके और तरीके के लिए जो अभी की समीक्षा में हैं।",
    title: "बताई गई इस कीमत से कितना खर्च निकल सकता है", cost: "इस खेप के जाँचे हुए खर्च",
    upper: "अगर हर इकाई बिके और उसके पैसे मिलें तो इस खेप से मिलने वाली अधिकतम रकम",
    gap: "सब इकाइयों के पैसे मिलने पर भी कमी",
    shortEvenAllPaid: "सब इकाइयाँ बिकें और उनके पैसे मिलें, तब भी इस कीमत से खर्च नहीं निकलेगा। परीक्षण बदलें या बिना खर्च वाला कागज़ी कदम चुनें।",
    couldCover: "अगर सब इकाइयाँ बिकें और पैसे मिलें, तो इस कीमत से जाँचे हुए खर्च निकल सकते हैं। बिना पैसे खर्च किए और पता करें।",
    boundary: "यह एक जवाब है, माँग, बिक्री, मिली रकम या खर्च करने की अनुमति नहीं।",
    amountQuestion: "उन्होंने एक इकाई की ठीक कितनी रकम बताई? अगर कोई रकम नहीं बताई, तो इसे छोड़ें।",
    dayQuestion: "क्या यह रकम अभी की समीक्षा में लिखी तारीख को सुनी? तुलना के लिए वही दिन लिखें जिस दिन सच में सुनी थी।",
    scopeQuestion: "क्या यह अभी की समीक्षा वाली उसी पेशकश, इकाई, बिक्री के इलाके और तरीके के लिए था?",
    costQuestion: "क्या इसी खेप के पूरे, तुलना करने लायक खर्च जाँच सकते हैं? यहाँ पुराने या अलग-अलग समय पर देय खर्च नहीं जोड़ सकते।",
    use: "इस कीमत को परीक्षण के लिए रखें",
  },
} as const;
