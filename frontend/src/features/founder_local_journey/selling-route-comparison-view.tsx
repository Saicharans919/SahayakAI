import { useLayoutEffect, useRef, useState } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { formatPaise } from "../../i18n/localNumbers";
import type { FirstCycleAuthority, FirstCycleReview } from "./first-cycle-estimate";
import type { CycleSalesReview } from "./first-cycle-sales";
import { assessSellingRoutes, blankRouteComparison, comparisonRoutes, routeCheckChoices, safeRouteMoney,
  type ComparisonPlaces, type ComparisonRoute, type FounderRouteCheck, type RouteComparison, type RouteComparisonDraft,
  type RouteIssue, type RouteNext, type RouteTerms, type SharedRouteIssue } from "./selling-route-comparison";

type Label = "open" | "close" | "title" | "boundary" | "sell" | "deliver" | "unknown" | "notUsed" | "works" | "unavailable" |
  "direct" | "marketplace" | "directPickup" | "courierPickup" | "service" | "fee" | "fulfilment" | "terms" | "separate" |
  "review" | "afterFees" | "ceiling" | "gap" | "allGap" | "covered" | "chooseRoute";
type Copy = Readonly<Record<Label, string> & { issues: Readonly<Record<SharedRouteIssue | RouteIssue, string>>;
  next: Readonly<Record<RouteNext, string>> }>;
const copy: Readonly<Record<CanvasLocale, Copy>> = {
  en: {
    open: "Compare direct pickup and marketplace delivery", close: "Close route comparison", title: "Compare two ways to sell this trial",
    boundary: "Your checks and figures only. This does not verify coverage, platform eligibility, demand or a sale. It doesn't change upfront cash or approve spending.",
    sell: "Selling and pickup area", deliver: "Separate buyer delivery area", unknown: "Not checked or unknown", notUsed: "Not part of this trial",
    works: "I checked and it can work here", unavailable: "I checked and it cannot work here",
    direct: "Direct sale with buyer pickup", marketplace: "Marketplace sale with courier delivery",
    directPickup: "Did you check buyer pickup in the selling area shown?", courierPickup: "Did you check courier pickup in the selling area shown?",
    service: "Did you check courier service to the buyer delivery area shown?",
    fee: "Selling fee per paid unit (₹)", fulfilment: "Pickup or delivery cost per paid unit (₹)",
    terms: "One sale is one reviewed output unit. Both charges are separate, apply only after this unit is paid for, and no other route charges apply in this trial.",
    separate: "None of these fees or buyer fulfilment costs are already in the first-cycle rows.",
    review: "Review both routes", afterFees: "Projected receipts after these charges", ceiling: "After charges if every unit were paid for",
    gap: "Still short of reviewed cycle costs", allGap: "Short even if every unit pays", covered: "Could cover reviewed cycle costs at the paid count you entered.",
    chooseRoute: "Use this route for a fresh trial review",
    issues: {
      currentCycle: "Review a complete itemized first cycle first.", currentSales: "Review the selling price and hypothetical paid count first.",
      zeroPaid: "With zero units paid, there are no paid-sale receipts to compare.",
      overlap: "A buyer-side cost is already included. Don’t add these fees again. Compare only after separating genuine post-payment fees from upfront costs.",
      unconfirmedSeparation: "Confirm that these are separate from the reviewed costs.",
      sellingArea: "Enter the selling area before judging pickup.", deliveryArea: "Enter the separate destination for buyer delivery.",
      pickupUnknown: "Check pickup for this route and exact selling area.", pickupUnavailable: "You reported that pickup does not work for this route.",
      deliveryUnknown: "Check service to the stated buyer delivery area.", deliveryUnavailable: "You reported no service to that delivery area.",
      fee: "Enter the exact selling fee. Use zero only if none applies.", fulfilment: "Enter the exact pickup or delivery charge. Use zero only if none applies.",
      chargeTerms: "The timing, unit or other charges are unresolved. Don’t use this comparison for bundled, percentage-only or upfront fees.",
    },
    next: { finishBoth: "Resolve the missing or unavailable route before comparing both. A calculated figure is not a coverage claim.",
      reviewDirect: "Direct pickup leaves more from these hypothetical paid sales. Review its own costs and limits before proceeding.",
      reviewMarketplace: "Marketplace delivery leaves more from these hypothetical paid sales. Review its own costs and limits before proceeding.",
      equal: "The entered scenarios leave the same amount. Review the route you choose, rather than assuming either is available.",
      neither: "Neither entered paid-sale scenario covers the reviewed costs. Change the price or scope, or stay with a no-spend check." },
  },
  te: {
    open: "నేరుగా తీసుకెళ్లడం, మార్కెట్‌ప్లేస్ డెలివరీ పోల్చండి", close: "పోలిక మూసేయండి", title: "ఈ ప్రయత్నానికి రెండు అమ్మే మార్గాలు పోల్చండి",
    boundary: "ఇవి మీరు చూసిన విషయాలు, ఇచ్చిన లెక్కలు మాత్రమే. సేవ, చేరే అర్హత, డిమాండ్ లేదా అమ్మకం నిర్ధారణ కాదు. చేతిలో డబ్బు, ఖర్చు అనుమతి మారవు.",
    sell: "అమ్మే, సరుకు తీసుకునే ప్రాంతం", deliver: "కొనేవారికి అందించే వేరే ప్రాంతం", unknown: "చూడలేదు లేదా తెలియదు", notUsed: "ఈ ప్రయత్నంలో లేదు",
    works: "చూశాను, ఇక్కడ కుదురుతుంది", unavailable: "చూశాను, ఇక్కడ కుదరదు",
    direct: "నేరుగా అమ్మకం: కొనేవారు తీసుకెళ్తారు", marketplace: "మార్కెట్‌ప్లేస్ అమ్మకం: కొరియర్ అందిస్తుంది",
    directPickup: "పైన చూపిన అమ్మే ప్రాంతంలో కొనేవారు తీసుకెళ్లగలరో చూశారా?", courierPickup: "పైన చూపిన అమ్మే ప్రాంతం నుంచి కొరియర్ తీసుకుంటుందో చూశారా?",
    service: "పైన చూపిన కొనేవారి ప్రాంతానికి కొరియర్ చేరుతుందో చూశారా?",
    fee: "డబ్బు అందిన ఒక్క యూనిట్‌కి అమ్మకం రుసుము (₹)", fulfilment: "డబ్బు అందిన ఒక్క యూనిట్‌కి తీసుకోవడం లేదా అందించే ఖర్చు (₹)",
    terms: "ఒక అమ్మకం అంటే చూసిన ఒక్క యూనిట్. రెండు రుసుములు వేరు; ఆ యూనిట్‌కి డబ్బు అందాకే వర్తిస్తాయి. ఈ ప్రయత్నానికి ఇంకో రుసుము లేదు.",
    separate: "ఈ రుసుములు, కొనేవారికి అందించే ఖర్చు మొదటి బ్యాచ్ ఖర్చుల్లో లేవు.",
    review: "రెండు మార్గాలు చూడండి", afterFees: "ఈ రుసుముల తర్వాత ఊహించిన మొత్తం", ceiling: "అన్నింటికీ డబ్బు అందితే రుసుముల తర్వాత",
    gap: "చూసిన ఖర్చుకు ఇంకా తక్కువయ్యే మొత్తం", allGap: "అన్నింటికీ డబ్బు అందినా తక్కువ", covered: "మీరు రాసినన్ని యూనిట్లకు డబ్బు అందితే చూసిన ఖర్చు తీరవచ్చు.",
    chooseRoute: "ఈ మార్గాన్ని ఎంచుకుని కొత్తగా చూసుకోండి",
    issues: {
      currentCycle: "మొదటి బ్యాచ్ ఖర్చుల లెక్క పూర్తి చేసి చూడండి.", currentSales: "ముందు ధర, డబ్బు అందుతాయనుకున్న యూనిట్లు చూడండి.",
      zeroPaid: "ఏ యూనిట్‌కీ డబ్బు అందదంటే పోల్చడానికి అమ్మకం మొత్తం లేదు.",
      overlap: "కొనేవారి వైపు ఖర్చు ముందే ఉంది. మళ్లీ కలపకండి. ముందస్తు ఖర్చు నుంచి చెల్లింపు తర్వాత రుసుములు వేరు అయితేనే పోల్చండి.",
      unconfirmedSeparation: "ఇవి చూసిన ఖర్చులకు వేరని నిర్ధారించండి.",
      sellingArea: "తీసుకెళ్లడం చూడాలంటే అమ్మే ప్రాంతం రాయండి.", deliveryArea: "కొనేవారికి అందించే వేరే ప్రాంతం రాయండి.",
      pickupUnknown: "ఈ అమ్మే ప్రాంతంలో తీసుకెళ్లడం కుదురుతుందో చూడండి.", pickupUnavailable: "ఈ మార్గంలో తీసుకెళ్లడం కుదరదని మీరు చెప్పారు.",
      deliveryUnknown: "చెప్పిన కొనేవారి ప్రాంతానికి సేవ ఉందో చూడండి.", deliveryUnavailable: "ఆ ప్రాంతానికి సేవ లేదని మీరు చెప్పారు.",
      fee: "సరైన అమ్మకం రుసుము రాయండి. రుసుము లేకపోతేనే సున్నా.", fulfilment: "సరైన తీసుకోవడం లేదా అందించే ఖర్చు రాయండి. లేకపోతేనే సున్నా.",
      chargeTerms: "సమయం, యూనిట్ లేదా ఇతర రుసుములు స్పష్టంగా లేవు. కలిపిన, శాతం మాత్రమే లేదా ముందస్తు రుసుములకు ఇది వాడకండి.",
    },
    next: { finishBoth: "రెండింటిని పోల్చే ముందు తెలియని లేదా కుదరని మార్గం చూడండి. లెక్క సేవ ఉందని చెప్పదు.",
      reviewDirect: "ఈ ఊహించిన లెక్కలో నేరుగా తీసుకెళ్లే మార్గంలో ఎక్కువ మిగులుతుంది. ముందు దాని ఖర్చు, పరిమితి మళ్లీ చూడండి.",
      reviewMarketplace: "ఈ ఊహించిన లెక్కలో మార్కెట్‌ప్లేస్ మార్గంలో ఎక్కువ మిగులుతుంది. ముందు దాని ఖర్చు, పరిమితి మళ్లీ చూడండి.",
      equal: "మీరు ఇచ్చిన రెండు లెక్కల్లో ఒకే మొత్తం మిగులుతుంది. ఏ మార్గమైనా కుదురుతుందని ఊహించకుండా ఎంచుకున్నదాన్ని చూడండి.",
      neither: "మీరు రాసిన రెండు లెక్కల్లో ఖర్చు తీరదు. ధర, పరిమాణం మార్చండి లేదా ఖర్చు లేకుండా చూడండి." },
  },
  hi: {
    open: "सीधे पिकअप और मार्केटप्लेस डिलीवरी की तुलना करें", close: "तुलना बंद करें", title: "इस परीक्षण में बेचने के दो रास्ते",
    boundary: "ये सिर्फ़ आपकी जाँच और आँकड़े हैं। इनसे सेवा, पात्रता, माँग या बिक्री की पुष्टि नहीं होती। हाथ की रकम या खर्च की अनुमति नहीं बदलती।",
    sell: "बिक्री और पिकअप का इलाका", deliver: "ग्राहक तक पहुँचाने का अलग इलाका", unknown: "जाँचा नहीं या पता नहीं", notUsed: "इस परीक्षण का हिस्सा नहीं",
    works: "जाँचा और यहाँ हो सकता है", unavailable: "जाँचा और यहाँ नहीं हो सकता",
    direct: "सीधी बिक्री: ग्राहक खुद ले जाए", marketplace: "मार्केटप्लेस बिक्री: कूरियर पहुँचाए",
    directPickup: "दिखाए बिक्री इलाके में ग्राहक का पिकअप जाँचा?", courierPickup: "दिखाए बिक्री इलाके से कूरियर पिकअप जाँचा?",
    service: "दिखाए ग्राहक के इलाके तक कूरियर सेवा जाँची?",
    fee: "भुगतान वाली एक इकाई की बिक्री फीस (₹)", fulfilment: "भुगतान वाली एक इकाई का पिकअप या डिलीवरी खर्च (₹)",
    terms: "एक बिक्री यानी तय एक इकाई। दोनों शुल्क अलग हैं, उसी इकाई का भुगतान होने के बाद लगते हैं, और इस परीक्षण में कोई दूसरा शुल्क नहीं है।",
    separate: "इनमें से कोई फीस या ग्राहक तक पहुँचाने का खर्च पहले बैच की लागत में शामिल नहीं है।",
    review: "दोनों रास्ते जाँचें", afterFees: "इन शुल्कों के बाद अनुमानित रकम", ceiling: "अगर सभी इकाइयों का भुगतान मिले तो शुल्कों के बाद",
    gap: "जाँची लागत पूरी करने में कमी", allGap: "सभी का भुगतान मिले तब भी कमी", covered: "दर्ज संख्या का भुगतान मिले तो जाँची लागत निकल सकती है।",
    chooseRoute: "इस रास्ते से परीक्षण फिर जाँचें",
    issues: {
      currentCycle: "पहले बैच की हर लागत भरकर जाँचें।", currentSales: "पहले कीमत और कितनी इकाइयों के भुगतान का अनुमान है, जाँचें।",
      zeroPaid: "शून्य इकाइयों का भुगतान हो तो तुलना करने के लिए बिक्री की रकम नहीं है।",
      overlap: "ग्राहक की ओर का खर्च पहले से जुड़ा है। दोबारा मत जोड़ें। तुलना तभी करें जब भुगतान के बाद की फीस शुरुआती लागत से अलग हो।",
      unconfirmedSeparation: "पुष्टि करें कि ये शुल्क जाँची लागत से अलग हैं।",
      sellingArea: "पिकअप जाँचने से पहले बिक्री का इलाका भरें।", deliveryArea: "ग्राहक तक पहुँचाने का अलग इलाका भरें।",
      pickupUnknown: "इस रास्ते और बिक्री इलाके के लिए पिकअप जाँचें।", pickupUnavailable: "आपने कहा कि इस रास्ते में पिकअप नहीं हो सकता।",
      deliveryUnknown: "ग्राहक के बताए इलाके तक सेवा जाँचें।", deliveryUnavailable: "आपने कहा कि उस इलाके तक सेवा नहीं है।",
      fee: "सही बिक्री फीस भरें। फीस न हो तभी शून्य।", fulfilment: "सही पिकअप या डिलीवरी खर्च भरें। खर्च न हो तभी शून्य।",
      chargeTerms: "समय, इकाई या दूसरी फीस साफ़ नहीं है। मिली-जुली, सिर्फ़ प्रतिशत वाली या अग्रिम फीस की यहाँ तुलना न करें।",
    },
    next: { finishBoth: "दोनों की तुलना से पहले अधूरी या अनुपलब्ध राह देखें। गिनती से सेवा की पुष्टि नहीं होती।",
      reviewDirect: "दर्ज अनुमान में सीधे पिकअप से ज़्यादा बचता है। आगे बढ़ने से पहले उसकी लागत और सीमा फिर जाँचें।",
      reviewMarketplace: "दर्ज अनुमान में मार्केटप्लेस डिलीवरी से ज़्यादा बचता है। आगे बढ़ने से पहले उसकी लागत और सीमा फिर जाँचें।",
      equal: "दर्ज अनुमान में बची रकम बराबर है। उपलब्धता मानकर न चलें; चुना रास्ता जाँचें।",
      neither: "दर्ज भुगतान से किसी रास्ते पर लागत नहीं निकलती। कीमत या मात्रा बदलें, या बिना खर्च की जाँच करें।" },
  },
};
const id = (part: string) => "local-founder-route-compare-" + part;
const btn = "min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-left font-semibold";
const input = "w-full min-h-[48px] rounded-xl border border-borderStrong px-3 py-2";
type Form = Readonly<{ open: boolean; draft: RouteComparisonDraft; result: RouteComparison | null }>;
const initial: Form = { open: false, draft: blankRouteComparison, result: null };

export function SellingRouteComparison({ locale, places, authority, cycle, sales, isCurrent, onChoose }: {
  locale: CanvasLocale; places: ComparisonPlaces; authority: FirstCycleAuthority | null;
  cycle: FirstCycleReview | null; sales: CycleSalesReview | null; isCurrent: () => boolean;
  onChoose: (comparison: RouteComparison, route: ComparisonRoute) => void;
}) {
  const [form, setForm] = useState<Form>(initial);
  const lease = useRef<Form | null>(null);
  useLayoutEffect(() => {
    lease.current = form;
    return () => { lease.current = null; };
  }, [form]);
  const c = copy[locale];
  const paise = (value: number) => value < 0 ? "−" + formatPaise(-value, locale) : formatPaise(value, locale);
  const label = (value: FounderRouteCheck) => value === "reportedWorks" ? c.works : value === "reportedUnavailable" ? c.unavailable : c.unknown;
  function update(project: () => Form) {
    if (lease.current !== form || !isCurrent()) return;
    const next = project();
    lease.current = next;
    setForm(next);
  }
  function change(route: ComparisonRoute, edit: Partial<RouteTerms>) {
    const chargesChanged = Object.hasOwn(edit, "feePerPaidUnit") || Object.hasOwn(edit, "fulfilmentPerPaidUnit");
    update(() => ({ ...form, result: null, draft: {
      separateFromCycle: chargesChanged ? false : form.draft.separateFromCycle,
      terms: { ...form.draft.terms, [route]: { ...form.draft.terms[route], afterPaymentOnly: false, ...edit } },
    } }));
  }
  const localCheck = (route: ComparisonRoute, field: "pickup" | "delivery", title: string) => <div>
    <label className="block" htmlFor={id(route + "-" + field)}>{title}</label>
    <select className={input} id={id(route + "-" + field)} data-testid={id(route + "-" + field)} value={form.draft.terms[route][field]}
      onChange={event => {
        const value = event.currentTarget.value as FounderRouteCheck;
        if (routeCheckChoices.includes(value)) change(route, { [field]: value });
      }}>
      {routeCheckChoices.map(value => <option key={value} value={value}>{label(value)}</option>)}
    </select>
  </div>;
  return <section className="space-y-3 border-t border-borderSubtle pt-3" data-testid={id("section")}>
    <button type="button" className={btn} data-testid={id("toggle")} aria-expanded={form.open}
      onClick={() => update(() => form.open ? initial : { ...initial, open: true })}>{form.open ? c.close : c.open}</button>
    {form.open && <>
      <h3 className="font-semibold">{c.title}</h3>
      <p>{c.boundary}</p>
      <p data-testid={id("selling-area")}><strong>{c.sell}:</strong> {places.sell.state === "founderStated" ? places.sell.label : places.sell.state === "notApplicable" ? c.notUsed : c.unknown}</p>
      <p data-testid={id("delivery-area")}><strong>{c.deliver}:</strong> {places.deliver.state === "founderStated" ? places.deliver.label : places.deliver.state === "notApplicable" ? c.notUsed : c.unknown}</p>
      {comparisonRoutes.map(route => {
        const terms = form.draft.terms[route];
        const assessment = form.result?.status === "assessed" ? form.result : null;
        const checked = assessment?.[route];
        return <fieldset className="max-w-full min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3" key={route}>
          <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{c[route]}</legend>
          {localCheck(route, "pickup", route === "direct" ? c.directPickup : c.courierPickup)}
          {route === "marketplace" && localCheck(route, "delivery", c.service)}
          {(["feePerPaidUnit", "fulfilmentPerPaidUnit"] as const).map(field => <div key={field}>
            <label className="block" htmlFor={id(route + "-" + field)}>{field === "feePerPaidUnit" ? c.fee : c.fulfilment}</label>
            <input id={id(route + "-" + field)} data-testid={id(route + "-" + field)} className={input} value={terms[field]}
              autoComplete="off" inputMode="decimal" maxLength={10} onChange={event => {
                const value = event.currentTarget.value;
                change(route, { [field]: safeRouteMoney(value) ? value : "" });
              }} />
          </div>)}
          <label className="flex min-h-[48px] items-start gap-2">
            <input type="checkbox" className="mt-1 size-5" data-testid={id(route + "-terms")} checked={terms.afterPaymentOnly}
              onChange={event => change(route, { afterPaymentOnly: event.currentTarget.checked })} />{c.terms}
          </label>
          {checked?.status === "unknown" && <p role="status" data-testid={id(route + "-issue")} data-issue={checked.issue}>{c.issues[checked.issue]}</p>}
          {assessment && checked?.status === "computed" && <div className="space-y-1" role="status" data-testid={id(route + "-result")}>
            <p>{c.afterFees}: {paise(checked.afterFeesPaise)}</p>
            <p>{c.ceiling}: {paise(checked.allPaidAfterFeesPaise)}</p>
            <p>{checked.coversEntered ? c.covered : c.gap + ": " + paise(checked.cycleGapPaise)}</p>
            {checked.allPaidGapPaise > 0 && <p>{c.allGap}: {paise(checked.allPaidGapPaise)}</p>}
            {checked.coversEntered && <button className={btn} type="button" data-testid={id(route + "-choose")}
              onClick={() => {
                if (lease.current !== form || !isCurrent()) return;
                lease.current = null;
                onChoose(assessment, route);
              }}>{c.chooseRoute}</button>}
          </div>}
        </fieldset>;
      })}
      <label className="flex min-h-[48px] items-start gap-2">
        <input type="checkbox" className="mt-1 size-5" data-testid={id("separate")} checked={form.draft.separateFromCycle}
          onChange={event => {
            const separateFromCycle = event.currentTarget.checked;
            update(() => ({ ...form, result: null, draft: { ...form.draft, separateFromCycle } }));
          }} />{c.separate}
      </label>
      <button className={btn} type="button" data-testid={id("review")} onClick={() => update(() => ({ ...form,
        result: assessSellingRoutes(places, authority, cycle, sales, form.draft, locale),
      }))}>{c.review}</button>
      {form.result?.status === "unknown" && <p role="status" data-testid={id("issue")} data-issue={form.result.issue}>{c.issues[form.result.issue]}</p>}
      {form.result?.status === "assessed" && <p role="status" data-testid={id("next")} data-next={form.result.next}>{c.next[form.result.next]}</p>}
    </>}
  </section>;
}
