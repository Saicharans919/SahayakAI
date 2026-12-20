import type { DomainPackConfig } from "../api/client";
import type { FlowCardId } from "../components/SimpleModeGrid";
import type { Language } from "../i18n";

export type AppViewId = "home" | "business" | FlowCardId | "bill" | "auth" | "preferences" | "founder-canvas";

export const VALID_APP_VIEWS: ReadonlyArray<AppViewId> = [
  "home",
  "business",
  "f01",
  "f02",
  "f03",
  "f04",
  "f05",
  "bill",
  "connect",
  "auth",
  "preferences",
  "founder-canvas",
];

export interface ActionDefinition {
  id: AppViewId | "record_entry" | "practice_100";
  cardId?: FlowCardId;
  group: "primary" | "secondary";
  flagKey?: string;
  requiresFoodDomain?: boolean;
  voiceAliases: Record<"te" | "hi" | "en", readonly string[]>;
}

/**
 * Typed Action Registry for all tasks plus secondary actions.
 * Keeps IDs, flag guards, domain guards, and voice aliases in one source of truth.
 */
export const ACTION_REGISTRY: ReadonlyArray<ActionDefinition> = [
  {
    id: "f01",
    cardId: "f01",
    group: "primary",
    voiceAliases: {
      te: ["ప్రారంభం", "సెటప్", "నా పని", "ఇంటి పొదుపు"],
      hi: ["शुरुआत", "सेटअप", "मेरा काम", "घर की बचत"],
      en: ["start", "setup", "onboarding", "my business", "home savings"],
    },
  },
  {
    id: "f02",
    cardId: "f02",
    group: "primary",
    voiceAliases: {
      te: ["డిమాండ్ పరీక్ష", "పరీక్ష", "ధరలు", "నిబంధనలు"],
      hi: ["मांग जांचें", "जांच", "दाम", "नियम"],
      en: ["check demand", "demand", "trial", "prices", "rules"],
    },
  },
  {
    id: "f03",
    cardId: "f03",
    group: "primary",
    voiceAliases: {
      te: ["డబ్బు రక్షణ", "లాభం", "డబ్బు", "నగదు"],
      hi: ["मेरा पैसा", "मुनाफा", "पैसा", "नकद"],
      en: ["my money", "money", "profit", "cash", "earnings"],
    },
  },
  {
    id: "f04",
    cardId: "f04",
    group: "primary",
    voiceAliases: {
      te: ["రోజువారీ పని", "పని", "ఉధార్", "ఖర్చు", "అమ్మకం"],
      hi: ["रोज़ का काम", "काम", "उधार", "खर्च", "बिक्री"],
      en: ["daily work", "work", "orders", "udhaar", "stock"],
    },
  },
  {
    id: "bill",
    group: "primary",
    voiceAliases: {
      te: ["బిల్లు చదువు", "బిల్లు", "లెటర్", "ఫోటో"],
      hi: ["बिल पढ़ें", "बिल", "कागज़", "फोटो"],
      en: ["read a bill", "read bill", "scan bill", "bill", "document"],
    },
  },
  {
    id: "f05",
    cardId: "f05",
    group: "primary",
    voiceAliases: {
      te: ["పథకాలు", "ప్రభుత్వ పథకాలు", "పత్రాలు"],
      hi: ["योजनाएं", "सरकारी योजनाएं"],
      en: ["schemes", "govt schemes", "government schemes", "policy"],
    },
  },
  {
    id: "connect",
    cardId: "connect",
    group: "primary",
    voiceAliases: {
      te: ["స్థానిక సహాయం", "సహాయం", "మెంటార్", "బ్యాంక్"],
      hi: ["स्थानीय मदद", "मदद", "मेंटर", "बैंक"],
      en: ["local help", "help", "support", "mentor", "bank"],
    },
  },
  {
    id: "record_entry",
    group: "secondary",
    voiceAliases: {
      te: ["మొత్తం రాయండి", "ఖర్చు రాయు", "అమ్మకం రాయు", "రాయు"],
      hi: ["रकम लिखें", "खर्च लिखो", "बिक्री लिखो", "लिखो"],
      en: ["record amount", "record", "add expense", "add sale"],
    },
  },
  {
    id: "practice_100",
    group: "secondary",
    voiceAliases: {
      te: ["అభ్యాసం", "నూరు రూపాయల అభ్యాసం"],
      hi: ["अभ्यास", "सौ रुपये अभ्यास"],
      en: ["practice", "100 practice", "sandbox"],
    },
  },
  {
    id: "auth",
    group: "secondary",
    voiceAliases: {
      te: ["సైన్ ఇన్", "లాగిన్", "ఖాతా"],
      hi: ["साइन इन", "लॉगिन", "खाता"],
      en: ["sign in", "login", "account"],
    },
  },
  {
    id: "preferences",
    group: "secondary",
    voiceAliases: {
      te: ["సెట్టింగులు", "గోప్యత", "పిన్", "మరిన్ని"],
      hi: ["सेटिंग्स", "गोपनीयता", "पिन", "अधिक"],
      en: ["settings", "preferences", "privacy", "pin", "more"],
    },
  },
];

export function isActionEnabled(
  action: ActionDefinition,
  sliceFlags: Record<string, boolean>,
  activePack?: DomainPackConfig,
): boolean {
  if (action.flagKey && sliceFlags[action.flagKey] === false) {
    return false;
  }
  if (action.requiresFoodDomain && activePack?.business_category !== "food") {
    return false;
  }
  return true;
}

export function matchActionByAlias(
  utterance: string,
  language: Language,
): ActionDefinition | null {
  const norm = utterance.trim().toLowerCase();
  if (!norm) return null;
  const preferredKey: "te" | "hi" | "en" =
    language === "te" || language === "hi" ? language : "en";
  const keysToCheck: Array<"te" | "hi" | "en"> = [
    preferredKey,
    ...(["te", "hi", "en"] as const).filter((k) => k !== preferredKey),
  ];
  for (const key of keysToCheck) {
    for (const action of ACTION_REGISTRY) {
      if (action.voiceAliases[key].some((alias) => norm.includes(alias.toLowerCase()))) {
        return action;
      }
    }
  }
  return null;
}
