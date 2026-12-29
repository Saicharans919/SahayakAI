import {getTranslations} from "../../i18n";
import { RegionalPublicLinks } from "./RegionalPublicLinks";
import {localDeskDisplayDay,nextIndianDay} from "../../api/deskDisplayReceipt";
import {noteDeskChange,observeDeskChanges} from "./deskDisplayChanges";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiClient, type DeskCatalogueOptions, type ReviewedDeskRequest, type ReviewedDeskResponse } from "../../api/client";

type Lang = "en" | "te" | "hi";
import type {DemoEvidenceHold} from "../../demo/policy";
const fictional=import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true";
const demoCopy={
 en:{scope:"Fictional source-check practice only. All places, desk names and evidence here are invented. No current government rule, eligibility, real office or contact is verified. Use the paper question for your actual business.",matrix:"North + pack retail: one matching example; South + pack retail: conflicting sources; North + repair: withdrawn replacement; South + repair: no work-role source. Try the date and scope before checking.",open:"Practice checking a desk source",names:"Load fictional example names",load:"Load examples for this date",local:"These invented choices stay in this visit. Place and activity are separate; no real coverage is inferred.",consent:"Only this fictional date, work area, activity, profile and source revision are checked locally. Nothing is sent or saved.",confirm:"Check fictional evidence",date_unreviewed:"No current reviewed example is valid on this selected date or display day.",contradictory:"Two compatible-scope example sources disagree. Neither is accepted as governing.",retired:"A later example withdrew its replacement. The retired predecessor is not revived.",missing:"No source is admitted for this exact work role and activity."},
 te:{scope:"ఇది ఊహాత్మక ఆధారాల అభ్యాసం మాత్రమే. ఇక్కడి చోటులు, కేంద్రాలు, ఆధారాలు కల్పితం. నిజమైన ప్రభుత్వ నిబంధన, అర్హత, కార్యాలయం లేదా సంప్రదింపు నిర్ధారణ కాలేదు. మీ వ్యాపారానికి కాగితంపై ఉన్న ప్రశ్న వాడండి.",matrix:"ఉత్తర ప్రాంతం, ప్యాక్ అమ్మకం: ఒక సరిపోలే ఉదాహరణ. దక్షిణం, ప్యాక్ అమ్మకం: విరుద్ధ ఆధారాలు. ఉత్తరం, మరమ్మత్తు: ఉపసంహరించిన ఆధారం. దక్షిణం, మరమ్మత్తు: పని చోటుకు ఆధారం లేదు. తేదీ, పని వివరాలు మార్చి చూడండి.",open:"ఆధారం తనిఖీ అభ్యాసం",names:"ఊహాత్మక ఉదాహరణ పేర్లు చూడండి",load:"ఈ తేదీకి ఉదాహరణలు చూడండి",local:"ఈ కల్పిత ఎంపికలు ఈసారి మాత్రమే ఉంటాయి. చోటు, పని వేర్వేరు. నిజమైన సేవ ఉందని కాదు.",consent:"ఈ ఊహాత్మక తేదీ, పని చోటు, పని, ప్రొఫైల్, ఆధారం వెర్షన్ మాత్రమే ఇక్కడ చూస్తాం. ఏదీ పంపం లేదా దాచం.",confirm:"ఊహాత్మక ఆధారం చూడండి",date_unreviewed:"ఈ తేదీకి లేదా చూపే రోజుకు సరైన ఉదాహరణ ఆధారం లేదు.",contradictory:"అదే పని వివరాలకు రెండు ఉదాహరణ ఆధారాలు విరుద్ధంగా ఉన్నాయి. రెండింటినీ నిర్ణయానికి తీసుకోం.",retired:"తర్వాతి ఉదాహరణ ఆధారాన్ని వెనక్కి తీసుకున్నారు. పాత ఆధారం మళ్లీ వర్తించదు.",missing:"ఈ పని చోటు, పనికి ఆధారం లేదు."},
 hi:{scope:"केवल काल्पनिक स्रोत-जांच अभ्यास। यहां जगह, केंद्र और स्रोत सब काल्पनिक हैं। असल सरकारी नियम, पात्रता, कार्यालय या संपर्क की पुष्टि नहीं हुई। अपने असल कारोबार के लिए कागज वाला सवाल रखें।",matrix:"उत्तर और पैक बिक्री: एक मिलता उदाहरण। दक्षिण और पैक बिक्री: विरोधी स्रोत। उत्तर और मरम्मत: वापस लिया स्रोत। दक्षिण और मरम्मत: काम के स्थान का स्रोत नहीं। तारीख और काम बदलकर देखें।",open:"स्रोत जांचने का अभ्यास",names:"काल्पनिक उदाहरण के नाम खोलें",load:"इस तारीख के उदाहरण खोलें",local:"ये काल्पनिक चुनाव इसी बार तक रहते हैं। जगह और काम अलग हैं। असल सेवा मिलने की पुष्टि नहीं है।",consent:"केवल काल्पनिक तारीख, काम की जगह, गतिविधि, प्रोफाइल और स्रोत संस्करण यहीं जांचे जाते हैं। कुछ भेजा या सहेजा नहीं जाता।",confirm:"काल्पनिक स्रोत जांचें",date_unreviewed:"इस चुनी तारीख या दिखाने के दिन कोई मान्य जांचा उदाहरण नहीं है।",contradictory:"समान दायरे के दो उदाहरण स्रोत असहमत हैं। किसी को लागू नहीं मानते।",retired:"बाद के उदाहरण स्रोत को वापस लिया गया। पुराना हटाया स्रोत फिर नहीं माना जाता।",missing:"इसी काम की जगह और गतिविधि के लिए कोई स्रोत शामिल नहीं है।"}
} as const;
const demoHold=(x:unknown):x is DemoEvidenceHold=>x==="date_unreviewed"||x==="contradictory"||x==="retired"||x==="missing";
const copy = {
  en: {
    open:"Which desk handles my work?", paper:"Write this question on paper. Nothing is sent.",
    q:"Which public desk, if any, handles this activity in my work area on the selected date?",
    review:"Review my choices", confirm:"Check the reviewed desk evidence", edit:"Change these details", back:"Use paper instead",
    reading:"Checking the reviewed source…",
    plan:"Review your business profile in Plan first. Nothing was changed.", unavailable:"I can’t match this response to your details. Use the paper question instead.",
    empty:"No reviewed desk is established for these details.", demo:"Practice example only: this example desk matches the work and date you chose. It does not confirm which desk to visit today or give you permission to act.",
    source:"Source record", checked:"Source checked on",
  },
  te: {
    open:"ఈ పని గురించి ఏ ప్రభుత్వ కార్యాలయంలో అడగాలి?", paper:"ఈ ప్రశ్న రాసుకోండి. ఎవరికీ పంపం.",
    q:"నేను ఎంచుకున్న తేదీన నా పని ప్రాంతంలో ఈ విషయం చూసే ప్రభుత్వ కౌంటర్ ఏదైనా ఉందా?",
    review:"ఎంచుకున్న వివరాలు చూడండి", confirm:"చూసిన వివరాలతో ప్రభుత్వ సమాచారం చూడండి", edit:"వివరాలు మార్చండి", back:"ప్రశ్న మాత్రమే రాసుకుందాం",
    reading:"ఇప్పటికే పరిశీలించిన సమాచారం చూస్తున్నాం.",
    plan:"ముందు మీ వ్యాపార ప్లాన్ వివరాలు చూడండి. ఏదీ మార్చలేదు.", unavailable:"ఈ సమాచారం మీ వివరాలకు సరిపోతుందో చెప్పలేం. ప్రశ్న రాసుకోండి.",
    empty:"ఈ వివరాలకు సరిపడే కార్యాలయం నిర్ధారించబడలేదు.", demo:"ఇది ఉదాహరణ మాత్రమే. మీ పని, తేదీకి ఈ ఉదాహరణ సరిపోతోంది. నిజంగా ఏ కార్యాలయానికి వెళ్లాలో లేదా అనుమతి ఉందో నిర్ధారించదు.",
    source:"సమాచారం ఎక్కడి నుంచి", checked:"సమాచారం చూసిన తేదీ",
  },
  hi: {
    open:"मेरे काम के लिए किस सरकारी दफ़्तर में पूछना चाहिए?", paper:"यह सवाल लिख लें। कुछ भेजा नहीं जाएगा।",
    q:"चुनी हुई तारीख पर मेरे काम के इलाके में यह काम कौन सा सरकारी काउंटर देखता है, अगर कोई है?",
    review:"चुनी हुई जानकारी देखें", confirm:"जाँची हुई जानकारी से सरकारी स्रोत देखें", edit:"जानकारी बदलें", back:"सिर्फ़ सवाल लिखें",
    reading:"पहले जाँचे गए स्रोत देख रहे हैं।",
    plan:"पहले अपने कारोबार के प्लान की जानकारी देखें। कुछ नहीं बदला।", unavailable:"इस जवाब को आपकी जानकारी से मिला नहीं पाए। सवाल लिख लें।",
    empty:"इन जानकारियों के लिए कोई सरकारी दफ़्तर पक्का नहीं हुआ।", demo:"यह सिर्फ़ उदाहरण है। इसमें आपका चुना काम और तारीख़ मिलते हैं। इससे सच में कौन से दफ़्तर जाना है या इजाज़त है, तय नहीं होता।",
    source:"जानकारी का स्रोत", checked:"स्रोत जाँचा गया",
  },
} as const;

// Keep the server's exact paper_question contract above for response validation.
// Only the user-facing wording is simplified; this never changes source admission.
const readablePaperQuestion={en:"On this date, which government office, if any, should I ask about this work in my area?",te:"ఈ తేదీన, నా ప్రాంతంలో ఈ పని గురించి ఏ ప్రభుత్వ కార్యాలయంలో అడగాలి? అలాంటి కార్యాలయం ఉందా?",hi:"इस तारीख़ को मेरे इलाके में इस काम के लिए किस सरकारी दफ़्तर में पूछना चाहिए, अगर कोई है?"} as const;
type Fields = { st:string; area:string; act:string; day:string };
type Basis = ReviewedDeskRequest["expected_profile"];
type Result = {kind:"empty";fictionalReason?:DemoEvidenceHold} | {kind:"demo"; label:string; doc:string; revision:string; checked:string;stamp:string};
const uuid = (s:unknown) => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(s);
function day(s:unknown):s is string {
  if(typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(s) || s.startsWith("0000")) return false;
  const date = new Date(s+"T00:00:00Z"); return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10) === s;
}
function currentReply(v:ReviewedDeskResponse, f:Fields, ref:Basis, lang:Lang,displayDay:string):Result | null {
  if (!v || v.field !== "responsible_desk" || v.scope_origin !== "founder_declared_not_verified" ||
      v.scope_confirmed_by_founder !== true || v.action_authorized !== false || v.as_of !== f.day ||
      v.profile_basis?.profile_id !== ref.profile_id || v.profile_basis?.version !== ref.version ||
      v.work_area?.state_key !== f.st || v.work_area?.civil_area_key !== f.area ||
      v.activity_key !== f.act || v.paper_question !== copy[lang].q || !Array.isArray(v.sources) ||
      typeof v.snapshot_revision !== "string" || !(/^[A-Za-z0-9][A-Za-z0-9.:/_-]{0,100}$/u.test(v.snapshot_revision))) return null;
  if (v.state === "needs_check") return v.desk_label === null && v.sources.length === 0 ? {kind:"empty"} : null;
  if(v.state !== "evidence_compatible" || v.snapshot_revision === "empty-desk-register-v1" ||
      typeof v.desk_label !== "string" || v.desk_label.length > 100 ||
      !/^[\p{L}\p{M}][\p{L}\p{M}\p{Nd} -]*$/u.test(v.desk_label) || (v.desk_label.match(/\p{Nd}/gu)?.length ?? 0) > 3 || !v.sources.length) return null;
  for(const s of v.sources){
    if(!s || !day(s.effective) || !day(s.checked) || !day(s.review_by) || !day(s.retrieved) || !day(s.published) ||
        s.effective > f.day || s.published > s.retrieved || s.retrieved > s.checked || s.checked > f.day || s.checked > displayDay || s.review_by < f.day || s.review_by < displayDay ||
        (s.expires !== null && (!day(s.expires) || s.expires < f.day)) ||
        ![s.claim_revision,s.original_document].every(k => typeof k==="string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,70}$/u.test(k)) ||
        ![s.authority,s.original_url,s.locator,s.language,s.permitted_reuse].every(k => typeof k==="string" && k.trim().length>0)) return null;
  }
  const s=v.sources[0]; return {kind:"demo",label:v.desk_label,doc:s.original_document,revision:s.claim_revision,checked:s.checked,stamp:JSON.stringify([v.snapshot_revision,v.desk_label,...v.sources.map(x=>[x.claim_revision,x.original_document,x.authority,x.original_url,x.locator,x.published,x.effective,x.expires,x.retrieved,x.checked,x.review_by,x.language,x.permitted_reuse])])};
}

const optionCopy = {
 en:{start:"Find reviewed public names",load:"Load names for this date",date:"Date to check",choose:"Choose an option",area:"Area where you do the work",act:"What work do you do?",missing:"There are no usable reviewed names for this date and language. You can use the paper question.",local:"Loading names sends only the date and language. An area and an activity are separate choices, not proof that a service is offered there.",valid:"Choose a date, a work area and an activity before reviewing.",reload:"These names may have changed. Load them again or use the paper question."},
 te:{start:"పరిశీలించిన పేర్లు చూద్దాం",load:"ఈ తేదీకి పేర్లు చూడండి",date:"ఏ తేదీకి చూడాలి?",choose:"ఒకటి ఎంచుకోండి",area:"మీరు పని చేసే ప్రాంతం",act:"మీరు చేసే పని",missing:"ఈ తేదీకి, ఈ భాషలో ఉపయోగించగలిగే పేర్లు అందుబాటులో లేవు. కాగితంపై ప్రశ్న రాసుకోండి.",local:"పేర్లు చూడటానికి తేదీ, భాష మాత్రమే పంపుతాం. ప్రాంతం, పని వేర్వేరు ఎంపికలు. ఆ చోట సేవ ఉందని దీని అర్థం కాదు.",valid:"తేదీ, పని ప్రాంతం, పని ఎంచుకుని చూసుకోండి.",reload:"పేర్లు మారి ఉండవచ్చు. మళ్లీ చూడండి లేదా కాగితంపై ప్రశ్న రాసుకోండి."},
 hi:{start:"जाँचे गए सार्वजनिक नाम देखें",load:"इस तारीख के नाम देखें",date:"किस तारीख के लिए देखें?",choose:"एक विकल्प चुनें",area:"आप कहाँ काम करते हैं?",act:"आप क्या काम करते हैं?",missing:"इस तारीख और भाषा के लिए जाँचे हुए नाम उपलब्ध नहीं हैं। कागज़ वाला सवाल इस्तेमाल करें।",local:"नाम देखने के लिए सिर्फ़ तारीख और भाषा भेजेंगे। इलाका और काम दो अलग विकल्प हैं। इससे वहाँ किसी सेवा के मिलने का पता नहीं चलता।",valid:"पहले तारीख, काम का इलाका और काम चुनें।",reload:"नाम बदल गए हो सकते हैं। उन्हें फिर से देखें या कागज़ वाला सवाल इस्तेमाल करें।"}
} as const;

type Catalogue = DeskCatalogueOptions;
type Area = Catalogue["areas"][number];
type Activity = Catalogue["activities"][number];
type Current = {displayDay:string;release:string;areas:Area[];activities:Activity[]};
type Phase = "closed"|"paper"|"date"|"loading"|"select"|"review"|"waiting"|"plan"|"unavailable"|"result"|"noNames"|"recheck";
type Form = {visit:object;phase:Phase;day:string;choice?:Current;areaIndex:string;actIndex:string;issue?:boolean;requestDay?:string;result?:Result};
const recheckCopy={en:["These desk details are no longer confirmed for display. Nothing was sent. Recheck or use the paper question.","Review the date and check again","Last checked for display on"],
 te:["ఈ కార్యాలయ వివరాలు ఇప్పుడు సరైనవో లేదో మళ్లీ చూడాలి. ఏదీ పంపలేదు. మళ్లీ చూడండి లేదా ప్రశ్నను కాగితంపై రాసుకోండి.","తేదీ చూసి మళ్లీ తనిఖీ చేయండి","చూపించడానికి తనిఖీ చేసిన తేదీ"],
 hi:["इन दफ़्तर के विवरण की फिर से जाँच ज़रूरी है। कुछ नहीं भेजा गया। फिर जाँचें या सवाल कागज़ पर लिखें।","तारीख देखकर फिर जाँचें","दिखाने के लिए जाँच की तारीख"]} as const;
const classes = "min-h-[48px] rounded-xl border border-borderStrong px-3 py-2";
const keyOK=(v:unknown)=>typeof v==="string"&&v.length<=64&&/^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/u.test(v);
const labelOK=(v:unknown,l:Lang)=>typeof v==="string"&&v.length<=96&&v===v.trim()&&
  /^[\p{L}\p{M}\p{Nd} ()-]+$/u.test(v)&&(v.match(/\p{Nd}/gu)?.length??0)<=3&&
  (l==="en"?/\p{Script=Latin}/u:l==="te"?/\p{Script=Telugu}/u:/\p{Script=Devanagari}/u).test(v)&&
  !/call me|my (phone|home|address|name)|contact me|phone number|whatsapp|నా ఫోన్|నన్ను సంప్రదించ|నా చిరునామా|నా పేరు|मेरा (फोन|फ़ोन|पता|नाम)|मुझसे संपर्क/iu.test(v);
const fold=(s:string)=>s.normalize("NFKC").toLowerCase();
function readOptions(r:Catalogue,date:string,l:Lang):Current|null {
 if(!r||r.as_of!==date||r.language!==l||r.status!=="ready"||typeof r.release_revision!=="string"||
    !/^[a-z][a-z0-9_-]{0,63}:[a-f0-9]{64}$/u.test(r.release_revision)||!Array.isArray(r.areas)||!Array.isArray(r.activities)||
    !r.areas.length||!r.activities.length||r.areas.length>1024||r.activities.length>1024)return null;
 const areaIds=new Set<string>(),areaLabels=new Set<string>(),stateIds=new Map<string,string>(),stateLabels=new Map<string,string>(),
   activityIds=new Set<string>(),activityLabels=new Set<string>();
 for(const a of r.areas){
  if(!a||!keyOK(a.state_key)||!keyOK(a.civil_area_key)||!labelOK(a.state_label,l)||!labelOK(a.civil_area_label,l))return null;
  const id=a.state_key+":"+a.civil_area_key, state=fold(a.state_label), label=a.state_key+":"+fold(a.civil_area_label);
  if(areaIds.has(id)||areaLabels.has(label)||(stateIds.has(a.state_key)&&stateIds.get(a.state_key)!==a.state_label)||
    (stateLabels.has(state)&&stateLabels.get(state)!==a.state_key))return null;
  areaIds.add(id);areaLabels.add(label);stateIds.set(a.state_key,a.state_label);stateLabels.set(state,a.state_key);
 }
 for(const a of r.activities){
  if(!a||!keyOK(a.key)||!labelOK(a.label,l)||activityIds.has(a.key)||activityLabels.has(fold(a.label)))return null;
  activityIds.add(a.key);activityLabels.add(fold(a.label));
 }
 return {displayDay:localDeskDisplayDay(),release:r.release_revision,areas:r.areas,activities:r.activities};
}
function at<T>(rows:T[]|undefined,idx:string){return /^(0|[1-9]\d*)$/u.test(idx)?rows?.[Number(idx)]:undefined;}
const sameArea=(x:Area|undefined,y:Area)=>!!x&&x.state_key===y.state_key&&x.civil_area_key===y.civil_area_key&&x.state_label===y.state_label&&x.civil_area_label===y.civil_area_label;
export function WorkAreaDeskPreview({language,token,visit,currentVisit}:{language:Lang;token:string;visit:object;currentVisit:()=>boolean}) {
 const dcopy=demoCopy[language];const c=fictional?{...copy[language],open:dcopy.open,confirm:dcopy.confirm}:copy[language],o=fictional?{...optionCopy[language],start:dcopy.names,load:dcopy.load,local:dcopy.local}:optionCopy[language];
 const blank=useMemo<Form>(()=>({visit:{},phase:"closed",day:"",areaIndex:"",actIndex:""}),[token,language,visit]);
 const [issued,setIssued]=useState<Form|null>(null);
 const v=issued?.visit===blank.visit?issued:blank, live=useRef<Form|null>(null);
 useLayoutEffect(()=>{live.current=blank;return()=>{live.current=null;};},[blank]);
 const current=(x:Form)=>currentVisit()&&live.current===x;
 function move(x:Form,n:Form){if(!current(x))return false;live.current=n;setIssued(n);return true;}
 function clear(phase:"closed"|"paper"|"date"){move(v,{...blank,phase,day:phase==="date"?v.day:""});}
 function resetDay(day:string){move(v,{...blank,day,phase:"date"});}
 const area=at(v.choice?.areas,v.areaIndex),activity=at(v.choice?.activities,v.actIndex);
 const scopeKey=(a:Area,b:Activity)=>JSON.stringify([a.state_key,a.civil_area_key,b.key]);
 const observed=(x:Form)=>["loading","select","review","waiting","result"].includes(x.phase);
 const retireIfCurrent=(x:Form)=>{if(observed(x))move(x,{...blank,day:x.day,phase:"recheck"});};
 useLayoutEffect(()=>{
   const retire=()=>{const x=live.current;if(x)retireIfCurrent(x)};
   const wake=(e:Event)=>{if(e.type!=="focus"||!(e.target instanceof Element))retire();};
   const duration=(v.choice?.displayDay??v.requestDay);
   if(observed(v)&&duration&&duration!==localDeskDisplayDay())retire();
   const epoch=observed(v)&&duration?nextIndianDay(duration):null;
   const timer=epoch!==null?window.setTimeout(retire,Math.max(1,epoch-Date.now()+1)):null;
   const events=["focus","online","offline","pagehide","pageshow"] as const;
   for(const key of events)window.addEventListener(key,wake);
   document.addEventListener("visibilitychange",wake);
   const off=observeDeskChanges(token,n=>{
     const x=live.current;if(!x||x.visit===n.issuer||!n.forDate(x.day,language)||!current(x)||!observed(x))return;
     if(!x.choice){if(x.phase==="loading"&&!n.forSubject)retireIfCurrent(x);return;}
     const a=at(x.choice.areas,x.areaIndex),b=at(x.choice.activities,x.actIndex);
     if(!n.sameRelease(x.choice.release)){retireIfCurrent(x);return;}
     if(n.forSubject&&a&&b&&n.forSubject(scopeKey(a,b))&&
       (x.phase==="waiting"||(x.result?.kind==="demo"&&!n.sameReceipt(x.result.stamp))||(x.result?.kind==="empty"&&!n.sameReceipt(null))))retireIfCurrent(x);
   });
   return()=>{if(timer!==null)window.clearTimeout(timer);for(const key of events)window.removeEventListener(key,wake);document.removeEventListener("visibilitychange",wake);off();};
 },[v,token,language,blank,visit]);
 async function load(){
  if(v.phase!=="date"||!day(v.day)){move(v,{...v,issue:true});return;}
  const work:Form={...blank,day:v.day,requestDay:localDeskDisplayDay(),phase:"loading"};if(!move(v,work))return;
  try{const r=await apiClient.getWorkCatalogue(work.day,language,token);if(!current(work))return;
   if(r?.displayDay!==work.requestDay||r.displayDay!==localDeskDisplayDay()){retireIfCurrent(work);return;}
   const choice=readOptions(r.data,work.day,language);
   noteDeskChange(token,{issuer:work.visit,day:work.day,lang:language,release:choice?.release??null});move(work,{...work,phase:choice?"select":"noNames",choice:choice??undefined});
  }catch{move(work,{...work,phase:"noNames"});}
 }
 function review(){if(v.choice&&v.choice.displayDay!==localDeskDisplayDay()){retireIfCurrent(v);return;}if(!v.choice||!area||!activity){move(v,{...v,issue:true});return;}move(v,{...v,phase:"review",issue:false});}
 async function check(){
  if(v.phase!=="review"||!v.choice||!area||!activity)return;
  if(v.choice.displayDay!==localDeskDisplayDay()){retireIfCurrent(v);return;}
  const work:Form={...v,phase:"waiting"};if(!move(v,work))return;
  try{
   const profile=await apiClient.getReviewedProfileBasis(token);if(!current(work))return;
   const ref=profile?.profile_basis;
   if(!ref||!uuid(ref.profile_id)||!Number.isSafeInteger(ref.version)||ref.version<1){move(work,{...work,phase:"plan"});return;}
   const catalogue={release_revision:v.choice.release,as_of:v.day,language};
   const req:ReviewedDeskRequest={expected_profile:{profile_id:ref.profile_id,version:ref.version},place_role:"work",
     work_area:{state_key:area.state_key,civil_area_key:area.civil_area_key},activity_key:activity.key,as_of:v.day,founder_confirmed_scope:true,language};
   if(v.choice.displayDay!==localDeskDisplayDay()){retireIfCurrent(work);return;}
   const reply=await apiClient.previewCatalogueWorkDesk({catalogue,request:req},token);if(!current(work))return;
   if(!reply?.displayDay||reply.displayDay!==localDeskDisplayDay()||reply.displayDay!==v.choice.displayDay){retireIfCurrent(work);return;}
   const out=reply.data;
   const same=out?.catalogue?.release_revision===catalogue.release_revision&&out.catalogue.as_of===v.day&&out.catalogue.language===language&&
     sameArea(out.work_area,area)&&out.activity?.key===activity.key&&out.activity.label===activity.label;
   let result=same?currentReply(out.desk,{st:area.state_key,area:area.civil_area_key,act:activity.key,day:v.day},ref,language,reply.displayDay):null;
   if(fictional&&result?.kind==="empty"&&"fictionalReason" in reply&&demoHold(reply.fictionalReason))result={...result,fictionalReason:reply.fictionalReason};
   if(same)noteDeskChange(token,{issuer:work.visit,day:work.day,lang:language,release:catalogue.release_revision,subject:scopeKey(area,activity),receipt:result?.kind==="demo"?result.stamp:null});
   move(work,result?{...work,phase:"result",result}:{...blank,day:v.day,phase:"unavailable"});
  }catch(e){
   if(!current(work))return;
   if(e instanceof ApiError&&e.code==="WORK_CATALOGUE_REVIEW_REQUIRED")noteDeskChange(token,{issuer:work.visit,day:work.day,lang:language,release:null});
   const plan=e instanceof ApiError&&[404,409].includes(e.status)&&e.code!=="WORK_CATALOGUE_REVIEW_REQUIRED";
   move(work,{...blank,day:v.day,phase:plan?"plan":"unavailable"});
  }
 }
 const btn=(id:string,text:string,fn:()=>void)=><button type="button" data-testid={"desk-"+id} className={classes+" font-bold"} onClick={fn}>{text}</button>;
 if(v.phase==="closed"){const open=btn("open",c.open,()=>clear("paper"));return fictional?<div className="space-y-2"><p role="note" data-testid="desk-demo-scope">{dcopy.scope}</p>{open}</div>:open;}
 const dateField=<label className="block">{o.date}<input type="date" data-testid="desk-day" className={"block "+classes}
    value={v.day} onChange={e=>resetDay(e.currentTarget.value)}/></label>;
 const summary=<dl data-testid="desk-reviewed"><dt>{o.area}</dt><dd>{area?.state_label} · {area?.civil_area_label}</dd>
    <dt>{o.act}</dt><dd>{activity?.label}</dd><dt>{o.date}</dt><dd>{v.day}</dd></dl>;
 return <section data-testid="work-area-desk" className="space-y-3 rounded-2xl border border-borderSubtle p-4">
  <h2 className="font-bold">{c.open}</h2>{fictional&&<div data-testid="desk-demo-scope" className="space-y-1"><p>{dcopy.scope}</p><p>{dcopy.matrix}</p></div>}
  {v.phase==="paper"&&<><p>{c.paper}</p><p data-testid="desk-question">{readablePaperQuestion[language]}</p>{btn("names",o.start,()=>clear("date"))}</>}
  {!fictional&&(v.phase==="paper"||v.phase==="noNames")&&<RegionalPublicLinks language={language} visit={blank.visit} currentVisit={currentVisit}/>}
  {(v.phase==="date"||v.phase==="loading"||v.phase==="select"||v.phase==="noNames")&&dateField}
  {v.phase==="date"&&<><p>{o.local}</p>{btn("load",o.load,()=>void load())}</>}
  {v.phase==="noNames"&&<><p role="status" data-testid="desk-no-names">{o.missing}</p><p data-testid="desk-question">{readablePaperQuestion[language]}</p>
     {btn("reload",o.start,()=>clear("date"))}</>}
  {v.phase==="select"&&v.choice&&<><p>{o.local}</p><label className="block">{o.area}
    <select className={classes} data-testid="desk-area" value={v.areaIndex} onChange={e=>move(v,{...v,areaIndex:e.currentTarget.value,issue:false})}>
     <option value="">{o.choose}</option>{v.choice.areas.map((a,i)=><option key={a.state_key+":"+a.civil_area_key} value={i}>{a.state_label} · {a.civil_area_label}</option>)}</select></label>
    <label className="block">{o.act}<select className={classes} data-testid="desk-act" value={v.actIndex} onChange={e=>move(v,{...v,actIndex:e.currentTarget.value,issue:false})}>
     <option value="">{o.choose}</option>{v.choice.activities.map((a,i)=><option key={a.key} value={i}>{a.label}</option>)}</select></label>
    {btn("review",c.review,review)}</>}
  {v.issue&&<p role="status">{o.valid}</p>}
  {(v.phase==="review"||v.phase==="waiting"||v.phase==="result")&&summary}
  {v.phase==="review"&&<><p data-testid="desk-notice">{fictional?dcopy.consent:getTranslations(language).founderHelp.deskConsent}</p>{btn("check",c.confirm,()=>void check())}</>}
  {(v.phase==="loading"||v.phase==="waiting")&&<p role="status">{c.reading}</p>}
  {(v.phase==="plan"||v.phase==="unavailable")&&<><p role="status" data-testid="desk-hold">{v.phase==="plan"?c.plan:o.reload}</p>
      <p data-testid="desk-question">{readablePaperQuestion[language]}</p></>}
  {v.phase==="recheck"&&<><p data-testid="desk-stale" role="status">{recheckCopy[language][0]}</p><p data-testid="desk-question">{readablePaperQuestion[language]}</p>{btn("recheck",recheckCopy[language][1],()=>clear("date"))}</>}
  {v.phase==="result"&&v.result&&<div role="status" data-testid="desk-result">{v.result.kind==="empty"?<><p>{c.empty}</p>{fictional&&v.result.fictionalReason&&<p role="status" data-testid="desk-demo-hold-reason">{dcopy[v.result.fictionalReason]}</p>}</>:<>
     <p>{c.demo}</p><p data-testid="desk-as-of">{o.date}: {v.day}</p><p data-testid="desk-label">{v.result.label}</p><p>{c.source}: {v.result.doc} ({v.result.revision})</p><p>{c.checked}: {v.result.checked}</p><p data-testid="desk-display-day">{recheckCopy[language][2]}: {v.choice?.displayDay}</p></>}
     <p data-testid="desk-question">{readablePaperQuestion[language]}</p></div>}
  {["review","waiting","plan","unavailable","result"].includes(v.phase)&&btn("edit",c.edit,()=>clear("date"))}
  {v.phase!=="paper"&&btn("paper",c.back,()=>clear("paper"))}{btn("close",getTranslations(language).closeLabel,()=>clear("closed"))}
 </section>;
}
