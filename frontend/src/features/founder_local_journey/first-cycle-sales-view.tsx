import type { CanvasLocale } from "../founder_canvas/model";
import { laterFeeCopy } from "./first-cycle-copy";
import { formatPaise } from "../../i18n/localNumbers";
import { safeCyclePaidUnits, safeCycleSalePrice, type CycleSalesDraft, type CycleSalesIssue, type CycleSalesReview } from "./first-cycle-sales";

const id = (part: string) => "local-founder-recovery-" + part;
const btn = "rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-left min-h-[48px]";
const input = "w-full rounded-xl border border-borderStrong px-3 py-2 min-h-[48px]";
type Label = "open" | "title" | "scope" | "basis" | "paidTerms" | "unitPrice" | "paidUnits" | "allPaid" | "projectedPaid" |
  "required" | "allGap" | "paidGap" | "surplus" | "exact" | "fullCannotCover" | "paidUnitsShort" | "salesUnknown" | "reviewRequired" | "conditionalFit";
type Copy = Readonly<Record<Label, string> & { issues: Readonly<Record<CycleSalesIssue, string>> }>;
export const cycleSalesCopy: Readonly<Record<CanvasLocale, Copy>> = {
  en: {
    open: "Check if paid sales could cover these costs", title: "Could this cycle recover its upfront costs?",
    scope: "Reviewed output lot", basis: "Your scenario only. Not verified demand, profit, payments received or cash available.",
    paidTerms: "Count only units that would be paid for in this scenario, not units only ordered or still owed.",
    unitPrice: "Your planned selling price per output unit (₹)", paidUnits: "How many units would be paid for?",
    allPaid: "If the entire lot were paid for", projectedPaid: "If the number you entered were paid for",
    required: "Paid units needed to cover these costs", allGap: "Still short even if all units pay",
    paidGap: "Short at the paid count you entered", surplus: "Above these upfront costs, not profit",
    exact: "Exactly covers these reviewed upfront costs in this scenario.",
    fullCannotCover: "Even if the whole lot were paid for, this price would not cover these costs. Revise the price or batch, or try a no-spend check.",
    paidUnitsShort: "At your paid count, sales would not cover these costs. Recheck the price or test what buyers would pay before spending.",
    salesUnknown: "Review the price and number of units paid in this scenario before trying the batch.",
    reviewRequired: "Recheck the current costs, cash and spending limit, and the price and paid count before trying this batch.",
    conditionalFit: "The cost fits your stated cash and spending limit, and this quantity fits the stated work time. The entered sales scenario could cover the upfront cost. Check first handover time separately.",
    issues: {
      cost: "Complete the upfront cost review before comparing paid sales.", scope: "Review the exact output lot first.",
      unitPrice: "Enter the planned price for one output unit. Leave it blank if it’s unknown.",
      paidUnits: "Enter a whole number of units that would be paid for. Zero is allowed if you mean none.",
      aboveLot: "The paid count cannot be more than the reviewed output lot.",
    },
  },
  te: {
    open: "అమ్మిన వాటికి డబ్బు వస్తే ఈ ఖర్చు తీరుతుందో చూడండి", title: "ఈ బ్యాచ్‌కి ముందుగా పెట్టే ఖర్చు తిరిగి వస్తుందా?",
    scope: "చూసిన బ్యాచ్‌లో తయారయ్యే మొత్తం", basis: "ఇది మీరు ఊహించిన లెక్క మాత్రమే. కస్టమర్ల డిమాండ్, లాభం, అందిన చెల్లింపు లేదా చేతిలో ఉన్న డబ్బుకు ఇది రుజువు కాదు.",
    paidTerms: "ఈ లెక్కలో డబ్బు అందుతుందనుకున్న యూనిట్లనే రాయండి. ఆర్డర్ మాత్రమే ఉన్నవి, ఇంకా డబ్బు రావాల్సినవి కలపకండి.",
    unitPrice: "తయారైన ఒక్క యూనిట్‌ని అమ్మాలనుకున్న ధర (₹)", paidUnits: "ఎన్ని యూనిట్లకు డబ్బు అందుతుంది?",
    allPaid: "బ్యాచ్ మొత్తం అమ్మి డబ్బు అందితే", projectedPaid: "మీరు రాసిన యూనిట్లకు డబ్బు అందితే",
    required: "ఈ ఖర్చు తీరాలంటే డబ్బు అందాల్సిన యూనిట్లు", allGap: "అన్నింటికీ డబ్బు అందినా తక్కువయ్యే మొత్తం",
    paidGap: "మీరు రాసిన యూనిట్లకు డబ్బు అందినా తక్కువయ్యే మొత్తం", surplus: "ఈ ముందస్తు ఖర్చు కంటే ఎక్కువ, లాభం కాదు",
    exact: "ఈ లెక్కలో ముందుగా పెట్టే ఖర్చు సరిగ్గా తీరుతుంది.",
    fullCannotCover: "అన్నింటికీ డబ్బు అందినా ఈ ధరకు ఖర్చు తీరదు. ధర లేదా బ్యాచ్ మార్చండి, లేదా ఖర్చు లేని ప్రయత్నం ఎంచుకోండి.",
    paidUnitsShort: "మీరు రాసిన యూనిట్లకు డబ్బు అందినా ఖర్చు తీరదు. ధర మళ్లీ చూడండి లేదా ఖర్చు చేసే ముందు కస్టమర్లు ఎంత ఇస్తారో తెలుసుకునే ప్రయత్నం చేయండి.",
    salesUnknown: "బ్యాచ్ ప్రయత్నించే ముందు ఈ లెక్కలో ధర, డబ్బు అందే యూనిట్లు చూసుకోండి.",
    reviewRequired: "బ్యాచ్ ప్రయత్నించే ముందు ప్రస్తుత ఖర్చు, పరిమితి, చేతిలో డబ్బు, అమ్మే ధర, డబ్బు అందే యూనిట్లు మళ్లీ చూడండి.",
    conditionalFit: "మీరు చెప్పిన డబ్బు, ఖర్చు పరిమితిలో ఈ అంచనా సరిపోతుంది. ఈ పరిమాణం చెప్పిన పని సమయంలో సరిపోతుంది. మీరు ఇచ్చిన అమ్మకాల లెక్క ముందస్తు ఖర్చును తీర్చవచ్చు. మొదటి అందజేత సమయం విడిగా చూడండి.",
    issues: {
      cost: "అమ్మకాల లెక్క చూసే ముందు ముందస్తు ఖర్చుల లెక్క పూర్తి చేయండి.", scope: "ముందు బ్యాచ్‌లో తయారయ్యే మొత్తం చూడండి.",
      unitPrice: "తయారైన ఒక్క యూనిట్ అమ్మే ధర రాయండి. తెలియకపోతే ఖాళీగా ఉంచండి.",
      paidUnits: "డబ్బు అందే యూనిట్లను పూర్తి సంఖ్యలో రాయండి. దేనికీ అందకపోతే సున్నా రాయవచ్చు.",
      aboveLot: "డబ్బు అందే యూనిట్లు బ్యాచ్ మొత్తాన్ని మించకూడదు.",
    },
  },
  hi: {
    open: "जाँचें कि भुगतान वाली बिक्री से खर्च निकल सकता है या नहीं", title: "क्या इस बैच का पहले लगने वाला खर्च निकल सकता है?",
    scope: "तय बैच में तैयार होने वाली मात्रा", basis: "यह सिर्फ़ आपका अनुमान है। यह पक्की माँग, मुनाफ़ा, मिला भुगतान या हाथ में पैसा नहीं है।",
    paidTerms: "सिर्फ़ उन इकाइयों को गिनें जिनका भुगतान इस अनुमान में मिलेगा। केवल ऑर्डर या बकाया न गिनें।",
    unitPrice: "एक तैयार इकाई की आपकी तय बिक्री कीमत (₹)", paidUnits: "कितनी इकाइयों का भुगतान मिलेगा?",
    allPaid: "अगर पूरे बैच का भुगतान मिले", projectedPaid: "अगर दर्ज की गई इकाइयों का भुगतान मिले",
    required: "खर्च निकालने के लिए जितनी इकाइयों का भुगतान चाहिए", allGap: "पूरे बैच का भुगतान मिलने पर भी कमी",
    paidGap: "दर्ज की गई इकाइयों के भुगतान पर कमी", surplus: "इस शुरुआती खर्च से ऊपर की रकम, मुनाफ़ा नहीं",
    exact: "इस अनुमान में सिर्फ़ यही शुरुआती खर्च पूरा होता है।",
    fullCannotCover: "पूरे बैच का भुगतान मिलने पर भी इस कीमत पर खर्च नहीं निकलेगा। कीमत या बैच बदलें, या बिना खर्च की जाँच चुनें।",
    paidUnitsShort: "आपने जितनी इकाइयाँ भरी हैं, उनके भुगतान से खर्च नहीं निकलेगा। कीमत जाँचें या खर्च करने से पहले देखें कि खरीदार कितना देंगे।",
    salesUnknown: "बैच आज़माने से पहले इस अनुमान की कीमत और भुगतान वाली इकाइयों की संख्या जाँचें।",
    reviewRequired: "बैच आज़माने से पहले खर्च, सीमा, हाथ के पैसे, बिक्री कीमत और भुगतान वाली इकाइयों की संख्या फिर से जाँचें।",
    conditionalFit: "खर्च बताई गई रकम और सीमा में है। यह मात्रा बताए गए काम के समय में आती है। आपने बिक्री का जो हिसाब दिया है, उससे शुरुआती खर्च निकल सकता है। पहली बार सामान या सेवा देने का समय अलग से जाँचें।",
    issues: {
      cost: "बिक्री से तुलना करने से पहले शुरुआती खर्चों की जाँच पूरी करें।", scope: "पहले तय करें कि ठीक इस बैच में कितनी इकाइयाँ तैयार होंगी।",
      unitPrice: "एक तैयार इकाई की बिक्री कीमत भरें। पता नहीं है तो खाली छोड़ें।",
      paidUnits: "जिनका भुगतान मिलेगा उनकी पूरी संख्या भरें। कोई भुगतान नहीं मान रहे हैं तो शून्य लिखें।",
      aboveLot: "भुगतान वाली इकाइयाँ पूरे बैच की मात्रा से ज़्यादा नहीं हो सकतीं।",
    },
  },
};
const numeralLocale: Record<CanvasLocale, string> = { en: "en-IN", hi: "hi-IN-u-nu-deva", te: "te-IN-u-nu-telu" };

export function FirstCycleSales({ locale, selected, draft, review, includesLaterFee = false, outputCount, outputUnit, onSelect, onEdit }: {
  locale: CanvasLocale; selected: boolean; draft: CycleSalesDraft; review: CycleSalesReview | null; includesLaterFee?: boolean;
  outputCount: number | null; outputUnit: string | null; onSelect: () => void; onEdit: (field: keyof CycleSalesDraft, value: string) => void;
}) {
  const c = cycleSalesCopy[locale], later = laterFeeCopy[locale];
  const n = (value: number) => new Intl.NumberFormat(numeralLocale[locale]).format(value);
  const paise = (value: number) => formatPaise(value, locale);
  if (!selected) return <button type="button" className={btn} data-testid={id("select")} onClick={onSelect}>{c.open}</button>;
  return <fieldset className="max-w-full min-w-0 space-y-2 border-t border-borderSubtle pt-3" data-testid={id("check")}>
    <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{includesLaterFee ? later.recovery : c.title}</legend>
    {outputCount !== null && outputUnit && <p className="break-words" data-testid={id("scope")}>{c.scope}: {n(outputCount)} {outputUnit}</p>}
    <p data-testid={id("boundary")}>{c.basis}</p>
    <div>
      <label className="block" htmlFor={id("unit-price")}>{c.unitPrice}</label>
      <input id={id("unit-price")} data-testid={id("unit-price")} className={input} inputMode="decimal" autoComplete="off" maxLength={10}
        value={draft.unitPrice} onChange={event => {
          const value = event.currentTarget.value;
          onEdit("unitPrice", safeCycleSalePrice(value) ? value : "");
        }} />
    </div>
    <div>
      <label className="block" htmlFor={id("paid-units")}>{c.paidUnits}</label>
      <input id={id("paid-units")} data-testid={id("paid-units")} className={input} inputMode="numeric" autoComplete="off" maxLength={3}
        aria-describedby={id("paid-terms")} value={draft.paidUnits} onChange={event => {
          const value = event.currentTarget.value;
          onEdit("paidUnits", safeCyclePaidUnits(value) ? value : "");
        }} />
      <p id={id("paid-terms")}>{c.paidTerms}</p>
    </div>
    {review?.status === "unknown" && <p role="status" data-testid={id("result")} data-status="unknown"
      data-issue={review.issue}>{includesLaterFee && review.issue === "cost" ? later.checkCosts : c.issues[review.issue]}</p>}
    {review?.status === "projected" && <div role="status" data-testid={id("result")} data-status={review.grade} data-source={review.provenance}
      data-version={review.version}>
      <p data-testid={id("all-paid")}>{c.allPaid}: {paise(review.allPaidPaise)}</p>
      <p data-testid={id("projected-paid")}>{c.projectedPaid}: {paise(review.paidScenarioPaise)}</p>
      {review.requiredPaidUnits !== null && <p data-testid={id("required")}>{c.required}: {n(review.requiredPaidUnits)}</p>}
      {review.grade === "fullCannotCover" && <p data-testid={id("all-gap")}>{c.allGap}: {paise(review.allPaidGapPaise)}</p>}
      {review.grade === "paidUnitsShort" && <p data-testid={id("paid-gap")}>{c.paidGap}: {paise(review.paidScenarioGapPaise)}</p>}
      {review.grade === "coversProjected" && (review.surplusOverUpfrontPaise > 0
        ? <p data-testid={id("surplus")}>{includesLaterFee ? later.surplus : c.surplus}: {paise(review.surplusOverUpfrontPaise)}</p>
        : <p>{includesLaterFee ? later.exactRecovery : c.exact}</p>)}
    </div>}
  </fieldset>;
}
