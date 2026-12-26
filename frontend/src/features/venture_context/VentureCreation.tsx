import { useLayoutEffect, useRef, useState } from "react";
import { apiClient, validVentureCreationLabel, type VentureCreationPreview, type VentureCreationProof, type VentureCreationReceipt } from "../../api/client";

type Locale="en"|"te"|"hi";
type View={kind:"closed"|"loading"|"held"|"unknown"}|
  {kind:"draft";label:string}|{kind:"review";preview:VentureCreationPreview}|
  {kind:"receipt";receipt:VentureCreationReceipt};
type Pending={controller:AbortController;epoch:number;started:boolean;dispatched:VentureCreationProof|null;
  recover:VentureCreationProof|null;work:(pending:Pending)=>Promise<void>};
type Props={locale:Locale;token:string;recovery:{current:VentureCreationProof|null};
  routeScope:object;registerPrivacy:(retire:()=>void)=>()=>void;isCurrent:()=>boolean};

const words={
  en:{
    title:"Add a business",open:"Name a new business",label:"Business name",
    intro:"Use a name you choose. Do not put phone numbers, addresses or ID details here. This is separate from your account-wide plan and money.",
    review:"Review this name",invalid:"Use a business name of up to 80 characters, without personal contact or ID details.",
    reviewText:"Check the exact name. Confirming creates a new business reference only; it does not select a review visit or move any records.",
    confirm:"Confirm and create",edit:"Change name",expires:"Review expires (UTC)",busy:"Checking the server.",
    held:"A verified creation is not available. No new business reference is confirmed.",
    unknown:"We cannot yet verify whether this creation completed. Do not create another reference to recover it.",
    unknownLimit:"Only the exact recovery reference is held in this running account session. The name is cleared when you hide or leave. Reopening the app does not recover the proof.",
    status:"Check this exact creation",recorded:"Business reference recorded",reference:"Reference",created:"Recorded at (UTC)",
    next:"Open business references separately when you want to choose a review visit. Your account-wide records have not moved.",
    close:"Close creation",
  },
  te:{
    title:"కొత్త వ్యాపారం",open:"కొత్త వ్యాపారానికి పేరు పెట్టండి",label:"వ్యాపారం పేరు",
    intro:"మీకు నచ్చిన పేరు పెట్టండి. ఫోన్ నంబరు, చిరునామా లేదా గుర్తింపు వివరాలు రాయవద్దు. ఇది మీ ఖాతా ప్రణాళిక, డబ్బుకు వేరు.",
    review:"ఈ పేరు పరిశీలించండి",invalid:"వ్యాపారం పేరు 80 అక్షరాల లోపు, వ్యక్తిగత సంప్రదింపు లేదా గుర్తింపు వివరాలు లేకుండా ఇవ్వండి.",
    reviewText:"పేరు సరిగ్గా ఉందో చూడండి. నిర్ధారిస్తే కొత్త వ్యాపారం రిఫరెన్స్ మాత్రమే ఏర్పడుతుంది. సమీక్ష ఎంపిక లేదా రికార్డుల మార్పు జరగదు.",
    confirm:"నిర్ధారించి సృష్టించండి",edit:"పేరు మార్చండి",expires:"పరిశీలన గడువు (UTC)",busy:"సర్వర్‌లో పరిశీలిస్తున్నాం.",
    held:"నిర్ధారించిన కొత్త వ్యాపారం అందుబాటులో లేదు. కొత్త రిఫరెన్స్ నిర్ధారించలేదు.",
    unknown:"వ్యాపారం ఏర్పడిందో లేదో ఇంకా నిర్ధారించలేకపోయాం. తెలుసుకోవడానికి మరో కొత్త రిఫరెన్స్ సృష్టించవద్దు.",
    unknownLimit:"ఈ ఖాతా సెషన్‌లో మాత్రమే పరిశీలనకు రిఫరెన్స్ ఉంటుంది. దాచినప్పుడు లేదా వెళ్లినప్పుడు పేరు తొలగుతుంది. యాప్ తిరిగి తెరిస్తే ఈ ఆధారం తిరిగి రాదు.",
    status:"ఈ వ్యాపారాన్నే మళ్లీ పరిశీలించండి",recorded:"వ్యాపారం రిఫరెన్స్ నమోదైంది",reference:"రిఫరెన్స్",created:"నమోదైన సమయం (UTC)",
    next:"సమీక్ష కోసం తర్వాత వ్యాపార రిఫరెన్స్‌లను విడిగా తెరవండి. మీ ఖాతాలోని పాత రికార్డులు మారలేదు.",
    close:"పేరు పెట్టడం మూసివేయండి",
  },
  hi:{
    title:"नया व्यवसाय जोड़ें",open:"नए व्यवसाय का नाम रखें",label:"व्यवसाय का नाम",
    intro:"अपनी पसंद का नाम रखें। फ़ोन नंबर, पता या पहचान की जानकारी यहाँ न लिखें। यह खाते की योजना और पैसे से अलग है।",
    review:"इस नाम की जाँच करें",invalid:"80 वर्णों तक का व्यवसाय नाम दें, निजी संपर्क या पहचान की जानकारी के बिना।",
    reviewText:"ठीक वही नाम पढ़ें। पुष्टि से केवल नया व्यवसाय संदर्भ बनेगा। समीक्षा का चयन या रिकॉर्ड का स्थान बदलना इससे नहीं होगा।",
    confirm:"पुष्टि करके बनाएँ",edit:"नाम बदलें",expires:"समीक्षा की समय सीमा (UTC)",busy:"सर्वर पर जाँच हो रही है।",
    held:"सत्यापित निर्माण उपलब्ध नहीं है। नए व्यवसाय संदर्भ की पुष्टि नहीं हुई है।",
    unknown:"अभी यह पुष्टि नहीं हो पाई कि नया व्यवसाय बना या नहीं। जानने के लिए दूसरा संदर्भ न बनाएँ।",
    unknownLimit:"केवल इस चालू खाता सत्र में ठीक वही जाँच संदर्भ रहता है। छिपाने या बाहर जाने पर नाम हटता है। ऐप दोबारा खोलने पर यह प्रमाण वापस नहीं आता।",
    status:"ठीक इसी व्यवसाय की जाँच करें",recorded:"व्यवसाय संदर्भ दर्ज हुआ",reference:"संदर्भ",created:"दर्ज होने का समय (UTC)",
    next:"समीक्षा चुनने के लिए अलग से व्यवसाय संदर्भ खोलें। खाते के पुराने रिकॉर्ड नहीं बदले हैं।",
    close:"नाम रखना बंद करें",
  },
} as const;

const refCode=(id:string)=>id.slice(0,8)+"."+id.slice(-8);
async function fingerprint(label:string):Promise<string>{
  if(!validVentureCreationLabel(label)||!globalThis.crypto?.subtle)throw Error("Local review unavailable");
  const bytes=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(label));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
}

export default function VentureCreation({locale,token,recovery,routeScope,registerPrivacy,isCurrent}:Props){
  const copy=words[locale];
  const initial=():View=>({kind:recovery.current?"unknown":"closed"});
  const [view,setView]=useState<View>(initial);
  const latest=useRef<View>(view),epoch=useRef(0),alive=useRef(false),flight=useRef<Pending|null>(null);
  const scope=useRef(isCurrent);
  useLayoutEffect(()=>{scope.current=isCurrent;},[isCurrent]);
  function update(next:View){latest.current=next;setView(next);}
  // Only an actual dispatched and unacknowledged confirm leaves a proof.
  // No raw name, preview expiry object, token or receipt is retained here.
  function retire(show:boolean){
    epoch.current++;
    const pending=flight.current;flight.current=null;
    if(pending?.dispatched)recovery.current=pending.dispatched;
    pending?.controller.abort();
    if(show&&alive.current)update(initial());
  }
  useLayoutEffect(()=>{
    alive.current=true;update(initial());
    const unregister=registerPrivacy(()=>retire(true));
    return ()=>{alive.current=false;retire(false);unregister();};
  },[token,locale,routeScope,recovery,registerPrivacy]);
  const renderEpoch=epoch.current;
  function current(){return alive.current&&scope.current()&&epoch.current===renderEpoch&&latest.current===view;}
  function pendingCurrent(p:Pending){return alive.current&&scope.current()&&flight.current===p&&
    epoch.current===p.epoch&&!p.controller.signal.aborted&&recovery.current===p.recover;}
  function choose(next:View){
    if(current()&&!flight.current&&!recovery.current)update(next);
  }
  function begin(work:Pending["work"],recover:VentureCreationProof|null=null){
    if(!current()||flight.current||recovery.current!==recover)return;
    flight.current={controller:new AbortController(),epoch:epoch.current,started:false,dispatched:null,recover,work};
    update({kind:"loading"});
  }
  useLayoutEffect(()=>{
    const pending=flight.current;
    if(view.kind!=="loading"||latest.current!==view||!pending||pending.started||!pendingCurrent(pending))return;
    pending.started=true;void pending.work(pending);
  },[view]);
  function finish(p:Pending,next:View){
    if(!pendingCurrent(p))return;
    flight.current=null;
    if(p.dispatched&&next.kind==="unknown")recovery.current=p.dispatched;
    update(recovery.current?{kind:"unknown"}:next);
  }
  function preview(){
    if(view.kind!=="draft"||!validVentureCreationLabel(view.label))return;
    const label=view.label;
    begin(async p=>{
      try{
        const result=await apiClient.previewVentureCreation({label},token,p.controller.signal);
        finish(p,result.status==="preview"?{kind:"review",preview:result.preview}:{kind:"held"});
      }catch{finish(p,{kind:"held"});}
    });
  }
  function confirm(){
    if(view.kind!=="review")return;
    const proposal=view.preview;
    begin(async p=>{
      try{
        const labelFingerprint=await fingerprint(proposal.label);
        // Hashing is asynchronous; an edit/navigation/Hide before the actual
        // request must not dispatch or invent an uncertain command.
        if(!pendingCurrent(p))return;
        p.dispatched={creation_id:proposal.creation_id,venture_id:proposal.venture_id,
          review_key:proposal.review_key,labelFingerprint};
        const result=await apiClient.confirmVentureCreation({preview:proposal,confirmed:true},token,p.controller.signal);
        if(result.status==="recorded"||result.status==="already_recorded")finish(p,{kind:"receipt",receipt:result.receipt});
        else finish(p,result.status==="unknown_completion"?{kind:"unknown"}:{kind:"held"});
      }catch{finish(p,p.dispatched?{kind:"unknown"}:{kind:"held"});}
    });
  }
  function readExact(){
    const proof=recovery.current;
    if(view.kind!=="unknown"||!proof)return;
    begin(async p=>{
      try{
        const {creation_id,venture_id,review_key,labelFingerprint}=proof;
        const result=await apiClient.readVentureCreation({creation_id,venture_id,review_key},token,p.controller.signal);
        if(result.status!=="observed"){finish(p,{kind:"unknown"});return;}
        const actual=await fingerprint(result.receipt.label);
        if(!pendingCurrent(p))return;
        if(actual!==labelFingerprint){finish(p,{kind:"unknown"});return;}
        // Exact read-only status resolves only this specific command. No
        // second confirm or new identity request is used for recovery.
        flight.current=null;recovery.current=null;
        update({kind:"receipt",receipt:result.receipt});
      }catch{finish(p,{kind:"unknown"});}
    },proof);
  }
  const btn="min-h-[48px] min-w-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold text-ink disabled:opacity-50";
  const primary=btn+" border-primary bg-primarySoft text-primary";
  return <section data-testid="venture-creation-panel" className="space-y-3 rounded-xl border border-borderStrong p-3">
    <h4 className="font-extrabold">{copy.title}</h4>
    <p className="text-sm text-inkMuted">{copy.intro}</p>
    {view.kind==="closed"&&<button type="button" data-testid="venture-creation-open" className={primary}
      onClick={()=>choose({kind:"draft",label:""})}>{copy.open}</button>}
    {view.kind==="draft"&&<>
      <label className="block text-sm font-bold" htmlFor="venture-creation-label">{copy.label}</label>
      <input id="venture-creation-label" data-testid="venture-creation-label" type="text" autoComplete="off" spellCheck={false}
        className="w-full min-h-[48px] rounded-lg border border-borderStrong bg-surface px-3"
        value={view.label} onChange={e=>choose({kind:"draft",label:e.currentTarget.value})}/>
      {view.label!==""&&!validVentureCreationLabel(view.label)&&<p role="status">{copy.invalid}</p>}
      <button type="button" className={primary} data-testid="venture-creation-preview" disabled={!validVentureCreationLabel(view.label)}
        onClick={preview}>{copy.review}</button>
    </>}
    {view.kind==="review"&&<>
      <p>{copy.reviewText}</p>
      <p className="font-bold break-words" data-testid="venture-creation-review-name">{view.preview.label}</p>
      <p className="text-xs">{copy.expires}: <time>{view.preview.expires_at}</time></p>
      <button type="button" className={primary} data-testid="venture-creation-confirm" onClick={confirm}>{copy.confirm}</button>
      <button type="button" className={btn} data-testid="venture-creation-edit" onClick={()=>choose({kind:"draft",label:view.preview.label})}>{copy.edit}</button>
    </>}
    {view.kind==="loading"&&<p role="status">{copy.busy}</p>}
    {view.kind==="held"&&<p role="status" data-testid="venture-creation-held">{copy.held}</p>}
    {view.kind==="unknown"&&<div role="status" data-testid="venture-creation-unknown" className="space-y-2">
      <p>{copy.unknown}</p><p className="text-xs">{copy.unknownLimit}</p>
      <button type="button" className={primary} data-testid="venture-creation-status" onClick={readExact}>{copy.status}</button>
    </div>}
    {view.kind==="receipt"&&<div data-testid="venture-creation-receipt" className="space-y-2">
      <p role="status">{copy.recorded}</p>
      <p className="font-bold break-words">{view.receipt.label}</p>
      <p>{copy.reference}: {refCode(view.receipt.venture_id)}</p>
      <p className="text-xs">{copy.created}: <time>{view.receipt.created_at}</time></p>
      <p className="text-sm">{copy.next}</p>
    </div>}
    {view.kind!=="closed"&&view.kind!=="unknown"&&<button type="button" className={btn}
      data-testid="venture-creation-close" onClick={()=>{if(current())retire(true);}}>{copy.close}</button>}
  </section>;
}
