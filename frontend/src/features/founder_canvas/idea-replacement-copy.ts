import type { CanvasLocale } from "./model";

export const ideaReplacementCopy: Record<CanvasLocale, { title: string; detail: string; keep: string; apply: string; masked: string }> = {
  en: {
    title: "Keep this trial or start a new one?",
    detail: "The idea you typed has not replaced your current idea yet. Use it only if you want a new trial. The current trial, customer plan, operating steps and cost check will not carry over.",
    keep: "Keep my current trial",
    apply: "Use the changed idea",
    masked: "Show details to change this idea.",
  },
  te: {
    title: "ఇప్పటి ప్రయత్నం ఉంచాలా, కొత్తది మొదలుపెట్టాలా?",
    detail: "మీరు రాసిన ఆలోచన ఇప్పటి ఆలోచన స్థానంలోకి ఇంకా రాలేదు. కొత్త ప్రయత్నం కావాలంటేనే మార్చండి. ఇప్పటి ప్రయత్నం, కస్టమర్ ప్లాన్, చేసే దశలు, ఖర్చుల లెక్క కొత్తదానికి రావు.",
    keep: "ఇప్పటి ప్రయత్నమే ఉంచండి",
    apply: "మార్చిన ఆలోచన వాడండి",
    masked: "ఆలోచన మార్చాలంటే ముందు వివరాలు చూపించండి.",
  },
  hi: {
    title: "यही कोशिश रखें या नई शुरू करें?",
    detail: "आपने जो नया खयाल लिखा है, उसने अभी पुराने को नहीं बदला है। इसे तभी चुनें जब नई कोशिश शुरू करनी हो। अभी की कोशिश, ग्राहकों की योजना, काम के कदम और खर्च का हिसाब साथ नहीं आएगा।",
    keep: "मेरी अभी की कोशिश रखें",
    apply: "बदला हुआ खयाल इस्तेमाल करें",
    masked: "खयाल बदलने के लिए पहले जानकारी दिखाएँ।",
  },
};
