import type { CanvasLocale } from "../founder_canvas/model";
import { formatPaise } from "../../i18n/localNumbers";
import type { PurchaseDraft } from "./reviewed-cost-line";
import { quoteMoney, type FounderQuoteCheck, type FounderQuoteDraft, type FounderQuoteIssue } from "./founder-written-quote";
import { trialCostCopy } from "./trial-cost-copy";

const id = (part: string) => "local-founder-written-" + part;
const button = "rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-left min-h-[48px]";
const input = "w-full rounded-xl border border-borderStrong px-3 py-2 min-h-[48px]";
const fields = ["item", "spec", "unit", "quantity", "delivery"] as const;
const charges = ["tax", "freight"] as const;
type Label = "open" | "close" | "boundary" | "asOf" | "issued" | "validThrough" | "basis" | "choose" | "perUnit" | "wholeLot" |
  "price" | "tax" | "freight" | "unknown" | "included" | "additional" | "taxAmount" | "freightAmount" | "exactMatch" |
  "whollyDue" | "review" | "preview" | "landed" | "goods" | "addedTax" | "addedFreight";
type Copy = Readonly<Record<Label, string> & { issues: Readonly<Record<FounderQuoteIssue, string>> }>;
const copy: Readonly<Record<CanvasLocale, Copy>> = {
  en: {
    open: "Enter amounts from a written quote", close: "Close and clear this entered quote",
    boundary: "Enter only the terms for this purchase. No document, supplier name or contact details. These terms are yours to check, not independently verified.",
    asOf: "Check date for this scenario", issued: "Date on the quote (YYYY-MM-DD)", validThrough: "Valid through (YYYY-MM-DD)",
    basis: "What the written base price covers", choose: "Choose", perUnit: "One purchase unit", wholeLot: "This entire purchase lot",
    price: "Written base price (₹)", tax: "Supplier tax", freight: "Supplier delivery", unknown: "Not clear from the quote",
    included: "Already included in the base price", additional: "Extra charge for this whole lot",
    taxAmount: "One added tax amount for the whole lot (₹)", freightAmount: "One added supplier delivery amount for the whole lot (₹)",
    exactMatch: "The written quote matches every purchase detail shown here.",
    whollyDue: "This full amount is due before the first customer payment. There are no split or unclear payments.",
    review: "Check these entered terms", preview: "Founder-entered quote, not independently verified. To include it, replace the named purchase row below.",
    landed: "Total for this purchase lot only", goods: "Goods for the whole lot", addedTax: "Added tax", addedFreight: "Added supplier delivery",
    issues: { scope: "Fill in the exact purchase details above first.", exactMatch: "Confirm the written quote matches all the purchase details; otherwise don't use it.",
      whollyDue: "Use this only if the full landed amount is due in this cycle before the first customer payment.",
      date: "Check the written issue and expiry dates. The scenario date must be within them.",
      price: "Enter one written amount and choose whether it is per purchase unit or for the lot.",
      tax: "Choose included or enter the exact added tax for the whole lot. Unclear tax doesn't count as zero.",
      freight: "Choose included or enter exactly what supplier delivery adds for the whole lot. Unclear delivery cost doesn't count as zero.",
      invalid: "Use only the labeled date, amount and choice fields." },
  },
  te: {
    open: "రాసి ఇచ్చిన కోట్‌లోని మొత్తాలు నమోదు చేయండి", close: "కోట్ మూసి ఈ వివరాలు తొలగించండి",
    boundary: "ఈ కొనుగోలుకు సంబంధించిన లెక్కలు మాత్రమే ఇవ్వండి. పత్రం, సరఫరాదారు పేరు లేదా సంప్రదింపు వివరాలు వద్దు. మీరు ఇచ్చిన వివరాలను వేరే వారు నిర్ధారించలేదు.",
    asOf: "ఈ లెక్కకు చూసే తేదీ", issued: "కోట్ ఇచ్చిన తేదీ (YYYY-MM-DD)", validThrough: "కోట్ చెల్లే చివరి తేదీ (YYYY-MM-DD)",
    basis: "కోట్‌లో ఇచ్చిన అసలు ధర దేనికి?", choose: "ఎంచుకోండి", perUnit: "కొనే ఒక్క యూనిట్‌కి", wholeLot: "కొనే సరుకు మొత్తం కోసం",
    price: "కోట్‌లో అసలు ధర (₹)", tax: "సరఫరాదారు పన్ను", freight: "సరఫరాదారు రవాణా", unknown: "కోట్‌లో స్పష్టంగా లేదు",
    included: "అసలు ధరలోనే ఉంది", additional: "కొనే సరుకు మొత్తానికి అదనపు ఖర్చు",
    taxAmount: "సరుకు మొత్తానికి అదనపు పన్ను (₹)", freightAmount: "సరుకు మొత్తానికి అదనపు రవాణా ఖర్చు (₹)",
    exactMatch: "ఇక్కడ చూపిన కొనుగోలు వివరాలన్నీ రాసి ఇచ్చిన కోట్‌తో సరిపోతాయి.",
    whollyDue: "మొదటి కస్టమర్ చెల్లింపుకు ముందే ఈ మొత్తం ఇవ్వాలి. విడతలు లేదా అస్పష్ట చెల్లింపులు లేవు.",
    review: "నమోదు చేసిన లెక్కలు చూడండి", preview: "మీరు నమోదు చేసిన కోట్. వేరే వారు నిర్ధారించలేదు. అంచనాలో చేర్చాలంటే కింద ఉన్న ఈ కొనుగోలు మొత్తాన్ని మార్చండి.",
    landed: "ఈ కొనుగోలు సరుకు మొత్తానికి మాత్రమే ఖర్చు", goods: "కొనే సరుకు మొత్తం ధర", addedTax: "అదనపు పన్ను", addedFreight: "అదనపు సరఫరాదారు రవాణా",
    issues: { scope: "ముందు పైన ఉన్న కొనుగోలు వివరాలు పూర్తిగా ఇవ్వండి.", exactMatch: "కోట్ అన్ని కొనుగోలు వివరాలతో సరిపోతేనే ఉపయోగించండి.",
      whollyDue: "మొదటి కస్టమర్ చెల్లింపుకు ముందు మొత్తం ఇవ్వాల్సి వస్తేనే దీన్ని ఉపయోగించండి.",
      date: "కోట్ ఇచ్చిన తేదీ, చెల్లే చివరి తేదీ చూడండి. మన లెక్క తేదీ వాటి మధ్య ఉండాలి.",
      price: "కోట్‌లోని ఒక మొత్తాన్ని ఇచ్చి, అది ఒక్క యూనిట్‌కి లేదా సరుకు మొత్తానికో ఎంచుకోండి.",
      tax: "పన్ను ధరలోనే ఉందని ఎంచుకోండి లేదా సరుకు మొత్తానికి అదనపు పన్ను ఇవ్వండి. తెలియనిది సున్నా కాదు.",
      freight: "రవాణా ధరలోనే ఉందని ఎంచుకోండి లేదా సరుకు మొత్తానికి రవాణా ఖర్చు ఇవ్వండి. తెలియనిది సున్నా కాదు.",
      invalid: "ఇచ్చిన తేదీ, మొత్తం, ఎంపిక గడులను మాత్రమే వాడండి." },
  },
  hi: {
    open: "लिखित कोटेशन की रकम दर्ज करें", close: "कोटेशन बंद करें और ये विवरण मिटाएँ",
    boundary: "सिर्फ़ इस खरीद की शर्तें दर्ज करें। दस्तावेज़, सप्लायर का नाम या संपर्क न दें। इन शर्तों की अलग से पुष्टि नहीं हुई है।",
    asOf: "इस हिसाब की जाँच की तारीख", issued: "कोटेशन देने की तारीख (YYYY-MM-DD)", validThrough: "इस तारीख तक मान्य (YYYY-MM-DD)",
    basis: "कोटेशन में मूल कीमत किसकी है?", choose: "चुनें", perUnit: "खरीद की एक इकाई की", wholeLot: "खरीद की पूरी खेप की",
    price: "लिखी हुई मूल कीमत (₹)", tax: "सप्लायर का टैक्स", freight: "सप्लायर की डिलीवरी", unknown: "कोटेशन में साफ़ नहीं है",
    included: "मूल कीमत में शामिल है", additional: "पूरी खेप पर अलग से लगेगा",
    taxAmount: "पूरी खेप पर जोड़ा गया टैक्स (₹)", freightAmount: "पूरी खेप पर सप्लायर की अतिरिक्त डिलीवरी (₹)",
    exactMatch: "लिखित कोटेशन यहाँ दिखी खरीद की हर जानकारी से मेल खाता है।",
    whollyDue: "ग्राहक के पहले भुगतान से पहले यह पूरी रकम देनी है। इसमें किस्त या अस्पष्ट भुगतान नहीं है।",
    review: "दर्ज की गई शर्तें जाँचें", preview: "आपका दर्ज किया कोटेशन। इसकी अलग से पुष्टि नहीं हुई है। अनुमान में जोड़ने के लिए नीचे इस खरीद की रकम बदलें।",
    landed: "सिर्फ़ इस खरीद की खेप का कुल खर्च", goods: "पूरी खेप का माल", addedTax: "अतिरिक्त टैक्स", addedFreight: "सप्लायर की अतिरिक्त डिलीवरी",
    issues: { scope: "पहले ऊपर खरीद की पूरी जानकारी भरें।", exactMatch: "कोटेशन खरीद की पूरी जानकारी से मेल खाता है तभी इस्तेमाल करें।",
      whollyDue: "इसे तभी इस्तेमाल करें जब ग्राहक के पहले भुगतान से पहले पूरी रकम देनी हो।",
      date: "कोटेशन जारी होने और मान्य रहने की तारीख देखें। हिसाब की तारीख उनके भीतर होनी चाहिए।",
      price: "लिखी हुई एक रकम दर्ज करें और चुनें कि वह एक इकाई की है या पूरी खेप की।",
      tax: "टैक्स शामिल चुनें या पूरी खेप का अलग टैक्स लिखें। अनजान रकम को शून्य न मानें।",
      freight: "डिलीवरी शामिल चुनें या पूरी खेप की अलग डिलीवरी रकम लिखें। अनजान रकम को शून्य न मानें।",
      invalid: "सिर्फ़ बताए गए तारीख, रकम और विकल्प के खाने भरें।" },
  },
};

export function FounderWrittenQuoteForm({ locale, asOf, purchase, open, draft, checked, onToggle, onEdit, onReview }: {
  locale: CanvasLocale; asOf: string; purchase: PurchaseDraft; open: boolean;
  draft: FounderQuoteDraft; checked: FounderQuoteCheck | null; onToggle: () => void;
  onEdit: (value: Partial<FounderQuoteDraft>) => void; onReview: () => void;
}) {
  const c = copy[locale], pc = trialCostCopy[locale];
  const money = (field: "price" | "taxAmount" | "freightAmount") => <div>
    <label className="block" htmlFor={id(field)}>{c[field]}</label>
    <input id={id(field)} data-testid={id(field)} className={input} autoComplete="off" inputMode="decimal" maxLength={10}
      value={draft[field]} onChange={event => {
        const value = event.currentTarget.value;
        onEdit({ [field]: quoteMoney(value) ? value : "" });
      }} />
  </div>;
  return <section className="space-y-2 border-t border-borderSubtle pt-3" data-testid={id("check")}>
    <button type="button" className={button} data-testid={id("toggle")} aria-expanded={open}
      aria-controls={open ? id("body") : undefined} onClick={onToggle}>{open ? c.close : c.open}</button>
    {open && <form id={id("body")} className="space-y-2" noValidate onSubmit={event => { event.preventDefault(); onReview(); }}>
      <p>{c.boundary}</p>
      <dl className="space-y-1" data-testid={id("scope")}>
        {fields.map(field => <div key={field} className="break-words"><dt className="inline font-semibold">{pc.fields[field]}:</dt>{" "}
          <dd className="inline">{purchase[field] || pc.unknown}</dd></div>)}
        <div><dt className="inline font-semibold">{c.asOf}:</dt>{" "}<dd className="inline"><time dateTime={asOf}>{asOf}</time></dd></div>
      </dl>
      {(["issued", "validThrough"] as const).map(field => <div key={field}>
        <label className="block" htmlFor={id(field)}>{c[field]}</label>
        <input id={id(field)} data-testid={id(field)} className={input} autoComplete="off" maxLength={10}
          value={draft[field]} onChange={event => {
            const value = event.currentTarget.value;
            onEdit({ [field]: /^[0-9-]{0,10}$/u.test(value) ? value : "" });
          }} />
      </div>)}
      <div>
        <label className="block" htmlFor={id("basis")}>{c.basis}</label>
        <select id={id("basis")} data-testid={id("basis")} className={input} value={draft.basis} onChange={event => {
          const value = event.currentTarget.value;
          onEdit({ basis: value === "wholeLot" || value === "perUnit" ? value : "" });
        }}>
          <option value="">{c.choose}</option><option value="perUnit">{c.perUnit}</option><option value="wholeLot">{c.wholeLot}</option>
        </select>
      </div>
      {money("price")}
      {charges.map(charge => <div key={charge}>
        <label className="block" htmlFor={id(charge)}>{c[charge]}</label>
        <select id={id(charge)} data-testid={id(charge)} className={input} value={draft[charge]} onChange={event => {
          const value = event.currentTarget.value;
          onEdit({ [charge]: value === "included" || value === "additional" ? value : "unknown", [charge + "Amount"]: "" });
        }}>
          <option value="unknown">{c.unknown}</option><option value="included">{c.included}</option><option value="additional">{c.additional}</option>
        </select>
        {draft[charge] === "additional" && money(charge === "tax" ? "taxAmount" : "freightAmount")}
      </div>)}
      {(["exactMatch", "whollyDue"] as const).map(field => <label key={field} className="flex min-h-[48px] items-start gap-2">
        <input type="checkbox" className="mt-1 size-5" data-testid={id(field)} checked={draft[field]}
          onChange={event => onEdit({ [field]: event.currentTarget.checked })} /><span>{c[field]}</span>
      </label>)}
      <button type="submit" className={button} data-testid={id("review")}>{c.review}</button>
      {checked?.status === "check" && <p role="status" data-testid={id("issue")} data-issue={checked.issue}>{c.issues[checked.issue]}</p>}
      {checked?.status === "ready" && <div role="status" data-testid={id("preview")} data-source="founderEnteredQuote">
        <p>{c.preview}</p>
        <p>{c.goods}: {formatPaise(checked.preview.line.goodsPaise, locale)} · {c.addedTax}: {formatPaise(checked.preview.line.taxPaise, locale)} ·{" "}
          {c.addedFreight}: {formatPaise(checked.preview.line.freightPaise, locale)}</p>
        <p data-testid={id("landed")}><strong>{c.landed}:</strong> {formatPaise(checked.preview.line.landedPaise, locale)}</p>
      </div>}
    </form>}
  </section>;
}
