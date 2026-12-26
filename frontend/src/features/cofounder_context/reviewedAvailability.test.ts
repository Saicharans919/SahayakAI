import {describe,it,expect,vi} from "vitest";
import {createFounderTurnReviewer} from "./founderTurnReview";
import {reviewAvailability,reviewManualAvailability,adoptAvailability,availableMinutesFor,sourceAvailableIn,type DatedTrialScope} from "./reviewedAvailability";
const origin={owner:{},business:{},contextVisit:{}};
const scope=():DatedTrialScope=>({...origin,visit:{},revision:{},day:"2032-02-29",mode:"discover"});
const manual=(t:string,current=()=>true)=>reviewManualAvailability(t,"en",{start:0,end:t.length},"ownCurrent",true,current,origin);
function candidate(raw:string,role="available_time",literal="30 minutes",locale:"en"|"te"|"hi"="en",issuer:typeof origin|null=origin){
 const reviewer=createFounderTurnReviewer(),lease=reviewer.open(raw,locale,()=>true,issuer??undefined);
 if(!lease)return null;reviewer.request(lease);
 const i=raw.indexOf(literal),mark={start:i,end:i+literal.length};
 const p=reviewer.check(lease,{version:1,lease,candidate:{id:"synthetic-availability-01",script:"mixed",intent:"discover",resolution:"propose_review",claims:[{kind:"time",role,status:"current",span:mark,literal,value:{minutes:"30"},replaces:null}],clarification:null,v2:null,evidence:"noneAdmitted",action_authorized:false}});
 if(p.kind!=="needsReview")return null;
 const r=reviewer.confirm(lease,p.items[0].token,mark,{role,meaning:"ownCurrent",affirmed:true,unit:"minutes",earlierMark:null,replacementAffirmed:false});
 return r.kind==="readback"?{r,reviewer,lease}:null;
}
describe("private confirmed available time only, scoped to one dated selection",()=>{
 it.each([["30 minutes","en",30],["౩౦ నిమిషాలు","te",30],["३० मिनट","hi",30],["2 ghante","hi",120],["1 ganta","te",60],["0 minutes","en",0],["24 hours","en",1440]] as const)("%s reads an exact own-current answer without transmitting the words",(v,l,m)=>{
 const source=reviewManualAvailability(v,l,{start:0,end:v.length},"ownCurrent",true,()=>true,origin)!;expect(source.minutes).toBe(m);expect(Object.keys(source).sort()).toEqual(["kind","minutes","current"].sort());expect(JSON.stringify(source)).not.toContain(v);
 const s=scope(),a=adoptAvailability(source,s,true,()=>true);expect(availableMinutesFor(a,{...s})).toBe(m);
 });
 it.each(["I need 30 minutes","I have no 30 minutes","after 2 hours","2 hours or 4 hours","half an hour","3.5 minutes","2 hours sewing","25 hours","-30 minutes","2 kg","20","2:30","0.5 hours"])("%s never grants a bound",v=>expect(manual(v)).toBeNull());
 it("selected fragment/meaning/affirmation are independently required",()=>{
 const raw="I was told 30 minutes";expect(reviewManualAvailability(raw,"en",{start:11,end:raw.length},"ownCurrent",true,()=>true,origin)).toBeNull();
 for(const a of [false,true])expect(reviewManualAvailability("30 min","en",{start:0,end:6},"notCurrent",a,()=>true,origin)).toBeNull();
 expect(reviewManualAvailability("30 min","en",{start:0,end:6},"ownCurrent",false,()=>true,origin)).toBeNull();
 });
 it("a live candidate genuinely confirmed by the existing reviewer and manual answer have matching bounds",()=>{
 const f=candidate("I have 30 minutes free");expect(f).not.toBeNull();const s=reviewAvailability(f!.r,()=>true,origin)!;expect(s?.minutes).toBe(30);
 expect(reviewAvailability({...f!.r},()=>true,origin)).toBeNull();const g=scope(),a=adoptAvailability(s,g,true,()=>true);expect(availableMinutesFor(a,g)).toBe(30);f!.reviewer.retire(f!.lease);expect(availableMinutesFor(a,g)).toBeNull();
 });
 it("an actual readback cannot be reissued under a second live business; an unscoped legacy readback remains readback-only",()=>{const v=candidate("I have 30 minutes free")!;expect(v).not.toBeNull();for(const k of ["owner","business","contextVisit"] as const)expect(reviewAvailability(v.r,()=>true,{...origin,[k]:{}})).toBeNull();expect(reviewAvailability(v.r,()=>true,origin)?.minutes).toBe(30);const old=candidate("I have 30 minutes free","available_time","30 minutes","en",null)!;expect(old).not.toBeNull();expect(reviewAvailability(old.r,()=>true,origin)).toBeNull()});
 it.each(["I need 30 minutes","Sewing takes 30 minutes","My helper has 30 minutes free","They say I have 30 minutes free","I do not have 30 minutes free","I have 30 minutes free?"])("even a mislabeled available_time proposal for %s cannot grant time",raw=>{
 const f=candidate(raw);if(f)expect(reviewAvailability(f.r,()=>true,origin)).toBeNull();
 });
 it("a correct required-time review isn't personal availability",()=>{const f=candidate("30 minutes","required_time");if(f)expect(reviewAvailability(f.r,()=>true,origin)).toBeNull()});
 it("same date but other owner, venture, visit, revision or mode cannot repurpose time",()=>{
 const s=scope(),x=manual("30 minutes")!,a=adoptAvailability(x,s,true,()=>true)!;expect(a?.minutes).toBe(30);
 for(const k of ["owner","business","contextVisit","visit","revision"] as const)expect(availableMinutesFor(a,{...s,[k]:{}})).toBeNull();
 for(const q of [{day:"2032-03-01"},{mode:"operate" as const}])expect(availableMinutesFor(a,{...s,...q})).toBeNull();
 expect(availableMinutesFor({...a},s)).toBeNull();expect(adoptAvailability({...x},s,true,()=>true)).toBeNull();expect(adoptAvailability(x,s,false,()=>true)).toBeNull();
 });
 it.each(["owner","business","contextVisit"] as const)("two live cases: cannot issue or even show a source to a different %s",k=>{const x=manual("30 minutes")!,wrong={...scope(),[k]:{}};expect(x.current()).toBe(true);expect(sourceAvailableIn(x,wrong)).toBe(false);expect(adoptAvailability(x,wrong,true,()=>true)).toBeNull();expect(sourceAvailableIn(x,origin)).toBe(true);expect(availableMinutesFor(adoptAvailability(x,scope(),true,()=>true),wrong)).toBeNull()});
 it.each(["operate","critique"] as const)("withholds unsupported subjects even when all IDs exist: %s",mode=>{const s={...scope(),mode};expect(adoptAvailability(manual("30 minutes")!,s,true,()=>true)).toBeNull()});
 it("stale source, exception, or old adoption can't revive after undo",()=>{
 let sourceOk=true,here=true;const x=manual("30 minutes",()=>sourceOk)!,s=scope(),r=adoptAvailability(x,s,true,()=>here)!;here=false;expect(availableMinutesFor(r,s)).toBeNull();here=true;expect(availableMinutesFor(r,s)).toBeNull();
 sourceOk=false;expect(adoptAvailability(x,s,true,()=>true)).toBeNull();sourceOk=true;expect(adoptAvailability(x,s,true,()=>true)).toBeNull();expect(manual("30 min",()=>{throw Error("gone")})).toBeNull();
 });
 it("midnight retires a now-past day; no numeric result for invalid or stale dates",()=>{vi.useFakeTimers();try{
 vi.setSystemTime(new Date("2032-02-29T18:29:00Z"));const s=scope(),x=manual("30 minutes")!,a=adoptAvailability(x,s,true,()=>true)!;expect(availableMinutesFor(a,s)).toBe(30);vi.setSystemTime(new Date("2032-02-29T18:31:00Z"));expect(availableMinutesFor(a,s)).toBeNull();expect(adoptAvailability(x,{...s,day:"2032-02-30"},true,()=>true)).toBeNull();
 }finally{vi.useRealTimers()}});
});
