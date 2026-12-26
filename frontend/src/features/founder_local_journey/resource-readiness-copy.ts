import type { CanvasLocale } from "../founder_canvas/model";
import type { ResourceAvailability } from "./model";

type Copy = Readonly<{
  entry: string; help: string; prompt: string; skip: string; summary: string;
  choices: Record<ResourceAvailability, string>;
  reported: Record<ResourceAvailability, string>;
  unavailableNext: string; unsureNext: string; figuresUnknown: string;
}>;

export const resourceReadinessCopy: Record<CanvasLocale, Copy> = {
  en: {
    entry: "Check a tool or help (optional)",
    help: "Only answer if this practice needs a tool or someone’s help. Don’t enter a name or a cost.",
    prompt: "Can you use what you need for this practice?",
    skip: "Leave this unanswered",
    choices: { available: "Yes, I can use it", unavailable: "No, I can’t use it", unsure: "I’m not sure yet" },
    summary: "What you said about the tool or help",
    reported: {
      available: "You said you can use it. That doesn’t tell us the cost.",
      unavailable: "You said you can’t use it for this practice.",
      unsure: "You’re not sure if you can use it for this practice.",
    },
    unavailableNext: "Pause this practice. On paper, sketch one step you could try without that tool or help. Nothing is being started.",
    unsureNext: "Pause this practice. Write down the one thing you’d need to know about the tool or help. Don’t assume it’s available.",
    figuresUnknown: "It’s still unclear whether the time and cost fit.",
  },
  te: {
    entry: "పనిముట్టు లేదా సాయం గురించి చూడండి (కావాలంటే)",
    help: "ఈ సాధనకు పనిముట్టు లేదా ఎవరి సాయమైనా అవసరమైతేనే చెప్పండి. పేర్లు, ఖర్చు వివరాలు వద్దు.",
    prompt: "ఈ సాధనకు కావాల్సిన పనిముట్టు లేదా సాయం మీకు దొరుకుతుందా?",
    skip: "ఇప్పటికి చెప్పకుండా వదిలేయండి",
    choices: { available: "అవును, దొరుకుతుంది", unavailable: "లేదు, దొరకదు", unsure: "ఇంకా తెలియదు" },
    summary: "పనిముట్టు లేదా సాయం గురించి మీరు చెప్పింది",
    reported: {
      available: "దొరుకుతుందని చెప్పారు. దానికి ఎంత ఖర్చో దీంతో తెలియదు.",
      unavailable: "ఈ సాధనకు అది దొరకదని చెప్పారు.",
      unsure: "ఈ సాధనకు అది దొరుకుతుందో లేదో ఇంకా తెలియదు.",
    },
    unavailableNext: "ఈ సాధనను ఇప్పటికి ఆపండి. ఆ పనిముట్టు లేదా సాయం లేకుండా చేయగల ఒక పనిని కాగితం మీద రాసి చూడండి. ఇక్కడ ఏదీ మొదలుపెట్టడం లేదు.",
    unsureNext: "ఈ సాధనను ఇప్పటికి ఆపండి. ఆ పనిముట్టు లేదా సాయం గురించి తెలుసుకోవాల్సిన ఒక విషయం రాయండి. అది దొరుకుతుందని ఊహించొద్దు.",
    figuresUnknown: "సమయం, ఖర్చు సరిపోతాయో లేదో ఇంకా తెలియదు.",
  },
  hi: {
    entry: "औज़ार या मदद जाँचें (ज़रूरी नहीं)",
    help: "तभी बताएँ जब इस अभ्यास के लिए कोई औज़ार या किसी की मदद चाहिए। नाम या खर्च न लिखें।",
    prompt: "इस अभ्यास के लिए ज़रूरी औज़ार या मदद मिल पाएगी?",
    skip: "अभी जवाब न दें",
    choices: { available: "हाँ, मिल जाएगी", unavailable: "नहीं, नहीं मिलेगी", unsure: "अभी पता नहीं" },
    summary: "औज़ार या मदद के बारे में आपने बताया",
    reported: {
      available: "आपने कहा कि यह मिल जाएगी। इससे खर्च का पता नहीं चलता।",
      unavailable: "आपने कहा कि इस अभ्यास के लिए यह नहीं मिलेगी।",
      unsure: "अभी पता नहीं कि इस अभ्यास के लिए यह मिलेगी या नहीं।",
    },
    unavailableNext: "अभी यह अभ्यास रोकें। कागज़ पर एक ऐसा कदम लिखें जो इसके बिना कर सकें। यहाँ कुछ शुरू नहीं हुआ है।",
    unsureNext: "अभी यह अभ्यास रोकें। औज़ार या मदद के बारे में जो एक बात जाननी है, उसे लिखें। इसे पहले से मिला हुआ न मानें।",
    figuresUnknown: "समय और खर्च के हिसाब से यह हो पाएगा या नहीं, अभी पता नहीं।",
  },
};
