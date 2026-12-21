import type { CanvasLocale } from "../founder_canvas/model";

type Copy = Readonly<{
  hide: string; hidden: string; reviewShow: string; scope: string; paused: string;
  priorPractice: string; cashRecheck: string; cashNext: string;
}>;

export const hideAmountsCopy: Record<CanvasLocale, Copy> = {
  en: {
    hide: "Hide amounts",
    hidden: "Practice details hidden",
    reviewShow: "Review and show details",
    scope: "Hides amounts and what you wrote on this screen. It doesn't delete them.",
    paused: "Your practice is paused on this screen. Review to show your details again, or clear this practice to remove what you entered.",
    priorPractice: "Earlier practice result",
    cashRecheck: "Check cash timing again before deciding whether to repeat.",
    cashNext: "Review cash timing again, change the offer, or pause.",
  },
  te: {
    hide: "డబ్బు లెక్కలు దాచండి",
    hidden: "సాధన వివరాలు కనిపించవు",
    reviewShow: "వివరాలు చూసి మళ్లీ చూపించండి",
    scope: "డబ్బు లెక్కలు, మీరు రాసినవి ఈ తెరపై కనిపించవు. అవి తొలగిపోవు.",
    paused: "ఈ తెరపై సాధన ఆగింది. వివరాలు మళ్లీ చూడొచ్చు. మీరు రాసినవి తీసేయాలంటే ఈ సాధనను తుడిచేయండి.",
    priorPractice: "ముందు చేసిన సాధన ఫలితం",
    cashRecheck: "మళ్లీ చేసే ముందు, డబ్బు ఎప్పుడు అందుతుందో మరోసారి చూడండి.",
    cashNext: "డబ్బు ఎప్పుడు అందుతుందో మళ్లీ చూడండి, పని మార్చండి లేదా ఇప్పటికి ఆపండి.",
  },
  hi: {
    hide: "पैसे की रकम छिपाएँ",
    hidden: "अभ्यास की जानकारी छिपी है",
    reviewShow: "जानकारी देखकर फिर दिखाएँ",
    scope: "इस स्क्रीन पर रकम और आपकी लिखी बातें नहीं दिखेंगी। वे मिटेंगी नहीं।",
    paused: "इस स्क्रीन पर अभ्यास रुका है। जानकारी फिर से देखें, या अपनी लिखी बातें हटाने के लिए यह अभ्यास साफ़ करें।",
    priorPractice: "पिछले अभ्यास का नतीजा",
    cashRecheck: "दोबारा करने का फैसला लेने से पहले देखें कि पैसे कब उपलब्ध होंगे।",
    cashNext: "पैसे की तारीख फिर जाँचें, काम में बदलाव करें या अभी रुकें।",
  },
};
