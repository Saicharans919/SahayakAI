import type { CanvasLocale } from "../founder_canvas/model";
import type { PaperStep, TrialRationale } from "./private-trial-rationale";

type Copy = Readonly<{
  open: string;
  boundary: string;
  reasons: Record<TrialRationale["reason"], string>;
  steps: Record<PaperStep, string>;
}>;

export const privateTrialCopy: Record<CanvasLocale, Copy> = {
  en: {
    open: "Why this practice check?",
    boundary: "For your paper practice only. Nothing is sent or started.",
    reasons: {
      toolUnavailable: "You said you can't use the tool or help you need for this practice.",
      toolUnsure: "You aren't sure you'll have the tool or help you need.",
      availableWithWorkaround: "You said you can use the tool or help you need, and you've seen how a buyer handles this today.",
      buyerObservation: "You reported something you've seen a buyer do. It isn't proof of demand.",
      buyerHypothesis: "You have an idea about what a buyer might need, but it isn't confirmed.",
      buyerUnknown: "There isn't a reviewed buyer observation for this practice.",
    },
    steps: {
      planWithoutTool: "On paper, note what you can rehearse without that tool or help. Pause if you need it to do the task.",
      compareWorkaround: "On paper, compare the way a buyer already handles this with one step your offer might make easier.",
      writeOneQuestion: "Write one question on paper that would help you check what the buyer needs. Don't send it.",
      nameOneMissingFact: "Write one thing about what a buyer needs that you would check before making a promise.",
    },
  },
  te: {
    open: "ఈ సాధన ఎందుకు?",
    boundary: "ఇది కాగితం మీద చేసే సాధన మాత్రమే. ఏదీ పంపం, పనీ మొదలుపెట్టం.",
    reasons: {
      toolUnavailable: "ఈ సాధనకు కావాల్సిన పనిముట్టు లేదా సాయం అందుబాటులో లేదని చెప్పారు.",
      toolUnsure: "ఈ సాధనకు కావాల్సిన పనిముట్టు లేదా సాయం అందుతుందో లేదో మీకు ఇంకా తెలియదు.",
      availableWithWorkaround: "కావాల్సిన పనిముట్టు లేదా సాయం ఉందని, కొనేవాళ్లు ఇప్పుడు ఆ పనిని ఎలా చేసుకుంటున్నారో చూశారని చెప్పారు.",
      buyerObservation: "కొనేవాళ్లు ఏం చేస్తున్నారో మీరు చూసింది చెప్పారు. అంత మాత్రాన వాళ్లు కొంటారని చెప్పలేం.",
      buyerHypothesis: "కొనేవాళ్లకు ఏం కావాలో ఒక ఆలోచన ఉంది. అది ఇంకా నిర్ధారణ కాలేదు.",
      buyerUnknown: "కొనేవాళ్ల గురించి ఈ సాధనలో మీరు నిర్ధారించిన విషయం ఇంకా లేదు.",
    },
    steps: {
      planWithoutTool: "ఆ పనిముట్టు లేదా సాయం లేకుండా ఏది సాధన చేయగలరో కాగితం మీద రాయండి. అది తప్పనిసరైతే ఆగండి.",
      compareWorkaround: "కొనేవాళ్లు ఇప్పుడు చేస్తున్న పద్ధతిని, మీ పని సులభం చేయగల ఒక దశతో కాగితం మీద పోల్చండి.",
      writeOneQuestion: "కొనేవాళ్లకు ఏం కావాలో తెలుసుకోవడానికి ఒక ప్రశ్న కాగితం మీద రాయండి. పంపకండి.",
      nameOneMissingFact: "మాట ఇచ్చే ముందు కొనేవాళ్లకు ఏం కావాలో తెలుసుకోవడానికి మీరు చూసే ఒక్క విషయం రాయండి.",
    },
  },
  hi: {
    open: "अभ्यास में यह जाँच क्यों?",
    boundary: "यह सिर्फ़ कागज़ पर अभ्यास है। कुछ भेजा या शुरू नहीं होगा।",
    reasons: {
      toolUnavailable: "आपने बताया कि इस अभ्यास के लिए ज़रूरी औज़ार या मदद नहीं मिल रही है।",
      toolUnsure: "आपको अभी पता नहीं कि इस अभ्यास के लिए ज़रूरी औज़ार या मदद मिलेगी या नहीं।",
      availableWithWorkaround: "आपने बताया कि ज़रूरी औज़ार या मदद उपलब्ध है, और आपने देखा है कि खरीदार अभी यह काम कैसे करता है।",
      buyerObservation: "आपने बताया कि खरीदार को कुछ करते देखा है। इससे माँग साबित नहीं होती।",
      buyerHypothesis: "आपको अंदाज़ा है कि खरीदार को क्या चाहिए, लेकिन अभी इसकी पुष्टि नहीं हुई है।",
      buyerUnknown: "इस अभ्यास में खरीदार के बारे में किसी देखी हुई बात की अभी समीक्षा नहीं हुई है।",
    },
    steps: {
      planWithoutTool: "कागज़ पर लिखें कि उस औज़ार या मदद के बिना किस चीज़ का अभ्यास कर सकते हैं। उसके बिना काम नहीं हो सकता तो रुकें।",
      compareWorkaround: "कागज़ पर खरीदार का मौजूदा तरीका लिखें और उससे अपने प्रस्ताव का एक ऐसा कदम मिलाएँ जो काम आसान कर सकता है।",
      writeOneQuestion: "खरीदार की ज़रूरत समझने के लिए कागज़ पर एक सवाल लिखें। उसे भेजें नहीं।",
      nameOneMissingFact: "वादा करने से पहले खरीदार की ज़रूरत से जुड़ी एक बात लिखें जिसे आप जाँचना चाहेंगे।",
    },
  },
};
