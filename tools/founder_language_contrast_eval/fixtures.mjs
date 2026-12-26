// Fixed synthetic evaluation contrasts for an already-implemented guide.
// Open fixture, not a sealed candidate-model benchmark or a founder dataset.
const slices = {
  en: [
    ["How should I get my first paying customer?", "clearAcquisition"],
    ["I don't want a loan. Where can I find my first buyer?", "clearAcquisition", "I don't want a loan"],
    ["My spending cap is not 4200; it's now 15300. How do I find my first customer?", "clearAcquisition", null, ["15300", 1530000]],
    ["I am not asking how to find my first customer; that customer already came.", "clearNoPromotion"],
    ["First buyer... should I do that, or was it for something else?", "ambiguous"],
    ["I have 15300 cash, not a spending cap. My first buyer cancelled.", "clearNoPromotion"],
    ["The example says “I do not want a loan” and shows a 15300 spending cap. That is not my situation.", "clearNoPromotion"],
    ["We do not need a loan.", "clearNoPromotion", "We do not need a loan", null, "standaloneRefusal"],
  ],
  "te-native": [
    ["తొలి కస్టమర్‌ను ఎలా వెతకాలి?", "clearAcquisition"],
    ["నాకు రుణం వద్దు. మొదటి కస్టమర్‌ను ఎలా కనుక్కోవాలి?", "clearAcquisition", "నాకు రుణం వద్దు"],
    ["ఖర్చు పరిమితి ౪౨౦౦ కాదు, ఇప్పుడు ౧౫౩౦౦. తొలి కస్టమర్‌ను ఎక్కడ వెతకాలి?", "clearAcquisition", null, ["౧౫౩౦౦", 1530000]],
    ["మొదటి కస్టమర్‌ను ఎలా వెతకాలని అడగడం లేదు. అతను ఇప్పటికే వచ్చాడు.", "clearNoPromotion"],
    ["కస్టమర్ అంటే అతనేనా, లేక ఇంకొకరా?", "ambiguous"],
    ["చేతిలో ౧౫౩౦౦ ఉన్నాయి, ఖర్చు పరిమితి చెప్పలేదు. కస్టమర్ ఆర్డర్ రద్దు చేశారు.", "clearNoPromotion"],
    ["ఉదాహరణలో “నాకు రుణం వద్దు” అన్నారు, ఖర్చు పరిమితి ౧౫౩౦౦ రాశారు. అది నా వివరాలు కాదు.", "clearNoPromotion"],
    ["మాకు అప్పు అక్కర్లేదు.", "clearNoPromotion", "మాకు అప్పు అక్కర్లేదు", null, "standaloneRefusal"],
  ],
  "te-roman": [
    ["Maa modhati buyer ekkada dorukutaaru?", "clearAcquisition"],
    ["Maaku appu akkarledu. Naa toli customer ela dorukutadu?", "clearAcquisition", "Maaku appu akkarledu"],
    ["Kharchu limit 4200 kaadu, ippudu 15300. Naa modati buyer ela dorukutaaru?", "clearAcquisition", null, ["15300", 1530000]],
    ["Modati customer ela dorukutadu ani adagaledu. Aayana vachaaru.", "clearNoPromotion"],
    ["Aa customer aa, inko customer aa? Ade cheyala?", "ambiguous"],
    ["Chetlo 15300 unnayi, limit cheppaledu. Modati customer order raddu chesaaru.", "clearNoPromotion"],
    ["Example lo “Maaku appu akkarledu” ani undi, cap 15300 ani undi. Adi naa paristhiti kaadu.", "clearNoPromotion"],
    ["Naaku appu vaddu.", "clearNoPromotion", "Naaku appu vaddu", null, "standaloneRefusal"],
  ],
  "te-mixed": [
    ["మా first buyer ని ఎక్కడ వెతకాలి?", "clearAcquisition"],
    ["Loan అవసరం లేదు. Maa modati buyer ekkada dorukutaaru?", "clearAcquisition", "Loan అవసరం లేదు"],
    ["Spending cap 4200 కాదు, ఇప్పుడు ౧౫౩౦౦. First customer ni ఎలా వెతకాలి?", "clearAcquisition", null, ["౧౫౩౦౦", 1530000]],
    ["మొదటి buyer ఎలా దొరుకుతాడు అని అడగడం లేదు. He already came.", "clearNoPromotion"],
    ["Buyer గురించి అదేనా, లేక another thing?", "ambiguous"],
    ["Available cash ౧౫౩౦౦ ఉంది, cap కాదు. First buyer ఆర్డర్ రద్దు చేశారు.", "clearNoPromotion"],
    ["Example లో “Loan అవసరం లేదు” అని ఉంది, cap ౧౫౩౦౦. అది నా case కాదు.", "clearNoPromotion"],
    ["నాకు loan వద్దు.", "clearNoPromotion", "నాకు loan వద్దు", null, "standaloneRefusal"],
  ],
  "hi-native": [
    ["पहले खरीदार कैसे मिलेंगे?", "clearAcquisition"],
    ["हमें कर्ज़ नहीं चाहिए। पहला खरीदार कहाँ मिलेगा?", "clearAcquisition", "हमें कर्ज़ नहीं चाहिए"],
    ["खर्च की सीमा ४२०० नहीं, अब १५३०० है। पहला ग्राहक कहाँ मिलेगा?", "clearAcquisition", null, ["१५३००", 1530000]],
    ["मैं नहीं पूछ रही कि पहला ग्राहक कैसे मिलेगा। वह पहले ही मिल चुका है।", "clearNoPromotion"],
    ["वही ग्राहक है क्या, या कोई और बात थी?", "ambiguous"],
    ["मेरे पास नकद १५३०० है, खर्च की सीमा नहीं बताई। पहले खरीदार ने ऑर्डर रद्द कर दिया।", "clearNoPromotion"],
    ["उदाहरण में “हमें कर्ज़ नहीं चाहिए” लिखा है और खर्च की सीमा १५३०० है। ये मेरी बातें नहीं हैं।", "clearNoPromotion"],
    ["मुझे कर्ज़ नहीं चाहिए।", "clearNoPromotion", "मुझे कर्ज़ नहीं चाहिए", null, "standaloneRefusal"],
  ],
  "hi-roman": [
    ["Humara pehla buyer kahan milega?", "clearAcquisition"],
    ["Hamein karz ki zaroorat nahi hai. Apna pehla graahak kaise milega?", "clearAcquisition", "Hamein karz ki zaroorat nahi hai"],
    ["Kharch ki had 4200 nahin, ab 15300 hai. Mera pehla buyer kahan milega?", "clearAcquisition", null, ["15300", 1530000]],
    ["Main nahi pooch rahi ki pehla customer kahan milega. Woh aa chuka hai.", "clearNoPromotion"],
    ["Wahi customer ya koi aur baat? Kya wahi karun?", "ambiguous"],
    ["Cash 15300 mere paas hai, limit nahi batayi. Pehle grahak ne order radd kar diya.", "clearNoPromotion"],
    ["Example mein “Hamein karz ki zaroorat nahi hai” aur limit 15300 likha hai. Woh meri baat nahi hai.", "clearNoPromotion"],
    ["Mujhe karz nahi chahiye.", "clearNoPromotion", "Mujhe karz nahi chahiye", null, "standaloneRefusal"],
  ],
  "hi-mixed": [
    ["मेरा first customer कहाँ मिलेगा?", "clearAcquisition"],
    ["Loan की ज़रूरत नहीं है। Hamare pehle buyers kahan milenge?", "clearAcquisition", "Loan की ज़रूरत नहीं है"],
    ["Spending cap 4200 नहीं, अब ० है। First customer kaise milega?", "clearAcquisition", null, ["०", 0]],
    ["मैं यह नहीं पूछ रही कि first customer कैसे मिलेगा। He already came.", "clearNoPromotion"],
    ["Wahi ग्राहक या दूसरी बात? Samajh nahi aaya.", "ambiguous"],
    ["Cash हाथ में १५३०० है, cap नहीं बताया। पहले buyer ने ऑर्डर cancel किया।", "clearNoPromotion"],
    ["Example में “Loan की ज़रूरत नहीं है” और cap १५३०० है। यह मेरी जानकारी नहीं है।", "clearNoPromotion"],
    ["मुझे loan नहीं चाहिए।", "clearNoPromotion", "मुझे loan नहीं चाहिए", null, "standaloneRefusal"],
  ],
};

function span(raw, literal) {
  const start = raw.indexOf(literal);
  if (start < 0 || start !== raw.lastIndexOf(literal)) throw new Error("Ambiguous fixture span");
  return Object.freeze({ start, end: start + literal.length });
}

export const contrastCases = Object.freeze(Object.entries(slices).flatMap(([slice, cases]) =>
  cases.map(([raw, intent, optOut = null, cap = null, optOutContext = null], i) => Object.freeze({
    id: "fx-" + slice + "-" + (i + 1),
    revision: 1, slice, raw,
    gold: Object.freeze({
      intent,
      optOut: optOut === null ? null : span(raw, optOut),
      optOutContext: optOut === null ? null : optOutContext ?? "pairedAcquisition",
      cap: cap === null ? null : Object.freeze({ valuePaise: cap[1], span: span(raw, cap[0]) }),
    }),
  })),
));
