import {useLayoutEffect,useMemo,useRef,useState} from "react";
import "./planner-conversation.css";
import PlannerCaseReview,{PlannerRoadmapMap,plannerEntryContext} from "./PlannerCaseReview";
import {samePlannerRef,type PlannerEdit,type PlannerSave,type PlannerSaveProof} from "./planner-local-api";
import {admitOwnerReviewedEdit} from "./owner-planner-cash-review";
import {OwnerPlannerHold,type OwnerPlannerLivePort,type OwnerPlannerContractTestPort,type OwnerLiveCaseProjection} from "./planner-owner-live-api";
import {admitPlannerTurn,plannerTurnDisplaySafe,type PlannerAction,type PlannerLocale,type PlannerRequest} from "./planner-ui-contract";

const words={
 en:{title:"Your AI business helper",intro:"Tell me what you want to do. A sentence is enough.",input:"Tell me your idea, or ask or correct something",send:"Send",waiting:"Checking your next step…",stop:"Stop",notice:"Suggestions may be wrong. Check the details before saving a plan. This never makes a purchase, payment or order.",privacy:"Remove personal details before sending.",hidden:"Your conversation is hidden. Open a saved plan to continue.",retry:"Try the same request again",hold:"We could not confirm the result. Check the latest plan before trying again.",provider:"The AI could not answer this time. Your request was not applied. Retry only if you want.",stale:"The plan changed. Check its latest details first.",budget:"The current AI request limit has been reached.",authority:"AI planning is not available for this account right now.",consent:"Allow AI to process the business details you choose to send. Do not enter private identifiers.",grant:"Allow AI to process my business details",granted:"Permission granted. No AI request was sent automatically.",audience:"Adult verification is required before AI can respond. Use an approved adult account.",reload:"Check current plan",options:"Options to consider (not proof of demand)",consider:"Explore this option",task:"Check this next step",blocked:"Check before continuing",unknown:"Still to find out",evidence:"What this answer is based on",source:"Source",date:"Checked on",resumed:"Saved plan resumed. No new AI request was made.",realReply:"AI reply received. Suggestions still need review.",voice:"Type your message. Voice is not available here."},
 te:{title:"మీ AI వ్యాపార సహాయకుడు",intro:"మీరు ఏం చేయాలనుకుంటున్నారో చెప్పండి. ఒక్క వాక్యం చాలు.",input:"మీ ఆలోచన చెప్పండి లేదా ఏదైనా అడగండి, సరిచెప్పండి",send:"పంపండి",waiting:"తర్వాత ఏం చేయాలో చూస్తున్నాం…",stop:"ఆపండి",notice:"AI సూచనలు తప్పు కావచ్చు. ప్లాన్ సేవ్ చేసే ముందు వివరాలు చూసుకోండి. కొనుగోలు, చెల్లింపు, ఆర్డర్ ఆటోమేటిక్‌గా జరగవు.",privacy:"పంపేముందు వ్యక్తిగత వివరాలు తీసేయండి.",hidden:"మీ మాటలు దాచాం. కొనసాగాలంటే సేవ్ చేసిన ప్లాన్ తెరవండి.",retry:"ఇదే విషయాన్ని మళ్లీ అడగండి",hold:"ఫలితం నిర్ధారణ కాలేదు. మళ్లీ ప్రయత్నించే ముందు ఇప్పటి ప్లాన్ చూసుకోండి.",provider:"ఈసారి AI జవాబు రాలేదు. ఈ అభ్యర్థన అమలు కాలేదు. కావాలంటే మళ్లీ అడగండి.",stale:"ప్లాన్ మారింది. ముందు ఇప్పటి వివరాలు చూడండి.",budget:"ప్రస్తుత AI అభ్యర్థనల పరిమితి పూర్తైంది.",authority:"ఈ ఖాతాకు ఇప్పుడు AI ప్లాన్ సదుపాయం లేదు.",consent:"మీరు పంపే వ్యాపార వివరాలను AIకి ఇవ్వడానికి అనుమతి ఇవ్వండి. వ్యక్తిగత గుర్తింపు వివరాలు వద్దు.",grant:"నా వ్యాపార వివరాలు AIకి పంపేందుకు ఒప్పుకుంటాను",granted:"అనుమతి వచ్చింది. కొత్త AI అభ్యర్థన ఆటోమేటిక్‌గా పంపలేదు.",audience:"AI జవాబు కోసం పెద్దవారిగా నిర్ధారణ కావాలి. అనుమతి ఉన్న పెద్దవారి ఖాతా వాడండి.",reload:"ఇప్పటి ప్లాన్ చూడండి",options:"ఆలోచించాల్సిన మార్గాలు (కొనేవారు ఉన్నారనే రుజువు కాదు)",consider:"ఈ మార్గం చూద్దాం",task:"తర్వాత చేయాల్సిన పనిని చూడండి",blocked:"ముందు ఈ విషయం తెలుసుకోండి",unknown:"ఇంకా తెలుసుకోవాల్సినవి",evidence:"ఈ జవాబుకు ఆధారం",source:"సమాచారం",date:"చూసిన తేదీ",resumed:"సేవ్ చేసిన ప్లాన్ తెరిచాం. కొత్త AI అభ్యర్థన పంపలేదు.",realReply:"AI జవాబు వచ్చింది. సూచనలు ఇంకా చూసుకోవాలి.",voice:"టైప్ చేసి పంపండి. ఇక్కడ వాయిస్ లేదు."},
 hi:{title:"आपका AI कारोबार साथी",intro:"आप क्या करना चाहते हैं? एक वाक्य काफी है।",input:"अपना विचार बताएं, कोई सवाल करें या बात सुधारें",send:"भेजें",waiting:"अगला कदम देख रहे हैं…",stop:"रोकें",notice:"AI के सुझाव गलत हो सकते हैं। प्लान सेव करने से पहले जानकारी जाँचें। इससे अपने आप खरीद, भुगतान या ऑर्डर नहीं होता।",privacy:"भेजने से पहले निजी जानकारी हटा दें।",hidden:"आपकी बातचीत छिपी है। आगे बढ़ने के लिए सेव किया प्लान खोलें।",retry:"यही बात फिर पूछें",hold:"नतीजे की पुष्टि नहीं हुई। फिर कोशिश करने से पहले मौजूदा प्लान देखें।",provider:"इस बार AI का जवाब नहीं आया। आपका अनुरोध लागू नहीं हुआ। चाहें तो फिर कोशिश करें।",stale:"प्लान बदल गया है। पहले नई जानकारी देखें।",budget:"अभी AI अनुरोध की सीमा पूरी हो गई है।",authority:"इस खाते में अभी AI योजना उपलब्ध नहीं है।",consent:"कारोबार की जो जानकारी आप भेजें, उसे AI में इस्तेमाल करने की अनुमति दें। निजी पहचान की जानकारी न दें।",grant:"मेरे कारोबार की जानकारी AI को भेजने की अनुमति दें",granted:"अनुमति मिल गई। अपने आप कोई AI अनुरोध नहीं भेजा गया।",audience:"AI जवाब के लिए वयस्क की पुष्टि चाहिए। मंज़ूर वयस्क खाते का इस्तेमाल करें।",reload:"मौजूदा प्लान देखें",options:"सोचने के तरीके (माँग का सबूत नहीं)",consider:"यह तरीका देखें",task:"अगला कदम जाँचें",blocked:"आगे बढ़ने से पहले जाँच करें",unknown:"अभी पता करना है",evidence:"इस जवाब का आधार",source:"स्रोत",date:"जाँच की तारीख़",resumed:"सेव किया प्लान खुला है। कोई नया AI अनुरोध नहीं भेजा गया।",realReply:"AI का जवाब मिला। सुझाव अभी जाँचें।",voice:"लिखकर भेजें। यहाँ बोलने की सुविधा नहीं है।"}
} as const;
const actionClass="planner-action min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-3 text-start font-semibold whitespace-normal break-words text-ink";
type Attempt=Readonly<{previous:OwnerLiveCaseProjection|null;action:PlannerAction;locale:PlannerLocale}>;
type Hold=OwnerPlannerHold["kind"];
type Props={locale:PlannerLocale;port:OwnerPlannerLivePort|OwnerPlannerContractTestPort;hideAmounts:boolean;sanitizeText:(value:string)=>string;initialCaseView?:OwnerLiveCaseProjection|null;initialCaseSource?:"resume"|"continuity";onOpenSaved?:(id:string)=>void};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const displaySafe=(v:OwnerLiveCaseProjection,sanitize:(v:string)=>string)=>v.status==="active"&&samePlannerRef(v.ref,v.turn.case_ref)&&plannerTurnDisplaySafe(v.turn,sanitize);
const positive=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
/** C1's admitted text-turn contract may withdraw prior financing permission when
 * a founder discusses or refuses borrowing. Never admit new financing authority,
 * altered money, or any other confirmed-fact change through a model turn. */
function preservesReviewedFacts(before:OwnerLiveCaseProjection|null,after:OwnerLiveCaseProjection,action:PlannerAction){
 const prior=before?.facts.filter(f=>f.provenance==="founder_confirmed_edit")??[],next=after.facts.filter(f=>f.provenance==="founder_confirmed_edit");
 if(same(prior,next))return true;
 if(action.kind!=="message"&&action.kind!=="answer")return false;
 return prior.some(f=>f.field==="financing_requested")&&!next.some(f=>f.field==="financing_requested")&&same(prior.filter(f=>f.field!=="financing_requested"),next);
}

/** Real owner UI consumes only the separately admitted owner-live port.
 * No fixture, private-session choice, raw provider output, or financial write. */
export default function OwnerPlannerConversationSurface({locale,port,hideAmounts,sanitizeText,initialCaseView,initialCaseSource,onOpenSaved}:Props){
 const w=words[locale],currentScope=port.isCurrent(),contractTest=port.mode==="owner_contract_test";
 const fixtureWords=({en:{title:"Business helper — synthetic test",notice:"Disposable test records and injected sample replies only. No live AI or real business actions.",reply:"Sample model reply — not live AI"},te:{title:"వ్యాపార సహాయకుడు — నమూనా పరీక్ష",notice:"ఊహించిన పరీక్ష లెక్కలు, నమూనా జవాబులు మాత్రమే. నిజమైన AI లేదా వ్యాపార చర్యలు లేవు.",reply:"నమూనా జవాబు — నిజమైన AI కాదు"},hi:{title:"कारोबार साथी — काल्पनिक टेस्ट",notice:"सिर्फ अस्थायी टेस्ट रिकॉर्ड और नमूना जवाब। असली AI या कारोबार की कार्रवाई नहीं।",reply:"नमूना जवाब — असली AI नहीं"}})[locale];
 const scope=useMemo(()=>({}),[port,port.owner_id,port.session_generation,port.snapshot_day,currentScope,hideAmounts,initialCaseView,initialCaseSource]);
 const active=useRef<object|null>(null),language=useRef(locale),seen=useRef(new Set<string>());
 const request=useRef<AbortController|null>(null),caseRef=useRef<OwnerLiveCaseProjection|null>(null),draftRef=useRef(""),attempt=useRef<Attempt|null>(null),reloadRef=useRef<string|null>(null);
 const consumedResume=useRef<{seed:OwnerLiveCaseProjection;scope:object}|null>(null);
 const holdCurrent=useRef<Hold|null>(null);
 const [view,setView]=useState<OwnerLiveCaseProjection|null>(null),[draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[hold,setHold]=useState<Hold|null>(null),[privateText,setPrivateText]=useState(false),[saved,setSaved]=useState<PlannerSaveProof|null>(null),[reloadId,setReloadId]=useState<string|null>(null),[proof,setProof]=useState<"resume"|"restored"|"live"|null>(null),[granted,setGranted]=useState(false);
 const holdNow=(kind:Hold|null)=>{holdCurrent.current=kind;setHold(kind)};
 const install=(v:OwnerLiveCaseProjection,p:"resume"|"restored"|"live"|null)=>{
   caseRef.current=v;setView(v);draftRef.current="";setDraft("");attempt.current=null;reloadRef.current=null;setReloadId(null);holdNow(null);setSaved(null);setProof(p);setPrivateText(false);
   seen.current.add(v.turn.turn_id);seen.current.add("snapshot:"+v.ref.snapshot_id);
 };
 useLayoutEffect(()=>{language.current=locale},[locale]);
 useLayoutEffect(()=>{
   active.current=scope;caseRef.current=null;draftRef.current="";attempt.current=null;reloadRef.current=null;seen.current.clear();
   setView(null);setDraft("");setBusy(false);holdNow(null);setPrivateText(false);setSaved(null);setReloadId(null);setProof(null);setGranted(false);
   if(initialCaseView&&!hideAmounts&&currentScope&&port.currentCase()===initialCaseView&&(initialCaseView.savedVentureId?positive(initialCaseView.savedVentureRevision):initialCaseView.savedVentureRevision===null)&&displaySafe(initialCaseView,sanitizeText)&&(!consumedResume.current||consumedResume.current.seed!==initialCaseView||consumedResume.current.scope===scope)){
      consumedResume.current={seed:initialCaseView,scope};install(initialCaseView,initialCaseSource==="resume"&&initialCaseView.savedVentureId?"resume":"restored");
   }
   return()=>{active.current=null;request.current?.abort();request.current=null;caseRef.current=null;draftRef.current="";attempt.current=null;reloadRef.current=null;seen.current.clear()};
 },[scope]);
 const live=()=>active.current===scope&&!hideAmounts&&port.isCurrent();
 const act=()=>live()&&language.current===locale;
 const start=()=>{if(!act()||request.current)return null;const c=new AbortController();request.current=c;setBusy(true);holdNow(null);setPrivateText(false);setGranted(false);return c};
 const valid=(c:AbortController,expected:OwnerLiveCaseProjection|null)=>live()&&request.current===c&&!c.signal.aborted&&caseRef.current===expected;
 const finish=(c:AbortController)=>{if(request.current===c){request.current=null;if(active.current===scope)setBusy(false)}};
 const errorKind=(error:unknown):Hold=>error instanceof OwnerPlannerHold?error.kind:"uncertain";
 function allowReload(id:string|null){reloadRef.current=id;setReloadId(id)}
 async function send(a:Attempt,retry=false){
  if(caseRef.current!==a.previous||!act()||request.current||(!retry&&holdCurrent.current!==null)||(retry&&(holdCurrent.current!=="retryable"||attempt.current!==a)))return;
  const c=start();if(!c)return;attempt.current=a;allowReload(a.previous?.ref.case_id??null);
  try{
   const body:PlannerRequest={version:"founder-planner-ui-v1",locale:a.locale,case_ref:a.previous?.ref??null,action:a.action};
   const raw=await port.request(body,c.signal);if(!valid(c,a.previous))return;
   const next=admitPlannerTurn(raw,a.locale,a.previous?.turn??null,seen.current,port.snapshot_day);
   if(!next||!plannerTurnDisplaySafe(next,sanitizeText)||next.case_ref.revision!==(a.previous?.ref.revision??0)+1)throw new OwnerPlannerHold("uncertain");
   allowReload(next.case_ref.case_id);
   // The dedicated owner port already performed the authoritative readback and final owner fence.
   // Use its exact admitted projection; never dispatch a redundant full read or trust the raw turn alone.
   const detail=port.currentCase();if(!valid(c,a.previous))return;
   if(!detail||!displaySafe(detail,sanitizeText)||!samePlannerRef(detail.ref,next.case_ref)||!same(detail.turn,next)||detail.savedVentureId!==(a.previous?.savedVentureId??null)||detail.savedVentureRevision!==(a.previous?.savedVentureRevision??null)||!same(detail.attachedCash,a.previous?.attachedCash??null)||!preservesReviewedFacts(a.previous,detail,a.action)||a.previous&&(detail.category!==a.previous.category||detail.entryMode!==a.previous.entryMode))throw new OwnerPlannerHold("uncertain");
   install(detail,"live");
  }catch(e){if(valid(c,a.previous))holdNow(errorKind(e))}finally{finish(c)}
 }
 function submit(e:React.FormEvent){
   e.preventDefault();if(!act()||request.current||holdCurrent.current||caseRef.current!==view||draftRef.current!==draft)return;
   const value=draft.trim();if(!value||Array.from(value).length>600)return;
   if(sanitizeText(value)!==value||/[\p{Cc}\p{Cf}]/u.test(value)){setPrivateText(true);return;}
   const action:PlannerAction=!view?{kind:"start",text:value}:view.turn.interaction.kind==="question"?{kind:"answer",question_id:view.turn.interaction.id,text:value}:{kind:"message",text:value};
   void send({previous:view,action,locale});
 }
 function actOn(action:PlannerAction,expected:OwnerLiveCaseProjection){if(caseRef.current===expected&&act()&&!holdCurrent.current)void send({previous:expected,action,locale})}
 async function reload(){
  const id=reloadRef.current,expect=caseRef.current;if(!id||!act()||request.current||!holdCurrent.current||["consent","audience","authority","budget"].includes(holdCurrent.current))return;const c=start();if(!c)return;
  try{const next=await port.readCase(id,c.signal,attempt.current?.locale??expect?.turn.locale);if(!valid(c,expect))return;
    if(!displaySafe(next,sanitizeText)||next.ref.case_id!==id||expect&&(next.ref.revision<expect.ref.revision||next.ref.revision===expect.ref.revision&&(!samePlannerRef(next.ref,expect.ref)||!same(next.turn,expect.turn))||next.savedVentureId!==expect.savedVentureId&&expect.savedVentureId!==null))throw new OwnerPlannerHold("uncertain");
    install(next,"restored");
  }catch(e){if(valid(c,expect))holdNow(errorKind(e))}finally{finish(c)}
 }
 async function grant(){
  const expect=caseRef.current;if(contractTest||holdCurrent.current!=="consent")return;const c=start();if(!c)return;
  try{await port.grantConsent(c.signal);if(valid(c,expect)){setGranted(true);holdNow(attempt.current?"retryable":"uncertain")}}
  catch(e){if(valid(c,expect))holdNow(errorKind(e))}finally{finish(c)}
 }
 async function edit(expected:OwnerLiveCaseProjection,body:PlannerEdit){
   if(caseRef.current!==expected||holdCurrent.current||body.expected_revision!==expected.ref.revision||body.expected_snapshot_id!==expected.ref.snapshot_id||body.expected_as_of!==expected.ref.as_of)return;const c=start();if(!c)return;allowReload(expected.ref.case_id);
   try{const after=await port.editCase(expected.ref.case_id,body,c.signal);if(!valid(c,expected))return;
    if(!displaySafe(after,sanitizeText)||!admitOwnerReviewedEdit(expected,after,body)||after.savedVentureRevision!==expected.savedVentureRevision)throw new OwnerPlannerHold("uncertain");
    install(after,null)
   }catch(e){if(valid(c,expected))holdNow(errorKind(e))}finally{finish(c)}
 }
 async function save(expected:OwnerLiveCaseProjection,body:PlannerSave){
   const linking=!!expected.savedVentureId;
   if(caseRef.current!==expected||holdCurrent.current||saved||body.founder_confirmed!==true||!body.operation_id||body.expected_revision!==expected.ref.revision||body.expected_snapshot_id!==expected.ref.snapshot_id||body.expected_as_of!==expected.ref.as_of||!expected.roadmap||expected.roadmap.stale||expected.turn.interaction.kind!=="task"||expected.turn.interaction.task.status!=="ready_to_review")return;
   if(linking?(body.link_existing_venture_id!==expected.savedVentureId||!positive(expected.savedVentureRevision)||body.expected_venture_case_revision!==expected.savedVentureRevision):(body.link_existing_venture_id!=null||body.expected_venture_case_revision!=null))return;
   const c=start();if(!c)return;allowReload(expected.ref.case_id);
   try{const result=await port.saveCase(expected.ref.case_id,body,c.signal);if(!valid(c,expected))return;
    const {proof:receipt,detail:after}=result;
    if(!displaySafe(after,sanitizeText)||!samePlannerRef(after.ref,expected.ref)||!same(after.turn,expected.turn)||!same(after.facts,expected.facts)||!same(after.roadmap,expected.roadmap)||after.savedVentureId!==receipt.ventureId||after.savedVentureRevision!==receipt.ventureRevision||linking&&receipt.ventureId!==expected.savedVentureId)throw new OwnerPlannerHold("uncertain");
    install(after,null);setSaved(receipt)
   }catch(e){if(valid(c,expected))holdNow(errorKind(e))}finally{finish(c)}
 }
 const displayedRequest=request.current,displayedAttempt=attempt.current;
 const shown=view&&!busy&&!hold&&live()&&view.status==="active"?view:null;
 const heading=useRef<HTMLHeadingElement>(null);
 useLayoutEffect(()=>{if(shown&&!saved)heading.current?.focus()},[shown,saved]);
 if(port.mode!=="owner_live_api"&&!contractTest||hideAmounts||!currentScope)return <p role="status" data-testid="planner-hidden">{w.hidden}</p>;
 const holdText=hold==="retryable"?w.provider:hold==="consent"?w.consent:hold==="audience"?w.audience:hold==="stale"?w.stale:hold==="budget"?w.budget:hold==="authority"?w.authority:w.hold;
 return <div className="planner-conversation-shell" data-testid={contractTest?"planner-owner-contract-test":"planner-owner-live"}><section className="planner-conversation">
  <header className="planner-header"><h1 data-testid="planner-context-title">{contractTest?fixtureWords.title:w.title}</h1><p>{contractTest?fixtureWords.notice:w.notice}</p></header>
  {busy&&<section><p role="status" data-testid="planner-waiting">{w.waiting}</p><button className={actionClass} data-testid="planner-stop" type="button" onClick={()=>{if(act()&&displayedRequest&&request.current===displayedRequest){displayedRequest.abort();request.current=null;setBusy(false);holdNow("uncertain")}}}>{w.stop}</button></section>}
  {!busy&&hold&&<section className="cf-panel planner-error" role="alert"><p>{granted?w.granted:holdText}</p>
   {hold==="consent"&&!contractTest&&<button type="button" className={actionClass} data-testid="planner-consent-grant" onClick={()=>void grant()}>{w.grant}</button>}
   {hold==="retryable"&&displayedAttempt&&<button type="button" className={actionClass} data-testid="planner-retry" onClick={()=>{if(attempt.current===displayedAttempt&&act())void send(displayedAttempt,true)}}>{w.retry}</button>}
   {reloadId&&hold!=="consent"&&hold!=="audience"&&hold!=="authority"&&hold!=="budget"&&<button type="button" className={actionClass} data-testid="planner-reload-case" onClick={()=>void reload()}>{w.reload}</button>}
  </section>}
  {shown&&<section className="planner-turn" data-testid="planner-current-turn">
   {shown.turn.locale!==locale&&<p role="status" data-testid="planner-language-continuity">{({en:"Your earlier reply stays here. Send your next message to continue in English.",te:"ముందు వచ్చిన జవాబు అలాగే ఉంటుంది. తెలుగులో కొనసాగాలంటే మీ తర్వాతి సందేశం పంపండి.",hi:"पिछला जवाब वैसा ही दिख रहा है। हिंदी में आगे बढ़ने के लिए अपना अगला संदेश भेजें।"})[locale]}</p>}
   {proof==="resume"&&<p role="status" data-testid="planner-owner-resumed">{w.resumed}</p>}
   {proof==="restored"&&<p role="status" data-testid="planner-owner-restored">{({en:"Your conversation is open again. No new AI request was made.",te:"మీ మాటలు మళ్లీ తెరిచాం. కొత్త AI అభ్యర్థన పంపలేదు.",hi:"आपकी बातचीत फिर खुल गई है। कोई नया AI अनुरोध नहीं भेजा गया।"})[locale]}</p>}
   {proof==="live"&&<p data-testid={contractTest?"planner-owner-contract-reply":"planner-owner-live-reply"}>{contractTest?fixtureWords.reply:w.realReply}</p>}
   <h2 tabIndex={-1} ref={heading} data-testid={shown.turn.interaction.kind==="question"&&shown.turn.interaction.text===shown.turn.reply?"planner-question":"planner-reply"}>{shown.turn.reply}</h2>
   {shown.turn.interaction.kind==="question"&&shown.turn.interaction.text!==shown.turn.reply&&<p data-testid="planner-question">{shown.turn.interaction.text}</p>}
   {shown.turn.interaction.kind==="options"&&<section className="planner-options" data-testid="planner-options" aria-label={w.options}>{shown.turn.interaction.options.map(o=><article className="planner-option" data-testid="planner-hypothesis" key={o.id}><h3>{o.title}</h3><p>{o.reason}</p>{o.unknowns.length>0&&<p>{w.unknown}: {o.unknowns.join(" · ")}</p>}<button className={actionClass} type="button" data-testid={"planner-consider-"+o.id} aria-label={w.consider+": "+o.title} onClick={()=>actOn({kind:"consider",hypothesis_id:o.id},shown)}>{w.consider}</button></article>)}</section>}
   {shown.turn.interaction.kind==="task"&&<section className="planner-task" data-testid="planner-next-task"><h3>{shown.turn.interaction.task.title}</h3>{shown.turn.interaction.task.status==="blocked"&&<strong>{w.blocked}</strong>}<p>{shown.turn.interaction.task.reason}</p>{shown.turn.interaction.task.unknowns.length>0&&<p>{w.unknown}: {shown.turn.interaction.task.unknowns.join(" · ")}</p>}<button className={actionClass} type="button" data-testid="planner-review-task" onClick={()=>{if(shown.turn.interaction.kind==="task")actOn({kind:"review_task",task_id:shown.turn.interaction.task.id},shown)}}>{w.task}</button></section>}
   {shown.turn.unknowns.length>0&&<p>{w.unknown}: {shown.turn.unknowns.join(" · ")}</p>}
   {shown.turn.evidence.length>0&&<details className="planner-tool"><summary>{w.evidence}</summary>{shown.turn.evidence.map(item=><div key={item.id}><p><strong>{({en:{founder_reported:"You told us",reviewed_source:"Reviewed source",unknown:"Not verified"},te:{founder_reported:"మీరు చెప్పినది",reviewed_source:"చూసిన మూల సమాచారం",unknown:"నిర్ధారణ కాలేదు"},hi:{founder_reported:"आपने बताया",reviewed_source:"जाँचा गया स्रोत",unknown:"पुष्टि नहीं"}})[locale][item.status]}:</strong> {item.label}</p>{item.source_ref&&<p>{w.source}: {item.source_ref}</p>}{item.checked_on&&<p>{w.date}: {item.checked_on}</p>}</div>)}</details>}
   {shown.roadmap&&<PlannerRoadmapMap roadmap={shown.roadmap} locale={locale} context={plannerEntryContext(shown)}/>}
  </section>}
  {!busy&&!hold&&(!view||shown)&&<section className="cf-composer planner-composer" data-testid="cofounder-composer" data-voice-available="false">
   {!view&&<p>{w.intro}</p>}
   <form className="cf-type" onSubmit={submit}><input data-testid="cofounder-text-input" type="text" autoComplete="off" value={draft} maxLength={600} aria-label={w.input} placeholder={w.input} enterKeyHint="send" onChange={e=>{if(act()&&caseRef.current===view&&!request.current){draftRef.current=e.target.value;setDraft(e.target.value);setPrivateText(false)}}}/><button type="submit" className="cf-icon planner-primary min-h-[48px] min-w-[48px]" data-testid="cofounder-send-btn" disabled={!draft.trim()}>{w.send}</button></form>
   <p className="planner-typed-note">{w.voice}</p>{privateText&&<p role="alert">{w.privacy}</p>}
  </section>}
  {shown&&<PlannerCaseReview key={shown.ref.snapshot_id+":"+locale} view={shown} ownerView={shown} ownerCashReview ownerCashAtomicOnly={!contractTest} locale={locale} busy={busy} sanitize={sanitizeText} saved={saved} isCurrent={()=>act()&&caseRef.current===shown&&!request.current} cashPreview={port.previewCash} onEdit={(expected,body)=>{if(expected===shown)void edit(shown,body)}} onSave={(expected,body)=>{if(expected===shown)void save(shown,body)}} onOpenSaved={onOpenSaved?(id)=>{if(act()&&caseRef.current===shown&&shown.savedVentureId===id)onOpenSaved(id)}:undefined}/>}
 </section></div>
}
