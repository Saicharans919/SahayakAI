import { useLayoutEffect, useRef, useState } from "react";
import { BookOpen, ClipboardList, Landmark, ChevronRight, ChevronDown, Wallet, Boxes, IndianRupee } from "lucide-react";
import type { CanvasLocale } from "../features/founder_canvas/model";
import type { AuthTestTask } from "./authTestTasks";

// These actions lead to actual signed-in test records. They do not run an AI
// planner or simulate a private guest order. No data or case is loaded here.
const copy = {
  en: {
    title:"What would you like to do?",
    boundary:"You are in a test account. Use made-up details; no real money moves. Daily work shows this account’s records, not just one plan.",
    recently:"Last opened",
    other:"More daily work",
    otherHint:"Money owed, materials and prices",
    labels:{
      plan:["Start or continue my business","Open a saved test business idea or start one."],
      orders:["Run my business today","Record or review a test order, delivery or payment."],
      schemes:["Find government help","See official information and what you need to check. This is not approval."],
      cash:["Money received and still owed","See what someone paid and what is still due."],
      stock:["Check materials I have and need","Compare the stock you counted with what an order needs."],
      profit:["Check my selling price and profit","Compare price and known costs. Unknown costs stay unknown."],
    },
  },
  te: {
    title:"ఈ రోజు మీకు ఏ సహాయం కావాలి?",
    boundary:"ఇది పరీక్ష ఖాతా. ఊహించిన వివరాలే ఇవ్వండి. నిజమైన డబ్బు పంపడం లేదు. రోజువారీ పనుల్లో ఈ ఖాతా లెక్కలు కనిపిస్తాయి, ఒక్క వ్యాపార ఆలోచనవే కాదు.",
    recently:"చివరగా చూసిన పని",
    other:"రోజూ చేసే మిగతా పనులు",
    otherHint:"రావాల్సిన డబ్బు, సరుకులు, ధరలు",
    labels:{
      plan:["నా వ్యాపారం మొదలు పెట్టాలి లేదా కొనసాగించాలి","ముందు రాసిన పరీక్ష ఆలోచన చూడండి. లేక కొత్త ఆలోచన రాయండి."],
      orders:["ఈరోజు వ్యాపారం చూసుకోవాలి","పరీక్ష ఆర్డర్, సరుకు ఇచ్చిన సంగతి, డబ్బు వచ్చిన సంగతి నమోదు చేయండి లేదా చూడండి."],
      schemes:["ప్రభుత్వ సహాయం తెలుసుకోవాలి","అధికారిక సమాచారం, ఇంకా ఏం తెలుసుకోవాలో చూడండి. ఇది అనుమతి కాదు."],
      cash:["డబ్బు ఎంత వచ్చింది? ఇంకా ఎంత రావాలి?","ఎవరు ఎంత ఇచ్చారు, ఇంకా ఎంత ఇవ్వాలో చూడండి."],
      stock:["నా దగ్గర సరుకు ఎంత ఉంది? ఇంకా ఎంత కావాలి?","లెక్కపెట్టిన సరుకు, ఆర్డర్‌కు కావాల్సిన సరుకు పోల్చండి."],
      profit:["అమ్మే ధర, లాభం చూడాలి","అమ్మే ధరను తెలిసిన ఖర్చుతో పోల్చండి. తెలియని ఖర్చు ఊహించము."],
    },
  },
  hi: {
    title:"आज आपको किस काम में मदद चाहिए?",
    boundary:"यह टेस्ट खाता है। सिर्फ़ बनाई हुई जानकारी दें। असली पैसे नहीं भेजे जाते। रोज़ के काम में इस खाते के रिकॉर्ड दिखते हैं, सिर्फ़ एक प्लान के नहीं।",
    recently:"पिछली बार खोला",
    other:"रोज़ के दूसरे काम",
    otherHint:"बाकी पैसा, सामान और कीमत",
    labels:{
      plan:["अपना कारोबार शुरू करें या आगे बढ़ाएँ","पहले से सेव किया टेस्ट विचार खोलें या नया बनाएँ।"],
      orders:["आज का कारोबार सँभालें","टेस्ट ऑर्डर, सामान देने या पैसे मिलने की जानकारी दर्ज करें या देखें।"],
      schemes:["सरकारी मदद की जानकारी लें","आधिकारिक जानकारी और आगे क्या पूछना है देखें। यह मंज़ूरी नहीं है।"],
      cash:["कितना पैसा मिला, कितना बाकी है?","किसने कितना दिया और कितना बाकी है देखें।"],
      stock:["मेरे पास कितना सामान है, कितना चाहिए?","गिने हुए सामान और ऑर्डर के लिए ज़रूरी सामान की तुलना करें।"],
      profit:["बिक्री की कीमत और मुनाफा देखें","कीमत और मालूम खर्च की तुलना करें। अनजान खर्च नहीं मानेंगे।"],
    },
  },
} as const;

const primaryTasks=["plan","orders","schemes"] as const;
const secondaryTasks=["cash","stock","profit"] as const;
const icons={plan:BookOpen,orders:ClipboardList,schemes:Landmark,cash:Wallet,stock:Boxes,profit:IndianRupee};

export function AuthTestOwnerDashboard({locale,lastTask,onChoose,privacyHidden,registerPrivacy}:{
  locale:CanvasLocale;lastTask:AuthTestTask|null;onChoose:(task:AuthTestTask)=>void;privacyHidden:boolean;
  registerPrivacy:(retire:()=>void)=>()=>void;
}) {
  const w=copy[locale];
  const live=useRef<object|null>(null), disclosureLease=useRef<object|null>(null),heading=useRef<HTMLHeadingElement>(null);
  const [disclosure,setDisclosure]=useState<object|null>(null), token={};
  const opened=disclosure!==null;
  // Every committed render is its own navigation authority. A retained
  // callback from Hide, close, exit, language switch or earlier owner cannot
  // open a new view. The surrounding owner tree is keyed to owner/generation.
  useLayoutEffect(()=>{live.current=token;return()=>{live.current=null}},[token]);
  useLayoutEffect(()=>{heading.current?.focus()},[locale]);
  useLayoutEffect(()=>{
    disclosureLease.current=null;setDisclosure(null);
  },[locale,privacyHidden]);
  useLayoutEffect(()=>registerPrivacy(()=>{
    // The header invokes this synchronously before requesting the privacy
    // state change; a retained click cannot navigate in that same batch.
    live.current=null;disclosureLease.current=null;setDisclosure(null);
  }),[registerPrivacy]);
  function toggle() {
    if(live.current!==token)return;
    const next=disclosureLease.current?null:{};
    live.current=null; disclosureLease.current=next;setDisclosure(next);
  }
  function choose(task:AuthTestTask,secondary:boolean) {
    if(live.current!==token||(secondary&&(!disclosure||disclosureLease.current!==disclosure)))return;
    live.current=null;disclosureLease.current=null;onChoose(task);
  }
  const recent=privacyHidden?null:lastTask;
  function card(key:AuthTestTask,secondary=false) {
    const Icon=icons[key];
    return <button key={key} type="button" data-testid={"auth-task-"+key}
      className={"grid min-h-[64px] w-full min-w-0 grid-cols-[36px_minmax(0,1fr)_18px] items-center gap-3 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-3 text-start hover:border-primary "+(key==="plan"?"border-primary bg-primarySoft/30":"")}
      onClick={()=>choose(key,secondary)}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primarySoft text-primary"><Icon aria-hidden="true" className="size-5"/></span>
      <span className="min-w-0 break-words">
        {recent===key&&<span className="block text-xs font-semibold text-primary">{w.recently}</span>}
        <span className="block text-base font-bold leading-snug text-ink">{w.labels[key][0]}</span>
        <span className="mt-1 block text-sm leading-snug text-inkMuted">{w.labels[key][1]}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-[18px] text-inkMuted"/>
    </button>;
  }
  return <section data-testid="auth-test-task-menu" lang={locale} className="auth-task-menu min-w-0 space-y-4">
    <header className="space-y-1"><h1 ref={heading} tabIndex={-1} className="text-2xl font-extrabold leading-tight outline-offset-4">{w.title}</h1><p className="text-sm text-inkMuted">{w.boundary}</p></header>
    <div data-testid="auth-owner-primary-actions" className="grid min-w-0 gap-3">
      {primaryTasks.map(key=>card(key))}
    </div>
    <section className="space-y-2 rounded-xl border border-borderSubtle p-2">
      <button type="button" onClick={toggle} aria-controls="auth-owner-secondary-actions" aria-expanded={opened}
        data-testid="auth-owner-more-work" className="flex min-h-[56px] w-full min-w-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-start">
        <span className="min-w-0 break-words"><strong className="block">{w.other}</strong><span className="block text-sm text-inkMuted">{w.otherHint}</span>
          {recent&&secondaryTasks.some(key=>key===recent)&&!opened&&<span className="block text-xs font-semibold text-primary">{w.recently}: {w.labels[recent][0]}</span>}
        </span><ChevronDown aria-hidden="true" className={"size-5 shrink-0 text-inkMuted "+(opened?"rotate-180":"")}/>
      </button>
      <div id="auth-owner-secondary-actions" hidden={!opened} className="grid min-w-0 gap-2">
        {opened&&disclosure&&secondaryTasks.map(key=>card(key,true))}
      </div>
    </section>
  </section>;
}
