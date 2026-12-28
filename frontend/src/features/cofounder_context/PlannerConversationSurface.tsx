import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Send } from "lucide-react";
import "./planner-conversation.css";
import { admitPlannerTurn, type PlannerAction, type PlannerFixturePort, type PlannerLocale, type PlannerRequest, type PlannerTurn } from "./planner-ui-contract";

const copies = {
 en:{title:"Your business, step by step",fixture:"Synthetic conversation test only. These are fixture replies, not live AI advice. No business records or actions are created.",
 start:"Tell me the work you know, or the business you want to start.",input:"Type your answer",send:"Send",waiting:"Checking the next step…",failed:"We could not confirm a current answer. Nothing was saved. You can retry this exact question.",retry:"Try the same request again",stop:"Stop",noEvidence:"No reviewed source for this option",privacy:"Remove personal details first.",hidden:"Your conversation is hidden. No request or old answer is carried over.",unknown:"What we still need to find out",options:"Possible businesses, not proof of demand",consider:"Consider this option",next:"Next check, not an action or approval",review:"Review the next check",blocked:"This needs a check before continuing",evidence:"Evidence and what is not verified",ref:"Reference",date:"Checked on",st:{discover:"Find a business",compare:"Compare options",establish:"Set up the business",finance:"Plan the money",first_customer:"Find first customers",launch:"Prepare to launch",operate:"Run and improve"},source:{founder_reported:"Founder reported it",reviewed_source:"Source reviewed",unknown:"Not verified"}},
 te:{title:"మీ వ్యాపారం, ఒక్కో అడుగుగా",fixture:"ఇవి నమూనా జవాబులు మాత్రమే. నిజమైన AI జవాబు కాదు. వ్యాపార రికార్డులు లేదా చర్యలు ఏవీ నమోదు కావు.",
 start:"మీకు ఏ పని వచ్చు? లేదా ఏ వ్యాపారం చేయాలనుకుంటున్నారు?",input:"మీ జవాబు టైప్ చేయండి",send:"పంపండి",waiting:"తర్వాత ఏమి చేయాలో చూస్తున్నాం…",failed:"కొత్త జవాబు నిర్ధారించలేకపోయాం. ఏదీ సేవ్ కాలేదు. ఇదే ప్రశ్న మళ్లీ అడగండి.",retry:"ఇదే ప్రశ్న మళ్లీ అడగండి",stop:"ఆపండి",noEvidence:"ఈ ఎంపికకు ఇంకా చూసిన మూల సమాచారం లేదు",privacy:"ముందు వ్యక్తిగత వివరాలు తీసేయండి.",hidden:"మీ మాటలు కనిపించవు. పాత జవాబు మళ్లీ వాడం, కొత్త ప్రశ్న పంపం.",unknown:"ఇంకా తెలుసుకోవాల్సినవి",options:"చేసి చూడగల వ్యాపారాలు, కొనేవారు ఉన్నారనే రుజువు కాదు",consider:"ఈ వ్యాపారం గురించి చూద్దాం",next:"తర్వాత చూసుకోవాల్సినది, అనుమతి లేదా పని పూర్తి కాదు",review:"తర్వాత చేయాల్సింది చూద్దాం",blocked:"ముందు ఈ విషయం తెలుసుకోవాలి",evidence:"చూసిన సమాచారం, ఇంకా తెలియనివి",ref:"సమాచారం",date:"చూసిన తేదీ",st:{discover:"వ్యాపార ఆలోచన",compare:"ఎంపికలు పోల్చండి",establish:"వ్యాపారం ఏర్పాట్లు",finance:"డబ్బు లెక్క",first_customer:"మొదటి కొనేవారు",launch:"మొదలుపెట్టే ఏర్పాట్లు",operate:"వ్యాపారం నడపడం"},source:{founder_reported:"మీరు చెప్పినది",reviewed_source:"మూల సమాచారం చూశాం",unknown:"ఇంకా నిర్ధారించలేదు"}},
 hi:{title:"आपका कारोबार, एक कदम करके",fixture:"सिर्फ़ बातचीत की नमूना जाँच। ये बनाए हुए जाँच के जवाब हैं, असली AI सलाह नहीं। कोई कारोबार रिकॉर्ड या काम दर्ज नहीं होगा.",
 start:"आपको कौन-सा काम आता है? या आप कौन-सा कारोबार शुरू करना चाहते हैं?",input:"अपना जवाब लिखें",send:"भेजें",waiting:"अगला कदम जाँच रहे हैं…",failed:"नया जवाब पक्का नहीं हुआ। कुछ सेव नहीं हुआ। यही बात फिर पूछ सकते हैं।",retry:"यही बात फिर पूछें",stop:"रोकें",noEvidence:"इस विकल्प का कोई जाँचा हुआ स्रोत नहीं है",privacy:"पहले निजी जानकारी हटा दें।",hidden:"आपकी बातचीत छिपी है। पुराना जवाब या नई बात आगे नहीं जाएगी।",unknown:"जो अभी पता करना है",options:"कारोबार की संभावनाएँ, माँग का सबूत नहीं",consider:"इस विकल्प को देखें",next:"अगली जाँच, कोई कार्रवाई या मंज़ूरी नहीं",review:"अगली जाँच देखें",blocked:"आगे बढ़ने से पहले इसकी जाँच करें",evidence:"जानकारी और जिन बातों की पुष्टि बाकी है",ref:"संदर्भ",date:"जाँच की तारीख़",st:{discover:"कारोबार का विचार",compare:"विकल्पों की तुलना",establish:"कारोबार की तैयारी",finance:"पैसे का हिसाब",first_customer:"पहले ग्राहक",launch:"शुरू करने की तैयारी",operate:"कारोबार चलाना"},source:{founder_reported:"आपने बताया",reviewed_source:"स्रोत जाँचा गया",unknown:"पुष्टि बाकी है"}}
} as const;
const questionChecks={
 en:{later:"Things we will check later",note:"No recommendation yet. These checks still matter before deciding."},
 te:{later:"తర్వాత తెలుసుకోవాల్సిన విషయాలు",note:"ఇంకా వ్యాపార సలహా ఇవ్వలేదు. నిర్ణయం తీసుకునే ముందు ఇవి తెలుసుకోవాలి."},
 hi:{later:"आगे जाँचने वाली बातें",note:"अभी कोई सुझाव तय नहीं है। फैसला लेने से पहले इन बातों की जाँच ज़रूरी है।"}
} as const;
const button="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-3 text-start font-semibold whitespace-normal break-words";
type Attempt = Readonly<{previous:PlannerTurn|null;action:PlannerAction}>;
const stringsIn = (turn:PlannerTurn):readonly string[] => [
  turn.reply,...turn.unknowns,...turn.evidence.map(e=>e.label),
  ...(turn.interaction.kind==="question"?[turn.interaction.text]:
     turn.interaction.kind==="options"?turn.interaction.options.flatMap(o=>[o.title,o.reason,...o.unknowns]):
     [turn.interaction.task.title,turn.interaction.task.reason,...turn.interaction.task.unknowns])
];

/** A presentation adapter for a synthetic fixture port. No API, approval,
 * persistence, voice, or model is available from this component. */
export default function PlannerConversationSurface({locale,port,hideAmounts,sanitizeText}:{locale:PlannerLocale;port:PlannerFixturePort;hideAmounts:boolean;sanitizeText:(v:string)=>string}) {
 const w=copies[locale];
 const [turn,setTurn]=useState<PlannerTurn|null>(null),[draft,setDraft]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(false),[privacy,setPrivacy]=useState(false);
 const currentTurn=useRef<PlannerTurn|null>(null),currentDraft=useRef(""),attempt=useRef<Attempt|null>(null);
 const currentScope=port.isCurrent();
 const active=useRef<object|null>(null),scope=useMemo(()=>({}),[port,port.owner_id,port.session_generation,port.snapshot_day,locale,hideAmounts,currentScope]);
 const request=useRef<AbortController|null>(null),seen=useRef(new Set<string>());
 useLayoutEffect(()=>{
   active.current=scope;currentTurn.current=null;currentDraft.current="";attempt.current=null;seen.current.clear();setTurn(null);setDraft("");setBusy(false);setError(false);setPrivacy(false);
   return()=>{active.current=null;request.current?.abort();request.current=null;currentTurn.current=null;currentDraft.current="";attempt.current=null;seen.current.clear();};
 },[scope]);
 const live=()=>active.current===scope&&!hideAmounts&&port.isCurrent();
 function update(v:string){if(!live()||request.current||currentTurn.current!==turn)return;currentDraft.current=v;setDraft(v);setPrivacy(false);}
 async function send(a:Attempt){
   if(!live()||request.current||currentTurn.current!==a.previous)return;
   const c=new AbortController();request.current=c;attempt.current=a;setBusy(true);setError(false);setPrivacy(false);
   const body:PlannerRequest=Object.freeze({version:"founder-planner-ui-v1",locale,case_ref:a.previous?.case_ref??null,action:a.action});
   const valid=()=>live()&&request.current===c&&!c.signal.aborted&&currentTurn.current===a.previous;
   try{
     const raw=await port.request(body,c.signal);
     if(!valid())return;
     const next=admitPlannerTurn(raw,locale,a.previous,seen.current,port.snapshot_day);
     if(!next||stringsIn(next).some(s=>sanitizeText(s)!==s))throw new Error("Unadmitted fixture turn");
     seen.current.add(next.turn_id);seen.current.add("snapshot:"+next.case_ref.snapshot_id);currentTurn.current=next;setTurn(next);attempt.current=null;currentDraft.current="";setDraft("");
   }catch{if(valid())setError(true);}
   finally{if(request.current===c){request.current=null;if(active.current===scope){setBusy(false);if(!port.isCurrent()){currentTurn.current=null;currentDraft.current="";attempt.current=null;setTurn(null);setDraft("");setError(false);}}}}
 }
 function submit(event:React.FormEvent){
   event.preventDefault();if(!live()||busy||error||currentTurn.current!==turn||currentDraft.current!==draft)return;
   const value=draft.trim();if(!value||value.length>600)return;
   if(sanitizeText(value)!==value){setPrivacy(true);return;}
   if(turn&&turn.interaction.kind!=="question")return;
   void send({previous:turn,action:turn?{kind:"answer",question_id:turn.interaction.kind==="question"?turn.interaction.id:"",text:value}:{kind:"start",text:value}});
 }
 const displayedRequest=request.current, displayedAttempt=attempt.current;
 function stop(){
   if(!live()||!displayedRequest||request.current!==displayedRequest)return;
   request.current.abort();request.current=null;setBusy(false);setError(true);
 }
 const checked=turn&&!busy&&!error&&live()?turn:null;
 const sharedUnknowns=checked?.interaction.kind==="options"?checked.interaction.options[0].unknowns.filter(s=>checked.interaction.kind==="options"&&checked.interaction.options.every(o=>o.unknowns.includes(s))):[];
 const currentUnknowns=checked?[...new Set([...checked.unknowns.filter(s=>checked.interaction.kind==="question"||!(checked.interaction.kind==="options"?checked.interaction.options.some(o=>o.unknowns.includes(s)):checked.interaction.task.unknowns.includes(s))),...sharedUnknowns])]:[];
 const composer=!busy&&!error&&(!turn||checked?.interaction.kind==="question")?<section className="cf-composer planner-composer" data-testid="cofounder-composer" data-voice-available="false">
        {!turn&&<p>{w.start}</p>}
        <form className="cf-type" onSubmit={submit}><input data-testid="cofounder-text-input" type="text" autoComplete="off" value={draft} maxLength={600} aria-label={w.input} placeholder={w.input} onChange={e=>update(e.target.value)}/><button type="submit" className="cf-icon min-h-[48px] min-w-[48px]" aria-label={w.send} data-testid="cofounder-send-btn" disabled={!draft.trim()}><Send size={20} aria-hidden="true"/></button></form>
        {privacy&&<p role="alert">{w.privacy}</p>}
      </section>:null;
 const visibleUnknowns=currentUnknowns.length>0?<section data-testid="planner-unknowns"><p className="font-semibold">{w.unknown}</p><ul>{currentUnknowns.map(s=><li key={s}>{s}</li>)}</ul></section>:null;
 const evidenceGroups=checked?
  checked.interaction.kind==="options"?checked.interaction.options.map(o=>({label:o.title,refs:o.evidence_refs})):
  checked.interaction.kind==="task"?[{label:checked.interaction.task.title,refs:checked.interaction.task.evidence_refs}]:
  [{label:"",refs:checked.evidence.map(e=>e.id)}]:[];
 return <div data-testid="cofounder-workspace" lang={locale} className="cf-workspace cf-planner">
  <section aria-label={w.title} className="cf-main min-w-0">
    <header className="cf-hero"><h1>{w.title}</h1><p data-testid="planner-fixture-notice">{w.fixture}</p></header>
    {hideAmounts||!port.isCurrent()?<p role="status" data-testid="planner-hidden">{w.hidden}</p>:<>
      {busy&&<section><p role="status" data-testid="planner-waiting">{w.waiting}</p><button type="button" data-testid="planner-stop" className={button} onClick={stop}>{w.stop}</button></section>}
      {error&&!busy&&<section className="cf-panel planner-error"><p role="alert">{w.failed}</p>{displayedAttempt&&<button className={button} type="button" data-testid="planner-retry" onClick={()=>{if(attempt.current===displayedAttempt&&live())void send(displayedAttempt)}}>{w.retry}</button>}</section>}
      {checked&&<section className="cf-panel cf-turn planner-turn" data-testid="planner-current-turn">
        <p className="cf-muted" data-testid="planner-stage">{w.st[checked.stage]}</p>
        {!(checked.interaction.kind==="question"&&checked.reply===checked.interaction.text)&&<p data-testid="planner-reply" className="break-words [overflow-wrap:anywhere]">{checked.reply}</p>}
        {checked.interaction.kind==="question"&&<div className="planner-current-question" data-testid="planner-question-group"><h2 className="font-bold" data-testid="planner-question">{checked.interaction.text}</h2>{composer}</div>}
        {checked.interaction.kind!=="question"&&visibleUnknowns}
        {checked.interaction.kind==="options"&&<section className="space-y-2" data-testid="planner-options"><h2 className="font-semibold">{w.options}</h2>
          {checked.interaction.options.map(option=><article key={option.id} className="rounded-xl border border-borderSubtle p-3 space-y-2" data-testid="planner-hypothesis">
            <h3 className="font-bold">{option.title}</h3><p>{option.reason}</p>{option.unknowns.some(s=>!sharedUnknowns.includes(s))&&<p className="text-sm"><strong>{w.unknown}:</strong> {option.unknowns.filter(s=>!sharedUnknowns.includes(s)).join(" · ")}</p>}
            <button type="button" className={button} data-testid={"planner-consider-"+option.id} aria-label={w.consider+": "+option.title} onClick={()=>{if(currentTurn.current===checked&&live())void send({previous:checked,action:{kind:"consider",hypothesis_id:option.id}})}}>{w.consider}</button>
          </article>)}
        </section>}
        {checked.interaction.kind==="task"&&<section className="rounded-xl border border-borderSubtle p-3 space-y-2" data-testid="planner-next-task">
          <h2 className="font-semibold">{checked.interaction.task.status==="blocked"?w.blocked:w.next}</h2><h3 className="font-bold">{checked.interaction.task.title}</h3><p>{checked.interaction.task.reason}</p>
          {checked.interaction.task.unknowns.length>0&&<p><strong>{w.unknown}:</strong> {checked.interaction.task.unknowns.join(" · ")}</p>}
          <button type="button" className={button} data-testid="planner-review-task" onClick={()=>{if(currentTurn.current===checked&&live()&&checked.interaction.kind==="task")void send({previous:checked,action:{kind:"review_task",task_id:checked.interaction.task.id}})}}>{w.review}</button>
        </section>}
        {checked.interaction.kind==="question"&&visibleUnknowns&&<details className="rounded-xl border border-borderSubtle p-2"><summary className="min-h-[48px] cursor-pointer" data-testid="planner-later-checks">{questionChecks[locale].later} ({currentUnknowns.length})</summary><p>{questionChecks[locale].note}</p>{visibleUnknowns}</details>}
        {(checked.evidence.length>0||checked.interaction.kind!=="question")&&<details className="rounded-xl border border-borderSubtle p-2"><summary className="min-h-[48px] cursor-pointer" data-testid="planner-evidence-details">{w.evidence}</summary>
          {evidenceGroups.map((group,i)=><section key={i} className="space-y-1">{group.label&&<h3 className="font-semibold">{group.label}</h3>}{group.refs.length===0?<p>{w.noEvidence}</p>:<ul className="space-y-2">{group.refs.map(id=>{const e=checked.evidence.find(item=>item.id===id)!;return <li key={id}><strong>{w.source[e.status]}:</strong> {e.label}{e.source_ref&&<span className="block">{w.ref}: {e.source_ref}</span>}{e.checked_on&&<span className="block">{w.date}: {e.checked_on}</span>}</li>})}</ul>}</section>)}
        </details>}
      </section>}
      {!turn&&composer}
    </>}
  </section>
 </div>;
}
