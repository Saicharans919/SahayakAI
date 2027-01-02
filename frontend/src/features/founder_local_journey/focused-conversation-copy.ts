import type {CanvasLocale} from "../founder_canvas/model";

const copy = {
  en: {
    ownIdea: "Or tell me what you'd like to sell or do",
    yourIdea: "Your idea (you can change it)",
    changeSkills: "Try a different skill or idea",
    costsLater: "You can work out the costs later. You don't have to know them now.",
    startWithoutCosts: "Show me the next setup steps (no spending)",
    planCosts: "Check time and costs instead",
    practiceWithoutCosts: "Practise one order without spending",
    unknownIsFine: "Don't know an answer yet? Leave it blank. We won't guess it.",
    skipUnknown: "I don't know these yet — skip",
  },
  te: {
    ownIdea: "లేదా మీరు ఏం చేయాలనుకుంటున్నారో చెప్పండి",
    yourIdea: "మీ ఆలోచన (కావాలంటే మార్చండి)",
    changeSkills: "వేరే పని లేదా ఆలోచన చూద్దాం",
    costsLater: "ఖర్చుల లెక్క తర్వాత చూద్దాం. ఇప్పుడే తెలియాల్సిన అవసరం లేదు.",
    startWithoutCosts: "మొదలు పెట్టే ముందు ఏం తెలుసుకోవాలో చూపించండి (ఖర్చు లేదు)",
    planCosts: "సమయం, ఖర్చు లెక్క చూద్దాం",
    practiceWithoutCosts: "ఖర్చు లేకుండా ఒక ఆర్డర్ సాధన చేద్దాం",
    unknownIsFine: "తెలియకపోతే ఖాళీగా వదిలేయండి. మేము ఊహించి రాయము.",
    skipUnknown: "ఇంకా తెలియదు, తర్వాత చూద్దాం",
  },
  hi: {
    ownIdea: "या बताइए आप क्या बेचना या करना चाहते हैं",
    yourIdea: "आपका विचार (बदल सकते हैं)",
    changeSkills: "कोई दूसरा हुनर या विचार देखें",
    costsLater: "खर्च का हिसाब बाद में कर सकते हैं। अभी पता होना ज़रूरी नहीं है।",
    startWithoutCosts: "आगे क्या पता करें? (बिना खर्च के)",
    planCosts: "समय और खर्च का हिसाब देखें",
    practiceWithoutCosts: "बिना खर्च के एक ऑर्डर का अभ्यास करें",
    unknownIsFine: "जवाब नहीं पता? खाली छोड़ दें। हम अंदाज़ा नहीं लगाएंगे।",
    skipUnknown: "अभी नहीं पता, आगे चलें",
  },
} as const;

export const focusedConversationCopy = (locale:CanvasLocale) => copy[locale];
