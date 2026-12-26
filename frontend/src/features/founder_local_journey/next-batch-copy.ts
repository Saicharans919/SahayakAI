import type { CanvasLocale } from "../founder_canvas/model";

type Copy = Readonly<{ open: string; title: string; boundary: string; carryOffer: string; carryRole: string;
  confirm: string; cancel: string; prior: string; fresh: string }>;

export const nextBatchCopy: Readonly<Record<CanvasLocale, Copy>> = {
  en: {
    open: "Draft next batch", title: "Start a fresh batch draft",
    boundary: "Only the details you select below can carry over. The previous practice outcome stays separate. Its date, costs, cash, sales and payment won't count for the new batch.",
    carryOffer: "Reuse this offer and unit", carryRole: "Reuse this area", confirm: "Confirm and open a fresh draft", cancel: "Keep the current receipt",
    prior: "Previous fictional practice only",
    fresh: "Enter this batch’s quantity, review date and work time. Check costs, spending limit, available cash and how many units would need to be paid for again.",
  },
  te: {
    open: "తర్వాతి విడత ముసాయిదా", title: "కొత్త విడత ముసాయిదా మొదలుపెట్టండి",
    boundary: "కింద మీరు ఎంచుకున్న వివరాలు మాత్రమే కొత్త ముసాయిదాకు వెళ్తాయి. పాత సాధన ఫలితం విడిగా ఉంటుంది. పాత తేదీ, ఖర్చు, డబ్బు, అమ్మకాలు లేదా చెల్లింపు కొత్త విడతకు లెక్కలోకి రావు.",
    carryOffer: "ఈ ఆఫర్, యూనిట్ వాడండి", carryRole: "ఈ ప్రాంతం వాడండి", confirm: "నిర్ధారించి కొత్త ముసాయిదా తెరవండి", cancel: "ఇప్పటి రసీదునే ఉంచండి",
    prior: "మునుపటి ఊహాత్మక సాధన మాత్రమే",
    fresh: "కొత్త విడత పరిమాణం, లెక్క చూసే తేదీ, పని సమయం ఇవ్వండి. ఖర్చు, ఖర్చు పరిమితి, చేతిలో ఉన్న డబ్బు, ఖర్చు తిరిగి రావడానికి ఎన్ని యూనిట్లకు చెల్లింపు కావాలో మళ్లీ చూడండి.",
  },
  hi: {
    open: "अगले बैच का मसौदा बनाएँ", title: "नए बैच का मसौदा शुरू करें",
    boundary: "नीचे जो चुनेंगे, सिर्फ़ वही आगे जाएगा। पिछला अभ्यास अलग रहेगा। उसकी तारीख, खर्च, उपलब्ध रकम, बिक्री या भुगतान नए बैच में नहीं जुड़ेंगे।",
    carryOffer: "यही प्रस्ताव और इकाई लें", carryRole: "यही जगह लें", confirm: "पक्का करके नया मसौदा खोलें", cancel: "यही रसीद रखें",
    prior: "सिर्फ़ पिछला काल्पनिक अभ्यास",
    fresh: "इस बैच की मात्रा, हिसाब की तारीख और काम का समय डालें। खर्च, उसकी सीमा, उपलब्ध रकम और लागत निकालने के लिए कितनी इकाइयों का भुगतान चाहिए, सब फिर जाँचें।",
  },
};
