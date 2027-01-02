import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {apiClient,COOKIE_SESSION_SENTINEL,type OrderResponse} from "../../api/client";
import {materialOrders,materialOrderDays,usableMaterial,materialRequest,materialResult,literalQty,linkedMaterialLine,matchLinkedMaterialLine,sameMaterialLine,type LinkedMaterialTarget,type MaterialSource,type MaterialResult} from "./material-line-review";
import {materialReviewCopy as copy} from "./material-line-copy";
import {MaterialUsableCount} from "../../demo/MaterialUsableCount";
import {validTestLedgerProjection} from "../order_ledger/test-recovery";
import type {components} from "../../api/schema";
const fictional=import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true";
const stageCopy={note:["This is a fictional order and material, separate from your imported venture. Choose the exact order date and check a recipe; no stock or money is changed.","ఇది మీరు తెచ్చుకున్న వ్యాపారానికి వేరైన ఊహాత్మక ఆర్డరు, సరుకు. ఆర్డరు తేదీని ఎంచుకొని లెక్క చూడండి. స్టాక్ లేదా డబ్బు మారదు.","यह आपके लाए कारोबार से अलग काल्पनिक ऑर्डर और सामग्री है। सही ऑर्डर की तारीख चुनकर हिसाब जांचें। स्टॉक या पैसे में बदलाव नहीं होगा."],sent:["This checks only the selected fictional record references, date, line and recipe. Nothing is sent or saved outside this visit.","ఎంచుకున్న ఊహాత్మక రికార్డులు, తేదీ, పరిమాణాలు మాత్రమే ఇక్కడ చూస్తాం. ఈసారి బయటకు ఏదీ పంపం లేదా దాచం.","केवल चुने काल्पनिक रिकॉर्ड, तारीख, मात्रा और हिसाब की जांच होती है। इस बार के बाहर कुछ भेजा या सहेजा नहीं जाता."],date:["Fictional confirmed order date", "ఊహాత్మక నిర్ధారించిన ఆర్డరు తేదీ", "काल्पनिक पक्के ऑर्डर की तारीख"],noDate:["No confirmed fictional order is available; nothing is inferred.","నిర్ధారించిన ఊహాత్మక ఆర్డరు లేదు. ఏదీ ఊహించం.","कोई पक्का काल्पनिक ऑर्डर उपलब्ध नहीं है। कुछ अनुमान नहीं लगाया जाता."]} as const;
type Props={token:string;language:"en"|"te"|"hi";orders:readonly OrderResponse[];materials:readonly MaterialSource[];current:()=>boolean;initialLinkedMaterial?:LinkedMaterialTarget};
type Draft={open:boolean;day:string;line:string;stock:string;out:string;input:string;attest:boolean;status:"idle"|"waiting"|"held"|"ready";result:MaterialResult|null};
const blank=():Draft=>({open:false,day:"",line:"",stock:"",out:"",input:"",attest:false,status:"idle",result:null});
const directCopy={held:["The linked order line is no longer verified or is already handed over. Return to the saved business and refresh; no material check was sent.","కలిపిన ఆర్డర్ వస్తువు మారింది లేదా సరుకు ఇచ్చేశారు. సేవ్ చేసిన ప్లాన్‌కు తిరిగి వెళ్లి మళ్లీ చూడండి; సరుకు లెక్క పంపలేదు.","जुड़ी चीज़ की पुष्टि नहीं रही या सुपुर्दगी हो चुकी है। सेव किए प्लान पर लौटकर फिर देखें; सामान की जाँच नहीं भेजी गई।"],checking:["Checking the same linked order line…","కలిపిన ఆర్డర్ వస్తువు చూస్తున్నాం…","उसी जुड़े ऑर्डर की चीज़ जाँच रहे हैं…"],selected:["Selected linked line (already recorded)","ఎంచుకున్న నమోదు చేసిన ఆర్డర్ వస్తువు","चुनी हुई दर्ज ऑर्डर की चीज़"],note:["Stock records remain account-wide. Choose the actual material and confirm your recipe; no stock or money will change.","సరుకు నిల్వలు ఖాతా మొత్తానివి. నిజంగా వాడే సరుకు, నిష్పత్తిని ఎంచుకుని నిర్ధారించండి; స్టాక్ లేదా డబ్బు మారదు.","स्टॉक पूरे खाते का है। असली सामान चुनें और अपना अनुपात पक्का करें; स्टॉक या पैसा नहीं बदलेगा."]} as const;
const linkedRecipeCopy={
 choose:["Choose one material you really use to make or pack the order shown above. Enter how many finished items your recipe makes and how much of this material it uses. Check each material separately; we do not guess your recipe.","పై ఆర్డర్ తయారు చేయడానికి లేదా ప్యాక్ చేయడానికి నిజంగా వాడే ఒక సరుకు ఎంచుకోండి. మీ పద్ధతిలో ఎన్ని వస్తువులు తయారవుతాయి, ఈ సరుకు ఎంత వాడతారో రాయండి. ఒక్కో సరుకును విడిగా చూడండి; మేము ఊహించం.","ऊपर दिखाए ऑर्डर को बनाने या पैक करने में इस्तेमाल होने वाला एक सामान चुनें। अपनी विधि में कितनी तैयार चीज़ें बनती हैं और यह सामान कितना लगता है, लिखें। हर सामान अलग जाँचें; हम अंदाज़ा नहीं लगाते."],
 none:["No matching usable stock records are available. Check the actual material you need and update its recorded stock separately if appropriate. Do not buy from this estimate alone.","వాడగల సరుకు నిల్వ రికార్డులు లేవు. నిజంగా కావాల్సిన సరుకు చూసి, అవసరమైతే నిల్వ వివరాలు విడిగా నమోదు చేయండి. ఈ అంచనా చూసి మాత్రమే కొనకండి.","इस्तेमाल करने योग्य स्टॉक के दर्ज रिकॉर्ड नहीं मिले। असली ज़रूरी सामान देखें और उचित हो तो उसका स्टॉक अलग दर्ज करें। सिर्फ़ इस अनुमान पर खरीद न करें."],
 result:["Compare the amount needed with what you physically have before buying or using stock. This check has not reserved or changed any stock.","కొనడానికి లేదా వాడడానికి ముందు కావాల్సిన సరుకును నిజంగా మీ దగ్గర ఉన్న సరుకుతో పోల్చండి. ఈ లెక్కతో నిల్వ సరుకు మారలేదు, పక్కన పెట్టలేదు.","खरीदने या इस्तेमाल करने से पहले ज़रूरत की तुलना वास्तव में मौजूद सामान से करें। इस जाँच से कोई स्टॉक आरक्षित या बदला नहीं गया."],
} as const;
function readableCsrf(){try{const rows=document.cookie.split(";").map(c=>c.trim()).filter(c=>c.startsWith("sahayak_csrf="));return rows.length===1?decodeURIComponent(rows[0].slice("sahayak_csrf=".length))||null:null;}catch{return null}}
/** Verify the same current linked line on every explicit linked recipe check.
 * A handover saved since navigation retires the shortcut. */
export function linkedMaterialDetailMatches(raw:unknown,target:LinkedMaterialTarget):boolean{
 if(!raw||typeof raw!=="object")return false;const d=raw as components["schemas"]["VentureLinkedOrderDetail"];
 if(d.venture_id!==target.ventureId||d.case_revision!==target.caseRevision||!d.order||d.order.order_id!==target.id||
   d.ledger_basis!=="event_ledger"||!validTestLedgerProjection(d.projection,target.id)||d.projection.handover_completed||
   typeof d.order.linked_case_revision!=="number"||d.order.linked_case_revision<1||d.order.linked_case_revision>target.caseRevision||
   !Array.isArray(d.material_lines)||d.material_lines.length>500||new Set(d.material_lines.map(x=>x?.line_index)).size!==d.material_lines.length)return false;
 const matched=d.material_lines.filter(line=>{const admitted=line&&linkedMaterialLine(d.order,line);return admitted&&sameMaterialLine(admitted,target)});
 return matched.length===1;
}
export function MaterialLineCheck({token,language,orders,materials,current,initialLinkedMaterial}:Props){
 const i=language==="te"?1:language==="hi"?2:0;const t=(k:keyof typeof copy)=>fictional&&(k==="note"||k==="sent")?stageCopy[k][i]:copy[k][i];
 const sampleDate=orders.find(o=>o.status==="confirmed"&&typeof o.scheduled_for==="string")?.scheduled_for;
 const context=useMemo(()=>({}),[token,language,orders,materials,initialLinkedMaterial]);
 const directLine=useMemo(()=>initialLinkedMaterial&&!fictional&&import.meta.env.VITE_RENDER_AUTH_TEST!=="true"&&token===COOKIE_SESSION_SENTINEL?matchLinkedMaterialLine(orders,initialLinkedMaterial):null,[context]);
 const seed=useMemo(()=>directLine?{...blank(),open:true,day:directLine.day,line:directLine.id+":"+directLine.index}:blank(),[context]);
 const directProof=useRef<{context:object;csrf:string}|null>(null);
 const [proof,setProof]=useState<{context:object;status:"waiting"|"ready"|"held"}|null>(null);
 const currentRef=useRef(current);useLayoutEffect(()=>{currentRef.current=current},[current]);const [state,setState]=useState<{key:object;draft:Draft}|null>(null);
 const d=state?.key===context?state.draft:seed;const live=useRef<Draft|null>(null);const inflight=useRef<AbortController|null>(null);
 useLayoutEffect(()=>{live.current=seed;return()=>{live.current=null;inflight.current?.abort();inflight.current=null};},[seed]);
 useEffect(()=>{
  if(!initialLinkedMaterial)return;
  const csrf=readableCsrf();
  if(!directLine||!csrf||document.visibilityState!=="visible"||!currentRef.current()){setProof({context,status:"held"});return}
  const a=new AbortController();let retired=false;directProof.current=null;setProof({context,status:"waiting"});
  const still=()=>!retired&&!a.signal.aborted&&currentRef.current()&&document.visibilityState==="visible"&&readableCsrf()===csrf;
  const retire=()=>{if(retired)return;retired=true;a.abort();directProof.current=null;inflight.current?.abort();inflight.current=null;live.current=seed;setState({key:context,draft:seed});setProof({context,status:"held"});};
  const check=()=>{if(!still())retire()};document.addEventListener("visibilitychange",check);
  window.addEventListener("pagehide",retire);
  const timer=window.setInterval(check,500);
  void (async()=>{try{const data=await apiClient.getVentureLinkedOrderDetail(initialLinkedMaterial.ventureId,initialLinkedMaterial.id,token,a.signal);
    if(!still())return;if(linkedMaterialDetailMatches(data,initialLinkedMaterial)){directProof.current={context,csrf};setProof({context,status:"ready"})}
    else{setProof({context,status:"held"})}
  }catch{if(still())setProof({context,status:"held"})}})();
  return()=>{a.abort();directProof.current=null;document.removeEventListener("visibilitychange",check);window.removeEventListener("pagehide",retire);window.clearInterval(timer)};
 },[context]);
 const directReady=()=>!initialLinkedMaterial||!!directProof.current&&directProof.current.context===context&&directProof.current.csrf===readableCsrf()&&document.visibilityState==="visible";
 const usable=()=>live.current===d&&current()&&directReady();
 const change=(next:Draft)=>{if(!usable())return;inflight.current?.abort();inflight.current=null;live.current=next;setState({key:context,draft:next})};
 const edit=(x:Partial<Draft>)=>change({...d,status:"idle",result:null,attest:false,...x});
 const days=useMemo(()=>materialOrderDays(orders),[orders]);
 const lines=useMemo(()=>materialOrders(orders,d.day),[orders,d.day]);
 const stocks=useMemo(()=>materials.filter(usableMaterial),[materials]);
 const line=lines.find(l=>l.id+":"+l.index===d.line),stock=stocks.find(s=>s.id===d.stock);
 const request=line&&stock?materialRequest(line,stock,d.out,d.input,d.attest):null;
 const outMixed=literalQty(d.out)===null,inputMixed=literalQty(d.input)===null;
 const send=async()=>{if(!usable()||!request||!line||!stock||d.status==="waiting")return;const waiting:Draft={...d,result:null,status:"waiting"};
  change(waiting);const a=new AbortController();inflight.current=a;
  let result:MaterialResult|null=null;try{
    if(initialLinkedMaterial){
      const fresh=await apiClient.getVentureLinkedOrderDetail(initialLinkedMaterial.ventureId,initialLinkedMaterial.id,token,a.signal);
      if(!current()||!directReady()||a.signal.aborted||live.current!==waiting||inflight.current!==a)return;
      if(!linkedMaterialDetailMatches(fresh,initialLinkedMaterial)){directProof.current=null;setProof({context,status:"held"});throw Error("Linked order no longer current")}
    }
    const r=await apiClient.reviewOrderMaterial(token,request,a.signal);result=materialResult(r,request,line,stock)
  }catch{/* no retry or send */}
  if(!current()||live.current!==waiting||a.signal.aborted||inflight.current!==a)return;
  const finished:Draft={...waiting,result,status:result?"ready":"held"};inflight.current=null;live.current=finished;setState({key:context,draft:finished});};
 const cls="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2";
 if(initialLinkedMaterial&&(!directLine||proof?.context!==context||proof.status!=="ready"||!directReady()))return <p role="status" data-testid="material-linked-held">{proof?.context===context&&proof.status==="held"||!directLine?directCopy.held[i]:directCopy.checking[i]}</p>;
 if(!d.open){const open=<button type="button" data-testid="material-order-open" className={cls} onClick={()=>edit({open:true,...(directLine?{day:directLine.day,line:directLine.id+":"+directLine.index}: {})})}>{t("title")}</button>;return fictional?<div className="space-y-2"><p data-testid="material-demo-scope">{stageCopy.note[i]} {sampleDate?stageCopy.date[i]+": "+sampleDate:stageCopy.noDate[i]}</p>{open}</div>:open;}
 return <section data-testid="material-order-panel" className="space-y-3 rounded-xl border border-borderSubtle p-3"><h3 className="font-bold">{t("title")}</h3><p>{t("note")}</p>{fictional&&<p data-testid="material-demo-scope">{sampleDate?stageCopy.date[i]+": "+sampleDate:stageCopy.noDate[i]}</p>}
 {directLine?<div className="space-y-1 rounded-lg border border-primary/40 p-3" data-testid="material-linked-line-readback"><strong>{directCopy.selected[i]}</strong><p>{directLine.day} · {directLine.item} · {directLine.quantity} {directLine.unit}</p><p>{directCopy.note[i]}</p><p data-testid="material-linked-recipe-guide">{linkedRecipeCopy.choose[i]}</p>{stocks.length===0&&<p role="status" data-testid="material-linked-no-stock">{linkedRecipeCopy.none[i]}</p>}</div>:
 fictional?<label className="block">{t("day")}<input className={cls} data-testid="material-order-day" type="date" value={d.day} onChange={e=>edit({day:e.currentTarget.value,line:"",stock:"",out:"",input:""})}/></label>:
 days.length>0?<label className="block">{t("availableDay")}<select className={cls} data-testid="material-order-day" value={d.day} onChange={e=>{const day=e.currentTarget.value;if(day===""||days.includes(day))edit({day,line:"",stock:"",out:"",input:""})}}><option value="">{t("choose")}</option>{days.map(day=><option key={day} value={day}>{day}</option>)}</select></label>:
 <p role="status" data-testid="material-order-no-dates">{t("noDates")}</p>}
 {!directLine&&lines.length>0&&<label className="block">{t("line")}<select className={cls} data-testid="material-order-line" value={d.line} onChange={e=>edit({line:e.currentTarget.value,stock:"",out:"",input:""})}><option value="">{t("choose")}</option>
 {lines.map(l=><option key={l.id+":"+l.index} value={l.id+":"+l.index}>{t("order")} {l.ordinal}, {t("row")} {l.index+1}: {l.item}, {l.quantity} {l.unit}</option>)}</select></label>}
 {line&&<label className="block">{t("material")}<select className={cls} data-testid="material-order-stock" value={d.stock} onChange={e=>edit({stock:e.currentTarget.value,out:"",input:""})}><option value="">{t("choose")}</option>{stocks.map(s=><option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}</select></label>}
 {line&&stock&&<><label className="block">{t("out")} ({line.unit})<input className={cls} type="text" maxLength={13} autoComplete="off" inputMode="decimal" data-testid="material-order-output-basis" aria-invalid={outMixed||undefined} value={d.out} onChange={e=>edit({out:e.currentTarget.value})}/></label>
 <label className="block">{t("input")} ({stock.unit})<input className={cls} type="text" maxLength={13} autoComplete="off" inputMode="decimal" data-testid="material-order-material-basis" aria-invalid={inputMixed||undefined} value={d.input} onChange={e=>edit({input:e.currentTarget.value})}/></label>
 {(outMixed||inputMixed)&&<p role="alert" data-testid="material-order-mixed-digits">{t("mixedDigits")}</p>}
 <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="material-order-attest" checked={d.attest} onChange={e=>edit({attest:e.currentTarget.checked})}/>{t("attest")}</label><p>{t("sent")}</p>
 <button type="button" data-testid="material-order-review" className={cls} disabled={!request||d.status==="waiting"} onClick={()=>void send()}>{t("send")}</button></>}
 {d.status==="waiting"?<p role="status">{t("wait")}</p>:d.result&&d.status==="ready"?<div data-testid="material-order-result" role="status">
 <p>{t("req")}: <strong data-testid="material-order-required">{d.result.need} {d.result.unit}</strong></p>
 {d.result.stock===null?<p>{t("unknown")}</p>:<><p>{t("recorded")}: {d.result.stock} {d.result.unit}</p><p>{t("gap")}: <strong data-testid="material-order-gap">{d.result.gap} {d.result.unit}</strong></p></>}{directLine&&<p data-testid="material-linked-result-guide">{linkedRecipeCopy.result[i]}</p>}</div>:
 (fictional||days.length>0)&&<p role="status" data-testid="material-order-hold">{t(d.status==="held"?"fail":!line?"needLine":!stock?"needStock":"needRecipe")}</p>}
 {fictional&&d.status==="ready"&&d.result&&stock&&line&&<MaterialUsableCount key={JSON.stringify(request)} language={language} result={d.result} name={stock.name} workDay={line.day} isCurrent={usable}/>}
 <button type="button" className="min-h-[48px] px-3" data-testid="material-order-close" onClick={()=>change(blank())}>{t("close")}</button></section>;
}