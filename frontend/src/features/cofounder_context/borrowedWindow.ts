import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
export type TrialLocale="en"|"te"|"hi";
export const slotFields=["ownDay","borrowDay","ownStart","ownEnd","borrowStart","borrowEnd","minutes"] as const;
export const helperFields=["helperDay","helperStart","helperEnd"] as const;
export type SlotField=typeof slotFields[number]|typeof helperFields[number];
export type SlotInput=Record<SlotField,string>;
export const blankWindow=():SlotInput=>({ownDay:"",borrowDay:"",ownStart:"",ownEnd:"",borrowStart:"",borrowEnd:"",helperDay:"",helperStart:"",helperEnd:"",minutes:""});
export type WindowResult=
 |{state:"clarify"|"invalid";field:SlotField}
 |{state:"different_days"}
 |{state:"no_overlap";day:string}
 |{state:"too_short";day:string;start:string;end:string;available:number;short:number}
 |{state:"fits";day:string;start:string;end:string;slotEnd:string;available:number;required:number};
function clock(s:string):number|null{
 if(typeof s!=="string"||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s))return null;
 return +s.slice(0,2)*60 + +s.slice(3);
}
function clockText(n:number){return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");}
function duration(text:string,locale:TrialLocale){
 if(typeof text!=="string"||text.length>4)return null;
 const initial=locale==="te"?0x0c66:locale==="hi"?0x0966:48;
 const native=initial!==48&&Array.from(text).every(c=>c.charCodeAt(0)>=initial&&c.charCodeAt(0)<=initial+9);
 const normalized=native?Array.from(text,c=>String(c.charCodeAt(0)-initial)).join(""):text;
 if(!/^\d{1,4}$/.test(normalized))return null;
 const n=Number(normalized);return n>0&&n<=1440?n:null;
}
// Two founder-reported windows on local civil dates, not a calendar booking.
// Never add separate intervals or infer agreement from a matching time.
export function compareBorrowedWindow(d:SlotInput,locale:TrialLocale,both=false):WindowResult{
 const days:SlotField[]=both?["ownDay","borrowDay","helperDay"]:["ownDay","borrowDay"];
 for(const field of days){
  if(d[field]==="")return {state:"clarify",field};
  if(!recordedCivilDay(d[field]))return {state:"invalid",field};
 }
 if(d.ownDay!==d.borrowDay||(both&&d.ownDay!==d.helperDay))return {state:"different_days"};
 const times:number[]=[];
 const bounds:SlotField[]=["ownStart","ownEnd","borrowStart","borrowEnd",...(both?["helperStart","helperEnd"] as const:[])];
 for(const field of bounds){
  if(d[field]==="")return {state:"clarify",field};
  const n=clock(d[field]);if(n===null)return {state:"invalid",field};
  if((field==="ownEnd"&&n<=times[0])||(field==="borrowEnd"&&n<=times[2])||(field==="helperEnd"&&n<=times[4]))return {state:"invalid",field};
  times.push(n);
 }
 const day=d.ownDay,start=Math.max(times[0],times[2],...(both?[times[4]]:[])),end=Math.min(times[1],times[3],...(both?[times[5]]:[]));
 if(end<=start)return {state:"no_overlap",day};
 if(d.minutes==="")return {state:"clarify",field:"minutes"};
 const required=duration(d.minutes,locale);
 if(required===null)return {state:"invalid",field:"minutes"};
 const available=end-start,span={day,start:clockText(start),end:clockText(end),available};
 return available<required?{state:"too_short",...span,short:required-available}
  :{state:"fits",...span,slotEnd:clockText(start+required),required};
}