import {useLayoutEffect,useRef,useState} from "react";
import {apiClient,ApiError,COOKIE_SESSION_SENTINEL,type VentureCaseResponse,type VentureReviewedPlanResponse} from "../../api/client";
import {cashReviewDay} from "../cofounder_context/cash-review-day";
import {roadmapPhaseKeys} from "../cofounder_context/planner-roadmap";
import {plannerDisplayTextSafe} from "../cofounder_context/planner-ui-contract";
import {redactFounderText} from "../../screens/CoFounderWorkspace";

type Locale="en"|"te"|"hi";
const copy={
 en:{title:"Your reviewed setup plan",next:"Next thing to check",note:"This is the plan you reviewed, not verified evidence or permission to spend or start. Nothing is ordered or paid here.",stale:"This is an older plan. Your business or the date has changed. Check the current situation before relying on it.",plan:"All setup steps",loading:"Reading your saved plan…",missing:"No reviewed plan is available here.",held:"We could not confirm this saved plan. Close it and check again.",saved:"Saved plan",date:"Checked on",version:"Saved version",chosen:"Chosen suggestion",language:"Saved in a different language.",pending:"Still to check",blocked:"Need more information",ready_to_review:"Ready for you to check"},
 te:{title:"మీరు చూసిన వ్యాపార ప్లాన్",next:"ఇప్పుడు తెలుసుకోవాల్సిన పని",note:"ఇది మీరు చూసిన ప్లాన్ మాత్రమే. ఖర్చు చేయడానికి లేదా వ్యాపారం మొదలుపెట్టడానికి అనుమతి కాదు. ఇక్కడ ఆర్డర్, చెల్లింపు జరగవు.",stale:"ఇది పాత ప్లాన్. వ్యాపార వివరాలు లేదా తేదీ మారాయి. దీనిపై ఆధారపడే ముందు ఇప్పటి వివరాలు చూసుకోండి.",plan:"వ్యాపారం ఏర్పాట్ల దశలు",loading:"సేవ్ చేసిన ప్లాన్ చూస్తున్నాం…",missing:"ఇక్కడ మీరు చూసి సేవ్ చేసిన ప్లాన్ లేదు.",held:"సేవ్ చేసిన ప్లాన్ నిర్ధారించలేకపోయాం. మూసివేసి మళ్లీ చూడండి.",saved:"సేవ్ చేసిన ప్లాన్",date:"చూసిన తేదీ",version:"సేవ్ చేసిన వెర్షన్",chosen:"ఎంచుకున్న ఆలోచన",language:"ఇది వేరే భాషలో సేవ్ అయింది.",pending:"ఇంకా చూడాలి",blocked:"మరిన్ని వివరాలు కావాలి",ready_to_review:"మీరు చూసుకోవాలి"},
 hi:{title:"आपका जाँचा हुआ कारोबार प्लान",next:"अब क्या पता करना है",note:"यह आपका जाँचा हुआ प्लान है, पक्का सबूत या खर्च करने या कारोबार शुरू करने की मंज़ूरी नहीं। यहाँ कोई ऑर्डर या भुगतान नहीं होता।",stale:"यह पुराना प्लान है। कारोबार की जानकारी या तारीख बदल गई है। इस पर भरोसा करने से पहले अभी की स्थिति जाँचें।",plan:"कारोबार की तैयारी के सभी कदम",loading:"सेव किया प्लान देख रहे हैं…",missing:"यहाँ कोई जाँचा हुआ प्लान उपलब्ध नहीं है।",held:"सेव किया प्लान पक्का नहीं हुआ। बंद करके फिर देखें।",saved:"सेव किया प्लान",date:"जिस तारीख को देखा",version:"सेव किया संस्करण",chosen:"चुना गया सुझाव",language:"यह दूसरी भाषा में सेव किया गया था।",pending:"अभी जाँचना बाकी है",blocked:"और जानकारी चाहिए",ready_to_review:"आप जाँच सकते हैं"},
} as const;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const safe=(v:unknown,n:number):v is string=>typeof v==="string"&&v.trim()===v&&v.length>0&&Array.from(v).length<=n&&plannerDisplayTextSafe(v,redactFounderText)&&!/(?:https?:\/\/|www\.|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?<!\p{Nd})[6-9]\p{Nd}{9}(?!\p{Nd}))/iu.test(v.normalize("NFKC"));
const list=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=12&&v.every(s=>safe(s,240))&&new Set(v).size===v.length;
const token=(v:unknown)=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(v);
const dayValid=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/u.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function admitReviewedPlan(raw:unknown,venture:VentureCaseResponse,day:string):VentureReviewedPlanResponse|null{
 if(venture.status==="revoked"||!exact(raw,["venture_id","saved_venture_revision","current_venture_revision","planner_ref","locale","status","stale","chosen_model_title","phases","next_task","action_authorized"])||raw.venture_id!==venture.venture_id||raw.saved_venture_revision!==1||raw.current_venture_revision!==venture.case_revision||raw.status!=="provisional"||raw.action_authorized!==false||(typeof raw.locale!=="string"||!["en","te","hi"].includes(raw.locale))||!safe(raw.chosen_model_title,100))return null;
 const ref=raw.planner_ref;if(!exact(ref,["case_id","snapshot_id","revision","as_of"])||!token(ref.case_id)||!token(ref.snapshot_id)||typeof ref.revision!=="number"||!Number.isSafeInteger(ref.revision)||ref.revision<1||!dayValid(ref.as_of)||typeof ref.as_of!=="string"||ref.as_of>day||raw.stale!==(venture.case_revision!==1||venture.status!=="active"||ref.as_of!==day))return null;
 if(!Array.isArray(raw.phases)||raw.phases.length!==roadmapPhaseKeys.length||!raw.phases.every((p,i)=>exact(p,["phase_key","title","guidance","status","unknowns"])&&p.phase_key===roadmapPhaseKeys[i]&&safe(p.title,120)&&safe(p.guidance,500)&&typeof p.status==="string"&&["pending","ready_to_review","blocked"].includes(p.status)&&list(p.unknowns)))return null;
 const task=raw.next_task;if(!exact(task,["id","title","reason","status","unknowns"])||!token(task.id)||!safe(task.title,120)||!safe(task.reason,280)||task.status!=="ready_to_review"||!list(task.unknowns))return null;
 return structuredClone(raw) as VentureReviewedPlanResponse;
}
function readableCsrf():string|null{
 try{
  const values=document.cookie.split(";").map(s=>s.trim()).filter(s=>s.startsWith("sahayak_csrf="));
  return values.length===1?decodeURIComponent(values[0].slice("sahayak_csrf=".length))||null:null;
 }catch{return null}
}
export default function ReviewedPlanSnapshot({ownerId,token:auth,locale,venture}:{ownerId:string;token:string;locale:Locale;venture:VentureCaseResponse}){
 const w=copy[locale],root=useRef<HTMLElement>(null),generation=useRef(0),abort=useRef<AbortController|null>(null),witness=useRef<{day:string;csrf:string|null}|null>(null);
 const [open,setOpen]=useState(false),[state,setState]=useState<"idle"|"loading"|"missing"|"held">("idle"),[plan,setPlan]=useState<VentureReviewedPlanResponse|null>(null);
 function close(){generation.current++;abort.current?.abort();abort.current=null;witness.current=null;setOpen(false);setPlan(null);setState("idle")}
 const stillPrivate=()=>!!root.current?.isConnected&&document.visibilityState==="visible"&&witness.current!==null&&cashReviewDay()===witness.current.day&&(auth===COOKIE_SESSION_SENTINEL&&!!witness.current.csrf&&readableCsrf()===witness.current.csrf);
 useLayoutEffect(()=>{
  const check=()=>{if(witness.current&&!stillPrivate())close()};
  const pagehide=()=>close();document.addEventListener("visibilitychange",check);window.addEventListener("pagehide",pagehide);const timer=window.setInterval(check,500);
  return()=>{generation.current++;abort.current?.abort();witness.current=null;document.removeEventListener("visibilitychange",check);window.removeEventListener("pagehide",pagehide);window.clearInterval(timer)};
 },[auth,ownerId,locale,venture.venture_id,venture.case_revision]);
 async function show(){
  // One explicit local disclosure; no model or financial operations.
  if(witness.current||auth!==COOKIE_SESSION_SENTINEL||venture.status==="revoked"||!root.current?.isConnected||document.visibilityState!=="visible")return;
  const g=++generation.current,c=new AbortController(),day=cashReviewDay(),csrf=auth===COOKIE_SESSION_SENTINEL?readableCsrf():null;
  witness.current={day,csrf};abort.current=c;setOpen(true);setState("loading");setPlan(null);
  const current=()=>generation.current===g&&!c.signal.aborted&&stillPrivate();
  try{
   if(!current())throw Error("held");
   const before=await apiClient.getMe(auth,c.signal);if(!current()||before.id!==ownerId||before.practice_mode_enabled!==false)throw Error("held");
   const raw=await apiClient.getReviewedVenturePlan(venture.venture_id,auth,c.signal);
   const admitted=admitReviewedPlan(raw,venture,day);
   const after=await apiClient.getMe(auth,c.signal);if(!current()||!admitted||after.id!==ownerId||after.practice_mode_enabled!==false)throw Error("held");
   setState("idle");setPlan(admitted);
  }catch(e){if(generation.current===g&&!c.signal.aborted){setPlan(null);setState(e instanceof ApiError&&e.status===404?"missing":"held")}}
 }
 return <section ref={root} className="min-w-0 rounded-xl border border-borderSubtle bg-surfaceRaised p-3" data-testid="venture-reviewed-plan">
  <button type="button" className="min-h-[48px] w-full text-start font-bold text-ink" aria-expanded={open} data-testid="venture-reviewed-plan-open" onClick={()=>open?close():void show()}>{w.title} <span aria-hidden="true">{open?"−":"+"}</span></button>
  {open&&<div className="space-y-3 text-sm text-ink" data-testid="venture-reviewed-plan-content">
   {state!=="idle"&&<p role="status">{state==="loading"?w.loading:state==="missing"?w.missing:w.held}</p>}
   {plan&&stillPrivate()&&<><p className="text-inkMuted">{w.note}</p><p className="font-semibold">{w.saved}: {venture.label} · {w.version} {plan.saved_venture_revision} · {w.date}: {plan.planner_ref.as_of}</p><p><strong>{w.chosen}:</strong> <span lang={plan.locale}>{plan.chosen_model_title}</span></p>
    {plan.locale!==locale&&<p>{w.language}</p>}
    {plan.stale?<p role="status" className="rounded bg-surfaceSubtle p-2" data-testid="venture-reviewed-plan-stale">{w.stale}</p>:<div className="rounded-lg border border-primary/40 p-3 space-y-1" lang={plan.locale} data-testid="venture-reviewed-plan-next"><p className="font-bold" lang={locale}>{w.next}</p><p className="text-base font-bold">{plan.next_task.title}</p><p>{plan.next_task.reason}</p>{plan.next_task.unknowns.length>0&&<ul className="list-disc ps-5">{plan.next_task.unknowns.map(x=><li key={x}>{x}</li>)}</ul>}</div>}
    <details><summary className="min-h-[48px] cursor-pointer font-semibold">{w.plan} (12)</summary><ol className="list-decimal ps-6 space-y-3" lang={plan.locale}>{plan.phases.map(p=><li key={p.phase_key}><p className="font-bold">{p.title}</p><p className="font-semibold text-inkMuted" lang={locale}>{w[p.status]}</p><p>{p.guidance}</p>{p.unknowns.length>0&&<ul className="list-disc ps-5 text-inkMuted">{p.unknowns.map(x=><li key={x}>{x}</li>)}</ul>}</li>)}</ol></details>
   </>}
  </div>}
 </section>;
}
