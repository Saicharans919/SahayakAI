const cashDayFormatter=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"});
export function cashReviewDay():string{
 const parts=cashDayFormatter.formatToParts(new Date()),value=(k:string)=>parts.find(x=>x.type===k)?.value??"";
 return value("year")+"-"+value("month")+"-"+value("day");
}
