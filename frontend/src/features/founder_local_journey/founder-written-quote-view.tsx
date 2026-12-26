import type { CanvasLocale } from "../founder_canvas/model";
import type { QuoteSide } from "../founder_canvas/written-quote-model";
import { formatPaise } from "../../i18n/localNumbers";
import type { PurchaseDraft } from "./reviewed-cost-line";
import { quoteMoney, type FounderQuoteCheck, type FounderQuoteDraft, type FounderQuoteIssue, type FounderQuotePair } from "./founder-written-quote";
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

const pairCopy = {
  en: {
    open: "Compare a second written quote", close: "Clear quote B and return to one quote",
    a: "Written quote A", b: "Written quote B",
    boundary: "Enter both quotes for exactly the purchase and check date above. These are your entered terms, not verified supplier prices or local market evidence.",
    exactMatch: "I entered this quote myself and it matches every purchase detail shown. It has not been independently checked.",
    checked: "These terms were checked for scope and arithmetic, not verified.",
    compare: "Compare the two landed totals", needBoth: "Check both quotes with the same purchase and date. A difference is only shown when both are comparable.",
    difference: "Difference between the two totals", tie: "Both landed totals are equal.",
    chooseA: "Choose quote A for the named row", chooseB: "Choose quote B for the named row",
    chosenA: "Quote A chosen. Replace the named purchase row below, then review the full estimate again.",
    chosenB: "Quote B chosen. Replace the named purchase row below, then review the full estimate again.",
    noSelection: "Nothing is chosen automatically. This comparison does not change the estimate or authorize a purchase.",
  },
  te: {
    open: "రెండో రాత కోట్‌తో పోల్చండి", close: "కోట్ B తీసేసి ఒక కోట్‌కి తిరిగి వెళ్లండి",
    a: "రాత కోట్ A", b: "రాత కోట్ B",
    boundary: "పైన చూపిన కొనుగోలు వివరాలు, చూసుకున్న తేదీ రెండింటికీ ఒకటే. ఇవి మీరు రాసిన వివరాలే; తనిఖీ చేసిన విక్రేత ధరలు లేదా స్థానిక మార్కెట్ ఆధారం కాదు.",
    exactMatch: "ఈ కోట్‌ను నేనే రాశాను. ఇది పైన చూపిన కొనుగోలు వివరాలన్నింటికీ సరిపోతుంది. దీన్ని వేరెవరూ తనిఖీ చేయలేదు.",
    checked: "వివరాలు, లెక్క చూశాం. కోట్‌ను బయట తనిఖీ చేయలేదు.",
    compare: "రెండు కోట్‌ల పూర్తి మొత్తాలు పోల్చండి", needBoth: "అదే కొనుగోలు వివరాలు, తేదీతో రెండు కోట్‌లూ చూసుకోండి. రెండూ పోల్చగలిగితేనే తేడా కనిపిస్తుంది.",
    difference: "రెండు మొత్తాల మధ్య తేడా", tie: "రెండు పూర్తి మొత్తాలూ సమానం.",
    chooseA: "పేరు పెట్టిన కొనుగోలుకు కోట్ A ఎంచుకోండి", chooseB: "పేరు పెట్టిన కొనుగోలుకు కోట్ B ఎంచుకోండి",
    chosenA: "కోట్ A ఎంచుకున్నారు. కింద పేరు పెట్టిన కొనుగోలు మొత్తాన్ని మార్చి, మొత్తం అంచనాను మళ్లీ చూసుకోండి.",
    chosenB: "కోట్ B ఎంచుకున్నారు. కింద పేరు పెట్టిన కొనుగోలు మొత్తాన్ని మార్చి, మొత్తం అంచనాను మళ్లీ చూసుకోండి.",
    noSelection: "ఏ కోట్‌నూ దానంతట అదే ఎంచుకోము. ఈ పోలిక అంచనాను మార్చదు, కొనుగోలుకు అనుమతి ఇవ్వదు.",
  },
  hi: {
    open: "दूसरे लिखित भाव से तुलना करें", close: "भाव B हटाकर एक भाव पर लौटें",
    a: "लिखित भाव A", b: "लिखित भाव B",
    boundary: "दोनों भाव ठीक ऊपर दिखाई खरीद और जाँच की तारीख के लिए लिखें। ये आपकी लिखी शर्तें हैं, विक्रेता की जाँची हुई कीमतें या स्थानीय बाजार का सबूत नहीं।",
    exactMatch: "यह भाव मैंने खुद लिखा है और यह ऊपर दिखाई गई खरीद की हर बात से मेल खाता है। इसकी अलग से पुष्टि नहीं हुई है।",
    checked: "खरीद का मेल और हिसाब जाँचा गया है, भाव की पुष्टि नहीं हुई है।",
    compare: "दोनों की पूरी रकम मिलाएँ", needBoth: "एक ही खरीद और तारीख के लिए दोनों भाव जाँचें। दोनों की तुलना हो सके तभी अंतर दिखेगा।",
    difference: "दोनों की पूरी रकम में अंतर", tie: "दोनों की पूरी रकम बराबर है।",
    chooseA: "लिखे हुए खरीद मद के लिए भाव A चुनें", chooseB: "लिखे हुए खरीद मद के लिए भाव B चुनें",
    chosenA: "भाव A चुना। नीचे लिखे हुए खरीद मद की रकम बदलें, फिर पूरे अनुमान की दोबारा जाँच करें।",
    chosenB: "भाव B चुना। नीचे लिखे हुए खरीद मद की रकम बदलें, फिर पूरे अनुमान की दोबारा जाँच करें।",
    noSelection: "कोई भाव अपने-आप नहीं चुना जाएगा। यह तुलना न अनुमान बदलती है, न खरीदने की अनुमति देती है।",
  },
} as const;

type PairView = Readonly<{
  draft: FounderQuoteDraft; checked: FounderQuoteCheck | null; comparison: FounderQuotePair | null;
  attempted: boolean; selection: Readonly<{ side: QuoteSide }> | null;
}>;
export function FounderWrittenQuoteForm({ locale, asOf, purchase, open, draft, checked, pair, onToggle, onPairToggle,
    onEdit, onReview, onCompare, onSelect }: {
  locale: CanvasLocale; asOf: string; purchase: PurchaseDraft; open: boolean;
  draft: FounderQuoteDraft; checked: FounderQuoteCheck | null; pair: PairView | null;
  onToggle: () => void; onPairToggle: () => void; onEdit: (side: QuoteSide, value: Partial<FounderQuoteDraft>) => void;
  onReview: (side: QuoteSide) => void; onCompare: () => void; onSelect: (side: QuoteSide) => void;
}) {
  const c = copy[locale], pc = trialCostCopy[locale], px = pairCopy[locale];
  function terms(side: QuoteSide, form: FounderQuoteDraft, check: FounderQuoteCheck | null) {
    const fieldId = (part: string) => id(side === "a" ? part : "b-" + part);
    const edit = (part: Partial<FounderQuoteDraft>) => onEdit(side, part);
    const money = (field: "price" | "taxAmount" | "freightAmount") => <div>
      <label className="block" htmlFor={fieldId(field)}>{c[field]}</label>
      <input id={fieldId(field)} data-testid={fieldId(field)} className={input} autoComplete="off" inputMode="decimal" maxLength={10}
        value={form[field]} onChange={event => {
          const value = event.currentTarget.value;
          edit({ [field]: quoteMoney(value) ? value : "" });
        }} />
    </div>;
    return <form className="space-y-2" aria-label={pair ? px[side] : undefined} noValidate
      onSubmit={event => { event.preventDefault(); onReview(side); }}>
      {pair && <p className="font-semibold">{px[side]}</p>}
      {(["issued", "validThrough"] as const).map(field => <div key={field}>
        <label className="block" htmlFor={fieldId(field)}>{c[field]}</label>
        <input id={fieldId(field)} data-testid={fieldId(field)} className={input} autoComplete="off" maxLength={10}
          value={form[field]} onChange={event => {
            const value = event.currentTarget.value;
            edit({ [field]: /^[0-9-]{0,10}$/u.test(value) ? value : "" });
          }} />
      </div>)}
      <div>
        <label className="block" htmlFor={fieldId("basis")}>{c.basis}</label>
        <select id={fieldId("basis")} data-testid={fieldId("basis")} className={input} value={form.basis} onChange={event => {
          const value = event.currentTarget.value;
          edit({ basis: value === "wholeLot" || value === "perUnit" ? value : "" });
        }}>
          <option value="">{c.choose}</option><option value="perUnit">{c.perUnit}</option><option value="wholeLot">{c.wholeLot}</option>
        </select>
      </div>
      {money("price")}
      {charges.map(charge => <div key={charge}>
        <label className="block" htmlFor={fieldId(charge)}>{c[charge]}</label>
        <select id={fieldId(charge)} data-testid={fieldId(charge)} className={input} value={form[charge]} onChange={event => {
          const value = event.currentTarget.value;
          edit({ [charge]: value === "included" || value === "additional" ? value : "unknown", [charge + "Amount"]: "" });
        }}>
          <option value="unknown">{c.unknown}</option><option value="included">{c.included}</option><option value="additional">{c.additional}</option>
        </select>
        {form[charge] === "additional" && money(charge === "tax" ? "taxAmount" : "freightAmount")}
      </div>)}
      {(["exactMatch", "whollyDue"] as const).map(field => <label key={field} className="flex min-h-[48px] items-start gap-2">
        <input type="checkbox" className="mt-1 size-5" data-testid={fieldId(field)} checked={form[field]}
          onChange={event => edit({ [field]: event.currentTarget.checked })} />
        <span>{pair && field === "exactMatch" ? px.exactMatch : c[field]}</span>
      </label>)}
      <button type="submit" className={button} data-testid={fieldId("review")}>{c.review}</button>
      {check?.status === "check" && <p role="status" data-testid={fieldId("issue")} data-issue={check.issue}>{c.issues[check.issue]}</p>}
      {check?.status === "ready" && (pair ? <p role="status" data-testid={fieldId("checked")}>{px.checked}</p>
        : <div role="status" data-testid={fieldId("preview")} data-source="founderEnteredQuote">
          <p>{c.preview}</p>
          <p>{c.goods}: {formatPaise(check.preview.line.goodsPaise, locale)} · {c.addedTax}: {formatPaise(check.preview.line.taxPaise, locale)} ·{" "}
            {c.addedFreight}: {formatPaise(check.preview.line.freightPaise, locale)}</p>
          <p data-testid={fieldId("landed")}><strong>{c.landed}:</strong> {formatPaise(check.preview.line.landedPaise, locale)}</p>
        </div>)}
    </form>;
  }
  const comparison = pair?.comparison;
  return <section className="space-y-2 border-t border-borderSubtle pt-3" data-testid={id("check")}>
    <button type="button" className={button} data-testid={id("toggle")} aria-expanded={open}
      aria-controls={open ? id("body") : undefined} onClick={onToggle}>{open ? c.close : c.open}</button>
    {open && <div id={id("body")} className="space-y-2">
      <p>{c.boundary}</p>
      <dl className="space-y-1" data-testid={id("scope")}>
        {fields.map(field => <div key={field} className="break-words"><dt className="inline font-semibold">{pc.fields[field]}:</dt>{" "}
          <dd className="inline">{purchase[field] || pc.unknown}</dd></div>)}
        <div><dt className="inline font-semibold">{c.asOf}:</dt>{" "}<dd className="inline"><time dateTime={asOf}>{asOf}</time></dd></div>
      </dl>
      <button type="button" className={button} data-testid={id("pair-toggle")} aria-expanded={!!pair}
        onClick={onPairToggle}>{pair ? px.close : px.open}</button>
      {pair && <p>{px.boundary}</p>}
      {terms("a", draft, checked)}
      {pair && <>
        {terms("b", pair.draft, pair.checked)}
        <button type="button" className={button} data-testid={id("pair-compare")} onClick={onCompare}>{px.compare}</button>
        {pair.attempted && !comparison && <p role="status" data-testid={id("pair-issue")}>{px.needBoth}</p>}
        {comparison && <>
          <div role="status" data-testid={id("pair-result")} data-equal={comparison.equal} data-source="founderEnteredQuote">
            <p data-testid={id("pair-total-a")}>{px.a}: {formatPaise(comparison.aTotalPaise, locale)}</p>
            <p data-testid={id("pair-total-b")}>{px.b}: {formatPaise(comparison.bTotalPaise, locale)}</p>
            {comparison.equal ? <p data-testid={id("pair-tie")}>{px.tie}</p>
              : <p data-testid={id("pair-difference")}>{px.difference}: {formatPaise(comparison.differencePaise, locale)}</p>}
            <p>{px.noSelection}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} data-testid={id("pair-choose-a")} aria-pressed={pair.selection?.side === "a"}
              onClick={() => onSelect("a")}>{px.chooseA}</button>
            <button type="button" className={button} data-testid={id("pair-choose-b")} aria-pressed={pair.selection?.side === "b"}
              onClick={() => onSelect("b")}>{px.chooseB}</button>
          </div>
          {pair.selection && <p role="status" data-testid={id("pair-chosen")} data-side={pair.selection.side}>
            {pair.selection.side === "a" ? px.chosenA : px.chosenB}
          </p>}
        </>}
      </>}
    </div>}
  </section>;
}
