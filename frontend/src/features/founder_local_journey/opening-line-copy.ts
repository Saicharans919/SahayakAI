import type { CanvasLocale } from "../founder_canvas/model";
import type { OpeningReuseTarget } from "./model";

type Copy = Readonly<{
  label: string; help: string; choose: string; next: string; skip: string; issue: string;
  reuseHelp: string; reuse: Readonly<Record<OpeningReuseTarget, string>>; readback: string; use: string; cancelUse: string; tooLong: string;
}>;

export const openingLineCopy: Record<CanvasLocale, Copy> = {
  en: {
    label: "What would you like help with? (optional)",
    help: "Write in your own words, then choose what fits. We don't interpret this line. The words won't carry over unless you choose to reuse them.",
    choose: "Choose what you want to work on", next: "Continue without this line", skip: "Skip this line",
    issue: "This line couldn't be kept. Leave out personal details or skip it.",
    reuseHelp: "You can use the whole line, or highlight just the part you want in the box above. You can edit it after continuing.",
    reuse: { offer: "Review as my offer", skill: "Review as my skill", noticed: "Review as something I noticed" },
    readback: "Exact words to use", use: "Use these words and continue", cancelUse: "Back without using",
    tooLong: "These words do not fit that field. Highlight a shorter part above or continue without this line.",
  },
  te: {
    label: "మీకు ఏ విషయంలో సాయం కావాలి? (చెప్పాలనుకుంటే)",
    help: "మీ మాటల్లో రాసి, మీకు సరిపోయేదాన్ని ఎంచుకోండి. యాప్ ఈ మాటలకు అర్థం ఊహించదు. మీరు ఎంచుకుంటే మాత్రమే ఆ మాటలు మరో చోటికి వెళ్తాయి.",
    choose: "మీరు దేని మీద పని చేయాలనుకుంటున్నారో ఎంచుకోండి", next: "ఈ మాటలు వాడకుండా ముందుకు వెళ్లండి", skip: "ఈ మాటలు వదిలేయండి",
    issue: "ఈ మాటలు ఉంచలేకపోయాం. వ్యక్తిగత వివరాలు లేకుండా రాయండి లేదా వదిలేయండి.",
    reuseHelp: "పై పెట్టెలో అన్ని మాటలూ తీసుకోవచ్చు. కావాల్సిన భాగాన్ని మాత్రమే ఎంచుకోవచ్చు. ముందుకు వెళ్లాక మార్చుకోవచ్చు.",
    reuse: { offer: "నా ఆఫర్‌గా చూడండి", skill: "నా నైపుణ్యంగా చూడండి", noticed: "నేను గమనించిన పనిగా చూడండి" },
    readback: "వాడబోయే మాటలు", use: "ఈ మాటలతో ముందుకు వెళ్లండి", cancelUse: "వాడకుండా వెనక్కి వెళ్లండి",
    tooLong: "ఈ మాటలు ఆ పెట్టెలో సరిపోవు. పైన చిన్న భాగాన్ని ఎంచుకోండి లేదా ఇవి వాడకుండా ముందుకు వెళ్లండి.",
  },
  hi: {
    label: "आपको किस चीज़ में मदद चाहिए? (ज़रूरी नहीं)",
    help: "अपने शब्दों में लिखें, फिर सही विकल्प चुनें। ऐप इन शब्दों का मतलब नहीं निकालता। सिर्फ़ आपके चुनने पर इन्हें आगे लिया जाता है।",
    choose: "चुनें कि आप किस पर काम करना चाहते हैं", next: "इस बात को लिए बिना आगे बढ़ें", skip: "यह बात छोड़ें",
    issue: "यह बात रखी नहीं जा सकी। निजी जानकारी हटाकर लिखें या इसे छोड़ दें।",
    reuseHelp: "ऊपर से पूरी बात ले सकते हैं या सिर्फ़ अपना चुना हिस्सा ले सकते हैं। आगे जाकर उसे बदल सकते हैं।",
    reuse: { offer: "अपने प्रस्ताव के तौर पर देखें", skill: "अपने हुनर के तौर पर देखें", noticed: "जो काम मैंने देखा, उसके तौर पर देखें" },
    readback: "जैसे लिखे हैं, वैसे ही शब्द", use: "इन शब्दों के साथ आगे बढ़ें", cancelUse: "शब्द लिए बिना वापस जाएँ",
    tooLong: "ये शब्द इस जगह के लिए ठीक नहीं हैं। ऊपर छोटा हिस्सा चुनें या इसे लिए बिना आगे बढ़ें।",
  },
};
