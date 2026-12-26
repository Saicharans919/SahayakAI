import { exactNumber, numberLimits, type NumberLocale } from "../../i18n/localNumbers";

export type PriorShort = Readonly<{upfront:number;reserved:number;day:string;shortfall:number}>;
export type WrittenTerms = Readonly<{
  firstDay:string;laterDay:string;first:string;later:string;
  fees:"unknown"|"included"|"none";sameWrittenLot:boolean;exactlyTwo:boolean;samePool:boolean;
}>;

function civil(day:string) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const [y,m,d]=day.split("-").map(Number);
  const leap=y%4===0 && (y%100!==0 || y%400===0);
  return y>0 && m>0 && m<=12 && d>0 && d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
}
const amount=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=numberLimits.maxPaise;
export function compareWrittenTerms(prior:PriorShort, draft:WrittenTerms, locale:NumberLocale) {
  if(!amount(prior.upfront)||!amount(prior.reserved)||prior.upfront<=prior.reserved||
      prior.shortfall!==prior.upfront-prior.reserved||!civil(prior.day))return {kind:"stale"} as const;
  if(draft.sameWrittenLot!==true||draft.exactlyTwo!==true) return {kind:"scope"} as const;
  if(!civil(draft.firstDay)||draft.firstDay!==prior.day||!civil(draft.laterDay)||draft.laterDay<=prior.day) return {kind:"dates"} as const;
  if(draft.fees!=="included"&&draft.fees!=="none") return {kind:"fees"} as const;
  const a=exactNumber({text:draft.first,locale},"rupees"),b=exactNumber({text:draft.later,locale},"rupees");
  if(a.status!=="ok"||b.status!=="ok")return {kind:"amounts"} as const;
  const sum=a.value+b.value;
  const terms={first:a.value,later:b.value,total:sum,firstDay:draft.firstDay,laterDay:draft.laterDay,priorUpfront:prior.upfront};
  if(draft.samePool!==true)return {kind:"terms",terms} as const;
  if(prior.reserved<a.value)return {kind:"firstShort",terms,firstGap:a.value-prior.reserved,throughLaterGap:sum-prior.reserved} as const;
  const leftForSecond=prior.reserved-a.value;
  return {kind:"firstCovered",terms,leftForSecond,laterGap:Math.max(0,b.value-leftForSecond)} as const;
}
