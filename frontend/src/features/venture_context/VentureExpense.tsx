import {useLayoutEffect,useRef,useState} from "react";
import {
  apiClient,canonicalVentureExpenseAmount,validVentureExpenseDraft,ventureExpenseWithinVisit,
  type VentureReceipt,type VentureExpenseDraft,type VentureExpensePreview,type VentureExpenseReceipt,
  type VentureExpenseScope,type VentureExpenseRecoveryProof,type VentureExpenseOwnerBudget,
} from "../../api/client";

type Locale="en"|"te"|"hi";
type Fields={amount:string;item:string;note:string;counterparty:string};
type View={kind:"closed"|"loading"|"held"}|
  {kind:"draft";fields:Fields;revision:number}|
  {kind:"review";preview:VentureExpensePreview;budget:VentureExpenseOwnerBudget}|
  {kind:"unknown";original:VentureExpensePreview|null}|
  {kind:"recover";fields:Fields;mismatch:boolean}|
  {kind:"receipt";receipt:VentureExpenseReceipt;observed:boolean};
type Pending={controller:AbortController;epoch:number;started:boolean;dispatched:VentureExpenseRecoveryProof|null;
  recover:VentureExpenseRecoveryProof|null;work:(pending:Pending)=>Promise<void>};
type Props={locale:Locale;token:string;recovery:{current:VentureExpenseRecoveryProof|null};
  routeScope:object;viewScope:object;activeReceipt:VentureReceipt|null;registerPrivacy:(retire:()=>void)=>()=>void;isCurrent:()=>boolean};

const words={
 en:{
   title:"Record an expense for this business",open:"Add expense to this review visit",reference:"Business reference",
   intro:"Record money already spent, for this exact reviewed business only. This does not make a payment or change your existing account-wide plan.",
   amount:"Amount (₹)",item:"What did you pay for?",note:"Note (optional)",counterparty:"Seller or business reference (optional)",
   private:"Use only the details needed for this record. Avoid personal contact numbers or identity details.",
   preview:"Review expense",review:"Check these exact details before recording.",confirm:"Confirm and record expense",edit:"Change details",
   cap:"Owner's reviewed cap comparison only. It is not this business's budget, available cash, or permission to spend.",
   review_needed:"The owner's cap needs review.",within_reviewed_cap:"Within the owner's reviewed cap.",over_reviewed_cap:"Above the owner's reviewed cap by",
   not_recomputed:"The owner cap was not recalculated for this receipt.",
   busy:"Checking the exact reviewed expense.",held:"The server could not verify recording this expense. No new receipt is confirmed.",
   unknown:"We cannot yet verify whether this expense was recorded. Do not send another expense to recover it.",
   status:"Check this exact expense",reenter:"Enter the same details to check",
   reenterInfo:"Your earlier private details were cleared. Enter exactly the original amount, item and optional details. They are checked locally before sending a read-only status request.",
   mismatch:"These details do not match the original reviewed expense. No request was sent.",
   unknownLimit:"This recovery reference is kept only in this running account session. Reopening the app does not recover it. The original visit must still be active on the server; do not renew or replace it for recovery.",
   clear:"Clear private details",recorded:"Expense receipt recorded",observed:"The server verified this earlier expense",
   transaction:"Receipt reference",close:"Close expense review",
 },
 te:{
   title:"ఈ వ్యాపారం కోసం ఖర్చు నమోదు",open:"ఈ సమీక్షలో ఖర్చు చేర్చండి",reference:"వ్యాపారం రిఫరెన్స్",
   intro:"ఖర్చు చేసిన డబ్బును ఈ సమీక్షించిన వ్యాపారం కోసమే నమోదు చేయండి. ఇది చెల్లింపు చేయదు లేదా మీ ఖాతా ప్రణాళికను మార్చదు.",
   amount:"మొత్తం (₹)",item:"దేనికి ఖర్చు చేశారు?",note:"గమనిక (ఐచ్ఛికం)",counterparty:"అమ్మకందారు లేదా వ్యాపారం రిఫరెన్స్ (ఐచ్ఛికం)",
   private:"నమోదుకు అవసరమైన వివరాలే ఇవ్వండి. వ్యక్తిగత ఫోన్ నంబరు లేదా గుర్తింపు వివరాలు రాయవద్దు.",
   preview:"ఖర్చును పరిశీలించండి",review:"నమోదు చేసే ముందు ఈ వివరాలు సరిగ్గా ఉన్నాయో చూడండి.",confirm:"నిర్ధారించి ఖర్చు నమోదు చేయండి",edit:"వివరాలు మార్చండి",
   cap:"యజమాని పరిశీలించిన పరిమితితో పోలిక మాత్రమే. ఇది ఈ వ్యాపారం బడ్జెట్, చేతిలో ఉన్న డబ్బు లేదా ఖర్చు చేసే అనుమతి కాదు.",
   review_needed:"యజమాని పరిమితిని పరిశీలించాలి.",within_reviewed_cap:"యజమాని పరిశీలించిన పరిమితిలో ఉంది.",over_reviewed_cap:"యజమాని పరిశీలించిన పరిమితి కంటే ఎక్కువ",
   not_recomputed:"ఈ నమోదుకు యజమాని పరిమితిని మళ్లీ లెక్కించలేదు.",
   busy:"ఈ ఖర్చును పరిశీలిస్తున్నాం.",held:"సర్వర్ ఈ ఖర్చు నమోదును నిర్ధారించలేదు. కొత్త రసీదు నిర్ధారణ కాలేదు.",
   unknown:"ఈ ఖర్చు నమోదైందో లేదో ఇంకా నిర్ధారించలేకపోయాం. తెలుసుకోవడానికి మరో ఖర్చు నమోదు చేయవద్దు.",
   status:"ఈ ఖర్చునే పరిశీలించండి",reenter:"పరిశీలన కోసం అదే వివరాలు ఇవ్వండి",
   reenterInfo:"పాత వ్యక్తిగత వివరాలు తొలగించాం. అదే మొత్తం, అంశం, ఐచ్ఛిక వివరాలు నమోదు చేయండి. సర్వర్‌కు చదవడానికి మాత్రమే పంపే ముందు ఇక్కడే సరిపోలుస్తాం.",
   mismatch:"ఇవి పాత పరిశీలించిన ఖర్చుతో సరిపోలలేదు. అభ్యర్థన పంపలేదు.",
   unknownLimit:"ఈ ఆధారం ఈ ఖాతా సెషన్‌లో మాత్రమే ఉంటుంది. యాప్ మళ్లీ తెరిస్తే తిరిగి రాదు. అసలు సమీక్ష సర్వర్‌లో ఇంకా చెల్లాలి; కొత్త సమీక్షను సృష్టించవద్దు.",
   clear:"వ్యక్తిగత వివరాలు తొలగించండి",recorded:"ఖర్చు రసీదు నమోదైంది",observed:"సర్వర్ పాత ఖర్చును నిర్ధారించింది",
   transaction:"రసీదు రిఫరెన్స్",close:"ఖర్చు పరిశీలన మూసివేయండి",
 },
 hi:{
   title:"इस व्यवसाय का खर्च दर्ज करें",open:"इस समीक्षा में खर्च जोड़ें",reference:"व्यवसाय संदर्भ",
   intro:"पहले से खर्च किया गया पैसा ठीक इसी समीक्षित व्यवसाय के लिए दर्ज करें। यह भुगतान नहीं करता या खाते की मौजूदा योजना नहीं बदलता।",
   amount:"राशि (₹)",item:"किस चीज़ के लिए खर्च किया?",note:"नोट (वैकल्पिक)",counterparty:"विक्रेता या व्यवसाय संदर्भ (वैकल्पिक)",
   private:"रिकॉर्ड के लिए ज़रूरी जानकारी ही दें। निजी फ़ोन नंबर या पहचान की जानकारी न लिखें।",
   preview:"खर्च की जाँच करें",review:"दर्ज करने से पहले ठीक यही विवरण जाँचें।",confirm:"पुष्टि करके खर्च दर्ज करें",edit:"विवरण बदलें",
   cap:"सिर्फ़ मालिक की समीक्षित सीमा से तुलना। यह इस व्यवसाय का बजट, उपलब्ध नकदी या खर्च की अनुमति नहीं है।",
   review_needed:"मालिक की सीमा की समीक्षा चाहिए।",within_reviewed_cap:"मालिक की समीक्षित सीमा के अंदर।",over_reviewed_cap:"मालिक की समीक्षित सीमा से अधिक",
   not_recomputed:"इस रसीद के लिए मालिक की सीमा दोबारा नहीं गिनी गई।",
   busy:"ठीक इसी खर्च की जाँच हो रही है।",held:"सर्वर इस खर्च को दर्ज करने की पुष्टि नहीं कर सका। नई रसीद की पुष्टि नहीं हुई।",
   unknown:"अभी यह पुष्टि नहीं हो पाई कि खर्च दर्ज हुआ या नहीं। जानने के लिए दूसरा खर्च न भेजें।",
   status:"ठीक इसी खर्च की जाँच करें",reenter:"जाँच के लिए वही विवरण भरें",
   reenterInfo:"पहले के निजी विवरण हटा दिए गए हैं। ठीक वही राशि, वस्तु और वैकल्पिक विवरण भरें। केवल पढ़ने की जाँच भेजने से पहले यहीं मिलान होगा।",
   mismatch:"ये विवरण पहले समीक्षित खर्च से नहीं मिलते। अनुरोध नहीं भेजा गया।",
   unknownLimit:"यह जाँच संदर्भ सिर्फ़ इस चालू खाता सत्र में रहता है। ऐप फिर खोलने पर वापस नहीं आता। मूल समीक्षा सर्वर पर अभी सक्रिय होनी चाहिए; नई समीक्षा बनाकर जाँच न करें।",
   clear:"निजी विवरण हटाएँ",recorded:"खर्च की रसीद दर्ज हुई",observed:"सर्वर ने पहले का खर्च सत्यापित किया",
   transaction:"रसीद संदर्भ",close:"खर्च की समीक्षा बंद करें",
 },
} as const;

const refCode=(id:string)=>id.slice(0,8)+"."+id.slice(-8);
const blank=():Fields=>({amount:"",item:"",note:"",counterparty:""});
function draftFrom(fields:Fields,scope:VentureExpenseScope,revision:number):VentureExpenseDraft|null{
  const amount=canonicalVentureExpenseAmount(fields.amount);
  if(amount===null)return null;
  const d={scope:{...scope},revision,amount,item:fields.item,note:fields.note===""?null:fields.note,
    counterparty:fields.counterparty===""?null:fields.counterparty};
  return validVentureExpenseDraft(d)?d:null;
}
const fieldsFrom=(d:VentureExpenseDraft):Fields=>({amount:d.amount,item:d.item,note:d.note??"",counterparty:d.counterparty??""});
function receiptScope(r:VentureReceipt|null):VentureExpenseScope|null{
  if(r?.state!=="active"||r.scope.version!==1)return null;
  return {...r.scope,version:1};
}
function rebuild(proof:VentureExpenseRecoveryProof,draft:VentureExpenseDraft):VentureExpensePreview{
  return {draft,operation_id:proof.operation_id,action_id:proof.action_id,expires_at:proof.expires_at,tag:proof.tag};
}
async function fingerprint(p:VentureExpensePreview):Promise<string>{
  if(!globalThis.crypto?.subtle||!validVentureExpenseDraft(p.draft))throw Error("Local expense verification unavailable");
  const d=p.draft;
  // Exact signed canonical fields, no raw detail retained in the session latch.
  // This is a local equality check, not authority to create or recover a record.
  const bytes=new TextEncoder().encode(JSON.stringify(["venture-expense-local-v1",
    d.scope.venture_id,d.scope.selection_id,d.scope.version,d.revision,d.amount,d.item,d.note,d.counterparty,
    p.operation_id,p.action_id,p.expires_at,p.tag]));
  const digest=await globalThis.crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
}

export default function VentureExpense({locale,token,recovery,routeScope,viewScope,activeReceipt,registerPrivacy,isCurrent}:Props){
  const copy=words[locale];
  const initial=():View=>recovery.current?{kind:"unknown",original:null}:{kind:"closed"};
  const [view,setView]=useState<View>(initial);
  const latest=useRef<View>(view),epoch=useRef(0),alive=useRef(false),flight=useRef<Pending|null>(null);
  const scope=useRef(isCurrent);
  useLayoutEffect(()=>{scope.current=isCurrent;},[isCurrent]);
  function update(next:View){latest.current=next;setView(next);}
  function retire(show:boolean){
    epoch.current++;
    const p=flight.current;flight.current=null;
    if(p?.dispatched)recovery.current=p.dispatched;
    p?.controller.abort();
    if(show&&alive.current)update(initial());
  }
  // Any selection/receipt/view revision change retires the current draft,
  // including a selected visit re-check or revoke. Unknown proof survives
  // owner-session remounts, but never its raw original fields.
  useLayoutEffect(()=>{
    alive.current=true;update(initial());
    const unregister=registerPrivacy(()=>retire(true));
    return ()=>{alive.current=false;retire(false);unregister();};
  },[token,locale,routeScope,viewScope,activeReceipt,recovery,registerPrivacy]);
  const renderEpoch=epoch.current;
  function current(){return alive.current&&scope.current()&&latest.current===view&&epoch.current===renderEpoch;}
  function pendingCurrent(p:Pending){return alive.current&&scope.current()&&flight.current===p&&
    p.epoch===epoch.current&&!p.controller.signal.aborted&&recovery.current===p.recover;}
  function choose(next:View){
    if(current()&&!flight.current&&!recovery.current&&receiptScope(activeReceipt))update(next);
  }
  function begin(work:Pending["work"],recover:VentureExpenseRecoveryProof|null=null){
    if(!current()||flight.current||recovery.current!==recover||(!recover&&!receiptScope(activeReceipt)))return;
    flight.current={controller:new AbortController(),epoch:epoch.current,started:false,dispatched:null,recover,work};
    update({kind:"loading"});
  }
  useLayoutEffect(()=>{
    const p=flight.current;
    if(view.kind!=="loading"||latest.current!==view||!p||p.started||!pendingCurrent(p))return;
    p.started=true;void p.work(p);
  },[view]);
  function finish(p:Pending,next:View){
    if(!pendingCurrent(p))return;
    flight.current=null;
    if(p.dispatched&&next.kind==="unknown")recovery.current=p.dispatched;
    if(recovery.current&&next.kind!=="unknown"&&next.kind!=="recover")update({kind:"unknown",original:null});
    else update(next);
  }
  function fieldsChange(k:keyof Fields,value:string){
    if(!current()||flight.current)return;
    if(view.kind==="draft"&&!recovery.current&&receiptScope(activeReceipt)&&view.fields[k]!==value&&view.revision<Number.MAX_SAFE_INTEGER){
      update({kind:"draft",fields:{...view.fields,[k]:value},revision:view.revision+1});
    }else if(view.kind==="recover"&&recovery.current&&view.fields[k]!==value){
      update({kind:"recover",fields:{...view.fields,[k]:value},mismatch:false});
    }
  }
  function preview(){
    if(view.kind!=="draft"||!activeReceipt||recovery.current)return;
    const selected=receiptScope(activeReceipt);if(!selected)return;
    const d=draftFrom(view.fields,selected,view.revision);if(!d)return;
    const original=activeReceipt;
    begin(async p=>{
      try{
        const r=await apiClient.previewVentureExpense(d,token,p.controller.signal);
        finish(p,r.status==="ready"&&ventureExpenseWithinVisit(r.preview,original)?
          {kind:"review",preview:r.preview,budget:r.owner_budget}:{kind:"held"});
      }catch{finish(p,{kind:"held"});}
    });
  }
  function confirm(){
    if(view.kind!=="review"||!activeReceipt||!ventureExpenseWithinVisit(view.preview,activeReceipt)||recovery.current)return;
    const original=view.preview;
    begin(async p=>{
      try{
        const draftFingerprint=await fingerprint(original);
        if(!pendingCurrent(p))return;
        p.dispatched={scope:{...original.draft.scope},revision:original.draft.revision,
          operation_id:original.operation_id,action_id:original.action_id,expires_at:original.expires_at,tag:original.tag,draftFingerprint};
        const r=await apiClient.commitVentureExpense({preview:original,confirmed:true},token,p.controller.signal);
        finish(p,r.status==="recorded"?{kind:"receipt",receipt:r.receipt,observed:false}:
          r.status==="unknown_completion"?{kind:"unknown",original}:{kind:"held"});
      }catch{finish(p,p.dispatched?{kind:"unknown",original}:{kind:"held"});}
    });
  }
  function readExact(original:VentureExpensePreview,proof:VentureExpenseRecoveryProof,wrong:View){
    begin(async p=>{
      let matched=false;
      try{
        const fp=await fingerprint(original);
        if(!pendingCurrent(p))return;
        if(fp!==proof.draftFingerprint){finish(p,wrong);return;}
        matched=true;
        const result=await apiClient.readVentureExpense({preview:original},token,p.controller.signal);
        if(!pendingCurrent(p))return;
        if(result.status!=="observed"){finish(p,{kind:"unknown",original});return;}
        // Only a verified read-only receipt resolves this exact unknown;
        // no commit, new scope, re-preview or ledger update is permitted.
        flight.current=null;recovery.current=null;
        update({kind:"receipt",receipt:result.receipt,observed:true});
      }catch{finish(p,matched?{kind:"unknown",original}:wrong);}
    },proof);
  }
  function status(){
    const proof=recovery.current;if(!proof)return;
    if(view.kind==="unknown"&&view.original){
      readExact(view.original,proof,{kind:"unknown",original:null});
    }else if(view.kind==="recover"){
      const d=draftFrom(view.fields,proof.scope,proof.revision);
      if(!d)return;
      readExact(rebuild(proof,d),proof,{kind:"recover",fields:view.fields,mismatch:true});
    }
  }
  // With neither a live observed visit nor a pending exact recovery, there
  // is no expense entry point. A recovered receipt may remain visible only
  // for the current still-private view, never across a subsequent retirement.
  if(!receiptScope(activeReceipt)&&!recovery.current&&view.kind!=="receipt")return null;
  const btn="min-h-[48px] min-w-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold text-ink disabled:opacity-50";
  const primary=btn+" border-primary bg-primarySoft text-primary";
  function renderFields(fields:Fields){
    const style="w-full min-h-[48px] rounded-lg border border-borderStrong bg-surface px-3";
    return <div className="space-y-2">{(["amount","item","note","counterparty"] as const).map(key=><div key={key}>
      <label htmlFor={"venture-expense-"+key} className="block text-sm font-bold">{copy[key]}</label>
      <input id={"venture-expense-"+key} data-testid={"venture-expense-"+key} type="text"
        inputMode={key==="amount"?"decimal":"text"} autoComplete="off" spellCheck={false} className={style}
        value={fields[key]} onChange={e=>fieldsChange(key,e.currentTarget.value)} />
    </div>)}</div>;
  }
  function details(d:VentureExpenseDraft){
    return <dl className="space-y-1 break-words">
      <dt className="text-sm text-inkMuted">{copy.amount}</dt><dd className="font-bold">₹{d.amount}</dd>
      <dt className="text-sm text-inkMuted">{copy.item}</dt><dd>{d.item}</dd>
      {d.note!==null&&<><dt className="text-sm text-inkMuted">{copy.note}</dt><dd>{d.note}</dd></>}
      {d.counterparty!==null&&<><dt className="text-sm text-inkMuted">{copy.counterparty}</dt><dd>{d.counterparty}</dd></>}
    </dl>;
  }
  function budget(w:VentureExpenseOwnerBudget){
    return <div data-testid="venture-expense-owner-cap" className="space-y-1 rounded-xl border border-borderStrong p-3 text-sm">
      <p>{copy.cap}</p><p className="font-bold">{copy[w.state]}{w.state==="over_reviewed_cap"?" ₹"+w.over_limit_by:""}</p>
    </div>;
  }
  const selected=receiptScope(activeReceipt);
  return <section data-testid="venture-expense-panel" className="space-y-3 rounded-xl border border-borderStrong p-3">
    <h4 className="font-extrabold">{copy.title}</h4>
    <p className="text-sm text-inkMuted">{copy.intro}</p>
    {view.kind==="closed"&&selected&&<button type="button" className={primary} data-testid="venture-expense-open"
      onClick={()=>choose({kind:"draft",fields:blank(),revision:1})}>{copy.open}</button>}
    {view.kind==="draft"&&selected&&<>
      <p className="text-sm">{copy.private}</p>{renderFields(view.fields)}
      <button type="button" className={primary} data-testid="venture-expense-preview" disabled={!draftFrom(view.fields,selected,view.revision)}
        onClick={preview}>{copy.preview}</button>
    </>}
    {view.kind==="review"&&<div data-testid="venture-expense-review" className="space-y-3">
      <p>{copy.review}</p><p>{copy.reference}: {refCode(view.preview.draft.scope.venture_id)}</p>
      {details(view.preview.draft)}{budget(view.budget)}
      <button type="button" className={primary} data-testid="venture-expense-confirm" onClick={confirm}>{copy.confirm}</button>
      <button type="button" className={btn} data-testid="venture-expense-edit"
        onClick={()=>choose({kind:"draft",fields:fieldsFrom(view.preview.draft),revision:view.preview.draft.revision+1})}>{copy.edit}</button>
    </div>}
    {view.kind==="loading"&&<p role="status">{copy.busy}</p>}
    {view.kind==="held"&&<p role="status" data-testid="venture-expense-held">{copy.held}</p>}
    {(view.kind==="unknown"||view.kind==="recover")&&recovery.current&&<div data-testid="venture-expense-unknown" className="space-y-3">
      <p role="status">{copy.unknown}</p>
      <p>{copy.reference}: {refCode(recovery.current.scope.venture_id)}</p>
      <p className="text-xs">{copy.unknownLimit}</p>
      {view.kind==="unknown"&&(view.original?<>{details(view.original.draft)}
        <button type="button" className={primary} data-testid="venture-expense-status" onClick={status}>{copy.status}</button>
        <button type="button" className={btn} data-testid="venture-expense-clear-details" onClick={()=>{if(current())retire(true);}}>{copy.clear}</button>
      </>:<button type="button" className={primary} data-testid="venture-expense-reenter"
        onClick={()=>{if(current()&&recovery.current&&!flight.current)update({kind:"recover",fields:blank(),mismatch:false});}}>{copy.reenter}</button>)}
      {view.kind==="recover"&&<>
        <p className="text-sm">{copy.reenterInfo}</p>{renderFields(view.fields)}
        {view.mismatch&&<p role="status" data-testid="venture-expense-mismatch">{copy.mismatch}</p>}
        <button type="button" className={primary} data-testid="venture-expense-status"
          disabled={!draftFrom(view.fields,recovery.current.scope,recovery.current.revision)} onClick={status}>{copy.status}</button>
        <button type="button" className={btn} data-testid="venture-expense-clear-details" onClick={()=>{if(current())retire(true);}}>{copy.clear}</button>
      </>}
    </div>}
    {view.kind==="receipt"&&<div data-testid="venture-expense-receipt" className="space-y-2">
      <p role="status">{view.observed||view.receipt.deduplicated?copy.observed:copy.recorded}</p>
      <p>{copy.reference}: {refCode(view.receipt.scope.venture_id)}</p>
      <p className="font-bold">₹{view.receipt.amount}</p>
      <p>{copy.transaction}: {refCode(view.receipt.transaction_id)}</p>{budget(view.receipt.owner_budget)}
    </div>}
    {view.kind!=="closed"&&view.kind!=="unknown"&&view.kind!=="recover"&&<button type="button" className={btn}
      data-testid="venture-expense-close" onClick={()=>{if(current())retire(true);}}>{copy.close}</button>}
  </section>;
}
