import type { CanvasLocale } from "../founder_canvas/model";

type Copy = Readonly<{ label: string; help: string; choose: string; next: string; skip: string; issue: string }>;

export const openingLineCopy: Record<CanvasLocale, Copy> = {
  en: {
    label: "What would you like help with? (optional)",
    help: "Write in your own words, then choose what fits. This line isn't interpreted or copied into your offer or skill.",
    choose: "Choose what you want to work on", next: "Continue with this choice", skip: "Skip this line",
    issue: "This line couldn't be kept. Leave out personal details or skip it.",
  },
  te: {
    label: "మీకు ఏ విషయంలో సాయం కావాలి? (చెప్పాలనుకుంటే)",
    help: "మీ మాటల్లో రాసి, మీకు సరిపోయేది ఎంచుకోండి. మీరు రాసిన మాటల నుంచి ఏదీ ఊహించం. వాటిని మీరు అమ్మేది లేదా మీకు వచ్చేది అనే చోట్ల పెట్టం.",
    choose: "మీరు దేని మీద పని చేయాలనుకుంటున్నారో ఎంచుకోండి", next: "ఈ ఎంపికతో ముందుకు వెళ్లండి", skip: "ఈ మాటలు వదిలేయండి",
    issue: "ఈ మాటలు ఉంచలేకపోయాం. వ్యక్తిగత వివరాలు లేకుండా రాయండి లేదా వదిలేయండి.",
  },
  hi: {
    label: "आपको किस चीज़ में मदद चाहिए? (ज़रूरी नहीं)",
    help: "अपने शब्दों में लिखें, फिर जो विकल्प ठीक लगे उसे चुनें। इन शब्दों से आपका इरादा नहीं आँका जाएगा, और इन्हें आपके प्रस्ताव या हुनर की जगह नहीं लिखा जाएगा।",
    choose: "चुनें कि आप किस पर काम करना चाहते हैं", next: "इस विकल्प के साथ आगे बढ़ें", skip: "यह बात छोड़ें",
    issue: "यह बात रखी नहीं जा सकी। निजी जानकारी हटाकर लिखें या इसे छोड़ दें।",
  },
};
