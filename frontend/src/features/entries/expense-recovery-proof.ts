/** A comparison of a submitted expense, never an authorization to record a new one. */
import type { ActionCommitRequest } from "../../api/client";
import type { PendingOperationRecord } from "../../offline/db";
import { safeAmount, safeOfflineText, safeQueuePayload } from "../../offline/privacy";

export const EXPENSE_PROOF_SCHEME = "compiler-expense-v1" as const;
export const PROOF_ID_PREFIX = "ce1_";
export interface ExpenseProofMeta { scheme: typeof EXPENSE_PROOF_SCHEME; nonce: string; expected_proof: string }
const ownerId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const uuid4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function secureV4(): string {
  const nonce=globalThis.crypto?.randomUUID?.();
  if (!nonce || !uuid4.test(nonce) || !globalThis.crypto?.subtle) throw new Error("Secure expense recovery is unavailable");
  return nonce;
}
export function validProof(meta: unknown): meta is ExpenseProofMeta {
  if (!meta || typeof meta!=="object") return false;
  const x=meta as Partial<ExpenseProofMeta>;
  return x.scheme===EXPENSE_PROOF_SCHEME && typeof x.nonce==="string" && uuid4.test(x.nonce)
    && typeof x.expected_proof==="string" && /^[0-9a-f]{64}$/.test(x.expected_proof);
}
export function isProofOperation(op: Pick<PendingOperationRecord,"operation_id"|"recovery">):boolean {
  return op.operation_id.startsWith(PROOF_ID_PREFIX) || op.recovery!==undefined;
}
export function canRecoverAuthoredExpense(owner:string, wire:ActionCommitRequest, item:string):boolean {
  if (!ownerId.test(owner) || wire.action_type!=="expense" || wire.practice_mode ||
      !Number.isSafeInteger(wire.expected_record_version) || Number(wire.expected_record_version)<0) return false;
  const p=safeQueuePayload({amount_inr:wire.amount_inr, items:wire.items??[],item,counterparty_label:wire.counterparty_label});
  return !p.review && (p.payload.item??"")===item &&
    (p.payload.counterparty_label??null)===(wire.counterparty_label??null) &&
    (wire.note??null)===(item||null) && JSON.stringify(wire.items??[])===JSON.stringify(item?[{item}]:[])
    && String(p.payload.amount_inr).split(".")[0].length<=10;
}
export function expenseProofTuple(owner:string,nonce:string,wire:Pick<ActionCommitRequest,
  "operation_id"|"action_id"|"action_type"|"expected_record_version"|"amount_inr"|"items"|"counterparty_label"|"note">): string|null {
  const money=safeAmount(wire.amount_inr); const lines=wire.items??[];
  if (!ownerId.test(owner)||!uuid4.test(nonce)||wire.action_type!=="expense"||!money||
      money.split(".")[0].length>10||!Number.isSafeInteger(wire.expected_record_version)||
      Number(wire.expected_record_version)<0||!Array.isArray(lines)||
      lines.some(v=>!v || Object.keys(v).length!==1 || typeof v.item!=="string"))return null;
  const paise=money.replace(".","").replace(/^0+/,"") || "0";
  return JSON.stringify([EXPENSE_PROOF_SCHEME,owner,nonce,wire.operation_id,wire.action_id,"expense",
    wire.expected_record_version,paise,lines.map(v=>v.item),wire.counterparty_label??null,wire.note??null]);
}
export async function digestTuple(tuple:string):Promise<string> {
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(tuple));
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
}
export function pendingTuple(row:PendingOperationRecord):string|null {
  if (!validProof(row.recovery)||!row.operation_id.startsWith(PROOF_ID_PREFIX)||row.action_type!=="expense")return null;
  const p=row.payload,item=p.item??"",party=p.counterparty_label??null, money=safeAmount(p.amount_inr);
  if(typeof item!=="string" || safeOfflineText(item,100)!==item || (party!==null && (typeof party!=="string" || safeOfflineText(party,100)!==party))||
     !money || money!==p.amount_inr || Object.keys(p).some(k=>!["amount_inr","item","items","counterparty_label"].includes(k)) ||
     JSON.stringify(p.items)!==JSON.stringify(item?[{item}]:[])) return null;
  return expenseProofTuple(row.owner_id,row.recovery.nonce,{operation_id:row.operation_id,action_id:row.action_id,
    action_type:row.action_type,expected_record_version:row.expected_record_version,amount_inr:money,
    items:item?[{item}]:[],counterparty_label:party,note:item||null});
}
