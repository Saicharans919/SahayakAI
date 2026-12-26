import {SupplierPacks} from "./SupplierPacks";
import {OfferChosenIdea} from "./DiscoveryCritiqueBridge";
import {BorrowedResourceTrial,type SharedResource} from "./BorrowedResourceTrial";
import {TrialChannelReadiness} from "./TrialChannelReadiness";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {sendReviewedGoods} from "../../api/discoveryCompare";
import {goodsFields,makerFields,resaleFields,goodsValues,type GoodsField,type GoodsOption,type GoodsPacket,type GoodsResult,type GoodsRoute} from "../../api/goodsOpportunityContract";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import {goodsCopy as copy} from "./goods-copy";
import {EarningLiteralHandoff} from "./EarningLiteralHandoff";
import type {EarningLiteralSource} from "./earningLiteral";
type Loc="en"|"te"|"hi";
type Obs="not_tried"|"no_reply"|"declined"|"buyer_spec"|"stock_mismatch"|"supplier_terms"|"supplier_unknown";
type S={resourceNeeds?:Partial<Record<GoodsRoute,SharedResource>>;phase:"closed"|"edit"|"preview"|"send"|"result"|"error"|"rejected";item:string;shape:GoodsPacket["item_shape"]|"";
  fields:Partial<Pick<GoodsPacket,GoodsField>>;packet?:GoodsPacket;result?:GoodsResult;chosen?:GoodsRoute;observation?:Obs;reviewed?:boolean};
const fresh=(phase:S["phase"]="closed"):S=>({phase,item:"",shape:"",fields:{}});
const id=(k:string)=>"goods-offer-"+k, baseBtn="cf-utility min-h-[48px]", fieldClass="min-h-[48px] w-full rounded-xl border px-3";
const supplier=(o:GoodsOption)=>o.state==="verify_supplier"||o.state==="ask_supplier";
const obsKinds=(o:GoodsOption):readonly Obs[]=>["not_tried","no_reply","declined",...(supplier(o)?["supplier_terms","supplier_unknown"] as const:
  o.route==="resell_item"?["buyer_spec","stock_mismatch"] as const:["buyer_spec"] as const)];
function supplierQuestion(locale:Loc,item:string,check:boolean){
  const named=item||({en:"the item",te:"ఈ వస్తువు",hi:"इस सामान"}[locale]);
  if(locale==="te")return named+" — "+(check?"మీరు చెప్పిన ప్యాక్‌లో ఎన్ని ఉంటాయి? ధర, కనీస పరిమాణం, షరతులు ఏ తేదీ వరకు వర్తిస్తాయి?":"దీన్ని మీరు సరఫరా చేస్తారా? ఏ యూనిట్ లేదా ప్యాక్‌లో, కనీసం ఎంత ఇస్తారు?")+" ఇది విచారణ మాత్రమే; ఆర్డర్ కాదు.";
  if(locale==="hi")return named+" — "+(check?"बताए गए पैक में कितनी इकाइयाँ हैं? न्यूनतम मात्रा, कीमत और शर्तें किस तारीख तक लागू हैं?":"क्या आप यही सामान देते हैं? किस इकाई या पैक में और कम से कम कितनी मात्रा?")+" अभी सिर्फ जानकारी चाहिए, ऑर्डर नहीं।";
  return named+": "+(check?"How many units are in the pack you quoted, what is the minimum, and until when do that price and those terms apply?":"Do you supply this exact item? In which unit or pack, and what is the minimum?")+" I am comparing, not placing an order.";
}
export function GoodsOptions({locale,token,visit,current,enter,source,seed,onReject}:{locale:Loc;token:string;visit:object;current:()=>boolean;enter:()=>boolean;source?:EarningLiteralSource;seed?:import("../founder_local_journey/cross-family").GoodsFamilyFacts;onReject?:()=>void}){
  const [s,set]=useState<S>(()=>fresh());const live=useRef<S|null>(null),pending=useRef<AbortController|null>(null),focus=useRef<GoodsField|null>(null);
  const fields=useRef<Partial<Record<GoodsField,HTMLSelectElement>>>({}),sections=useRef<Partial<Record<GoodsRoute,HTMLDetailsElement>>>({});
  useLayoutEffect(()=>{const start:S=seed?{...fresh("edit"),item:seed.name,shape:"tangible_item",fields:seed.fields}:fresh();live.current=start;set(start);return()=>{live.current=null;pending.current?.abort();};},[locale,token,visit,seed]);
  const valid=()=>live.current===s&&current()&&live.current===s;
  const update=(n:S)=>{if(!valid())return false;live.current=n;set(n);return true;};
  const edit=(delta:Partial<S>)=>update({...fresh("edit"),item:s.item,shape:s.shape,fields:s.fields,...delta});
  const editLabel=(text:string)=>{
    const item=checkOfferLabel("item",text)==="invalid"?"":text;
    if(item===s.item)return;
    edit({item,...(s.item!==""||Object.values(s.fields).some(x=>x!==undefined)?{shape:"" as const,fields:{}}:{})});
  };
  const idx=locale==="te"?1:locale==="hi"?2:0,t=(k:keyof typeof copy)=>copy[k][idx];
  useLayoutEffect(()=>{const k=focus.current;if(s.phase==="edit"&&k){const g=makerFields.some(x=>x===k)?"make_to_order":"resell_item";
    const d=sections.current[g];if(d)d.open=true;fields.current[k]?.focus();focus.current=null;}},[s]);
  useEffect(()=>{
    if(s.phase!=="send"||!s.packet||!valid())return;
    const c=new AbortController();pending.current=c;const safe=()=>pending.current===c&&!c.signal.aborted&&valid();
    void sendReviewedGoods(s.packet,token,c.signal).then(result=>{if(safe())update({...s,phase:"result",result});},()=>{if(safe())update({...s,phase:"error"});});
    return()=>{c.abort();if(pending.current===c)pending.current=null;};
  },[s]);
  if(s.phase==="closed"||s.phase==="rejected")return <section>{s.phase==="rejected"&&<p data-testid={id("blank")}>{t("blank")}</p>}
    <button type="button" className={baseBtn} data-testid={id("open")} onClick={()=>{if(valid()&&enter())update(fresh("edit"));}}>{t("open")}</button></section>;
  const chosen=s.result?.options.find(o=>o.route===s.chosen);const selectedTest=chosen?.next_test;
  return <section className="space-y-3 rounded-xl border p-3" data-testid={id("panel")}><h3>{t("open")}</h3><p>{t("intro")}</p>
    {s.phase==="edit"&&<><label className="block">{t("item")}<input className={fieldClass} type="text" autoComplete="off" maxLength={80} data-testid={id("item")}
      value={s.item} onChange={e=>editLabel(e.currentTarget.value)}/></label>
      {source&&s.item===""&&<EarningLiteralHandoff source={source} locale={locale} target="item" frame={s} current={valid} accept={editLabel}/>}
      <label className="block">{t("item_shape")}<select className={fieldClass} data-testid={id("item_shape")} value={s.shape} onChange={e=>{
        const shape=e.currentTarget.value;if(shape===""||shape==="tangible_item"||shape==="outside"||shape==="unknown")edit({shape,fields:{}});}}>
        <option value="">{t("select")}</option>{(["tangible_item","outside","unknown"] as const).map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label>
      {(s.shape==="outside"||s.shape==="unknown")&&<p data-testid={id("outside")}>{t(s.shape==="outside"?"outsideNote":"unknownShape")}</p>}
      {s.shape==="tangible_item"&&<><p>{t("facts")}</p>{(["make_to_order","resell_item"] as const).map(route=><details key={route} ref={el=>{if(el)sections.current[route]=el;else delete sections.current[route];}}>
        <summary className={baseBtn}>{t(route)}</summary>{(route==="make_to_order"?makerFields:resaleFields).map(k=><label key={k} className="block">{t(k)}
          <select className={fieldClass} data-testid={id(k)} ref={el=>{if(el)fields.current[k]=el;else delete fields.current[k];}} value={s.fields[k]??""}
            onChange={e=>{const v=e.currentTarget.value;if(v===""||goodsValues(k).includes(v))edit({fields:{...s.fields,[k]:v||undefined}});}}>
            <option value="">{t("select")}</option>{goodsValues(k).map(v=><option key={v} value={v}>{t(v as keyof typeof copy)}</option>)}</select></label>)}</details>)}
        <button type="button" className={baseBtn} data-testid={id("review")} onClick={()=>{
          const answers=Object.fromEntries(goodsFields.map(k=>[k,s.fields[k]??"unknown"])) as Pick<GoodsPacket,GoodsField>;
          update({...s,phase:"preview",packet:{version:"discovery_goods_v3",purpose:"compare_goods_offer_hypotheses",confirmed:true,language:locale,item_shape:"tangible_item",...answers}});}}>{t("review")}</button></>}
    </>}
    {s.phase==="preview"&&s.packet&&<><p>{t("consent")}</p><ul>{goodsFields.map(k=><li key={k}>{t(k)}: {t(s.packet![k])}</li>)}</ul>
      <details><summary>{t("review")}</summary><pre className="break-all whitespace-pre-wrap" data-testid={id("packet")}>{JSON.stringify(s.packet)}</pre></details>
      <button type="button" className={baseBtn} data-testid={id("send")} onClick={()=>update({...s,phase:"send"})}>{t("send")}</button></>}
    {s.phase==="send"&&<p role="status">{t("waiting")}</p>}{s.phase==="error"&&<p role="status" data-testid={id("unavailable")}>{t("unavailable")}</p>}
    {s.phase==="result"&&s.result&&<div data-testid={id("result")} data-next={s.result.next}>{s.item&&<p>{t("item")}: {s.item}</p>}
      {!chosen&&s.result.options.map(o=><article key={o.route} data-testid={id(o.route)} data-state={o.state} className="space-y-1 rounded-xl border p-2">
        <h4>{t(o.route)}</h4><p>{t(o.state)}</p>{o.blocked_by.length>0&&<p>{t("why")}: {o.blocked_by.map(t).join("; ")}</p>}
        {o.unknowns.length>0&&<p>{t("missing")}: {o.unknowns.map(t).join("; ")}</p>}
        {o.next_test&&<><p>{t(o.next_test)}</p><button type="button" className={baseBtn} data-testid={id("choose-"+o.route)} onClick={()=>update({...s,chosen:o.route})}>{t("pick")}</button></>}
      </article>)}
      {!chosen&&s.result.question&&s.result.question!=="item_shape"&&<button type="button" className={baseBtn} data-testid={id("clarify")}
        onClick={()=>{const v=s.result!.question;if(v&&v!=="item_shape"&&valid()){focus.current=v;edit({});}}}>{t("ask")}: {t(s.result.question)}</button>}
      {chosen&&selectedTest&&<div data-testid={id("trial")} data-route={chosen.route} data-check={chosen.next_test}><h4>{t(chosen.route)}{s.item?": "+s.item:""}</h4>
        {(!seed||!supplier(chosen))&&<OfferChosenIdea locale={locale} revision={s} pick={{family:"goods",result:s.result,selected:chosen}} label={s.item}
         readCurrent={()=>{const row=live.current;if(!row?.result||!valid()||row.phase!=="result")return null;const selected=row.result.options.find(o=>o.route===row.chosen);return selected?{family:"goods",result:row.result,selected}:null}}/>}
        <BorrowedResourceTrial key={chosen.route} locale={locale} route={chosen.route} scope={s.result} current={valid}
          need={s.resourceNeeds?.[chosen.route]} retireTrial={kind=>update({...s,resourceNeeds:{...s.resourceNeeds,[chosen.route]:kind},observation:undefined,reviewed:false})}
          alternate={s.result.options.some(o=>o.route!==chosen.route&&!!o.next_test)?()=>update({...s,chosen:s.result?.options.find(o=>o.route!==chosen.route&&!!o.next_test)?.route,observation:undefined,reviewed:false}):undefined}>
          {canProceed=><><p>{t(selectedTest)}</p>{supplier(chosen)&&<blockquote data-testid={id("question-draft")}>{supplierQuestion(locale,s.item,chosen.state==="verify_supplier")}</blockquote>}
        {s.reviewed&&s.observation&&<TrialChannelReadiness locale={locale} subject={s.item} scope={s} current={()=>canProceed()&&valid()}/>}
        <label className="block">{t("record")}<select className={fieldClass} value={s.observation??""} data-testid={id("observed")} onChange={e=>{
          if(!canProceed())return;const v=e.currentTarget.value;if(v===""||obsKinds(chosen).includes(v as Obs))update({...s,observation:(v||undefined) as Obs|undefined,reviewed:false});}}>
          <option value="">{t("select")}</option>{obsKinds(chosen).map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label>
        {!s.reviewed&&<button type="button" className={baseBtn} data-testid={id("review-outcome")} disabled={!s.observation} onClick={()=>{if(canProceed()&&s.observation)update({...s,reviewed:true});}}>{t("use")}</button>}
        {s.reviewed&&s.observation&&<p role="status" data-testid={id("next")} data-observation={s.observation}>{t(s.observation==="buyer_spec"?"nextPurchaser":s.observation==="supplier_terms"?"nextSupplier":
          s.observation==="supplier_unknown"?"supplierStillUnknown":s.observation==="stock_mismatch"?"nextMismatch":s.observation==="declined"?"nextDecline":"nextUnknown")}</p>}
        {supplier(chosen)&&s.reviewed&&s.observation==="supplier_terms"&&<SupplierPacks item={s.item} locale={locale} scope={s} current={()=>canProceed()&&valid()}/>}</>}
        </BorrowedResourceTrial>
      </div>}</div>}
    {s.phase!=="edit"&&<button type="button" className={baseBtn} data-testid={id("edit")} onClick={()=>edit({})}>{t("edit")}</button>}
    <button type="button" className={baseBtn} data-testid={id("reject")} onClick={()=>{if(update(fresh("rejected"))){pending.current?.abort();onReject?.();}}}>{t("reject")}</button><p>{t("boundary")}</p>
  </section>;
}