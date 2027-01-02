import {useLayoutEffect,useMemo,useRef,useState} from "react";
import type {Language} from "../../i18n";
import {reportedHours,reviewedState} from "./personal-context";
const copy={
 en:["Your details for a personal answer","Which state are you working in?","Hours you can work in a day","Use these details for this visit","Check the state and time first. Nothing was sent or saved.","You reported zero hours. This check needs time above zero; no personal request was sent.","These checked details stay for this conversation until you change them. Nothing is sent until you send a question. No business or local rule is assumed.","Edit details"],
 te:["మీ పరిస్థితికి సరిపడే జవాబు కోసం","మీరు ఏ రాష్ట్రంలో పని చేస్తారు?","రోజుకు మీరు పని చేయగల గంటలు","ఈసారి ఈ వివరాలు వాడండి","ముందు రాష్ట్రం, సమయం చూసుకోండి. ఏదీ పంపలేదు, సేవ్ చేయలేదు.","మీరు సున్నా గంటలు చెప్పారు. ఈ లెక్కకు సున్నా కంటే ఎక్కువ సమయం కావాలి. ఏదీ పంపలేదు.","మీరు వివరాలు మార్చే వరకు ఈ మాటలకు ఉపయోగిస్తాం. ప్రశ్న పంపే వరకు ఏదీ పంపం. వ్యాపారం లేదా స్థానిక నియమాలను ఊహించము.","వివరాలు మార్చండి"],
 hi:["आपके हिसाब से जवाब पाने के लिए","आप किस राज्य में काम करते हैं?","एक दिन में कितने घंटे काम कर सकते हैं?","इस बार ये जानकारी इस्तेमाल करें","पहले राज्य और समय जाँचें। अभी कुछ भेजा या सहेजा नहीं गया।","आपने शून्य घंटे बताए हैं। इस जाँच के लिए कुछ समय ज़रूरी है। कुछ भेजा नहीं गया।","इस बातचीत में यह जाँची जानकारी तब तक रहेगी जब तक आप इसे बदलें। सवाल भेजने से पहले कुछ नहीं भेजा जाता। कारोबार या स्थानीय नियम अपने आप तय नहीं होते।","जानकारी बदलें"],
 kn:["ನಿಮಗೆ ತಕ್ಕ ಉತ್ತರಕ್ಕಾಗಿ","ಈ ಪ್ರಶ್ನೆಗೆ ಸಂಬಂಧಿಸಿ ನೀವು ಯಾವ ರಾಜ್ಯದಲ್ಲಿ ಕೆಲಸ ಮಾಡುತ್ತೀರಿ?","ದಿನಕ್ಕೆ ನೀವು ಕೆಲಸ ಮಾಡಬಹುದಾದ ಗಂಟೆಗಳು","ಈ ಬಾರಿ ಈ ವಿವರ ಬಳಸಿ","ಮೊದಲು ರಾಜ್ಯ ಮತ್ತು ಸಮಯ ನೋಡಿ. ಏನನ್ನೂ ಕಳುಹಿಸಿಲ್ಲ ಅಥವಾ ಉಳಿಸಿಲ್ಲ.","ನೀವು ಶೂನ್ಯ ಗಂಟೆ ಹೇಳಿದ್ದೀರಿ. ಈ ಲೆಕ್ಕಕ್ಕೆ ಸ್ವಲ್ಪ ಸಮಯ ಬೇಕು. ಏನನ್ನೂ ಕಳುಹಿಸಿಲ್ಲ.","ಪ್ರಶ್ನೆ ಕಳುಹಿಸುವವರೆಗೆ ವಿವರಗಳು ಇಲ್ಲಿಯೇ ಇರುತ್ತವೆ. ವ್ಯವಹಾರ ಅಥವಾ ಸ್ಥಳೀಯ ನಿಯಮಗಳನ್ನು ಊಹಿಸುವುದಿಲ್ಲ.","ವಿವರ ಬದಲಿಸಿ"],
 ta:["உங்களுக்கு ஏற்ற பதிலுக்கு","இந்தக் கேள்விக்காக எந்த மாநிலத்தில் வேலை செய்கிறீர்கள்?","ஒரு நாளில் வேலை செய்யக்கூடிய மணி நேரம்","இந்த முறை இந்த விவரங்களைப் பயன்படுத்து","முதலில் மாநிலத்தையும் நேரத்தையும் சரிபாருங்கள். எதுவும் அனுப்பவோ சேமிக்கவோ இல்லை.","நீங்கள் பூஜ்ஜியம் மணி நேரம் சொன்னீர்கள். இந்தக் கணக்குக்குச் சிறிது நேரம் தேவை. எதுவும் அனுப்பவில்லை.","கேள்வியை அனுப்பும்வரை விவரங்கள் இங்கே இருக்கும். தொழிலையோ உள்ளூர் விதிகளையோ ஊகிக்க மாட்டோம்.","விவரங்களை மாற்று"],
 ml:["നിങ്ങൾക്ക് ചേരുന്ന മറുപടിക്ക്","ഈ ചോദ്യത്തിന് ഏത് സംസ്ഥാനത്താണ് നിങ്ങൾ പ്രവർത്തിക്കുന്നത്?","ദിവസം എത്ര മണിക്കൂർ ജോലി ചെയ്യാം?","ഇത്തവണ ഈ വിവരങ്ങൾ ഉപയോഗിക്കുക","ആദ്യം സംസ്ഥാനവും സമയവും പരിശോധിക്കുക. ഒന്നും അയയ്ക്കുകയോ സൂക്ഷിക്കുകയോ ചെയ്തിട്ടില്ല.","നിങ്ങൾ പൂജ്യം മണിക്കൂർ പറഞ്ഞു. ഈ കണക്കിന് കുറച്ച് സമയം വേണം. ഒന്നും അയച്ചിട്ടില്ല.","ചോദ്യം അയയ്ക്കുന്നതുവരെ വിവരങ്ങൾ ഇവിടെ മാത്രം. ബിസിനസോ പ്രാദേശിക നിയമങ്ങളോ ഊഹിക്കുന്നില്ല.","വിവരങ്ങൾ മാറ്റുക"]
} as const;
const areas={
 en:["Choose a state","Andhra Pradesh","Telangana","A different state or not sure","Approved spending limit (not cash on hand)"],
 te:["రాష్ట్రం ఎంచుకోండి","ఆంధ్రప్రదేశ్","తెలంగాణ","వేరే రాష్ట్రం లేదా తెలియదు","ఆమోదించిన ఖర్చు పరిమితి (చేతిలోని డబ్బు కాదు)"],
 hi:["राज्य चुनें","आंध्र प्रदेश","तेलंगाना","कोई और राज्य या पता नहीं","तय खर्च सीमा (हाथ में नकद नहीं)"],
 kn:["ರಾಜ್ಯ ಆರಿಸಿ","ಆಂಧ್ರ ಪ್ರದೇಶ","ತೆಲಂಗಾಣ","ಬೇರೆ ರಾಜ್ಯ ಅಥವಾ ಗೊತ್ತಿಲ್ಲ","ಒಪ್ಪಿದ ಖರ್ಚಿನ ಮಿತಿ (ಕೈಯಲ್ಲಿರುವ ನಗದು ಅಲ್ಲ)"],
 ta:["மாநிலத்தைத் தேர்ந்தெடுங்கள்","ஆந்திரப் பிரதேசம்","தெலங்கானா","வேறு மாநிலம் அல்லது தெரியாது","ஒப்புக்கொண்ட செலவு வரம்பு (கைவசம் உள்ள பணம் அல்ல)"],
 ml:["സംസ്ഥാനം തിരഞ്ഞെടുക്കുക","ആന്ധ്ര പ്രദേശ്","തെലങ്കാന","മറ്റൊരു സംസ്ഥാനം അല്ലെങ്കിൽ അറിയില്ല","അംഗീകരിച്ച ചെലവ് പരിധി (കൈവശമുള്ള പണമല്ല)"]
} as const;
const skip={en:"Not now",te:"ఇప్పుడు వద్దు",hi:"अभी नहीं",kn:"ಈಗ ಬೇಡ",ta:"இப்போது வேண்டாம்",ml:"ഇപ്പോൾ വേണ്ട"} as const;
const other={en:"This check currently supports Andhra Pradesh and Telangana. You can keep your question and leave this check without sending it.",te:"ప్రస్తుతం ఈ తనిఖీ ఆంధ్రప్రదేశ్, తెలంగాణకు మాత్రమే. మీ ప్రశ్నను పంపకుండా ఉంచి ఈ తనిఖీ నుంచి బయటకు వెళ్లవచ్చు.",hi:"यह जाँच अभी आंध्र प्रदेश और तेलंगाना के लिए है। अपना सवाल भेजे बिना इस जाँच से निकल सकते हैं।",kn:"ಈ ಪರಿಶೀಲನೆ ಈಗ ಆಂಧ್ರ ಪ್ರದೇಶ ಮತ್ತು ತೆಲಂಗಾಣಕ್ಕೆ ಮಾತ್ರ. ಪ್ರಶ್ನೆ ಕಳುಹಿಸದೆ ಹೊರಬರಬಹುದು.",ta:"இந்தச் சரிபார்ப்பு இப்போது ஆந்திரப் பிரதேசம், தெலங்கானாவுக்கு மட்டுமே. கேள்வியை அனுப்பாமல் வெளியேறலாம்.",ml:"ഈ പരിശോധന ഇപ്പോൾ ആന്ധ്ര പ്രദേശിനും തെലങ്കാനയ്ക്കും മാത്രം. ചോദ്യം അയയ്ക്കാതെ പുറത്തുപോകാം."} as const;
type Facts=Readonly<{state:string|null;hours:number}>;
type Draft={open:boolean;forSetup:boolean;place:string;time:string;accepted:Facts|null};
export function usePersonalContextReview({business,language,hidden,hours,busy,mode}:{business:object;language:Language;hidden:boolean;hours:number|null;busy:boolean;mode:boolean}){
 // Hydrated/model-updated default hours are not a founder correction. Keep a reviewed visit until its actual owner/venture/language/privacy scope changes.
 const scope=useMemo(()=>({}),[business,language,hidden,mode]);
 const blank=useMemo<Draft>(()=>({open:false,forSetup:false,time:reportedHours(hours)===null?"":String(hours),place:"",accepted:null}),[scope]);
 const [data,set]=useState<{scope:object;draft:Draft}|null>(null);
 const draft=data?.scope===scope?data.draft:blank,live=useRef<Draft|null>(null),allowed=useRef(false),revealed=useRef(false);
 useLayoutEffect(()=>{revealed.current=!hidden;allowed.current=!hidden&&!busy;});
 useLayoutEffect(()=>{live.current=draft;return()=>{if(live.current===draft)live.current=null;};},[draft]);
 useLayoutEffect(()=>{set(v=>v?.scope===scope?v:null);},[scope]);
 const valid=()=>live.current===draft&&allowed.current;
 function change(val:Draft){if(!valid())return;live.current=val;set({scope,draft:val});}
 const options=areas[language]??areas.en;
 const words=copy[language]??copy.en,ask=(forSetup=false)=>{if(!draft.open||draft.forSetup!==forSetup)change({...draft,forSetup,open:true,accepted:null});};
 const hs=reportedHours(draft.time),st=reviewedState(draft.place),facts=draft.accepted;
 const view=!hidden&&<section className="space-y-2 rounded-xl border border-borderSubtle p-3" data-testid="personal-context">
   <button type="button" className="cf-utility min-h-[48px]" disabled={busy} data-testid="personal-context-open" aria-expanded={draft.open} onClick={()=>{if(!draft.open)change({...draft,open:true,forSetup:false,accepted:null});}}>{facts?words[7]:words[0]}</button>
   {draft.open&&<><p className="text-sm">{words[6]}</p>{!draft.forSetup&&<label className="block">{words[1]}<select data-testid="personal-context-state" className="block min-h-[48px] w-full" disabled={busy} value={draft.place} onChange={e=>change({...draft,place:e.currentTarget.value,accepted:null})}><option value="">{options[0]}</option><option value="Andhra Pradesh">{options[1]}</option><option value="Telangana">{options[2]}</option><option value="other">{options[3]}</option></select></label>}
     <label className="block">{words[2]}<input data-testid="personal-context-hours" className="block min-h-[48px] w-full" inputMode="decimal" autoComplete="off" maxLength={6} disabled={busy} value={draft.time} onChange={e=>change({...draft,time:e.currentTarget.value,accepted:null})}/></label>
     {draft.place==="other"&&!draft.forSetup&&<p role="status">{other[language]}</p>}
     {hs===0&&<p role="status" data-testid="personal-context-zero">{words[5]}</p>}
     <button type="button" className="cf-utility min-h-[48px]" data-testid="personal-context-confirm" disabled={busy||hs===null||hs<=0||!draft.forSetup&&!st}
       onClick={()=>{if(hs!==null&&hs>0&&(draft.forSetup||st))change({...draft,open:false,accepted:{hours:hs,state:draft.forSetup?null:st}});}}>{words[3]}</button> <button type="button" className="cf-utility min-h-[48px]" data-testid="personal-context-skip" disabled={busy} onClick={()=>change({...blank,time:""})}>{skip[language]}</button></>}
   {!draft.open&&facts&&<p data-testid="personal-context-confirmed">{facts.state&&<>{words[1]} <bdi>{facts.state==="Andhra Pradesh"?options[1]:options[2]}</bdi> · </>}{words[2]} <bdi>{facts.hours}</bdi></p>}
 </section>;
 return {view,isCurrent:()=>revealed.current&&live.current===draft,read:()=>revealed.current&&live.current===draft?facts:null,shown:facts,ask,notice:words[4],cap:options[4]};
}
