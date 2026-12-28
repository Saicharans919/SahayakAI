import { useLayoutEffect, useRef, useState } from "react";
import { apiClient, type VentureCaseCreateRequest } from "../../api/client";
import { exactPlanReadback, locatePlanReadback, planBody, validPlanText,
  type AuthTestPlanEnvelope, type PlanFields } from "../founder_local_journey/auth-test-plan-handoff";
import type { SelectedHandoffCase } from "../../app/AuthTestPlanContext";

const words = {
 en:{ title:"Check this first customer trial before saving", account:"You are signed in to", boundary:"Only the Test plan name, offer, work/selling places, selling route and skill below will be saved. Your private practice figures, units, dates, buyer results, quotes, order, payment, cash and decision are not saved. They need a new review.", fields:["Plan name","What you plan to sell or do","Where you work","Where you will sell","How you plan to sell","A skill you stated"], mode:["New idea","Find an idea from skills","Already doing this work"], modeLabel:"How you started", help:"Use invented details only. Nonempty fields must start with Test and contain letters, numbers, spaces, period, underscore or hyphen (up to 72 characters after Test). Name and offer are required.", invalid:"Check the marked details. No plan has been saved.", review:"Review these exact details", confirm:"Save this Test plan to", edit:"Change details", cancel:"Continue without carrying the plan", signOut:"Sign out", checking:"Checking this account and the existing plans…", saved:"The checked plan is saved in", existing:"These exact plan details already exist in", open:"Open this saved plan", conflict:"A plan with this name is already there, but its details or revision differ. Nothing new was confirmed. Change the name only if you really want a separate plan.", uncertain:"We could not confirm whether the plan was saved. Check this same name before trying again. Do not create a different plan to retry.", retry:"Retry the same reviewed save", check:"Check if this plan is already saved", mismatch:"The account changed. This plan has not been transferred to the other account.", exitAfter:"Continue to My Business", noCopy:"No order, payment, profit or approval was created." },
 te:{ title:"మొదటి చిన్న పరీక్ష ప్లాన్ సేవ్ చేసే ముందు చూడండి", account:"మీరు తెరిచిన ఖాతా", boundary:"కింద ఉన్న టెస్ట్ ప్లాన్ పేరు, చేయాలనుకున్న పని, పని చేసే చోటు, అమ్మే చోటు, అమ్మే విధానం, మీ నైపుణ్యం మాత్రమే సేవ్ అవుతాయి. అభ్యాసంలో పెట్టిన సంఖ్యలు, కొలతలు, తేదీలు, కొనేవారి స్పందన, ధర పత్రాలు, ఆర్డర్, చెల్లింపు, డబ్బు లేదా నిర్ణయం సేవ్ కావు. వాటిని మళ్లీ చూసుకోవాలి.", fields:["ప్లాన్ పేరు","మీరు చేయాలనుకున్న పని లేదా అమ్మే వస్తువు","పని చేసే చోటు","అమ్మే చోటు","అమ్మే విధానం","మీకు వచ్చిన పని"], mode:["కొత్త ఆలోచన","నాకు వచ్చిన పని నుంచి ఆలోచన","ఈ పని ఇప్పటికే చేస్తున్నాను"], modeLabel:"ఎలా మొదలుపెట్టారు", help:"ఊహించిన వివరాలే ఇవ్వండి. ఖాళీ కాని ప్రతి దానికి Test ముందు ఉండాలి; అక్షరాలు, అంకెలు, ఖాళీ, చుక్క, గీత మాత్రమే (Test తర్వాత 72 అక్షరాలు). పేరు, పని వివరాలు తప్పనిసరి.", invalid:"గుర్తించిన వివరాలను సరిచూడండి. ప్లాన్ సేవ్ కాలేదు.", review:"ఈ వివరాలు చూసుకుందాం", confirm:"ఈ టెస్ట్ ప్లాన్ సేవ్ చేయండి:", edit:"వివరాలు మార్చండి", cancel:"ప్లాన్ సేవ్ చేయకుండా వెళ్లండి", signOut:"సైన్ అవుట్", checking:"ఈ ఖాతా, ఇప్పటికే ఉన్న ప్లాన్లు చూస్తున్నాం…", saved:"చూసిన ప్లాన్ ఈ ఖాతాలో సేవ్ అయింది:", existing:"ఇవే వివరాలున్న ప్లాన్ ఈ ఖాతాలో ఉంది:", open:"సేవ్ అయిన ప్లాన్ చూడండి", conflict:"ఈ పేరుతో వేరే వివరాలున్న ప్లాన్ ఉంది. కొత్త ప్లాన్ సేవ్ అయిందని చెప్పలేం. వేరే ప్లాన్ కావాలంటేనే పేరు మార్చండి.", uncertain:"ప్లాన్ సేవ్ అయిందో లేదో తెలియలేదు. మళ్లీ సేవ్ చేసే ముందు ఇదే పేరుతో ప్లాన్ ఉందో చూడండి.", retry:"ఇవే వివరాలతో మళ్లీ సేవ్ చేయండి", check:"ఈ ప్లాన్ సేవ్ అయిందో చూడండి", mismatch:"ఖాతా మారింది. ఈ ప్లాన్ వేరే ఖాతాలోకి పోలేదు.", exitAfter:"నా వ్యాపారం తెరవండి", noCopy:"ఆర్డర్, చెల్లింపు, లాభం లేదా అనుమతి నమోదు కాలేదు." },
 hi:{ title:"पहले छोटे ग्राहक टेस्ट का प्लान सेव करने से पहले जाँचें", account:"आप इस खाते में हैं", boundary:"नीचे सिर्फ़ टेस्ट प्लान का नाम, काम, काम और बिक्री की जगह, बेचने का तरीका और आपका कौशल सेव होंगे। अभ्यास की रकम, मात्रा, इकाई, तारीख़, ग्राहक की प्रतिक्रिया, भाव, ऑर्डर, भुगतान, नकद या फैसला सेव नहीं होगा। उन्हें फिर जाँचना होगा।", fields:["प्लान का नाम","आप क्या बेचेंगे या कौन सा काम करेंगे","काम की जगह","बेचने की जगह","बेचने का तरीका","आपका कौशल"], mode:["नया विचार","अपने कौशल से विचार खोजें","यह काम पहले से करते हैं"], modeLabel:"आपने कैसे शुरू किया", help:"सिर्फ़ बनाई हुई जानकारी दें। हर भरी हुई जगह पर Test से शुरू करें; अक्षर, अंक, खाली जगह, बिंदी, अंडरस्कोर या हाइफ़न (Test के बाद 72 अक्षर)। नाम और काम ज़रूरी हैं।", invalid:"चिह्नित जानकारी ठीक करें। प्लान सेव नहीं हुआ।", review:"इन बातों की जाँच करें", confirm:"यह टेस्ट प्लान इस खाते में सेव करें:", edit:"जानकारी बदलें", cancel:"प्लान सेव किए बिना आगे जाएँ", signOut:"साइन आउट", checking:"खाता और पहले से मौजूद प्लान जाँच रहे हैं…", saved:"जाँचा हुआ प्लान इस खाते में सेव है:", existing:"यही प्लान पहले से इस खाते में है:", open:"सेव किया प्लान खोलें", conflict:"इस नाम का अलग या बदला हुआ प्लान पहले से है। नया प्लान बनना पक्का नहीं। अलग प्लान चाहिए तभी नाम बदलें।", uncertain:"सेव हुआ या नहीं, अभी पता नहीं। दोबारा कोशिश से पहले इसी नाम का प्लान जाँचें।", retry:"इन्हीं जाँची बातों से फिर सेव करें", check:"देखें कि यही प्लान पहले से सेव है", mismatch:"खाता बदल गया। प्लान दूसरे खाते में नहीं भेजा गया।", exitAfter:"मेरा कारोबार खोलें", noCopy:"कोई ऑर्डर, भुगतान, मुनाफ़ा या मंज़ूरी दर्ज नहीं हुई।" }
} as const;
const keys = ["label","authoredText","workPlace","sellPlace","channel","founderSkill"] as const;
const modes = ["challenge_idea","discover_skill","existing_operator"] as const;
const actionClass = "min-h-[48px] rounded-xl border border-borderStrong px-4 py-3 text-left font-semibold break-words";
type Status = "edit"|"review"|"checking"|"uncertain"|"conflict"|"saved"|"existing"|"mismatch";

export default function AuthTestPlanReview({envelope,owner,generation,token,isCurrent,onRetire,onComplete,onLogout,onMismatch}:{
 envelope:AuthTestPlanEnvelope; owner:string; generation:number; token:string;
 isCurrent:()=>boolean; onRetire:()=>void; onComplete:(record:SelectedHandoffCase)=>void; onLogout:()=>void; onMismatch:()=>void;
}) {
  const w=words[envelope.locale];
  const name=owner==="a1000000-0000-4000-8000-000000000001"?"Test A":"Test B";
  const [draft,setDraft]=useState<PlanFields>(envelope.fields);
  const draftRef=useRef(draft);
  const [status,setStatus]=useState<Status>("edit");
  const [reviewed,setReviewed]=useState<VentureCaseCreateRequest|null>(null);
  const reviewedRef=useRef<VentureCaseCreateRequest|null>(null);
  const [result,setResult]=useState<string|null>(null);
  const resultRef=useRef<string|null>(null);
  const [invalid,setInvalid]=useState(false);
  const dispatched=useRef(false);
  const lease=useRef<{alive:boolean;busy:boolean;controller:AbortController|null}>({alive:false,busy:false,controller:null});
  useLayoutEffect(()=>{
    lease.current.alive=true;
    return ()=>{lease.current.alive=false;lease.current.controller?.abort();reviewedRef.current=null;resultRef.current=null;};
  },[]);
  const live=()=>lease.current.alive&&isCurrent();
  function edit(key: typeof keys[number],value:string) {
    if (!live()||lease.current.busy||status!=="edit") return;
    const next={...draftRef.current,[key]:value};
    draftRef.current=next;reviewedRef.current=null;setReviewed(null);setDraft(next);setInvalid(false);
  }
  function preview() {
    if (!live()||lease.current.busy||status!=="edit"||draftRef.current!==draft) return;
    const body=planBody(envelope.entryMode,draft);
    if (!body){setInvalid(true);return;}
    reviewedRef.current=body;setReviewed(body);setStatus("review");setInvalid(false);
  }
  function change() {
    if (!live()||lease.current.busy||dispatched.current||status!=="review"&&status!=="conflict") return;
    reviewedRef.current=null;setReviewed(null);setStatus("edit");setInvalid(false);
  }
  function retire() {
    if (!lease.current.alive||!isCurrent()) return;
    lease.current.alive=false;lease.current.controller?.abort();reviewedRef.current=null;resultRef.current=null;onRetire();
  }
  function complete() {
    if (!live()||!result||resultRef.current!==result||(status!=="saved"&&status!=="existing"))return;
    lease.current.alive=false;lease.current.controller?.abort();reviewedRef.current=null;resultRef.current=null;
    onComplete({owner,generation,id:result});
  }
  async function resolve(send:boolean) {
    const body=reviewed;
    if (!live()||lease.current.busy||!body||reviewedRef.current!==body||
        (send?status!=="review"&&status!=="uncertain":status!=="uncertain")) return;
    lease.current.busy=true;
    const ctrl=new AbortController();lease.current.controller=ctrl;
    setStatus("checking");
    const current=()=>live()&&reviewedRef.current===body&&lease.current.controller===ctrl&&!ctrl.signal.aborted;
    const verify=async()=>{
      if(!current())return false;
      const me=await apiClient.getMe(token,ctrl.signal);
      if(!current())return false;
      if(me.id!==owner){
        // A different current cookie owner is not a recoverable case error.
        // Immediately abandon the plan and old authenticated scope.
        lease.current.alive=false;ctrl.abort();reviewedRef.current=null;resultRef.current=null;
        const blank={label:"",authoredText:"",workPlace:"",sellPlace:"",channel:"",founderSkill:""};
        draftRef.current=blank;setDraft(blank);setReviewed(null);setStatus("mismatch");
        onMismatch();return false;
      }
      return true;
    };
    function found(id:string,already:boolean){if(current()){resultRef.current=id;setResult(id);setStatus(already?"existing":"saved");}}
    async function lookup(already:boolean) {
      if(!await verify())return "retired" as const;
      const list=await apiClient.listVentureCases(token,ctrl.signal);
      if(!current()||!await verify())return "retired" as const;
      const match=locatePlanReadback(body!,list.cases);
      if(match.state==="exact")found(match.id,already);
      if(match.state==="conflict")setStatus("conflict");
      return match.state;
    }
    try{
      const match=await lookup(true);
      if(match!=="absent"||!current())return;
      if(!send){setStatus("uncertain");return;}
      if(!await verify()||!current())return;
      try{
        dispatched.current=true;
        const created=await apiClient.createVentureCase(body,token,ctrl.signal);
        if(!current()||!await verify())return;
        if(exactPlanReadback(body,created)){found(created.venture_id,false);return;}
      }catch{
        // Server may have committed despite a lost response. Never append a
        // different label or assume failure/success; read this exact case.
      }
      if(current()&&await lookup(false)==="absent"&&current())setStatus("uncertain");
    }catch{if(current())setStatus("uncertain");}
    finally{if(lease.current.controller===ctrl){lease.current.busy=false;lease.current.controller=null;}}
  }
  const displayed=reviewed?{label:reviewed.label,authoredText:reviewed.authored_text??"",workPlace:reviewed.work_place??"",sellPlace:reviewed.sell_place??"",channel:reviewed.channel??"",founderSkill:String(reviewed.confirmed_facts?.founder_skill??"")}:draft;
  const required=(key:typeof keys[number])=>key==="label"||key==="authoredText";
  return <main className="mx-auto max-w-xl min-w-0 space-y-4 p-4" lang={envelope.locale} data-testid="auth-test-plan-handoff">
    <header><h1 className="text-xl font-bold">{w.title}</h1>{status!=="mismatch"&&<p data-testid="handoff-owner" className="font-semibold">{w.account} {name}</p>}</header>
    <p className="rounded-xl bg-surfaceSubtle p-3" data-testid="handoff-boundary">{w.boundary}</p>
    {status!=="mismatch"&&<p><strong>{w.modeLabel}:</strong> {w.mode[modes.indexOf(envelope.entryMode)]}</p>}
    {status==="edit"&&<><p className="text-sm">{w.help}</p><form className="space-y-3" onSubmit={e=>{e.preventDefault();preview();}}>
      {keys.map((key,i)=><label className="block space-y-1" key={key}><span>{w.fields[i]}</span><input data-testid={"handoff-"+key} className="w-full min-w-0 min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3" value={draft[key]} onChange={e=>edit(key,e.target.value)} aria-invalid={invalid&&(required(key)||draft[key]!=="")&&!validPlanText(draft[key])} /></label>)}
      {invalid&&<p role="alert">{w.invalid}</p>}<button type="submit" data-testid="handoff-review" className={actionClass+" bg-primarySoft"}>{w.review}</button>
    </form></>}
    {status!=="edit"&&status!=="mismatch"&&<dl className="space-y-2 rounded-xl border border-borderSubtle p-3" data-testid="handoff-reviewed-fields">
      {keys.filter(k=>displayed[k]).map(key=><div key={key}><dt className="text-sm text-inkMuted">{w.fields[keys.indexOf(key)]}</dt><dd className="font-semibold break-words [overflow-wrap:anywhere]">{displayed[key]}</dd></div>)}
    </dl>}
    {status==="review"&&<div className="grid gap-2"><button type="button" data-testid="handoff-confirm" className={actionClass+" bg-primarySoft"} onClick={()=>void resolve(true)}>{w.confirm} {name}</button><button type="button" className={actionClass} data-testid="handoff-edit" onClick={change}>{w.edit}</button></div>}
    {status==="checking"&&<p role="status">{w.checking}</p>}
    {status==="conflict"&&<><p role="alert">{w.conflict}</p>{!dispatched.current&&<button type="button" data-testid="handoff-conflict-edit" className={actionClass} onClick={change}>{w.edit}</button>}</>}
    {status==="uncertain"&&<><p role="alert">{w.uncertain}</p><div className="grid gap-2"><button type="button" data-testid="handoff-reconcile" className={actionClass} onClick={()=>void resolve(false)}>{w.check}</button><button type="button" data-testid="handoff-retry" className={actionClass} onClick={()=>void resolve(true)}>{w.retry}</button></div></>}
    {(status==="existing"||status==="saved")&&<><p role="status" data-testid="handoff-saved">{status==="saved"?w.saved:w.existing} {name}. {w.noCopy}</p><button type="button" data-testid="handoff-open-saved" className={actionClass+" bg-primarySoft"} onClick={complete}>{w.open}</button></>}
    {status==="mismatch"&&<p role="alert">{w.mismatch}</p>}
    {status!=="mismatch"&&<div className="grid gap-2"><button type="button" data-testid="handoff-cancel" disabled={status==="checking"} className={actionClass} onClick={retire}>{status==="existing"||status==="saved"?w.exitAfter:w.cancel}</button>
      <button type="button" className={actionClass} data-testid="handoff-logout" onClick={()=>{if(live()){lease.current.alive=false;lease.current.controller?.abort();reviewedRef.current=null;resultRef.current=null;onLogout();}}}>{w.signOut}</button></div>}
  </main>;
}
