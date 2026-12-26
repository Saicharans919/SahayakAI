import {measureUnits,isMeasureUnit} from "./scaledPackMeasure";
import {measureCopy} from "./scaled-pack-copy";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import {blankPacks,packCharges,type PackDraft,type PackLocale,type ChargeBasis} from "./supplierPackEconomics";
import {packCopy} from "./supplier-pack-copy";
const c="min-h-[48px] w-full rounded-xl border px-3";
export function SupplierPackFields({d,item,locale,prefix,onEdit,allowWhatIf=true,demandFixed=false}:{d:PackDraft;item:string;locale:PackLocale;prefix:string;onEdit:(n:PackDraft)=>void;allowWhatIf?:boolean;demandFixed?:boolean}){
 const t=(k:keyof typeof packCopy)=>packCopy[k][locale==="en"?0:locale==="te"?1:2],id=(k:string)=>prefix+k;
 const mt=(k:keyof typeof measureCopy)=>measureCopy[k][locale==="en"?0:locale==="te"?1:2],measured=!!d.measurementUnit;
 const change=(patch:Partial<PackDraft>,reset:"scope"|"terms"|"none"="terms")=>{
  let next={...d,...patch};if(reset==="scope")next={...next,match:false,complete:false,payTiming:""};else if(reset==="terms")next={...next,complete:false,payTiming:""};
  onEdit(next);
 };
 const text=(key:"item"|"saleUnit"|"packUnit"|"wanted"|"perPack"|"minPacks"|"validFrom"|"validUntil"|"buyOn"|"packPrice"|"salePrice")=>{
  const name=["item","saleUnit","packUnit"].includes(key),day=["buyOn","validFrom","validUntil"].includes(key),money=key==="packPrice"||key==="salePrice";
  return <label className="block">{measured&&key==="wanted"?mt("measureWanted"):measured&&key==="perPack"?mt("measurePer"):t(key)}<input type={day?"date":"text"} className={c} data-testid={id(key)} readOnly={key==="item"&&!!item}
   inputMode={name||day?undefined:money||measured&&(key==="wanted"||key==="perPack")?"decimal":"numeric"} autoComplete="off" maxLength={day?undefined:key==="item"?80:name?24:32} value={d[key]}
   onChange={e=>{if(key==="item"&&item)return;const v=e.currentTarget.value;
    if(name&&checkOfferLabel(key==="item"?"item":"unit",v)==="invalid")return;
    change({[key]:v},name?"scope":key==="salePrice"?"none":"terms");}}/></label>;
 };
 const check=(key:"match"|"complete"|"whatIf")=><label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid={id(key)} checked={d[key]}
  onChange={e=>change(key==="whatIf"?{whatIf:e.currentTarget.checked,salePrice:""}:{[key]:e.currentTarget.checked},key==="match"?"terms":"none")}/>{t(key)}</label>;
 return <>
  {!demandFixed&&<>{text("item")}<label className="block">{mt("measure")}<select className={c} data-testid={id("measure")} value={d.measurementUnit??""}
   onChange={e=>{const u=e.currentTarget.value;if(u!==""&&!isMeasureUnit(u))return;if(u===(d.measurementUnit??""))return;
    // Do not reinterpret quantities, final price or quote terms when the dimension changes.
    onEdit({...blankPacks(d.item),measurementUnit:u||undefined,saleUnit:u||"",buyOn:d.buyOn});}}>
    <option value="">{mt("count")}</option>{measureUnits.map(u=><option value={u} key={u}>{u}</option>)}</select></label></>}
  {measured?<><p data-testid={id("saleUnit")}>{t("saleUnit")}: {d.measurementUnit}</p>
   <label className="block">{mt("supplierUnit")}<select className={c} data-testid={id("packUnit")} value={d.packUnit}
     onChange={e=>{const v=e.currentTarget.value;if(v===""||isMeasureUnit(v))change({packUnit:v},"scope")}}>
    <option value="">{t("choose")}</option>{measureUnits.map(u=><option value={u} key={u}>{u}</option>)}</select></label></>:<>{!demandFixed&&text("saleUnit")}{text("packUnit")}</>}
   {check("match")}{!demandFixed&&text("wanted")}{text("perPack")}
  <label className="block">{t("minimum")}<select className={c} data-testid={id("minimum")} value={d.minimum} onChange={e=>{const v=e.currentTarget.value;
   if(v===""||v==="no_minimum"||v==="minimum_packs"||v==="unknown")change({minimum:v,minPacks:""});}}>
   <option value="">{t("choose")}</option>{(["no_minimum","minimum_packs","unknown"] as const).map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label>
  {d.minimum==="minimum_packs"&&text("minPacks")}{text("validFrom")}{text("validUntil")}{!demandFixed&&text("buyOn")}{text("packPrice")}
  <fieldset><legend>{t("costs")}</legend>{packCharges.map(k=><div key={k}><label className="block">{t(k)}<select className={c} data-testid={id(k)} value={d.charges[k].basis}
   onChange={e=>{const v=e.currentTarget.value;if(["","no_extra","extra","unknown"].includes(v))change({charges:{...d.charges,[k]:{basis:v as ChargeBasis,amount:""}}});}}>
   <option value="">{t("choose")}</option>{(["no_extra","extra","unknown"] as const).map(v=><option key={v} value={v}>{t(v)}</option>)}</select></label>
   {d.charges[k].basis==="extra"&&<label className="block">{t(k)}: {t("extraAmount")}<input className={c} inputMode="decimal" maxLength={32} autoComplete="off"
    data-testid={id(k+"-amount")} value={d.charges[k].amount} onChange={e=>change({charges:{...d.charges,[k]:{basis:"extra",amount:e.currentTarget.value}}})}/></label>}</div>)}</fieldset>
  {check("complete")}<label className="block">{t("payTiming")}<select className={c} data-testid={id("payTiming")} value={d.payTiming}
  onChange={e=>{const v=e.currentTarget.value;if(v===""||v==="all_on_purchase"||v==="split_or_later"||v==="unknown")change({payTiming:v},"none");}}>
  <option value="">{t("choose")}</option>{(["all_on_purchase","split_or_later","unknown"] as const).map(v=><option key={v} value={v}>{t(v)}</option>)}</select></label>{allowWhatIf&&<>{check("whatIf")}{d.whatIf&&text("salePrice")}</>}
 </>;
}
