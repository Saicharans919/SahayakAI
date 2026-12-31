import {ApiError,type OrderLedgerEventReceipt,type OrderLedgerEventRequest,type OrderLedgerProjectionResponse,type OrderCreateRequest,type OrderResponse} from "../../api/client";

/** A test-account session retains only an opaque reference and two digests, never amounts or a replayable body. */
export type TestLedgerReference=Readonly<{orderId:string;operationId:string;digest:string;witness:string}>;
export type TestCreateReference=Readonly<{operationId:string;digest:string}>;
export class TestOrderRecoveryScope {
 private active=true;
 private pending:TestLedgerReference|null=null;
 private createPending:TestCreateReference|null=null;
 private createInFlight=false;
 private createConflict=false;
 isActive(){return this.active;}
 read(){return this.active?this.pending:null;}
 begin(ref:TestLedgerReference){if(!this.active||this.pending||this.createPending)return false;this.pending=ref;return true;}
 resolve(ref:TestLedgerReference){if(!this.active||this.pending!==ref)return false;this.pending=null;return true;}
 readCreate(){return this.active?this.createPending:null;}
 hasCreateConflict(ref:TestCreateReference){return this.readCreate()===ref&&this.createConflict;}
 isCreateInFlight(ref:TestCreateReference){return this.readCreate()===ref&&this.createInFlight;}
 beginCreate(ref:TestCreateReference){
  if(!this.active||this.pending||this.createPending)return false;
  this.createPending=ref;this.createInFlight=true;this.createConflict=false;return true;
 }
 claimCreateRetry(ref:TestCreateReference){
  if(this.readCreate()!==ref||this.createConflict||this.createInFlight)return false;
  this.createInFlight=true;return true;
 }
 finishCreateAttempt(ref:TestCreateReference){if(this.readCreate()===ref)this.createInFlight=false;}
 markCreateConflict(ref:TestCreateReference){if(this.readCreate()===ref)this.createConflict=true;}
 resolveCreate(ref:TestCreateReference){
  if(this.readCreate()!==ref||this.createConflict)return false;
  this.createPending=null;this.createInFlight=false;return true;
 }
 retire(){this.pending=null;this.createPending=null;this.createInFlight=false;this.createConflict=false;this.active=false;}
}

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const whole=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const op=/^[\w-]{4,120}$/u;
const eventTypes=["advance","handover_settlement","credit_return","credit_collection","collection_reversal","collection_replacement"];
const channels=["cash","digital","credit","advance_applied","credit_reduction","mixed"];

async function hash(text:string){
 const bytes=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
}
const witness=(orderId:string,operationId:string,r:Pick<OrderLedgerEventRequest,"event_type"|"amount_paise"|"payment_channel"|"linked_event_id">)=>
 JSON.stringify([orderId,operationId,r.event_type,r.amount_paise,r.payment_channel,r.linked_event_id??null]);

export async function testLedgerReference(orderId:string,req:OrderLedgerEventRequest):Promise<TestLedgerReference>{
 if(!uuid.test(orderId)||!op.test(req.operation_id)||!whole(req.amount_paise)||!eventTypes.includes(req.event_type)||!channels.includes(req.payment_channel)||
    req.linked_event_id!=null&&!uuid.test(req.linked_event_id))throw Error("Invalid test reference");
 const al=req.allocation??{};
 const allocation=Object.fromEntries(Object.keys(al).sort().map(k=>[k,al[k]]));
 if(!Object.values(allocation).every(whole))throw Error("Invalid allocation");
 // Exact existing backend compute_order_event_digest contract: ASCII normalized
 // fields, sorted keys (including allocation), compact JSON, default {} and null.
 const canonical=JSON.stringify({allocation,amount_paise:req.amount_paise,event_type:req.event_type,linked_event_id:req.linked_event_id??null,
   operation_id:req.operation_id,order_id:orderId,payment_channel:req.payment_channel});
 const [digest,receiptWitness]=await Promise.all([hash(canonical),hash(witness(orderId,req.operation_id,req))]);
 return Object.freeze({orderId,operationId:req.operation_id,digest,witness:receiptWitness});
}
export function validTestLedgerProjection(p:unknown,orderId:string):p is OrderLedgerProjectionResponse{
 if(!p||typeof p!=="object")return false;
 const v=p as OrderLedgerProjectionResponse;
 if(v.order_id!==orderId||v.conservation_balanced!==true||typeof v.handover_completed!=="boolean"||
  ![v.order_total_paise,v.recognized_sales_paise,v.advance_liability_paise,v.physical_cash_received_paise,
    v.digital_received_paise,v.outstanding_credit_paise,v.net_returns_paise,v.event_count].every(whole))return false;
 // Verify the server's own conservation claim, never fabricate a projection.
 const [total,sales,advance,cash,digital,credit,returns]=[v.order_total_paise,v.recognized_sales_paise,v.advance_liability_paise,
  v.physical_cash_received_paise,v.digital_received_paise,v.outstanding_credit_paise,v.net_returns_paise].map(BigInt);
 return v.handover_completed?advance===0n&&cash+digital+credit===sales&&sales+returns===total:
  sales===0n&&credit===0n&&returns===0n&&cash+digital===advance&&advance<=total;
}
export function validTestLedgerReceiptShape(receipt:unknown,orderId:string,operationId:string):receipt is OrderLedgerEventReceipt{
 if(!receipt||typeof receipt!=="object")return false;
 const r=receipt as OrderLedgerEventReceipt;
 return r.order_id===orderId&&r.operation_id===operationId&&typeof r.payload_digest==="string"&&/^[0-9a-f]{64}$/u.test(r.payload_digest)&&
  typeof r.event_id==="string"&&uuid.test(r.event_id)&&whole(r.amount_paise)&&eventTypes.includes(r.event_type)&&channels.includes(r.payment_channel)&&
  (r.linked_event_id===null||r.linked_event_id===undefined||typeof r.linked_event_id==="string"&&uuid.test(r.linked_event_id))&&
  typeof r.deduplicated==="boolean"&&typeof r.created_at==="string"&&Number.isFinite(Date.parse(r.created_at))&&
  validTestLedgerProjection(r.projection,orderId)&&r.projection.event_count>=1;
}
export async function matchesTestLedgerReceipt(receipt:unknown,ref:TestLedgerReference):Promise<boolean>{
 if(!validTestLedgerReceiptShape(receipt,ref.orderId,ref.operationId)||receipt.payload_digest!==ref.digest)return false;
 try{return await hash(witness(receipt.order_id,receipt.operation_id,receipt))===ref.witness;}catch{return false;}
}
// Only exact, documented, transactional rule failures which occur before
// append (or explicitly roll it back) can retire an uncommitted dispatch.
const rules422=new Set(["INVALID_ADVANCE","ADVANCE_EXCEEDS_ORDER_TOTAL","INVALID_HANDOVER_CHANNEL","INVALID_ALLOCATION",
 "ADVANCE_OVERAPPLIED","ALLOCATION_MISMATCH","HANDOVER_AMOUNT_MISMATCH","INVALID_RETURN_CHANNEL","RETURN_EXCEEDS_CREDIT",
 "INVALID_COLLECTION_CHANNEL","INVALID_COLLECTION_AMOUNT","CREDIT_OVERCOLLECTION","INVALID_REVERSAL_TARGET","REVERSAL_MISMATCH",
 "INVALID_REPLACEMENT_TARGET","INVALID_REPLACEMENT_CHANNEL"]);
const rules409=new Set(["ADVANCE_AFTER_HANDOVER","HANDOVER_ALREADY_RECORDED","HANDOVER_REQUIRED","ALREADY_REVERSED","TARGET_NOT_REVERSED",
 "TEST_COLLECTION_ALREADY_CORRECTED","TEST_ADVANCE_REVIEW_REQUIRED","TEST_LEDGER_REVIEW_REQUIRED"]);
export function verifiedTestLedgerRejection(error:unknown){
 return error instanceof ApiError&&((error.status===422&&rules422.has(error.code))||(error.status===409&&rules409.has(error.code)));
}

const moneyPaise=(v:unknown)=>{
 if(typeof v!=="string"&&typeof v!=="number")return null;
 const match=/^(\d{1,5})(?:\.(\d{1,2}))?$/u.exec(String(v));
 return match?Number(match[1])*100+Number((match[2]??"").padEnd(2,"0")):null;
};
const dateShape=(v:unknown):v is string=>{
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(v))return false;
 const d=new Date(v+"T00:00:00Z");return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;
};
const singlePack=(v:unknown):v is {name:"Test pack";unit:"pack";qty:number}[]=>Array.isArray(v)&&v.length===1&&
 v[0]&&typeof v[0]==="object"&&Object.keys(v[0]).sort().join(",")==="name,qty,unit"&&
 v[0].name==="Test pack"&&v[0].unit==="pack"&&whole(v[0].qty)&&v[0].qty>=1&&v[0].qty<=100;
/** Same synthetic creation request, normalized exactly as the existing UI and server.
 *  The session scope retains this salted digest and operation ID only. */
export async function testOrderCreateReference(req:OrderCreateRequest):Promise<TestCreateReference>{
 const amount=moneyPaise(req.total_amount_inr);
 if(typeof req.operation_id!=="string"||!/^op-[0-9a-f-]{36}$/u.test(req.operation_id)||!uuid.test(req.operation_id.slice(3))||
  typeof req.customer_label!=="string"||!req.customer_label.startsWith("Test Customer ")||
  req.customer_label!==req.customer_label.trim().normalize("NFC")||!singlePack(req.items)||
  amount===null||amount<=0||amount>1_000_000||req.business_category!=="retail_vending"||req.unit_label!=="pack"||
  req.status!=="confirmed"||!dateShape(req.scheduled_for)||req.udhaar_due_date!==null||req.customer_phone_hint!==null||
  moneyPaise(req.advance_paid_inr)!==0||moneyPaise(req.amount_paid_inr)!==0||moneyPaise(req.udhaar_due_inr)!==0)throw Error("Invalid synthetic creation");
 const canonical=JSON.stringify([req.operation_id,req.customer_label,req.items[0].name,req.items[0].qty,req.items[0].unit,
  amount,req.business_category,req.unit_label,0,0,0,req.udhaar_due_date,req.customer_phone_hint,req.status,req.scheduled_for]);
 return Object.freeze({operationId:req.operation_id,digest:await hash(canonical)});
}
/** Existing create response is the authenticated POST's result, not a separate reference lookup. */
export function matchesTestOrderResponse(value:unknown,req:OrderCreateRequest):value is OrderResponse{
 if(!value||typeof value!=="object")return false;
 const r=value as OrderResponse;
 return typeof r.id==="string"&&uuid.test(r.id)&&r.customer_label===req.customer_label&&singlePack(r.items)&&singlePack(req.items)&&
  r.items[0].qty===req.items[0].qty&&moneyPaise(req.total_amount_inr)!==null&&moneyPaise(r.total_amount_inr)===moneyPaise(req.total_amount_inr)&&
  r.business_category===req.business_category&&r.unit_label===req.unit_label&&r.scheduled_for===req.scheduled_for&&
  moneyPaise(r.advance_paid_inr)===0&&moneyPaise(r.amount_paid_inr)===0&&moneyPaise(r.udhaar_due_inr)===0&&r.udhaar_due_date===null&&
  ["confirmed","fulfilled","cancelled","refunded"].includes(r.status)&&whole(r.record_version)&&r.record_version>=1;
}
export const testOrderCreateConflict=(error:unknown)=>error instanceof ApiError&&error.status===409&&error.code==="ORDER_OPERATION_CONFLICT";
