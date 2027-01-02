// Official navigation sources checked 2027-01-02. No eligibility, rates,
// serviceability, account connection or legal advice is inferred.
// https://play.google.com/store/apps/details?id=com.application.services.partner
// https://play.google.com/store/apps/details?id=in.swiggy.partnerapp
// https://www.eternal.com/policies/online-ordering/
export type FoodDeliveryPlatform = "zomato" | "swiggy";
type Language = "en" | "hi" | "te";

const sources = {
  zomato: {
    name: "Zomato",
    app: "https://play.google.com/store/apps/details?id=com.application.services.partner",
    terms: "https://www.eternal.com/policies/online-ordering/",
  },
  swiggy: {
    name: "Swiggy",
    app: "https://play.google.com/store/apps/details?id=in.swiggy.partnerapp",
    terms: null,
  },
} as const;

const copy = {
  en: {
    heading: "Before selling through",
    steps: [
      "Ask whether they accept kitchens at your actual cooking address and deliver to the area you want to serve.",
      "Ask which FSSAI, kitchen and bank documents they need. Prepare a small menu with real food and packing costs.",
      "Get the exact charges, deductions and payment dates in writing. Work out what you keep after food and packing costs. Count the money only after it reaches you.",
    ],
    next: "Start by checking your address with the platform. No payment is needed for this check in SahayakAI.",
    app: "Open official restaurant partner app listing",
    terms: "Read official online-ordering terms",
    note: "These are checks to make, not approval. SahayakAI does not register you, connect an account or check documents. Share documents only through the official partner process, not here.",
  },
  te: {
    heading: "ఈ యాప్‌లో అమ్మే ముందు:",
    steps: [
      "మీరు వంట చేసే చిరునామాతో అక్కడ చేరవచ్చా? మీరు అమ్మాలనుకుంటున్న ప్రాంతానికి డెలివరీ చేస్తారా? అడిగి తెలుసుకోండి.",
      "FSSAI, వంట చేసే చోటు, బ్యాంకు వివరాలకు ఏ పత్రాలు కావాలో అడగండి. పదార్థాలు, ప్యాకింగ్ ఖర్చులతో చిన్న మెనూ తయారు చేసుకోండి.",
      "ఎంత ఫీజు, ఎంత డబ్బు కోత, ఏ రోజున డబ్బు వస్తుందో రాతలో అడగండి. వంట, ప్యాకింగ్ ఖర్చులు తీసేస్తే మీకు ఎంత మిగులుతుందో లెక్క చూడండి. చేతికి వచ్చిన డబ్బునే లెక్కలో వేసుకోండి.",
    ],
    next: "ముందుగా మీ వంట చేసే చిరునామాతో చేరవచ్చో అడగండి. SahayakAIలో ఈ వివరాలు చూడటానికి డబ్బు కట్టనక్కర్లేదు.",
    app: "వారి రెస్టారెంట్ యాప్ చూడండి",
    terms: "వారి ఆన్‌లైన్ అమ్మకాల నిబంధనలు చూడండి",
    note: "ఇవి మీరు తెలుసుకోవాల్సిన విషయాలు మాత్రమే. మీకు అనుమతి వచ్చిందని కాదు. SahayakAI మీ పేరు నమోదు చేయదు, ఖాతా కలపదు, పత్రాలు తనిఖీ చేయదు. పత్రాలు వారి అధికారిక యాప్‌లో మాత్రమే ఇవ్వండి, ఇక్కడ వద్దు.",
  },
  hi: {
    heading: "इस ऐप पर बेचने से पहले:",
    steps: [
      "पूछें कि जहाँ आप खाना बनाएँगे, उस पते से जुड़ सकते हैं या नहीं। जिस इलाके में बेचना है, वहाँ डिलीवरी होगी?",
      "पूछें कि FSSAI, रसोई और बैंक के कौन से कागज़ चाहिए। सामान और पैकिंग की असली लागत के साथ छोटा मेनू बनाएँ।",
      "फीस, कटौती और पैसे मिलने की तारीख लिखकर माँगें। खाने और पैकिंग का खर्च निकालकर देखें कितना बचेगा। पैसे मिलने पर ही उन्हें हाथ की रकम मानें।",
    ],
    next: "पहले अपने खाना बनाने के पते के बारे में पूछें। SahayakAI में यह जानकारी देखने के लिए पैसे नहीं देने हैं।",
    app: "उनका आधिकारिक रेस्टोरेंट पार्टनर ऐप देखें",
    terms: "ऑनलाइन बिक्री की आधिकारिक शर्तें देखें",
    note: "ये पूछने की बातें हैं, मंज़ूरी नहीं। SahayakAI आपका पंजीकरण नहीं करता, खाता नहीं जोड़ता या कागज़ नहीं जाँचता। कागज़ केवल आधिकारिक पार्टनर प्रक्रिया में दें, यहाँ नहीं।",
  },
} as const;

export function FoodDeliveryChannelResources({language, platform}: {
  language: Language;
  platform: FoodDeliveryPlatform | null;
}) {
  if (platform !== "zomato" && platform !== "swiggy") return null;
  const source = sources[platform];
  const c = copy[language];
  const linkClass = "inline-flex min-h-[48px] items-center break-words font-semibold text-primary underline";
  return <section data-testid="food-delivery-channel-resources" lang={language}
    className="min-w-0 space-y-3 rounded-xl border border-borderSubtle bg-surfaceRaised p-3 text-ink">
    <h4 className="font-bold">{c.heading} {source.name}</h4>
    <p className="font-semibold">{c.next}</p>
    <ol className="list-decimal space-y-2 pl-5">{c.steps.map(step => <li key={step}>{step}</li>)}</ol>
    <a className={linkClass} data-testid="food-delivery-partner-app" href={source.app} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{c.app} ({source.name})</a>
    {source.terms && <a className={linkClass} data-testid="food-delivery-partner-terms" href={source.terms} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{c.terms} ({source.name})</a>}
    <p role="note" className="text-sm text-inkMuted">{c.note}</p>
  </section>;
}
