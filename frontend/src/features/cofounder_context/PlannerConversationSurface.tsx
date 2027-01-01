import { lazy, Suspense, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import "./planner-conversation.css";
import PlannerCaseReview,{PlannerRoadmapMap,PlannerProvisionalRoadmap,plannerEntryContext} from "./PlannerCaseReview";
import {admitPlannerCase,admitPlannerSave,admitsReviewedEdit,samePlannerRef,PlannerApiHold,PrivateSessionHold,type PlannerLocalApiPort,type PlannerCaseView,type PlannerSaveProof,type PlannerEdit,type PlannerSave} from "./planner-local-api";
import type {PlannerPrivateLivePort,VerifiedPrivateTurn} from "./planner-private-live-api";
import type {PlannerPrivateSessionPort,PrivateSessionChoice,PrivateSessionView} from "./planner-private-session-port";
import type {PrivateVoiceBridge} from "./planner-private-voice-api";
import {PlannerDatedCashReview} from "./PlannerDatedCashReview";
import {cashDate,type PlannerCashRequest} from "./planner-dated-cash";
import type {PlannerCaseRef} from "./planner-ui-contract";
import type {ReviewedVoiceDraft} from "./planner-voice-review";
const PrivateVoiceReview=import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE==="true"?lazy(()=>import("./PlannerVoiceReview").then(m=>({default:m.PlannerVoiceReview}))):null;
const PrivateOperatingOrderClose=import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION==="true"?lazy(()=>import("../founder_canvas/operating-order-close").then(m=>({default:m.OperatingOrderClose}))):null;
import { admitPlannerTurn, plannerTurnDisplaySafe, type PlannerAction, type PlannerFixturePort, type PlannerLocale, type PlannerRequest, type PlannerTurn } from "./planner-ui-contract";

const copies = {
 en:{title:"Your business, step by step",fixture:"Synthetic conversation test only. These are fixture replies, not live AI advice. No business records or actions are created.",
 start:"Tell me the work you know, or the business you want to start.",input:"Your reply",send:"Send",waiting:"Checking the next step…",failed:"We could not confirm a current answer. Nothing was saved. You can retry this exact question.",retry:"Try the same request again",stop:"Stop",noEvidence:"No reviewed source for this option",privacy:"Remove personal details first.",hidden:"Your conversation is hidden. No request or old answer is carried over.",unknown:"Still to check",options:"Possible businesses, not proof of demand",consider:"Explore this option",next:"Next check, not an action or approval",review:"Review the next check",blocked:"This needs a check before continuing",evidence:"Evidence and what is not verified",ref:"Reference",date:"Checked on",st:{discover:"Find a business",compare:"Compare options",establish:"Set up the business",finance:"Plan the money",first_customer:"Find first customers",launch:"Prepare to launch",operate:"Run and improve"},source:{founder_reported:"Founder reported it",reviewed_source:"Source reviewed",unknown:"Not verified"}},
 te:{title:"మీ వ్యాపారం, ఒక్కో అడుగుగా",fixture:"ఇవి నమూనా జవాబులు మాత్రమే. నిజమైన AI జవాబు కాదు. వ్యాపార రికార్డులు లేదా చర్యలు ఏవీ నమోదు కావు.",
 start:"మీకు ఏ పని వచ్చు? లేదా ఏ వ్యాపారం చేయాలనుకుంటున్నారు?",input:"మీ జవాబు",send:"పంపండి",waiting:"తర్వాత ఏమి చేయాలో చూస్తున్నాం…",failed:"కొత్త జవాబు నిర్ధారించలేకపోయాం. ఏదీ సేవ్ కాలేదు. ఇదే ప్రశ్న మళ్లీ అడగండి.",retry:"ఇదే ప్రశ్న మళ్లీ అడగండి",stop:"ఆపండి",noEvidence:"ఈ ఎంపికకు ఇంకా చూసిన మూల సమాచారం లేదు",privacy:"ముందు వ్యక్తిగత వివరాలు తీసేయండి.",hidden:"మీ మాటలు కనిపించవు. పాత జవాబు మళ్లీ వాడం, కొత్త ప్రశ్న పంపం.",unknown:"ఇంకా తెలుసుకోవాల్సినవి",options:"చేసి చూడగల వ్యాపారాలు, కొనేవారు ఉన్నారనే రుజువు కాదు",consider:"ఈ మార్గం చూద్దాం",next:"తర్వాత చూసుకోవాల్సినది, అనుమతి లేదా పని పూర్తి కాదు",review:"తర్వాత చేయాల్సింది చూద్దాం",blocked:"ముందు ఈ విషయం తెలుసుకోవాలి",evidence:"చూసిన సమాచారం, ఇంకా తెలియనివి",ref:"సమాచారం",date:"చూసిన తేదీ",st:{discover:"వ్యాపార ఆలోచన",compare:"ఎంపికలు పోల్చండి",establish:"వ్యాపారం ఏర్పాట్లు",finance:"డబ్బు లెక్క",first_customer:"మొదటి కొనేవారు",launch:"మొదలుపెట్టే ఏర్పాట్లు",operate:"వ్యాపారం నడపడం"},source:{founder_reported:"మీరు చెప్పినది",reviewed_source:"మూల సమాచారం చూశాం",unknown:"ఇంకా నిర్ధారించలేదు"}},
 hi:{title:"आपका कारोबार, एक कदम करके",fixture:"सिर्फ़ बातचीत की नमूना जाँच। ये बनाए हुए जाँच के जवाब हैं, असली AI सलाह नहीं। कोई कारोबार रिकॉर्ड या काम दर्ज नहीं होगा.",
 start:"आपको कौन-सा काम आता है? या आप कौन-सा कारोबार शुरू करना चाहते हैं?",input:"आपका जवाब",send:"भेजें",waiting:"अगला कदम जाँच रहे हैं…",failed:"नया जवाब पक्का नहीं हुआ। कुछ सेव नहीं हुआ। यही बात फिर पूछ सकते हैं।",retry:"यही बात फिर पूछें",stop:"रोकें",noEvidence:"इस विकल्प का कोई जाँचा हुआ स्रोत नहीं है",privacy:"पहले निजी जानकारी हटा दें।",hidden:"आपकी बातचीत छिपी है। पुराना जवाब या नई बात आगे नहीं जाएगी।",unknown:"जो अभी पता करना है",options:"कारोबार की संभावनाएँ, माँग का सबूत नहीं",consider:"यह तरीका देखें",next:"अगली जाँच, कोई कार्रवाई या मंज़ूरी नहीं",review:"अगली जाँच देखें",blocked:"आगे बढ़ने से पहले इसकी जाँच करें",evidence:"जानकारी और जिन बातों की पुष्टि बाकी है",ref:"संदर्भ",date:"जाँच की तारीख़",st:{discover:"कारोबार का विचार",compare:"विकल्पों की तुलना",establish:"कारोबार की तैयारी",finance:"पैसे का हिसाब",first_customer:"पहले ग्राहक",launch:"शुरू करने की तैयारी",operate:"कारोबार चलाना"},source:{founder_reported:"आपने बताया",reviewed_source:"स्रोत जाँचा गया",unknown:"पुष्टि बाकी है"}}
} as const;
const apiCopy={
 en:{notice:"Local synthetic planner test. Responses are from an injected mock, not a live AI response. Use invented details only. Reviewed drafts can be saved in the test database; no purchase, payment or order is made.",hold:"We could not confirm this result. Nothing will be automatically retried. Check the current plan before continuing.",reload:"Check current plan",retry:"Retry this exact request"},
 te:{notice:"ఇది స్థానిక టెస్ట్ మాత్రమే. జవాబులు నమూనా మోడల్ నుంచి వస్తాయి, నిజమైన AI నుంచి కాదు. ఊహించిన వివరాలే చెప్పండి. చూసిన టెస్ట్ ప్లాన్ సేవ్ చేయవచ్చు; కొనుగోలు, చెల్లింపు, ఆర్డర్ జరగవు.",hold:"ఈ జవాబు నిర్ధారించలేకపోయాం. మళ్లీ ఆటోమేటిక్‌గా పంపం. ముందు ఇప్పటి ప్లాన్ చూడండి.",reload:"ఇప్పటి ప్లాన్ చూడండి",retry:"ఇదే ప్రశ్న మళ్లీ పంపండి"},
 hi:{notice:"यह स्थानीय टेस्ट है। जवाब नकली टेस्ट मॉडल से हैं, असली AI से नहीं। काल्पनिक जानकारी ही दें। जाँचा टेस्ट प्लान सेव हो सकता है; खरीद, भुगतान या ऑर्डर नहीं होगा।",hold:"इस जवाब की पुष्टि नहीं हुई। अपने आप फिर नहीं भेजेंगे। पहले मौजूदा प्लान देखें।",reload:"मौजूदा प्लान देखें",retry:"यही सवाल फिर भेजें"}
} as const;
const budgetCopy={en:"The current planning limit is reached. No new model request was sent. This request will not be retried.",te:"ప్రస్తుత ప్లాన్ పరీక్షల పరిమితి పూర్తైంది. కొత్త AI అభ్యర్థన పంపలేదు. ఈ అభ్యర్థనను మళ్లీ పంపం.",hi:"अभी प्लान जाँचने की सीमा पूरी हो गई है। नया AI अनुरोध नहीं भेजा गया। यह अनुरोध फिर नहीं भेजा जाएगा।"} as const;
const flowCopy={
 en:{title:"Start your business",mock:"Test · no live AI",fixture:"Test · sample replies",testHint:"Use invented details only. No real advice or payments.",typed:"Type your reply. Voice is unavailable.",now:"Now",group:["Find","Compare","Set up","Run"],checking:"Still to check",step:"Next check",next:"Review this step",talk:"How we got here",progress:"Business journey",compareTitle:"Compare your options",saved:"Your saved draft is ready to open."},
 te:{title:"కొత్త వ్యాపార ప్లాన్",mock:"టెస్ట్ · AI కాదు",fixture:"పరీక్ష · నమూనా సమాధానాలు",testHint:"ఊహించిన వివరాలే వాడండి. నిజమైన సలహా, చెల్లింపులు లేవు.",typed:"టైప్ చేసి పంపండి. వాయిస్ సదుపాయం లేదు.",now:"ఇప్పుడు",group:["ఆలోచన","ఎంపిక","మొదలు","నడపడం"],checking:"ఇంకా తెలుసుకోవాల్సినవి",step:"ముందు చేయాల్సిన పని",next:"ఈ పనిని చూడండి",talk:"ఈ మాట ఎందుకు?",progress:"వ్యాపారం మొదలుపెట్టే దారి",compareTitle:"ఈ మార్గాలను పోల్చండి",saved:"సేవ్ చేసిన ప్లాన్ తెరవచ్చు."},
 hi:{title:"कारोबार शुरू करने की योजना",mock:"टेस्ट · AI नहीं",fixture:"टेस्ट · नमूना जवाब",testHint:"बनाई हुई जानकारी दें। असली सलाह या भुगतान नहीं।",typed:"लिखकर भेजें। बोलने की सुविधा नहीं है।",now:"अभी",group:["सोचें","चुनें","शुरू करें","चलाएँ"],checking:"अभी जाँचना बाकी",step:"पहले क्या करें",next:"इस कदम को जाँचें",talk:"यह बात क्यों?",progress:"कारोबार की शुरुआत",compareTitle:"तरीके परखें",saved:"सेव किया हुआ प्लान खोलें।"}
} as const;
const contextualFlow={
 en:{opening:"What would you like to work on?",neutral:{title:"Your business, step by step",group:["Understand","Compare","Plan","Run"],compareTitle:"Options to consider",next:"Review this step",st:{discover:"Understand your situation",compare:"Compare options",establish:"Plan practical steps",finance:"Check the money",first_customer:"Check customers",launch:"Check before acting",operate:"Run and improve"}},existing:{title:"Improve your business",group:["Understand","Compare","Improve","Run"],compareTitle:"Ways to improve your business",next:"Review this check",st:{discover:"Understand your current business",compare:"Compare ways to improve",establish:"Review practical changes",finance:"Check the money",first_customer:"Review customers",launch:"Check before changes",operate:"Run and improve"}}},
 te:{opening:"ఈ రోజు ఏం చూద్దాం?",neutral:{title:"మీ వ్యాపారం",group:["పరిస్థితి","పోల్చండి","ప్లాన్","నడపండి"],compareTitle:"ఆలోచించాల్సిన మార్గాలు",next:"ఈ పనిని పరిశీలించండి",st:{discover:"మీ పరిస్థితిని తెలుసుకోండి",compare:"మార్గాలు పోల్చండి",establish:"చేయాల్సిన పనులు ప్లాన్ చేయండి",finance:"డబ్బు లెక్క చూడండి",first_customer:"కొనేవారి గురించి తెలుసుకోండి",launch:"ముందు వివరాలు చూసుకోండి",operate:"వ్యాపారం నడపండి, మెరుగుపరచండి"}},existing:{title:"వ్యాపారం మెరుగుపరుద్దాం",group:["ఇప్పటి పని","పోల్చండి","మెరుగులు","నడపండి"],compareTitle:"వ్యాపారాన్ని మెరుగుపరిచే మార్గాలు",next:"ఈ పనిని పరిశీలించండి",st:{discover:"ఇప్పటి వ్యాపారం గురించి తెలుసుకోండి",compare:"మెరుగైన మార్గాలు పోల్చండి",establish:"చేయాల్సిన మార్పులు చూడండి",finance:"డబ్బు లెక్క చూడండి",first_customer:"కొనేవారి అవసరాలు చూడండి",launch:"మార్చేముందు చూసుకోండి",operate:"వ్యాపారం నడపండి, మెరుగుపరచండి"}}},
 hi:{opening:"आज किस बारे में बात करें?",neutral:{title:"आपका कारोबार, एक-एक कदम",group:["समझें","तुलना करें","योजना","चलाएँ"],compareTitle:"सोचने के तरीके",next:"इस कदम को जाँचें",st:{discover:"अपनी स्थिति समझें",compare:"तरीकों की तुलना करें",establish:"करने के काम तय करें",finance:"पैसे का हिसाब देखें",first_customer:"ग्राहकों के बारे में जानें",launch:"काम से पहले जाँचें",operate:"कारोबार चलाएँ और सुधारें"}},existing:{title:"अपना कारोबार बेहतर चलाएँ",group:["समझें","तुलना करें","सुधारें","चलाएँ"],compareTitle:"कारोबार बेहतर चलाने के तरीके",next:"इस जाँच को देखें",st:{discover:"अपना मौजूदा कारोबार समझें",compare:"सुधार के तरीकों की तुलना करें",establish:"करने वाले बदलाव जाँचें",finance:"पैसे का हिसाब देखें",first_customer:"ग्राहकों की ज़रूरत जाँचें",launch:"बदलाव से पहले जाँचें",operate:"कारोबार चलाएँ और सुधारें"}}}
} as const;
const invitation = {
 en:"Tell me about a skill, an idea, or a problem in your business. A sentence is enough.",
 te:"మీకు వచ్చిన పని, మీ ఆలోచన లేదా వ్యాపారంలో ఎదురైన ఇబ్బంది గురించి ఒక్క వాక్యం రాస్తే చాలు.",
 hi:"अपना हुनर, कोई विचार या कारोबार की दिक्कत एक वाक्य में बताइए।"
} as const;
const stageGroup={discover:0,compare:1,establish:2,finance:2,first_customer:2,launch:2,operate:3} as const;
const questionChecks={
 en:{later:"What still needs checking",note:"No recommendation yet. These checks still matter before deciding."},
 te:{later:"ఇంకా చూడాల్సినవి",note:"ఇంకా వ్యాపార సలహా ఇవ్వలేదు. నిర్ణయం తీసుకునే ముందు ఇవి తెలుసుకోవాలి."},
 hi:{later:"क्या जाँचना बाकी है",note:"अभी कोई सुझाव तय नहीं है। फैसला लेने से पहले इन बातों की जाँच ज़रूरी है।"}
} as const;
const button="planner-action min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-3 text-start font-semibold whitespace-normal break-words";
type Attempt = Readonly<{previous:PlannerTurn|null;action:PlannerAction}>;
/** A presentation adapter for a synthetic fixture port. No API, approval,
 * persistence, voice, or model is available from this component. */
export default function PlannerConversationSurface({locale,port,hideAmounts,sanitizeText,onOpenSaved,privateVoiceBridge}:{locale:PlannerLocale;port:PlannerFixturePort|PlannerLocalApiPort|PlannerPrivateLivePort|PlannerPrivateSessionPort;hideAmounts:boolean;sanitizeText:(v:string)=>string;onOpenSaved?:(id:string)=>void;privateVoiceBridge?:PrivateVoiceBridge}) {
 const w=copies[locale],flow=flowCopy[locale],api=port.mode==="synthetic_api"?port:null,privatePort=port.mode==="private_live_one_shot"?port:null,sessionPort=port.mode==="private_live_session"?port:null,privateMode=!!(privatePort||sessionPort);
 const [privateProof,setPrivateProof]=useState<VerifiedPrivateTurn|null>(null);
 type SessionPhase="initial"|"active"|"held"|"closing"|"closed"|"close_unconfirmed";
 const [sessionHoldReason,setSessionHoldReason]=useState<PrivateSessionHold["reason"]>("uncertain");
 const [sessionPhase,setSessionPhase]=useState<SessionPhase>("initial"),sessionPhaseRef=useRef<SessionPhase>("initial"),sessionStarted=useRef(false);
 const [sessionView,setSessionView]=useState<PrivateSessionView|null>(null),sessionCurrent=useRef<PrivateSessionView|null>(null);
 const [sessionChoice,setSessionChoice]=useState<PrivateSessionChoice|null>(null),sessionSelected=useRef<PrivateSessionChoice|null>(null);
 const [voiceBusy,setVoiceBusy]=useState(false),voiceBusyRef=useRef(false);
 const [cashBusy,setCashBusy]=useState(false),cashBusyRef=useRef(false);
 const sessionWords={title:"किराना का प्लान",notice:"निजी AI जाँच",details:"सिर्फ़ तय काल्पनिक विकल्प भेजें। कोई असली जानकारी, भुगतान, खरीद या व्यापार रिकॉर्ड नहीं। AI के अधिकतम तीन जवाबों का परीक्षण।",hint:"अधिकतम 3 AI अनुरोध, हर बार आपकी पुष्टि।",open:"परीक्षण शुरू करें",openHint:"पहले निजी परीक्षण की अनुमति और सीमा जाँचें। इससे AI अनुरोध नहीं जाएगा।",choose:"तय काल्पनिक जवाब चुनें",send:"चुना हुआ जवाब AI को भेजें",select:"इसे चुनें",selected:"चुना गया",close:"परीक्षण बंद करें",closed:"सर्वर ने इस परीक्षण को बंद करने की पुष्टि की।",closeUnconfirmed:"इस परीक्षण का बंद होना पुष्ट नहीं हुआ। अब कोई नया AI अनुरोध नहीं भेजा जाएगा।",closing:"परीक्षण बंद कर रहे हैं।",held:"इस जवाब की पुष्टि नहीं हो पाई। पुराने जवाब छिपा दिए गए हैं। दोबारा अनुरोध नहीं भेजेंगे।",providerHeld:"अभी AI सेवा से जवाब नहीं मिल पाया। पुराने जवाब छिपा दिए हैं। इस परीक्षण में फिर से अनुरोध नहीं भेजेंगे।",limit:"इस परीक्षण की AI अनुरोध सीमा पूरी हुई। अब कोई नया जवाब नहीं भेजा जाएगा।",noChoices:"इस उदाहरण के लिए और तय जवाब नहीं हैं।",proof:"मॉडल: Gemini 3.5 Flash-Lite",history:"पहले के जाँचे गए जवाब",reviewOnly:"यह केवल अगली जाँच है, कोई कार्रवाई या अनुमति नहीं।"} as const;
 const [caseView,setCaseView]=useState<PlannerCaseView|null>(null),caseCurrent=useRef<PlannerCaseView|null>(null);
 const [saved,setSaved]=useState<PlannerSaveProof|null>(null),[hold,setHold]=useState<PlannerApiHold["kind"]|null>(null),[reloadId,setReloadId]=useState<string|null>(null);
 const [turn,setTurn]=useState<PlannerTurn|null>(null),[draft,setDraft]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(false),[privacy,setPrivacy]=useState(false);
 const currentTurn=useRef<PlannerTurn|null>(null),currentDraft=useRef(""),attempt=useRef<Attempt|null>(null);
 const currentScope=sessionPort?true:port.isCurrent();
 const active=useRef<object|null>(null),scope=useMemo(()=>({}),[port,port.owner_id,port.session_generation,port.snapshot_day,locale,hideAmounts,currentScope]);
 const request=useRef<AbortController|null>(null),seen=useRef(new Set<string>());
 useLayoutEffect(()=>{
   active.current=scope;setSessionHoldReason("uncertain");sessionCurrent.current=null;sessionSelected.current=null;sessionPhaseRef.current="initial";sessionStarted.current=false;voiceBusyRef.current=false;setVoiceBusy(false);cashBusyRef.current=false;setCashBusy(false);setSessionView(null);setSessionChoice(null);setSessionPhase("initial");setPrivateProof(null);caseCurrent.current=null;setCaseView(null);setSaved(null);setHold(null);setReloadId(null);currentTurn.current=null;currentDraft.current="";attempt.current=null;seen.current.clear();setTurn(null);setDraft("");setBusy(false);setError(false);setPrivacy(false);
   return()=>{active.current=null;if(sessionPort&&sessionStarted.current)sessionPort.retire();sessionCurrent.current=null;sessionSelected.current=null;caseCurrent.current=null;request.current?.abort();request.current=null;currentTurn.current=null;currentDraft.current="";attempt.current=null;seen.current.clear();};
 },[scope]);
 const live=()=>active.current===scope&&!hideAmounts&&port.isCurrent();
 function update(v:string){if(!live()||request.current||currentTurn.current!==turn)return;currentDraft.current=v;setDraft(v);setPrivacy(false);}
 async function send(a:Attempt){
   if(!("request" in port)||!live()||request.current||currentTurn.current!==a.previous)return;
   const priorCase=caseCurrent.current,c=new AbortController();request.current=c;attempt.current=a;setBusy(true);setError(false);setPrivacy(false);setHold(null);setReloadId(null);
   const body:PlannerRequest=Object.freeze({version:"founder-planner-ui-v1",locale,case_ref:a.previous?.case_ref??null,action:a.action});
   const valid=()=>live()&&request.current===c&&!c.signal.aborted&&currentTurn.current===a.previous;
   try{
     const raw=await port.request(body,c.signal);
     if(!valid())return;
     const next=admitPlannerTurn(raw,locale,a.previous,seen.current,port.snapshot_day);
     if(!next||!plannerTurnDisplaySafe(next,sanitizeText))throw new Error("Unadmitted fixture turn");
     if(api){
       setReloadId(next.case_ref.case_id);
       const detail=admitPlannerCase(await api.readCase(next.case_ref.case_id,c.signal),locale,port.snapshot_day,sanitizeText,next);
       if(!valid())return;
       if(!detail||JSON.stringify(detail.attachedCash)!==JSON.stringify(priorCase?.attachedCash??null)||detail.savedVentureId!==(priorCase?.savedVentureId??null)||JSON.stringify(detail.facts.filter(f=>f.provenance==="founder_confirmed_edit"))!==JSON.stringify(priorCase?.facts.filter(f=>f.provenance==="founder_confirmed_edit")??[])||priorCase&&(detail.category!==priorCase.category||detail.entryMode!==priorCase.entryMode))throw new PlannerApiHold("uncertain");
       caseCurrent.current=detail;setCaseView(detail);setSaved(null);setReloadId(null);
     }
     seen.current.add(next.turn_id);seen.current.add("snapshot:"+next.case_ref.snapshot_id);currentTurn.current=next;setTurn(next);attempt.current=null;currentDraft.current="";setDraft("");
   }catch(e){if(valid()){setError(true);if(api){setHold(e instanceof PlannerApiHold?e.kind:"uncertain");if(a.previous)setReloadId(old=>old??a.previous!.case_ref.case_id);}}}
   finally{if(request.current===c){request.current=null;if(active.current===scope){setBusy(false);if(!port.isCurrent()){currentTurn.current=null;currentDraft.current="";attempt.current=null;setTurn(null);setDraft("");setError(false);}}}}
 }
 async function runPrivate(){
   if(!privatePort||!live()||request.current||turn||error||privateProof)return;
   const c=new AbortController();request.current=c;setBusy(true);setError(false);
   try{const proof=await privatePort.run(c.signal,sanitizeText);if(!live()||request.current!==c||c.signal.aborted)return;setPrivateProof(proof);currentTurn.current=proof.turn;setTurn(proof.turn);}
   catch{if(live()&&request.current===c)setError(true)}finally{if(request.current===c){request.current=null;if(active.current===scope)setBusy(false)}}
 }
 const sessionBoundary=()=>active.current===scope&&!hideAmounts;
 function phaseSession(phase:SessionPhase){sessionPhaseRef.current=phase;setSessionPhase(phase)}
 function clearSessionView(){voiceBusyRef.current=false;setVoiceBusy(false);cashBusyRef.current=false;setCashBusy(false);sessionCurrent.current=null;sessionSelected.current=null;setSessionView(null);setSessionChoice(null);currentTurn.current=null;setTurn(null)}
 function installSession(v:PrivateSessionView){
  voiceBusyRef.current=false;setVoiceBusy(false);cashBusyRef.current=false;setCashBusy(false);sessionCurrent.current=v;sessionSelected.current=null;setSessionView(v);setSessionChoice(null);
  const t=v.turns.at(-1)?.turn??null;currentTurn.current=t;setTurn(t);phaseSession("active");
 }
 async function openSession(){
  if(!sessionPort||!live()||request.current||sessionPhaseRef.current!=="initial")return;
  sessionStarted.current=true;const c=new AbortController();request.current=c;setBusy(true);
  try{const v=await sessionPort.open(c.signal);if(!sessionBoundary()||request.current!==c||c.signal.aborted||!sessionPort.isCurrent())throw new Error("Held");installSession(v)}
  catch{if(sessionBoundary()&&request.current===c){clearSessionView();phaseSession("held")}}
  finally{if(request.current===c){request.current=null;if(sessionBoundary())setBusy(false)}}
 }
 function chooseSession(choice:PrivateSessionChoice){
  if(!sessionPort||!live()||request.current||voiceBusyRef.current||cashBusyRef.current||sessionPhaseRef.current!=="active"||sessionCurrent.current!==sessionView||!sessionView?.choices.includes(choice))return;
  sessionSelected.current=choice;setSessionChoice(choice);
 }
 async function sendSession(choice:PrivateSessionChoice|null){
  if(!sessionPort||!choice||!live()||request.current||voiceBusyRef.current||cashBusyRef.current||sessionPhaseRef.current!=="active"||sessionCurrent.current!==sessionView||sessionSelected.current!==choice||!sessionView?.choices.includes(choice))return;
  sessionSelected.current=null;setSessionChoice(null);const c=new AbortController();request.current=c;setBusy(true);
  try{const v=await sessionPort.advance(choice,c.signal);if(!sessionBoundary()||request.current!==c||c.signal.aborted||!sessionPort.isCurrent())throw new Error("Held");installSession(v)}
  catch(e){if(sessionBoundary()&&request.current===c){setSessionHoldReason(!c.signal.aborted&&e instanceof PrivateSessionHold?e.reason:"uncertain");clearSessionView();phaseSession("held")}}
  finally{if(request.current===c){request.current=null;if(sessionBoundary())setBusy(false)}}
 }
 async function closeSession(){
  if(!sessionPort||!sessionBoundary()||request.current||voiceBusyRef.current||cashBusyRef.current||!sessionStarted.current||!["active","held"].includes(sessionPhaseRef.current))return;
  const c=new AbortController();request.current=c;clearSessionView();phaseSession("closing");setBusy(true);
  try{const confirmed=await sessionPort.close(c.signal);if(sessionBoundary()&&request.current===c)phaseSession(confirmed?"closed":"close_unconfirmed")}
  catch{if(sessionBoundary()&&request.current===c)phaseSession("close_unconfirmed")}
  finally{if(request.current===c){request.current=null;if(sessionBoundary())setBusy(false)}}
 }
 useLayoutEffect(()=>{
  if(!sessionPort)return;
  const timer=window.setInterval(()=>{
   if(sessionBoundary()&&sessionStarted.current&&sessionPhaseRef.current==="active"&&!sessionPort.isCurrent()){clearSessionView();phaseSession("held")}
  },250);
  return()=>window.clearInterval(timer);
 },[scope,sessionPort]);
 function submit(event:React.FormEvent){
   event.preventDefault();if(!live()||busy||error||currentTurn.current!==turn||currentDraft.current!==draft)return;
   const value=draft.trim();if(!value||value.length>600)return;
   if(sanitizeText(value)!==value){setPrivacy(true);return;}
   if(turn&&turn.interaction.kind!=="question")return;
   void send({previous:turn,action:turn?{kind:"answer",question_id:turn.interaction.kind==="question"?turn.interaction.id:"",text:value}:{kind:"start",text:value}});
 }
 const displayedRequest=request.current, displayedAttempt=attempt.current;
 function stop(){
   if(sessionPort){
    if(sessionBoundary()&&displayedRequest&&request.current===displayedRequest&&sessionPhaseRef.current!=="closing"){displayedRequest.abort();clearSessionView();phaseSession("held")}
    return;
   }
   if(!live()||!displayedRequest||request.current!==displayedRequest)return;
   request.current.abort();request.current=null;setBusy(false);setError(true);if(api){setHold("uncertain");if(turn)setReloadId(turn.case_ref.case_id);}
 }
 function beginCaseRequest(expected?:PlannerCaseView){
   if(!api||!live()||request.current||expected&&caseCurrent.current!==expected)return null;
   const controller=new AbortController();request.current=controller;setBusy(true);setError(false);setHold(null);return controller;
 }
 function validCaseRequest(c:AbortController,expected?:PlannerCaseView){return live()&&request.current===c&&!c.signal.aborted&&(!expected||caseCurrent.current===expected)}
 function finishCaseRequest(c:AbortController){if(request.current===c){request.current=null;if(active.current===scope)setBusy(false)}}
 function installDetail(detail:PlannerCaseView){
   caseCurrent.current=detail;setCaseView(detail);currentTurn.current=detail.turn;setTurn(detail.turn);currentDraft.current="";setDraft("");attempt.current=null;setSaved(null);setReloadId(null);setHold(null);setError(false);
   seen.current.add(detail.turn.turn_id);seen.current.add("snapshot:"+detail.ref.snapshot_id);
 }
 function currentOrNew(detail:PlannerCaseView,previous:PlannerTurn|null){
   if(!previous)return true;
   if(samePlannerRef(detail.ref,previous.case_ref))return JSON.stringify(detail.turn)===JSON.stringify(previous);
   return !!admitPlannerTurn(detail.turn,locale,previous,seen.current,port.snapshot_day)&&detail.ref.revision>previous.case_ref.revision;
 }
 async function reloadCase(id:string){
   if(!api||reloadId!==id)return;
   const previous=currentTurn.current,c=beginCaseRequest();if(!c)return;
   try{const detail=admitPlannerCase(await api.readCase(id,c.signal),locale,port.snapshot_day,sanitizeText);
     if(!validCaseRequest(c))return;
     if(!detail||detail.ref.case_id!==id||!currentOrNew(detail,previous))throw new PlannerApiHold("uncertain");
     installDetail(detail);
   }catch{if(validCaseRequest(c)){setError(true);setHold("uncertain");setReloadId(id)}}finally{finishCaseRequest(c)}
 }
 async function editCase(expected:PlannerCaseView,body:PlannerEdit){
   if(!api||error||expected.status!=="active"||body.expected_revision!==expected.ref.revision||body.expected_snapshot_id!==expected.ref.snapshot_id||body.expected_as_of!==expected.ref.as_of)return;
   const c=beginCaseRequest(expected);if(!c)return;setReloadId(expected.ref.case_id);
   try{const detail=admitPlannerCase(await api.editCase(expected.ref.case_id,body,c.signal),locale,port.snapshot_day,sanitizeText);
    if(!validCaseRequest(c,expected))return;
    if(!detail||detail.ref.case_id!==expected.ref.case_id||detail.ref.revision<=expected.ref.revision||!currentOrNew(detail,expected.turn)||!admitsReviewedEdit(expected,detail,body)||!plannerTurnDisplaySafe(detail.turn,sanitizeText))throw new PlannerApiHold("uncertain");
    installDetail(detail);
   }catch(e){if(validCaseRequest(c,expected)){setError(true);setHold(e instanceof PlannerApiHold?e.kind:"uncertain")}}finally{finishCaseRequest(c)}
 }
 async function saveCase(expected:PlannerCaseView,body:PlannerSave){
   if(!api||error||expected.status!=="active"||expected.savedVentureId||saved||!expected.roadmap||expected.roadmap.stale||expected.turn.interaction.kind!=="task"||expected.turn.interaction.task.status!=="ready_to_review"||body.link_existing_venture_id!=null||body.founder_confirmed!==true||!body.operation_id||body.expected_revision!==expected.ref.revision||body.expected_snapshot_id!==expected.ref.snapshot_id||body.expected_as_of!==expected.ref.as_of)return;
   const c=beginCaseRequest(expected);if(!c)return;setReloadId(expected.ref.case_id);
   try{
    const proof=admitPlannerSave(await api.saveCase(expected.ref.case_id,body,c.signal),expected.ref);
    if(!validCaseRequest(c,expected))return;if(!proof)throw new PlannerApiHold("uncertain");
    const fresh=admitPlannerCase(await api.readCase(expected.ref.case_id,c.signal),locale,port.snapshot_day,sanitizeText,expected.turn);
    if(!validCaseRequest(c,expected))return;if(!fresh||fresh.savedVentureId!==proof.ventureId||JSON.stringify({...fresh,savedVentureId:expected.savedVentureId})!==JSON.stringify(expected))throw new PlannerApiHold("uncertain");
    installDetail(fresh);setSaved(proof);
   }catch(e){if(validCaseRequest(c,expected)){setError(true);setHold(e instanceof PlannerApiHold?e.kind:"uncertain")}}finally{finishCaseRequest(c)}
 }
 const checked=turn&&!busy&&!error&&live()&&(!api||caseView?.status==="active")?turn:null;
 const context=plannerEntryContext(live()&&!error&&caseCurrent.current===caseView?caseView:null),contextWords=contextualFlow[locale],frame=context==="new"?null:contextWords[context];
 const framing={title:sessionPort?sessionWords.title:frame?.title??flow.title,group:frame?.group??flow.group,compareTitle:frame?.compareTitle??flow.compareTitle,next:frame?.next??flow.next,st:frame?.st??w.st};
 const sharedUnknowns=checked?.interaction.kind==="options"?checked.interaction.options[0].unknowns.filter(s=>checked.interaction.kind==="options"&&checked.interaction.options.every(o=>o.unknowns.includes(s))):[];
 const currentUnknowns=checked?[...new Set([...checked.unknowns.filter(s=>checked.interaction.kind==="question"||!(checked.interaction.kind==="options"?checked.interaction.options.some(o=>o.unknowns.includes(s)):checked.interaction.task.unknowns.includes(s))),...sharedUnknowns])]:[];
 const currentGroup=checked?stageGroup[checked.stage]:turn?stageGroup[turn.stage]:0;
 const task=checked?.interaction.kind==="task"?checked.interaction.task:null;
 const allTaskUnknowns=checked&&task?[...new Set([...checked.unknowns,...task.unknowns])]:[];
 const promptId=useId();
 useLayoutEffect(()=>{
  if(sessionPort&&sessionView&&!sessionView.turns.length&&!hideAmounts)document.querySelector<HTMLElement>('[data-testid="private-session-choice-0"]')?.focus();
 },[sessionView,sessionPort,hideAmounts]);
 const turnHeading=useRef<HTMLHeadingElement>(null);
 // Move reading focus after a turn, without opening the on-screen keyboard.
 useLayoutEffect(()=>{
   if(checked&&!saved) turnHeading.current?.focus();
 },[checked,saved]);
 const composer=!privateMode&&!busy&&!error&&(!turn||checked?.interaction.kind==="question")?<section className="cf-composer planner-composer" data-testid="cofounder-composer" data-voice-available="false">
        {!turn&&<><h2 id={promptId} className="planner-opening-prompt">{contextWords.opening}</h2><p>{invitation[locale]}</p></>}
        <form className="cf-type" onSubmit={submit}><input data-testid="cofounder-text-input" type="text" autoComplete="off" value={draft} maxLength={600} aria-labelledby={promptId} placeholder={w.input} enterKeyHint="send" onChange={e=>update(e.target.value)}/><button type="submit" className="cf-icon planner-primary min-h-[48px] min-w-[48px]" aria-label={w.send} data-testid="cofounder-send-btn" disabled={!draft.trim()}>{w.send}<ArrowRight size={18} aria-hidden="true"/></button></form>
        {!turn&&<p className="planner-typed-note">{flow.typed}</p>}{privacy&&<p role="alert">{w.privacy}</p>}
      </section>:null;
 const sessionUsable=!!sessionPort&&sessionPhase==="active"&&!!sessionView&&live()&&!busy;
 const sessionHeld=!!sessionPort&&!busy&&(sessionPhase==="held"||sessionPhase==="active"&&!sessionPort.isCurrent());
 // Separate local rehearsal, never an action on the admitted AI case.
 const sessionOperatingReady=!!PrivateOperatingOrderClose&&locale==="hi"&&sessionUsable&&!!sessionView?.roadmap&&!sessionView.roadmap.stale&&sessionCurrent.current===sessionView&&sessionView.turns.at(-1)?.turn===checked&&sessionView.turns.at(-1)?.action.kind==="consider"&&task?.status==="ready_to_review"&&!voiceBusy&&!cashBusy&&!sessionChoice;

 const textChoices=sessionUsable?sessionView!.choices.filter(c=>c.action.kind==="start"||c.action.kind==="answer"):[];
 const voiceCapability=PrivateVoiceReview&&privateVoiceBridge&&sessionUsable&&sessionView?privateVoiceBridge.forView(sessionView):null;
 function acceptVoiceDraft(draft:ReviewedVoiceDraft){
  if(!voiceCapability||!sessionPort||!sessionView||sessionCurrent.current!==sessionView||!live()||request.current||voiceBusyRef.current||cashBusyRef.current||!voiceCapability.port.matchesDraft(draft.scope,draft.text))return;
  const choice=sessionView.choices.find(c=>(c.action.kind==="start"||c.action.kind==="answer")&&c.action.text===draft.text);
  if(choice)chooseSession(choice);
 }
 async function checkPrivateCash(expected:PrivateSessionView,ref:PlannerCaseRef,body:PlannerCashRequest,signal:AbortSignal){
  if(!sessionPort||!live()||sessionCurrent.current!==expected||request.current||voiceBusyRef.current||cashBusyRef.current||!sessionPort.canPreviewCash(expected))throw Error("Held");
  cashBusyRef.current=true;setCashBusy(true);
  try{return await sessionPort.previewCash(expected,ref,body,signal)}finally{if(sessionCurrent.current===expected){cashBusyRef.current=false;setCashBusy(false)}}
 }
 const voicePanel=PrivateVoiceReview&&voiceCapability&&sessionView?<Suspense fallback={null}><PrivateVoiceReview key={voiceCapability.context.runId+":"+String(voiceCapability.context.scope.turn_id)} scope={voiceCapability.context.scope} port={voiceCapability.port} allowed={!cashBusy} visible={!hideAmounts} isCurrent={()=>sessionCurrent.current===sessionView&&live()&&sessionPort?.voiceContext(sessionView)===voiceCapability.context} sanitize={sanitizeText} checkedReply={voiceCapability.context.checkedReply??undefined} onActivity={value=>{if(sessionCurrent.current===sessionView){voiceBusyRef.current=value;setVoiceBusy(value)}}} onReviewedDraft={acceptVoiceDraft}/></Suspense>:null;
 const sessionSendControl=sessionUsable&&sessionView!.choices.length>0?<button type="button" className={button+" planner-primary"} data-testid="private-session-send" disabled={voiceBusy||cashBusy||!sessionChoice||sessionSelected.current!==sessionChoice} onClick={()=>void sendSession(sessionChoice)}>{sessionWords.send}<ArrowRight size={18} aria-hidden="true"/></button>:null;
 const sessionTextChoices=textChoices.length>0?<div className="planner-session-choices" role="group" aria-label={sessionWords.choose}><p>{sessionWords.choose}</p>{textChoices.map((choice,i)=><div className="planner-session-choices" key={i}><button type="button" className={button+" planner-session-choice"} data-testid={"private-session-choice-"+i} disabled={voiceBusy||cashBusy} aria-pressed={sessionChoice===choice} onClick={()=>chooseSession(choice)}><bdi>{choice.action.kind==="start"||choice.action.kind==="answer"?choice.action.text:""}</bdi></button>{sessionChoice===choice&&sessionSendControl}</div>)}{!sessionChoice&&sessionSendControl}</div>:null;
 const visibleUnknowns=currentUnknowns.length>0?<section className="planner-unknowns" data-testid="planner-unknowns"><strong>{w.unknown}</strong> <ul>{currentUnknowns.map(s=><li key={s}>{s}</li>)}</ul></section>:null;
 const evidenceGroups=checked?
  checked.interaction.kind==="options"?checked.interaction.options.map(o=>({label:o.title,refs:o.evidence_refs})):
  checked.interaction.kind==="task"?[{label:checked.interaction.task.title,refs:checked.interaction.task.evidence_refs}]:
  [{label:"",refs:checked.evidence.map(e=>e.id)}]:[];
 const evidenceDisclosure=checked&&(checked.evidence.length>0||checked.interaction.kind!=="question")&&<details className="planner-tool"><summary className="min-h-[48px] cursor-pointer" data-testid="planner-evidence-details">{w.evidence}</summary>
          {evidenceGroups.map((group,i)=><section key={i} className="space-y-1">{group.label&&<h3 className="font-semibold">{group.label}</h3>}{group.refs.length===0?<p>{w.noEvidence}</p>:<ul className="space-y-2">{group.refs.map(id=>{const e=checked.evidence.find(item=>item.id===id)!;return <li key={id}><strong>{w.source[e.status]}:</strong> {e.label}{e.source_ref&&<span className="block">{w.ref}: {e.source_ref}</span>}{e.checked_on&&<span className="block">{w.date}: {e.checked_on}</span>}</li>})}</ul>}</section>)}
        </details>;
 return <div data-testid="cofounder-workspace" lang={locale} className="cf-workspace cf-planner">
  <section aria-label={framing.title} className="cf-main min-w-0">
    <header className="planner-header"><h1 data-testid="planner-context-title">{framing.title}</h1><details className="planner-test-notice"><summary data-testid="planner-fixture-notice">{sessionPort?sessionWords.notice:privatePort?"निजी AI जाँच · काल्पनिक उदाहरण":api?flow.mock:flow.fixture}</summary><p>{sessionPort?sessionWords.details:privatePort?"केवल एक तय उदाहरण। असली सलाह, पैसा या व्यापार रिकॉर्ड नहीं।":api?apiCopy[locale].notice:w.fixture}</p></details>{(!turn||privatePort)&&<p className="planner-test-hint">{sessionPort?sessionWords.hint:privatePort?"पहले से तय किराना उदाहरण; कोई वास्तविक जानकारी न दें।":flow.testHint}</p>}</header>
    {!hideAmounts&&!busy&&!error&&port.isCurrent()&&<div role="group" className="planner-progress" aria-label={flow.progress} data-testid="planner-progress"><ol>{framing.group.map((g,i)=><li key={g} aria-current={i===currentGroup?"step":undefined} data-current={i===currentGroup}>{g}</li>)}</ol>{checked&&<p className={["finance","first_customer","launch"].includes(checked.stage)?"":"planner-visually-hidden"} data-testid="planner-stage"><span>{flow.now}:</span> {framing.st[checked.stage]}</p>}</div>}
    {hideAmounts||(!sessionPort&&!port.isCurrent())?<p role="status" data-testid="planner-hidden">{w.hidden}</p>:<>
      {busy&&<section><p role="status" data-testid="planner-waiting">{sessionPort&&sessionPhase==="closing"?sessionWords.closing:w.waiting}</p>{(!sessionPort||sessionPhase!=="closing")&&<button type="button" data-testid="planner-stop" className={button} onClick={stop}>{w.stop}</button>}</section>}
      {!sessionPort&&error&&!busy&&<section className="cf-panel planner-error"><p role="alert">{privatePort?"जवाब की पुष्टि नहीं हो सकी। परीक्षण बंद है; फिर से अनुरोध नहीं भेजेंगे।":api?hold==="budget"?budgetCopy[locale]:apiCopy[locale].hold:w.failed}</p>{!privatePort&&displayedAttempt&&(!api||hold==="retryable")&&<button className={button} type="button" data-testid="planner-retry" onClick={()=>{if(attempt.current===displayedAttempt&&live()&&(!api||hold==="retryable"))void send(displayedAttempt)}}>{api?apiCopy[locale].retry:w.retry}</button>}{api&&reloadId&&hold!=="retryable"&&hold!=="authority"&&hold!=="budget"&&<button type="button" className={button} data-testid="planner-reload-case" onClick={()=>void reloadCase(reloadId)}>{apiCopy[locale].reload}</button>}</section>}
      {privatePort&&privateProof&&checked&&<details className="cf-panel break-words" data-testid="private-live-proof"><summary className="min-h-[48px] cursor-pointer font-semibold">सर्वर से पुष्टि: Gemini 3.5 Flash-Lite · एक जवाब</summary><p>वास्तविक मॉडल जवाब · केवल काल्पनिक परीक्षण</p><p>{privateProof.usage.input} input + {privateProof.usage.output} output + {privateProof.usage.thoughts} thoughts = {privateProof.usage.total} tokens · {privateProof.usage.latencyMs} ms</p><p>कोई जानकारी पक्की नहीं की गई; कोई व्यापार रिकॉर्ड नहीं बना।</p></details>}
      {sessionPort&&sessionPhase==="initial"&&!busy&&port.isCurrent()&&<section className="cf-panel planner-turn"><p>{sessionWords.openHint}</p><p><bdi>{sessionPort.opening}</bdi></p><button type="button" className={button+" planner-primary"} data-testid="private-session-open" onClick={()=>void openSession()}>{sessionWords.open}</button></section>}
      {sessionPort&&sessionHeld&&<p role="alert" data-testid="private-session-held">{sessionHoldReason==="provider_unavailable"?sessionWords.providerHeld:sessionWords.held}</p>}
      {sessionPort&&sessionPhase==="closed"&&<p role="status" data-testid="private-session-closed">{sessionWords.closed}</p>}
      {sessionPort&&sessionPhase==="close_unconfirmed"&&<p role="alert" data-testid="private-session-close-unconfirmed">{sessionWords.closeUnconfirmed}</p>}
      {sessionUsable&&!turn&&voicePanel}
      {sessionUsable&&!turn&&sessionTextChoices}
      {checked&&<section className="planner-turn" data-testid="planner-current-turn">

        {checked.interaction.kind!=="options"&&!(checked.interaction.kind==="question"&&checked.reply===checked.interaction.text)&&<p data-testid="planner-reply" className="break-words [overflow-wrap:anywhere]">{checked.reply}</p>}
        {checked.interaction.kind==="question"&&<div className="planner-current-question" data-testid="planner-question-group"><h2 id={promptId} tabIndex={-1} ref={turnHeading} data-testid="planner-question">{checked.interaction.text}</h2>{composer}{voicePanel}{sessionTextChoices}</div>}
        {checked.interaction.kind==="options"&&<h2 ref={turnHeading} tabIndex={-1} data-testid="planner-reply">{checked.reply}</h2>}
        {checked.interaction.kind==="options"&&voicePanel}
        {checked.interaction.kind==="options"&&visibleUnknowns}
        {checked.interaction.kind==="options"&&<section className="planner-options" data-testid="planner-options" aria-label={framing.compareTitle}>
          {checked.interaction.options.map((option,i)=><article key={option.id} className="planner-option" data-testid="planner-hypothesis">
            <h3>{option.title}</h3><div id={promptId+i}><p>{option.reason}</p>{option.unknowns.some(s=>!sharedUnknowns.includes(s))&&<p className="text-sm"><strong>{w.unknown}:</strong> {option.unknowns.filter(s=>!sharedUnknowns.includes(s)).join(" · ")}</p>}</div>
            {!privateMode&&<button type="button" className={button+" planner-option-action"} data-testid={"planner-consider-"+option.id} aria-label={w.consider+": "+option.title} aria-describedby={promptId+i} onClick={()=>{if(currentTurn.current===checked&&live())void send({previous:checked,action:{kind:"consider",hypothesis_id:option.id}})}}>{w.consider}<ArrowRight aria-hidden="true" size={18}/></button>}
            {sessionUsable&&sessionView?.choices.filter(c=>c.action.kind==="consider"&&c.action.hypothesis_id===option.id).map(choice=><div key={option.id} className="planner-session-choices"><button type="button" className={button+" planner-option-action"} data-testid={"private-session-consider-"+option.id} disabled={voiceBusy||cashBusy} aria-pressed={sessionChoice===choice} aria-label={sessionWords.select+": "+option.title} aria-describedby={promptId+i} onClick={()=>chooseSession(choice)}>{sessionChoice===choice?sessionWords.selected:sessionWords.select}</button>{sessionChoice===choice&&sessionSendControl}</div>)}
          </article>)}
          {sessionPort&&!sessionChoice&&sessionSendControl}
        </section>}
        {checked.interaction.kind==="task"&&<section className="planner-task" data-testid="planner-next-task">
          <h2 ref={turnHeading} tabIndex={-1}>{checked.interaction.task.title}</h2>
          {checked.interaction.task.status==="blocked"&&<strong>{w.blocked}</strong>}
          {!allTaskUnknowns.includes(checked.interaction.task.reason)&&<p>{checked.interaction.task.reason}</p>}
          {allTaskUnknowns.length>0&&<p className="planner-risk"><strong>{flow.checking}:</strong> {allTaskUnknowns.join(" · ")}</p>}
          {privatePort&&<p className="text-sm">यह केवल जाँच है, खर्च या कारोबार शुरू करने की मंज़ूरी नहीं।</p>}
          {!privateMode&&<button type="button" className={button+(caseView?.savedVentureId?"":" planner-primary")} data-testid="planner-review-task" onClick={()=>{if(currentTurn.current===checked&&live()&&checked.interaction.kind==="task")void send({previous:checked,action:{kind:"review_task",task_id:checked.interaction.task.id}})}}>{framing.next}<ArrowRight size={18} aria-hidden="true"/></button>}
          {sessionPort&&<p className="text-sm">{sessionWords.reviewOnly}</p>}{voicePanel}
          {sessionUsable&&sessionView?.choices.filter(c=>c.action.kind==="review_task").map(choice=><button key="task" type="button" className={button} data-testid="private-session-task-choice" disabled={voiceBusy||cashBusy} aria-pressed={sessionChoice===choice} onClick={()=>chooseSession(choice)}>{sessionChoice===choice?sessionWords.selected:framing.next}</button>)}
          {sessionPort&&sessionSendControl}
        </section>}
        {checked.interaction.kind==="task"&&caseView?.roadmap&&<PlannerRoadmapMap roadmap={caseView.roadmap} locale={locale} context={context}/>}
        {checked.interaction.kind==="task"&&sessionUsable&&sessionView?.roadmap&&sessionCurrent.current===sessionView&&sessionView.turns.at(-1)?.turn===checked&&<PlannerProvisionalRoadmap roadmap={sessionView.roadmap} locale={locale}/>}
        {checked.interaction.kind==="task"&&sessionUsable&&sessionView&&sessionPort&&sessionCurrent.current===sessionView&&sessionPort.cashCurrent(sessionView)&&!voiceBusy&&<PlannerDatedCashReview key={checked.case_ref.snapshot_id} caseRef={checked.case_ref} locale={locale} detailsName={promptId+"-private-tools"} sanitize={sanitizeText} isCurrent={()=>live()&&sessionCurrent.current===sessionView&&sessionPort.cashCurrent(sessionView)&&!voiceBusyRef.current} previewAvailable={()=>sessionPort.canPreviewCash(sessionView)} preview={(ref,body,signal)=>checkPrivateCash(sessionView,ref,body,signal)} privateExample={`यह अलग नकद हिसाब है; AI को नया अनुरोध नहीं जाएगा। इस काल्पनिक जाँच में खाली खाने खुद भरें: हाथ में ₹2,000, ${cashDate(checked.case_ref.as_of,1)} को ₹1,800 और ${cashDate(checked.case_ref.as_of,2)} को ₹700 देने हैं। ${cashDate(checked.case_ref.as_of,4)} को ₹900 मिलने की उम्मीद है; उसे अलग रखें। बाद में आने वाला पैसा पहले की कमी पूरी नहीं कर सकता।`} />}
        {PrivateOperatingOrderClose&&sessionOperatingReady&&sessionView&&<section className="planner-tool space-y-2 min-w-0" aria-label="अगला अलग काल्पनिक अभ्यास" data-testid="private-session-operating-practice"><p>अगला अलग अभ्यास: यह आपके AI प्लान का ऑर्डर नहीं है। इसमें बिक्री, स्टॉक या पैसा दर्ज नहीं होता।</p><Suspense fallback={null}><PrivateOperatingOrderClose key={sessionView.turns.length} locale="hi"/></Suspense></section>}
        {checked.interaction.kind==="question"&&visibleUnknowns&&<details className="planner-tool"><summary className="min-h-[48px] cursor-pointer" data-testid="planner-later-checks">{questionChecks[locale].later} ({currentUnknowns.length})</summary><p>{questionChecks[locale].note}</p>{visibleUnknowns}</details>}
        {checked.interaction.kind!=="task"&&evidenceDisclosure}
      </section>}
      {api&&caseView&&!busy&&!error&&live()&&<PlannerCaseReview key={caseView.ref.snapshot_id} view={caseView} locale={locale} busy={busy} sanitize={sanitizeText} saved={saved} cashPreview={api.previewCash} isCurrent={()=>live()&&caseCurrent.current===caseView} onEdit={editCase} onSave={saveCase} onOpenSaved={onOpenSaved?(id)=>{if(live()&&caseCurrent.current===caseView&&caseView.savedVentureId===id)onOpenSaved(id)}:undefined}/>}
      {checked?.interaction.kind==="task"&&evidenceDisclosure}
      {privatePort&&!turn&&!busy&&!error&&<section className="cf-panel planner-turn"><p>{privatePort.opening}</p><button type="button" className={button+" planner-primary"} data-testid="private-live-send" onClick={()=>void runPrivate()}>इस काल्पनिक उदाहरण पर एक जवाब जाँचें</button></section>}
      {sessionUsable&&sessionView&&sessionView.blocked!=="none"&&<p role="status" data-testid="private-session-budget">{sessionView.blocked==="attempt_budget_exhausted"?sessionWords.limit:sessionWords.noChoices}</p>}
      {sessionUsable&&sessionView&&sessionView.turns.length>0&&checked&&<details className="planner-tool break-words" data-testid="private-session-proof"><summary className="min-h-[48px] cursor-pointer font-semibold">{sessionWords.proof} ({sessionView.turns.length})</summary><p>{sessionView.attemptsUsed}/{sessionView.attemptsUsed+sessionView.attemptsRemaining} अनुरोध</p>{sessionView.turns.map((h,i)=><p key={h.turn.turn_id}>{i+1}: {h.usage.input} input + {h.usage.output} output + {h.usage.thoughts} thoughts = {h.usage.total} tokens · {h.usage.latencyMs} ms</p>)}<p>कुल: {sessionView.totals.total} tokens</p></details>}
      {sessionUsable&&sessionView&&sessionView.turns.length>1&&<details className="planner-tool" data-testid="private-session-history"><summary className="min-h-[48px] cursor-pointer">{sessionWords.history} ({sessionView.turns.length-1})</summary>{sessionView.turns.slice(0,-1).map(h=><div key={h.turn.turn_id} className="space-y-1"><p>{h.action.kind==="start"||h.action.kind==="answer"?h.action.text:""}</p><p>{h.turn.reply}</p></div>)}</details>}
      {sessionPort&&!busy&&sessionStarted.current&&["active","held"].includes(sessionPhase)&&<button type="button" className={button} data-testid="private-session-close" disabled={voiceBusy||cashBusy} onClick={()=>void closeSession()}>{sessionWords.close}</button>}
      {!turn&&composer}
    </>}
  </section>
 </div>;
}
