import { useLayoutEffect, useRef, useState } from "react";
import { apiClient, COOKIE_SESSION_SENTINEL, type VentureCaseResponse } from "../../api/client";
import type { components } from "../../api/schema";
import { exactNumber, formatPaise } from "../../i18n/localNumbers";
import { admitLinkedOrderContext, type LinkedOrderContext } from "./linked-order-context";

type Locale="en"|"te"|"hi";
type Request=components["schemas"]["VentureOrderCreateRequest"];
type Workspace=components["schemas"]["VentureOrderWorkspaceResponse"];
type Choice=components["schemas"]["VentureOrderChoice"];
type Props={locale:Locale;token:string;ownerId:string;venture:VentureCaseResponse;currentVisit:()=>boolean;onClose:()=>void;
  onVerified:(workspace:Workspace,choice:Choice,detail:LinkedOrderContext)=>void};
const words={
 en:{title:"Add an order for this business",buyer:"Customer name or short label (no phone number)",item:"What did they order?",quantity:"How many?",unit:"Unit (e.g. pack, item, hour)",total:"Agreed total amount (₹)",day:"Delivery or service date",review:"Review order",confirm:"I confirm this actual order belongs to this business.",save:"Save order for this business",change:"Change order details",back:"Back to saved business",note:"Record only an order the customer has actually agreed to. This does not record a payment, reserve stock or send anything to a customer.",invalid:"Enter the customer label, item, quantity, unit, total and date. Use one number script throughout each amount.",held:"We could not confirm the result. Do not enter another order for this sale. You can retry this exact reviewed order, or return and check the recorded orders.",retry:"Retry the same reviewed order",retired:"This private view closed. Return and check recorded orders before adding another.",busy:"Checking and saving this order…"},
 te:{title:"ఈ వ్యాపారానికి ఆర్డర్ రాయండి",buyer:"కొనేవారి పేరు లేదా చిన్న గుర్తు (ఫోన్ నంబర్ వద్దు)",item:"ఏం ఆర్డర్ ఇచ్చారు?",quantity:"ఎన్ని?",unit:"ఏ కొలత? (ప్యాక్, వస్తువు, గంట)",total:"ఒప్పుకున్న మొత్తం (₹)",day:"సరుకు ఇవ్వాల్సిన లేదా సేవ చేసే తేదీ",review:"ఆర్డర్ వివరాలు చూడండి",confirm:"ఈ నిజమైన ఆర్డర్ ఈ వ్యాపారానికి చెందినదని నిర్ధారిస్తున్నాను.",save:"ఈ వ్యాపారానికి ఆర్డర్ సేవ్ చేయండి",change:"ఆర్డర్ వివరాలు మార్చండి",back:"సేవ్ చేసిన వ్యాపారానికి తిరిగి వెళ్లండి",note:"కొనేవారు నిజంగా ఒప్పుకున్న ఆర్డర్ మాత్రమే రాయండి. డబ్బు వచ్చిందని, సరుకు కేటాయించామని నమోదు కాదు. కొనేవారికి ఏమీ పంపము.",invalid:"కొనేవారి గుర్తు, వస్తువు, సంఖ్య, కొలత, మొత్తం, తేదీ రాయండి. ఒక్కో సంఖ్యలో ఒకే రకం అంకెలు వాడండి.",held:"ఆర్డర్ సేవ్ అయిందో నిర్ధారించలేకపోయాం. ఇదే అమ్మకానికి మరో ఆర్డర్ రాయవద్దు. ఇదే వివరాలతో మళ్లీ ప్రయత్నించండి లేదా పాత ఆర్డర్లు చూడండి.",retry:"ఇదే ఆర్డర్ మళ్లీ ప్రయత్నించండి",retired:"ఈ వ్యక్తిగత పేజీ మూసింది. తిరిగి వెళ్లి నమోదైన ఆర్డర్లు చూడండి.",busy:"ఆర్డర్ చూస్తూ సేవ్ చేస్తున్నాం…"},
 hi:{title:"इस कारोबार के लिए ऑर्डर लिखें",buyer:"ग्राहक का नाम या छोटा पहचान-शब्द (फोन नंबर नहीं)",item:"क्या ऑर्डर मिला?",quantity:"कितने?",unit:"इकाई (जैसे पैक, चीज़, घंटा)",total:"तय कुल रकम (₹)",day:"सामान देने या सेवा की तारीख",review:"ऑर्डर जाँचें",confirm:"मैं पुष्टि करता हूँ कि यह असली ऑर्डर इस कारोबार का है।",save:"इस कारोबार के लिए ऑर्डर सेव करें",change:"ऑर्डर की जानकारी बदलें",back:"सेव किए कारोबार पर लौटें",note:"ग्राहक ने जो ऑर्डर सच में माना है वही लिखें। इससे भुगतान या स्टॉक की बुकिंग नहीं होती, ग्राहक को कुछ भेजा भी नहीं जाता।",invalid:"ग्राहक का नाम, चीज़, संख्या, इकाई, रकम और तारीख लिखें। हर संख्या में एक ही तरह के अंक इस्तेमाल करें।",held:"नतीजा पक्का नहीं हुआ। इसी बिक्री का दूसरा ऑर्डर मत बनाएँ। इसी जाँचे ऑर्डर को फिर कोशिश करें या दर्ज ऑर्डर देखें।",retry:"इसी जाँचे ऑर्डर की फिर कोशिश करें",retired:"यह निजी पेज बंद हो गया। दूसरा ऑर्डर बनाने से पहले दर्ज ऑर्डर देखें।",busy:"ऑर्डर जाँच और सेव कर रहे हैं…"},
} as const;
const input="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised text-ink px-3 py-2";
const button="min-h-[48px] w-full rounded-xl border border-borderStrong px-3 py-2 font-semibold";
const blank={buyer:"",item:"",quantity:"",unit:"",total:"",day:""};
const safe=(s:string,max:number)=>s.length>0&&s.length<=max&&s===s.trim()&&!/[\p{Cc}\p{Cf}\p{Cs}]|https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}|\p{Nd}{7,}/u.test(s);
const uuid=(s:unknown):s is string=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(s);
function csrf(){try{const parts=document.cookie.split(";").map(x=>x.trim()).filter(x=>x.startsWith("sahayak_csrf="));return parts.length===1?decodeURIComponent(parts[0].slice("sahayak_csrf=".length))||null:null}catch{return null}}
function amount(x:unknown){if(typeof x!=="string"&&typeof x!=="number")return null;const a=exactNumber({text:String(x),locale:"en"},"rupees");return a.status==="ok"?a.value:null}
function matches(r:components["schemas"]["VentureOrderCreateResponse"],v:VentureCaseResponse,b:Request){
 const o=r?.order;const l=o?.items?.[0];
 return r?.venture_id===v.venture_id&&r.linked_case_revision===v.case_revision&&typeof r.already_linked==="boolean"&&uuid(o?.id)&&
 o.customer_label===b.customer_label&&o.status==="confirmed"&&o.record_version===1&&o.business_category===v.business_category&&o.unit_label===b.unit&&
 o.scheduled_for===b.scheduled_for&&amount(o.total_amount_inr)===b.total_paise&&amount(o.advance_paid_inr)===0&&amount(o.amount_paid_inr)===0&&amount(o.udhaar_due_inr)===0&&
 o.items.length===1&&l?.name===b.item&&l?.qty===b.quantity&&l?.unit===b.unit;
}
export default function VentureAddOrder({locale,token,ownerId,venture,currentVisit,onClose,onVerified}:Props){
 const w=words[locale];const [draft,setDraft]=useState(blank);
 const [review,setReview]=useState<Request|null>(null),reviewRef=useRef<Request|null>(null);
 const [checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[held,setHeld]=useState(false),[invalid,setInvalid]=useState(false),[retired,setRetired]=useState(false);
 const alive=useRef(false),witness=useRef<string|null>(null),flight=useRef<AbortController|null>(null),dispatched=useRef(false);
 const visit=useRef(currentVisit);useLayoutEffect(()=>{visit.current=currentVisit},[currentVisit]);
 const live=()=>alive.current&&visit.current()&&document.visibilityState==="visible"&&token===COOKIE_SESSION_SENTINEL&&witness.current!==null&&csrf()===witness.current;
 function retire(){alive.current=false;flight.current?.abort();flight.current=null;witness.current=null;reviewRef.current=null;setReview(null);setDraft(blank);setChecked(false);setBusy(false);setHeld(false);setRetired(true)}
 useLayoutEffect(()=>{
  alive.current=true;witness.current=csrf();if(!witness.current||token!==COOKIE_SESSION_SENTINEL||!visit.current()){retire();return}
  const check=()=>{if(!live())retire()},hide=()=>retire();document.addEventListener("visibilitychange",check);window.addEventListener("pagehide",hide);const timer=window.setInterval(check,500);
  return()=>{alive.current=false;flight.current?.abort();flight.current=null;witness.current=null;reviewRef.current=null;document.removeEventListener("visibilitychange",check);window.removeEventListener("pagehide",hide);window.clearInterval(timer)}
 },[token,ownerId,locale,venture]);
 function update(k:keyof typeof blank,value:string){if(!live()||reviewRef.current||flight.current||dispatched.current)return;setDraft(prev=>({...prev,[k]:value}));setInvalid(false)}
 function prepare(){
  if(!live()||flight.current||reviewRef.current||dispatched.current)return;
  const qty=exactNumber({text:draft.quantity,locale},"quantity"),total=exactNumber({text:draft.total,locale},"rupees");
  if(!safe(draft.buyer.trim(),120)||!safe(draft.item.trim(),160)||!safe(draft.unit.trim(),30)||qty.status!=="ok"||total.status!=="ok"||total.value<=0||!/^\d{4}-\d{2}-\d{2}$/u.test(draft.day)||!globalThis.crypto?.randomUUID){setInvalid(true);return}
  const payload:Request={expected_case_revision:venture.case_revision,founder_confirmed:true,operation_id:crypto.randomUUID(),customer_label:draft.buyer.trim(),item:draft.item.trim(),quantity:qty.value,unit:draft.unit.trim(),total_paise:total.value,scheduled_for:draft.day};
  reviewRef.current=payload;setReview(payload);setChecked(false);setInvalid(false)
 }
 async function submit(retry=false){
  const body=reviewRef.current;if(!live()||flight.current||!body||body!==review||(!retry&&!checked)||(retry&&!dispatched.current))return;
  const c=new AbortController();flight.current=c;setBusy(true);setHeld(false);const valid=()=>live()&&flight.current===c&&!c.signal.aborted&&reviewRef.current===body;
  const owner=async()=>{const p=await apiClient.getMe(token,c.signal);if(!valid()||p.id!==ownerId||p.practice_mode_enabled!==false)throw Error("Held")};
  try {
   await owner();if(!valid())return;dispatched.current=true;
   const result=await apiClient.createLinkedVentureOrder(venture.venture_id,body,token,c.signal);
   if(!valid()||!matches(result,venture,body))throw Error("Held");
   await owner();const ws=await apiClient.getVentureOrderWorkspace(venture.venture_id,token,c.signal);await owner();
   const chosen=ws?.linked_orders?.filter(o=>o.order_id===result.order.id);
   if(!valid()||ws.venture_id!==venture.venture_id||ws.case_revision!==venture.case_revision||chosen?.length!==1||chosen[0].linked_case_revision!==venture.case_revision||chosen[0].customer_label!==body.customer_label||chosen[0].scheduled_for!==body.scheduled_for||chosen[0].order_version!==1||chosen[0].order_status!=="confirmed"||ws.available_orders?.some(o=>o.order_id===result.order.id))throw Error("Held");
   const raw=await apiClient.getVentureLinkedOrderDetail(venture.venture_id,result.order.id,token,c.signal);await owner();
   const detail=admitLinkedOrderContext(raw,venture,chosen[0]);
   if(!valid()||!detail?.detail.projection||detail.detail.projection.order_total_paise!==body.total_paise||detail.detail.projection.event_count!==0)throw Error("Held");
   onVerified(ws,chosen[0],detail);
  }catch{if(valid())setHeld(true)}
  finally{if(valid()){flight.current=null;setBusy(false)}}
 }
 const fields=[["buyer",w.buyer,120],["item",w.item,160],["quantity",w.quantity,32],["unit",w.unit,30],["total",w.total,32],["day",w.day,10]] as const;
 return <section data-testid="venture-add-order-panel" className="space-y-3 rounded-xl border border-primary/40 bg-surfaceRaised p-3">
   <h5 className="font-bold">{w.title}</h5><p data-testid="venture-add-order-case"><strong>{venture.label}</strong></p>
   {retired?<p role="status">{w.retired}</p>:<>
   <p className="text-sm text-inkMuted">{w.note}</p>
   {!review?<>
    {fields.map(([key,label,max])=><label className="block space-y-1" key={key}>{label}
     <input className={input} data-testid={"venture-add-order-"+key} type={key==="day"?"date":"text"} inputMode={key==="quantity"?"numeric":key==="total"?"decimal":undefined} maxLength={max} autoComplete="off" disabled={busy} value={draft[key]} onChange={e=>update(key,e.target.value)}/>
    </label>)}
    {invalid&&<p role="alert">{w.invalid}</p>}
    <button type="button" data-testid="venture-add-order-review" className={button+" bg-primary text-primaryInk"} onClick={prepare}>{w.review}</button>
   </>:<div data-testid="venture-add-order-review-panel" className="space-y-2 rounded-lg border border-borderSubtle p-3">
    <p><strong>{review.customer_label}</strong></p><p>{review.item} · {review.quantity} {review.unit}</p><p>{formatPaise(review.total_paise,locale)} · {review.scheduled_for}</p>
    {held&&<p role="status" data-testid="venture-add-order-held">{w.held}</p>}
    {busy&&<p role="status">{w.busy}</p>}
    {!dispatched.current&&!busy&&<><label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" className="h-[48px] w-[48px] min-h-[48px] min-w-[48px] shrink-0 accent-primary" data-testid="venture-add-order-confirm" checked={checked} onChange={e=>setChecked(e.target.checked)}/>{w.confirm}</label>
    <button type="button" className={button+" bg-primary text-primaryInk"} data-testid="venture-add-order-save" disabled={!checked} onClick={()=>void submit()}>{w.save}</button>
    <button type="button" className={button} onClick={()=>{if(!flight.current&&!dispatched.current){reviewRef.current=null;setReview(null);setChecked(false)}}}>{w.change}</button></>}
    {held&&dispatched.current&&<button type="button" className={button+" bg-primary text-primaryInk"} data-testid="venture-add-order-retry" disabled={busy} onClick={()=>void submit(true)}>{w.retry}</button>}
   </div>}
   </>}
   <button type="button" data-testid="venture-add-order-back" className={button} disabled={busy} onClick={onClose}>{w.back}</button>
 </section>
}
