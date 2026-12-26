
import { Store } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { DomainPackConfig } from "../../api/client";
import { useSession } from "../../app/SessionProvider";
import type { Language, TranslationBundle } from "../../i18n";
import { exactNumber, formatPaise } from "../../i18n/localNumbers";
import { identifierFreeText } from "../../offline/privacy";

interface StorefrontProps {
  t?: TranslationBundle;
  language?: Language;
  authToken?: string | null;
  domainPack: DomainPackConfig;
  founderName?: string;
}

const copy = {
  en: {
    title: "Prepare one offer privately",
    intro: "This is a private draft, not a listing. Nothing is saved, published or sent.",
    offer: "Offer name", unit: "Unit this price covers", price: "Price for one unit (₹)",
    displayName: "Public display name you might use (optional)",
    textHelp: "Write short names only, not a phone number, address, link or other private details.",
    priceHelp: "Use one amount with up to two decimal places. Blank means not decided. Enter 0 only if you mean zero.",
    review: "Review private draft", clear: "Clear draft",
    preview: "Private draft preview", priceLabel: "Price you entered",
    paper: "One paper question: What would one unit include, and would a possible buyer find that useful? Leave the price open if you haven’t decided.",
    invalidText: "Use a short name without contact details or a link.",
    invalidPrice: "Enter one amount using digits and up to two decimal places, or leave it blank.",
  },
  te: {
    title: "మీ ఆఫర్‌ను ప్రైవేట్‌గా సిద్ధం చేసుకోండి",
    intro: "ఇది మీ కోసం మాత్రమే ఉన్న ముసాయిదా. అమ్మకానికి పెట్టలేదు. ఏదీ సేవ్ చేయం, బయటకు పెట్టం లేదా పంపం.",
    offer: "ఆఫర్ పేరు", unit: "ఈ ధర దేనికి?", price: "ఒక యూనిట్ ధర (₹)",
    displayName: "భవిష్యత్తులో బయట చూపాలనుకునే పేరు (ఇష్టం ఉంటే)",
    textHelp: "చిన్న పేర్లు మాత్రమే రాయండి. ఫోన్ నంబర్, చిరునామా, లింక్ లేదా వ్యక్తిగత వివరాలు రాయొద్దు.",
    priceHelp: "ఒక మొత్తాన్ని రాయండి. చుక్క తర్వాత రెండు అంకెల వరకు రాయవచ్చు. ధర నిర్ణయించకపోతే ఖాళీగా ఉంచండి. సున్నా అయితేనే 0 రాయండి.",
    review: "ప్రైవేట్ ముసాయిదాను చూడండి", clear: "ముసాయిదా తొలగించండి",
    preview: "మీకు మాత్రమే కనిపించే ముసాయిదా", priceLabel: "మీరు రాసిన ధర",
    paper: "కాగితంపై ఒక ప్రశ్న: ఒక యూనిట్‌లో ఏముంటుంది? అది కొనేవారికి ఉపయోగపడుతుందా? ధర నిర్ణయించకపోతే ఖాళీగా ఉంచండి.",
    invalidText: "సంప్రదింపు వివరాలు, లింక్ లేకుండా చిన్న పేరు రాయండి.",
    invalidPrice: "అంకెలతో ఒక మొత్తాన్ని రాయండి. చుక్క తర్వాత రెండు అంకెల వరకు రాయవచ్చు. లేదా ఖాళీగా ఉంచండి.",
  },
  hi: {
    title: "अपना एक ऑफ़र निजी तौर पर तैयार करें",
    intro: "यह सिर्फ़ निजी मसौदा है, बिक्री की लिस्टिंग नहीं। कुछ सहेजा, प्रकाशित या भेजा नहीं जाता।",
    offer: "ऑफ़र का नाम", unit: "यह दाम किस इकाई के लिए है?", price: "एक इकाई का दाम (₹)",
    displayName: "वह नाम जो बाद में सार्वजनिक तौर पर दिखाना चाहें (ज़रूरी नहीं)",
    textHelp: "बस छोटे नाम लिखें। फ़ोन नंबर, पता, लिंक या निजी जानकारी न लिखें।",
    priceHelp: "एक रकम लिखें, दशमलव के बाद ज़्यादा से ज़्यादा दो अंक। तय नहीं है तो खाली छोड़ें। सच में शून्य हो तभी 0 लिखें।",
    review: "निजी मसौदा देखें", clear: "मसौदा मिटाएँ",
    preview: "सिर्फ़ आपको दिखने वाला मसौदा", priceLabel: "आपने जो दाम लिखा",
    paper: "काग़ज़ पर एक सवाल: एक इकाई में क्या मिलेगा और क्या यह किसी खरीदार के काम आएगा? दाम तय नहीं है तो खाली छोड़ें।",
    invalidText: "संपर्क जानकारी या लिंक के बिना छोटा नाम लिखें।",
    invalidPrice: "अंकों में एक रकम लिखें, दशमलव के बाद अधिकतम दो अंक। या खाली छोड़ें।",
  },
} as const;

type Locale = keyof typeof copy;
type Field = "offer" | "unit" | "price" | "displayName";
type Draft = Record<Field, string>;
type Reviewed = Readonly<{ offer: string; unit: string; paise: number; displayName: string }>;
const blank = (): Draft => ({ offer: "", unit: "", price: "", displayName: "" });
const fields = ["offer", "unit", "price", "displayName"] as const;
const allowedNumbers = { en: /^[0-9.]*$/u, te: /^[0-9౦-౯.]*$/u, hi: /^[0-9०-९.]*$/u } as const;
function safeLabel(value: string) {
  return value.length <= 80 && /^[\p{L}\p{M}\p{Nd} .,'’()&-]*$/u.test(value) &&
    !/(?:\bwww\b|\.(?:com|org|net|in)\b)/iu.test(value) &&
    identifierFreeText(value, 80) === value;
}

// The historical export name is kept for the existing F04 host. This component
// is an editor for a private draft, not the API/public listing surface.
export function PublicStorefrontShell({ language = "te", authToken = null, domainPack }: StorefrontProps) {
  const session = useSession();
  const guest = session.phase === "guest" && !session.founderId && !session.authToken && !authToken;
  const owner = session.phase === "authenticated" && !session.practiceMode && !!session.founderId &&
    !!authToken && authToken === session.authToken;
  if (session.hydrating || session.hideAmounts || (!guest && !owner)) return null;
  const locale = language === "te" || language === "hi" ? language : "en";
  const visit = JSON.stringify([session.founderId, session.generation, session.phase, language, domainPack.business_category]);
  return <PrivateOfferDraft key={visit} locale={locale} />;
}

function PrivateOfferDraft({ locale }: { locale: Locale }) {
  const c = copy[locale];
  const id = useId();
  const [draft, setDraft] = useState<Draft>(blank);
  const [rejected, setRejected] = useState<Partial<Record<Field, boolean>>>({});
  const [review, setReview] = useState<Reviewed | "paper" | null>(null);
  const [badPrice, setBadPrice] = useState(false);
  const [rendered, setRendered] = useState(0);
  const version = useRef(0);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  function reset() {
    setDraft(blank());
    setRejected({});
    setReview(null);
    setBadPrice(false);
  }
  useEffect(() => {
    const clear = () => {
      setRendered(++version.current);
      reset();
    };
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", clear);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  function accept() {
    if (!active.current || version.current !== rendered || document.visibilityState !== "visible") return false;
    setRendered(++version.current);
    return true;
  }
  function edit(field: Field, value: string) {
    if (!accept()) return;
    const safe = field === "price" ? value.length <= 32 && allowedNumbers[locale].test(value) : safeLabel(value);
    setDraft(previous => ({ ...previous, [field]: safe ? value : "" }));
    setRejected(previous => ({ ...previous, [field]: !safe }));
    setBadPrice(false);
    setReview(null);
  }
  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accept()) return;
    const exact = exactNumber({ text: draft.price, locale }, "rupees");
    setBadPrice(exact.status === "invalid");
    if (fields.some(field => rejected[field]) || exact.status !== "ok" || !draft.offer.trim() || !draft.unit.trim()) {
      setReview("paper");
      return;
    }
    setReview({ offer: draft.offer, unit: draft.unit, paise: exact.value, displayName: draft.displayName });
  }

  return <section data-testid="public-storefront-card" lang={locale}
    className="min-w-0 space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
    <div className="flex items-start gap-2.5">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
        <Store className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h3 className="text-base font-bold text-ink">{c.title}</h3>
        <p className="text-sm text-inkMuted">{c.intro}</p>
      </div>
    </div>
    <form noValidate autoComplete="off" onSubmit={preview} className="space-y-3">
      <p id={id + "-text"} className="text-sm text-inkMuted">{c.textHelp}</p>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {fields.map(field => {
          const fieldId = id + "-" + field;
          const error = rejected[field] || (field === "price" && badPrice);
          return <div key={field} className="min-w-0 space-y-1">
            <label htmlFor={fieldId} className="block font-semibold">{c[field]}</label>
            {field === "price" && <p id={id + "-price-help"} className="text-sm text-inkMuted">{c.priceHelp}</p>}
            <input id={fieldId} type="text" data-testid={"storefront-draft-" + field}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base"
              inputMode={field === "price" ? "decimal" : "text"} autoComplete="off" spellCheck={false}
              aria-invalid={error ? true : undefined} aria-describedby={id + (field === "price" ? "-price-help" : "-text") + (error ? " " + fieldId + "-error" : "")}
              value={draft[field]} onChange={event => edit(field, event.currentTarget.value)} />
            {error && <p id={fieldId + "-error"} role="alert" data-testid={"storefront-draft-" + field + "-error"}>
              {field === "price" ? c.invalidPrice : c.invalidText}
            </p>}
          </div>;
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" data-testid="storefront-draft-review" className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-semibold text-primaryInk">{c.review}</button>
        <button type="button" data-testid="storefront-draft-clear" className="min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 font-semibold"
          onClick={() => { if (accept()) reset(); }}>{c.clear}</button>
      </div>
    </form>
    {review === "paper" && <p role="status" data-testid="storefront-draft-paper">{c.paper}</p>}
    {review && review !== "paper" && <div role="status" data-testid="storefront-draft-result" className="space-y-1 rounded-xl bg-surfaceSubtle p-3">
      <h4 className="font-semibold">{c.preview}</h4>
      {review.displayName.trim() && <p data-testid="storefront-draft-name-readback">{review.displayName}</p>}
      <p data-testid="storefront-draft-offer-readback">{review.offer}</p>
      <p data-testid="storefront-draft-unit-readback">{review.unit}</p>
      <p>{c.priceLabel}: <span data-testid="storefront-draft-price-readback">{formatPaise(review.paise, locale)}</span></p>
    </div>}
  </section>;
}
