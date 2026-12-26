import type {SelectedPackOption} from "./supplierPackChoice";
import type {LotBuyerEvidence} from "./lotBuyerReply";
import {isMeasureUnit,roundedExtendedPaise} from "./scaledPackMeasure";
const int=(x:unknown,a:number,b=Number.MAX_SAFE_INTEGER):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=a&&x<=b;
export function safeSelectedDimensions(q:SelectedPackOption):boolean{
 const m=q.measurement;
 if(m===undefined)return int(q.wantedUnits,1,500)&&int(q.quotedUnits,1)&&int(q.packs,1)&&int(q.surplusUnits,0)&&q.quotedUnits-q.wantedUnits===q.surplusUnits;
 if(!m||!isMeasureUnit(m.unit)||m.unit!==q.unit||m.scale!==1000||!int(m.wantedMilli,1,500000)||!int(m.perPackMilli,1,500000)||!int(q.packs,1,500000)||
   !int(m.quotedMilli,1,250000000)||!int(m.surplusMilli,0,250000000))return false;
 return m.quotedMilli===m.perPackMilli*q.packs&&m.surplusMilli===m.quotedMilli-m.wantedMilli&&
  q.wantedUnits===m.wantedMilli/1000&&q.quotedUnits===m.quotedMilli/1000&&q.surplusUnits===m.surplusMilli/1000;
}
/** All products are exact thousandths of paise. Formatting never changes the comparison. */
export function measuredCoverage(q:SelectedPackOption,e:LotBuyerEvidence,outlay:number,perMeasureFee:number){
 const m=q.measurement,qty=e.requestedMilli,price=e.unitPricePaise;
 if(!m||e.choice!==q||!safeSelectedDimensions(q)||!int(qty,0,500000)||e.requestedUnits!==qty/1000||!int(price,0,99999999)||!int(outlay,0)||!int(perMeasureFee,0,99999999))return null;
 const used=Math.min(m.quotedMilli,qty),netMilli=BigInt(used)*(BigInt(price)-BigInt(perMeasureFee)),
  deficit=BigInt(outlay)*1000n-netMilli,positive=deficit>0n?deficit:0n,
  ceilLoss=(positive+999n)/1000n;
 if(ceilLoss>BigInt(Number.MAX_SAFE_INTEGER))return null;
 return {unit:m.unit,usedMilli:used,otherMilli:m.quotedMilli-used,gross:roundedExtendedPaise(used,price),
  roundedGross:(BigInt(used)*BigInt(price))%1000n!==0n,uncovered:Number(ceilLoss),roundedShortfall:positive%1000n!==0n};
}
