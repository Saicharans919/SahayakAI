import { repeatBuyerLimit, type RepeatField, type RepeatLocale } from "./model";

type Copy = {
  entry: string; title: string; intro: string; boundary: string; equalTime: string;
  fields: Record<RepeatField, string>;
  hints: Record<Exclude<RepeatField, "complete">, string>;
  errors: Record<"missing" | "invalid" | "tooManyRepeats" | "unconfirmed" | "noEligible", string>;
  review: string; close: string; result: string; summary: string; next: string;
};
export const repeatCopy: Record<RepeatLocale, Copy> = {
  en: {
    entry: "See how many first-time buyers came back",
    title: "Check your repeat buyers",
    intro: "Pick the month in which people completed their first order with you. Use the same number of days after each person's first completed order to count how many completed another order.",
    boundary: "Use your own counts only. Nothing is verified, saved or sent.",
    equalTime: "Count each person once in each box, even if they completed several more orders. Do not count enquiries, cancelled orders or a promise to return.",
    fields: { month: "Month of the first completed order", days: "Follow-up days per buyer", firstBuyers: "Distinct first-time buyers", repeatBuyers: "How many of those buyers completed another order?", complete: "I checked complete records for both counts and the same full follow-up window has ended for every buyer counted." },
    hints: {
      month: "Use YYYY-MM with digits 0–9 (year-month).",
      days: "Enter 1 to 90 days.",
      firstBuyers: "Enter a whole number from 0 to " + repeatBuyerLimit + ". Leave it blank if you do not know.",
      repeatBuyers: "Enter a whole number from 0 to 500, counting only people from the first box. Enter 0 only if none completed another order.",
    },
    errors: {
      missing: "Enter this detail if you know it.", invalid: "Check how this detail was entered.",
      tooManyRepeats: "This count cannot be more than the number of first-time buyers.",
      unconfirmed: "Wait until you can confirm complete records and the full follow-up window for everyone.",
      noEligible: "There are no first-time buyers in your count to compare.",
    },
    review: "Check entered counts", close: "Close and clear",
    result: "Repeat buyers from your counts", summary: "{repeat} of {first} first-time buyers completed another order.",
    next: "If you check another month, use the same follow-up length and count each person only once.",
  },
  te: {
    entry: "మొదటిసారి కొన్నవాళ్లలో మళ్లీ ఎంతమంది కొన్నారో చూడండి",
    title: "మళ్లీ కొన్నవాళ్ల లెక్క చూడండి",
    intro: "మీ దగ్గర మొదటి ఆర్డర్ పూర్తి అయిన నెలను ఎంచుకోండి. ఒక్కొక్కరి మొదటి ఆర్డర్ తర్వాత ఒకే సంఖ్యలో రోజులు చూసి, మళ్లీ ఎంతమంది ఆర్డర్ పూర్తి చేశారో లెక్కపెట్టండి.",
    boundary: "మీ లెక్కలే వాడండి. యాప్ వాటిని సరిచూడదు. ఏదీ సేవ్ చేయదు, పంపదు.",
    equalTime: "ఒక్కొక్కరిని ఒక్కో చోట ఒకసారే లెక్కపెట్టండి. వాళ్లు ఆ తర్వాత ఎన్ని ఆర్డర్లు చేసినా ఒకసారే. కేవలం అడిగిన వాళ్లు, రద్దయిన ఆర్డర్లు, మళ్లీ వస్తామన్న మాటలు లెక్కలో పెట్టవద్దు.",
    fields: { month: "మొదటి ఆర్డర్ పూర్తి అయిన నెల", days: "ఒక్కొక్కరి మొదటి ఆర్డర్ తర్వాత చూసే రోజులు", firstBuyers: "మొదటిసారి కొన్నవాళ్లు ఎంతమంది?", repeatBuyers: "వాళ్లలో మళ్లీ ఆర్డర్ పూర్తి చేసినవాళ్లు ఎంతమంది?", complete: "రెండు లెక్కలకూ వివరాలు పూర్తిగా చూశాను. ఒక్కొక్కరికీ పెట్టిన గడువు అదే, అందరికీ అది ముగిసింది." },
    hints: {
      month: "0–9 అంకెలతో YYYY-MM (సంవత్సరం-నెల) లాగా రాయండి.",
      days: "1 నుంచి 90 వరకు రోజులు రాయండి.",
      firstBuyers: "0 నుంచి 500 వరకు పూర్తి సంఖ్య రాయండి. తెలియకపోతే ఖాళీగా వదలండి.",
      repeatBuyers: "మొదటి లెక్కలో ఉన్నవాళ్లలో 0 నుంచి 500 వరకు ఎంతమందో రాయండి. ఎవరూ మళ్లీ ఆర్డర్ పూర్తి చేయకపోతేనే 0 రాయండి.",
    },
    errors: {
      missing: "తెలిస్తే ఈ వివరాన్ని రాయండి.", invalid: "ఈ వివరాన్ని ఎలా రాశారో సరిచూడండి.",
      tooManyRepeats: "ఈ లెక్క మొదటిసారి కొన్నవాళ్ల లెక్క కంటే ఎక్కువ ఉండకూడదు.",
      unconfirmed: "వివరాలు పూర్తిగా ఉన్నాయనీ, అందరికీ గడువు ముగిసిందనీ తెలిసిన తర్వాత చూడండి.",
      noEligible: "మీ లెక్కలో పోల్చడానికి మొదటిసారి కొన్నవాళ్లు లేరు.",
    },
    review: "మీ లెక్క చూడండి", close: "మూసి వివరాలు తీసేయండి",
    result: "మీ లెక్కలో మళ్లీ కొన్నవాళ్లు", summary: "{first} మందిలో {repeat} మంది మళ్లీ ఆర్డర్ పూర్తి చేశారు.",
    next: "ఇంకో నెల లెక్క చూస్తే, అదే రోజులు తీసుకోండి. ఒక్కొక్కరిని ఒకసారే లెక్కపెట్టండి.",
  },
  hi: {
    entry: "देखें पहली बार खरीदने वालों में कितने फिर आए",
    title: "दोबारा खरीदने वालों की गिनती देखें",
    intro: "वह महीना चुनें जिसमें लोगों का आपके यहाँ पहला ऑर्डर पूरा हुआ। हर व्यक्ति के पहले पूरे हुए ऑर्डर के बाद उतने ही दिन देखें और गिनें कि कितने लोगों का एक और ऑर्डर पूरा हुआ।",
    boundary: "सिर्फ़ अपनी गिनती डालें। ऐप इसे जाँचता नहीं है और कुछ भी सेव या भेजा नहीं जाता।",
    equalTime: "हर खाने में एक व्यक्ति को एक बार ही गिनें, चाहे उसने बाद में कई पूरे ऑर्डर किए हों। सिर्फ़ पूछताछ, रद्द ऑर्डर या दोबारा आने की बात न गिनें।",
    fields: { month: "पहला ऑर्डर पूरा होने का महीना", days: "हर खरीदार के पहले ऑर्डर के बाद के दिन", firstBuyers: "पहली बार खरीदने वाले अलग-अलग लोग", repeatBuyers: "उनमें से कितने लोगों का एक और ऑर्डर पूरा हुआ?", complete: "मैंने दोनों गिनतियों के लिए पूरे रिकॉर्ड देखे हैं। हर खरीदार के लिए बराबर दिनों की पूरी अवधि खत्म हो चुकी है।" },
    hints: {
      month: "0–9 अंकों में YYYY-MM (साल-महीना) लिखें।",
      days: "1 से 90 दिन लिखें।",
      firstBuyers: "0 से 500 तक की पूरी संख्या लिखें। पता न हो तो खाली छोड़ दें।",
      repeatBuyers: "पहले खाने में गिने लोगों में से 0 से 500 तक की पूरी संख्या लिखें। किसी का भी अगला ऑर्डर पूरा न हुआ हो तभी 0 लिखें।",
    },
    errors: {
      missing: "पता हो तो यह जानकारी भरें।", invalid: "यह जानकारी लिखने का तरीका जाँचें।",
      tooManyRepeats: "यह गिनती पहली बार खरीदने वालों से ज़्यादा नहीं हो सकती।",
      unconfirmed: "पूरे रिकॉर्ड और सबके लिए पूरे दिन खत्म होने की पुष्टि होने पर ही देखें।",
      noEligible: "आपकी गिनती में तुलना करने के लिए पहली बार खरीदने वाला कोई नहीं है।",
    },
    review: "अपनी गिनती देखें", close: "बंद करें और मिटाएँ",
    result: "आपकी गिनती में दोबारा खरीदने वाले", summary: "पहली बार खरीदने वाले {first} लोगों में से {repeat} का एक और ऑर्डर पूरा हुआ।",
    next: "अगर किसी और महीने की गिनती देखें, तो उतने ही दिन रखें और हर व्यक्ति को एक बार गिनें।",
  },
};
