import type {NumberLocale} from "../../i18n/localNumbers";
export const measureUnits=["kg","L","m","m²"] as const;
export type MeasureUnit=typeof measureUnits[number];
export type ScaledMeasure=Readonly<{unit:MeasureUnit;scale:1000;wantedMilli:number;perPackMilli:number;quotedMilli:number;surplusMilli:number}>;
export function isMeasureUnit(v:unknown):v is MeasureUnit{return measureUnits.some(u=>u===v)}
export function readMilli(text:string,locale:NumberLocale,allowZero=false):Readonly<{status:"ok";value:number}>|Readonly<{status:"invalid"|"missing"}>{
 if(text==="")return {status:"missing"};if(typeof text!=="string"||text.length>32||!["en","te","hi"].includes(locale))return {status:"invalid"};
 const zero=locale==="te"?0x0c66:locale==="hi"?0x0966:48;let script=-1,ascii="";
 for(const c of text){if(c==="."){ascii+=".";continue}const n=c.codePointAt(0)!;
  const z=n>=48&&n<=57?48:n>=zero&&n<=zero+9?zero:-1;
  if(z<0||script!==-1&&script!==z)return {status:"invalid"};script=z;ascii+=String(n-z)}
 if(!/^[0-9]+(?:\.[0-9]{1,3})?$/.test(ascii))return {status:"invalid"};
 const [whole,frac=""]=ascii.split("."),value=BigInt(whole)*1000n+BigInt(frac.padEnd(3,"0"));
 if(value>500000n||value<(allowZero?0n:1n))return {status:"invalid"};
 return {status:"ok",value:Number(value)};
}
export function exactPacks(want:number,per:number,minimum:number,unit:MeasureUnit):Readonly<{packs:number;measurement:ScaledMeasure}>{
 if(!isMeasureUnit(unit)||![want,per,minimum].every(Number.isSafeInteger)||want<1||want>500000||per<1||per>500000||minimum<1||minimum>500)throw new RangeError("Invalid reviewed pack dimensions");
 const packs=Math.max(minimum,Number((BigInt(want)+BigInt(per)-1n)/BigInt(per)));
 const quotedMilli=packs*per;
 return {packs,measurement:Object.freeze({unit,scale:1000,wantedMilli:want,perPackMilli:per,quotedMilli,surplusMilli:quotedMilli-want})};
}
export function displayMilli(n:number,locale:"en"|"te"|"hi"):string{
 if(!Number.isSafeInteger(n))throw new RangeError("Expected signed integer milli-units");
 const v=BigInt(n<0?-n:n);const frac=(v%1000n).toString().padStart(3,"0").replace(/0+$/,"");
 const literal=(n<0?"-":"")+(v/1000n).toString()+(frac?"."+frac:"");
 const z=locale==="te"?0xc66:locale==="hi"?0x966:48;
 return literal.replace(/[0-9]/g,d=>String.fromCodePoint(z+Number(d)));
}
export function roundedExtendedPaise(qtyMilli:number,unitPricePaise:number):number{
 if(!Number.isSafeInteger(qtyMilli)||qtyMilli<0||qtyMilli>250000000||!Number.isSafeInteger(unitPricePaise)||unitPricePaise<0||unitPricePaise>99999999)throw new RangeError("Invalid priced quantity");
 return Number((BigInt(qtyMilli)*BigInt(unitPricePaise)+500n)/1000n);
}