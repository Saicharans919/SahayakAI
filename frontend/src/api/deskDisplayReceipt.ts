// Display authority is distinct from the day the founder asks about. Only successful
// responses to these two endpoints use this small, private, non-cached receipt.
export type DeskDisplayReceipt<T> = Readonly<{data:T;displayDay:string|null}>;
export const localDeskDisplayDay=(now=new Date())=>new Date(now.valueOf()+19800000).toISOString().slice(0,10);
export const nextIndianDay=(day:string)=>Date.parse(day+"T00:00:00+05:30")+86400000;
export function currentDeskDisplayDay(h:Headers):string|null {
 const flags=(h.get("Cache-Control")??"").toLowerCase().split(",").map(x=>x.trim());
 const date=h.get("X-Sahayak-Display-Day");
 return !flags.includes("public")&&flags.includes("private")&&flags.includes("no-store")&&date===localDeskDisplayDay()?date:null;
}
