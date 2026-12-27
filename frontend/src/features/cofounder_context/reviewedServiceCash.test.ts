import {describe,it,expect,beforeEach,afterEach,vi} from "vitest";
import {createFounderTurnReviewer,cashReviewDay} from "./founderTurnReview";
import {reviewHeldCash,reviewManualHeldCash,heldCashIn,adoptHeldCash,heldCashFor,type ServiceCashScope,type ServiceCashOrigin} from "./reviewedServiceCash";
import {projectServiceUnitEstimate,type ServiceUnitEstimateDraft} from "./serviceUnitEstimate";
const origin={owner:{},business:{},contextVisit:{}};
const scope=():ServiceCashScope=>({...origin,visit:{},revision:{},day:cashReviewDay(),route:"deliver_task"});
const manual=(v:string,live=()=>true)=>reviewManualHeldCash(v,"en",{start:0,end:v.length},"ownBusinessHeld",true,live,origin);
const day="2032-02-29";
function proposed(raw:string,literal:string,role:string="available_cash",status="current",issuer:ServiceCashOrigin|null=origin,locale:"en"|"te"|"hi"="en",paise="50000"){
 const reader=createFounderTurnReviewer(),lease=reader.open(raw,locale,()=>true,issuer??undefined);
 if(!lease)return null;reader.request(lease);
 const i=raw.indexOf(literal),span={start:i,end:i+literal.length};
 const c=reader.check(lease,{version:1,lease,candidate:{id:"synthetic-held-money",script:"mixed",intent:"discover",resolution:"propose_review",claims:[{kind:"money",role,status,span,literal,value:{paise},replaces:null}],clarification:null,v2:null,evidence:"noneAdmitted",action_authorized:false}});
 if(c.kind!=="needsReview")return null;
 const confirm=()=>reader.confirm(lease,c.items[0].token,span,{role,meaning:"ownCurrent",affirmed:true,unit:null,earlierMark:null,replacementAffirmed:false});
 return {confirm,reader,lease};
}
const reviewed=(p:ReturnType<typeof proposed>)=>{if(!p)return null;const r=p.confirm();return r.kind==="readback"?reviewHeldCash(r,()=>true,origin):null;};
function draft():ServiceUnitEstimateDraft{return {route:"deliver_task",locale:"en",gross:"1000",costs:{materials:{amount:"700",timing:"before_work"},transport:{amount:"0",timing:"before_work"},fee:{amount:"0",timing:"after_work"},other:{amount:"0",timing:"after_work"}},completeDistinctCosts:true,setupMinutes:"",unitMinutes:"",availableMinutes:"",needOn:day,cashOn:"",heldCash:"",confirmedHeld:false};}
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2032-02-29T05:00:00Z"));});afterEach(()=>vi.useRealTimers());
describe("confirmed business cash for one same-day service quote only",()=>{
 it.each([["₹0","en",0],["₹०","hi",0],["₹౦","te",0],["₹500.01","en",50001],["₹५००.०१","hi",50001],["₹౫౦౦.౦౧","te",50001]] as const)("manual %s is precise, typed and local",(raw,l,paise)=>{
 const x=reviewManualHeldCash(raw,l,{start:0,end:raw.length},"ownBusinessHeld",true,()=>true,origin)!;expect(x?.paise).toBe(paise);expect(x?.confirmedOn).toBe(day);
 const t=scope(),g=adoptHeldCash(x,t,true,()=>true);expect(heldCashFor(g,t)).toEqual({paise,confirmedOn:day});expect(JSON.stringify(g)).not.toContain(raw);
 });
 it.each(["500","₹500?","₹500.001","₹-500","₹500 to ₹800","₹500 later","They owe me ₹500","₹500 for materials","₹500 and ₹100","I don't hold ₹500","₹500 each","₹1e3","₹-0","₹2,000"])("manual whole answer only: %s",raw=>{expect(manual(raw)).toBeNull();});
 it("the same bare amount is not a business-cash statement in the generic composer",()=>{
 const token="\u20b9500";const generic=proposed(token,token,"available_cash");expect(reviewed(generic)).toBeNull();
 // Only a fresh, dedicated confirmation of BUSINESS funds held now may use this exact literal.
 expect(manual(token)?.paise).toBe(50000);
 });
 it("a marked substring, missing role affirmation, or a negative answer never issues cash",()=>{const raw="will get ₹500",m={start:9,end:13};expect(reviewManualHeldCash(raw,"en",m,"ownBusinessHeld",true,()=>true,origin)).toBeNull();
 for(const meaning of ["","notHeld"] as const)expect(reviewManualHeldCash("₹500","en",{start:0,end:4},meaning,true,()=>true,origin)).toBeNull();expect(reviewManualHeldCash("₹500","en",{start:0,end:4},"ownBusinessHeld",false,()=>true,origin)).toBeNull();});
 it.each([["I have ₹500 in business cash now","₹500","en"],["मेरे कारोबार के लिए अभी मेरे पास ₹५०० नकद हैं","₹५००","hi"],["నా వ్యాపారం కోసం ఇప్పుడు నా దగ్గర ₹౫౦౦ ఉన్నాయి","₹౫౦౦","te"],["mere karobaar ke liye abhi mere paas ₹500 nakad hain","₹500","hi"],["naa vyaparam kosam ippudu naa daggara ₹500 unnayi","₹500","te"]] as const)("genuine review confirms a restricted source frame: %s",(raw,literal,locale)=>{
 const p=proposed(raw,literal,"available_cash","current",origin,locale)!;expect(p).not.toBeNull();const x=reviewed(p)!;expect(x?.paise).toBe(50000);const s=scope(),g=adoptHeldCash(x,s,true,()=>true);expect(heldCashFor(g,s)?.paise).toBe(50000);p.reader.retire(p.lease);expect(heldCashFor(g,s)).toBeNull();
 });
 it.each(["budget_cap","cost_quote","receivable","expected_revenue","unknown"])("confirmed wrong money role %s is not cash",r=>{expect(reviewed(proposed("₹500","₹500",r))).toBeNull();});
 it.each(["quoted","negated","hypothetical","superseded","unknown"])("status %s is not a current fact",s=>expect(reviewed(proposed("I have ₹500 in business cash now","₹500","available_cash",s))).toBeNull());
 it.each(["Do I have ₹500 in business cash now?","I have ₹500 in business cash now?","I will have ₹500 in business cash tomorrow","She has ₹500 in business cash now","My limit is ₹500","My client owes me ₹500","Quote ₹500","Expected sale ₹500","I do not have ₹500 in business cash now","I have ₹500 in business cash now for another order","I have ₹500 for my household","I can borrow ₹500","If I have ₹500 in business cash now","I have ₹500 in business cash now or ₹600","They say I have ₹500 in business cash now"])("even misclassified words stay held: %s",raw=>expect(reviewed(proposed(raw,"₹500"))).toBeNull());
 it("witness requires real source origin before first issue, not an identity added to a copied readback later",()=>{
 const p=proposed("I have ₹500 in business cash now","₹500")!,r=p.confirm();expect(r.kind).toBe("readback");if(r.kind!=="readback")throw Error("readback");
 for(const k of ["owner","business","contextVisit"] as const)expect(reviewHeldCash(r,()=>true,{...origin,[k]:{}})).toBeNull();
 expect(reviewHeldCash({...r},()=>true,origin)).toBeNull();expect(reviewHeldCash(r,()=>true,origin)?.paise).toBe(50000);
 expect(reviewed(proposed("I have ₹500 in business cash now","₹500","available_cash","current",null))).toBeNull();
 });
 it("same amount and same day never authorize a different owner, venture, chat, target, route, revision or a duplicate grant",()=>{
 const f=manual("₹500")!,s=scope(),g=adoptHeldCash(f,s,true,()=>true)!;
 expect(heldCashFor(g,s)?.paise).toBe(50000);for(const k of ["owner","business","contextVisit"] as const){const other={...s,[k]:{}};expect(heldCashIn(f,other)).toBe(false);expect(adoptHeldCash(f,other,true,()=>true)).toBeNull();}
 for(const k of ["owner","business","contextVisit","visit","revision"] as const)expect(heldCashFor(g,{...s,[k]:{}})).toBeNull();
 expect(heldCashFor(g,{...s,route:"guide_one_step"})).toBeNull();expect(heldCashFor({...g},s)).toBeNull();expect(heldCashIn({...f},s)).toBe(false);
 expect(adoptHeldCash(f,s,false,()=>true)).toBeNull();expect(adoptHeldCash(f,s,true,()=>false)).toBeNull();
 });
 it("the genuine existing service projection distinguishes unknown, true zero, ₹200 short, exact costs and zero remainder; no receipt/write",()=>{
 const s=scope(),base=draft();expect(projectServiceUnitEstimate(base).cashGapPaise).toBeNull();
 for(const [raw,expected] of [["₹0",70000],["₹500",20000],["₹699.99",1],["₹700",0]] as const){
 const x=heldCashFor(adoptHeldCash(manual(raw),s,true,()=>true),s)!;const used={...base,heldCash:(x.paise/100).toFixed(2),cashOn:x.confirmedOn,heldObservedOn:x.confirmedOn,confirmedHeld:true};
 const result=projectServiceUnitEstimate(used);expect(result.cashGapPaise).toBe(expected);expect(result.upfrontPaise).toBe(70000);expect(projectServiceUnitEstimate({...used,completeDistinctCosts:false}).cashGapPaise).toBeNull();
 }expect(base.confirmedHeld).toBe(false);
 });
 it("even when two dates are otherwise valid, future or historical due dates cannot receive today's funds",()=>{
 const x=manual("₹500")!;for(const day of ["2032-02-28","2032-03-01","2032-02-30",""]){const s={...scope(),day};expect(adoptHeldCash(x,s,true,()=>true)).toBeNull();}
 });
 it("India midnight retires issued source and grant and prevents remint from yesterday's confirmed or still-open reading",()=>{
 vi.setSystemTime(new Date("2032-02-29T18:29:59Z"));const s=scope(),x=manual("₹500")!,g=adoptHeldCash(x,s,true,()=>true),old=proposed("I have ₹500 in business cash now","₹500")!.confirm(),pending=proposed("I have ₹500 in business cash now","₹500")!;
 vi.setSystemTime(new Date("2032-02-29T18:30:00Z"));expect(cashReviewDay()).toBe("2032-03-01");expect(heldCashFor(g,s)).toBeNull();expect(adoptHeldCash(x,{...s,day:cashReviewDay()},true,()=>true)).toBeNull();if(old.kind==="readback")expect(reviewHeldCash(old,()=>true,origin)).toBeNull();expect(reviewed(pending)).toBeNull();
 });
 it("a dismissed source/grant and changed target revision do not revive after a guard observes invalidation",()=>{
 let live=true,here=true;const s=scope(),x=manual("₹500",()=>live)!,g=adoptHeldCash(x,s,true,()=>here);here=false;expect(heldCashFor(g,s)).toBeNull();here=true;expect(heldCashFor(g,s)).toBeNull();live=false;expect(heldCashIn(x,s)).toBe(false);live=true;expect(adoptHeldCash(x,s,true,()=>true)).toBeNull();
 expect(manual("₹500",()=>{throw new Error("retired")})).toBeNull();
 });
});
