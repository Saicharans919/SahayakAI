import {useLayoutEffect,useRef,useState} from "react";
import type {Language} from "../../i18n";
import type {CurrentPlanSummary} from "../../app/coFounderStore";
const copy={
 en:["Back to your business","See the plan I approved","Ask about today's problem","Open My Business records","From your approved plan, not a report of sales or money on hand.","Offer","Unit","Other questions and examples"],
 te:["మీ వ్యాపారానికి తిరిగి","నేను ఆమోదించిన ప్రణాళిక చూడాలి","ఈ రోజు సమస్య గురించి అడగాలి","నా వ్యాపార రికార్డులు చూడాలి","ఇవి మీరు ఆమోదించిన ప్రణాళిక వివరాలు. అమ్మకాలు లేదా చేతిలో ఉన్న డబ్బు వివరాలు కావు.","పని లేదా వస్తువు","ఒక యూనిట్","ఇతర ప్రశ్నలు, ఉదాహరణలు"],
 hi:["अपने कारोबार पर लौटें","अपनी मंज़ूर की हुई योजना देखें","आज की दिक्कत पूछें","मेरे कारोबार के रिकॉर्ड खोलें","यह आपकी मंज़ूर की हुई योजना है, बिक्री या हाथ में मौजूद पैसे का हिसाब नहीं।","काम या सामान","इकाई","दूसरे सवाल और मिसालें"],
 kn:["ನಿಮ್ಮ ವ್ಯವಹಾರಕ್ಕೆ ಮರಳಿ","ಅನುಮೋದಿಸಿದ ಯೋಜನೆ ನೋಡಿ","ಇಂದಿನ ಸಮಸ್ಯೆ ಕೇಳಿ","ನನ್ನ ವ್ಯವಹಾರ ದಾಖಲೆ ತೆರೆಯಿರಿ","ಇವು ನಿಮ್ಮ ಅನುಮೋದಿತ ಯೋಜನೆಯ ವಿವರಗಳು. ಮಾರಾಟ ಅಥವಾ ಕೈಯಲ್ಲಿರುವ ಹಣದ ಲೆಕ್ಕವಲ್ಲ.","ಸರಕು ಅಥವಾ ಕೆಲಸ","ಘಟಕ","ಇತರ ಪ್ರಶ್ನೆ ಮತ್ತು ಉದಾಹರಣೆ"],
 ta:["உங்கள் தொழிலுக்குத் திரும்புங்கள்","ஒப்புக்கொண்ட திட்டத்தைப் பாருங்கள்","இன்றைய சிக்கலைக் கேளுங்கள்","என் தொழில் பதிவுகளைத் திறங்கள்","இவை நீங்கள் ஒப்புக்கொண்ட திட்டத்தின் விவரங்கள். விற்பனை அல்லது கையிருப்புப் பணத்தின் கணக்கு அல்ல.","பொருள் அல்லது சேவை","அலகு","மற்ற கேள்விகளும் எடுத்துக்காட்டுகளும்"],
 ml:["നിങ്ങളുടെ ബിസിനസിലേക്ക് മടങ്ങാം","ഞാൻ അംഗീകരിച്ച പദ്ധതി കാണാം","ഇന്നത്തെ പ്രശ്നം ചോദിക്കാം","എന്റെ ബിസിനസ് രേഖകൾ തുറക്കാം","ഇത് നിങ്ങൾ അംഗീകരിച്ച പദ്ധതിയുടെ വിവരമാണ്. വിൽപ്പനയോ കൈയിലുള്ള പണമോ അല്ല.","സാധനം അല്ലെങ്കിൽ സേവനം","യൂണിറ്റ്","മറ്റു ചോദ്യങ്ങളും ഉദാഹരണങ്ങളും"]
} as const;
export function otherOwnerTopics(locale:Language){return (copy[locale]??copy.en)[7];}
type Props={locale:Language;plan:CurrentPlanSummary;scope:object;current:()=>boolean;onQuestion:()=>void;onRecords:()=>void};
export function ReturningOwnerStart({locale,plan,scope,current,onQuestion,onRecords}:Props){
 const c=copy[locale]??copy.en;
 const [details,set]=useState<object|null>(null),lease=useRef<object|null>(null);
 const token={};useLayoutEffect(()=>{lease.current=token;return()=>{if(lease.current===token)lease.current=null;};},[token]);
 const valid=()=>lease.current===token&&current();
 return <section aria-labelledby="returning-owner-heading" data-testid="returning-owner-start" className="space-y-3 rounded-2xl border border-borderSubtle p-4">
  <h2 id="returning-owner-heading" className="font-semibold">{c[0]}: <bdi>{plan.title}</bdi></h2>
  <div className="flex flex-wrap gap-2">
   <button type="button" data-testid="returning-owner-plan" aria-expanded={details===scope} className="cf-utility min-h-[48px]" onClick={()=>{if(valid()){lease.current=null;set(details===scope?null:scope);}}}>{c[1]}</button>
   <button type="button" data-testid="returning-owner-question" className="cf-utility min-h-[48px]" onClick={()=>{if(valid())onQuestion();}}>{c[2]}</button>
   <button type="button" data-testid="returning-owner-records" className="cf-utility min-h-[48px]" onClick={()=>{if(valid()){lease.current=null;onRecords();}}}>{c[3]}</button>
  </div>{details===scope&&<div data-testid="returning-owner-summary"><p>{c[4]}</p><dl><dt>{c[5]}</dt><dd><bdi>{plan.title}</bdi></dd>{plan.unit&&<><dt>{c[6]}</dt><dd><bdi>{plan.unit}</bdi></dd></>}</dl></div>}
 </section>;
}
