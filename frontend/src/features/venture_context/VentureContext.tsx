import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { apiClient, type VentureReceipt, type VentureCreationProof, type VentureNamedEntry, type VentureExpenseRecoveryProof } from "../../api/client";

const VentureCreation = import.meta.env.VITE_ENABLE_VENTURE_CREATION === "true"
  ? lazy(() => import("./VentureCreation")) : null;
const VentureExpense = import.meta.env.VITE_ENABLE_VENTURE_EXPENSE === "true"
  ? lazy(() => import("./VentureExpense")) : null;

type Locale="en"|"te"|"hi";
type View =
  | {kind:"closed"|"loading"|"held"|"unknown"}
  | {kind:"catalogue";ids:readonly string[];chosen:string|null;named?:readonly VentureNamedEntry[]}
  | {kind:"receipt";receipt:VentureReceipt;observation:"recorded"|"observed"|"unverified";confirmRevoke:boolean};

type Pending={controller:AbortController;mutation:boolean;epoch:number;started:boolean;work:(pending:Pending)=>Promise<void>};

type Props={
  locale:Locale;
  token:string;
  unknownLatch:{current:boolean};
  creationUnknownLatch?:{current:VentureCreationProof|null};
  expenseUnknownLatch?:{current:VentureExpenseRecoveryProof|null};
  routeScope:object;
  registerPrivacy:(retire:()=>void)=>()=>void;
  isCurrent:()=>boolean;
};
const words={
  en:{
    title:"Business review visit",open:"Open business references",close:"Close review",
    separate:"This is only a scoped review visit. Your existing account-wide plan, money and records stay separate.",
    list:"The server returned reference codes, not business names. Choose only a reference you recognise.",
    empty:"No existing business references were returned for review.",
    namedList:"Choose a business returned by the server. Earlier unnamed references stay unnamed.",unnamed:"Unnamed reference",
    choice:"Reference",issue:"Confirm this review visit",busy:"Checking the server…",
    held:"A verified scoped review is not available. Your existing account-wide records have not changed.",
    unknown:"We could not verify whether the last selection command completed. Do not send another selection or revocation to recover it. Selection commands are held for this account session.",
    unknownLimit:"This hold is kept only for this running account session. Reopening the app does not recover a missing receipt.",
    recorded:"Recorded review receipt, not a permission to act.",observed:"The server observed this active receipt at the last check, not a permission to act.",
    unverified:"The current selection could not be verified. This is only the earlier recorded receipt.",
    revoked:"The server recorded the end of this review visit.",issued:"Recorded at (UTC)",expires:"Recorded expiry (UTC)",
    read:"Check this exact receipt",revoke:"End this review visit",confirmRevoke:"Confirm ending this visit",cancelRevoke:"Keep reviewing",
    revokeExplain:"This records the end of this exact selection only. It does not change money, records or the business itself.",
    closeExplain:"Closing this panel clears the local view; it does not end the server's recorded visit.",
  },
  te:{
    namedList:"సర్వర్ చూపిన వ్యాపారాన్ని ఎంచుకోండి. పాత పేరులేని రికార్డులకు పేరు ఊహించము.",unnamed:"పేరులేని రిఫరెన్స్",
    title:"వ్యాపార వివరాల పరిశీలన",open:"వ్యాపార సూచన కోడ్‌లు చూడండి",close:"పరిశీలన మూసివేయండి",
    separate:"ఇది ఒక వ్యాపార పరిశీలన మాత్రమే. మీ ఖాతాలోని ప్రణాళిక, డబ్బు, రికార్డులు వేరుగానే ఉంటాయి.",
    list:"సర్వర్ వ్యాపార పేర్లు కాకుండా సూచన కోడ్‌లు ఇచ్చింది. మీకు తెలిసిన కోడ్‌ను మాత్రమే ఎంచుకోండి.",
    empty:"పరిశీలించడానికి ఉన్న వ్యాపార సూచన కోడ్‌లు ఏవీ రాలేదు.",
    choice:"సూచన కోడ్",issue:"ఈ పరిశీలనను నిర్ధారించండి",busy:"సర్వర్‌ను తనిఖీ చేస్తున్నాం…",
    held:"నిర్ధారించిన వ్యాపార పరిశీలన అందుబాటులో లేదు. మీ ఖాతా రికార్డులు మారలేదు.",
    unknown:"చివరి ఎంపిక అభ్యర్థన పూర్తయిందో నిర్ధారించలేకపోయాం. దాన్ని తిరిగి పొందడానికి మరో ఎంపిక లేదా రద్దు పంపవద్దు. ఈ ఖాతా సెషన్‌లో ఎంపికలు నిలిపివేశాం.",
    unknownLimit:"ఈ నిలుపు ప్రస్తుతం నడుస్తున్న ఖాతా సెషన్‌కు మాత్రమే. యాప్‌ను మళ్లీ తెరిస్తే పోయిన రసీదు తిరిగి రాదు.",
    recorded:"నమోదైన పరిశీలన రసీదు మాత్రమే. పని చేయడానికి అనుమతి కాదు.",observed:"చివరి తనిఖీలో సర్వర్ ఈ రసీదు చురుకుగా ఉందని తెలిపింది. పని చేయడానికి అనుమతి కాదు.",
    unverified:"ప్రస్తుత ఎంపికను నిర్ధారించలేకపోయాం. ఇది ముందు నమోదైన రసీదు మాత్రమే.",
    revoked:"ఈ పరిశీలన ముగిసినట్లు సర్వర్ నమోదు చేసింది.",issued:"నమోదు సమయం (UTC)",expires:"నమోదైన ముగింపు సమయం (UTC)",
    read:"ఈ రసీదును తనిఖీ చేయండి",revoke:"ఈ పరిశీలన ముగించండి",confirmRevoke:"పరిశీలన ముగింపును నిర్ధారించండి",cancelRevoke:"పరిశీలన కొనసాగించండి",
    revokeExplain:"ఈ ఎంపికను మాత్రమే ముగించినట్లు నమోదు అవుతుంది. డబ్బు, రికార్డులు లేదా వ్యాపారం మారవు.",
    closeExplain:"ఈ ప్యానెల్ మూసేస్తే ఇక్కడి వివరాలు తొలగిపోతాయి. సర్వర్‌లో నమోదైన పరిశీలన ముగియదు.",
  },
  hi:{
    namedList:"सर्वर से मिला व्यवसाय चुनें। पुराने बिना नाम वाले संदर्भ का नाम नहीं मानेंगे।",unnamed:"बिना नाम का संदर्भ",
    title:"व्यवसाय की समीक्षा",open:"व्यवसाय संदर्भ देखें",close:"समीक्षा बंद करें",
    separate:"यह केवल एक व्यवसाय की समीक्षा है। खाते की मौजूदा योजना, पैसे और रिकॉर्ड अलग ही रहेंगे।",
    list:"सर्वर ने व्यवसाय के नाम नहीं, संदर्भ कोड दिए हैं। केवल वही कोड चुनें जिसे आप पहचानते हैं।",
    empty:"समीक्षा के लिए कोई मौजूदा व्यवसाय संदर्भ नहीं मिला।",
    choice:"संदर्भ कोड",issue:"इस समीक्षा की पुष्टि करें",busy:"सर्वर की जाँच हो रही है…",
    held:"सत्यापित व्यवसाय समीक्षा उपलब्ध नहीं है। खाते के मौजूदा रिकॉर्ड नहीं बदले हैं।",
    unknown:"पिछला चयन अनुरोध पूरा हुआ या नहीं, इसकी पुष्टि नहीं हुई। उसे वापस पाने के लिए नया चयन या रद्द करने का अनुरोध न भेजें। इस खाते के सत्र में चयन रोक दिए गए हैं।",
    unknownLimit:"यह रोक केवल अभी चल रहे खाते के सत्र में है। ऐप फिर खोलने से खोई हुई रसीद वापस नहीं मिलती।",
    recorded:"समीक्षा की दर्ज रसीद है, कोई कार्रवाई की अनुमति नहीं।",observed:"आखिरी जाँच में सर्वर ने सक्रिय रसीद देखी। यह कार्रवाई की अनुमति नहीं है।",
    unverified:"मौजूदा चयन सत्यापित नहीं हो सका। यह केवल पहले दर्ज रसीद है।",
    revoked:"सर्वर ने इस समीक्षा का अंत दर्ज किया है।",issued:"दर्ज समय (UTC)",expires:"दर्ज समाप्ति समय (UTC)",
    read:"इसी रसीद की जाँच करें",revoke:"यह समीक्षा समाप्त करें",confirmRevoke:"समीक्षा समाप्त करने की पुष्टि करें",cancelRevoke:"समीक्षा जारी रखें",
    revokeExplain:"केवल इसी चयन का अंत दर्ज होगा। पैसा, रिकॉर्ड या व्यवसाय नहीं बदलेंगे।",
    closeExplain:"यह पैनल बंद करने से स्थानीय दृश्य साफ होता है। सर्वर पर दर्ज समीक्षा समाप्त नहीं होती।",
  },
} as const;
const refCode=(id:string)=>id.slice(0,8)+"…"+id.slice(-8);
const utcKey=(s:string)=>{
  const [base,fraction=""]=s.replace(/(?:Z|\+00:00)$/,"").split(".");
  return base+"."+fraction.padEnd(6,"0");
};
const sameReceipt=(a:VentureReceipt,b:VentureReceipt)=>a.issued_at===b.issued_at&&a.expires_at===b.expires_at;
const timestamp=(value:string,locale:Locale)=>new Intl.DateTimeFormat(locale+"-IN",{
  year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"UTC",
}).format(new Date(value));

export default function VentureContext({locale,token,unknownLatch,creationUnknownLatch,expenseUnknownLatch,routeScope,registerPrivacy,isCurrent}:Props){
  const copy=words[locale];
  const initial=():View=>({kind:unknownLatch.current?"unknown":"closed"});
  const [view,setView]=useState<View>(initial);
  const latest=useRef<View>(view);
  const epoch=useRef(0);
  const alive=useRef(false);
  const flight=useRef<Pending|null>(null);
  const scope=useRef(isCurrent);
  useLayoutEffect(()=>{scope.current=isCurrent;},[isCurrent]);
  function update(next:View){latest.current=next;setView(next);}
  // Every privacy/back/unmount boundary retires captured callbacks immediately.
  // A dispatched but unacknowledged write cannot be assumed to have rolled back.
  function retire(show:boolean){
    epoch.current++;
    const pending=flight.current;
    flight.current=null;
    if(pending?.mutation&&pending.started)unknownLatch.current=true;
    pending?.controller.abort();
    if(show&&alive.current)update(initial());
  }
  useLayoutEffect(()=>{
    alive.current=true;
    update(initial());
    const unregister=registerPrivacy(()=>retire(true));
    return ()=>{alive.current=false;retire(false);unregister();};
  },[registerPrivacy,unknownLatch,token,locale,routeScope]);
  const renderEpoch=epoch.current;
  function current(){
    return alive.current&&scope.current()&&epoch.current===renderEpoch&&latest.current===view;
  }
  function choose(next:View){
    if(current()&&!unknownLatch.current&&!flight.current)update(next);
  }
  function begin(mutation:boolean,work:Pending["work"]){
    if(!current()||unknownLatch.current||flight.current)return;
    flight.current={controller:new AbortController(),mutation,epoch:epoch.current,started:false,work};
    update({kind:"loading"});
  }
  // A click grants consent to this exact current visit, not a retained
  // callback which may execute while React is committing a route/owner exit.
  // Start I/O only from the committed, still-current loading state.
  useLayoutEffect(()=>{
    const pending=flight.current;
    if(view.kind!=="loading"||latest.current!==view||!alive.current||!scope.current()||
      !pending||pending.started||pending.epoch!==epoch.current||pending.controller.signal.aborted||unknownLatch.current)return;
    pending.started=true;
    void pending.work(pending);
  },[view]);
  function finish(pending:Pending,next:View){
    if(!alive.current||!scope.current()||flight.current!==pending||epoch.current!==pending.epoch||pending.controller.signal.aborted)return;
    flight.current=null;
    if(pending.mutation&&next.kind==="unknown")unknownLatch.current=true;
    update(unknownLatch.current?{kind:"unknown"}:next);
  }
  function load(){
    if(view.kind!=="closed")return;
    begin(false,async pending=>{
      try{
        if(VentureCreation!==null&&creationUnknownLatch){
          const result=await apiClient.getVentureNamedCatalogue(token,pending.controller.signal);
          if(result.status==="ready"){
            const ids=result.ventures.map(v=>v.venture_id);
            if(new Set(ids.map(refCode)).size===ids.length){
              finish(pending,{kind:"catalogue",ids,chosen:null,named:result.ventures});return;
            }
          }
          finish(pending,{kind:"held"});return;
        }
        const result=await apiClient.getVentureCatalogue(token,pending.controller.signal);
        if(result.status==="ready"&&new Set(result.venture_ids.map(refCode)).size===result.venture_ids.length)
          finish(pending,{kind:"catalogue",ids:result.venture_ids,chosen:null});
        else finish(pending,{kind:"held"});
      }catch{finish(pending,{kind:"held"});}
    });
  }
  function issue(){
    if(view.kind!=="catalogue"||!view.chosen||!view.ids.includes(view.chosen))return;
    const selected=view.chosen;
    begin(true,async pending=>{
      try{
        const result=await apiClient.issueVentureSelection({venture_id:selected,confirmed:true},token,pending.controller.signal);
        if(result.status==="recorded")finish(pending,{kind:"receipt",receipt:result.receipt,observation:"recorded",confirmRevoke:false});
        else finish(pending,result.status==="held"?{kind:"held"}:{kind:"unknown"});
      }catch{finish(pending,{kind:"unknown"});}
    });
  }
  function read(){
    if(view.kind!=="receipt"||view.receipt.state!=="active"||view.confirmRevoke)return;
    const receipt=view.receipt,unverified:View={kind:"receipt",receipt,observation:"unverified",confirmRevoke:false};
    begin(false,async pending=>{
      try{
        const result=await apiClient.readVentureSelection({scope:receipt.scope},token,pending.controller.signal);
        finish(pending,result.status==="observed"&&sameReceipt(receipt,result.receipt)?
          {kind:"receipt",receipt:result.receipt,observation:"observed",confirmRevoke:false}:unverified);
      }catch{finish(pending,unverified);}
    });
  }
  function revoke(){
    if(view.kind!=="receipt"||view.receipt.state!=="active"||!view.confirmRevoke)return;
    const receipt=view.receipt;
    begin(true,async pending=>{
      try{
        const result=await apiClient.revokeVentureSelection({scope:receipt.scope,confirmed:true},token,pending.controller.signal);
        if(result.status==="recorded"&&result.receipt.expires_at===receipt.expires_at&&
          utcKey(result.receipt.issued_at)>=utcKey(receipt.issued_at)){
          finish(pending,{kind:"receipt",receipt:result.receipt,observation:"recorded",confirmRevoke:false});
        }else if(result.status==="held"){
          finish(pending,{kind:"receipt",receipt,observation:"unverified",confirmRevoke:false});
        }else finish(pending,{kind:"unknown"});
      }catch{finish(pending,{kind:"unknown"});}
    });
  }
  const button="min-h-[48px] min-w-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold text-ink disabled:opacity-50";
  const primary=button+" border-primary bg-primarySoft text-primary";
  return <section data-testid="venture-context-panel" className="space-y-3 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
    <h3 className="text-lg font-extrabold text-ink">{copy.title}</h3>
    <p className="text-sm text-inkMuted">{copy.separate}</p>
    {view.kind==="closed"&&<button type="button" data-testid="venture-context-open" className={primary} onClick={()=>void load()}>{copy.open}</button>}
    {view.kind==="loading"&&<p role="status">{copy.busy}</p>}
    {view.kind==="held"&&<p role="status" data-testid="venture-context-held">{copy.held}</p>}
    {view.kind==="unknown"&&<div role="status" data-testid="venture-context-unknown"><p>{copy.unknown}</p><p className="mt-2 text-sm text-inkMuted">{copy.unknownLimit}</p></div>}
    {view.kind==="catalogue"&&(view.ids.length===0?<p role="status" data-testid="venture-context-empty">{copy.empty}</p>:<>
      <p className="text-sm">{view.named?copy.namedList:copy.list}</p>
      <div role="group" aria-label={copy.choice} className="grid gap-2">
        {view.ids.map((id,index)=><button type="button" key={id} aria-pressed={view.chosen===id}
          data-testid={"venture-context-choice-"+index} className={view.chosen===id?primary:button}
          onClick={()=>choose({...view,chosen:id})}>{view.named?(view.named[index].label??copy.unnamed):copy.choice}: {refCode(id)}</button>)}
      </div>
      <button type="button" className={primary} data-testid="venture-context-confirm-issue" disabled={!view.chosen}
        onClick={()=>void issue()}>{copy.issue}</button>
    </>)}
    {view.kind==="receipt"&&<div data-testid="venture-context-receipt" data-state={view.receipt.state} className="space-y-3">
      <p className="font-bold">{copy.choice}: {refCode(view.receipt.scope.venture_id)}</p>
      <p role="status">{view.receipt.state==="revoked"?copy.revoked:copy[view.observation]}</p>
      <dl className="text-sm"><dt>{copy.issued}</dt><dd>{timestamp(view.receipt.issued_at,locale)}</dd>
        <dt className="mt-2">{copy.expires}</dt><dd>{timestamp(view.receipt.expires_at,locale)}</dd></dl>
      {view.receipt.state==="active"&&!view.confirmRevoke&&<>
        <button type="button" className={button} data-testid="venture-context-read" onClick={()=>void read()}>{copy.read}</button>
        <button type="button" className={button} data-testid="venture-context-request-revoke"
          onClick={()=>choose({...view,confirmRevoke:true})}>{copy.revoke}</button>
      </>}
      {view.receipt.state==="active"&&view.confirmRevoke&&<>
        <p>{copy.revokeExplain}</p>
        <button type="button" className={primary} data-testid="venture-context-confirm-revoke" onClick={()=>void revoke()}>{copy.confirmRevoke}</button>
        <button type="button" className={button} data-testid="venture-context-cancel-revoke"
          onClick={()=>choose({...view,confirmRevoke:false})}>{copy.cancelRevoke}</button>
      </>}
    </div>}
    {view.kind!=="closed"&&view.kind!=="unknown"&&<>
      <p className="text-xs text-inkMuted">{copy.closeExplain}</p>
      <button type="button" data-testid="venture-context-close" className={button}
        onClick={()=>{if(current())retire(true);}}>{copy.close}</button>
    </>}
    {VentureExpense!==null&&expenseUnknownLatch&&<Suspense fallback={null}>
      <VentureExpense locale={locale} token={token} recovery={expenseUnknownLatch} routeScope={routeScope}
        viewScope={view} activeReceipt={view.kind==="receipt"&&view.observation==="observed"&&view.receipt.state==="active"&&!view.confirmRevoke?view.receipt:null}
        registerPrivacy={registerPrivacy} isCurrent={()=>current()} />
    </Suspense>}
    {VentureCreation!==null&&creationUnknownLatch&&<Suspense fallback={null}>
      <VentureCreation locale={locale} token={token} recovery={creationUnknownLatch} routeScope={routeScope}
        registerPrivacy={registerPrivacy} isCurrent={isCurrent} />
    </Suspense>}
  </section>;
}
