import type { CanvasLocale } from "./model";

// Active Canvas only. Keep the pinned Operating dictionary and inactive review packs unchanged.
export const operatingPlanMissingStepCopy = {
  en: "Write one main step, or open “Places or an interruption” and write what might get in the way and what you’d do. You can also skip this plan.",
  te: "ఒక దశ రాయండి. లేదా ‘చోట్లు లేదా ఏదైనా అడ్డంకి’ తెరిచి, పనికి ఏ అడ్డంకి రావొచ్చో, అప్పుడు ఏం చేస్తారో రాయండి. కావాలంటే ఈ ప్లాన్ వదిలేయొచ్చు.",
  hi: "एक कदम लिखें। या ‘जगहें या कोई रुकावट’ खोलें और लिखें कि क्या रुकावट आ सकती है और तब आप क्या करेंगे। चाहें तो यह योजना छोड़ दें।",
} as const satisfies Record<CanvasLocale, string>;
