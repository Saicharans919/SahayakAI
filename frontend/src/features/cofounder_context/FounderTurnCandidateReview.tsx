import {useCashBridge,cashWord} from "./PrivateCashBridge";
import {reviewHeldCash,type HeldCashSource} from "./reviewedServiceCash";
import {useLayoutEffect,useMemo,useRef,useState} from "react";
import {localFounderTurnReviewer,type FounderTurnCheck,type FounderTurnItem,type FounderTurnLease,type FounderTurnReadback,type FounderTurnPrompt,type ClaimKind,type ClaimRole} from "./founderTurnReview";
import {useTimeBridge,timeWord} from "./PrivateTimeBridge";
import {reviewAvailability,type AvailabilitySource} from "./reviewedAvailability";
import type {LocalComposerReviewScope} from "./LocalContextReview";
import type {Mark,ReviewLanguage} from "./review";
import {apiClient} from "../../api/client";
import {selectedInterpretationClause,interpretationDescriptor,localInterpretationEnvelope,type SelectedClause,type InterpretationDescriptor} from "./founderTurnInterpretation";

type Request = NonNullable<ReturnType<typeof localFounderTurnReviewer.request>>;
export type FounderTurnCandidateSupplier = (request: Request,signal: AbortSignal) => unknown | Promise<unknown>;
// This accessor remains fixture-only. The separately gated route is below;
 // a local supplier is never silently replaced by a provider.
export function getFounderTurnCandidateSupplier(): FounderTurnCandidateSupplier | undefined { return undefined; }

const rolesByKind: Record<ClaimKind,readonly ClaimRole[]> = {
  money:["budget_cap","available_cash","cost_quote","receivable","expected_revenue","unknown"],
  place:["work","source","sell","delivery","unknown"],
  skill:["skill","education","experience","unknown"],
  time:["available_time","required_time","deadline","unknown"],
  asset:["tool","material","help","unknown"],
  customer:["current_customer","potential_customer","buyer_observation","unknown"],
  idea:["business_idea","unknown"],
};
type Words = {open:string;close:string;help:string;waiting:string;held:string;needsMark:string;suggested:string;
  markAgain:string; role:string;meaning:string;choose:string; own:string;notOwn:string;affirm:string;review:string;
  timeUnit:string;minutes:string;hours:string;readback:string;boundary:string;rememberOld:string;oldRemembered:string;
  clearOld:string;replacement:string;replacementNeed:string};
const words:Record<ReviewLanguage,Words>={
 en:{open:"Check candidate meaning privately",close:"Close candidate check",
  help:"These are possible readings, not facts. Only review words you actually marked. No model is connected; nothing is sent, saved or applied.",
  waiting:"Checking the local candidate.",held:"These details need your own clarification. Nothing was confirmed.",
  needsMark:"Mark these words yourself in your message, then open a fresh check.",suggested:"Possible reading (not confirmed)",
  markAgain:"To review different words, mark them in your message and open a fresh check.",
  role:"What do these words refer to?",meaning:"Are these your own current words?",choose:"Choose one",
  own:"My own current detail",notOwn:"Not current or not sure",affirm:"I checked the marked words and this is what I mean.",
  review:"Review this one detail",timeUnit:"What unit did you mean?",minutes:"Minutes",hours:"Hours",
  readback:"Your private readback",boundary:"Your own note, not verified evidence. No action was authorized or taken.",
  rememberOld:"These marked words are the old detail",oldRemembered:"Old words marked. Now mark the replacement and open a fresh check.",
  clearOld:"Forget the old mark",replacement:"These new words replace the old words I marked.",
  replacementNeed:"First mark the old words yourself and keep the old mark, then mark the new words and reopen."},
 te:{open:"అర్థం ఊహను ప్రైవేట్‌గా చూసుకోండి",close:"ఈ తనిఖీ మూసేయండి",
  help:"ఇవి సాధ్యమైన అర్థాలు మాత్రమే. మీరు గుర్తించిన మాటలనే చూసుకోండి. మోడల్ లేదు. ఏదీ పంపలేదు, దాచలేదు, అమలు చేయలేదు.",
  waiting:"స్థానిక అర్థాన్ని చూస్తున్నాం.",held:"ఈ వివరాలను మీరే స్పష్టం చేయాలి. ఏదీ నిర్ధారించలేదు.",
  needsMark:"ఈ మాటలను మీ సందేశంలో మీరే గుర్తించి, మళ్లీ తనిఖీ తెరవండి.",suggested:"సాధ్యమైన అర్థం (నిర్ధారణ కాలేదు)",
  markAgain:"వేరే మాటలు చూడాలంటే వాటిని గుర్తించి కొత్త తనిఖీ తెరవండి.",
  role:"ఈ మాటలు దేనికి సంబంధించినవి?",meaning:"ఇది మీ ప్రస్తుత వివరమేనా?",choose:"ఒకటి ఎంచుకోండి",
  own:"నా ప్రస్తుత వివరమే",notOwn:"ప్రస్తుతం కాదు లేదా తెలియదు",affirm:"గుర్తించిన మాటలను చూసాను. నా అర్థం ఇదే.",
  review:"ఈ ఒక్క వివరాన్ని చూసుకోండి",timeUnit:"మీరు ఏ యూనిట్ అన్నారు?",minutes:"నిమిషాలు",hours:"గంటలు",
  readback:"మీ ప్రైవేట్ వివరం",boundary:"ఇది మీ సొంత గమనిక, ధృవీకరించిన ఆధారం కాదు. ఏ చర్య జరగలేదు.",
  rememberOld:"గుర్తించిన మాటలు పాత వివరమే",oldRemembered:"పాత మాటలు గుర్తించారు. కొత్త మాటలు గుర్తించి మళ్లీ తెరవండి.",
  clearOld:"పాత గుర్తును తీసేయండి",replacement:"ఈ కొత్త మాటలు నేను గుర్తించిన పాత మాటలకు బదులు.",
  replacementNeed:"ముందు పాత మాటలను మీరే గుర్తించి ఉంచండి. తర్వాత కొత్త మాటలు గుర్తించి మళ్లీ తెరవండి."},
 hi:{open:"संभावित मतलब निजी तौर पर जाँचें",close:"यह जाँच बंद करें",
  help:"ये सिर्फ संभावित मतलब हैं। अपने चुने हुए शब्द ही जाँचें। कोई मॉडल जुड़ा नहीं है। कुछ भेजा, सहेजा या लागू नहीं किया गया।",
  waiting:"स्थानीय सुझाव जाँच रहे हैं।",held:"इस बात को आप ही साफ करें। कुछ पक्का नहीं हुआ।",
  needsMark:"संदेश में ये शब्द खुद चुनें, फिर नई जाँच खोलें।",suggested:"संभावित मतलब (पक्का नहीं)",
  markAgain:"दूसरे शब्द जाँचने हैं तो उन्हें खुद चुनकर नई जाँच खोलें।",
  role:"ये शब्द किस बारे में हैं?",meaning:"क्या यह आपकी अपनी मौजूदा बात है?",choose:"एक चुनें",
  own:"मेरी अपनी मौजूदा बात",notOwn:"अभी की बात नहीं / पता नहीं",affirm:"मैंने चुने हुए शब्द पढ़े, मेरा मतलब यही है।",
  review:"सिर्फ यह बात जाँचें",timeUnit:"आपने किस इकाई में कहा?",minutes:"मिनट",hours:"घंटे",
  readback:"आपकी निजी बात",boundary:"यह आपका नोट है, जाँचा हुआ सबूत नहीं। कोई काम नहीं किया गया।",
  rememberOld:"ये चुने हुए शब्द पुरानी बात हैं",oldRemembered:"पुराने शब्द चुने। अब नए शब्द चुनकर नई जाँच खोलें।",
  clearOld:"पुराना चुनाव भूलें",replacement:"ये नए शब्द मेरे चुने पुराने शब्दों की जगह हैं।",
  replacementNeed:"पहले पुराने शब्द खुद चुनकर रखें, फिर नए शब्द चुनकर नई जाँच खोलें।"},
};
const asks:Record<ReviewLanguage,Record<FounderTurnPrompt,string>>={
 en:{oneDetail:"Which one detail would you like to check?",businessLink:"How does this relate to your business?",markWords:"Which exact words did you mean?",
  role:"What role do those words refer to?",ownMeaning:"Is this your own current detail?",place:"Can you mark just the area name?",rupees:"Can you mark the whole exact rupee amount?",
  replacement:"Which marked words replace the old detail?",skill:"Which skill, education or experience did you mean?",time:"What duration and unit did you mean?",
  assets:"Which tool, material or help do you have?",customer:"What did you mean about the buyer?",intent:"What are you trying to check?"},
 te:{oneDetail:"ఏ ఒక్క వివరాన్ని చూడాలనుకుంటున్నారు?",businessLink:"ఇది మీ వ్యాపారానికి ఎలా సంబంధించినది?",markWords:"మీరు ఏ మాటలు అన్నారు?",
  role:"ఆ మాటలు దేనికి సంబంధించినవి?",ownMeaning:"ఇది మీ ప్రస్తుత వివరమేనా?",place:"ప్రాంతం పేరు మాత్రమే గుర్తిస్తారా?",rupees:"రూపాయల మొత్తం పూర్తిగా గుర్తిస్తారా?",
  replacement:"పాత వివరానికి ఏ కొత్త మాటలు బదులు?",skill:"ఏ నైపుణ్యం, చదువు లేదా అనుభవం అన్నారు?",time:"ఎంత సమయం, ఏ యూనిట్ అన్నారు?",
  assets:"ఏ పరికరం, సరుకు లేదా సాయం మీకు ఉంది?",customer:"కొనేవారి గురించి ఏమన్నారు?",intent:"మీరు ఏది చూడాలనుకుంటున్నారు?"},
 hi:{oneDetail:"कौन सी एक बात जाँचना चाहते हैं?",businessLink:"यह आपके कारोबार से कैसे जुड़ता है?",markWords:"आपका मतलब किन शब्दों से था?",
  role:"ये शब्द किस बारे में हैं?",ownMeaning:"क्या यह आपकी अपनी मौजूदा बात है?",place:"सिर्फ इलाके का नाम चुन सकते हैं?",rupees:"रुपये की पूरी सही रकम चुन सकते हैं?",
  replacement:"पुरानी बात की जगह कौन से चुने शब्द हैं?",skill:"कौन सा हुनर, पढ़ाई या अनुभव कहा?",time:"कितना समय और किस इकाई में कहा?",
  assets:"कौन सा औजार, सामान या मदद आपके पास है?",customer:"खरीदार के बारे में क्या कहा?",intent:"आप क्या जाँचना चाहते हैं?"},
};
const roleNames:Record<ReviewLanguage,Record<ClaimRole,string>>={
 en:{budget_cap:"Spending limit",available_cash:"Cash now",cost_quote:"Cost quote",receivable:"Money owed to me",expected_revenue:"Expected sales money",
  work:"Work area",source:"Supply area",sell:"Selling area",delivery:"Delivery area",skill:"Skill",education:"Education",experience:"Experience",
  available_time:"Time available",required_time:"Time needed",deadline:"Deadline",tool:"Tool",material:"Material",help:"Help available",
  current_customer:"Current customer",potential_customer:"Possible customer",buyer_observation:"Buyer observation",business_idea:"Business idea",unknown:"Not sure"},
 te:{budget_cap:"ఖర్చు పరిమితి",available_cash:"ఇప్పుడున్న డబ్బు",cost_quote:"చెప్పిన ఖర్చు",receivable:"నాకు రావాల్సిన డబ్బు",expected_revenue:"అనుకున్న అమ్మకాల డబ్బు",
  work:"పని చేసే ప్రాంతం",source:"సరుకు తెచ్చే ప్రాంతం",sell:"అమ్మే ప్రాంతం",delivery:"అందించే ప్రాంతం",skill:"నైపుణ్యం",education:"చదువు",experience:"అనుభవం",
  available_time:"ఉన్న సమయం",required_time:"కావాల్సిన సమయం",deadline:"గడువు",tool:"పరికరం",material:"సరుకు",help:"దొరికే సాయం",
  current_customer:"ఇప్పటి కస్టమర్",potential_customer:"కావచ్చిన కస్టమర్",buyer_observation:"కొనేవారి గమనిక",business_idea:"వ్యాపార ఆలోచన",unknown:"తెలియదు"},
 hi:{budget_cap:"खर्च की सीमा",available_cash:"अभी का पैसा",cost_quote:"बताया गया खर्च",receivable:"मुझे मिलने वाला पैसा",expected_revenue:"बिक्री से उम्मीद का पैसा",
  work:"काम का इलाका",source:"सामान लेने का इलाका",sell:"बेचने का इलाका",delivery:"पहुँचाने का इलाका",skill:"हुनर",education:"पढ़ाई",experience:"अनुभव",
  available_time:"मौजूद समय",required_time:"चाहिए समय",deadline:"आखिरी समय",tool:"औजार",material:"सामान",help:"मदद",
  current_customer:"मौजूदा ग्राहक",potential_customer:"संभावित ग्राहक",buyer_observation:"खरीदार की देखी बात",business_idea:"कारोबार का विचार",unknown:"पता नहीं"},
};


const networkWords:Record<ReviewLanguage,{open:string;help:string;selected:string;purpose:string;send:string;manual:string;waiting:string}>={
  en:{open:"Check a selected clause",help:"Optional interpretation. Only the exact words you mark can be sent, and only after you explicitly choose to send them. Suggestions are not verified facts.",selected:"Only these marked words will be sent",purpose:"Purpose: suggest possible meanings for these founder words",send:"Agree and send these words only",manual:"This optional check is not available for these words. Use the private manual check above; nothing will be applied.",waiting:"Checking availability or the words you agreed to send."},
  te:{open:"మీరు ఎంచుకున్న మాటలు చెక్ చేయండి",help:"ఇది ఐచ్ఛికం. మీరు గుర్తు పెట్టిన మాటలు మాత్రమే, మీరు స్పష్టంగా పంపడానికి ఒప్పుకున్నాక పంపుతాం. సూచనలు నిర్ధారించిన నిజాలు కావు.",selected:"మీరు గుర్తు పెట్టిన ఈ మాటలు మాత్రమే పంపుతాం",purpose:"ఉద్దేశం: ఈ మాటలకు సాధ్యమైన అర్థాలు సూచించడం",send:"ఒప్పుకుంటున్నాను, ఈ మాటలు మాత్రమే పంపండి",manual:"ఈ మాటలకు ఐచ్ఛిక చెక్ అందుబాటులో లేదు. పైన మీరే అర్థం ఎంచుకునే చెక్ వాడండి; ఏదీ అమలు చేయం.",waiting:"అందుబాటులో ఉందో లేదా మీరు పంపడానికి ఒప్పుకున్న మాటలను చెక్ చేస్తున్నాం."},
  hi:{open:"चुने हुए शब्द जाँचें",help:"यह वैकल्पिक है। आपके चुने हुए शब्द ही, आपकी अलग सहमति के बाद भेजे जा सकते हैं। सुझाव पक्के तथ्य नहीं हैं।",selected:"सिर्फ ये चुने हुए शब्द भेजे जाएँगे",purpose:"उद्देश्य: इन शब्दों के संभावित मतलब सुझाना",send:"सहमति है, सिर्फ ये शब्द भेजें",manual:"इन शब्दों के लिए वैकल्पिक जाँच उपलब्ध नहीं है। ऊपर खुद मतलब चुनने वाली निजी जाँच इस्तेमाल करें; कुछ लागू नहीं होगा।",waiting:"उपलब्धता या आपकी सहमति वाले शब्दों की जाँच हो रही है।"}
};
type ReviewResult = ReturnType<typeof localFounderTurnReviewer.confirm>;
type Choice = Readonly<{role:ClaimRole|"";meaning:""|"ownCurrent"|"notCurrent";affirmed:boolean;
  unit:""|"minutes"|"hours";replacementAffirmed:boolean;result:ReviewResult|null}>;
type Visit = Readonly<{token:object;controller:AbortController;lease:FounderTurnLease|null;mark:Mark|null;scope:LocalComposerReviewScope}>;
type NetworkStage=Readonly<{clause:SelectedClause;descriptor:InterpretationDescriptor;phase:"ready"|"queued"|"sending"}>;
type Panel = Readonly<{visit:Visit;check:FounderTurnCheck|null;choices:readonly Choice[];network?:NetworkStage;manual?:boolean}>;
type OldMark = Readonly<{scope:LocalComposerReviewScope;mark:Mark}>;
const emptyChoice=():Choice=>({role:"",meaning:"",affirmed:false,unit:"",replacementAffirmed:false,result:null});
const sameMark=(a:Mark|null,b:Mark|null)=>a===null || b===null ? a===b : a.start===b.start && a.end===b.end;
const offset=(m:Mark):Mark=>Object.freeze({start:m.start,end:m.end});
const localValue=(result:FounderTurnReadback,w:Words):string|null=>{
  if (!result.value) return null;
  if ("paise" in result.value) {
    const p=result.value.paise;
    return Number.isSafeInteger(p) && p>=0 ? "₹"+String(Math.floor(p/100))+"."+String(p%100).padStart(2,"0") : null;
  }
  return Number.isSafeInteger(result.value.minutes) && result.value.minutes>=0 ? String(result.value.minutes)+" "+w.minutes : null;
};

export function FounderTurnCandidateReview({raw,locale,scope,currentMark,supplier,networkToken}:{
  raw:string;locale:ReviewLanguage;scope:LocalComposerReviewScope;currentMark:()=>Mark|null;supplier?:FounderTurnCandidateSupplier;networkToken?:string;
}) {
  const w=words[locale], labels=roleNames[locale],nw=networkWords[locale];
  const cashBus=useCashBridge(),offeredCash=useRef<HeldCashSource|null>(null);const [cashHold,setCashHold]=useState<FounderTurnItem|null>(null);
  function withdrawCash(){const prior=offeredCash.current;offeredCash.current=null;if(prior)cashBus?.retire(prior)}
  const timeBus=useTimeBridge(), offeredTime=useRef<AvailabilitySource|null>(null), offeredItem=useRef<FounderTurnItem|null>(null);
  const [timeHold,setTimeHold]=useState<FounderTurnItem|null>(null);
  function withdrawTime(){const prior=offeredTime.current;offeredTime.current=null;offeredItem.current=null;if(prior)timeBus?.retire(prior);}
  const networkMode=!supplier&&!!networkToken;
  const [panel,setPanel]=useState<Panel|null>(null);
  const [remembered,setRemembered]=useState<OldMark|null>(null);
  const [generation,setGeneration]=useState(0);
  const active=useRef<Panel|null>(null);
  const oldRef=useRef<OldMark|null>(null);
  const currentScope=useRef<LocalComposerReviewScope|null>(null);
  const runToken=useRef<object|null>(null);
  const controllerRef=useRef<AbortController|null>(null);
  const leaseRef=useRef<FounderTurnLease|null>(null);
  const allowedOpen=useRef<object|null>(null);
  const openStamp=useMemo(()=>({}),[scope,supplier,networkToken,generation,panel,remembered]);
  useLayoutEffect(()=>{
    allowedOpen.current=openStamp;
    return ()=>{if(allowedOpen.current===openStamp)allowedOpen.current=null;};
  },[openStamp]);
  function publish(next:Panel|null) {
    active.current=next;setPanel(next);
  }
  function disposeVisit() {
    withdrawTime();withdrawCash();
    allowedOpen.current=null;runToken.current=null;
    const controller=controllerRef.current;controllerRef.current=null;
    const lease=leaseRef.current;leaseRef.current=null;
    if(lease) localFounderTurnReviewer.retire(lease);
    controller?.abort();
    active.current=null;
  }
  function revoke(reason?:"selection") {
    disposeVisit();setPanel(null);
    if(reason!=="selection" || !scope.live || oldRef.current?.scope!==scope) {
      oldRef.current=null;setRemembered(null);
    }
    // Even when state was already empty, observed selection changes revoke
    // retained opener handlers (A→B→A cannot return to an old authority).
    setGeneration(v=>v+1);
  }
  useLayoutEffect(()=>{
    currentScope.current=scope;
    oldRef.current=null;setRemembered(null);setPanel(null);
    const retire=(reason?:"selection")=>revoke(reason);
    scope.onRetireCandidate=retire;
    return ()=>{
      if(scope.onRetireCandidate===retire)scope.onRetireCandidate=null;
      if(currentScope.current===scope){currentScope.current=null;disposeVisit();oldRef.current=null;}
    };
  },[scope,supplier,networkToken,timeBus?.owner,timeBus?.business]);
  function current(token:object,mark:Mark|null,controller:AbortController):boolean {
    if(currentScope.current!==scope || !scope.live || runToken.current!==token || controller.signal.aborted)return false;
    const now=currentMark();
    return sameMark(now,mark) && currentScope.current===scope && scope.live && runToken.current===token && !controller.signal.aborted;
  }
  function exact(shown:Panel):boolean {
    return active.current===shown && shown.visit.scope===scope &&
      current(shown.visit.token,shown.visit.mark,shown.visit.controller) && active.current===shown;
  }
  function start() {
    if(!scope.live || currentScope.current!==scope || allowedOpen.current!==openStamp || !raw.trim())return;
    const marked=currentMark();
    if(!scope.live || currentScope.current!==scope || allowedOpen.current!==openStamp)return;
    const mark=marked ? offset(marked):null;
    disposeVisit();
    const token=Object.freeze({}),controller=new AbortController();
    runToken.current=token;controllerRef.current=controller;
    const still=()=>current(token,mark,controller);
    const clause=networkMode?selectedInterpretationClause(raw,locale,mark):null;
    if(networkMode&&!clause){
      publish({visit:{token,controller,lease:null,mark,scope},check:{kind:"hold",ask:"markWords"},choices:[],manual:true});return;
    }
    const lease=localFounderTurnReviewer.open(raw,locale,still,timeBus?.origin);
    if(!still()) { if(lease)localFounderTurnReviewer.retire(lease);return; }
    leaseRef.current=lease;
    const visit:Visit={token,controller,lease,mark,scope};
    const request=lease ? localFounderTurnReviewer.request(lease):null;
    if(!lease || !request){publish({visit,check:{kind:"hold",ask:"oneDetail"},choices:[],manual:networkMode});return;}
    publish({visit,check:null,choices:[]});
    if(networkMode&&networkToken&&clause){
      // Availability GET carries no selected text. It is deliberate and only
      // the still-current exact selected clause can later be offered for consent.
      void Promise.resolve().then(async()=>{
        if(!still()||active.current?.visit!==visit)return;
        try{
          const descriptor=interpretationDescriptor(await apiClient.getFounderTurnInterpretation(networkToken,controller.signal));
          if(!still()||active.current?.visit!==visit)return;
          if(!descriptor){manual(visit);return;}
          publish({visit,check:null,choices:[],network:{clause,descriptor,phase:"ready"}});
        }catch{if(still()&&active.current?.visit===visit)manual(visit);}
      });
      return;
    }
    if(!supplier){manual(visit);return;}
    // Deliberately dispatch only after rechecking the exact committed scope.
    // The optional synthetic supplier receives no raw text, marked words,
    // actual IDs, values or prior state. It must echo its opaque lease.
    void Promise.resolve().then(async()=>{
      if(!still())return;
      try {
        const envelope=await supplier(request,controller.signal);
        if(!still() || active.current?.visit!==visit)return;
        const checked=localFounderTurnReviewer.check(lease,envelope);
        if(!still() || active.current?.visit!==visit)return;
        publish({visit,check:checked,choices:checked.kind==="needsReview"?checked.items.map(emptyChoice):[]});
      } catch {
        if(still() && active.current?.visit===visit)publish({visit,check:{kind:"hold",ask:"oneDetail"},choices:[]});
      }
    });
  }
  function manual(visit:Visit){
    if(active.current?.visit!==visit||!current(visit.token,visit.mark,visit.controller))return;
    if(visit.lease)localFounderTurnReviewer.retire(visit.lease);
    if(leaseRef.current===visit.lease)leaseRef.current=null;
    publish({visit,check:{kind:"hold",ask:"oneDetail"},choices:[],manual:true});
  }
  function consent(shown:Panel){
    if(!networkToken||supplier||!exact(shown)||shown.network?.phase!=="ready")return;
    const clause=selectedInterpretationClause(raw,locale,currentMark());
    if(!clause||!sameMark(clause,shown.network.clause)||clause.literal!==shown.network.clause.literal||!exact(shown)){
      manual(shown.visit);return;
    }
    // Queue only after the explicit founder click. The committed scope is
    // rechecked in layout and again before the actual transport dispatch.
    publish({...shown,network:{...shown.network,phase:"queued"}});
  }
  useLayoutEffect(()=>{
    const queued=panel;
    if(!queued||queued.network?.phase!=="queued"||!networkToken||supplier||!exact(queued))return;
    const network=queued.network,visit=queued.visit;
    const sending:Panel={...queued,network:{...network,phase:"sending"}};
    publish(sending);
    void Promise.resolve().then(async()=>{
      if(!exact(sending)||!visit.lease)return;
      const clause=selectedInterpretationClause(raw,locale,currentMark());
      if(!clause||!sameMark(clause,network.clause)||clause.literal!==network.clause.literal||!exact(sending)){manual(visit);return;}
      try{
        const result=await apiClient.interpretFounderTurn({expected:network.descriptor,consent:true,clause:clause.literal},networkToken,visit.controller.signal);
        if(!exact(sending))return;
        const envelope=localInterpretationEnvelope(result,raw,locale,clause,visit.lease);
        if(!envelope){manual(visit);return;}
        const checked=localFounderTurnReviewer.check(visit.lease,envelope);
        if(!exact(sending))return;
        publish({visit,check:checked,choices:checked.kind==="needsReview"?checked.items.map(emptyChoice):[]});
      }catch{if(exact(sending))manual(visit);}
    });
  },[panel,scope,supplier,networkToken]);
  function change(shown:Panel,index:number,patch:Partial<Choice>) {
    if(!exact(shown) || !shown.choices[index] || shown.choices[index].result)return;
    publish({...shown,choices:shown.choices.map((c,i)=>i===index?{...c,...patch}:c)});
  }
  function remember(shown:Panel,item:FounderTurnItem) {
    if(!exact(shown) || !item.earlier || !sameMark(shown.visit.mark,item.earlier.mark))return;
    // This is an offset of the actual founder-marked DOM selection only.
    // Retire the entire candidate lease and retain neither token nor result.
    const old:OldMark=Object.freeze({scope,mark:offset(item.earlier.mark)});
    oldRef.current=old;setRemembered(old);revoke("selection");
  }
  function confirm(shown:Panel,item:FounderTurnItem,index:number) {
    if(!exact(shown) || !shown.visit.lease || !sameMark(shown.visit.mark,item.mark))return;
    const c=shown.choices[index];if(!c || c.result || !c.role || c.meaning!=="ownCurrent" || !c.affirmed)return;
    if(item.kind==="time" && !c.unit)return;
    const earlier=item.earlier ? oldRef.current:null;
    if(item.earlier && (!earlier || earlier.scope!==scope || !sameMark(earlier.mark,item.earlier.mark) || !c.replacementAffirmed))return;
    const selected=currentMark();
    if(!sameMark(selected,item.mark) || !exact(shown))return;
    const result=localFounderTurnReviewer.confirm(shown.visit.lease,item.token,selected,{
      role:c.role,meaning:c.meaning,affirmed:c.affirmed,unit:item.kind==="time"?c.unit:null,
      earlierMark:earlier?.mark??null,replacementAffirmed:item.earlier?c.replacementAffirmed:false,
    });
    if(!exact(shown))return;
    if(earlier){oldRef.current=null;setRemembered(null);}
    // The consumed item cannot be edited into another assertion or reused.
    publish({...shown,choices:shown.choices.map((x,i)=>i===index?{...x,result}:x)});
  }
  const shown=panel?.visit.scope===scope && currentScope.current===scope && scope.live ? panel:null;
  const keepOld=remembered?.scope===scope && scope.live && currentScope.current===scope ? remembered:null;
  const q=(name:string)=>"founder-turn-candidate-"+name;
  return <section data-testid={q("review")} aria-label={networkMode?nw.open:w.open}>
    <p className="cf-muted">{networkMode?nw.help:w.help}</p>
    <button type="button" className="cf-utility" data-testid={q("open")} disabled={!raw.trim()} onClick={start}>{networkMode?nw.open:w.open}</button>
    {keepOld && <div role="status" data-testid={q("old-mark")}>
      <p>{w.oldRemembered}</p>
      <button type="button" className="cf-utility" data-testid={q("clear-old")} onClick={()=>{
        if(scope.live && currentScope.current===scope && oldRef.current===keepOld)revoke();
      }}>{w.clearOld}</button>
    </div>}
    {shown && <div data-testid={q("panel")}>
      <button type="button" className="cf-utility" data-testid={q("close")} onClick={()=>{if(exact(shown))revoke();}}>{w.close}</button>
      {shown.manual ? <p role="status" data-testid={q("manual")}>{nw.manual}</p> :
      shown.network ? <div data-testid={q("egress")}>
        <p>{nw.selected}: <bdi data-testid={q("selected-clause")}>{shown.network.clause.literal}</bdi></p>
        <p data-testid={q("descriptor")}>Gemini · {shown.network.descriptor.model} · {nw.purpose}</p>
        <button type="button" className="cf-utility" data-testid={q("consent-send")}
          disabled={shown.network.phase!=="ready"} onClick={()=>consent(shown)}>{nw.send}</button>
        {shown.network.phase!=="ready"&&<p role="status" data-testid={q("pending")}>{nw.waiting}</p>}
      </div> :
      !shown.check ? <p role="status" data-testid={q("pending")}>{networkMode?nw.waiting:w.waiting}</p> :
      shown.check.kind==="hold" ? <p role="status" data-testid={q("question")}>{asks[locale][shown.check.ask]} {w.held}</p> :
      <>
        {shown.check.suggestions.map((suggestion,index)=><p key={index} role="status" data-testid={q("mark-suggestion-"+index)}>
          {w.needsMark} <bdi>{suggestion.literal}</bdi>
        </p>)}
        {shown.check.kind==="needsReview" && <>
          {shown.check.heldCount>0 && <p role="status" data-testid={q("held")}>{w.held}</p>}
          {shown.check.items.map((item,index)=>{
            const c=shown.choices[index];
            const markMatches=sameMark(shown.visit.mark,item.mark);
            const earlierMatches=!!item.earlier && !!keepOld && sameMark(keepOld.mark,item.earlier.mark);
            const canRemember=!!item.earlier && sameMark(shown.visit.mark,item.earlier.mark);
            return <div key={index} data-testid={q("item-"+index)}>
              <p>{w.suggested}: {labels[item.role]} <bdi data-testid={q("suggested-"+index)}>{item.literal}</bdi></p>
              {!markMatches && <p>{w.markAgain}</p>}
              {canRemember && !c.result && <button type="button" className="cf-utility" data-testid={q("remember-old-"+index)}
                onClick={()=>remember(shown,item)}>{w.rememberOld}</button>}
              {item.earlier && !earlierMatches && <p>{w.replacementNeed}</p>}
              {c.result?.kind==="readback" ? <div role="status" data-testid={q("readback-"+index)} data-role={c.result.role}>
                <p>{w.readback}: {labels[c.result.role]} <bdi data-testid={q("literal-"+index)}>{c.result.literal}</bdi></p>
                {localValue(c.result,w)!==null && <p data-testid={q("value-"+index)}>{localValue(c.result,w)}</p>}
                <p>{w.boundary}</p>
                {cashBus&&c.result.role==="available_cash"&&item.kind==="money"&&item.role==="available_cash"&&
                  <button type="button" className="cf-utility min-h-[48px]" data-testid={q("offer-private-cash-"+index)} onClick={()=>{
                   if(!exact(shown)||c.result?.kind!=="readback"||!sameMark(currentMark(),item.mark)||!exact(shown))return;
                   const still=()=>active.current===shown&&scope.live&&runToken.current===shown.visit.token&&sameMark(scope.selection,item.mark)&&!shown.visit.controller.signal.aborted;
                   const src=reviewHeldCash(c.result,still,cashBus.origin);if(!src||!still()){setCashHold(item);return}setCashHold(null);withdrawCash();offeredCash.current=src;cashBus.offer(src);
                  }}>{cashWord(locale,"candidate")}</button>}
                {cashHold===item&&<p data-testid={q("clarify-private-cash-"+index)}>{cashWord(locale,"held")}</p>}
                {timeBus && c.result.role==="available_time" && item.kind==="time" && item.role==="available_time" &&
                  <button type="button" className="cf-utility min-h-[48px]" data-testid={q("offer-private-time-"+index)} onClick={()=>{
                    if(!exact(shown)||c.result?.kind!=="readback"||!sameMark(currentMark(),item.mark)||!exact(shown))return;
                    const still=()=>active.current===shown&&scope.live&&runToken.current===shown.visit.token&&sameMark(scope.selection,item.mark)&&!shown.visit.controller.signal.aborted;
                    const src=reviewAvailability(c.result,still,timeBus.origin);
                    if(!src||!still()){setTimeHold(item);return}setTimeHold(null);withdrawTime();offeredTime.current=src;offeredItem.current=item;timeBus.offer(src);
                  }}>{timeWord(locale,"candidate")}</button>}
                {timeHold===item&&<p data-testid={q("clarify-private-time-"+index)}>{timeWord(locale,"held")}</p>}
                {offeredItem.current===item&&offeredTime.current&&timeBus?.isOffered(offeredTime.current)&&c.result.role==="available_time"&&<p data-testid={q("offered-private-time-"+index)}>{timeWord(locale,"ready")}</p>}
              </div> : c.result ? <p role="status" data-testid={q("question-"+index)}>{asks[locale][c.result.ask]} {w.held}</p> :
              <fieldset disabled={!markMatches || (!!item.earlier && !earlierMatches)}>
                <label>{w.role} <select data-testid={q("role-"+index)} value={c.role} onChange={e=>{
                  const value=e.currentTarget.value;
                  if(rolesByKind[item.kind].some(r=>r===value))change(shown,index,{role:value as ClaimRole,affirmed:false});
                }}><option value="">{w.choose}</option>{rolesByKind[item.kind].map(r=><option key={r} value={r}>{labels[r]}</option>)}</select></label>
                <label>{w.meaning} <select data-testid={q("meaning-"+index)} value={c.meaning} onChange={e=>{
                  const v=e.currentTarget.value;
                  if(v==="ownCurrent" || v==="notCurrent")change(shown,index,{meaning:v,affirmed:false});
                }}><option value="">{w.choose}</option><option value="ownCurrent">{w.own}</option><option value="notCurrent">{w.notOwn}</option></select></label>
                {item.kind==="time" && <label>{w.timeUnit} <select data-testid={q("unit-"+index)} value={c.unit} onChange={e=>{
                  const v=e.currentTarget.value;if(v==="hours" || v==="minutes")change(shown,index,{unit:v,affirmed:false});
                }}><option value="">{w.choose}</option><option value="minutes">{w.minutes}</option><option value="hours">{w.hours}</option></select></label>}
                {item.earlier && <label><input type="checkbox" data-testid={q("replacement-"+index)} checked={c.replacementAffirmed}
                  onChange={e=>change(shown,index,{replacementAffirmed:e.currentTarget.checked,affirmed:false})}/>{w.replacement}</label>}
                <label><input type="checkbox" data-testid={q("affirm-"+index)} checked={c.affirmed}
                  onChange={e=>change(shown,index,{affirmed:e.currentTarget.checked})}/>{w.affirm}</label>
                <button type="button" className="cf-utility" data-testid={q("review-"+index)}
                  disabled={!c.role || c.meaning!=="ownCurrent" || !c.affirmed || (item.kind==="time" && !c.unit) || (!!item.earlier && !c.replacementAffirmed)}
                  onClick={()=>confirm(shown,item,index)}>{w.review}</button>
              </fieldset>}
            </div>;
          })}
        </>}
      </>}
    </div>}
  </section>;
}
