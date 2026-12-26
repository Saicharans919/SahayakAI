import type { CanvasLocale } from "../founder_canvas/model";

type LanguageSwitchCopy = Readonly<{ title: string; target: string; notice: string; stay: string; clear: string }>;

export const languageSwitchCopy: Readonly<Record<CanvasLocale, LanguageSwitchCopy>> = {
  en: {
    title: "Switch language?", target: "New language:",
    notice: "Switching clears this practice, including what you entered. You can stay here and keep it.",
    stay: "Stay and keep this practice", clear: "Clear this practice and switch",
  },
  te: {
    title: "భాష మార్చాలా?", target: "కొత్త భాష:",
    notice: "భాష మారిస్తే ఈ సాధన, మీరు రాసిన వివరాలతో సహా, పోతుంది. వాటిని అలాగే ఉంచాలంటే ఇక్కడే ఉండండి.",
    stay: "ఇక్కడే ఉండి ఈ సాధనను ఉంచండి", clear: "ఈ సాధనను తీసేసి భాష మార్చండి",
  },
  hi: {
    title: "भाषा बदलें?", target: "नई भाषा:",
    notice: "भाषा बदलने पर यह अभ्यास मिट जाएगा, इसमें भरी गई जानकारी भी। इसे रखना है तो यहीं रहें।",
    stay: "यहीं रहें और अभ्यास रखें", clear: "यह अभ्यास मिटाकर भाषा बदलें",
  },
};