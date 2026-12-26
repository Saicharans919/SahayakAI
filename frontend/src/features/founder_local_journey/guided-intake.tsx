import type {CanvasLocale} from "../founder_canvas/model";

const words={
 en:{steps:["Your offer","Time and quantity","Places and money"],questions:["What would you like to try?","How much can you manage?","Where will it happen, and what might it cost?"],hints:["Start with the work or item. You don’t need a full plan.","If you don’t know a number yet, leave it blank.","Add only what you know. You can choose a no-spend test."],back:"Back",next:"Continue",progress:"Your trial",location:"Step",language:"Language",privacy:"Privacy"},
 te:{steps:["మీ ఆలోచన","సమయం, పరిమాణం","ప్రాంతం, డబ్బు"],questions:["ఏం చేసి చూడాలనుకుంటున్నారు?","మీకు ఎంత సమయం ఉంది? ఎంత చేయగలరు?","ఎక్కడ చేస్తారు? ఎంత ఖర్చు కావచ్చు?"],hints:["ఒక పని లేదా వస్తువుతో మొదలుపెట్టండి. పూర్తి ప్రణాళిక ఇప్పుడే అక్కర్లేదు.","సంఖ్య తెలియకపోతే ఖాళీగా వదిలేయండి.","తెలిసినవే చెప్పండి. ఖర్చు లేకుండా చేసి చూడవచ్చు."],back:"వెనక్కి",next:"ముందుకు",progress:"మీ ప్రయత్నం",location:"దశ",language:"భాష",privacy:"గోప్యత"},
 hi:{steps:["आपका काम","समय और मात्रा","जगह और पैसा"],questions:["आप क्या आज़माना चाहते हैं?","कितने समय में कितना कर पाएँगे?","कहाँ करेंगे और कितना खर्च हो सकता है?"],hints:["एक काम या सामान से शुरू करें। अभी पूरी योजना ज़रूरी नहीं है।","अगर कोई संख्या पता नहीं है तो खाली छोड़ दें।","जितना पता है उतना ही भरें। बिना खर्च भी आज़मा सकते हैं।"],back:"पीछे",next:"आगे",progress:"आपकी कोशिश",location:"चरण",language:"भाषा",privacy:"निजता"}
} as const;
export const intakeWords=(l:CanvasLocale)=>words[l];
export type IntakeStep=0|1|2;
export function IntakeProgress({locale,step,onMove}:{locale:CanvasLocale;step:IntakeStep;onMove:(s:IntakeStep)=>void}){
 const c=words[locale];
 return <nav aria-label={c.progress} className="trial-progress">
   <ol>{c.steps.map((label,i)=><li key={i}><button type="button" data-testid={"local-founder-jump-"+i} aria-current={step===i?"step":undefined} onClick={()=>onMove(i as IntakeStep)}>
     <span aria-hidden="true" className="trial-step-number">{new Intl.NumberFormat(locale).format(i+1)}</span><span>{label}</span>
   </button></li>)}</ol>
 </nav>;
}
