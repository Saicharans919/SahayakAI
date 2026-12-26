import type { Weekday, WeekField, WeeklyLocale } from "./model";

type WeekdayCopy = {
  entry: string; title: string; pick: string; choose: string; names: Record<Weekday, string>;
  earlierCount: string; laterCount: string; confirm: string; review: string; close: string;
  result: string; difference: string; limits: string; next: string; overWeek: string;
};
type Copy = {
  entry: string; title: string; intro: string; localOnly: string;
  earlier: string; later: string; dateHelp: string;
  labels: Record<WeekField, string>;
  review: string; close: string; result: string; rangeTo: string; enteredOnly: string;
  issue: Record<"missing" | "invalid" | "reversed" | "overlap" | "unconfirmed", string>;
  higher: string; higherOne: string; lower: string; lowerOne: string; unchanged: string;
  next: Record<"higher" | "lower" | "unchanged", string>;
  weekday: WeekdayCopy;
};
export const weeklyCopy: Record<WeeklyLocale, Copy> = {
  en: {
    weekday: {
      entry: "Check one weekday", title: "Compare one weekday in these weeks",
      pick: "Weekday", choose: "Choose a weekday",
      names: { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" },
      earlierCount: "Completed orders on the earlier date", laterCount: "Completed orders on the later date",
      confirm: "Both days are complete, and I counted completed orders the same way as in the two weeks.",
      review: "Compare these two days", close: "Clear weekday check",
      result: "Your weekday comparison", difference: "Later day minus earlier day",
      limits: "These are the counts you entered for two dates, not a trend or an explanation.",
      next: "Without spending, check your own notes to see whether you had the same opening hours on these two dates.",
      overWeek: "A day’s count cannot be more than its week’s total.",
    },
    entry: "Compare two completed weeks", title: "Check your completed orders",
    intro: "Choose the last day of each seven-day period. Enter only orders you completed, not orders you just received or cancelled. Enter 0 only if you completed none.",
    localOnly: "Nothing is saved. The dates and counts are yours to confirm.",
    earlier: "Earlier week", later: "Later week", dateHelp: "Use YYYY-MM-DD with digits 0–9 (year-month-day).",
    labels: {
      earlierEnd: "Last day of the earlier week", laterEnd: "Last day of the later week",
      earlierCount: "Completed orders in the earlier week", laterCount: "Completed orders in the later week",
      earlierComplete: "The earlier week ended and my count covers all seven days.",
      laterComplete: "The later week ended and my count covers all seven days.",
      sameMetric: "I counted completed orders the same way in both weeks.",
    },
    review: "Compare entered weeks", close: "Close and clear", result: "Your week comparison", rangeTo: "to",
    enteredOnly: "This compares the two counts you entered. It does not verify the dates or explain the change.",
    issue: {
      missing: "Enter this detail first.", invalid: "Check the format of this entry.",
      reversed: "Enter the earlier period first.", overlap: "These seven-day periods overlap. Choose dates at least seven days apart.",
      unconfirmed: "Compare only when you can confirm this.",
    },
    higher: "{n} more completed orders", higherOne: "{n} more completed order",
    lower: "{n} fewer completed orders", lowerOne: "{n} fewer completed order", unchanged: "Same number of completed orders",
    next: {
      higher: "Check which days had the extra completed orders.",
      lower: "Check which days had fewer completed orders.",
      unchanged: "Check whether the day-by-day counts changed even though the totals match.",
    },
  },
  te: {
    weekday: {
      entry: "ఒక వారాన్ని కాదు, ఒక రోజును చూడండి", title: "రెండు వారాల్లో ఒకే వారపు రోజును పోల్చండి",
      pick: "వారపు రోజు", choose: "ఒక రోజును ఎంచుకోండి",
      names: { mon: "సోమవారం", tue: "మంగళవారం", wed: "బుధవారం", thu: "గురువారం", fri: "శుక్రవారం", sat: "శనివారం", sun: "ఆదివారం" },
      earlierCount: "ముందు తేదీన పూర్తి చేసిన ఆర్డర్లు", laterCount: "తర్వాత తేదీన పూర్తి చేసిన ఆర్డర్లు",
      confirm: "రెండు రోజులు ముగిశాయి. రెండు వారాల్లో లెక్కించినట్టే ఈ రెండు రోజుల్లోనూ పూర్తి చేసిన ఆర్డర్లను లెక్కించాను.",
      review: "ఈ రెండు రోజులను పోల్చండి", close: "రోజు లెక్కలను తొలగించండి",
      result: "రోజుల లెక్కల పోలిక", difference: "తర్వాత రోజు లెక్క మైనస్ ముందు రోజు లెక్క",
      limits: "ఇవి మీరు ఇచ్చిన రెండు తేదీల లెక్కలు మాత్రమే. మార్పు ఎందుకు వచ్చిందో లేదా ఇది ఎప్పుడూ జరుగుతుందో ఇవి చెప్పవు.",
      next: "ఖర్చు చేయకుండా, ఈ రెండు తేదీల్లో అదే సమయాల్లో వ్యాపారం తెరిచి ఉంచారో మీ దగ్గర ఉన్న నోట్స్‌లో చూడండి.",
      overWeek: "ఒక రోజు లెక్క ఆ వారపు మొత్తం కంటే ఎక్కువ ఉండకూడదు.",
    },
    entry: "ముగిసిన రెండు వారాలను పోల్చండి", title: "పూర్తి చేసిన ఆర్డర్ల లెక్క చూడండి",
    intro: "ఏడు రోజుల చొప్పున రెండు వారాల చివరి తేదీలు రాయండి. పూర్తి చేసిన ఆర్డర్లనే లెక్కపెట్టండి. అందుకున్నంత మాత్రాన లేదా రద్దయిన ఆర్డర్లను కలపవద్దు. ఒక్కటీ పూర్తి చేయకపోతేనే 0 రాయండి.",
    localOnly: "ఏదీ సేవ్ కాదు. తేదీలు, లెక్కలు మీరే సరిచూసుకోండి.",
    earlier: "ముందటి వారం", later: "తర్వాతి వారం", dateHelp: "0–9 అంకెలతో YYYY-MM-DD (సంవత్సరం-నెల-రోజు) లాగా రాయండి.",
    labels: {
      earlierEnd: "ముందటి వారం చివరి తేదీ", laterEnd: "తర్వాతి వారం చివరి తేదీ",
      earlierCount: "ముందటి వారంలో పూర్తి చేసిన ఆర్డర్లు", laterCount: "తర్వాతి వారంలో పూర్తి చేసిన ఆర్డర్లు",
      earlierComplete: "ముందటి వారం ముగిసింది. నా లెక్కలో మొత్తం ఏడు రోజులూ ఉన్నాయి.",
      laterComplete: "తర్వాతి వారం ముగిసింది. నా లెక్కలో మొత్తం ఏడు రోజులూ ఉన్నాయి.",
      sameMetric: "రెండు వారాల్లోనూ పూర్తి చేసిన ఆర్డర్లను ఒకే విధంగా లెక్కపెట్టాను.",
    },
    review: "రెండు వారాల లెక్క చూడండి", close: "మూసి వివరాలు తీసేయండి", result: "రెండు వారాల లెక్క", rangeTo: "నుంచి",
    enteredOnly: "ఇది మీరు రాసిన రెండు లెక్కల పోలిక మాత్రమే. తేదీలు సరిచూడదు, తేడా ఎందుకు వచ్చిందో చెప్పదు.",
    issue: {
      missing: "ముందు ఈ వివరాన్ని రాయండి.", invalid: "ఈ వివరాన్ని ఎలా రాశారో సరిచూడండి.",
      reversed: "ముందటి వారాన్ని ముందుగా రాయండి.", overlap: "రెండు వారాల్లో కొన్ని రోజులు ఒకటే. చివరి తేదీల మధ్య కనీసం ఏడు రోజులు ఉండాలి.",
      unconfirmed: "ఇది నిజమని సరిచూసుకున్నాకే పోల్చండి.",
    },
    higher: "పూర్తి చేసిన ఆర్డర్లు {n} పెరిగాయి", higherOne: "పూర్తి చేసిన ఆర్డర్ {n} పెరిగింది",
    lower: "పూర్తి చేసిన ఆర్డర్లు {n} తగ్గాయి", lowerOne: "పూర్తి చేసిన ఆర్డర్ {n} తగ్గింది", unchanged: "పూర్తి చేసిన ఆర్డర్ల సంఖ్య మారలేదు",
    next: {
      higher: "ఏ రోజుల్లో ఎక్కువ ఆర్డర్లు పూర్తి చేశారో చూడండి.",
      lower: "ఏ రోజుల్లో తక్కువ ఆర్డర్లు పూర్తి చేశారో చూడండి.",
      unchanged: "మొత్తం ఒకేలా ఉన్నా, రోజువారీ లెక్క మారిందో చూడండి.",
    },
  },
  hi: {
    weekday: {
      entry: "हफ़्ते का एक दिन देखें", title: "दोनों हफ़्तों में उसी वार की तुलना करें",
      pick: "वार", choose: "एक वार चुनें",
      names: { mon: "सोमवार", tue: "मंगलवार", wed: "बुधवार", thu: "गुरुवार", fri: "शुक्रवार", sat: "शनिवार", sun: "रविवार" },
      earlierCount: "पहली तारीख़ को पूरे किए गए ऑर्डर", laterCount: "बाद की तारीख़ को पूरे किए गए ऑर्डर",
      confirm: "दोनों दिन पूरे हो चुके हैं। मैंने पूरे किए गए ऑर्डर उसी तरह गिने जैसे दोनों हफ़्तों में गिने थे।",
      review: "इन दो दिनों की तुलना करें", close: "दिनों की तुलना मिटाएँ",
      result: "आपके दो दिनों की तुलना", difference: "बाद वाले दिन की गिनती में से पहले दिन की गिनती घटाएँ",
      limits: "ये बस आपकी बताई गई दो तारीख़ों की गिनती हैं। इनसे कोई रुझान या बदलाव की वजह साबित नहीं होती।",
      next: "बिना कुछ ख़र्च किए अपने नोट देखें: क्या दोनों तारीख़ों में काम के घंटे एक जैसे थे?",
      overWeek: "एक दिन की गिनती पूरे हफ़्ते की कुल गिनती से ज़्यादा नहीं हो सकती।",
    },
    entry: "दो पूरे हफ़्तों की तुलना करें", title: "पूरे किए गए ऑर्डर देखें",
    intro: "दोनों सात-दिन के हफ़्तों का आख़िरी दिन लिखें। सिर्फ़ पूरे किए गए ऑर्डर गिनें, केवल आए या रद्द किए गए ऑर्डर नहीं। एक भी पूरा न हुआ हो तभी 0 लिखें।",
    localOnly: "कुछ भी सेव नहीं होगा। तारीख़ और गिनती आप खुद जाँचें।",
    earlier: "पहला हफ़्ता", later: "बाद का हफ़्ता", dateHelp: "0–9 अंकों में YYYY-MM-DD (साल-महीना-दिन) लिखें।",
    labels: {
      earlierEnd: "पहले हफ़्ते का आख़िरी दिन", laterEnd: "बाद के हफ़्ते का आख़िरी दिन",
      earlierCount: "पहले हफ़्ते में पूरे किए गए ऑर्डर", laterCount: "बाद के हफ़्ते में पूरे किए गए ऑर्डर",
      earlierComplete: "पहला हफ़्ता खत्म हो चुका है और मेरी गिनती में पूरे सात दिन हैं।",
      laterComplete: "बाद का हफ़्ता खत्म हो चुका है और मेरी गिनती में पूरे सात दिन हैं।",
      sameMetric: "मैंने दोनों हफ़्तों में पूरे किए गए ऑर्डर एक ही तरीके से गिने।",
    },
    review: "दोनों हफ़्तों की गिनती देखें", close: "बंद करें और मिटाएँ", result: "दोनों हफ़्तों की तुलना", rangeTo: "से",
    enteredOnly: "यह सिर्फ़ आपकी लिखी दो गिनती की तुलना है। इससे तारीख़ सही है या बदलाव की वजह क्या है, यह पता नहीं चलता।",
    issue: {
      missing: "पहले यह जानकारी भरें।", invalid: "यह जानकारी लिखने का तरीका जाँचें।",
      reversed: "पहले वाले हफ़्ते को पहले लिखें।", overlap: "दोनों हफ़्तों में कुछ दिन एक जैसे हैं। आख़िरी तारीख़ें कम से कम सात दिन दूर रखें।",
      unconfirmed: "इस बात को जाँच लेने के बाद ही तुलना करें।",
    },
    higher: "{n} ज़्यादा ऑर्डर पूरे किए", higherOne: "{n} ज़्यादा ऑर्डर पूरा किया",
    lower: "{n} कम ऑर्डर पूरे किए", lowerOne: "{n} कम ऑर्डर पूरा किया", unchanged: "पूरे किए गए ऑर्डर की गिनती नहीं बदली",
    next: {
      higher: "देखें किन दिनों में ज़्यादा ऑर्डर पूरे हुए।",
      lower: "देखें किन दिनों में कम ऑर्डर पूरे हुए।",
      unchanged: "कुल गिनती वही है, फिर भी देखें कि रोज़ की गिनती बदली या नहीं।",
    },
  },
};
