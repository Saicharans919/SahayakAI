import {useLayoutEffect,useRef,useState} from "react";
type Locale="en"|"te"|"hi";

// Presentation-only view. Wire adapter must admit the current owner, exact
// saved venture/revision and backend response before constructing this.
export type SavedCaseSummary=Readonly<{
  ventureId:string;
  ventureRevision:number;
  planRevision:number;
  chosenModelTitle:string;
  nextTaskTitle:string|null;
  stale:boolean;
  managementTransitioned:boolean;
}>;
export type ManagementReceipt=Readonly<{
  ventureId:string;
  ventureRevision:number;
  alreadyTransitioned:boolean;
  confirmedFacts:readonly string[];
  availableRoutes:readonly {label:string;key:string;actionable:boolean}[];
  financialRecordsCreated:0;
}>;
const copy={
 en:{title:"Continue your saved plan",version:"Saved plan version",chosen:"Your chosen idea",next:"Next step in your reviewed plan",stale:"This plan is older than the current business record. Resume to review what changed before acting.",resume:"Resume in Co-Founder",move:"Move to Business Management",confirmText:"I have reviewed this saved plan and want to move to managing this business.",confirm:"Confirm and open management",back:"Cancel",ready:"This business has already moved to management.",note:"This saves your decision to move to managing the business. It does not create an order, payment or stock record.",finished:"Management is ready for this business.",already:"Management was already ready for this business.",facts:"Facts carried forward",routes:"Management tools you can open",zero:"No financial records were created.",held:"Could not verify the latest plan. Refresh your saved business before trying again.",loading:"Reading the latest saved plan…",refresh:"Refresh saved plan",missing:"No linked co-founder plan found for this business.",busy:"Checking the saved plan…"},
 te:{title:"సేవ్ చేసిన ప్లాన్ కొనసాగించండి",version:"సేవ్ చేసిన ప్లాన్ వెర్షన్",chosen:"మీరు ఎంచుకున్న ఆలోచన",next:"మీరు చూసిన ప్లాన్‌లో తర్వాత పని",stale:"ఇది ఇప్పుడు ఉన్న వ్యాపార రికార్డు కంటే పాత ప్లాన్. ముందు మళ్లీ తెరిచి మారిన వివరాలు చూడండి.",resume:"సహాయకుడితో మళ్లీ మాట్లాడండి",move:"వ్యాపారం నడపడం మొదలుపెట్టండి",confirmText:"సేవ్ చేసిన ప్లాన్ చూశాను. ఇక ఈ వ్యాపారం నడిపే పనులు చేయాలనుకుంటున్నాను.",confirm:"నిర్ధారించి వ్యాపారం పనులు తెరవండి",back:"వద్దు",ready:"ఈ వ్యాపారం నడిపే పనులు ముందే తెరిచారు.",note:"వ్యాపారం నడపాలని మీరు తీసుకున్న నిర్ణయం మాత్రమే సేవ్ అవుతుంది. ఆర్డర్, చెల్లింపు లేదా సరుకు రికార్డు నమోదు కాదు.",finished:"ఈ వ్యాపారం నడిపే పనులు సిద్ధంగా ఉన్నాయి.",already:"ఈ వ్యాపారం పనులు ముందే సిద్ధంగా ఉన్నాయి.",facts:"ముందుకు తీసుకున్న వివరాలు",routes:"తెరవగల పనులు",zero:"డబ్బుకు సంబంధించిన రికార్డులు నమోదు కాలేదు.",held:"తాజా ప్లాన్ నిర్ధారించలేకపోయాం. సేవ్ చేసిన వ్యాపారాన్ని మళ్లీ తెరిచి చూడండి.",loading:"తాజా ప్లాన్ చూస్తున్నాం…",refresh:"సేవ్ చేసిన ప్లాన్ మళ్లీ చూడండి",missing:"ఈ వ్యాపారానికి సహాయకుడితో చేసిన ప్లాన్ దొరకలేదు.",busy:"సేవ్ చేసిన ప్లాన్ చూస్తున్నాం…"},
 hi:{title:"अपना सेव किया प्लान आगे बढ़ाएँ",version:"सेव प्लान का संस्करण",chosen:"आपका चुना विचार",next:"जाँचे हुए प्लान का अगला काम",stale:"यह प्लान मौजूदा कारोबार रिकॉर्ड से पुराना है। पहले इसे फिर खोलकर बदलाव जाँचें।",resume:"सहायक से फिर बात करें",move:"कारोबार सँभालना शुरू करें",confirmText:"मैंने सेव किया प्लान देखा है और अब इस कारोबार को सँभालने के काम करना चाहता हूँ।",confirm:"पुष्टि करके कारोबार के काम खोलें",back:"रद्द करें",ready:"इस कारोबार के सँभालने वाले काम पहले से खुले हैं।",note:"इससे सिर्फ़ कारोबार सँभालने का आपका फैसला सेव होगा। ऑर्डर, भुगतान या स्टॉक रिकॉर्ड नहीं बनेगा।",finished:"इस कारोबार को सँभालने के काम तैयार हैं।",already:"इस कारोबार के काम पहले से तैयार थे।",facts:"आगे के लिए रखी जानकारी",routes:"कारोबार के काम खोलें",zero:"कोई वित्तीय रिकॉर्ड नहीं बना।",held:"नया प्लान पक्का नहीं हुआ। सेव किया कारोबार फिर खोलकर देखें।",loading:"नया सेव प्लान पढ़ रहे हैं…",refresh:"सेव प्लान फिर देखें",missing:"इस कारोबार से जुड़ा सहायक प्लान नहीं मिला।",busy:"सेव प्लान जाँच रहे हैं…"},
} as const;

type Props={
 locale:Locale;
 summary:SavedCaseSummary|null;
 state:"loading"|"held"|"ready"|"missing";
 receipt:ManagementReceipt|null;
 pending:boolean;
 current:()=>boolean;
 refresh:()=>void;
 resume:()=>void;
 transition:()=>void;
 openRoute:(key:string)=>void;
};
const btn="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-start font-semibold text-ink";
export function OwnerPlannerSavedCaseActions({locale,summary,state,receipt,pending,current,refresh,resume,transition,openRoute}:Props){
 const w=copy[locale], [review,setReview]=useState(false),[checked,setChecked]=useState(false);
 const identity=summary?summary.ventureId+":"+summary.ventureRevision+":"+summary.planRevision:"none";
 const lease=useRef<object|null>(null);
 const token={};
 useLayoutEffect(()=>{lease.current=token;return()=>{lease.current=null};},[token]);
 useLayoutEffect(()=>{setReview(false);setChecked(false);},[identity,state,locale]);
 const live=()=>lease.current===token&&current()&&!pending&&state==="ready"&&!!summary;
 const canMove=()=>live()&&!!summary&&!summary.stale&&!summary.managementTransitioned&&!receipt;
 return <section data-testid="owner-planner-saved-case" className="min-w-0 space-y-3 rounded-xl border border-borderSubtle bg-surfaceRaised p-3 break-words">
   <h5 className="font-bold">{w.title}</h5>
   {state==="loading"?<p role="status">{w.loading}</p>:state==="held"?<><p role="status">{w.held}</p><button type="button" className={btn} disabled={pending} onClick={()=>{if(current()&&!pending)refresh()}}>{w.refresh}</button></>:
     state==="missing"?<p role="status">{w.missing}</p>:summary&&<>
       <p className="text-sm">{w.version}: {summary.planRevision}</p>
       <p><strong>{w.chosen}: </strong>{summary.chosenModelTitle}</p>
       {summary.stale?<p role="status" data-testid="owner-planner-saved-stale">{w.stale}</p>:summary.nextTaskTitle&&!summary.managementTransitioned&&!receipt&&<p><strong>{w.next}: </strong>{summary.nextTaskTitle}</p>}
       {pending&&<p role="status">{w.busy}</p>}
       <button type="button" className={btn+" bg-primarySoft"} data-testid="owner-planner-resume" disabled={pending}
         onClick={()=>{if(live()){lease.current=null;setReview(false);setChecked(false);resume()}}}>{w.resume}</button>
       {summary.managementTransitioned&&!receipt&&<p role="status">{w.ready}</p>}
       {!summary.stale&&!summary.managementTransitioned&&!receipt&&(!review?
         <button type="button" className={btn} data-testid="owner-planner-transition-open" disabled={pending} onClick={()=>{if(canMove()){lease.current=null;setReview(true);setChecked(false)}}}>{w.move}</button>:
         <div className="space-y-2 rounded-xl border border-borderSubtle p-3">
           <p>{w.note}</p>
           <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="owner-planner-transition-confirm" checked={checked} disabled={pending}
             className="h-[48px] min-h-[48px] w-[48px] min-w-[48px] shrink-0 accent-primary" onChange={event=>{if(live())setChecked(event.target.checked)}}/>{w.confirmText}</label>
           <button type="button" className={btn+" bg-primary text-primaryInk"} disabled={!checked||pending} data-testid="owner-planner-transition-send"
             onClick={()=>{if(canMove()&&checked){lease.current=null;setReview(false);setChecked(false);transition()}}}>{w.confirm}</button>
           <button type="button" className={btn} disabled={pending} onClick={()=>{if(live()){lease.current=null;setReview(false);setChecked(false)}}}>{w.back}</button>
         </div>)}
       {receipt&&receipt.ventureId===summary.ventureId&&receipt.ventureRevision===summary.ventureRevision&&receipt.financialRecordsCreated===0&&
         <div className="space-y-2 border rounded-xl p-3" data-testid="owner-planner-management-receipt">
           <p role="status" className="font-bold">{receipt.alreadyTransitioned?w.already:w.finished}</p>
           <p>{w.zero}</p>
           {receipt.confirmedFacts.length>0&&<><p className="font-semibold">{w.facts}</p><ul className="list-disc ps-5">{receipt.confirmedFacts.map((fact,index)=><li key={index}>{fact}</li>)}</ul></>}
           {receipt.availableRoutes.length>0&&<><p className="font-semibold">{w.routes}</p>{receipt.availableRoutes.map(route=>route.actionable?<button type="button" className={btn} key={route.key} disabled={pending} data-testid={"owner-planner-management-route-"+route.key}
             onClick={()=>{if(live()){lease.current=null;openRoute(route.key)}}}>{route.label}</button>:<p key={route.key}>{route.label}</p>)}</>}
         </div>}
     </>}
 </section>;
}
