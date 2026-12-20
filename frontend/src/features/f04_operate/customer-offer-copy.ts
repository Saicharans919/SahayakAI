import type { OfferField } from "./customer-offer-model";

export type CustomerOfferLocale = "te" | "hi" | "en";

type OfferCopy = {
  entry: string;
  title: string;
  intro: string;
  localOnly: string;
  fields: Record<OfferField, string>;
  help: Record<OfferField, string>;
  missing: string;
  invalid: string;
  review: string;
  close: string;
  reviewed: string;
  total: string;
  enteredLastDay: string;
  dateNotChecked: string;
};

export const customerOfferCopy: Record<CustomerOfferLocale, OfferCopy> = {
  en: {
    entry: "Prepare a customer offer",
    title: "Draft an offer",
    intro: "Enter one item or service and the price you want to offer. Don't include a person's name, phone number, address or ID.",
    localOnly: "This draft is not an order. Nothing is saved or sent.",
    fields: { item: "Item or service", quantity: "Quantity", unit: "Unit", unitPrice: "Price per unit in rupees", validThrough: "Offer valid through" },
    help: {
      item: "Write a short name for what you're offering.",
      quantity: "Use a whole number from 1 to 500.",
      unit: "Use a short unit, such as piece, kilo or visit.",
      unitPrice: "Use digits and up to two decimal places. Enter 0 only if it is free.",
      validThrough: "Choose the last day for this offer. Write it as YYYY-MM-DD (year-month-day).",
    },
    missing: "Fill in this field to review the offer.",
    invalid: "Check this field. The offer cannot be reviewed yet.",
    review: "Review offer",
    close: "Close and clear",
    reviewed: "Offer preview · not sent",
    total: "Total offer amount",
    enteredLastDay: "Last day you entered",
    dateNotChecked: "This preview does not check whether the date has passed.",
  },
  te: {
    entry: "కస్టమర్‌కి ఆఫర్ సిద్ధం చేయండి",
    title: "ఆఫర్ రాయండి",
    intro: "మీరు ఇచ్చే ఒక వస్తువు లేదా సేవ, దానికి మీరు చెప్పాలనుకున్న ధర రాయండి. ఎవరి పేరు, ఫోన్ నంబర్, చిరునామా లేదా ఐడీ రాయవద్దు.",
    localOnly: "ఇది ఆర్డర్ కాదు. ఏదీ సేవ్ కాదు, ఎవరికీ వెళ్లదు.",
    fields: { item: "వస్తువు లేదా సేవ", quantity: "ఎన్ని?", unit: "ఏ కొలతలో?", unitPrice: "ఒక్కదాని ధర (రూపాయల్లో)", validThrough: "ఆఫర్ చివరి తేదీ" },
    help: {
      item: "మీరు ఇచ్చే వస్తువు లేదా సేవ పేరు క్లుప్తంగా రాయండి.",
      quantity: "1 నుంచి 500 వరకు పూర్తి సంఖ్య రాయండి.",
      unit: "ఒక్కటి, కిలో, లేదా ఒకసారి చేసే సేవ లాంటి కొలత రాయండి.",
      unitPrice: "అంకెలు వాడండి. చుక్క తర్వాత రెండు అంకెల వరకు రాయొచ్చు. ఉచితమైతేనే 0 రాయండి.",
      validThrough: "ఈ ఆఫర్ చివరి రోజును ఎంచుకోండి. YYYY-MM-DD (సంవత్సరం-నెల-రోజు) లాగా రాయండి.",
    },
    missing: "ఆఫర్ చూడాలంటే ఈ వివరాన్ని రాయండి.",
    invalid: "ఈ వివరాన్ని సరిచూడండి. ఆఫర్ ఇంకా చూడలేరు.",
    review: "ఆఫర్ చూడండి",
    close: "మూసి వివరాలు తీసేయండి",
    reviewed: "ఆఫర్ ఇలా ఉంటుంది · ఎవరికీ పంపలేదు",
    total: "ఆఫర్ మొత్తం",
    enteredLastDay: "మీరు రాసిన చివరి తేదీ",
    dateNotChecked: "ఈ తేదీ దాటిందో లేదో యాప్ చూడదు.",
  },
  hi: {
    entry: "ग्राहक के लिए ऑफ़र तैयार करें",
    title: "ऑफ़र लिखें",
    intro: "सामान या सेवा का छोटा नाम और वह दाम लिखें जो आप ग्राहक को बताना चाहते हैं। किसी का नाम, फ़ोन नंबर, पता या आईडी न लिखें।",
    localOnly: "यह ऑर्डर नहीं है। कुछ भी सेव नहीं होगा और न ही किसी को भेजा जाएगा।",
    fields: { item: "सामान या सेवा", quantity: "कितने?", unit: "किस हिसाब से?", unitPrice: "एक का दाम (रुपये में)", validThrough: "ऑफ़र की आख़िरी तारीख़" },
    help: {
      item: "जिस सामान या सेवा का ऑफ़र है, उसका छोटा नाम लिखें।",
      quantity: "1 से 500 तक की पूरी संख्या लिखें।",
      unit: "जैसे पीस, किलो या एक बार की सेवा।",
      unitPrice: "अंक लिखें। दशमलव के बाद दो अंक तक लिख सकते हैं। मुफ़्त हो तभी 0 लिखें।",
      validThrough: "ऑफ़र का आख़िरी दिन चुनें। YYYY-MM-DD (साल-महीना-दिन) में लिखें।",
    },
    missing: "ऑफ़र देखने के लिए यह जानकारी भरें।",
    invalid: "यह जानकारी ठीक करें। अभी ऑफ़र नहीं दिखाया जा सकता।",
    review: "ऑफ़र देखें",
    close: "बंद करें और मिटाएँ",
    reviewed: "ऑफ़र का ड्राफ़्ट · भेजा नहीं गया",
    total: "ऑफ़र की कुल रकम",
    enteredLastDay: "आपकी लिखी आख़िरी तारीख़",
    dateNotChecked: "यहाँ यह नहीं देखा जाता कि तारीख़ बीत चुकी है या नहीं।",
  },
};
