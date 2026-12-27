import type {WhatIfPreviewResponse,WhatIfRequest} from "../../api/client";
import type {Language} from "../../i18n";
import {formatInr} from "../../i18n/humanize";
const words={
 en:["Potential recovery from cancelled work: {x}. The current service estimate does not include this recovery in projected cost, profit or cash. It is not money available.","Monthly loan payment entered: {x}. This is a separate monthly check, not a payment made or a deduction from today’s projected cash.","Estimated loss from this cancellation: {x}.","Cancellation loss was not confirmed.","This estimate flags repayment pressure.","This estimate did not flag repayment pressure. That is not a loan approval or a promise you can afford it.","Repayment pressure was not confirmed."],
 te:["రద్దయిన పనికి తిరిగి పొందవచ్చని మీరు తెలిపిన విలువ {x}. ప్రస్తుతం సేవల అంచనాలో ఈ విలువను ఖర్చు, లాభం, నగదు లెక్కల్లో కలపలేదు. ఇది చేతిలో ఉన్న డబ్బు కాదు.","మీరు తెలిపిన నెలవారీ రుణ చెల్లింపు {x}. ఇది విడిగా నెలవారీ పరిశీలన; చెల్లించిన డబ్బు కాదు, నేటి అంచనా నగదు నుంచి తీసివేయలేదు.","ఈ రద్దు వల్ల వచ్చే అంచనా నష్టం: {x}.","రద్దు వల్ల నష్టం ఎంతనేది నిర్ధారణ కాలేదు.","ఈ అంచనా ప్రకారం రుణ చెల్లింపులో ఇబ్బంది ఉండవచ్చు.","ఈ అంచనాలో చెల్లింపు ఇబ్బంది కనిపించలేదు. రుణం మంజూరైందని లేదా తప్పకుండా కట్టగలరని కాదు.","రుణ చెల్లింపు ఇబ్బంది ఉందో లేదో నిర్ధారణ కాలేదు."],
 hi:["रद्द हुए काम से {x} वापस मिलने का अनुमान आपने दिया है। मौजूदा सेवा के हिसाब में इसे खर्च, मुनाफे या अनुमानित नकदी में शामिल नहीं किया गया है। इसे उपलब्ध पैसा न मानें।","आपकी दर्ज मासिक ऋण किस्त {x} है। यह अलग मासिक जाँच है; कोई भुगतान नहीं हुआ है और इसे आज की अनुमानित नकदी से नहीं घटाया गया है।","रद्द होने से अनुमानित नुकसान: {x}।","रद्द होने से नुकसान की पुष्टि नहीं हुई।","इस अनुमान के अनुसार किस्त चुकाने में दबाव हो सकता है।","इस अनुमान में किस्त का दबाव नहीं दिखा। यह ऋण मंज़ूरी या चुका पाने का वादा नहीं है।","किस्त चुकाने के दबाव की पुष्टि नहीं हुई।"],
 kn:["ರದ್ದಾದ ಕೆಲಸದಿಂದ ಮರಳಿ ಸಿಗಬಹುದೆಂದು ನೀವು ನಮೂದಿಸಿದ ಮೊತ್ತ {x}. ಸೇವೆಯ ಅಂದಾಜು ವೆಚ್ಚ, ಲಾಭ ಮತ್ತು ನಗದಿನಲ್ಲಿ ಇದನ್ನು ಸೇರಿಸಿಲ್ಲ. ಇದು ಕೈಯಲ್ಲಿರುವ ಹಣವಲ್ಲ.","ನೀವು ನಮೂದಿಸಿದ ಮಾಸಿಕ ಸಾಲದ ಕಂತು {x}. ಇದು ಪ್ರತ್ಯೇಕ ಮಾಸಿಕ ಲೆಕ್ಕ. ಕಂತು ಪಾವತಿಯಾಗಿಲ್ಲ; ಇಂದಿನ ಅಂದಾಜು ನಗದಿನಿಂದ ಕಡಿತವಾಗಿಲ್ಲ.","ರದ್ದಾದ ಕೆಲಸದ ಅಂದಾಜು ನಷ್ಟ: {x}.","ರದ್ದಾದ ಕೆಲಸದ ನಷ್ಟ ಖಚಿತವಾಗಿಲ್ಲ.","ಈ ಲೆಕ್ಕದ ಪ್ರಕಾರ ಕಂತು ಕಟ್ಟಲು ಒತ್ತಡ ಇರಬಹುದು.","ಈ ಲೆಕ್ಕದಲ್ಲಿ ಕಂತಿನ ಒತ್ತಡ ಕಾಣಿಸಲಿಲ್ಲ. ಇದು ಸಾಲ ಮಂಜೂರಾತಿ ಅಥವಾ ಕಟ್ಟಬಲ್ಲಿರಿ ಎಂಬ ಭರವಸೆಯಲ್ಲ.","ಕಂತಿನ ಒತ್ತಡ ಖಚಿತವಾಗಿಲ್ಲ."],
 ta:["ரத்தான வேலையிலிருந்து திரும்பக் கிடைக்கலாம் எனக் கூறிய தொகை {x}. இப்போதைய சேவைக் கணக்கில் இதைச் செலவு, லாபம் அல்லது பண இருப்பில் சேர்க்கவில்லை. இது கையில் உள்ள பணம் அல்ல.","நீங்கள் குறிப்பிட்ட மாதக் கடன் தவணை {x}. இது தனி மாதக் கணக்கு. தவணை செலுத்தப்படவில்லை; இன்றைய பண மதிப்பீட்டிலிருந்து கழிக்கவில்லை.","ரத்தானதால் ஏற்படும் மதிப்பிடப்பட்ட இழப்பு: {x}.","ரத்தானதால் ஏற்பட்ட இழப்பு உறுதியாகவில்லை.","தவணை செலுத்துவதில் சிரமம் இருக்கலாம் என இந்தக் கணக்கு காட்டுகிறது.","இந்தக் கணக்கில் தவணைச் சிரமம் தெரியவில்லை. இது கடன் ஒப்புதலோ செலுத்த முடியும் என்ற உறுதியோ அல்ல.","தவணைச் சிரமம் உறுதியாகவில்லை."],
 ml:["റദ്ദായ ജോലിയിൽ നിന്ന് തിരികെ കിട്ടാമെന്ന് നിങ്ങൾ പറഞ്ഞ തുക {x}. സേവനത്തിന്റെ ഈ ചെലവ്, ലാഭം, പണത്തിന്റെ കണക്കിൽ ഇത് ഉൾപ്പെടുത്തിയിട്ടില്ല. ഇത് കൈയിലുള്ള പണമല്ല.","നിങ്ങൾ നൽകിയ മാസവായ്പാ തവണ {x}. ഇത് വേറൊരു മാസക്കണക്കാണ്. പണം അടച്ചിട്ടില്ല; ഇന്നത്തെ പണക്കണക്കിൽ നിന്ന് കുറച്ചിട്ടുമില്ല.","റദ്ദായതുകൊണ്ടുള്ള നഷ്ടത്തിന്റെ ഏകദേശ തുക: {x}.","റദ്ദായതിലെ നഷ്ടം ഉറപ്പിച്ചിട്ടില്ല.","ഈ കണക്കിൽ തവണ അടയ്ക്കാൻ ബുദ്ധിമുട്ട് കാണുന്നു.","ഈ കണക്കിൽ തവണയുടെ ബുദ്ധിമുട്ട് കാണിച്ചില്ല. അത് വായ്പാ അനുമതിയോ തിരിച്ചടയ്ക്കാൻ കഴിയും എന്ന ഉറപ്പോ അല്ല.","തിരിച്ചടവ് ബുദ്ധിമുട്ട് ഉറപ്പിച്ചിട്ടില്ല."]
} as const;
function money(raw:unknown):number|null{
  if(typeof raw!=="string"&&typeof raw!=="number")return null;
  if(!/^(?:0|[1-9][0-9]{0,12})(?:\.[0-9]{1,2})?$/.test(String(raw)))return null;
  const n=Number(raw);return Number.isFinite(n)&&Number.isSafeInteger(Math.round(n*100))?n:null;
}
export function ScenarioEffectNotice({language,body,result,archetype}:{language:Language;body:WhatIfRequest;result:WhatIfPreviewResponse;archetype:string}){
 const copy=words[language],lines:string[]=[];
 const sentence=(i:0|1|2,n:number)=>copy[i].replace("{x}",formatInr(n,{showDecimals:!Number.isInteger(n)}));
 const recovery=money(body.recoverable_ingredient_value_inr),emi=money(body.proposed_monthly_emi_inr);
 const cancelled=typeof body.cancelled_orders==="number"&&Number.isInteger(body.cancelled_orders)&&body.cancelled_orders>0;
 if(cancelled&&body.ingredients_already_purchased===true){
   if(archetype==="service_time"&&recovery!==null&&recovery>0)lines.push(sentence(0,recovery));
   const loss=money(result.committed_cancellation_loss_inr);lines.push(loss===null?copy[3]:sentence(2,loss));
 }
 if(emi!==null&&emi>0){lines.push(sentence(1,emi));lines.push(result.high_debt_risk===true?copy[4]:result.high_debt_risk===false?copy[5]:copy[6]);}
 return lines.length?<aside className="space-y-2 rounded-xl border border-borderStrong bg-surfaceRaised p-3 text-sm text-ink" data-testid="f03-scenario-effects">{lines.map((line,i)=><p key={i}>{line}</p>)}</aside>:null;
}
