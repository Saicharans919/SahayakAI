// Mount-scoped in-memory invalidation only. A transport credential only selects its own
// listener bucket; neither it nor a label, raw release, founder value or subject is an event payload.
type Notice=Readonly<{issuer:object;forDate:(day:string,lang:string)=>boolean;sameRelease:(v:string)=>boolean;
 forSubject:((s:string)=>boolean)|null;sameReceipt:(s:string|null)=>boolean}>;
type Listener=(n:Notice)=>void;
const buckets=new Map<string,Set<Listener>>();
export function observeDeskChanges(token:string,fn:Listener){let bucket=buckets.get(token);
 if(!bucket){bucket=new Set();buckets.set(token,bucket);}const existing=bucket;existing.add(fn);
 return()=>{existing.delete(fn);if(!existing.size&&buckets.get(token)===existing)buckets.delete(token);};
}
export function noteDeskChange(token:string,n:Readonly<{issuer:object;day:string;lang:string;release:string|null;subject?:string;receipt?:string|null}>){
 const bucket=buckets.get(token);if(!bucket)return;
 const notice:Notice={issuer:n.issuer,forDate:(d,l)=>d===n.day&&l===n.lang,sameRelease:v=>v===n.release,
  forSubject:n.subject===undefined?null:s=>s===n.subject,sameReceipt:s=>s===(n.receipt??null)};
 for(const fn of bucket)fn(notice);
}
