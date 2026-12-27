import type {CurrentOriginalCash} from "./ReviewLotDecisionFacts";
import { FirstLotStagedSettlement } from "./first-lot-staged-settlement";
import { useLayoutEffect, useRef, useState } from "react";
import { exactNumber, formatPaise, numberLimits, type NumberLocale } from "../../i18n/localNumbers";
import beta from "../../i18n/beta-first-cash.json";
import {pickDisplayText} from "../../i18n/displayText";
import type { Language } from "../../i18n";

export type LotCashDraft = Readonly<{ amount: string; paymentDay: string; reservedFor: string; attested: boolean }>;
const blank = (): LotCashDraft => ({ amount: "", paymentDay: "", reservedFor: "", attested: false });

function civil(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const [y,m,d] = day.split("-").map(Number);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return y >= 1 && m >= 1 && m <= 12 && d >= 1 && d <= [31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31][m-1];
}

// Conditional on the founder's statement. This calculation knows neither the household ceiling nor any ledger balance.
export function reviewLotCash(upfront: number, draft: LotCashDraft, locale: NumberLocale) {
  if (!Number.isSafeInteger(upfront) || upfront < 0 || upfront > numberLimits.maxPaise) return {kind:"unavailable"} as const;
  const cash = exactNumber({text:draft.amount,locale}, "rupees");
  if (cash.status === "missing") return {kind:"needAmount"} as const;
  if (cash.status !== "ok") return {kind:"badAmount"} as const;
  if (!civil(draft.paymentDay) || !civil(draft.reservedFor)) return {kind:"needDate"} as const;
  if (draft.paymentDay !== draft.reservedFor) return {kind:"differentDate"} as const;
  if (draft.attested !== true) return {kind:"needAttestation"} as const;
  const shortfall = Math.max(0,upfront - cash.value);
  return {kind:shortfall > 0 ? "short" : "covers", upfront, reserved:cash.value, day:draft.paymentDay, shortfall} as const;
}

const copy = {
  open:{en:"Compare with money I’ve set aside",te:"నేను పక్కన పెట్టిన డబ్బుతో పోల్చి చూడు",hi:"जो पैसे अलग रखे हैं, उनसे मिलाकर देखें"},
  title:{en:"Money set aside for this first batch",te:"ఈ మొదటి సరుకు కోసం పక్కన పెట్టిన డబ్బు",hi:"इस पहली खेप के लिए अलग रखे पैसे"},
  note:{en:"Use only money you already have for this batch. Leave out loans, expected sales, customer advances and money set aside for another business.",te:"ఈ సరుకు కోసం మీ దగ్గర ఇప్పుడే ఉన్న డబ్బు మాత్రమే రాయండి. అప్పులు, రాబోయే అమ్మకాలు, కస్టమర్ అడ్వాన్స్‌లు, ఇంకో వ్యాపారం కోసం ఉంచిన డబ్బు కలపకండి.",hi:"सिर्फ़ वह रकम लिखें जो अभी आपके पास इसी खेप के लिए है। उधार, आगे की बिक्री, ग्राहक के एडवांस या किसी दूसरे कारोबार के पैसे न जोड़ें।"},
  due:{en:"On what date do you plan to make this upfront payment?",te:"ఈ ముందస్తు చెల్లింపు ఏ తేదీన చేయాలనుకుంటున్నారు?",hi:"यह शुरुआती भुगतान किस तारीख को करना है?"},
  amount:{en:"How much have you already set aside? (₹)",te:"ఇప్పటికే ఎంత డబ్బు పక్కన పెట్టారు? (₹)",hi:"अभी कितने पैसे अलग रखे हैं? (₹)"},
  reservedFor:{en:"For which payment date is that money set aside?",te:"ఈ డబ్బు ఏ తేదీ చెల్లింపు కోసం పక్కన పెట్టారు?",hi:"ये पैसे किस तारीख के भुगतान के लिए अलग रखे हैं?"},
  attest:{en:"I already hold this money and have set it aside for this batch’s payment on the date shown.",te:"ఈ డబ్బు ఇప్పటికే నా దగ్గర ఉంది. చూపించిన తేదీన ఈ సరుకు చెల్లింపు కోసమే పక్కన పెట్టాను.",hi:"ये पैसे अभी मेरे पास हैं और मैंने इन्हें दिखायी गयी तारीख पर इसी खेप के भुगतान के लिए अलग रखा है।"},
  needAmount:{en:"Enter the amount you know. Enter 0 if you have set aside nothing; leave it blank if you don’t know.",te:"ఎంతో తెలిస్తే రాయండి. ఏమీ పక్కన పెట్టకపోతే 0 రాయండి; తెలియకపోతే ఖాళీగా ఉంచండి.",hi:"रकम पता हो तो भरें। कुछ अलग नहीं रखा तो 0 लिखें; पता न हो तो खाली छोड़ें।"},
  badAmount:{en:"Enter a nonnegative amount with up to two decimal places.",te:"సున్నా లేదా అంతకంటే ఎక్కువ మొత్తం రాయండి. పైసలకు రెండు అంకెల వరకు వాడండి.",hi:"शून्य या उससे बड़ी रकम लिखें। पैसे के लिए दो दशमलव तक लिखें।"},
  needDate:{en:"Enter both payment dates. Nothing has been assumed about when this money can be used.",te:"రెండు చెల్లింపు తేదీలు రాయండి. ఈ డబ్బు ఎప్పుడు వాడవచ్చో ఊహించలేదు.",hi:"भुगतान की दोनों तारीखें भरें। पैसे कब काम आ सकते हैं, इसका कोई अनुमान नहीं लगाया गया है।"},
  differentDate:{en:"The dates differ. Money set aside for a different payment date cannot be counted here.",te:"తేదీలు వేరు. మరో తేదీ చెల్లింపు కోసం ఉంచిన డబ్బును ఇక్కడ లెక్కించలేం.",hi:"तारीखें अलग हैं। दूसरी तारीख के लिए रखे पैसे इस भुगतान में नहीं गिने जा सकते।"},
  needAttestation:{en:"Confirm only if this money is already set aside for this exact payment.",te:"ఈ చెల్లింపు కోసమే డబ్బు ఇప్పటికే పక్కన పెడితే మాత్రమే నిర్ధారించండి.",hi:"तभी पुष्टि करें जब पैसे इसी भुगतान के लिए पहले से अलग रखे हों।"},
  unavailable:{en:"Review the upfront amount again.",te:"ముందస్తు మొత్తాన్ని మళ్లీ చూడండి.",hi:"शुरुआती भुगतान की रकम फिर देखें।"},
  review:{en:"Review this cash comparison",te:"ఈ డబ్బు లెక్క చూడు",hi:"रकम का मिलान देखें"},
  forDate:{en:"Payment date",te:"చెల్లింపు తేదీ",hi:"भुगतान की तारीख"},
  comparison:{en:"Upfront payment / money you report setting aside",te:"ముందస్తు చెల్లింపు / మీరు పక్కన పెట్టానని చెప్పిన మొత్తం",hi:"शुरुआती भुगतान / आपके बताए हुए अलग रखे पैसे"},
  short:{en:"For this payment, the shortfall is",te:"ఈ చెల్లింపుకు ఇంకా కావాల్సిన మొత్తం",hi:"इस भुगतान के लिए कमी है"},
  covers:{en:"The money you reported would cover this upfront amount only.",te:"మీరు చెప్పిన డబ్బు ఈ ముందస్తు చెల్లింపుకి మాత్రమే సరిపోతుంది.",hi:"आपके बताए पैसे सिर्फ़ इस शुरुआती भुगतान को पूरा करेंगे।"},
  smaller:{en:"Consider a smaller batch or a no-spend trial.",te:"చిన్న సరుకు లేదా ఖర్చులేని పరీక్ష గురించి ఆలోచించండి.",hi:"छोटी खेप या बिना खर्च का परीक्षण देखें।"},
  boundary:{en:"This uses your own figures, not a verified balance. It does not change the household ceiling check above or approve spending.",te:"ఇది మీరు చెప్పిన లెక్క మాత్రమే; మీ డబ్బు నిల్వను తనిఖీ చేయలేదు. పైన ఉన్న ఇంటి ఖర్చు పరిమితి లెక్క మారదు. ఖర్చుకు అనుమతి కాదు.",hi:"यह आपकी बताई रकम का हिसाब है, खाते की जाँच नहीं। ऊपर की घरेलू खर्च सीमा नहीं बदलती और खर्च की मंज़ूरी नहीं मिलती।"},
  close:{en:"Close cash comparison",te:"ఈ డబ్బు లెక్క మూసివేయండి",hi:"रकम का मिलान बंद करें"},
} as const;

type Outcome = Extract<ReturnType<typeof reviewLotCash>,{kind:"short"|"covers"}>;
type View = {open:boolean; draft:LotCashDraft; result?:Outcome};
const empty = ():View => ({open:false,draft:blank()});
export function FirstLotCashCheck({upfront,language,isCurrent,onReviewed}: {upfront:number;language:Language;isCurrent:()=>boolean;onReviewed?:(witness:CurrentOriginalCash|null)=>void}) {
  const [v,setV] = useState<View>(empty);
  const live=useRef(v), mounted=useRef(false);
  useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const move=(next:View)=>{ if(mounted.current && live.current === v && isCurrent()){
    live.current=next;setV(next);
    if(onReviewed){const value=next.result;
      onReviewed(value?{upfront:value.upfront,reserved:value.reserved,day:value.day,isCurrent:()=>mounted.current&&live.current===next&&isCurrent()}:null);}
  } };
  const t=(k:keyof typeof copy)=>pickDisplayText(language,k,copy[k],beta);
  const btn="min-h-[48px] rounded-xl border px-3 font-semibold";
  if(!v.open) return <button type="button" className={btn} data-testid="f03-lot-cash-open" onClick={()=>move({open:true,draft:blank()})}>{t("open")}</button>;
  const edit=(key:"paymentDay"|"reservedFor"|"amount",text:string)=>move({open:true,draft:{...v.draft,[key]:text,attested:false}});
  const proposal=reviewLotCash(upfront,v.draft,language);
  const ready=proposal.kind==="short" || proposal.kind==="covers";
  return <section data-testid="f03-lot-cash" className="space-y-3 rounded-xl border p-3 tabular-nums">
    <h4 className="font-bold">{t("title")}</h4><p>{t("note")}</p>
    <label className="block">{t("due")} <input type="date" className={btn} data-testid="f03-lot-cash-due" value={v.draft.paymentDay} onChange={e=>edit("paymentDay",e.currentTarget.value)} /></label>
    <label className="block">{t("amount")} <input type="text" inputMode="decimal" maxLength={32} className={btn} data-testid="f03-lot-cash-amount" value={v.draft.amount} onChange={e=>edit("amount",e.currentTarget.value)} /></label>
    <label className="block">{t("reservedFor")} <input type="date" className={btn} data-testid="f03-lot-cash-day" value={v.draft.reservedFor} onChange={e=>edit("reservedFor",e.currentTarget.value)} /></label>
    <label className="block min-h-[48px]"><input type="checkbox" data-testid="f03-lot-cash-attest" checked={v.draft.attested} onChange={e=>move({open:true,draft:{...v.draft,attested:e.currentTarget.checked}})} /> {t("attest")}</label>
    {!ready && <p data-testid="f03-lot-cash-missing">{t(proposal.kind)}</p>}
    {!v.result && <button type="button" className={btn} data-testid="f03-lot-cash-review" disabled={!ready} onClick={()=>{if(ready)move({...v,result:proposal});}}>{t("review")}</button>}
    {v.result && <div role="status" data-testid="f03-lot-cash-result">
      <p>{t("forDate")}: <time dateTime={v.result.day}>{v.result.day}</time></p>
      <p>{t("comparison")}: {formatPaise(v.result.upfront,language)} / {formatPaise(v.result.reserved,language)}</p>
      {v.result.kind==="short" ? <p data-testid="f03-lot-cash-short">{t("short")} {formatPaise(v.result.shortfall,language)}. {t("smaller")}</p>
        : <p data-testid="f03-lot-cash-covers">{t("covers")}</p>}
      <p>{t("boundary")}</p></div>}
    {v.result?.kind === "short" && <FirstLotStagedSettlement prior={v.result} locale={language}
      current={() => mounted.current && live.current === v && isCurrent()} />}
    <button type="button" className={btn} data-testid="f03-lot-cash-close" onClick={()=>move(empty())}>{t("close")}</button>
  </section>;
}
