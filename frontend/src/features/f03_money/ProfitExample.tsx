import {useLayoutEffect,useRef,useState} from "react";
import {apiClient} from "../../api/client";
import type {Language,TranslationBundle} from "../../i18n";
import {formatInr} from "../../i18n/humanize";
const copy={
 en:["See a worked example","Example only. These are not your figures. Nothing is sent or saved.","If 3 items sell at ₹20 each, sales total ₹60. At ₹8 each, the items cost ₹24. ₹36 remains before other costs. This is not actual money received or a confirmed profit.","Look at saved estimates","No saved estimates were returned.","Couldn't check the saved estimates."],
 te:["ఒక ఉదాహరణ లెక్క చూద్దాం","ఇది ఉదాహరణ మాత్రమే. మీ లెక్క కాదు. ఏదీ పంపం, సేవ్ చేయం.","మూడు వస్తువులు ఒక్కొక్కటి ₹20కి అమ్మితే మొత్తం ₹60 వస్తుంది. ఒక్కొక్క దానికి ₹8 ఖర్చైతే మొత్తం ఖర్చు ₹24. ఇతర ఖర్చులు తీసేయక ముందు ₹36 మిగులుతుంది. ఇది నిజంగా వచ్చిన డబ్బు లేదా ఖరారైన లాభం కాదు.","సేవ్ చేసిన లెక్కలు చూడండి","సేవ్ చేసిన లెక్క ఏదీ కనిపించలేదు.","సేవ్ చేసిన లెక్కలు చూడలేకపోయాం."],
 hi:["एक उदाहरण का हिसाब देखें","सिर्फ़ उदाहरण है, आपका हिसाब नहीं। कुछ भेजा या सेव नहीं होता।","तीन चीज़ें ₹20 प्रति चीज़ के हिसाब से बिकें तो कुल ₹60 मिलेंगे। हर चीज़ पर ₹8 खर्च हो तो कुल खर्च ₹24। दूसरे खर्च निकालने से पहले ₹36 बचेंगे। यह सच में मिला पैसा या पक्का मुनाफ़ा नहीं।","सेव किए हिसाब देखें","कोई सेव किया हिसाब नहीं मिला।","सेव किए हिसाब नहीं देख पाए।"],
 kn:["ಒಂದು ಉದಾಹರಣೆ ನೋಡಿ","ಇದು ಉದಾಹರಣೆ ಮಾತ್ರ. ಇವು ನಿಮ್ಮ ಅಂಕಿಗಳಲ್ಲ. ಏನನ್ನೂ ಕಳುಹಿಸುವುದಿಲ್ಲ, ಉಳಿಸುವುದಿಲ್ಲ.","ಮೂರು ವಸ್ತುಗಳನ್ನು ತಲಾ ₹20ಕ್ಕೆ ಮಾರಿದರೆ ₹60. ಒಂದಕ್ಕೆ ₹8 ವೆಚ್ಚವಾದರೆ ಒಟ್ಟು ₹24. ಇತರ ಖರ್ಚುಗಳ ಮೊದಲು ₹36 ಉಳಿಯುತ್ತದೆ. ಇದು ಕೈಗೆ ಬಂದ ಹಣವೂ ಅಲ್ಲ, ಲಾಭದ ಅಂದಾಜೂ ಅಲ್ಲ.","ಉಳಿಸಿದ ಅಂದಾಜುಗಳನ್ನು ನೋಡಿ","ಉಳಿಸಿದ ಅಂದಾಜುಗಳು ಸಿಗಲಿಲ್ಲ.","ಉಳಿಸಿದ ಅಂದಾಜುಗಳನ್ನು ನೋಡಲಾಗಲಿಲ್ಲ."],
 ta:["ஒரு எடுத்துக்காட்டைப் பாருங்கள்","இது ஓர் எடுத்துக்காட்டு மட்டுமே. இவை உங்கள் கணக்குகள் அல்ல. எதுவும் அனுப்பப்படாது, சேமிக்கப்படாது.","மூன்று பொருட்கள் தலா ₹20க்கு விற்றால் ₹60. ஒன்றிற்கு ₹8 செலவானால் மொத்தம் ₹24. மற்ற செலவுகளுக்கு முன் ₹36 மிஞ்சும். இது கையில் கிடைத்த பணமோ லாபக் கணிப்போ அல்ல.","சேமித்த மதிப்பீடுகளைப் பாருங்கள்","சேமித்த மதிப்பீடுகள் எதுவும் கிடைக்கவில்லை.","சேமித்த மதிப்பீடுகளைப் பார்க்க முடியவில்லை."],
 ml:["ഒരു ഉദാഹരണം കാണുക","ഇത് ഒരു ഉദാഹരണം മാത്രം. ഇവ നിങ്ങളുടെ കണക്കുകളല്ല. ഒന്നും അയയ്ക്കുകയോ സേവ് ചെയ്യുകയോ ഇല്ല.","മൂന്ന് സാധനങ്ങൾ ഒന്നിന് ₹20 നിരക്കിൽ വിറ്റാൽ ആകെ ₹60. ഒന്നിന് ₹8 ചെലവായാൽ ആകെ ₹24. മറ്റു ചെലവുകൾക്ക് മുമ്പ് ₹36 ബാക്കി. ഇത് കയ്യിൽ കിട്ടിയ പണമോ ലാഭത്തിന്റെ പ്രവചനമോ അല്ല.","സൂക്ഷിച്ച കണക്കുകൾ കാണുക","സൂക്ഷിച്ച കണക്കുകളൊന്നും കിട്ടിയില്ല.","സൂക്ഷിച്ച കണക്കുകൾ പരിശോധിക്കാൻ കഴിഞ്ഞില്ല."],
} as const;
type Row={id:string;name:string;amount:string|null};
export const partialCopy={en:"Some saved estimates could not be read in full.",te:"దాచిన కొన్ని అంచనాల వివరాలు పూర్తిగా కనిపించలేదు.",hi:"कुछ सहेजे हुए अनुमानों के पूरे आँकड़े नहीं मिले।",kn:"ಕೆಲವು ಉಳಿಸಿದ ಅಂದಾಜುಗಳ ಪೂರ್ಣ ವಿವರಗಳು ಸಿಗಲಿಲ್ಲ.",ta:"சேமித்த சில மதிப்பீடுகளின் முழு விவரம் கிடைக்கவில்லை.",ml:"സൂക്ഷിച്ച ചില കണക്കുകളുടെ മുഴുവൻ വിവരങ്ങളും ലഭിച്ചില്ല."} as const;
export function checkedRows(input:unknown):{rows:Row[];partial:boolean}{
 if(!Array.isArray(input))throw Error("unconfirmed history");
 const rows:Row[]=[],seen=new Set<string>(),dupes=new Set<string>();let partial=false;
 for(const row of input){if(!row||typeof row!=="object"||typeof row.id!=="string"||!row.id.trim()||typeof row.scenario_name!=="string"||!row.scenario_name.trim()){partial=true;continue;}
 if(seen.has(row.id)){dupes.add(row.id);partial=true;continue;}seen.add(row.id);
 const raw=row.outputs_json?.actual_profit_inr;const amount=(typeof raw==="number"||typeof raw==="string")&&/^-?\d{1,12}(?:\.\d{1,2})?$/.test(String(raw))?String(raw):null;
 if(amount===null)partial=true;rows.push({id:row.id,name:row.scenario_name,amount});}
 return {rows:rows.filter(row=>!dupes.has(row.id)),partial};
}
export function ProfitExample({language,t,token,isCurrent}:{language:Language;t:TranslationBundle;token:string;isCurrent:()=>boolean}){
 const actionClass=import.meta.env.VITE_RENDER_AUTH_TEST==="true"?"block min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-start font-semibold break-words":"cf-utility";
 const c=copy[language], [open,setOpen]=useState(false),[history,setHistory]=useState<ReturnType<typeof checkedRows>|null>(null),[phase,setPhase]=useState<"idle"|"pending"|"ready"|"error">("idle");
 const live=useRef(false),pending=useRef(false);
 useLayoutEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 async function list(){if(!isCurrent()||!live.current||pending.current)return;pending.current=true;setPhase("pending");try{
   const rows=checkedRows(await apiClient.listFinancialScenarios(token));if(live.current&&isCurrent()){setHistory(rows);setPhase("ready");}
 }catch{if(live.current&&isCurrent())setPhase("error");}finally{pending.current=false;}}
 return <section className="space-y-3" data-testid="f03-flow">{import.meta.env.VITE_RENDER_AUTH_TEST!=="true"&&<h1 className="text-lg font-bold">{t.cards.f03.title}</h1>}
 <button type="button" data-testid="f03-open-example" aria-expanded={open} className={actionClass} onClick={()=>{if(live.current&&isCurrent())setOpen(!open);}}>{c[0]}</button>
 {open&&<aside data-testid="f03-example" className="space-y-2 rounded-xl border p-3"><h2 className="font-bold">{c[1]}</h2><p>{c[2]}</p></aside>}
 <button type="button" className={actionClass} data-testid="f03-open-history" disabled={phase==="pending"} onClick={()=>void list()}>{c[3]}</button>
 {phase==="error"&&<p role="status">{c[5]}</p>}{phase==="ready"&&<section><h2>{t.flows.f03.savedScenariosHeading}</h2>{Boolean(history?.rows.length)&&<ul>{history!.rows.slice(0,3).map(row=><li key={row.id}>{row.name}{row.amount!==null&&<>: {formatInr(row.amount,{hideAmounts:false})}</>}</li>)}</ul>}{history?.partial?<p role="status">{partialCopy[language]}</p>:!history?.rows.length?<p>{c[4]}</p>:null}</section>}
 </section>;
}
