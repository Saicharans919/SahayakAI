import type { CanvasLocale } from "../founder_canvas/model";
import type { RecoveryCause } from "./model";

type Copy = Readonly<{
  open: string; close: string; prompt: string; boundary: string; start: string; pause: string; practice: string;
  choices: Record<RecoveryCause, string>; steps: Record<RecoveryCause, string>;
}>;

export const handoverRecoveryCopy: Record<CanvasLocale, Copy> = {
  en: {
    open: "Practise what to change at handover",
    close: "Close handover practice",
    prompt: "What got in the way in this practice?",
    boundary: "This is a paper rehearsal. It won’t change the missed handover, contact anyone or take a payment.",
    start: "Start a fresh no-spend practice",
    pause: "Keep the missed outcome and pause",
    practice: "In this new rehearsal:",
    choices: { timing: "The timing didn’t work", instructions: "The instructions weren’t clear", unknown: "I’m not sure" },
    steps: {
      timing: "On paper, try one time you could manage and say it out loud to yourself.",
      instructions: "On paper, write one short line that makes what to hand over and where clear. Read it to yourself.",
      unknown: "Pause here rather than guessing what went wrong. The practice handover is still marked missed.",
    },
  },
  te: {
    open: "ఇచ్చేటప్పుడు ఏం మార్చాలో సాధన చేయండి",
    close: "ఈ సాధనను మూసేయండి",
    prompt: "ఈ సాధనలో ఇవ్వడానికి ఏది అడ్డొచ్చింది?",
    boundary: "ఇది కాగితం మీద చేసే సాధన. ఇంతకుముందు ఇవ్వలేకపోయిన ఫలితం మారదు. ఎవరినీ సంప్రదించం, డబ్బు తీసుకోం.",
    start: "ఖర్చు లేకుండా కొత్త సాధన మొదలుపెట్టండి",
    pause: "ఇవ్వలేకపోయినట్టే ఉంచి ఇప్పటికి ఆపండి",
    practice: "ఈ కొత్త సాధనలో:",
    choices: { timing: "సమయం కుదరలేదు", instructions: "ఎలా ఇవ్వాలో స్పష్టంగా చెప్పలేదు", unknown: "ఇంకా తెలియదు" },
    steps: {
      timing: "మీకు కుదిరే ఒక సమయాన్ని కాగితం మీద రాసి, మీలో మీరే ఒకసారి చెప్పి చూడండి.",
      instructions: "ఏది ఎక్కడ ఇవ్వాలో ఒక చిన్న వాక్యంలో కాగితం మీద రాయండి. మీలో మీరే చదివి చూడండి.",
      unknown: "ఏం జరిగిందో ఊహించకుండా ఇప్పటికి ఆపండి. ఈ సాధనలో ఇవ్వలేదన్న ఫలితం అలాగే ఉంటుంది.",
    },
  },
  hi: {
    open: "सामान या काम देते वक्त क्या बदलें, इसका अभ्यास करें",
    close: "यह अभ्यास बंद करें",
    prompt: "इस अभ्यास में सामान या काम देने में क्या अड़चन आई?",
    boundary: "यह कागज़ पर किया जाने वाला अभ्यास है। पहले का नतीजा नहीं बदलेगा, किसी से संपर्क नहीं होगा और पैसे नहीं लिए जाएँगे।",
    start: "बिना खर्च के नया अभ्यास शुरू करें",
    pause: "पहला नतीजा वहीं रहने दें और अभी रुकें",
    practice: "इस नए अभ्यास में:",
    choices: { timing: "समय नहीं बन पाया", instructions: "देने का तरीका साफ़ नहीं बताया गया था", unknown: "अभी पता नहीं" },
    steps: {
      timing: "कागज़ पर एक ऐसा समय लिखें जो आपको ठीक लगे। उसे एक बार खुद से बोलकर देखें।",
      instructions: "क्या और कहाँ देना है, यह एक छोटी लाइन में कागज़ पर लिखें। उसे खुद पढ़कर देखें।",
      unknown: "अंदाज़ा लगाने के बजाय अभी रुकें। पहले का नतीजा नहीं बदलेगा: इस अभ्यास में सामान या काम नहीं दिया गया था।",
    },
  },
};
