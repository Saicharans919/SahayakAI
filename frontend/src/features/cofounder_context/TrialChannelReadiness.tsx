import {useLayoutEffect,useMemo,useRef,useState} from "react";
import {formatPaise} from "../../i18n/localNumbers";
import {blankChannelDraft,blankChannelReport,blankChannelFees,reviewChannelReadiness,type ChannelDraft,type ChannelReport,
  type ChannelFees,type ChannelAssessment,type ChannelCheck,type ChannelRoute,type ChannelSource} from "./channelReadiness";
import {trialChannelCopy as copy} from "./trial-channel-copy";
const id=(k:string)=>"trial-channel-"+k,btn="cf-utility min-h-[48px]",inp="min-h-[48px] w-full rounded-xl border px-3";
type ReportKey="direct"|"seller"|"delivery";
type ScopeKey="activity"|"asOf"|"workArea"|"sellArea"|"destination"|"platform";
const routes=["unknown","direct","marketplace","compare"] as const;
const platformSources=["unknown","own_check","platform_written","platform_support"] as const;
type View={stamp:object;open:boolean;draft:ChannelDraft;result:ChannelAssessment|null};
export function TrialChannelReadiness({locale,subject,scope,current}:{locale:ChannelDraft["locale"];subject:string;scope:object;current:()=>boolean}){
  const stamp=useMemo(()=>({}),[locale,subject,scope]);
  const blank=useMemo<View>(()=>({stamp,open:false,draft:blankChannelDraft(locale,subject),result:null}),[stamp]);
  const [state,set]=useState(blank),v=state.stamp===stamp?state:blank,live=useRef<View|null>(null);
  useLayoutEffect(()=>{live.current=v;return()=>{if(live.current===v)live.current=null;};},[v]);
  const valid=()=>live.current===v&&current()&&live.current===v;
  const move=(next:View)=>{if(valid()){live.current=next;set(next);}};
  const edit=(draft:ChannelDraft)=>move({...v,draft,result:null});
  const d=v.draft,i=locale==="en"?0:locale==="te"?1:2,t=(k:keyof typeof copy)=>copy[k][i];
  const direct=d.route==="direct"||d.route==="compare",market=d.route==="marketplace"||d.route==="compare";
  if(!v.open)return <button type="button" className={btn} data-testid={id("open")} onClick={()=>move({...blank,open:true})}>{t("open")}</button>;
  const changeRoute=(route:ChannelRoute)=>{
    if(route===d.route)return;
    const keepDirect=route==="direct"||route==="compare",keepMarket=route==="marketplace"||route==="compare";
    edit({...d,route,...(!keepDirect?{direct:blankChannelReport()}:{}),...(!keepMarket?{
      workArea:"",destination:"",platform:"",seller:blankChannelReport(),delivery:blankChannelReport(),fees:blankChannelFees()}: {})});
  };
  const changeScope=(k:ScopeKey,value:string)=>{
    if(d[k]===value)return;
    const all=k==="activity"||k==="asOf"||k==="sellArea";
    edit({...d,[k]:value,...(all?{direct:blankChannelReport(),seller:blankChannelReport(),delivery:blankChannelReport(),fees:blankChannelFees()}:
      k==="workArea"?{seller:blankChannelReport(),fees:blankChannelFees()}:
      k==="destination"?{delivery:blankChannelReport(),fees:blankChannelFees()}:
      {seller:blankChannelReport(),delivery:blankChannelReport(),fees:blankChannelFees()})});
  };
  const reportPatch=(k:ReportKey,patch:Partial<ChannelReport>,confirmation=false)=>edit({...d,[k]:{...d[k],...patch,...(!confirmation?{scopeConfirmed:false}:{})},
    ...(k!=="direct"?{fees:blankChannelFees()}: {})});
  const feePatch=(patch:Partial<ChannelFees>,confirmation=false)=>edit({...d,fees:{...d.fees,...patch,
    ...(!confirmation?{scopeConfirmed:false,afterPaymentOnly:false,distinct:false}:{})}});
  const field=(k:ScopeKey)=><label className="block">{t(k)}<input type={k==="asOf"?"date":"text"} data-testid={id(k)} className={inp}
    maxLength={80} autoComplete="off" value={d[k]} onChange={e=>changeScope(k,e.currentTarget.value)}/></label>;
  const report=(k:ReportKey)=>{
    const sources=k==="direct"?["unknown","own_check","buyer_confirmed"] as const:platformSources;
    return <details open className="space-y-1"><summary className={btn}>{t(k==="direct"?"directCheck":k)}</summary>
      <label className="block">{t("status")}<select className={inp} data-testid={id(k+"-status")} value={d[k].status} onChange={e=>{
        const status=(["unknown","reported_works","reported_unavailable"] as const).find(a=>a===e.currentTarget.value);
        if(status)reportPatch(k,{status});}}>
        {(["unknown","reported_works","reported_unavailable"] as const).map(a=><option key={a} value={a}>{t(a)}</option>)}</select></label>
      <label className="block">{t("source")}<select className={inp} data-testid={id(k+"-source")} value={d[k].source}
        onChange={e=>{const source:ChannelSource|undefined=sources.find(a=>a===e.currentTarget.value);if(source)reportPatch(k,{source});}}>
        {sources.map(a=><option key={a} value={a}>{t(a)}</option>)}</select></label>
      <label className="block">{t("checkedOn")}<input className={inp} type="date" data-testid={id(k+"-checkedOn")} value={d[k].checkedOn}
        onChange={e=>reportPatch(k,{checkedOn:e.currentTarget.value})}/></label>
      <label className="block min-h-[48px]"><input type="checkbox" data-testid={id(k+"-scopeConfirmed")} checked={d[k].scopeConfirmed}
        onChange={e=>reportPatch(k,{scopeConfirmed:e.currentTarget.checked},true)}/> {t(k==="direct"?"directScope":k==="seller"?"sellerScope":"deliveryScope")}</label>
    </details>;
  };
  const question=(q:NonNullable<ChannelCheck["question"]>)=>t(q.includes("_")?q.slice(q.indexOf("_")+1) as "status"|"source"|"checkedOn"|"scopeConfirmed":q as ScopeKey);
  const read=(k:"direct"|"seller"|"delivery"|"marketplace",r:ChannelCheck)=>r.state!=="not_selected"&&<div data-testid={id(k+"-result")} data-state={r.state}
    data-question={r.question??""} className="rounded-xl border p-2"><h5>{t(k==="direct"?"directCheck":k==="marketplace"?"marketplaceCheck":k)}</h5>
    <p>{t(r.state)}</p>{r.question&&<p>{t("ask")}: {question(r.question)}</p>}</div>;
  const money=(paise:number)=>(paise<0?"-":"")+formatPaise(Math.abs(paise),locale);
  return <section data-testid={id("panel")} className="space-y-3 rounded-xl border p-3">
    <h4>{t("open")}</h4><p>{t("intro")}</p>
    <label className="block">{t("route")}<select className={inp} data-testid={id("route")} value={d.route}
      onChange={e=>{const route=routes.find(x=>x===e.currentTarget.value);if(route)changeRoute(route);}}>
      {routes.map(x=><option key={x} value={x}>{t(x)}</option>)}</select></label>
    {(direct||market)&&<>{field("activity")}{field("asOf")}{field("sellArea")}</>}
    {direct&&report("direct")}
    {market&&<>{field("workArea")}{field("platform")}{report("seller")}{field("destination")}{report("delivery")}
      <label className="block min-h-[48px]"><input type="checkbox" data-testid={id("fees-enable")} checked={d.fees.enabled}
        onChange={e=>edit({...d,fees:{...blankChannelFees(),enabled:e.currentTarget.checked}})}/> {t("feeOpen")}</label>
      {d.fees.enabled&&<div className="space-y-1">
        {(["gross","fee","deliveryCharge"] as const).map(k=><label key={k} className="block">{t(k)}<input className={inp} inputMode="decimal" autoComplete="off" maxLength={18}
          data-testid={id(k)} value={d.fees[k]} onChange={e=>feePatch({[k]:e.currentTarget.value})}/></label>)}
        <label className="block">{t("source")}<select className={inp} value={d.fees.source} data-testid={id("fees-source")}
          onChange={e=>{const source=platformSources.find(x=>x===e.currentTarget.value);if(source)feePatch({source});}}>
          {platformSources.map(x=><option key={x} value={x}>{t(x)}</option>)}</select></label>
        <label className="block">{t("checkedOn")}<input type="date" className={inp} data-testid={id("fees-checkedOn")} value={d.fees.checkedOn}
          onChange={e=>feePatch({checkedOn:e.currentTarget.value})}/></label>
        {(["scopeConfirmed","afterPaymentOnly","distinct"] as const).map(k=><label className="block min-h-[48px]" key={k}>
          <input type="checkbox" data-testid={id("fees-"+k)} checked={d.fees[k]} onChange={e=>feePatch({[k]:e.currentTarget.checked},true)}/> {t(k)}</label>)}
      </div>}
    </>}
    <button type="button" className={btn} data-testid={id("review")} onClick={()=>move({...v,result:reviewChannelReadiness(d)})}>{t("review")}</button>
    {v.result&&<div className="space-y-2" role="status" data-testid={id("result")}>
      {read("direct",v.result.direct)}{read("seller",v.result.seller)}{read("delivery",v.result.delivery)}{read("marketplace",v.result.marketplace)}
      <p data-testid={id("next")} data-next={v.result.next}>{t(v.result.next)}</p>
      {market&&d.fees.enabled&&(v.result.fees?<p>{t("afterCharges")}: <bdi data-testid={id("after-charges")} data-known="true">{money(v.result.fees.afterChargesPaise)}</bdi></p>:<p data-testid={id("fees-hold")}>{t("feesHold")}</p>)}
    </div>}
    <button type="button" className={btn} data-testid={id("close")} onClick={()=>move(blank)}>{t("close")}</button>
  </section>;
}
