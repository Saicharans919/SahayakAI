import {conditionalLotRecovery} from "./conditionalLotRecovery";
import {useLayoutEffect,useRef,useState} from "react";
import {exactNumber,formatPaise} from "../../i18n/localNumbers";
import type {CustomerOfferLocale} from "./customer-offer-copy";
import type {OfferReview} from "./customer-offer-model";
type Offer=Extract<OfferReview,{status:"complete"}>;
const labels={
  open:["Check what this offer could recover","ఈ ఆఫర్‌తో ఖర్చు ఎంత తిరిగి వస్తుందో చూడు","देखें इस भाव से लागत कितनी निकल सकती है"],
  lot:["Materials or purchase cost for the whole offered lot (₹)","ఈ మొత్తం సరుకుకు వస్తువులు లేదా కొనుగోలు ఖర్చు (₹)","पूरी प्रस्तावित मात्रा की सामग्री या खरीद लागत (₹)"],
  prep:["Preparation, packing and other full-lot costs (₹)","మొత్తం సరుకుకు తయారీ, ప్యాకింగ్, ఇతర ఖర్చులు (₹)","पूरी मात्रा की तैयारी, पैकिंग और अन्य खर्च (₹)"],
  fee:["Deduction for each unit sold and paid for (₹)","అమ్మి డబ్బు అందిన ప్రతి యూనిట్‌పై కోత (₹)","बिककर भुगतान मिली हर इकाई की कटौती (₹)"],
  basis:["I checked every cost for this exact lot, unit and price. The first two amounts are due for the whole lot even if fewer units sell. Each sale deduction is separate. Enter 0 only when none; leave unknown costs blank.","ఇదే సరుకు, యూనిట్, ధరకు అన్ని ఖర్చులూ చూసుకున్నాను. తక్కువ అమ్మినా మొదటి రెండు ఖర్చులూ మొత్తం సరుకుకే. అమ్మకంపై కోతను విడిగా ఇచ్చాను. ఏమీ లేకపోతేనే 0; తెలియనివి ఖాళీగా ఉంచండి.","मैंने इसी मात्रा, इकाई और भाव के सभी खर्च जाँचे हैं। कम इकाइयाँ बिकें तब भी पहले दो पूरे खर्च लगेंगे। हर बिक्री की कटौती अलग है। कुछ न हो तभी 0 भरें, अज्ञात खर्च खाली रखें।"],
  check:["Compare costs with this offer","ఈ ఆఫర్‌తో ఖర్చులు పోల్చు","इस पेशकश से लागत मिलाएँ"],
  unknown:["The recovery point is unknown. Confirm this exact lot and enter each known amount separately.","ఎన్ని అమ్మితే ఖర్చు వస్తుందో ఇంకా తెలియదు. ఇదే సరుకో చూసి తెలిసిన ప్రతి ఖర్చూ విడిగా ఇవ్వండి.","लागत कितनी बिक्री पर निकलेगी अभी पता नहीं। यही मात्रा पक्की करें और हर ज्ञात खर्च अलग भरें।"],
  cost:["Full-lot outlay","మొత్తం సరుకు ఖర్చు","पूरी मात्रा की लागत"],
  units:["Whole units that must sell and be paid for to recover this outlay","ఈ ఖర్చు తిరిగి రావడానికి అమ్మి డబ్బు అందాల్సిన పూర్తి యూనిట్లు","लागत निकालने के लिए बेचकर भुगतान मिलने वाली पूरी इकाइयाँ"],
  short:["Even if every offered unit sells and is paid for, this much is still uncovered","అన్నీ అమ్మి డబ్బు అందినా ఇంకా తిరిగి రాని మొత్తం","सभी इकाइयाँ बिकें और भुगतान मिले फिर भी इतनी लागत बाकी"],
  enough:["The quoted quantity could cover these costs only if the required units sell and are paid for.","అవసరమైన యూనిట్లు అమ్మి డబ్బు అందితేనే ఈ ఖర్చులు తిరిగి వస్తాయి.","इन खर्चों की भरपाई तभी हो सकती है जब ज़रूरी इकाइयाँ बिकें और उनका भुगतान मिले।"],
  noNet:["The quoted price leaves nothing toward the lot outlay after the deduction.","కోత తర్వాత సరుకు ఖర్చు తిరిగి రావడానికి ధరలో ఏమీ మిగలదు.","कटौती के बाद इस भाव में पूरी मात्रा की लागत निकालने के लिए कुछ नहीं बचेगा।"],
  neg:["The deduction exceeds the price. Each paid sale would increase the amount left uncovered.","కోత ధర కంటే ఎక్కువ. అమ్మి డబ్బు అందిన ప్రతిసారీ తిరిగి రాని మొత్తం పెరుగుతుంది.","कटौती भाव से अधिक है। हर भुगतान वाली बिक्री से घाटा और बढ़ेगा।"],
  zero:["No full-lot outlay was entered as due. This is not a profit estimate.","మీరు ఇచ్చిన ప్రకారం మొత్తం సరుకుకు ఖర్చు సున్నా. ఇది లాభం అంచనా కాదు.","आपने पूरी मात्रा की लागत शून्य बताई है। यह लाभ का अनुमान नहीं है।"],
  floor:["Minimum unit price to cover the entered costs if every offered unit is paid for (rounded up to a paisa)","అన్ని యూనిట్లకు డబ్బు అందితే ఇచ్చిన ఖర్చులు తిరిగి రావడానికి ఒక్కో యూనిట్ కనీస ధర (పైసా వరకు పైకి)","सभी इकाइयों का भुगतान मिले तो इन खर्चों को निकालने का न्यूनतम भाव (अगले पैसे तक ऊपर)"],
  edit:["Go back to edit my price","నా ధర మార్చడానికి వెళ్లు","अपना भाव बदलने के लिए लौटें"],
  note:["A comparison, not a market price, sale, payment, available cash or permission to spend. Nothing is sent or saved.","ఇది పోలిక మాత్రమే; మార్కెట్ ధర, అమ్మకం, చెల్లింపు, చేతిలో నగదు లేదా ఖర్చుకు అనుమతి కాదు. ఏదీ పంపలేదు, సేవ్ చేయలేదు.","यह सिर्फ तुलना है, बाज़ार का भाव, बिक्री, भुगतान, उपलब्ध नकद या खर्च की अनुमति नहीं। कुछ भेजा या सहेजा नहीं गया।"],
} as const;
const keys=["lot","prep","fee"] as const;
type State={open:boolean; lot:string;prep:string;fee:string;confirmed:boolean;result:null|"unknown"|{outlay:number;needed:number|null;uncovered:number;floor:number;net:number}};
const initial:State={open:false,lot:"",prep:"",fee:"",confirmed:false,result:null};
const button="min-h-[48px] rounded-xl border px-3 font-semibold";
export function OfferRecovery({offer,locale,current,editPrice}:{offer:Offer;locale:CustomerOfferLocale;current:()=>boolean;editPrice:()=>void}){
  const ix=locale==="en"?0:locale==="te"?1:2;const t=(k:keyof typeof labels)=>labels[k][ix];
  const [s,set]=useState(initial);const live=useRef<State|null>(null);
  useLayoutEffect(()=>{live.current=s;return ()=>{live.current=null;};},[s]);
  const valid=()=>current()&&live.current===s;
  const update=(next:State)=>{if(!valid())return;live.current=next;set(next);};
  function check(){
    const [lot,prep,fee]=keys.map(k=>exactNumber({text:s[k],locale},"rupees"));
    if(!s.confirmed||lot.status!=="ok"||prep.status!=="ok"||fee.status!=="ok"){update({...s,result:"unknown"});return;}
    const r=conditionalLotRecovery(offer.quantity,offer.unitPricePaise,lot.value+prep.value,fee.value);
    if(r===null||r.floor===null){update({...s,result:"unknown"});return;}
    update({...s,result:{outlay:r.outlay,needed:r.needed,uncovered:r.uncovered,floor:r.floor,net:r.net}});
  }
  const n=(v:number)=>new Intl.NumberFormat(locale,{useGrouping:false,numberingSystem:locale==="en"?"latn":locale==="te"?"telu":"deva"}).format(v);
  const r=typeof s.result==="object"?s.result:null;
  return <section className="space-y-2 rounded-xl border p-3">
    <button type="button" data-testid="offer-recovery-open" className={button} aria-expanded={s.open}
      onClick={()=>update({...initial,open:!s.open})}>{t("open")}</button>
    {s.open && <div data-testid="offer-recovery-panel" className="space-y-2">
      {keys.map(k=><label key={k} className="block">{t(k)}<input type="text" inputMode="decimal" autoComplete="off" maxLength={12}
        data-testid={"offer-recovery-"+k} value={s[k]} className="block min-h-[48px] w-full rounded-xl border px-3"
        onChange={e=>update({...s,[k]:e.currentTarget.value,confirmed:false,result:null})}/></label>)}
      <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="offer-recovery-confirm" checked={s.confirmed}
        onChange={e=>update({...s,confirmed:e.currentTarget.checked,result:null})}/>{t("basis")}</label>
      <button type="button" className={button} data-testid="offer-recovery-check" onClick={check}>{t("check")}</button>
      {s.result==="unknown"&&<p role="status" data-testid="offer-recovery-unknown">{t("unknown")}</p>}
      {r&&<div role="status" data-testid="offer-recovery-result" data-status={r.uncovered>0?"short":"covered-on-terms"}>
        <p>{t("cost")}: <strong>{formatPaise(r.outlay,locale)}</strong></p>
        {r.needed!==null&&<p>{t("units")}: <strong data-testid="offer-recovery-needed">{n(r.needed)}</strong> {offer.unit}</p>}
        {r.net<=0&&<p data-testid="offer-recovery-net-note">{t(r.net<0?"neg":"noNet")}</p>}
        {!r.outlay&&<p>{t("zero")}</p>}
        {r.uncovered>0?<p>{t("short")}: <strong data-testid="offer-recovery-short">{formatPaise(r.uncovered,locale)}</strong></p>:r.outlay>0&&<p>{t("enough")}</p>}
        <p>{t("floor")}: <strong data-testid="offer-recovery-floor">{formatPaise(r.floor,locale)}</strong></p>
        <button type="button" className={button} data-testid="offer-recovery-edit-price" onClick={()=>{if(valid())editPrice();}}>{t("edit")}</button>
      </div>}<p>{t("note")}</p>
    </div>}
  </section>;
}

