import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {sendDiscoveryComparison,type Comparison,type DiscoveryPacket,type Topic,type Route} from "../../api/discoveryCompare";
import {discoveryComparisonCopy} from "./discovery-comparison-copy";

export const remoteText={
  intro:["Choose what is available for this trial. You can compare here without sending anything, or separately review and send these three choices to Sahayak.","ఈ ప్రయత్నానికి ఏమున్నాయో ఎంచుకోండి. ఏదీ పంపకుండా ఇక్కడే పోల్చవచ్చు. లేదా మూడు సమాధానాలు చూసి విడిగా సహాయక్‌కు పంపవచ్చు.","इस कोशिश के लिए क्या उपलब्ध है चुनें। बिना भेजे यहीं तुलना करें, या तीनों जवाब देखकर अलग से सहायक को भेजें।"],
  open:["Review a comparison to send","పంపే పోలిక వివరాలు చూడు","भेजने से पहले तुलना देखें"],
  preview:["Only the three choices and language below will go to Sahayak, using your sign-in, for this no-spend comparison. Your message, name, selected words, locations and amounts are not in the packet.","ఖర్చులేని ఈ పోలిక కోసం మీ లాగిన్‌తో కిందున్న మూడు ఎంపికలు, భాష మాత్రమే సహాయక్‌కు వెళ్తాయి. మీ సందేశం, పేరు, గుర్తించిన పదాలు, ప్రాంతాలు, మొత్తాలు పంపము.","इस बिना-खर्च तुलना के लिए आपके साइन-इन से सिर्फ नीचे के तीन जवाब और भाषा सहायक को जाएँगे। आपका संदेश, नाम, चुने शब्द, जगहें या रकम नहीं जाएँगी।"],
  send:["Send these choices for this comparison","ఈ పోలిక కోసం ఈ ఎంపికలు పంపు","इस तुलना के लिए यही जवाब भेजें"],
  cancel:["Keep the local comparison only","ఇక్కడి పోలిక మాత్రమే ఉంచు","सिर्फ यहीं की तुलना रखें"],
  pending:["Comparing your reported choices…","మీ ఎంపికలను పోలుస్తున్నాం…","आपके बताए जवाबों की तुलना हो रही है…"],
  unavailable:["No checked response. Your local comparison is unchanged.","నిర్ధారించిన జవాబు రాలేదు. ఇక్కడి పోలిక మారలేదు.","जाँचा हुआ जवाब नहीं मिला। यहाँ की तुलना नहीं बदली।"],
  result:["Based only on what you reported","మీరు చెప్పిన వివరాల ఆధారంగా మాత్రమే","सिर्फ आपके बताए जवाबों के आधार पर"],
  compare_both:["Either no-spend trial fits; choose which would teach you more.","రెండు ఖర్చులేని ప్రయత్నాలూ సరిపోతాయి. ఎక్కువ తెలుసుకునేది ఎంచుకోండి.","बिना-खर्च की दोनों कोशिशें संभव हैं। जिससे अधिक सीखें उसे चुनें।"],
  plan_sample:["One sample fits the resources you reported.","మీరు చెప్పిన వనరులతో ఒక నమూనా చేయవచ్చు.","आपके बताए साधनों से एक नमूना बन सकता है।"],
  plan_conversation:["One conversation fits what you reported.","మీరు చెప్పిన దాని ప్రకారం ఒకరితో మాట్లాడవచ్చు.","आपके बताए जवाबों पर एक बातचीत की जा सकती है।"],
  clarify:["Clarify one unknown before choosing.","ఎంచుకునే ముందు ఒక తెలియని విషయం చూసుకోండి.","चुनने से पहले एक अज्ञात बात स्पष्ट करें।"],
  wait_no_spend:["Neither trial fits as stated. Wait rather than spend.","మీరు చెప్పిన ప్రకారం రెండూ ఇప్పుడు సరిపోవు. ఖర్చు చేయకుండా వేచి ఉండండి.","आपके जवाबों पर अभी दोनों संभव नहीं हैं। खर्च करने के बजाय रुकें।"],
  choose:["Use this trial","ఈ ప్రయత్నాన్ని ఎంచుకో","यह कोशिश चुनें"],
  ask:["Review this question","ఈ ప్రశ్నను మళ్లీ చూడు","इस सवाल पर लौटें"],
  boundary:["This is not evidence of demand, buyer consent or permission to spend. Nothing was ordered or paid.","ఇది గిరాకీకి రుజువు కాదు; కొనేవారి అంగీకారం లేదా ఖర్చుకు అనుమతి కాదు. ఏదీ ఆర్డరు చేయలేదు, చెల్లించలేదు.","यह माँग का सबूत, खरीदार की सहमति या खर्च की अनुमति नहीं है। कोई ऑर्डर या भुगतान नहीं हुआ।"],
} as const;
type UI={phase:"idle"|"preview"|"send"|"done"|"error";result?:Comparison};
export function RemoteDiscovery({packet,token,current,useTrial,focusTopic}:{
  packet:DiscoveryPacket;token:string;current:()=>boolean;useTrial:(r:Route)=>void;focusTopic:(t:Topic)=>void;
}){
  const [state,set]=useState<UI>({phase:"idle"});const live=useRef<UI|null>(state);
  const controller=useRef<AbortController|null>(null);
  useLayoutEffect(()=>{live.current=state;return()=>{live.current=null;};},[state]);
  useLayoutEffect(()=>()=>{controller.current?.abort();live.current=null;},[]);
  const ok=(s:UI)=>live.current===s&&current()&&live.current===s;
  function update(s:UI,next:UI){if(!ok(s))return false;live.current=next;set(next);return true;}
  useEffect(()=>{
    if(state.phase!=="send"||!ok(state))return;
    const c=new AbortController();controller.current=c;
    const finish=(next:UI)=>{if(controller.current===c&&!c.signal.aborted)update(state,next);};
    void sendDiscoveryComparison(packet,token,c.signal).then(result=>finish({phase:"done",result}),()=>finish({phase:"error"}));
    return()=>{c.abort();if(controller.current===c)controller.current=null;};
  },[state]);
  const ix=packet.language==="en"?0:packet.language==="te"?1:2;
  const t=(k:keyof typeof remoteText)=>remoteText[k][ix];const w=discoveryComparisonCopy[packet.language];const rid=(s:string)=>"discovery-service-"+s;
  if(state.phase==="idle")return <button type="button" data-testid={rid("open")} className="cf-utility min-h-[48px]" onClick={()=>update(state,{phase:"preview"})}>{t("open")}</button>;
  const result=state.result;
  return <section className="space-y-2 rounded-xl border p-3" data-testid={rid("panel")}>
    {state.phase==="preview"&&<><p>{t("preview")}</p>
      <ul>{(["time","tools","person"] as const).map(k=><li key={k}>{w[k+"Short" as "timeShort"|"toolsShort"|"personShort"]}: {w[packet[k]==="unknown"?"unsure":packet[k] as "yes"|"no"]}</li>)}</ul>
      <pre className="whitespace-pre-wrap break-all" data-testid={rid("packet")}>{JSON.stringify(packet)}</pre>
      <button type="button" data-testid={rid("send")} className="cf-utility min-h-[48px]" onClick={()=>update(state,{phase:"send"})}>{t("send")}</button></>}
    {state.phase==="send"&&<p role="status">{t("pending")}</p>}
    {state.phase==="error"&&<p role="status" data-testid={rid("unavailable")}>{t("unavailable")}</p>}
    {state.phase==="done"&&result&&<div data-testid={rid("result")} role="status" data-next={result.next}>
      <h4>{t("result")}</h4><p>{t(result.next)}</p>
      {result.options.map(o=><article key={o.route} data-testid={rid(o.route)} data-status={o.status}>
        <strong>{o.route==="sample"?w.oneExample:w.guidedStep}</strong>: {w[o.status==="blocked"?"held":o.status]}
        <ul>{o.requirements.map(k=><li key={k}>{w[k+"Short" as "timeShort"|"toolsShort"|"personShort"]}: {w[packet[k]==="unknown"?"unsure":packet[k] as "yes"|"no"]}</li>)}</ul>
        {o.status==="ready"&&<button type="button" className="cf-utility min-h-[48px]" data-testid={rid("use-"+o.route)}
          onClick={()=>{if(ok(state))useTrial(o.route);}}>{t("choose")}</button>}
      </article>)}
      {result.question&&<button type="button" className="cf-utility min-h-[48px]" data-testid={rid("question")}
        onClick={()=>{if(result.question&&ok(state))focusTopic(result.question.substring(4) as Topic);}}>{t("ask")}: {w[result.question.substring(4) as Topic]}</button>}
      <p>{t("boundary")}</p>
    </div>}
    <button type="button" className="cf-utility min-h-[48px]" data-testid={rid("cancel")}
      onClick={()=>{if(update(state,{phase:"idle"}))controller.current?.abort();}}>{t("cancel")}</button>
  </section>;
}