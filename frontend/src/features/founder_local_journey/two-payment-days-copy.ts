import type { CanvasLocale } from "../founder_canvas/model";

type PaymentDaysCopy = Readonly<{
  open: string; close: string; intro: string; firstCost: string; opening: string;
  later: string; laterDay: string; confirm: string; review: string;
  firstGap: string; peakGap: string; noGap: string; lowerOrWait: string;
  missing: Record<"opening" | "later" | "laterDay" | "confirm", string>;
  invalid: Record<"first" | "opening" | "later" | "laterDay" | "order", string>;
}>;

export const paymentDaysCopy: Record<CanvasLocale, PaymentDaysCopy> = {
  en: {
    open: "Check a second payment day", close: "Close the two-day check",
    intro: "Practice only: check these two costs together. This does not change the first check or add money still owed to you.",
    firstCost: "First cost from the next-batch check",
    opening: "Practice business cash on hand before both costs (₹)",
    later: "Second cost (₹)", laterDay: "Second payment day",
    confirm: "These are two separate costs. Neither is already taken out of the cash I entered, and that cash excludes money still owed to me.",
    review: "Review both payment days", firstGap: "First shortfall",
    peakGap: "Largest shortfall for these two costs", noGap: "The stated practice cash covers these two costs.",
    lowerOrWait: "In this practice, consider a smaller spend or wait until you know what is available.",
    missing: { opening: "Enter the opening business cash. Enter 0 only if there is none.",
      later: "Enter the second cost.", laterDay: "Choose the second payment day.", confirm: "Confirm which cash and costs you are counting." },
    invalid: { first: "Review the next-batch check again.", opening: "Check the opening cash amount.",
      later: "Enter a valid second cost greater than zero.", laterDay: "Enter a valid second payment day.",
      order: "Choose a day after the first payment day." },
  },
  te: {
    open: "రెండో చెల్లింపు రోజునూ చూడండి", close: "ఈ లెక్కను మూసేయండి",
    intro: "ఇది సాధన మాత్రమే. ఈ రెండు ఖర్చులను కలిపి చూద్దాం. మొదటి లెక్క మారదు. మీకు ఇంకా రావాల్సిన డబ్బును కలపం.",
    firstCost: "తర్వాతి బ్యాచ్ లెక్కలోని మొదటి ఖర్చు",
    opening: "ఈ రెండు ఖర్చులకు ముందు వ్యాపారం కోసం చేతిలో ఉన్న డబ్బు (₹)",
    later: "రెండో ఖర్చు (₹)", laterDay: "రెండో చెల్లింపు రోజు",
    confirm: "ఇవి రెండు వేర్వేరు ఖర్చులు. నేను ఇచ్చిన మొత్తంలో నుంచి ఈ ఖర్చులు ఇంకా తీసేయలేదు. నాకు రావాల్సిన డబ్బును ఆ మొత్తంలో కలపలేదు.",
    review: "రెండు రోజుల లెక్క చూడండి", firstGap: "డబ్బు మొదట ఎప్పుడు, ఎంత తక్కువ పడుతుంది",
    peakGap: "ఈ రెండు ఖర్చులకు గరిష్ఠంగా ఎంత తక్కువ పడుతుంది", noGap: "సాధనలో మీరు చెప్పిన డబ్బు ఈ రెండు ఖర్చులకు సరిపోతుంది.",
    lowerOrWait: "ఈ సాధనలో ఖర్చు తగ్గించి చూడండి. లేదంటే చేతిలో ఎంత డబ్బు ఉంటుందో తెలిసే వరకు ఆగండి.",
    missing: { opening: "వ్యాపారం కోసం చేతిలో ఉన్న డబ్బు రాయండి. ఏమీ లేకపోతేనే ౦ రాయండి.",
      later: "రెండో ఖర్చు రాయండి.", laterDay: "రెండో చెల్లింపు రోజును ఎంచుకోండి.", confirm: "లెక్కలో ఏ డబ్బు, ఏ ఖర్చులు కలిపారో నిర్ధారించండి." },
    invalid: { first: "తర్వాతి బ్యాచ్ లెక్కను మళ్లీ చూడండి.", opening: "చేతిలో ఉన్న మొత్తం సరిచూడండి.",
      later: "సున్నా కంటే ఎక్కువగా ఉన్న సరైన మొత్తం రాయండి.", laterDay: "సరైన చెల్లింపు తేదీ ఇవ్వండి.",
      order: "మొదటి చెల్లింపు రోజు తర్వాతి తేదీని ఎంచుకోండి." },
  },
  hi: {
    open: "दूसरे भुगतान का दिन भी देखें", close: "दो दिनों की जाँच बंद करें",
    intro: "यह सिर्फ़ अभ्यास है। दोनों खर्च साथ में देखें। पहला हिसाब नहीं बदलेगा और बकाया रकम नहीं जुड़ेगी।",
    firstCost: "अगले बैच की जाँच से पहला खर्च",
    opening: "दोनों खर्चों से पहले कारोबार के लिए हाथ में रखी रकम (₹)",
    later: "दूसरा खर्च (₹)", laterDay: "दूसरे भुगतान का दिन",
    confirm: "ये दो अलग खर्च हैं। मेरे लिखे पैसे में से ये खर्च नहीं कटे हैं और मुझे मिलने वाली बकाया रकम इसमें शामिल नहीं है।",
    review: "दोनों दिनों का हिसाब देखें", firstGap: "पहली बार पैसे की कमी",
    peakGap: "इन दो खर्चों के लिए सबसे ज़्यादा कमी", noGap: "अभ्यास में बताई गई रकम इन दो खर्चों के लिए काफ़ी है।",
    lowerOrWait: "अभ्यास में कम खर्च करके देखें, या रकम उपलब्ध होने की पुष्टि होने तक रुकें।",
    missing: { opening: "कारोबार के लिए हाथ में रखी रकम लिखें। पैसे नहीं हैं तभी ० लिखें।",
      later: "दूसरा खर्च लिखें।", laterDay: "दूसरे भुगतान का दिन चुनें।", confirm: "पुष्टि करें कि हिसाब में कौन-से पैसे और खर्च शामिल हैं।" },
    invalid: { first: "अगले बैच की जाँच फिर से करें।", opening: "हाथ में रखी रकम जाँचें।",
      later: "शून्य से ज़्यादा की सही रकम लिखें।", laterDay: "दूसरे भुगतान के लिए सही तारीख चुनें।",
      order: "पहले भुगतान के बाद का दिन चुनें।" },
  },
};
