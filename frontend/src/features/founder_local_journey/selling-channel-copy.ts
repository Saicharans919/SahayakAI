import type { CanvasLocale } from "../founder_canvas/model";
import type { SellingChannel } from "./case-packet";

type SellingChannelCopy = Readonly<{
  scope: string; help: string; prompt: string; skip: string; reviewed: string;
  choices: Record<SellingChannel, string>;
  next: Record<SellingChannel, string>;
}>;

export const sellingChannelCopy: Record<CanvasLocale, SellingChannelCopy> = {
  en: {
    scope: "Places, selling channel and date (optional)",
    help: "This is for practice. You can skip it if you're not ready to sell.",
    prompt: "How would a buyer find your offer?",
    skip: "Skip this", reviewed: "Selling channel for this practice",
    choices: { direct: "Directly from me", marketplace: "Through an online marketplace", unsure: "Not sure yet" },
    next: {
      direct: "On paper, note one place a buyer could see your offer. Don't post or send anything.",
      marketplace: "On paper, write one thing to check about where buyers could order. Marketplace access and delivery areas aren't verified.",
      unsure: "You don't have to choose a channel to practise without spending.",
    },
  },
  te: {
    scope: "ప్రాంతాలు, ఎలా అమ్మాలి, తేదీ (చెప్పాలనుకుంటే)",
    help: "ఇది సాధన కోసం మాత్రమే. అమ్మడానికి ఇంకా సిద్ధంగా లేకపోతే దీన్ని వదిలేయొచ్చు.",
    prompt: "మీరు అమ్మేది కొనేవాళ్లకు ఎలా తెలుస్తుంది?",
    skip: "ఇది వదిలేయండి", reviewed: "ఈ సాధనలో అమ్మే పద్ధతి",
    choices: { direct: "నా దగ్గర నేరుగా", marketplace: "ఆన్‌లైన్ మార్కెట్ ద్వారా", unsure: "ఇంకా తెలియదు" },
    next: {
      direct: "మీరు అమ్మేది కొనేవాళ్లు ఎక్కడ చూడగలరో ఒక చోటు కాగితం మీద రాయండి. ఎక్కడా పెట్టకండి, ఎవరికీ పంపకండి.",
      marketplace: "ఏ ప్రాంతం నుంచి ఆర్డర్ చేయగలరో తెలుసుకోవడానికి ఒక ప్రశ్నను కాగితం మీద రాయండి. ఆన్‌లైన్ మార్కెట్ వాడగలరా, ఎక్కడికి పంపగలరా అనేది ఇంకా నిర్ధారించలేదు.",
      unsure: "ఎలా అమ్మాలో ఎంచుకోకుండానే, ఖర్చు లేకుండా సాధన చేయొచ్చు.",
    },
  },
  hi: {
    scope: "जगहें, बेचने का तरीका और तारीख़ (ज़रूरी नहीं)",
    help: "यह सिर्फ़ अभ्यास है। अभी बेचने के लिए तैयार नहीं हैं तो इसे छोड़ सकते हैं।",
    prompt: "खरीदार को आपके सामान या सेवा के बारे में कैसे पता चलेगा?",
    skip: "इसे छोड़ें", reviewed: "इस अभ्यास में बेचने का तरीका",
    choices: { direct: "सीधे मुझसे", marketplace: "ऑनलाइन बाज़ार के ज़रिए", unsure: "अभी पता नहीं" },
    next: {
      direct: "कागज़ पर एक जगह लिखें जहाँ खरीदार आपका सामान या सेवा देख सके। कुछ पोस्ट या भेजें नहीं।",
      marketplace: "कागज़ पर एक सवाल लिखें: खरीदार कहाँ से ऑर्डर कर पाएँगे? ऑनलाइन बाज़ार इस्तेमाल कर पाएँगे या कहाँ डिलीवरी होगी, इसकी पुष्टि नहीं हुई है।",
      unsure: "बिना खर्च के अभ्यास करने के लिए बेचने का तरीका अभी तय करना ज़रूरी नहीं है।",
    },
  },
};
